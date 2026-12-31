/* Date day (Dec 15): "It's a date!" once a week, Monday or Tuesday, picked on Sunday. No set time, nothing saved.
   Sunday: Plan your week asks which day. Tuesday: Today says "Pull a card from It's a date!" until he taps it done.
   A Monday with nothing picked: Today asks Today / Tomorrow / Skip. Talk: "date day Tuesday".
   Run:  npx vite build --mode e2e --outDir <dir> && npx vite preview --outDir <dir> --port 4181 &
         URL=http://localhost:4181/ node tests/e2e/dateday.e2e.cjs */
const { chromium } = require('playwright');
const { allStrips } = require('./help.cjs');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const SHOTS = process.env.SHOTS;
const URL0 = process.env.URL || 'http://localhost:4181/';
const THEME = process.env.THEME || 'light';
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
  await ctx.addInitScript((t) => { try { localStorage.setItem('nest:theme-mode', t); } catch (e) {} }, THEME);
  await ctx.route('https://api.open-meteo.com/**', (r) => r.fulfill({ status: 503, body: '' }));
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const shot = async (n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/dateday-${n}-${THEME}.png` }); };
  await p.clock.install({ time: new Date('2026-12-21T00:30:00Z') }); // Sunday Dec 20, 4:30 PM Pacific
  await p.goto(URL0 + '?open=week'); await p.waitForTimeout(1500);

  // Sunday: Plan your week asks which day.
  const pick = p.locator('.pw-date');
  assert(await pick.count() === 1 && /Date day/.test(await pick.innerText()), 'Plan your week: Date day');
  assert(JSON.stringify(await pick.locator('.chip').allInnerTexts()) === JSON.stringify(['Monday', 'Tuesday', 'Not this week']), 'Monday, Tuesday or not this week');
  await shot('sunday');
  await pick.locator('.chip >> text=Tuesday').click(); await p.waitForTimeout(400);
  assert(await pick.locator('.chip.on').innerText() === 'Tuesday', 'Tuesday picked');
  await shot('picked');
  await p.click('.flow [aria-label="Close"]').catch(() => p.keyboard.press('Escape')); await p.waitForTimeout(300);

  // Monday: nothing (it's Tuesday).
  await p.clock.setSystemTime(new Date('2026-12-21T17:00:00Z')); // Monday 9 AM
  await p.goto(URL0); await p.waitForTimeout(1200);
  assert(await p.locator('.dd-strip').count() === 0, 'Monday: no Date day line (it is Tuesday)');

  // Tuesday: the reminder, until he taps it done.
  await p.clock.setSystemTime(new Date('2026-12-22T17:00:00Z')); // Tuesday 9 AM
  await p.goto(URL0); await p.waitForTimeout(1200);
  await allStrips(p); const line = p.locator('.dd-strip');
  const box = await line.boundingBox();
  assert(box && box.height < 110, 'the line sits on two short rows, not squashed (' + Math.round(box && box.height) + 'px)');
  assert(await line.count() === 1 && /Pull a card from It's a date!/.test(await line.innerText()), "Tuesday: Pull a card from It's a date!");
  await shot('tuesday');
  await p.click('[aria-label="Date day done"]'); await p.waitForTimeout(400);
  assert(await line.count() === 0, 'done: the line steps aside');

  // Next Monday with nothing picked: Today asks.
  await p.clock.setSystemTime(new Date('2026-12-28T17:00:00Z')); // Monday Dec 28, 9 AM
  await p.goto(URL0); await p.waitForTimeout(1200);
  await allStrips(p); const ask = p.locator('.dd-ask');
  assert(await ask.count() === 1 && JSON.stringify(await ask.locator('.chip').allInnerTexts()) === JSON.stringify(['Today', 'Tomorrow', 'Skip']), 'Monday with nothing picked: Today / Tomorrow / Skip');
  await shot('ask');
  await ask.locator('.chip >> text=Today').click(); await p.waitForTimeout(500);
  assert(await p.locator('.dd-strip:not(.dd-ask)').count() === 1, 'Today it is');

  // Talk: "no date day this week" takes it back.
  await p.click('[aria-label="Talk to Perch"]'); await p.waitForTimeout(300);
  await p.fill('textarea.talk-in', 'no date day this week'); await p.waitForTimeout(300);
  await p.click('[aria-label="Send"]'); await p.waitForTimeout(700);
  assert(/No date day this week/.test(await p.locator('.talk').innerText()), 'Talk: no date day this week');
  assert(errs.length === 0, 'no page errors: ' + errs.join(' | '));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
