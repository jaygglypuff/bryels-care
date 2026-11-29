/* ADR-143 UI consistency audit walker (docs/qa/ui-audit.md). Signs in as each main role on the lite demo, opens every
 * entry of the role's menu at 1440 px (desktop), 820 px (tablet) and 390 px (phone), and records per page:
 *   the menu word, the page title (H1), the breadcrumb, horizontal scroll, a header that covers a table row (tablet),
 *   developer text on screen (snake_case words, ids, "PHP 1,234"), ISO dates, money without the ₱ helper look,
 *   the number of green buttons in the page header, error pages.
 * Output: JSON lines on stdout and (with SHOTS_DIR) screenshots. Read-only: it only opens pages.
 *   BASE=http://localhost:3711 node tests/e2e/ui-audit.cjs > audit.json
 * Options: ROLES=owner,sales (subset), WIDTHS=1440,390, SHOTS_DIR, LIMIT (pages per role).
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

function loadPlaywright() {
  try {
    return require('playwright');
  } catch {
    return require(path.join(execSync('npm root -g', { encoding: 'utf8' }).trim(), 'playwright'));
  }
}
const { chromium } = loadPlaywright();
const BASE = (process.env.BASE || 'http://localhost:3711').replace(/\/$/, '');
const ROLES = (process.env.ROLES || 'owner,sales,finance,warehouse.nfd,operator.nfd,qa.nfd').split(',');
const WIDTHS = (process.env.WIDTHS || '1440,820,390').split(',').map(Number);
const SHOTS = process.env.SHOTS_DIR || null;
const LIMIT = Number(process.env.LIMIT || 200);
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

async function signIn(browser, email, width) {
  const context = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : width < 1000 ? 1180 : 900 }, locale: 'en-PH', timezoneId: 'Asia/Manila', hasTouch: width < 1000 });
  context.setDefaultTimeout(90000);
  const page = await context.newPage();
  await page.goto(BASE + '/sign-in');
  await page.fill('#email', email);
  await page.fill('#password', 'demo1234');
  await page.click('button[type=submit]');
  await page.waitForURL('**/dashboard', { timeout: 120000 });
  return { context, page };
}

async function menuOf(page) {
  // ADR-143 R11: rare pages are folded under "More" in each area; open them all first.
  for (const b of await page.$$('[data-testid^="nav-more-"][aria-expanded="false"]')) await b.click().catch(() => {});
  return page.$$eval('[data-testid="side-menu"] a[href]', (as) => as.map((a) => ({ href: a.getAttribute('href'), label: a.textContent.trim().replace(/\s*\d+$/, '') })));
}

async function inspect(page, width) {
  return page.evaluate((width) => {
    const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    const main = document.querySelector('main') || document.body;
    const text = main.innerText;
    const h1 = [...document.querySelectorAll('main h1')].filter(vis).map((h) => h.innerText.trim());
    const crumb = document.querySelector('[data-testid="breadcrumb"]')?.innerText.replace(/\s+/g, ' ').trim() ?? null;
    const active = document.querySelector('[data-testid="side-menu"] [aria-current="page"]')?.textContent.trim() ?? null;
    const snake = [...new Set(text.match(/\b[a-z]{2,}_[a-z_]{2,}\b/g) || [])].slice(0, 8);
    const uuid = (text.match(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/g) || []).length;
    const iso = [...new Set(text.match(/(?<![\w-])20\d\d-\d\d-\d\d(?![\w-])/g) || [])].slice(0, 4);
    const php = (text.match(/\bPHP\s?\d/g) || []).length;
    const rawPeso = [...new Set(text.match(/₱\d{4,}(?:\.\d+)?\b/g) || [])].slice(0, 4);
    const draftWord = (text.match(/\bDraft\b/g) || []).length;
    const overflow = document.documentElement.scrollWidth - window.innerWidth;
    const head = document.querySelector('main .page-actions, main [data-testid="record-header"]');
    const greens = head ? [...head.querySelectorAll('a,button')].filter((b) => vis(b) && /(^|\s)bg-(primary|cta)(\s|$)/.test(b.className)).length : 0;
    const headButtons = head ? [...head.querySelectorAll(':scope a, :scope button')].filter((b) => vis(b) && /min-h-\[36px\]|min-h-\[32px\]/.test(b.className)).length : 0;
    // A sticky table header pushed down over the first row (tablet/phone): its top below the first row's top.
    let stickyOverlap = false;
    for (const t of document.querySelectorAll('main table')) {
      const th = t.querySelector('thead th');
      const tr = t.querySelector('tbody tr');
      if (th && tr && vis(th) && vis(tr)) {
        const a = th.getBoundingClientRect();
        const b = tr.getBoundingClientRect();
        if (a.bottom > b.top + 4) stickyOverlap = true;
      }
    }
    const nativeDate = document.querySelectorAll('main input[type="date"]').length;
    const errorPage = /This page could not be found|Application error|Something went wrong|Unhandled Runtime Error/.test(document.body.innerText);
    return { h1, crumb, active, snake, uuid, iso, php, rawPeso, draftWord, overflow, greens, headButtons, stickyOverlap, nativeDate, errorPage };
  }, width);
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  for (const role of ROLES) {
    const email = `${role}@bryels-care.test`;
    const desk = await signIn(browser, email, 1440);
    const menu = (await menuOf(desk.page)).filter((m) => m.href && m.href.startsWith('/')).slice(0, LIMIT);
    console.log(JSON.stringify({ role, menu: menu.map((m) => `${m.label} → ${m.href}`) }));
    await desk.context.close();
    for (const width of WIDTHS) {
      const s = await signIn(browser, email, width);
      for (const m of menu) {
        let status = 0;
        try {
          const r = await s.page.goto(BASE + m.href, { waitUntil: 'domcontentloaded', timeout: 180000 });
          status = r ? r.status() : 0;
          await s.page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => {});
          const facts = await inspect(s.page, width);
          console.log(JSON.stringify({ role, width, menu: m.label, href: m.href, status, ...facts }));
          if (SHOTS) await s.page.screenshot({ path: path.join(SHOTS, `${role}-${width}-${m.href.replace(/[^a-z0-9]+/gi, '_')}.png`) });
        } catch (e) {
          console.log(JSON.stringify({ role, width, menu: m.label, href: m.href, status, error: String(e.message).slice(0, 200) }));
        }
      }
      await s.context.close();
    }
    if (process.env.RECORDS) {
      // One record page per list (the first row), the help page and two missing pages, at desktop and phone.
      const s = await signIn(browser, email, 1440);
      const records = new Set();
      for (const m of menu) {
        try {
          await s.page.goto(BASE + m.href, { waitUntil: 'domcontentloaded' });
          const href = await s.page.evaluate(() => {
            const a = document.querySelector('main tbody tr[data-href]')?.getAttribute('data-href') || document.querySelector('main ul[aria-label] li a[href^="/"]')?.getAttribute('href');
            return a || null;
          });
          if (href && !menu.some((x) => x.href === href)) records.add(href);
        } catch {}
      }
      const extra = ['/help', '/this-page-does-not-exist', '/sales/00000000-0000-4000-8000-000000000000', '/procurement/orders/00000000-0000-4000-8000-000000000000'];
      for (const width of [1440, 390]) {
        const p = width === 1440 ? s : await signIn(browser, email, width);
        for (const href of [...records, ...extra]) {
          let status = 0;
          try {
            const r = await p.page.goto(BASE + href, { waitUntil: 'domcontentloaded', timeout: 180000 });
            status = r ? r.status() : 0;
            await p.page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
            const facts = await inspect(p.page, width);
            const extraFacts = await p.page.evaluate(() => ({
              recordHeader: !!document.querySelector('main [data-testid="record-header"]'),
              nextLine: !!document.querySelector('main .next-callout'),
              history: /\bHistory\b/.test(document.querySelector('main')?.innerText || ''),
              roleGuide: document.querySelector('[data-testid="role-guide"] h2')?.textContent || null,
              bodyStart: (document.querySelector('main')?.innerText || '').slice(0, 160).replace(/\s+/g, ' '),
            }));
            console.log(JSON.stringify({ role, width, record: true, href, status, ...facts, ...extraFacts }));
            if (SHOTS) await p.page.screenshot({ path: path.join(SHOTS, `rec-${role}-${width}-${href.replace(/[^a-z0-9]+/gi, '_').slice(0, 60)}.png`) });
          } catch (e) {
            console.log(JSON.stringify({ role, width, record: true, href, status, error: String(e.message).slice(0, 200) }));
          }
        }
        if (width !== 1440) await p.context.close();
      }
      await s.context.close();
    }
  }
  await browser.close();
})();
