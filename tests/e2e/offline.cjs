const autoConfirm = require('./auto-confirm.cjs');
/* ADR-146: working with no internet, end to end on a production build (the service worker only exists there).
 *
 * 1. Weigh offline → reload → online sends once. Phone 390 px, the operator: the top line says Online, then Offline;
 *    Save keeps the weighing on the phone (person store bc-offline-u-<id>); a reload with no internet opens the
 *    Offline page with the weighing waiting; back online it is sent once (one dispense record, one sync command) and the
 *    Weigh page shows the line as weighed.
 * 2. Conflict from two devices. The phone weighs a line offline; the same person weighs the same line on a tablet
 *    (820 px) online. The phone's weighing comes back "Could not save" with why and what to do; the supervisor sees
 *    the same words and discards it with a note; nothing is consumed twice.
 * 3. Sign-out with unsent work. Sending is blocked; Sign out lists what is not sent and keeps it for the person. The
 *    next person on the phone does not see or send it; when the first person signs in again it is sent as them.
 * 4. For IT (tablet): Waiting to send › For IT › Check this phone answers line by line.
 *
 * Every page checked at its width has no sideways scroll. Optional screenshots (deviceScaleFactor 2) with SHOTS=<dir>.
 *
 * Demo profile: LITE.
 *   DATABASE_URL=… pnpm db:migrate && DEMO_PROFILE=lite ALLOW_DEMO_SEED=true pnpm db:demo reset
 *   pnpm build && DATABASE_URL=… APP_ORIGIN=http://localhost:3731 DEMO_MODE=true DEMO_PROFILE=lite pnpm next start -p 3731
 *   BASE_URL=http://localhost:3731 DATABASE_URL=… NODE_PATH=$(npm root -g) node tests/e2e/offline.cjs
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const postgres = require(path.join(__dirname, '../../node_modules/postgres'));

const BASE = process.env.BASE_URL || 'http://localhost:3731';
const SHOTS = process.env.SHOTS || null;
const sql = postgres(process.env.DATABASE_URL, { max: 2, onnotice: () => {} });
const PW = 'demo1234';
const PHONE = { width: 390, height: 844 };
const TABLET = { width: 820, height: 1180 };
const OPERATOR = process.env.OPERATOR || 'operator.nfd@bryels-care.test';
const OTHER = process.env.OTHER || 'checker.nfd@bryels-care.test';
const SUPERVISOR = process.env.SUPERVISOR || 'manager.nfd@bryels-care.test';
const results = [];
const watched = [];
let browser;

async function step(name, fn) {
  const t = Date.now();
  try {
    await fn();
    results.push([name, 'ok']);
    console.log('ok  ', name, `${Date.now() - t} ms`);
  } catch (e) {
    results.push([name, 'FAIL', e.message.split('\n')[0]]);
    console.log('FAIL', name, e.message.split('\n').slice(0, 3).join(' | '));
    for (const p of watched) {
      const t = await p.locator('body').innerText().catch(() => '');
      const flat = t.replace(/\s+/g, ' ');
      console.log('  page', p.url(), '\n  ', flat.slice(0, 1200), '\n  …', flat.slice(-900));
    }
    throw e;
  }
}
async function waitFor(fn, label, timeout = 45000) {
  const end = Date.now() + timeout;
  for (;;) {
    const v = await fn().catch(() => null);
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out: ${label}`);
    await new Promise((r) => setTimeout(r, 500));
  }
}
async function ctxFor(viewport) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 2, locale: 'en-PH', timezoneId: 'Asia/Manila', serviceWorkers: 'allow', hasTouch: viewport.width < 900 });
  context.setDefaultTimeout(30000);
  await context.addInitScript(autoConfirm);
  return context;
}
async function signIn(page, email) {
  await page.goto(BASE + '/sign-in');
  await page.fill('#email', email);
  await page.fill('#password', PW);
  await page.click('button[type=submit]');
  await page.waitForURL('**/dashboard', { timeout: 60000 });
}
async function signOutVia(page) {
  await page.getByTestId('account-menu').click();
  await page.getByRole('button', { name: 'Sign out', exact: true }).first().click();
}
async function shot(page, name) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, name + '.png') });
}
async function noSideScroll(page, label) {
  const { w, vw } = await page.evaluate(() => ({ w: document.scrollingElement.scrollWidth, vw: window.innerWidth }));
  if (w > vw) throw new Error(`${label}: page is ${w}px wide at a ${vw}px viewport`);
}
async function swReady(page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await waitFor(() => page.evaluate(() => !!navigator.serviceWorker.controller), 'service worker controls the page', 20000).catch(async () => {
    await page.reload();
    await waitFor(() => page.evaluate(() => !!navigator.serviceWorker.controller), 'service worker controls the page after reload', 20000);
  });
}
const connection = (page) => page.getByTestId('connection').first();
async function userId(email) {
  return (await sql`select id from users where email = ${email}`)[0].id;
}
/** The person's own store on the phone (ADR-146): rows of the outbox. */
async function outbox(page, uid) {
  return page.evaluate((name) => new Promise((res) => {
    const r = indexedDB.open(name);
    r.onupgradeneeded = () => {};
    r.onsuccess = () => {
      try {
        const t = r.result.transaction('outbox').objectStore('outbox').getAll();
        t.onsuccess = () => res(t.result.map((e) => ({ id: e.id, status: e.status, type: e.type, key: e.idempotencyKey, recordKey: e.recordKey, summary: e.summary })));
        t.onerror = () => res([]);
      } catch {
        res([]);
      }
    };
    r.onerror = () => res([]);
  }), 'bc-offline-u-' + uid);
}

async function toWeigh(page) {
  // Get materials of the lotion order, the clean-area check, then the Weigh page (lite demo).
  await page.goto(BASE + '/dashboard');
  const card = page.getByTestId('floor-task').filter({ hasText: 'Aloe Hand Lotion 250 mL' }).first();
  await card.waitFor();
  await card.getByRole('link').first().click();
  await page.waitForURL(/\/materials\?batch=|\/step\/|\/weigh/);
  const u = new URL(page.url());
  const orderId = u.pathname.split('/')[3];
  const batchId = u.searchParams.get('batch');
  if (/\/materials/.test(u.pathname)) {
    const total = Number((await page.getByTestId('pick-progress').innerText()).match(/of (\d+) taken/)[1]);
    for (let i = 1; i <= total; i++) {
      await page.locator('button[aria-pressed=false]', { hasText: 'Taken' }).first().click();
      if (i < total) await page.getByTestId('pick-progress').getByText(`${i} of ${total} taken`).waitFor();
    }
    await page.getByRole('link', { name: 'Next: Check the area is clean', exact: true }).click();
    await page.waitForURL(/\/step\/\d+/);
  }
  if (/\/step\//.test(page.url())) {
    await page.getByRole('button', { name: 'All OK', exact: true }).click();
    await page.waitForTimeout(1500);
  }
  return { orderId, batchId, weighUrl: `/production/orders/${orderId}/weigh?batch=${batchId}` };
}

/** Fills the open Weigh card (scan the lot label, type the target). Returns the card and the ingredient. */
async function fillWeigh(page, name = null) {
  if (name) {
    await page.locator('nav[aria-label="Ingredients"] button', { hasText: name }).first().click();
  }
  const card = page.getByTestId('weigh-card').first();
  await card.waitFor();
  const lot = (await card.getByTestId('weigh-lot').innerText()).match(/L-\d{4}-\d{5}/)[0];
  const targetText = (await card.getByTestId('weigh-target').innerText()).replace(/,/g, '');
  const target = targetText.match(/([\d.]+)\s*(kg|g|mL|\S+)/);
  await page.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
  await page.keyboard.type(`BC:LOT:${lot}`, { delay: 4 });
  await page.keyboard.press('Enter');
  await card.getByTestId('lot-confirmed').waitFor();
  const f = card.getByTestId('keypad-field').first();
  await f.click();
  await f.pressSequentially(target[1]);
  return { card, name: (await card.getAttribute('aria-label')).replace(/^Weigh /, ''), lot, qty: target[1] };
}
const lineOf = async (batchId, materialName) =>
  (await sql`select bm.id, bm.status, (select count(*)::int from dispense_records d where d.batch_material_id = bm.id) n from batch_materials bm join materials m on m.id = bm.material_id where bm.batch_id = ${batchId} and m.name = ${materialName}`)[0];

(async () => {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  const opId = await userId(OPERATOR);
  const otherId = await userId(OTHER);
  const phoneCtx = await ctxFor(PHONE);
  const phone = await phoneCtx.newPage();
  watched.push(phone);
  let w;
  let first;

  // ------------------------------------------------------------------ 1. weigh offline → reload → online sends once
  await step('phone: the top line says Online, always visible', async () => {
    await signIn(phone, OPERATOR);
    await swReady(phone);
    await waitFor(async () => (await connection(phone).innerText()).trim() === 'Online', 'Online');
    w = await toWeigh(phone);
    await phone.goto(BASE + w.weighUrl);
    await phone.getByTestId('weigh-card').first().waitFor();
    await noSideScroll(phone, 'weigh page 390');
  });

  await step('phone offline: the line says Offline and Save keeps the weighing on the phone', async () => {
    first = await fillWeigh(phone);
    await phoneCtx.setOffline(true);
    await waitFor(async () => /^Offline/.test((await connection(phone).innerText()).trim()), 'Offline');
    await first.card.getByRole('button', { name: 'Save', exact: true }).click();
    await phone.getByTestId('weigh-saved').waitFor();
    const msg = await phone.getByTestId('weigh-saved').innerText();
    if (!/saved on this phone\. It will be sent when Wi-Fi is back/i.test(msg)) throw new Error('queued words: ' + msg);
    await waitFor(async () => (await connection(phone).innerText()).trim() === 'Offline · 1', 'Offline · 1');
    await phone.getByTestId('connection-strip').waitFor();
    const rows = await outbox(phone, opId);
    if (rows.length !== 1 || rows[0].status !== 'pending' || rows[0].type !== 'production.dispense_record.create') throw new Error('outbox: ' + JSON.stringify(rows));
    await noSideScroll(phone, 'weigh page offline 390');
    await shot(phone, 'after-1-weigh-saved-offline-phone');
  });

  await step('phone offline reload: the Offline page opens with the weighing waiting', async () => {
    await phone.reload().catch(() => {});
    await phone.getByRole('heading', { name: 'Offline', exact: true }).waitFor();
    await phone.getByRole('button', { name: /^Waiting to send · 1$/ }).click();
    await phone.getByTestId('offline-queue').getByText(first.name).waitFor();
    await noSideScroll(phone, 'offline page 390');
    await shot(phone, 'after-2-offline-page-after-reload-phone');
  });

  await step('back online: sent once, the Weigh page shows the line weighed', async () => {
    await phoneCtx.setOffline(false);
    await phone.goto(BASE + w.weighUrl);
    await waitFor(async () => (await outbox(phone, opId)).every((e) => e.status === 'synced'), 'sent', 60000);
    const row = await lineOf(w.batchId, first.name);
    if (row.n !== 1) throw new Error('dispense records: ' + row.n);
    const key = (await outbox(phone, opId))[0].key;
    const cmds = await sql`select status from sync_commands where idempotency_key = ${key}`;
    if (cmds.length !== 1 || cmds[0].status !== 'applied') throw new Error('sync commands: ' + JSON.stringify(cmds));
    await phone.goto(BASE + w.weighUrl);
    await waitFor(async () => (await connection(phone).innerText()).trim() === 'Online', 'Online again');
    if (await phone.locator('nav[aria-label="Ingredients"]').getByText('waiting to send').count()) throw new Error('still shown as waiting');
  });

  // ------------------------------------------------------------------ 2. conflict from two devices
  let second;
  await step('the same line weighed offline on the phone and online on a tablet: Could not save, with why and what to do', async () => {
    await phone.goto(BASE + w.weighUrl);
    second = await fillWeigh(phone);
    await phoneCtx.setOffline(true);
    await second.card.getByRole('button', { name: 'Save', exact: true }).click();
    await phone.getByTestId('weigh-saved').waitFor();
    // The same person on a tablet, online, weighs the same ingredient.
    const tabCtx = await ctxFor(TABLET);
    const tab = await tabCtx.newPage();
    await signIn(tab, OPERATOR);
    await tab.goto(BASE + w.weighUrl);
    const g = await fillWeigh(tab, second.name);
    await g.card.getByRole('button', { name: 'Save', exact: true }).click();
    await tab.getByTestId('weigh-saved').waitFor();
    await tabCtx.close();
    // The phone comes back: its weighing cannot be saved.
    await phoneCtx.setOffline(false);
    await phone.goto(BASE + '/sync');
    await waitFor(async () => /not saved/.test(await connection(phone).innerText()), 'indicator says could not be saved', 60000);
    await phone.reload();
    const problem = phone.getByTestId('problem').first();
    await problem.waitFor();
    const text = await problem.innerText();
    if (!/Why:/.test(text) || !/What to do:/.test(text)) throw new Error('problem words: ' + text);
    const row = await lineOf(w.batchId, second.name);
    if (row.n !== 1) throw new Error('dispense records after conflict: ' + row.n);
    await noSideScroll(phone, 'waiting to send 390');
    await shot(phone, 'after-3-could-not-save-phone');
  });

  await step('the supervisor sees the same words and discards it with a note (audited)', async () => {
    const supCtx = await ctxFor(TABLET);
    const sup = await supCtx.newPage();
    watched.push(sup);
    await signIn(sup, SUPERVISOR);
    const [conf] = await sql`select c.id from sync_conflicts c where c.user_id = ${opId} and c.status = 'open' order by c.created_at desc limit 1`;
    await sup.goto(BASE + '/sync/conflicts/' + conf.id);
    await sup.getByText('What to do:').first().waitFor();
    await noSideScroll(sup, 'conflict page 820');
    await shot(sup, 'after-4-supervisor-check-tablet');
    const form = sup.locator('form', { has: sup.getByRole('button', { name: "Discard the device's change" }) });
    await form.locator('textarea[name=note]').fill('Weighed again on the tablet; the phone copy is not needed');
    await form.getByRole('button', { name: "Discard the device's change" }).click();
    const yes = sup.getByRole('button', { name: 'Yes, continue', exact: true }).first();
    await yes.waitFor({ timeout: 5000 }).then(() => yes.click()).catch(() => {});
    await waitFor(async () => (await sql`select status from sync_conflicts where id = ${conf.id}`)[0].status === 'resolved_discarded', 'discarded');
    const ev = await sql`select count(*)::int n from audit_events where action = 'platform.sync_conflict.resolved' and entity_id = ${conf.id}`;
    if (ev[0].n !== 1) throw new Error('audit');
    await supCtx.close();
    await phone.goto(BASE + '/sync');
    await waitFor(async () => (await connection(phone).innerText()).trim() === 'Online', 'Online after the check', 60000);
  });

  // ------------------------------------------------------------------ 3. sign-out with unsent work
  let third;
  await step('sign-out with unsent work: listed, kept for the person', async () => {
    await phone.goto(BASE + w.weighUrl);
    third = await fillWeigh(phone);
    // The Wi-Fi is bad: nothing reaches the sending address.
    await phone.route('**/api/v1/sync/**', (r) => r.abort());
    await phoneCtx.setOffline(true);
    await third.card.getByRole('button', { name: 'Save', exact: true }).click();
    await phone.getByTestId('weigh-saved').waitFor();
    await phoneCtx.setOffline(false);
    await signOutVia(phone);
    const dialog = phone.getByRole('dialog', { name: '1 thing not sent yet' });
    await dialog.waitFor();
    await dialog.getByTestId('unsent-list').getByText(third.name).waitFor();
    await noSideScroll(phone, 'sign-out warning 390');
    await shot(phone, 'after-5-sign-out-keeps-unsent-phone');
    await dialog.getByRole('button', { name: 'Sign out (keep them)' }).click();
    await phone.waitForURL('**/sign-in**');
    const rows = (await outbox(phone, opId)).filter((e) => e.status === 'pending');
    if (rows.length !== 1) throw new Error('kept on the phone: ' + JSON.stringify(rows));
    await phone.unroute('**/api/v1/sync/**');
  });

  await step('the next person on the phone does not see or send it', async () => {
    await signIn(phone, OTHER);
    await phone.goto(BASE + '/sync');
    await waitFor(async () => (await connection(phone).innerText()).trim() === 'Online', 'Online for the next person');
    if (await phone.getByTestId('outbox-list').count()) throw new Error('the next person sees the first person\'s work');
    const key = (await outbox(phone, opId)).find((e) => e.status === 'pending').key;
    const sent = await sql`select count(*)::int n from sync_commands where idempotency_key = ${key}`;
    if (sent[0].n !== 0) throw new Error('sent under the next person');
    if ((await outbox(phone, otherId)).length) throw new Error('copied into the next person\'s store');
    await signOutVia(phone);
    await phone.waitForURL('**/sign-in**');
  });

  await step('the first person signs in again: it is sent, as them', async () => {
    await signIn(phone, OPERATOR);
    await waitFor(async () => (await outbox(phone, opId)).every((e) => e.status !== 'pending' && e.status !== 'syncing'), 'sent after sign-in', 60000);
    const row = await lineOf(w.batchId, third.name);
    if (row.n !== 1) throw new Error('dispense records: ' + row.n);
    const by = await sql`select d.operator_id from dispense_records d where d.batch_material_id = ${row.id}`;
    if (by[0].operator_id !== opId) throw new Error('not recorded as the operator');
  });

  await step('For IT: Check this phone says OK line by line (tablet 820)', async () => {
    const itCtx = await ctxFor(TABLET);
    const it = await itCtx.newPage();
    watched.push(it);
    await signIn(it, SUPERVISOR);
    await swReady(it);
    await it.goto(BASE + '/sync');
    await it.getByTestId('for-it').locator('summary').click();
    await it.getByTestId('phone-check').click();
    const result = it.getByTestId('phone-check-result');
    await result.waitFor();
    const text = await result.innerText();
    for (const label of ['App saved on this phone', 'Offline page saved', 'Phone can keep your work', 'Offline data for this site']) {
      if (!text.includes(label)) throw new Error('missing line ' + label + ': ' + text);
    }
    if (!/App saved on this phone\s+OK/.test(text) || !/Phone can keep your work\s+OK/.test(text)) throw new Error('phone check: ' + text);
    await noSideScroll(it, 'waiting to send 820');
    await result.scrollIntoViewIfNeeded();
    await shot(it, 'after-6-phone-check-for-it-tablet');
    await itCtx.close();
  });

  await browser.close();
  await sql.end();
  const failed = results.filter((r) => r[1] !== 'ok');
  console.log(`\n${results.length - failed.length}/${results.length} steps ok`);
  process.exit(failed.length ? 1 : 0);
})().catch(async (e) => {
  console.error(e);
  await browser?.close().catch(() => {});
  await sql.end().catch(() => {});
  process.exit(1);
});
