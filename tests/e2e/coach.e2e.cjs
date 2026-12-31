/* Today, through his Wednesday (Nov 19; rebuilt Dec 30: "design it about what I'm actually doing"). The top says where he is, the rows
   say what's left, and only what's real is on it: work, the drives, home, his calendar. The week changes from Today ("Every Wednesday",
   "Not on Wednesdays"), and a day can be another kind of day.
   Run:  npx vite build --mode e2e --outDir <dir> && npx vite preview --outDir <dir> --port 4181 &
         URL=http://localhost:4181/ node tests/e2e/coach.e2e.cjs */
const { chromium } = require('playwright');
const { time: pickTime, hero, rows, row } = require('./help.cjs');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const SHOTS = process.env.SHOTS, URL = process.env.URL || 'http://localhost:4181/';
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const shot = async (n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/coach-${n}.png` }); };
  const at = async (iso) => { await p.clock.setFixedTime(new Date(iso)); await p.evaluate(() => window.dispatchEvent(new Event('focus'))); await p.waitForTimeout(700); };
  await p.clock.install({ time: new Date('2026-11-18T14:05:00Z') }); // Wednesday 6:05 AM Pacific
  await p.goto(URL); await p.waitForTimeout(1800);

  // 6:05 AM: open, and only what's real on the day. No gym, no 4:30, no study he didn't pick.
  let h = await hero(p); assert(h.title === 'Open until 7:40' && h.sub === 'Then you leave for work.', '6:05 AM: ' + Object.values(h).join(' | '));
  let r = await rows(p); assert(r.join(' / ') === '8:00 Work · until 4:30 · leave by 7:40 / 5:00 Home · Abby + baby · until 7 / 7:00 Open · the evening is yours', 'the day: ' + r.join(' / '));
  assert(!/gym|workout|warm-up|cool-down|study|wind down|shutdown|close the day/i.test(await p.locator('.scroller').innerText().then((t) => t.replace(/\+?\s*Study/g, ''))), 'nothing on it he doesn’t do');
  assert(await p.locator('.pc.ex', { hasText: 'Devotional' }).count() === 1 && await p.locator('.pc.ex', { hasText: 'Study' }).count() === 1, 'the extras ask, quietly');
  await shot('6am');

  // Driving: one line that says so. A call is there to make.
  await at('2026-11-18T15:45:00Z'); h = await hero(p); assert(h.kick === 'Now' && h.title === 'Drive to work' && h.sub === 'Work starts at 8.', '7:45: ' + Object.values(h).join(' | '));
  await p.click('[aria-label="Talk to Perch"]'); await p.keyboard.type('Call Dave back'); await p.keyboard.press('Enter'); await p.waitForTimeout(700);
  assert(await p.locator('.pc', { hasText: 'Call Dave back' }).count() === 1, 'a new thing lands loose, on Today');
  await p.click('[aria-label="Done: Call Dave back"]'); await p.waitForTimeout(600);
  assert(await p.locator('.pc', { hasText: 'Call Dave back' }).count() === 0 && await p.locator('.er-h >> text=1 done today').count() === 1, 'ticked: gone from the pieces, counted under it');

  // At work, then home, then the open evening.
  await at('2026-11-18T17:45:00Z'); h = await hero(p); assert(h.kick === 'Now, until 4:30' && h.title === 'Work', '9:45: ' + Object.values(h).join(' | '));
  assert(await p.locator('.door').count() === 0, 'at work no doors to the Morning or the evening');
  await at('2026-11-19T01:30:00Z'); h = await hero(p); assert(h.title === 'Home' && h.sub === 'Abby + baby', '5:30 PM: ' + Object.values(h).join(' | '));
  await at('2026-11-19T03:30:00Z'); h = await hero(p); assert(h.title === 'The evening is open', '7:30 PM: ' + Object.values(h).join(' | '));
  assert(await p.locator('.door >> text=Close the day').count() === 1, 'and the door to close the day');
  assert(await p.locator('.tmrw h2 >> text=Tomorrow').count() === 1, 'tomorrow opens up under it');
  await shot('evening');
  await p.click('.door >> text=Close the day'); await p.waitForTimeout(500); assert(await p.locator('.flow[aria-label="Close the day"]').count() === 1, 'the door opens Close the day'); await p.click('.flow [aria-label="Close"]'); await p.waitForTimeout(400);
  await at('2026-11-19T06:15:00Z'); h = await hero(p); assert(h.title === 'Sleep well.' && /^Tomorrow: work starts at 8\.$/.test(h.sub), '10:15 PM: ' + Object.values(h).join(' | '));
  assert(await p.locator('.any').count() === 0, 'and the loose things wait for morning');

  // His hours changed, for one Thursday, then for every Thursday.
  await at('2026-11-19T14:05:00Z'); assert((await p.locator('.t-day').innerText()).startsWith('Thursday'), 'Thursday');
  await row(p, 'Work').locator('.dr-main').click(); await p.waitForTimeout(400); await pickTime(p, 'End', '17:00'); await p.waitForTimeout(700);
  assert(await p.locator('.toast >> text=Today: work 8 to 5').count() === 1, 'a new end for today: ' + await p.locator('.toast').last().innerText());
  await p.click('.ps-days >> text=More'); await p.waitForTimeout(400); await p.click('.menu >> text=Every Thursday'); await p.waitForTimeout(600);
  await p.click('[aria-label="Open menu"]'); await p.click('.side-nav >> text=Settings'); await p.waitForTimeout(500);
  assert(await p.locator('.kv', { hasText: 'Thu' }).locator('text=/Work 8–5$/').count() === 1 && await p.locator('.kv', { hasText: 'Wed' }).locator('text=/Work 8–4:30$/').count() === 1, 'Settings: Thursdays are 8 to 5 now, Wednesdays as before');
  await p.click('text=Back to the week you first gave'); await p.waitForTimeout(600);
  assert(await p.locator('.kv', { hasText: 'Thu' }).locator('text=/Work 8–4:30$/').count() === 1, 'and back to the week he first gave');
  await p.click('[aria-label="Back to Today"]'); await p.waitForTimeout(500);

  // Not on Thursdays: home time goes off the week and off today; Undo puts it back.
  await row(p, 'Home').locator('.dr-main').click(); await p.waitForTimeout(400); await p.click('.ps-days >> text=More'); await p.waitForTimeout(400);
  await p.click('.menu >> text=Not on Thursdays'); await p.waitForTimeout(600); assert(await row(p, 'Home').count() === 0, '"Not on Thursdays" takes it off today');
  await p.click('.toast >> text=Undo'); await p.waitForTimeout(600); assert(await row(p, 'Home').count() === 1, 'Undo puts it back');

  // Not a usual day: tap the date, make tomorrow (Friday) a day off, and back.
  await p.click('.t-day'); await p.waitForTimeout(300); assert(await p.locator('.sheet h2 >> text=Not a usual day?').count() === 1, 'tapping the date asks what kind of day');
  await p.locator('.dk').nth(1).locator('.dk-c', { hasText: 'Day off' }).click(); await p.waitForTimeout(600); await p.click('.sheet-x'); await p.waitForTimeout(300);
  assert(await p.locator('.t-foot button', { hasText: 'Tomorrow' }).locator('text=A day off.').count() === 1, 'tomorrow is a day off');
  await p.locator('.t-foot button', { hasText: 'Tomorrow' }).click(); await p.waitForTimeout(500);
  r = await rows(p, '.tmrw-s'); assert(r.length === 3 && r.every((x) => /Open/.test(x)), 'three easy stretches: ' + r.join(' / ')); await shot('dayoff'); await p.click('.tmrw-s .sheet-x'); await p.waitForTimeout(300);
  await p.click('.t-day'); await p.locator('.dk').nth(1).locator('.dk-c', { hasText: 'Usual' }).click(); await p.waitForTimeout(600); await p.click('.sheet-x'); await p.waitForTimeout(300);
  assert(await p.locator('.t-foot button', { hasText: 'Tomorrow' }).locator('text=Work starts at 11.').count() === 1, 'and back to usual');

  // His day starts when he says: the open time with it.
  await p.click('[aria-label="Talk to Perch"]'); await p.keyboard.type('my day starts at 5:30 now'); await p.keyboard.press('Enter'); await p.waitForTimeout(700); await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  await p.locator('.t-foot button', { hasText: 'Tomorrow' }).click(); await p.waitForTimeout(500); r = await rows(p, '.tmrw-s'); assert(/^5:30 Open/.test(r[0]), 'tomorrow opens at 5:30: ' + r[0]);

  assert(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log('\nCoach e2e: all passed');
})().catch((e) => { console.error(e); process.exit(1); });
