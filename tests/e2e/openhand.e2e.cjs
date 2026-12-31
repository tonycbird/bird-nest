/* The day as an open hand (Dec 30). His words: "treat my day like an open hand with opportunity, and the pieces all spread around", "in the
   morning I want to be able to review my day, and make changes to where I see fit", "allowing the fluff to be accepted the night before".
   With a real finger: hold a piece, carry it, let go. And the first open after the update, with everything the version before had laid out. */
const { chromium } = require('playwright');
const { hero, rows, row, time: pickTime } = require('./help.cjs');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const SHOTS = process.env.SHOTS, URL = process.env.URL || 'http://localhost:4181/';
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const shot = async (n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/hand-${n}.png` }); };
  const cdp = await ctx.newCDPSession(p), touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const mid = async (l) => { const r = await l.boundingBox(); return [r.x + Math.min(r.width / 2, 120), r.y + r.height / 2]; };
  /** Hold it, carry it, let go. */
  const show = async (l, y) => { await l.evaluate((e, y) => { const s = e.closest('.scroller'), r = e.getBoundingClientRect(); s.scrollTop += r.top - y; }, y); await p.waitForTimeout(250); }; // where his thumb is
  const carry = async (from, to, look, top = 560) => { await show(from, top); const [x, y] = await mid(from), [tx, ty] = await mid(to); await touch('touchStart', x, y); await p.waitForTimeout(340); for (let i = 1; i <= 10; i++) { await touch('touchMove', x + (tx - x) * i / 10, y + (ty - y) * i / 10); await p.waitForTimeout(16); } await p.waitForTimeout(120); if (look) await look(); await touch('touchEnd'); await p.waitForTimeout(700); };
  const pc = (t) => p.locator('.scroller .any .pc', { hasText: t }).first(), spot = (t) => p.locator('.scroller .spot', { hasText: t }).first(), toast = async () => (await p.locator('.toast').last().innerText()).replace(/\s+/g, ' ').trim();
  const at = async (iso) => { await p.clock.setFixedTime(new Date(iso)); await p.evaluate(() => window.dispatchEvent(new Event('focus'))); await p.waitForTimeout(800); };
  const undo = async () => { await p.locator('.toast button').last().click(); await p.waitForTimeout(700); };

  await p.clock.install({ time: new Date('2026-12-30T14:02:00Z') }); // Wednesday, Dec 30, 6:02 AM: his screenshot
  await p.goto(URL); await p.waitForTimeout(1500);
  // What the version on his phone had laid out by itself, and his three things.
  await p.evaluate(async () => {
    const db = await new Promise((res) => { const r = indexedDB.open('bird-nest'); r.onsuccess = () => res(r.result); }), now = Date.now(), iso = new Date(now).toISOString();
    const T = (id, title, x = {}) => ({ id, title, notes: '', areaId: null, projectId: null, section: null, when: null, due: null, time: null, tod: null, est: null, energy: null, contexts: [], priority: null, important: false, someday: false, waiting: null, grocery: null, repeat: null, checklist: [], status: 'open', order: now, createdAt: now - 9e8, doneAt: null, _u: now, ...x });
    const K = (d, key, start, end, title, x = {}) => ({ id: `old-${d}-${key}`, day: d, start, end, kind: 'head', icon: 'x', title, status: 'open', done_at: null, created_at: iso, updated_at: iso, deleted_at: null, source_type: 'week', source_id: `${d}|${key}`, by: 'x', ...x });
    const tx = db.transaction(['tasks', 'blocks', 'settings', 'calendar'], 'readwrite');
    for (const t of [T('t1', 'Update BambooHR continuing education goal', { due: '2026-12-19' }), T('t2', 'Get ready for All Church Prayer||PF Campus || Jalon Closer', { due: '2026-12-31' }), T('t3', 'Clean all the garbage cans')]) tx.objectStore('tasks').put(t);
    for (const d of ['2026-12-30', '2026-12-31']) for (const k of [K(d, 'morning', '04:30', '05:30', 'Morning'), K(d, 'gym', '05:10', '05:30', 'Drive to the gym'), K(d, 'main', '05:30', '06:05', 'Chest & Triceps', { source_type: 'workout' }), K(d, 'cool', '06:05', '06:20', 'Cool-down', { source_type: 'workout' }), K(d, 'study', '19:30', '20:15', 'Study'), K(d, 'shutdown', '19:00', '19:15', 'Shutdown'), K(d, 'wind', '20:30', '21:00', 'Wind down')]) tx.objectStore('blocks').put(k);
    tx.objectStore('settings').put({ key: 'day', value: { workout: true, calendars: null, week: true, meetBuzz: true }, updated_at: iso });
    tx.objectStore('calendar').put({ id: 'c|2026-12-30', day: '2026-12-30', start: null, end: null, title: 'Office Closed', all_day: true, calendar: 'anthony@theheart.online', rsvp: 'accepted', location: null, drive: null });
    localStorage.removeItem('nest:open-hand-v1'); localStorage.setItem('nest:morning', '2026-12-30'); await new Promise((res) => { tx.oncomplete = res; });
  });
  await p.reload(); await p.waitForTimeout(4500);

  // The first open: the gym and the 4:30 morning are gone, by themselves.
  let r = await rows(p), all = await p.locator('.scroller').innerText(); assert(!/Cool-down|Chest|Drive to the gym|Wind down|Shutdown/.test(all) && r.length === 3, 'the update opens the day up: ' + r.join(' / '));
  assert((await hero(p)).title === 'Open until 7:40', 'and the top says what’s true: Open until 7:40');
  assert(/late/.test(await pc('BambooHR').innerText()) && await p.locator('.pc', { hasText: '||' }).count() === 0, 'late says late, on the piece itself; no more "||" in a name');
  assert((all.match(/BambooHR/g) || []).length === 1, 'said once, not twice');
  assert(await p.locator('.pc-hint').count() === 1, 'one small line says how: ' + await p.locator('.pc-hint').innerText()); await shot('open');
  // "Office Closed" sits on Work, where the question is.
  assert(/“Office Closed” is on your calendar/.test(await row(p, 'Work').innerText()), 'the closed office is asked about on Work itself'); await row(p, 'Work').locator('.chip').nth(1).click(); await p.waitForTimeout(700); assert(await p.locator('.dr-ask').count() === 0, 'still working: asked once');

  // Hold, carry, let go: tonight.
  await carry(pc('garbage cans'), spot('evening is yours'), async () => { assert(await p.locator('.held').count() === 1 && await p.locator('[data-spot].landing').count() === 1, 'held: it lifts, and where it would land lights up (' + await p.locator('.held').count() + ', ' + await p.locator('[data-spot].landing').count() + ')'); assert(await p.locator('html.carrying').count() === 1, 'the page knows he’s carrying one'); await shot('carry'); });
  assert(/Clean all the garbage cans/.test(await spot('evening is yours').innerText()) && await pc('garbage cans').count() === 0, 'let go: it’s tonight'); assert(/^Tonight/.test(await toast()), 'and it says so: ' + await toast());
  assert(await p.locator('.held').count() === 0 && await p.locator('.pc-hint').count() === 0, 'nothing left behind, and the hint is done');
  await undo(); assert(await pc('garbage cans').count() === 1, 'Undo: loose again');
  // To the day after, and to a drive only calls can use.
  await carry(pc('garbage cans'), p.locator('.t-foot [data-spot="tomorrow"]'), null, 300);
  assert(await pc('garbage cans').count() === 0 && /^Tomorrow/.test(await toast()), 'dropped on Tomorrow: tomorrow’s'); await undo(); assert(await pc('garbage cans').count() === 1, 'and back');
  // A swipe is a scroll, a short tap opens it: neither picks it up.
  await p.evaluate(() => { document.querySelector('.scroller').scrollTop = 0; }); await p.waitForTimeout(200);
  { const [x, y] = await mid(pc('garbage cans')); await touch('touchStart', x, Math.min(y, 780)); for (let i = 1; i <= 8; i++) { await touch('touchMove', x, Math.min(y, 780) - i * 22); await p.waitForTimeout(12); } await touch('touchEnd'); await p.waitForTimeout(500); }
  assert(await p.locator('.held').count() === 0 && await p.evaluate(() => document.querySelector('.scroller').scrollTop) > 60, 'a swipe that starts on a piece just scrolls');

  // Tap: where does it go? One tap each.
  await pc('garbage cans').locator('.pc-main').click(); await p.waitForTimeout(450);
  const places = await p.locator('.ps-p b').allInnerTexts(); assert(places.join(' · ') === 'Now · At work · At home · Tonight · At a time · Anytime', 'its sheet: ' + places.join(' · ')); await shot('piece');
  await p.locator('.ps-p', { hasText: 'Tonight' }).click(); await p.waitForTimeout(700); assert(/garbage cans/.test(await spot('evening is yours').innerText()), 'Tonight, by tapping');
  await p.locator('.dr.todo .dr-main', { hasText: 'garbage cans' }).click(); await p.waitForTimeout(400); assert(await p.locator('.ps-p.on b').innerText() === 'Tonight', 'its sheet knows where it is');
  await p.locator('.ps-p', { hasText: 'At a time' }).click(); await p.waitForTimeout(350); await pickTime(p, '', '19:30', { onSheet: true }); await p.waitForTimeout(700);
  r = await rows(p); assert(r.some((x) => x.startsWith('7:30 Clean all the garbage cans')), 'at a time: it has its own line: ' + r.join(' / '));
  assert((await p.evaluate(async () => { const db = await new Promise((res) => { const q = indexedDB.open('bird-nest'); q.onsuccess = () => res(q.result); }); return new Promise((res) => { const q = db.transaction('tasks').objectStore('tasks').get('t3'); q.onsuccess = () => res(q.result.time); }); })) === '19:30', 'and the task has the time, so it buzzes');
  await undo(); assert(/garbage cans/.test(await spot('evening is yours').innerText()), 'Undo: tonight, no clock');

  // Open time: what would you like in it? Something of his, an extra, or something new.
  await spot('evening is yours').locator('.dr.open').click(); await p.waitForTimeout(450); assert(await p.locator('.sheet h2 >> text=Tonight').count() === 1, 'tap open time: what goes here?');
  await p.locator('.sheet .pc.ex', { hasText: 'Study' }).click(); await p.waitForTimeout(500); await p.fill('.sheet .mo-add input', 'read to the baby'); await p.keyboard.press('Enter'); await p.waitForTimeout(600); await shot('spot'); await p.click('.sheet >> text=Okay'); await p.waitForTimeout(400);
  let t = await spot('evening is yours').innerText(); assert(/Study/.test(t) && /Read to the baby/.test(t) && /garbage cans/.test(t), 'tonight has all three');

  // Lay it out: a suggestion, all at once, one Undo.
  assert(await p.locator('.any .pc:not(.ex)').count() === 2, 'two still loose'); await p.click('.any >> text=Lay it out'); await p.waitForTimeout(900);
  assert(await p.locator('.any .pc:not(.ex)').count() === 0 && /BambooHR/.test(await spot('Work').innerText()), 'laid out: BambooHR at work'); await undo(); assert(await p.locator('.any .pc:not(.ex)').count() === 2, 'one Undo, all loose again');

  // A stretch that goes by isn't a failure: the piece is just loose again.
  await pc('BambooHR').locator('.pc-main').click(); await p.waitForTimeout(400); await p.locator('.ps-p', { hasText: 'Now' }).click(); await p.waitForTimeout(700); assert(await p.locator('.now-drs', { hasText: 'BambooHR' }).count() === 1, 'put in now: right under the top');
  await at('2026-12-30T18:30:00Z'); assert((await hero(p)).title === 'Work' && await pc('BambooHR').count() === 1, 'at work later, it’s loose again, not missed');

  // Tonight: tick study off; tomorrow's extras get a yes.
  await at('2026-12-31T03:45:00Z'); assert((await hero(p)).title === 'The evening is open', '7:45 PM: the evening is open'); assert(await p.locator('.now-drs .dr', { hasText: 'Study' }).count() === 1, 'what he put in the evening is right there');
  await p.locator('[aria-label="Done: Study"]').first().click(); await p.waitForTimeout(700); assert(await p.locator('.now-drs .dr', { hasText: 'Study' }).count() === 0, 'study, done');
  const T = p.locator('.tmrw'); assert(await T.locator('text=Want any of these?').count() === 1, 'and tomorrow asks: Want any of these?'); await T.locator('.pc.ex', { hasText: 'Devotional' }).click(); await p.waitForTimeout(600);
  assert(await T.locator('.pc.ex.on', { hasText: 'Devotional' }).count() === 1 && /Devotional/.test(await T.locator('.spot').first().innerText()), 'a yes: Devotional is on tomorrow, before work'); await shot('tomorrow');
  assert(await T.locator('[aria-label^="Done:"]').count() === 0, 'tomorrow’s isn’t for ticking tonight');
  // The same thing at the end of Close the day; and off again.
  await p.click('.door >> text=Close the day'); await p.waitForTimeout(500); for (let i = 0; i < 6 && !(await p.locator('.flow h2 >> text=Tomorrow').count()); i++) { await p.locator('.flow-foot .btn.primary').last().click(); await p.waitForTimeout(450); }
  assert(await p.locator('.flow .pc.ex.on', { hasText: 'Devotional' }).count() === 1, 'Close the day shows the same yes'); await p.locator('.flow .pc.ex', { hasText: 'Study' }).click(); await p.waitForTimeout(500); assert(await p.locator('.flow .pc.ex.on').count() === 2, 'and Study too, for tomorrow'); await p.locator('.flow .pc.ex', { hasText: 'Study' }).click(); await p.waitForTimeout(500); assert(await p.locator('.flow .pc.ex.on').count() === 1, 'changed his mind: off');
  await p.click('.flow [aria-label="Close"]'); await p.waitForTimeout(500);

  // The three dots: one of his own, and one that lands without asking.
  await T.locator('.dots').click(); await p.waitForTimeout(450); await p.fill('.sheet .mo-add input', 'walk with Abby'); await p.waitForTimeout(250); await p.click('.sheet [role=radio] >> text=Evening'); await p.click('.sheet [aria-label="Add it"]'); await p.waitForTimeout(600);
  assert(await p.locator('.ex-row', { hasText: 'Walk with Abby' }).count() === 1, 'one of his own: Walk with Abby'); await p.locator('.ex-h', { hasText: 'Study' }).click(); await p.waitForTimeout(300); await p.click('.ex-b [aria-label="Thursday"]'); await p.waitForTimeout(700);
  assert(await p.locator('.ex-h', { hasText: 'Study' }).locator('text=Thu').count() === 1, 'Study on Thursdays, without asking'); await shot('extras'); await p.click('.sheet-x'); await p.waitForTimeout(1500);
  assert(/Study/.test((await rows(p, '.tmrw')).join(' / ')) || await T.locator('.dr.todo', { hasText: 'Study' }).count() === 1, 'and tomorrow is a Thursday: it’s there by itself');

  // The morning after: what he said yes to is on it, and nothing else.
  await at('2026-12-31T14:05:00Z'); assert((await p.locator('.t-day').innerText()).startsWith('Thursday'), 'Thursday morning'); r = await rows(p);
  assert(await p.locator('.now-drs .dr', { hasText: 'Devotional' }).count() === 1 && /Study/.test(await spot('evening is yours').innerText()) && !/gym|Wind down/i.test(r.join()), 'the ones he picked, where he’d expect them: ' + (await rows(p)).join(' / '));
  await shot('thursday');

  assert(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close(); console.log('\nOpen hand e2e: all passed');
})().catch((e) => { console.error(e); process.exit(1); });
