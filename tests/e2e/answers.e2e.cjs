/* The assistant answers for him (Dec 10): invites and double-bookings on one line under the coach, a sheet to
   answer with one tap, and the drive to a meeting somewhere else on the River.
   Run:  npx vite build --mode e2e --outDir <dir> && npx vite preview --outDir <dir> --port 4181 &
         URL=http://localhost:4181/ node tests/e2e/answers.e2e.cjs */
const { chromium } = require('playwright');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const SHOTS = process.env.SHOTS;
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.clock.install({ time: new Date('2026-11-18T15:15:00Z') }); // Wednesday 7:15 AM Pacific
  await p.goto(process.env.URL || 'http://localhost:4181/'); await p.waitForTimeout(1200);
  const idb = (fn, arg) => p.evaluate(async ([src, a]) => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open('bird-nest'); r.onsuccess = () => res(r.result); r.onerror = rej; });
    const all = (s) => new Promise((res) => { const q = db.transaction(s).objectStore(s).getAll(); q.onsuccess = () => res(q.result); });
    const put = (s, row) => new Promise((res, rej) => { const tx = db.transaction(s, 'readwrite'); tx.objectStore(s).put(row); tx.oncomplete = res; tx.onerror = rej; });
    return (0, eval)(src)({ all, put }, a);
  }, [fn.toString(), arg]);
  const D = '2026-11-18', ME = 'anthony@theheart.online';
  await idb(({ put }) => put('settings', { key: 'day', value: { workout: false, calendars: null, week: true }, updated_at: new Date().toISOString() }));
  await p.reload(); await p.waitForTimeout(1200);
  await idb(async ({ put }, [d, me]) => {
    const E = (id, start, end, title, x) => put('calendar', { id: id + '|' + d, day: d, start, end, title, all_day: false, calendar: me, rsvp: 'accepted', location: null, drive: null, ...x });
    await E('lunch', '12:00', '13:00', 'Youth Pastor Lunch', { rsvp: 'needsAction', location: "The Heart | Coeur d'Alene Campus, 123 Main", drive: 15 });
    await E('chapel', '09:00', '10:00', 'Staff Chapel');
    await E('budget', '09:15', '10:00', 'Budget review');
  }, [D, ME]);
  await p.reload(); await p.waitForTimeout(1800); // raw writes don't wake Dexie's watchers; a fresh open reads them

  const line = p.locator('.nx', { hasText: 'Answer' });
  assert(/1 invite to answer · 1 double-booked/.test(await line.innerText()), 'one line under the coach: ' + (await line.innerText()).replace(/\n/g, ' '));
  const drive = await idb(async ({ all }, d) => (await all('blocks')).find((x) => x.day === d && x.source_type === 'drive' && !x.deleted_at), D);
  assert(drive && drive.title === 'Drive · Youth Pastor Lunch' && drive.start === '11:40' && drive.end === '12:00', 'the drive to the other campus is on the River at 11:40');

  await line.click(); await p.waitForTimeout(400);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/answers-sheet.png` });
  assert(await p.locator('.sheet >> text=Which one are you going to?').count() === 1, 'the double-booking asks which one');
  assert(await p.locator('.sheet .ans', { hasText: 'Youth Pastor Lunch' }).locator('text=Coeur d\'Alene Campus').count() === 1, 'the invite shows where it is');

  // Yes to the lunch.
  await p.locator('.sheet .ans', { hasText: 'Youth Pastor Lunch' }).locator('button >> text=Yes').click(); await p.waitForTimeout(500);
  assert(/Yes · Youth Pastor Lunch/.test(await p.locator('.toast').innerText()), 'Nest says Yes, with Undo');
  // Staff Chapel, not Budget review.
  await p.locator('.sheet .ans-c', { hasText: 'Staff Chapel' }).click(); await p.waitForTimeout(800);
  assert(/Going to Staff Chapel\. Claude will decline Budget review\./.test(await p.locator('.toast').innerText()), 'picking one declines the other');
  assert(await p.locator('.sheet h2 >> text=All answered').count() === 1, 'all answered');
  await p.locator('.sheet-x').click(); await p.waitForTimeout(1500);
  assert(await p.locator('.nx', { hasText: 'Answer' }).count() === 0, 'the line is gone');
  const titles = await idb(async ({ all }, d) => (await all('blocks')).filter((x) => x.day === d && x.source_type === 'calendar' && !x.deleted_at).map((x) => x.title), D);
  assert(titles.includes('Staff Chapel') && !titles.includes('Budget review'), 'Budget review came off the River');
  const waiting = await p.evaluate(() => JSON.parse(localStorage.getItem('nest:answers') || '[]').map((s) => s.answer + ':' + s.gid).sort());
  assert(waiting.join(',') === 'accepted:lunch,declined:budget', 'answers waiting to go to Google: ' + waiting.join(', '));

  // A double-booking buzz opens the sheet.
  await p.goto((process.env.URL || 'http://localhost:4181/') + '?open=answers'); await p.waitForTimeout(1500);
  assert(await p.locator('.sheet h2 >> text=All answered').count() === 1, 'a buzz opens the sheet');
  assert(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await b.close();
  console.log('Answers e2e: all passed');
})().catch((e) => { console.error(e); process.exit(1); });
