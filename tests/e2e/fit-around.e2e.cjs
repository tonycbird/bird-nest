/* The secretary on the phone (Dec 9): a meeting lands on his drive in, the drive steps aside and Nest says so;
   the meeting is canceled, the drive goes back. The coach itself is unchanged.
   Run:  npx vite build --mode e2e --outDir <dir> && npx vite preview --outDir <dir> --port 4181 &
         URL=http://localhost:4181/ node tests/e2e/fit-around.e2e.cjs */
const { chromium } = require('playwright');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const SHOTS = process.env.SHOTS;
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.clock.install({ time: new Date('2026-11-18T13:15:00Z') }); // Wednesday 5:15 AM Pacific
  await p.goto(process.env.URL || 'http://localhost:4181/'); await p.waitForTimeout(1200);
  const idb = (fn, arg) => p.evaluate(async ([src, a]) => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open('bird-nest'); r.onsuccess = () => res(r.result); r.onerror = rej; });
    const all = (store) => new Promise((res, rej) => { const q = db.transaction(store).objectStore(store).getAll(); q.onsuccess = () => res(q.result); q.onerror = rej; });
    const put = (store, row) => new Promise((res, rej) => { const tx = db.transaction(store, 'readwrite'); tx.objectStore(store).put(row); tx.oncomplete = res; tx.onerror = rej; });
    const del = (store, key) => new Promise((res, rej) => { const tx = db.transaction(store, 'readwrite'); tx.objectStore(store).delete(key); tx.oncomplete = res; tx.onerror = rej; });
    return (0, eval)(src)({ all, put, del }, a);
  }, [fn.toString(), arg]);
  await idb(({ put }) => put('settings', { key: 'day', value: { workout: false, calendars: null, week: true }, updated_at: new Date().toISOString() }));
  await p.reload(); await p.waitForTimeout(1500);
  const D = '2026-11-18';
  // Raw writes skip Dexie's change watch; coming back to the app (as after a sync) fills the day again.
  const reopen = async () => { await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForTimeout(1500); };
  const drive = () => idb(async ({ all }, d) => (await all('blocks')).find((x) => x.day === d && !x.deleted_at && (x.source_id || '').endsWith('|drive-in')), D);
  const before = await drive();
  assert(before && before.start === '07:40' && before.end === '08:00', 'his usual drive in: 7:40–8:00');

  // Calendar: a huddle at 7:50 lands on the drive (plus lunch, which doesn't).
  await idb(async ({ put }, d) => {
    await put('calendar', { id: 'huddle|' + d, day: d, start: '07:50', end: '08:30', title: 'Expense huddle', all_day: false, calendar: 'anthony@theheart.online' });
    await put('calendar', { id: 'lunch|' + d, day: d, start: '12:00', end: '13:00', title: 'Staff Lunch', all_day: false, calendar: 'anthony@theheart.online' });
  }, D);
  await reopen();
  const moved = await drive();
  assert(moved.start === '07:30' && moved.end === '07:50' && moved.shift && moved.shift.start === '07:40', 'the drive moved to 7:30–7:50, right before the huddle');
  const toastText = await p.locator('.toast').innerText().catch(() => '');
  assert(/Your drive moved to 7:30/.test(toastText) && /Expense huddle/.test(toastText), 'Nest says so: ' + toastText.replace(/\n/g, ' '));
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/fit-moved.png` });
  assert(await p.locator('.hero h2').innerText() === 'Open until 7:30', 'and the top of Today knows: Open until 7:30');

  // Canceled: the huddle comes off, the drive goes back.
  await p.waitForTimeout(2600);
  await idb(({ del }, d) => del('calendar', 'huddle|' + d), D);
  await reopen();
  const back = await drive();
  assert(back.start === '07:40' && back.end === '08:00', 'canceled: the drive is back at 7:40');
  const blocks = await idb(async ({ all }, d) => (await all('blocks')).filter((x) => x.day === d && x.source_type === 'calendar' && !x.deleted_at).map((x) => x.title), D);
  assert(!blocks.includes('Expense huddle') && blocks.includes('Staff Lunch'), 'the huddle is off the River, lunch stays');
  assert(/back at 7:40/.test(await p.locator('.toast').innerText().catch(() => '')), 'and Nest says so');
  assert(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await b.close();
  console.log('fit-around e2e: all passed');
})().catch((e) => { console.error(e); process.exit(1); });
