/* QA6 W-05 browser check: a form keeps what the person typed after a server error (React 19 resets a form after its
 * action; src/ui/form.tsx cancels that reset when the form shows an error). Two forms of different kinds:
 *  1. Set-up › Shelves, add a shelf with a code already used (the shared ActionForm of master data).
 *  2. Ask to buy something with the amount "abc" (the request form).
 * Lite demo, production build:  BASE_URL=http://localhost:3000 NODE_PATH=$(npm root -g) node tests/e2e/keep-typed.cjs
 */
const { chromium } = require('playwright');
const fs = require('fs');

const BASE = process.env.BASE_URL || 'http://localhost:3000';
let failed = 0;
const check = (ok, what) => {
  console.log(ok ? 'ok  ' : 'FAIL', what);
  if (!ok) failed++;
};

async function asUser(browser, email, viewport) {
  const ctx = await browser.newContext({ viewport, locale: 'en-PH', timezoneId: 'Asia/Manila' });
  const page = await ctx.newPage();
  await page.goto(BASE + '/sign-in');
  await page.fill('#email', email);
  await page.fill('#password', 'demo1234');
  await page.click('button[type=submit]');
  await page.waitForURL((u) => !u.pathname.startsWith('/sign-in'), { timeout: 30000 });
  return { ctx, page };
}

(async () => {
  const browser = await chromium.launch({ executablePath: fs.existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined, args: ['--no-sandbox'] });
  try {
    const d = await asUser(browser, 'manager.nfd@bryels-care.test', { width: 1440, height: 900 });
    await d.page.goto(BASE + '/masterdata/locations#add');
    await d.page.waitForLoadState('networkidle');
    await d.page.evaluate(() => document.querySelectorAll('details').forEach((x) => (x.open = true)));
    const name = d.page.locator('form input[name=name]').last();
    const code = d.page.locator('form input[name=code]').last();
    await name.fill('Typed shelf name (keep me)');
    await code.fill('RM-01');
    await d.page.getByRole('button', { name: 'Add shelf' }).click();
    await d.page.locator('[data-field-error], [role=alert]').first().waitFor({ timeout: 15000 });
    await d.page.waitForTimeout(500);
    check((await name.inputValue()) === 'Typed shelf name (keep me)', 'shelf: the name is kept after "code already used"');
    check((await code.inputValue()) === 'RM-01', 'shelf: the code is kept');
    await d.ctx.close();

    const j = await asUser(browser, 'procurement@bryels-care.test', { width: 390, height: 844 });
    await j.page.goto(BASE + '/procurement/requests/new');
    await j.page.waitForLoadState('networkidle');
    const sel = j.page.locator('main select').first();
    await sel.selectOption({ index: 1 });
    const item = await sel.inputValue();
    const why = j.page.locator('main textarea').first();
    await why.fill('Keep this reason');
    await j.page.locator('main input[inputmode=decimal]').first().fill('abc');
    await j.page.getByRole('button', { name: /Send for approval|Save/ }).last().click();
    await j.page.locator('[data-field-error], [role=alert]').first().waitFor({ timeout: 15000 });
    await j.page.waitForTimeout(500);
    check((await why.inputValue()) === 'Keep this reason', 'request: the reason is kept after a refused amount');
    check((await sel.inputValue()) === item, 'request: the item is kept');
    await j.ctx.close();
  } finally {
    await browser.close();
  }
  console.log(failed ? `${failed} FAILED` : 'all done');
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
