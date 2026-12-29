/* The side panel (Dec 12). His words: "instead of using the bottom bar, we do a side panel. Swipe to load into a side
   panel." His picks: from the left; places + his rhythms; Talk floats at the bottom right.
   Checks: the bar is gone; the menu button and a real finger swipe from the left edge open it; a swipe left, a tap
   outside and Escape close it; places and rhythms go where they say; it doesn't open over a sheet; on Body (a frame
   that keeps its own touches) the edge strip still catches the swipe; Talk floats clear of the panel and content.
   Run:  npx vite build --mode e2e --outDir <dir> && npx vite preview --outDir <dir> --port 4181 &
         SEED=/tmp/seed.json URL=http://localhost:4181/ node tests/e2e/side.e2e.cjs */
const { chromium } = require('playwright');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const URL = process.env.URL || 'http://localhost:4181/';
const SHOTS = process.env.SHOTS, THEME = process.env.THEME || 'light';
const W = Number(process.env.W || 390), H = Number(process.env.H || 844);

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: SHOTS ? 2 : 1, hasTouch: true, isMobile: true, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
  await ctx.addInitScript(() => { try { const f = JSON.parse(localStorage.getItem('nest:focus') || '{}'); localStorage.setItem('nest:focus', JSON.stringify({ ...f, extras: true })); } catch (e) {} }); // Body waits under Extras (Dec 13)
  await ctx.addInitScript((t) => { try { localStorage.setItem('nest:theme-mode', t); } catch (e) {} }, THEME);
  await ctx.route('https://api.open-meteo.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const shot = async (n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/side-${n}-${THEME}-${W}.png` }); };
  await p.clock.install({ time: new Date('2026-12-12T17:05:00Z') }); // Saturday 9:05 AM
  await p.goto(URL); await p.waitForTimeout(1400);
  const cdp = await ctx.newCDPSession(p);
  const touch = async (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const swipe = async (x0, x1, y = 420, steps = 8) => {
    await touch('touchStart', x0, y);
    for (let i = 1; i <= steps; i++) { await touch('touchMove', x0 + ((x1 - x0) * i) / steps, y + i); await p.waitForTimeout(16); }
    await touch('touchEnd'); await p.waitForTimeout(400);
  };
  const isOpen = () => p.evaluate(() => document.querySelector('.side').classList.contains('on'));
  const openMenu = async () => { await p.click('[aria-label="Open menu"]'); await p.waitForTimeout(350); };
  if (process.env.SEED) { await openMenu(); await p.click('.side-nav >> text=Head'); await p.waitForTimeout(300); await p.setInputFiles('input[type=file]', process.env.SEED); await p.waitForTimeout(900); await openMenu(); await p.click('.side-nav >> text=Today'); await p.waitForTimeout(500); }

  // No bottom bar; Talk floats at the bottom right.
  assert(await p.locator('.tabs').count() === 0, 'the bottom bar is gone');
  const fab = await p.locator('.talk-fab').boundingBox();
  assert(fab && fab.x + fab.width <= W - 12 && fab.y + fab.height <= H - 12 && fab.x > W / 2, `Talk floats bottom right (${Math.round(fab.x)},${Math.round(fab.y)})`);
  assert(!(await isOpen()), 'the panel starts closed');
  await shot('today');

  // The menu button.
  await openMenu();
  assert(await isOpen(), 'the menu button opens it');
  const items = (await p.locator('.side .side-i .side-w').allInnerTexts());
  assert(JSON.stringify(items) === JSON.stringify(items.indexOf('Close the day') === 3 ? ['Today', 'Head', 'Body', 'Close the day', 'Morning', 'Prayer list', 'Jobs', 'Checklists', 'Plan your week', 'Bills', 'Settings'] : ['Today', 'Head', 'Body', 'Morning', 'Close the day', 'Prayer list', 'Jobs', 'Checklists', 'Plan your week', 'Bills', 'Settings']), 'places, rhythms, Settings: ' + items.join(' · '));
  assert(await p.locator('.side-i.on .side-w').innerText() === 'Today' && await p.locator('.side-i[aria-current="page"]').count() === 1, 'where he is: filled and bold, and said to readers');
  const box = await p.locator('.side').boundingBox();
  assert(box.x === 0 && box.width <= 320 && box.width >= W * 0.6, `slides in from the left (${Math.round(box.width)} wide)`);
  await shot('open');

  // Places.
  await p.click('.side-nav >> text=Head'); await p.waitForTimeout(400);
  assert(!(await isOpen()) && await p.locator('.hnav[aria-label="Head lists"]').count() === 1, 'Head: opens it, and the panel closes');
  await shot('head');

  // A finger swipe from the left edge opens it, following the finger; a swipe left closes it.
  await touch('touchStart', 6, 420); for (let i = 1; i <= 4; i++) { await touch('touchMove', 6 + i * 30, 421); await p.waitForTimeout(16); }
  const mid = await p.evaluate(() => getComputedStyle(document.querySelector('.side')).transform);
  assert(/matrix/.test(mid) && !/matrix\(1, 0, 0, 1, 0, 0\)/.test(mid), 'mid-swipe it follows the finger: ' + mid);
  for (let i = 5; i <= 9; i++) { await touch('touchMove', 6 + i * 30, 422); await p.waitForTimeout(16); }
  await touch('touchEnd'); await p.waitForTimeout(400);
  assert(await isOpen(), 'a swipe from the left edge opens it');
  await swipe(260, 40);
  assert(!(await isOpen()), 'a swipe left closes it');
  await swipe(6, 60); // a short, slow nudge
  assert(!(await isOpen()), 'a little nudge from the edge springs back');
  await swipe(200, 360);
  assert(!(await isOpen()), 'a swipe that starts mid-screen does not open it (task rows swipe there)');
  await openMenu(); await p.mouse.click(W - 20, 300); await p.waitForTimeout(350);
  assert(!(await isOpen()), 'a tap outside closes it');
  await openMenu(); await p.keyboard.press('Escape'); await p.waitForTimeout(350);
  assert(!(await isOpen()), 'Escape closes it');

  // Rhythms.
  await openMenu(); await p.click('.side-nav >> text=Prayer list'); await p.waitForTimeout(500);
  assert(await p.locator('.sheet.prayers').count() === 1, 'Prayer list opens');
  await swipe(6, 300);
  assert(!(await isOpen()), 'it never opens over a sheet');
  await p.click('.prayers .sheet-x'); await p.waitForTimeout(300);
  await openMenu(); await p.click('.side-nav >> text=Morning'); await p.waitForTimeout(500);
  assert(await p.locator('.flow[aria-label="Morning"], .flow >> text=Good morning').count() >= 1, 'Morning opens');
  await p.click('.flow [aria-label="Close"]').catch(() => {}); await p.waitForTimeout(300);
  await openMenu(); await p.click('.side-nav >> text=Plan your week'); await p.waitForTimeout(500);
  assert(await p.locator('.flow').count() === 1, 'Plan your week opens');
  await p.click('.flow [aria-label="Close"]').catch(() => {}); await p.waitForTimeout(300);
  await openMenu(); await p.click('.side-nav >> text=Bills'); await p.waitForTimeout(600);
  assert(await p.locator('[role="dialog"][aria-label="Bills"]').count() === 1, 'Bills opens');
  await p.click('[role="dialog"][aria-label="Bills"] .sheet-x'); await p.waitForTimeout(300);
  await openMenu(); await p.click('.side-nav >> text=Settings'); await p.waitForTimeout(400);
  assert(/^settings$/i.test(await p.locator('.top h1').first().innerText().catch(() => '')), 'Settings: ' + (await p.locator('.top').allInnerTexts().catch(() => [])).join(' | ').replace(/\s+/g, ' ').slice(0, 100));
  await shot('settings');

  // Body: its screens are a frame that keeps its own touches; the edge strip still catches the swipe.
  await openMenu(); await p.click('.side-nav >> text=Body'); await p.waitForTimeout(1500);
  assert(await p.locator('.edge-grab').count() === 1, 'Body: an edge strip over the frame');
  await swipe(6, 300);
  assert(await isOpen(), 'Body: a swipe from the left edge opens it');
  await p.click('.side-x'); await p.waitForTimeout(300);
  const frame = await p.locator('iframe.bodyframe').boundingBox();
  const fab2 = await p.locator('.talk-fab').boundingBox();
  assert(frame.y + frame.height <= fab2.y + 1, `Body: the frame stops above Talk (${Math.round(frame.y + frame.height)} ≤ ${Math.round(fab2.y)})`);
  await shot('body');

  // Talk opens from the floating button.
  await p.click('[aria-label^="Talk to Perch"]'); await p.waitForTimeout(400);
  assert(await p.locator('.sheet.talk').count() === 1, 'the floating button opens Talk');

  assert(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log('\nSide panel e2e: all passed');
})().catch((e) => { console.error(e); process.exit(1); });
