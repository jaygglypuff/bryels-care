/* Print every printable document to PDF and check its basic content (ADR-147, docs/print/standard.md).
 *
 * Run against a server loaded with the lite demo AFTER `tests/e2e/demo-rehearsal.cjs` has walked the storyline (that
 * walk makes the purchase orders, batches, BMRs, labels, pick list, delivery receipt, invoice and portal documents);
 * `scripts/print-fixtures.ts` adds the records the storyline does not make (a sent quotation, a credit note, a
 * customer return, a complaint and a stock count):
 *   DATABASE_URL=… pnpm -s tsx scripts/print-fixtures.ts
 *   BASE=http://localhost:3732 DATABASE_URL=… node tests/e2e/print.cjs
 * Options: OUT_DIR (PDFs, default <tmp>/print), PNG_DIR (PNG renders at deviceScaleFactor 2 of the first page, only
 * the documents in PNG_ONLY when set), PNG_ONLY=key,key, PDF_ONLY=key,key (keep only these PDFs), LETTER=1 (also
 * print US Letter), MODE=before (capture only: no checks of the shared frame), ONLY=key,key.
 *
 * Checks (MODE=after, the default): the page is not an error page; the document sits in the shared frame
 * (`[data-print-frame]`, or `[data-label-sheet]` for labels); the frame shows the title and number; the print
 * stylesheet hides the app chrome (no `.no-print` element is visible in print media); the PDF has at least one page
 * and, for labels, the page has the label's own size.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execSync } = require('child_process');

function loadPlaywright() {
  try {
    return require('playwright');
  } catch {
    const root = execSync('npm root -g', { encoding: 'utf8' }).trim();
    return require(path.join(root, 'playwright'));
  }
}
const { chromium } = loadPlaywright();
const postgres = require(path.join(__dirname, '../../node_modules/postgres'));

const BASE = (process.env.BASE || process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const OUT = process.env.OUT_DIR || path.join(os.tmpdir(), 'print');
const PNG = process.env.PNG_DIR || null;
const MODE = process.env.MODE || 'after';
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
const PNG_ONLY = process.env.PNG_ONLY ? process.env.PNG_ONLY.split(',') : null;
const PDF_ONLY = process.env.PDF_ONLY ? process.env.PDF_ONLY.split(',') : null;
const PW = 'demo1234';
fs.mkdirSync(OUT, { recursive: true });
if (PNG) fs.mkdirSync(PNG, { recursive: true });

const sql = postgres(process.env.DATABASE_URL, { max: 2, onnotice: () => {} });
const one = async (q) => {
  try {
    return (await q)[0] ?? null;
  } catch (e) {
    console.log("query:", e.message);
    return null;
  }
};
const who = (n) => `${n}@bryels-care.test`;

/** The records to print, found in the database (the lite demo after the rehearsal and the fixtures). */
async function findRecords() {
  const r = {};
  r.quote = await one(sql`select id, quote_number as no from quotes where status in ('sent','accepted','converted') order by created_at limit 1`);
  r.order = await one(sql`select id, order_number as no from sales_orders where status in ('confirmed','allocated','picking','packed','partially_shipped','shipped','invoiced') order by order_number limit 1`);
  r.invoice = await one(sql`select id, invoice_number as no, customer_id from invoices where invoice_number is not null order by invoice_number limit 1`);
  r.creditNote = await one(sql`select id, credit_note_number as no from credit_notes where credit_note_number is not null order by created_at limit 1`);
  r.pick = await one(sql`select id from picks order by id limit 1`);
  r.shipment = await one(sql`select s.id, s.delivery_receipt_number as no from shipments s where s.delivery_receipt_number is not null order by s.created_at limit 1`);
  r.po = await one(sql`select id, po_number as no from purchase_orders where status not in ('draft') order by po_number limit 1`);
  r.batch = await one(sql`select b.id, b.batch_number as no from batches b join generated_documents g on g.source_entity_id = b.id and g.document_kind = 'bmr' order by b.batch_number desc limit 1`);
  r.boxingNote = await one(sql`select id, document_number as no from generated_documents where document_kind = 'boxing_note' and status = 'ready' order by generated_at limit 1`);
  r.labelJob = await one(sql`select j.id from label_jobs j where j.status in ('ready','printed') order by j.requested_at desc limit 1`);
  r.lot = await one(sql`select id, lot_number as no from inventory_lots order by lot_number desc limit 1`);
  r.gr = await one(sql`select gr.id, string_agg(j.id::text, ',') as jobs from goods_receipts gr join goods_receipt_lines l on l.goods_receipt_id = gr.id join label_jobs j on j.entity_type = 'inventory_lot' and j.entity_id = l.lot_id and j.voided_at is null and j.status in ('ready','printed') where gr.status = 'posted' group by gr.id, gr.created_at order by gr.created_at limit 1`);
  r.customer = r.invoice ? { id: r.invoice.customer_id } : await one(sql`select id from customers order by name limit 1`);
  r.ret = await one(sql`select id from customer_returns order by created_at limit 1`);
  r.complaint = await one(sql`select id from complaints order by created_at limit 1`);
  r.count = await one(sql`select id from stock_counts order by created_at limit 1`);
  r.portalDr = await one(sql`select d.id from delivery_receipts d join shipments s on s.id = d.shipment_id join sales_orders o on o.id = s.sales_order_id join customers c on c.id = o.customer_id where c.name like 'Isla Spa%' and d.status in ('issued','acknowledged') order by d.issued_at limit 1`);
  r.portalInvoice = await one(sql`select i.id from invoices i join customers c on c.id = i.customer_id where c.name like 'Isla Spa%' and i.invoice_number is not null limit 1`);
  return r;
}

/**
 * [key, what, who, url(records) | null when the record is missing, words the page must show, kind]. `kind` a4 (A4
 * portrait), a4l (A4 landscape), label (the label's own size), app (a screen page with a print stylesheet).
 */
function manifest(r) {
  return [
    ['quotation', 'Quotation (price offer)', who('sales'), r.quote && `/print/quotation/${r.quote.id}`, ['QUOTATION', r.quote?.no], 'a4'],
    ['order-confirmation', 'Customer order confirmation', who('sales'), r.order && `/print/order-confirmation/${r.order.id}`, ['ORDER CONFIRMATION', r.order?.no], 'a4'],
    ['pick-list', 'Pick list', who('warehouse.nfd'), r.pick && `/print/pick-list/${r.pick.id}`, ['PICK LIST'], 'a4'],
    ['packing-list', 'Packing list (boxing note)', who('warehouse.nfd'), r.boxingNote && `/print/documents/${r.boxingNote.id}`, [r.boxingNote?.no], 'a4'],
    ['delivery-receipt', 'Delivery receipt', who('warehouse.nfd'), r.shipment && `/print/delivery-receipt/${r.shipment.id}`, ['DELIVERY RECEIPT', r.shipment?.no], 'a4'],
    ['invoice', 'Invoice (billing copy)', who('finance'), r.invoice && `/print/invoice/${r.invoice.id}`, ['BILLING INVOICE', r.invoice?.no], 'a4'],
    ['statement', 'Statement of account', who('finance'), r.customer && `/print/statement/${r.customer.id}`, ['STATEMENT OF ACCOUNT'], 'a4'],
    ['credit-note', 'Credit note', who('finance'), r.creditNote && `/print/credit-note/${r.creditNote.id}`, ['CREDIT NOTE', r.creditNote?.no], 'a4'],
    ['purchase-order', 'Purchase order', who('procurement'), r.po && `/print/purchase-order/${r.po.id}`, ['PURCHASE ORDER', r.po?.no], 'a4'],
    ['bmr', 'Batch manufacturing record', who('qa.nfd'), r.batch && `/print/bmr/${r.batch.id}`, [r.batch?.no], 'a4'],
    ['dispensing-sheet', 'Dispensing (weighing) sheet', who('manager.nfd'), r.batch && `/print/dispensing-sheet/${r.batch.id}`, [r.batch?.no], 'a4l'],
    ['traveler', 'Batch traveler', who('manager.nfd'), r.batch && `/print/traveler/${r.batch.id}`, [r.batch?.no], 'a4'],
    ['return-receipt', 'Customer return receipt', who('sales'), r.ret && `/print/return-receipt/${r.ret.id}`, ['RETURN'], 'a4'],
    ['complaint-ack', 'Complaint acknowledgement', who('sales'), r.complaint && `/print/complaint-acknowledgement/${r.complaint.id}`, ['COMPLAINT'], 'a4'],
    ['count-sheet', 'Stock count sheet', who('warehouse.nfd'), r.count && `/print/count-sheet/${r.count.id}`, ['COUNT'], 'a4'],
    ['report', 'Report (stock on hand)', who('owner'), '/print/reports/RPT-INV-STOCK', ['STOCK'], 'a4l'],
    // The lot page's "Print label" (/print/lot-label/[lotId]) opens the label request form; the label it makes is a label job (below).
    ['label-job', 'Label print job (box / piece labels)', who('warehouse.nfd'), r.labelJob && `/print/labels/${r.labelJob.id}`, [], 'label'],
    ['receipt-labels', 'Receiving labels', who('warehouse.nfd'), r.gr && `/print/labels/receipt/${r.gr.id}?jobs=${r.gr.jobs}`, [], 'label'],
    ['portal-invoice', 'Portal copy: invoice', 'portal.islaspa@bryels-care.test', r.portalInvoice && `/portal/documents/invoice/${r.portalInvoice.id}`, ['COPY'], 'a4'],
    ['portal-dr', 'Portal copy: delivery receipt', 'portal.islaspa@bryels-care.test', r.portalDr && `/portal/documents/delivery_receipt/${r.portalDr.id}`, ['COPY'], 'a4'],
  ];
}

const results = [];
const contexts = new Map();
let browser;

async function session(email) {
  if (contexts.has(email)) return contexts.get(email);
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: PNG ? 2 : 1, locale: 'en-PH', timezoneId: 'Asia/Manila' });
  await context.addInitScript(() => {
    window.print = () => {};
  });
  const page = await context.newPage();
  if (email.startsWith('portal.')) {
    await page.goto(BASE + '/portal/sign-in');
    await page.getByLabel('Your email').fill(email);
    await page.getByLabel('Password').fill(PW);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.waitForURL(BASE + '/portal', { timeout: 60000 });
  } else {
    await page.goto(BASE + '/sign-in');
    await page.fill('#email', email);
    await page.fill('#password', PW);
    await page.click('button[type=submit]');
    await page.waitForURL('**/dashboard', { timeout: 60000 });
  }
  await page.close();
  contexts.set(email, context);
  return context;
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

/** Pages of a PDF (counts the page objects; enough for a smoke check). */
function pdfPages(buf) {
  const m = buf.toString('latin1').match(/\/Type\s*\/Page[^s]/g);
  return m ? m.length : 0;
}

/** Media box of the first page in mm (labels print at their own size). */
function pdfFirstMediaMm(buf) {
  const m = buf.toString('latin1').match(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/);
  return m ? [Math.round((Number(m[1]) * 25.4) / 72), Math.round((Number(m[2]) * 25.4) / 72)] : null;
}

async function printOne([key, what, email, url, words, kind]) {
  if (ONLY && !ONLY.includes(key)) return;
  if (!url) {
    results.push([key, 'SKIP', `${what}: no record in this database`]);
    console.log('skip', key, '(no record)');
    return;
  }
  const t = Date.now();
  const context = await session(email);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    const res = await page.goto(BASE + url, { waitUntil: 'networkidle', timeout: 120000 });
    assert(res && res.status() < 400, `HTTP ${res && res.status()} for ${url}`);
    // A recorded document not recorded yet (pick list, dispensing sheet, traveler): record it first, as a person would.
    const record = page.getByRole('button', { name: /^(Record the pick list|Generate dispensing sheet|Generate traveler)$/ });
    if (await record.count()) {
      await record.first().click();
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(1500);
      await page.reload({ waitUntil: 'networkidle' });
    }
    const text = await page.locator('body').innerText();
    for (const bad of ['Application error', 'Internal Server Error', 'This page could not be found', "We can't find this page", "You don't have access"]) assert(!text.includes(bad), `"${bad}" on ${url}`);
    await page.emulateMedia({ media: 'print' });
    if (MODE !== 'before') {
      const frame = kind === 'label' ? '[data-label-sheet]' : '[data-print-frame]';
      assert((await page.locator(frame).count()) > 0, `${what}: not inside the shared print frame (${frame})`);
      const printText = (await page.locator(frame).first().innerText()).toUpperCase();
      for (const w of words.filter(Boolean)) assert(printText.includes(String(w).toUpperCase()), `${what}: "${w}" missing`);
      const chromeShown = await page.evaluate(() => [...document.querySelectorAll('.no-print, nav, [data-app-chrome]')].filter((el) => getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0).length);
      assert(chromeShown === 0, `${what}: ${chromeShown} screen-only element(s) visible in print`);
      if (kind !== 'label') {
        assert(/counter\(page\)\s*" of "\s*counter\(pages\)/.test(await page.content()), `${what}: no "Page x of y" in the page box`);
      }
    }
    const sizes = kind === 'label' ? [['label', { preferCSSPageSize: true }]] : [['A4', { format: 'A4', landscape: kind === 'a4l', preferCSSPageSize: true }], ...(process.env.LETTER ? [['Letter', { format: 'Letter', landscape: kind === 'a4l', preferCSSPageSize: false }]] : [])];
    let pages = 0;
    for (const [size, opt] of sizes) {
      const buf = await page.pdf({ ...opt, printBackground: true });
      pages = pdfPages(buf);
      assert(pages >= 1, `${what}: the PDF has no page`);
      if (kind === 'label' && MODE !== 'before') {
        const mm = pdfFirstMediaMm(buf);
        assert(mm && mm[0] <= 150 && mm[1] <= 160, `${what}: label printed on a ${mm && mm.join(' × ')} mm page, not the label size`);
      }
      if (!PDF_ONLY || PDF_ONLY.includes(key)) fs.writeFileSync(path.join(OUT, `${key}${size === 'Letter' ? '-letter' : ''}.pdf`), buf);
    }
    if (PNG && (!PNG_ONLY || PNG_ONLY.includes(key))) {
      if (kind !== 'label') await page.setViewportSize({ width: kind === 'a4l' ? 1123 : 794, height: kind === 'a4l' ? 794 : 1123 });
      await page.screenshot({ path: path.join(PNG, `${MODE}-${key}.png`), fullPage: false });
    }
    assert(errors.length === 0, `page errors: ${errors.join(' | ')}`);
    results.push([key, 'ok', `${pages} page(s), ${Date.now() - t} ms`]);
    console.log('ok  ', key, `${pages} page(s)`, `${Date.now() - t} ms`);
  } catch (e) {
    results.push([key, 'FAIL', e.message.split('\n')[0]]);
    console.log('FAIL', key, e.message.split('\n')[0]);
  } finally {
    await page.close();
  }
}

(async () => {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM || (fs.existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined), args: ['--no-sandbox'] });
  try {
    const recs = await findRecords();
    for (const item of manifest(recs)) await printOne(item);
  } finally {
    await browser.close();
    await sql.end();
  }
  const failed = results.filter((r) => r[1] === 'FAIL');
  console.log(`\n[print] ${results.filter((r) => r[1] === 'ok').length} printed, ${results.filter((r) => r[1] === 'SKIP').length} skipped, ${failed.length} failed; PDFs in ${OUT}`);
  if (failed.length) process.exit(1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
