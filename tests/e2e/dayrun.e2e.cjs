/* Deep check (Dec 11): a whole day and the night after, 20 minutes at a time, with meetings, an invite, a bill.
   No errors, Now always says something, the day turns over at midnight, nothing on the River doubles.
   Run:  npx vite build --mode e2e --outDir <dir> && npx vite preview --outDir <dir> --port 4181 &
         URL=http://localhost:4181/ node tests/e2e/dayrun.e2e.cjs */
const { chromium } = require('playwright');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.clock.install({ time: new Date('2026-12-09T11:50:00Z') }); // Wednesday 3:50 AM Pacific
  await p.goto(process.env.URL || 'http://localhost:4181/'); await p.waitForTimeout(1500);
  const idb = (fn, arg) => p.evaluate(async ([src, a]) => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open('bird-nest'); r.onsuccess = () => res(r.result); r.onerror = rej; });
    const all = (s) => new Promise((res) => { const q = db.transaction(s).objectStore(s).getAll(); q.onsuccess = () => res(q.result); });
    const put = (s, row) => new Promise((res, rej) => { const tx = db.transaction(s, 'readwrite'); tx.objectStore(s).put(row); tx.oncomplete = res; tx.onerror = rej; });
    const out = await (0, eval)(src)({ all, put }, a); db.close(); return out;
  }, [fn.toString(), arg]);
  await idb(async ({ put }) => {
    const me = 'anthony@theheart.online';
    const E = (id, day, start, end, title, x) => put('calendar', { id: id + '|' + day, day, start, end, title, all_day: false, calendar: me, rsvp: 'accepted', location: null, drive: null, ...x });
    await E('lunch', '2026-12-09', '12:00', '13:00', 'Youth Pastor Lunch', { location: 'CdA campus', drive: 15, rsvp: 'needsAction' });
    await E('chapel', '2026-12-09', '09:00', '10:00', 'Staff Chapel');
    await E('prayer', '2026-12-10', '08:30', '10:00', 'All Church Prayer');
    await put('budget', { id: 'bill:chase', kind: 'bill', type: 'expense', name: 'Chase Card', amount: 85, dueDay: 10, categoryId: 'debt', updated_at: 'x' });
  });
  await p.reload(); await p.waitForTimeout(1800);

  const seen = new Set(); let steps = 0, sawDrive = false, sawLunch = false;
  for (let i = 0; i < 80; i++) { // 3:50 AM Wed → about 6:30 AM Thu
    await p.clock.fastForward('00:20:00'); await p.waitForTimeout(140);
    const now = await p.locator('.hero h2').first().innerText().catch(() => '');
    if (!now) throw new Error('ASSERT: the top is empty at step ' + i);
    seen.add(now);
    if (/Drive to Youth Pastor Lunch/.test(now)) sawDrive = true;
    if (/^Youth Pastor Lunch/.test(now)) sawLunch = true;
    if (i % 9 === 4) { await p.click('[aria-label^="Talk to Perch"]'); await p.waitForTimeout(250); await p.keyboard.press('Escape'); await p.waitForTimeout(150); }
    if (i % 13 === 6) { const row = p.locator('.now-steps .now-row:not(.ok)').first(); if (await row.count()) { await row.click(); steps++; await p.waitForTimeout(150); } }
  }
  assert(errs.length === 0, 'no page errors through the day and night' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  assert(seen.size >= 8, `Now followed the day (${seen.size} different things): ${[...seen].join(' · ')}`);
  assert(sawDrive && sawLunch, 'the drive to the lunch, then the lunch, came up as Now');
  assert(/THURSDAY|Thursday/.test(await p.locator('.t-date').innerText()), 'the day turned over at midnight');
  const dupes = await idb(async ({ all }) => {
    const live = (await all('blocks')).filter((x) => !x.deleted_at && x.source_id);
    const key = (x) => x.day + '|' + x.source_type + '|' + x.source_id;
    const c = {}; for (const x of live) c[key(x)] = (c[key(x)] || 0) + 1;
    return Object.entries(c).filter(([, n]) => n > 1).map(([k]) => k);
  });
  assert(dupes.length === 0, 'nothing on the River doubled' + (dupes.length ? ': ' + dupes.join(', ') : ''));
  console.log(`  (ticked ${steps} steps along the way)`);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
