/* Hold a prayer to move it (Dec 12). His words: "allow in the prayer location to be able to hold prayers and move them
   up in priority." A real finger (touch events through the browser): hold, lift, slide, drop; a quick swipe still
   scrolls and moves nothing; a tap still opens it; "Move to the top" in its sheet; a mouse on a computer; the Morning.
   Run:  npx vite build --mode e2e --outDir <dir> && npx vite preview --outDir <dir> --port 4181 &
         URL=http://localhost:4181/ node tests/e2e/prayers-move.e2e.cjs */
const { chromium } = require('playwright');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const URL = process.env.URL || 'http://localhost:4181/';
const SHOTS = process.env.SHOTS, THEME = process.env.THEME || 'light';

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, hasTouch: true, isMobile: true, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
  await ctx.addInitScript((t) => { try { localStorage.setItem('nest:theme-mode', t); } catch (e) {} }, THEME);
  await ctx.route('https://api.open-meteo.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.clock.install({ time: new Date('2026-12-12T17:05:00Z') });
  await p.goto(URL + '?open=prayers'); await p.waitForTimeout(1400);
  const cdp = await ctx.newCDPSession(p);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const names = () => p.locator('.prayers .mo-pray-t b').allInnerTexts();
  const NAMES = ['Abby and the baby', 'Dad', 'Pastor Ben', "Sarah's mom", 'The Harpers', 'Church staff', 'Aaron', 'Kids ministry', 'The camp kids', 'Neighbors on 4th'];
  for (const t of NAMES) { await p.fill('.prayers .mo-add input', t); await p.keyboard.press('Enter'); await p.waitForTimeout(120); }
  await p.locator('.prayers .mo-pray-t').nth(1).click(); await p.waitForTimeout(300);
  await p.fill('.pr-notes', 'Back surgery Jan 6'); await p.click('.sheet-actions >> text=Done'); await p.waitForTimeout(300);
  assert(JSON.stringify(await names()) === JSON.stringify(NAMES), 'ten on the list, in the order added');
  assert(/hold one to move it/.test(await p.locator('.prayers .lede').innerText()), 'the list says how');
  const mid = async (i) => { const r = await p.locator('.prayers .mo-pray').nth(i).boundingBox(); return { x: r.x + r.width * 0.6, y: r.y + r.height / 2 }; };

  // Hold "Pastor Ben" (3rd), lift, slide above the first, drop.
  let a = await mid(2), top = await mid(0);
  await touch('touchStart', a.x, a.y); await p.waitForTimeout(480);
  assert(await p.locator('.prayers .mo-pray.lifted').count() === 1, 'a hold lifts it');
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/prayers-move-lift-${THEME}.png` });
  for (let i = 1; i <= 8; i++) { await touch('touchMove', a.x, a.y + ((top.y - 20 - a.y) * i) / 8); await p.waitForTimeout(20); }
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/prayers-move-drag-${THEME}.png` });
  await touch('touchEnd'); await p.waitForTimeout(500);
  assert(JSON.stringify((await names()).slice(0, 3)) === JSON.stringify(['Pastor Ben', 'Abby and the baby', 'Dad']), 'dropped at the top: ' + (await names()).slice(0, 3).join(' · '));
  assert(await p.locator('.sheet:has(.pr-title)').count() === 0 && await p.locator('.prayers .mo-pray.on').count() === 0, 'the hold opened nothing and checked nothing');

  // Down: hold "Abby and the baby" (now 2nd) and drop it 3 rows lower.
  a = await mid(1); const four = await mid(4);
  await touch('touchStart', a.x, a.y); await p.waitForTimeout(480);
  for (let i = 1; i <= 8; i++) { await touch('touchMove', a.x, a.y + ((four.y + 4 - a.y) * i) / 8); await p.waitForTimeout(20); }
  await touch('touchEnd'); await p.waitForTimeout(500);
  assert(JSON.stringify((await names()).slice(0, 5)) === JSON.stringify(['Pastor Ben', 'Dad', "Sarah's mom", 'The Harpers', 'Abby and the baby']), 'moved down: ' + (await names()).slice(0, 5).join(' · '));

  // A quick swipe scrolls the list and moves nothing.
  const before = JSON.stringify(await names());
  const sheetEl = p.locator('.sheet.prayers');
  const s0 = await sheetEl.evaluate((e) => e.scrollTop);
  a = await mid(6);
  await touch('touchStart', a.x, a.y); for (let i = 1; i <= 6; i++) { await touch('touchMove', a.x, a.y - i * 40); await p.waitForTimeout(16); } await touch('touchEnd'); await p.waitForTimeout(500);
  const s1 = await sheetEl.evaluate((e) => e.scrollTop);
  assert(JSON.stringify(await names()) === before && await p.locator('.prayers .mo-pray.lifted').count() === 0, 'a quick swipe moves nothing');
  assert(s1 > s0, `and still scrolls (${s0} → ${s1})`);
  await sheetEl.evaluate((e) => { e.scrollTop = 0; }); await p.waitForTimeout(200);

  // A tap still opens it; "Move to the top" from its sheet.
  await p.locator('.prayers .mo-pray-t', { hasText: 'Neighbors on 4th' }).tap(); await p.waitForTimeout(400);
  assert(await p.locator('.pr-title').inputValue() === 'Neighbors on 4th', 'a tap opens it');
  await p.click('.pr-top'); await p.waitForTimeout(300);
  await p.click('.sheet-actions >> text=Done'); await p.waitForTimeout(400);
  assert((await names())[0] === 'Neighbors on 4th', 'Move to the top');
  await p.locator('.prayers .mo-pray-t').first().tap(); await p.waitForTimeout(400);
  assert(await p.locator('.pr-top').count() === 0, 'the first one has no "Move to the top"');
  await p.click('.sheet-actions >> text=Done'); await p.waitForTimeout(300);

  // It stays, and the Morning shows the same order (and moves the same way).
  await p.goto(URL + '?open=morning'); await p.waitForTimeout(1300);
  await p.click('.flow-foot >> text=Begin'); await p.waitForTimeout(250); await p.click('.flow-foot >> text=Next'); await p.waitForTimeout(400);
  const mo = await p.locator('.mo-pray-t b').allInnerTexts();
  assert(JSON.stringify(mo.slice(0, 3)) === JSON.stringify(['Neighbors on 4th', 'Pastor Ben', 'Dad']), 'the Morning: the same order after a reload');
  assert(await p.locator('.mo-pray-t small').first().innerText() === 'Back surgery Jan 6', 'notes still with Dad');
  const m3 = await p.locator('.mo-pray').nth(2).boundingBox(), m1 = await p.locator('.mo-pray').nth(0).boundingBox();
  await touch('touchStart', m3.x + 200, m3.y + m3.height / 2); await p.waitForTimeout(480);
  for (let i = 1; i <= 6; i++) { await touch('touchMove', m3.x + 200, m3.y + m3.height / 2 + ((m1.y - 10 - (m3.y + m3.height / 2)) * i) / 6); await p.waitForTimeout(20); }
  await touch('touchEnd'); await p.waitForTimeout(500);
  assert((await p.locator('.mo-pray-t b').allInnerTexts())[0] === 'Dad', 'the Morning: hold and move too');
  assert(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await ctx.close();

  // A mouse on a computer: press, hold, drag, let go.
  const c2 = await b.newContext({ viewport: { width: 1100, height: 900 }, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
  await c2.route('https://api.open-meteo.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
  const q = await c2.newPage();
  await q.goto(URL + '?open=prayers'); await q.waitForTimeout(1200);
  for (const t of ['First', 'Second', 'Third']) { await q.fill('.prayers .mo-add input', t); await q.keyboard.press('Enter'); await q.waitForTimeout(120); }
  const r3 = await q.locator('.prayers .mo-pray').nth(2).boundingBox(), r1 = await q.locator('.prayers .mo-pray').nth(0).boundingBox();
  await q.mouse.move(r3.x + 200, r3.y + r3.height / 2); await q.mouse.down(); await q.waitForTimeout(480);
  for (let i = 1; i <= 6; i++) { await q.mouse.move(r3.x + 200, r3.y + r3.height / 2 + ((r1.y - 10 - (r3.y + r3.height / 2)) * i) / 6); await q.waitForTimeout(20); }
  await q.mouse.up(); await q.waitForTimeout(500);
  assert(JSON.stringify(await q.locator('.prayers .mo-pray-t b').allInnerTexts()) === '["Third","First","Second"]', 'a mouse can move them too');
  assert(await q.locator('.sheet:has(.pr-title)').count() === 0, 'and the drop opens nothing');
  await b.close();
  console.log('\nPrayers move e2e: all passed');
})().catch((e) => { console.error(e); process.exit(1); });
