/* Protected time (Dec 29): a plan that lands on family is still made, and Perch says so and offers another time; a Friday night
   kept for Abby; invites and the week's meetings say it too; and no streak.
   Run:  URL=http://localhost:4181/ node tests/e2e/guard.e2e.cjs */
const { chromium } = require('playwright');
const { said, card } = require('./help.cjs');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const SHOTS = process.env.SHOTS, THEME = process.env.THEME || 'dark', URL0 = process.env.URL || 'http://localhost:4181/';
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
  await ctx.addInitScript((t) => { try { localStorage.setItem('nest:theme-mode', t); } catch (e) {} }, THEME);
  await ctx.route('https://api.open-meteo.com/**', (r) => r.fulfill({ status: 503, body: '' }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const shot = async (n) => { if (SHOTS) { await p.waitForTimeout(400); await p.screenshot({ path: `${SHOTS}/gd-${n}-${THEME}.png` }); } };
  const last = async () => (await said(p)).trim();
  const talk = async (t) => { if (!(await p.locator('.talk-in').count())) { await p.click('[aria-label="Talk to Perch"]'); await p.waitForTimeout(300); } await p.fill('textarea.talk-in', t); await p.click('[aria-label="Send"]'); await p.waitForTimeout(900); return last(); };
  const chip = async (t) => { await p.locator('.talk-chips .chip', { hasText: t }).last().click(); await p.waitForTimeout(800); return last(); };
  const cal = () => p.evaluate(async () => { const h = await new Promise((ok) => { const q = indexedDB.open('bird-nest'); q.onsuccess = () => ok(q.result); }); const v = await new Promise((ok) => { h.transaction('calendar').objectStore('calendar').getAll().onsuccess = (e) => ok(e.target.result); }); h.close(); return v.map((e) => `${e.title} ${e.day} ${e.start}`); });
  await p.clock.install({ time: new Date('2026-12-29T18:00:00Z') }); // Tuesday 10 AM
  await p.goto(URL0); await p.waitForTimeout(1300);
  assert(!/streak|in a row/i.test(await p.locator('.scroller').innerText()), 'no streak anywhere on Today');

  let r = await talk('dinner with the Harpers Thursday at 6');
  assert(/^On your calendar: Dinner with the Harpers · Thu 6–8 PM\./.test(r) && /That's over time with Abby and the baby, 5 to 7 PM\.$/.test(r), 'made, and said so: ' + r);
  assert(await card(p) === 'Dinner with the Harpers · Thursday, December 31 · 6–8 PM' && (await p.locator('.tb.nest').last().locator('.tb-note').innerText()) === "That's over time with Abby and the baby, 5 to 7 PM.", 'on a card, with one line under it: ' + await card(p));
  await shot('over');
  r = await chip('Find another time'); assert(/^When instead, for Dinner with the Harpers\?$/.test(r), r); const opts = await p.locator('.talk-chips').last().locator('.chip').allInnerTexts(); assert(opts.length === 4 && /7 PM/.test(opts[0]), 'three open times: ' + opts.join(' | ')); await shot('when');
  r = await chip(opts[0]); assert(/^Moved: Dinner with the Harpers · Thu 7–9 PM\. Moved from 6 PM\.$/.test(r), 'moved: ' + r);
  assert(JSON.stringify(await cal()) === JSON.stringify(['Dinner with the Harpers 2026-12-31 19:00']), 'one plan on the calendar, at the new time');
  r = await chip('Undo'); assert(JSON.stringify(await cal()) === JSON.stringify(['Dinner with the Harpers 2026-12-31 18:00']), 'and Undo puts it back');
  r = await talk('dinner with Abby Friday at 6'); assert(!/Keep it/.test(r), 'with Abby: no warning: ' + r);
  r = await talk('coffee with Seth Friday at 5:45'); assert(/over time with Abby and the baby/.test(r), 'coffee at 5:45: ' + r);
  r = await talk('block off Saturday night for Abby'); assert(r === "Kept: Saturday 5 to 9 PM, time with Abby. If a plan lands on it, I'll say so. Work runs until 8 PM that day.", r);
  r = await talk('game night with the guys Saturday at 7'); assert(/That's over time with Abby, 5 to 9 PM\./.test(r), 'the kept night is guarded: ' + r);
  await p.keyboard.press('Escape'); await p.waitForTimeout(500);

  // An invite that lands on family says so, and so does the week.
  await p.evaluate(async () => { const h = await new Promise((ok) => { const q = indexedDB.open('bird-nest'); q.onsuccess = () => ok(q.result); }); const tx = h.transaction('calendar', 'readwrite'); for (const [id, day, start, end, title, rsvp] of [['i1', '2026-12-30', '17:30', '18:30', 'Building committee', 'needsAction'], ['i2', '2026-12-31', '10:00', '11:00', 'Staff check-in', 'accepted']]) tx.objectStore('calendar').put({ id: `${id}|${day}`, day, start, end, title, all_day: false, calendar: 'anthony@theheart.online', rsvp, location: null, drive: null }); await new Promise((ok) => { tx.oncomplete = ok; }); h.close(); });
  await p.goto(URL0 + '?open=answers'); await p.waitForTimeout(1500);
  assert(/Over family time/.test(await p.locator('.ans', { hasText: 'Building committee' }).innerText()), 'the invite says what it costs'); await shot('invite'); await p.keyboard.press('Escape'); await p.locator('.sheet-x').first().click().catch(() => {}); await p.waitForTimeout(400);
  await p.goto(URL0 + '?open=week'); await p.waitForTimeout(1500); if (await p.locator('.flow h2', { hasText: 'Last week' }).count()) { await p.click('.flow-foot .btn.primary'); await p.waitForTimeout(500); }
  const wk = await p.locator('.pw-days').innerText(); assert((wk.match(/Over family time/g) || []).length >= 2 && !/Staff check-in\s*Over/.test(wk), 'Plan your week marks them'); await p.locator('.pw-ev .over').first().scrollIntoViewIfNeeded(); await shot('week');

  assert(errs.length === 0, 'no page errors ' + errs.join(' | ')); await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
