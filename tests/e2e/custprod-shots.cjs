/* ADR-144 browser walk and screenshots on a fresh LITE demo (pnpm db:demo reset with DEMO_PROFILE=lite):
 *   BASE_URL=http://localhost:3721 SHOTS_DIR=docs/qa/custprod-shots node tests/e2e/custprod-shots.cjs
 * Checks: Isla Spa (Marco) sees the Isla Spa-only oil, Luntian (Bea) does not; the Calm lotion asks for a Scent, shows
 * "+₱5.00 a piece" for Calamansi and adds it to the estimate; a missing scent is refused by the server at the field;
 * a placed order shows the choices and "Under review"; the staff product page shows "Only for Isla Spa Supplies" and the
 * choices; no sideways scroll at 390 px. Screenshots (deviceScaleFactor 2): at most 10 PNGs.
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = (process.env.BASE_URL || 'http://localhost:3721').replace(/\/$/, '');
const SHOTS = process.env.SHOTS_DIR || path.join(process.cwd(), 'docs/qa/custprod-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const problems = [];
const assert = (c, m) => {
  if (!c) throw new Error('ASSERTION FAILED: ' + m);
};
const log = (...a) => console.log('[custprod]', ...a);
const inDays = (n) => new Date(Date.now() + n * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });

async function ctx(browser, width) {
  const context = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, deviceScaleFactor: 2, locale: 'en-PH', timezoneId: 'Asia/Manila', hasTouch: width < 1000 });
  context.setDefaultTimeout(90000);
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push(`page error on ${page.url()}: ${e.message}`));
  page.on('response', (r) => {
    if (r.status() >= 500) problems.push(`HTTP ${r.status()} ${r.url()}`);
  });
  return { context, page };
}
async function portal(browser, name, width) {
  const s = await ctx(browser, width);
  await s.page.goto(BASE + '/portal/sign-in');
  await s.page.getByRole('button', { name: new RegExp('^Sign in to the portal as ' + name) }).click();
  await s.page.waitForURL(BASE + '/portal', { timeout: 60000 });
  return s;
}
async function staff(browser, email, width) {
  const s = await ctx(browser, width);
  await s.page.goto(BASE + '/sign-in');
  await s.page.fill('#email', email);
  await s.page.fill('#password', 'demo1234');
  await s.page.click('button[type=submit]');
  await s.page.waitForURL('**/dashboard', { timeout: 120000 });
  return s;
}
async function noSideScroll(page, what) {
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  assert(w <= 391, `${what}: no sideways scroll at 390 px (scrollWidth ${w})`);
}
const shot = (page, name, full = true) => page.screenshot({ path: path.join(SHOTS, name), fullPage: full });

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || (fs.existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined), args: ['--no-sandbox'] });
  try {
    // 1. Isla Spa (Marco) on a computer: the Isla Spa-only oil is there; the Calm lotion asks for the scent.
    const marco = await portal(browser, 'Marco Tan', 1440);
    await marco.page.goto(BASE + '/portal/order');
    const rows = marco.page.getByTestId('portal-product');
    const names = await rows.allTextContents();
    assert(names.some((t) => t.includes('Isla Spa Massage Oil 100 mL')), 'Isla Spa sees its own oil');
    assert(names.some((t) => t.includes('Calm Hand Lotion 250 mL (your scent)')), 'Isla Spa sees the Calm lotion');
    await shot(marco.page, '01-portal-isla-spa-catalogue-desktop.png');
    log('Isla Spa sees its own oil and the Calm lotion');

    // 2. Luntian (Bea) on a phone: no Isla Spa oil.
    const bea = await portal(browser, 'Bea Ramos', 390);
    await bea.page.goto(BASE + '/portal/order');
    const beaNames = await bea.page.getByTestId('portal-product').allTextContents();
    assert(!beaNames.some((t) => t.includes('Isla Spa Massage Oil')), 'Luntian never sees the Isla Spa oil');
    assert(beaNames.some((t) => t.includes('Calm Hand Lotion')), 'Luntian sees the Calm lotion (general list)');
    await noSideScroll(bea.page, 'Luntian order form');
    await shot(bea.page, '02-portal-luntian-catalogue-phone.png');
    log('Luntian does not see the Isla Spa oil');

    // 3. Marco orders the Calm lotion: first without a scent (refused at the field by the server), then Calamansi + label text.
    const calm = rows.filter({ hasText: 'Calm Hand Lotion 250 mL (your scent)' }).first();
    await calm.locator('input[inputmode="numeric"]').fill('24');
    await marco.page.fill('#requestedDeliveryOn', inDays(21));
    await marco.page.getByRole('button', { name: 'Place order' }).click();
    await calm.locator("[data-field-error]").filter({ hasText: /Choose the scent\./ }).first().waitFor({ timeout: 60000 });
    log('a missing scent is refused at the field');
    const scentSelect = calm.locator('select').first();
    const options = await scentSelect.locator('option').allTextContents();
    assert(options.some((o) => /Calamansi \(\+₱5\.00 a piece\)/.test(o)), 'Calamansi shows +₱5.00 a piece: ' + options.join(' | '));
    await scentSelect.selectOption({ label: options.find((o) => o.startsWith('Calamansi')) });
    await calm.getByLabel(/Text on the label/).fill('For Isla Spa Cebu');
    const summary = marco.page.getByTestId('portal-summary');
    await summary.getByText("Text on the label: 'For Isla Spa Cebu'").waitFor();
    const sumText = await summary.textContent();
    assert(/4,800\.00/.test(sumText), 'estimate 24 × (195 + 5) = 4,800.00: ' + sumText);
    await calm.scrollIntoViewIfNeeded();
    await shot(marco.page, '03-portal-choosing-options-desktop.png');
    await marco.page.getByRole('button', { name: 'Place order' }).click();
    await marco.page.waitForURL(/\/portal\/orders\/[0-9a-f-]{36}/, { timeout: 90000 });
    await marco.page.getByTestId('portal-line-choices').first().waitFor();
    const lineText = await marco.page.getByTestId('portal-line-choices').first().textContent();
    assert(lineText.includes("Scent: Calamansi · Text on the label: 'For Isla Spa Cebu'"), 'the order shows the choices: ' + lineText);
    assert(/Under review/.test(await marco.page.textContent('main')), 'an order with choices is Under review');
    await shot(marco.page, '04-portal-order-with-choices-desktop.png');
    const orderUrl = marco.page.url();
    log('placed', orderUrl);

    // 4. The same on a phone: choosing options at 390 px.
    const marcoPhone = await portal(browser, 'Marco Tan', 390);
    await marcoPhone.page.goto(BASE + '/portal/order');
    const calmPhone = marcoPhone.page.getByTestId('portal-product').filter({ hasText: 'Calm Hand Lotion 250 mL (your scent)' }).first();
    await calmPhone.locator('input[inputmode="numeric"]').fill('48');
    await calmPhone.locator('select').first().selectOption({ label: 'Lavender' });
    await calmPhone.getByRole('button', { name: /Another Calm Hand Lotion/ }).click();
    await noSideScroll(marcoPhone.page, 'portal order form with choices');
    await calmPhone.scrollIntoViewIfNeeded();
    await shot(marcoPhone.page, '05-portal-choosing-options-phone.png', false);
    log('phone: choices and "another one with other choices"');

    // 5. Staff: the product page of the Isla Spa oil (Mara, sales) and the Calm lotion's choices.
    const mara = await staff(browser, 'sales@bryels-care.test', 1440);
    await mara.page.goto(BASE + '/masterdata/products');
    await mara.page.getByText('Only for Isla Spa Supplies').first().waitFor();
    await shot(mara.page, '06-staff-product-list-desktop.png', false);
    await mara.page.getByRole('link', { name: /Isla Spa Massage Oil 100 mL/ }).first().click();
    await mara.page.getByTestId('only-for').waitFor();
    assert((await mara.page.getByTestId('only-for').textContent()).includes('Only for Isla Spa Supplies'), 'product page says Only for Isla Spa Supplies');
    await mara.page.getByTestId('only-for').scrollIntoViewIfNeeded();
    await shot(mara.page, '07-staff-product-only-for-desktop.png');
    await mara.page.goto(BASE + '/masterdata/products');
    await mara.page.getByRole('link', { name: /Calm Hand Lotion 250 mL/ }).first().click();
    await mara.page.getByTestId('choice-group').first().waitFor();
    await mara.page.getByTestId('choice-group').first().scrollIntoViewIfNeeded();
    await shot(mara.page, '08-staff-product-choices-desktop.png');
    log('staff product pages');

    // 6. Staff product page on a phone and the order with its sales check (Mara sees the reason).
    const maraPhone = await staff(browser, 'sales@bryels-care.test', 390);
    await maraPhone.page.goto(BASE + '/masterdata/products');
    await maraPhone.page.getByRole('link', { name: /Calm Hand Lotion 250 mL/ }).first().click();
    await maraPhone.page.getByTestId('choice-group').first().waitFor();
    await noSideScroll(maraPhone.page, 'staff product page');
    await maraPhone.page.getByTestId('choice-group').first().scrollIntoViewIfNeeded();
    await shot(maraPhone.page, '09-staff-product-choices-phone.png', false);
    await mara.page.goto(BASE + '/sales');
    const orderLink = mara.page.getByRole('link', { name: /Isla Spa Supplies/ }).first();
    await orderLink.click().catch(() => {});
    await mara.page.waitForLoadState('networkidle').catch(() => {});
    if (await mara.page.getByTestId('line-choices-words').count()) {
      await mara.page.getByTestId('line-choices-words').first().scrollIntoViewIfNeeded();
      await shot(mara.page, '10-staff-order-with-choices-desktop.png', false);
    }
    log('done');
  } catch (e) {
    problems.push(String(e && e.stack ? e.stack : e));
  } finally {
    await browser.close();
  }
  if (problems.length) {
    console.error('[custprod] PROBLEMS:\n' + problems.join('\n'));
    process.exit(1);
  }
  console.log('[custprod] OK');
})();
