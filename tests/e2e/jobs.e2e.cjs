/* A Tuesday job, start to paid (Dec 26).   Run:  URL=http://localhost:4181/ node tests/e2e/jobs.e2e.cjs */
const { chromium } = require('playwright');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const SHOTS = process.env.SHOTS, THEME = process.env.THEME || 'dark', URL0 = process.env.URL || 'http://localhost:4181/';
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles', permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.addInitScript((t) => { try { localStorage.setItem('nest:theme-mode', t); } catch (e) {} }, THEME);
  await ctx.route('https://api.open-meteo.com/**', (r) => r.fulfill({ status: 503, body: '' }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const shot = async (n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/jb-${n}-${THEME}.png` }); };
  const face = () => p.locator('.jb-face').innerText(), tot = () => p.locator('.jb-total b').innerText();
  await p.clock.install({ time: new Date('2026-12-29T17:00:00Z') }); await p.goto(URL0); await p.waitForTimeout(1500); // Tuesday 9:00
  assert(await p.locator('[aria-label="Start a job"]').count() === 1, 'handyman day: Start a job on Today'); await shot('today');
  await p.click('[aria-label="Start a job"]'); await p.waitForTimeout(600);
  assert(/^0:00:0\d$/.test(await face()) && await p.locator('.jb-clock.on').count() === 1, 'one tap: the clock is running'); 
  await p.fill('[aria-label="Whose job"]', 'dave Smith, deck repair'); await p.keyboard.press('Enter'); await p.waitForTimeout(400);
  assert(await p.locator('.jb-name h2').innerText() === 'Dave Smith' && await p.locator('.jb-name span').innerText() === 'deck repair', 'whose it is, said once');
  await p.clock.fastForward('02:10:00'); await p.waitForTimeout(1200); assert(/^2:10:0\d$/.test(await face()) && await tot() === '$112.50', 'two hours ten later: ' + await face() + ', ' + await tot()); await shot('running');
  await p.fill('[aria-label^="What you bought"]', 'deck screws 38'); await p.click('[aria-label="Add it"]'); await p.waitForTimeout(400); assert(await tot() === '$150.50', 'screws on it: ' + await tot());
  await p.click('.jb-go'); await p.waitForTimeout(400); const f = await face(); await p.clock.fastForward('00:40:00'); await p.waitForTimeout(500); assert(await face() === f, 'paused: lunch is not billed');
  await p.click('.jb-go'); await p.waitForTimeout(300); await p.click('.job .sheet-x'); await p.waitForTimeout(500);
  assert(/Dave Smith/.test(await p.locator('.jb-line').innerText()), 'Today shows the clock while it runs'); await shot('line');
  await p.reload(); await p.waitForTimeout(1500); assert(await p.locator('.jb-line').count() === 1, 'still running after a restart'); await p.click('.jb-l-main'); await p.waitForTimeout(500);
  await p.click("text=+ 15 min"); await p.waitForTimeout(300); assert(await tot() === '$163', 'nudged up a quarter hour: ' + await tot());
  await p.click("text=Job's done"); await p.waitForTimeout(600); const text = await p.locator('.jb-text').innerText(); assert(/^Salt and Light Constructs\nInvoice 1001 · .+\n\nHi Dave, the deck repair is done\./.test(text) && /Total: \$163\nThank you! Anthony$/.test(text), 'ready to text:\n   ' + text.replace(/\n/g, '\n   ')); await shot('done');
  const href = await p.locator('a[href^="sms:"]').getAttribute('href'); assert(decodeURIComponent(href.split('body=')[1]) === text, 'Text it carries the same words'); await p.click('text=Copy'); assert(await p.evaluate(() => navigator.clipboard.readText()) === text, 'or copy it');
  await p.locator('.toast').waitFor({ state: 'detached', timeout: 15000 }).catch(() => {}); await p.click('.job .sheet-x'); await p.waitForTimeout(400);
  await p.click('[aria-label="Open menu"]'); await p.waitForTimeout(300); await p.click('.side-nav >> text=Jobs'); await p.waitForTimeout(500); assert(/\$163 to collect from Dave Smith/.test(await p.locator('.jobs .lede').innerText()), 'what is owed, up top'); await shot('list');
  await p.click('.rm-row'); await p.waitForTimeout(500); await p.click('.jb-acts >> text=Paid'); await p.waitForTimeout(500); assert(await p.locator('text=Not paid after all').count() === 1, 'paid');
  assert(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
