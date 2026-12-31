/* Picking a day (Dec 29). His recording: "Another day" opened on today and saved it before he had touched anything.
   Now: nothing chosen until he taps, nothing saved until Set, and closing it changes nothing. Everywhere.
   Run:  URL=http://localhost:4181/ node tests/e2e/pickers.e2e.cjs   (SHOTS=dir THEME=light for pictures) */
const { chromium } = require('playwright');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const SHOTS = process.env.SHOTS, THEME = process.env.THEME || 'dark', URL0 = process.env.URL || 'http://localhost:4181/';
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, hasTouch: true, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
  await ctx.addInitScript((t) => { try { localStorage.setItem('nest:theme-mode', t); } catch (e) {} }, THEME);
  await ctx.route('https://api.open-meteo.com/**', (r) => r.fulfill({ status: 503, body: '' }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const shot = async (n) => { if (SHOTS) { await p.waitForTimeout(450); await p.screenshot({ path: `${SHOTS}/pk-${n}-${THEME}.png` }); } };
  const talk = async (t) => { if (!(await p.locator('.talk-in').count())) { await p.click('[aria-label="Talk to Perch"]'); await p.waitForTimeout(300); } await p.fill('textarea.talk-in', t); await p.click('[aria-label="Send"]'); await p.waitForTimeout(900); };
  const shut = async () => { await p.keyboard.press('Escape'); await p.waitForTimeout(450); };
  const day = (l) => p.locator(`.dp-d[aria-label^="${l}"]`), setB = p.locator('.dp-set');
  await p.clock.install({ time: new Date('2026-12-20T18:00:00Z') });
  await p.goto(URL0); await p.waitForTimeout(1200);
  await talk('update BambooHR continuing education goal due December 26'); await shut();
  await talk('staff meeting January 5 at 9 AM'); await talk('dentist appointment January 5 at 2 PM'); await talk('lunch with Marty December 31 at noon'); await shut();

  /* His recording, step by step. */
  await p.clock.setSystemTime(new Date('2026-12-29T18:00:00Z')); await p.goto(URL0 + '?open=ahead'); await p.waitForTimeout(1300);
  const row = p.locator('.hu-row', { hasText: 'BambooHR' });
  await row.locator('text=Pick a day').click(); await p.waitForTimeout(500);
  assert(await setB.isDisabled() && (await setB.innerText()) === 'Pick a day', 'nothing is chosen: the button waits');
  assert(await p.locator('.dp-d.on').count() === 0 && await p.locator('.dp-d.today').count() === 1, 'today is ringed, not picked');
  assert(await p.locator('.toast').count() === 0, 'and nothing was saved by opening it');
  await shot('open');
  await p.locator('#root .sheet-x').click(); await p.waitForTimeout(400);
  assert(await row.count() === 1 && !/you picked/.test(await row.innerText()), 'closing it changes nothing');
  await row.locator('text=Pick a day').click(); await p.waitForTimeout(400);
  assert((await p.locator('.dp-month').innerText()).trim() === 'December – January', 'late in the month, the next five weeks are all on the first page');
  await day('Tuesday, January 5').click(); await p.waitForTimeout(250);
  assert(await day('Tuesday, January 5').getAttribute('aria-pressed') === 'true' && await p.locator('.toast').count() === 0, 'a tap picks it, and still saves nothing');
  assert(/In 7 days/.test(await p.locator('.dp-on').innerText()) && /Staff meeting 9 AM/.test(await p.locator('.dp-on').innerText()) && /Dentist appointment 2 PM/.test(await p.locator('.dp-on').innerText()), 'and says what is on that day: ' + (await p.locator('.dp-on').innerText()));
  assert((await setB.innerText()) === 'Set Tuesday, January 5', 'the button says what it will do'); await shot('picked');
  await day('Thursday, January 7').click(); await p.waitForTimeout(150); assert((await setB.innerText()) === 'Set Thursday, January 7', 'he can change his mind');
  await setB.click(); await p.waitForTimeout(500);
  assert(/Set for Jan 7\. That's after it was due\./.test(await p.locator('.toast').last().innerText()), 'saved on Set: ' + (await p.locator('.toast').last().innerText()).replace(/\s+/g, ' '));
  assert(/you picked Jan 7/.test(await row.innerText()), 'and it stuck');
  await p.locator('.toast button').last().click(); await p.waitForTimeout(500); assert(!/you picked/.test(await row.innerText()), 'Undo takes it back');

  /* Quick ones, swiping, months, past days. */
  await row.locator('text=Pick a day').click(); await p.waitForTimeout(400);
  assert((await p.locator('.dp-quick .chip').allInnerTexts()).join() === 'Today,Tomorrow,Sat,Mon', 'the quick ones: ' + (await p.locator('.dp-quick .chip').allInnerTexts()).join(', '));
  await p.locator('.dp-quick >> text=Mon').click(); await p.waitForTimeout(350);
  assert((await setB.innerText()) === 'Set Monday, January 4' && await day('Monday, January 4').getAttribute('aria-pressed') === 'true', 'a quick one picks it on the page');
  assert(await day('Monday, December 28').isDisabled() && await p.locator('[aria-label="Month before"]').isDisabled(), 'days gone by are out of reach');
  const g = await p.locator('.dp-days').boundingBox();
  await p.evaluate(([x, y]) => { const el = document.elementFromPoint(x, y); const t = (cx) => new Touch({ identifier: 1, target: el, clientX: cx, clientY: y }); el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [t(x)], changedTouches: [t(x)] })); el.dispatchEvent(new TouchEvent('touchend', { bubbles: true, cancelable: true, touches: [], changedTouches: [t(x - 120)] })); }, [g.x + g.width * 0.7, g.y + 120]);
  await p.waitForTimeout(350); assert(/February 2027/.test(await p.locator('.dp-month').innerText()), 'a swipe turns the page: January was already there');
  await p.click('.dp-month'); await p.waitForTimeout(300); assert(await p.locator('.dp-m').count() === 12, 'the month opens the year'); await shot('months');
  await p.locator('.dp-m >> text=Jun').click(); await p.waitForTimeout(300); assert(/June 2027/.test(await p.locator('.dp-month').innerText()), 'June is two taps away');
  await day('Saturday, June 5').click(); await day('Saturday, June 5').click(); await p.waitForTimeout(500);
  assert(/Set for Jun 5/.test(await p.locator('.toast').last().innerText()), 'tapping it twice sets it');
  await shut(); await p.goto(URL0); await p.waitForTimeout(1000);

  /* A birthday: month and day, no year, any day. */
  await talk("dad's birthday is March 3"); await talk('what do you remember'); await p.waitForTimeout(600);
  await p.locator('.rm-row', { hasText: /birthday/i }).first().click({ timeout: 4000 }); await p.waitForTimeout(500);
  assert((await p.locator('[aria-label^="The day:"]').innerText()).trim() === 'Mar 3', 'in a form it reads as words');
  await p.click('[aria-label^="The day:"]'); await p.waitForTimeout(400);
  assert((await setB.innerText()) === 'Set March 3' && (await p.locator('.dp-month').innerText()).trim() === 'March', 'a birthday opens on its own day, no year'); await shot('birthday');
  await p.locator('.dp-d[aria-label="March 14"]').click(); await setB.click(); await p.waitForTimeout(400);
  assert((await p.locator('[aria-label^="The day:"]').innerText()).trim() === 'Mar 14', 'and changes only on Set');

  /* The time: a checklist's. */
  await p.goto(URL0); await p.waitForTimeout(1000); await talk('Sunday open checklist: unlock the doors, heat on, salt the walks'); await shut();
  await p.click('[aria-label="Open menu"]'); await p.waitForTimeout(300); await p.click('.side-nav >> text=Checklists'); await p.waitForTimeout(500);
  await p.locator('.rm-row', { hasText: 'Sunday open' }).click(); await p.waitForTimeout(500); await p.click('.cl >> text=Change'); await p.waitForTimeout(400);
  await p.click('text=At a time'); await p.waitForTimeout(250);
  assert((await p.locator('[aria-label^="Time:"]').innerText()).trim() === '8 AM', 'a time reads as words');
  await p.click('[aria-label^="Time:"]'); await p.waitForTimeout(400); await shot('time');
  await p.locator('[aria-label="Hour"] >> text=/^6$/').click(); await p.locator('[aria-label="Minutes"] >> text=:30').click();
  assert((await setB.innerText()) === 'Set 6:30 AM', 'six, thirty: ' + (await setB.innerText()));
  await p.locator('[aria-label="5 minutes earlier"]').click(); assert((await setB.innerText()) === 'Set 6:25 AM', 'five at a time');
  await p.locator('[role=radio] >> text=PM').click(); assert((await setB.innerText()) === 'Set 6:25 PM', 'and the other half of the day'); await shot('time-set');
  await p.locator('#root .sheet-x').last().click(); await p.waitForTimeout(300); assert((await p.locator('[aria-label^="Time:"]').innerText()).trim() === '8 AM', 'closing it changes nothing');
  assert(errs.length === 0, 'no errors: ' + errs.join(' | '));
  await b.close(); console.log('DONE');
})().catch((e) => { console.error(e.message); process.exit(1); });
