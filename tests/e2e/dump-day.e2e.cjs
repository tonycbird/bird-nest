/* His morning dump, onto his day (Nov 19; Dec 30: "stop being so locked into things"). In the Morning he talks it out, Perch sorts it, and
   it's all on "Your day": a rehearsal said with its time is at that time, the rest is loose. "Lay it out" puts each one where it fits.
   Run:  npx vite build --mode e2e --outDir <dir> && npx vite preview --outDir <dir> --port 4181 &
         URL=http://localhost:4181/ node tests/e2e/dump-day.e2e.cjs */
const { chromium } = require('playwright');
const { said } = require('./help.cjs');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const SHOTS = process.env.SHOTS;
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const shot = async (n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/dump-${n}.png` }); };
  await p.clock.install({ time: new Date('2026-11-19T13:05:00Z') }); // Thursday 5:05 AM Pacific
  await p.goto(process.env.URL || 'http://localhost:4181/'); await p.waitForTimeout(1500);
  // His gym is at 6; the test Body's is at 5. Keep the workout out of this one (coach and phase3 cover it).
  await p.evaluate(async () => { const db = await new Promise((res) => { const r = indexedDB.open('bird-nest'); r.onsuccess = () => res(r.result); }); await new Promise((res) => { const tx = db.transaction('settings', 'readwrite'); tx.objectStore('settings').put({ key: 'day', value: { workout: false, calendars: null, week: true }, updated_at: new Date().toISOString() }); tx.oncomplete = res; }); const all = await new Promise((res) => { const q = db.transaction('blocks').objectStore('blocks').getAll(); q.onsuccess = () => res(q.result); }); await new Promise((res) => { const tx = db.transaction('blocks', 'readwrite'); for (const x of all) if (x.source_type === 'workout' || /\|gym$/.test(x.source_id || '')) tx.objectStore('blocks').delete(x.id); tx.oncomplete = res; }); });
  await p.reload(); await p.waitForTimeout(1200);
  await p.click('[aria-label="Open menu"]'); await p.click('.side-nav >> text=Head'); await p.click('button >> text=Start fresh'); await p.waitForTimeout(300);
  await p.click('[aria-label="Open menu"]'); await p.click('.side-nav >> text=Today'); await p.waitForTimeout(500);

  assert(await p.locator('.hero h2').innerText() === 'Open until 7:40', '5 AM: open until he leaves');
  await p.click('.door >> text=Start your morning'); await p.waitForTimeout(500);
  for (let i = 0; i < 3; i++) { await p.click('.flow-foot .btn.primary'); await p.waitForTimeout(350); } // good morning, devotional, pray
  assert(/Empty your head/.test(await p.locator('.flow h2').first().innerText()), 'the Morning gets to the dump');
  await p.fill('textarea.dump', 'order furnace filters for the sanctuary 30 min, walk the roof with bobby for an hour, call thomas about dec 2 details, mow the lawn, dance rehearsal tonight 6-7, email the alarm company');
  await p.click('.flow-foot >> text=Sort'); await p.waitForTimeout(400);
  assert(await p.locator('.sec-head', { hasText: 'Today' }).count() === 1 && await p.locator('.sec-head', { hasText: 'No date yet' }).count() === 0, 'before noon, things with no day are for today');
  await shot('sorted');
  await p.click('.flow-foot >> text=Put away'); await p.waitForTimeout(1100);

  // "Your day" comes next, with all of it on it: what he gave a time has one, the rest is loose (Dec 30).
  const day = p.locator('.flow .board'), sees = async () => (await day.innerText()).replace(/\s+/g, ' '), loose = async () => (await day.locator('.any .pc:not(.ex) .pc-main > span').allInnerTexts());
  assert(await p.locator('.flow h2 >> text=Your day').count() === 1, '"Your day" comes next');
  assert(/6:00 Dance rehearsal/.test(await sees()), 'the rehearsal is on it at 6:00, inside home time');
  assert((await loose()).join(' | ') === 'Order furnace filters for the sanctuary | Walk the roof with Bobby | Call Thomas about dec 2 details | Mow the lawn | Email the alarm company', 'the rest is loose, in the order he said it: ' + (await loose()).join(' | '));
  assert(await day.locator('.dr.todo').count() === 0, 'and nothing was given a time he didn’t say');
  await shot('your-day');
  // "Lay it out", when he'd like a hand: work at work, the call on the drive, the lawn tonight.
  await day.locator('text=Lay it out').click(); await p.waitForTimeout(1200);
  const at = async (t) => (await day.locator('.spot', { hasText: t }).first().innerText()).replace(/\s+/g, ' ');
  assert(/Order furnace filters.*Email the alarm company/.test(await at('until 4:30')), 'laid out: work things at work: ' + await at('until 4:30'));
  assert(/Call Thomas/.test(await at('Drive to work')) && /Mow the lawn/.test(await at('the evening is yours')), 'the call on the drive, the lawn tonight');
  assert((await loose()).join() === 'Walk the roof with Bobby', 'the roof is a handyman job, and this is a church day: it stays loose, for him to say'); await shot('laid-out');
  await day.locator('.any .pc', { hasText: 'Walk the roof' }).locator('.pc-main').click(); await p.waitForTimeout(400); await p.locator('.ps-p', { hasText: 'At work' }).click(); await p.waitForTimeout(700);
  assert((await loose()).length === 0 && /Walk the roof/.test(await at('until 4:30')), 'he puts it at work, with one tap');
  await p.click('.flow-foot >> text=Looks good'); await p.waitForTimeout(400); await p.locator('.flow-foot .btn.primary').click(); await p.waitForTimeout(600);
  assert(await p.locator('.flow').count() === 0, 'and the day starts');

  // 7:45: on the drive, with the call right there. At work: the three things under Work; done is one tap.
  await p.clock.fastForward('02:40:00'); await p.waitForTimeout(800);
  assert(await p.locator('.hero h2').innerText() === 'Drive to work' && await p.locator('.now-drs >> text=Call Thomas').count() === 1, '7:45: the drive, and the call to make on it');
  await p.clock.fastForward('00:20:00'); await p.waitForTimeout(800);
  assert(await p.locator('.hero h2').innerText() === 'Work' && await p.locator('.now-drs .dr.todo').count() === 3, '8:05: at work, with his three things for it');
  assert(await p.locator('.any .pc', { hasText: 'Call Thomas' }).count() === 1, 'the call he didn’t make is loose again, not late');
  await shot('at-work');
  await p.click('[aria-label="Done: Walk the roof with Bobby"]'); await p.waitForTimeout(600);
  assert(await p.locator('.now-drs .dr.todo').count() === 2, 'done: two left at work');
  // 6:10 PM: rehearsal.
  await p.clock.fastForward('10:05:00'); await p.waitForTimeout(1000);
  assert(await p.locator('.hero h2').innerText() === 'Dance rehearsal', '6:10 PM: the rehearsal');
  assert(await p.locator('.any .pc', { hasText: 'Order furnace filters' }).count() === 1, 'and what work didn’t get to is loose again');
  await shot('rehearsal');

  // The rehearsal lands on family time, so Perch asks about it in Talk (Dec 29).
  await p.click('[aria-label="Talk to Perch, new message"]'); await p.waitForTimeout(500);
  assert(/That's over time with|is over time with|over time with/.test(await said(p)), 'the dump says what the rehearsal lands on'); await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  // A thrown-at-me thing, said with its time: quick add reads "6-7" as a time and a length.
  await p.click('[aria-label="Talk to Perch"]'); await p.keyboard.type('Pick up costumes tomorrow 5-5:30'); await p.waitForTimeout(500);
  assert(await p.locator('.talk-hint', { hasText: 'Tomorrow 5–5:30 PM' }).count() === 1, 'Talk says the range it read (5–5:30 PM)');
  await p.keyboard.press('Enter'); await p.waitForTimeout(500);
  const t = await p.evaluate(async () => { const r = indexedDB.open('bird-nest'); return await new Promise((res) => { r.onsuccess = () => { const q = r.result.transaction('tasks').objectStore('tasks').getAll(); q.onsuccess = () => res(q.result.find((x) => x.title === 'Pick up costumes')); }; }); });
  assert(t && t.when === '2026-11-20' && t.time === '17:00' && t.est === 30, 'saved for tomorrow at 5 PM for 30 minutes');

  assert(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log('\nDump-day e2e: all passed');
})().catch((e) => { console.error(e); process.exit(1); });
