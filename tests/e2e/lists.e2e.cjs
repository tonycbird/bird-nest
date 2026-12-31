/* Shift checklists (Dec 26, X2). Made by voice, started from a ready-made one, on Today when the shift starts, a tap a
   step, fresh the next week, and changed in one box.   Run:  URL=http://localhost:4181/ node tests/e2e/lists.e2e.cjs */
const { chromium } = require('playwright');
const { said } = require('./help.cjs');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const SHOTS = process.env.SHOTS, THEME = process.env.THEME || 'dark', URL0 = process.env.URL || 'http://localhost:4181/';
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
  await ctx.addInitScript((t) => { try { localStorage.setItem('nest:theme-mode', t); } catch (e) {} }, THEME);
  await ctx.route('https://api.open-meteo.com/**', (r) => r.fulfill({ status: 503, body: '' }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const shot = async (n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/cl-${n}-${THEME}.png` }); };
  await p.clock.install({ time: new Date('2027-01-03T14:40:00Z') }); // Sunday 6:40 AM Pacific: his shift started at 6:30
  await p.goto(URL0); await p.waitForTimeout(1200);
  assert(await p.locator('.cl-line').count() === 0, 'no checklists yet: Today stays as it was');

  // The menu: ready-made ones to start from.
  await p.click('[aria-label="Open menu"]'); await p.waitForTimeout(300); await p.click('.side-nav >> text=Checklists'); await p.waitForTimeout(500);
  assert(await p.locator('.cl-pick').count() === 3, 'three to start from');
  await shot('start');
  await p.click('.cl-pick >> text=Saturday close'); await p.waitForTimeout(400);
  assert(await p.locator('.cl-name').inputValue() === 'Saturday close' && await p.locator('.cl-d.on').innerText() === 'S', 'its name, its day');
  await p.fill('.cl-text', 'Every room empty\nTrash out\nDoors locked\nAlarm set'); await shot('edit');
  await p.click('.sheet-actions >> text=Save'); await p.waitForTimeout(500);
  assert(/Before|an hour before the shift ends/.test(await p.locator('.rm-row', { hasText: 'Saturday close' }).innerText()), 'saved, with when it comes up');
  await p.keyboard.press('Escape'); await p.click('.sheet-x').catch(() => {}); await p.waitForTimeout(400);

  // By voice, on a Sunday at 6:40.
  await p.click('[aria-label="Talk to Perch"]'); await p.waitForTimeout(300);
  await p.fill('textarea.talk-in', 'Sunday open checklist: unlock the doors, turn on the heat, salt the walks'); await p.waitForTimeout(300);
  assert(/A checklist · Sunday open · 3 steps/.test(await p.locator('.talk-hint').innerText()), 'the line under the box says what it is');
  await p.click('[aria-label="Send"]'); await p.waitForTimeout(700);
  assert(/Sunday open is a checklist now: 3 steps\. It comes up Sundays, when the shift starts\./.test(await said(p)), 'made by voice');
  await p.keyboard.press('Escape'); await p.waitForTimeout(600);
  const line = p.locator('.cl-line');
  assert(await line.count() === 1 && /Sunday open/.test(await line.innerText()) && /0 of 3/.test(await line.innerText()), 'Today shows it: the shift has started');
  await shot('today');
  await line.click(); await p.waitForTimeout(500);
  await p.locator('.cl-step').nth(0).click(); await p.locator('.cl-step').nth(1).click(); await p.waitForTimeout(400);
  assert(/2 of 3 done/.test(await p.locator('.cl .lede').innerText()) && await p.locator('.cl-step.on').count() === 2, 'two taps, two done');
  await shot('run');
  // Changing a word keeps the ticks.
  await p.click('.cl >> text=Change'); await p.waitForTimeout(400);
  await p.fill('.cl-text', 'Unlock the doors\nTurn on the heat\nSalt the walks\nLights in the lobby'); await p.click('.sheet-actions >> text=Save'); await p.waitForTimeout(500);
  assert(/2 of 4 done/.test(await p.locator('.cl .lede').innerText()), 'a step added: the ticks stay');
  await p.locator('.cl-step').nth(2).click(); await p.locator('.cl-step').nth(3).click(); await p.waitForTimeout(500);
  assert(/All done\./.test(await p.locator('.cl .lede').innerText()), 'all done');
  await p.click('.sheet-actions >> text=Done'); await p.waitForTimeout(500);
  assert(await line.count() === 0, 'it steps off Today');

  // Next Sunday: empty again, and it says when it was last done.
  await p.clock.setSystemTime(new Date('2027-01-10T14:40:00Z')); await p.goto(URL0 + '?open=list'); await p.waitForTimeout(1200);
  await p.locator('.rm-row', { hasText: 'Sunday open' }).click(); await p.waitForTimeout(400);
  assert(/0 of 4 done · last time Jan 3/.test(await p.locator('.cl .lede').innerText()), 'next week it starts fresh: ' + await p.locator('.cl .lede').innerText());
  await p.keyboard.press('Escape'); await p.click('.sheet-x').catch(() => {});
  assert(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
