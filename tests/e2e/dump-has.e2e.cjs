/* A dump said to Talk, sorted with what he has (Dec 30). Opened from Talk, the dump used to sort itself before his lists had
   loaded: no projects, no "already on your list". Also: what Perch does by itself, prayers with why, one Undo for all of it.
   Run it like the others: URL=http://localhost:4181/ node tests/e2e/dump-has.e2e.cjs */
const { chromium } = require('playwright');
const { said } = require('./help.cjs');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
  await ctx.route('https://api.open-meteo.com/**', (r) => r.fulfill({ status: 503, body: '' }));
  const p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.clock.install({ time: new Date('2026-12-29T23:40:00Z') }); // Tuesday 3:40 PM Pacific
  await p.goto(process.env.URL || 'http://localhost:4181/'); await p.waitForTimeout(1300);
  const all = (store) => p.evaluate(async (s) => { const db = await new Promise((res) => { const r = indexedDB.open('bird-nest'); r.onsuccess = () => res(r.result); }); return new Promise((res) => { const q = db.transaction(s).objectStore(s).getAll(); q.onsuccess = () => res(q.result); }); }, store);
  const open = async () => (await all('tasks')).filter((t) => t.status === 'open').map((t) => `${t.title}${t.when ? ' ' + t.when.slice(5) : ''}${t.time ? ' ' + t.time : ''}`).sort();
  const box = async () => { if (!(await p.locator('.talk-in').count())) { await p.click('[aria-label="Talk to Perch"]'); await p.waitForTimeout(400); } };
  const talk = async (t) => { await box(); await p.fill('textarea.talk-in', t); await p.waitForTimeout(250); await p.click('[aria-label="Send"]'); await p.waitForTimeout(700); };
  const rows = () => p.evaluate(() => [...document.querySelectorAll('.drow')].map((r) => { const f = r.querySelector('textarea.d-in'); return `${r.classList.contains('off') ? '-' : '+'} ${f ? f.value : r.querySelector('.d-in').textContent} | ${[...r.querySelectorAll('.t-meta > *')].map((x) => x.textContent.trim()).join(', ')}`; }));

  // What he has: a project with a step, a call with no day, milk, a call with a time.
  await p.evaluate(async () => {
    const db = await new Promise((res) => { const r = indexedDB.open('bird-nest'); r.onsuccess = () => res(r.result); }), now = Date.now();
    const areas = await new Promise((res) => { const q = db.transaction('areas').objectStore('areas').getAll(); q.onsuccess = () => res(q.result); });
    const tx = db.transaction('projects', 'readwrite'); tx.objectStore('projects').put({ id: 'p1', name: 'Backyard', areaId: areas[0]?.id ?? null, color: null, description: '', outcome: '', start: null, deadline: null, status: 'active', sections: [], notes: '', client: null, photos: [], order: 1, createdAt: now, completedAt: null, _u: now });
    await new Promise((res) => { tx.oncomplete = res; });
  });
  await p.reload(); await p.waitForTimeout(1300);
  for (const t of ['call Dave', 'buy milk', 'text Marty tomorrow at 10 am', 'put the gym on tonight']) await talk(t); // the gym: he said yes to it, so there's one to skip
  await p.evaluate(async () => { // the call: no day
    const db = await new Promise((res) => { const r = indexedDB.open('bird-nest'); r.onsuccess = () => res(r.result); });
    const ts = await new Promise((res) => { const q = db.transaction('tasks').objectStore('tasks').getAll(); q.onsuccess = () => res(q.result); });
    const tx = db.transaction('tasks', 'readwrite'); for (const t of ts) if (t.title !== 'Text Marty') tx.objectStore('tasks').put({ ...t, when: null }); await new Promise((res) => { tx.oncomplete = res; });
  });
  await p.reload(); await p.waitForTimeout(1300);
  const was = await open(); assert(JSON.stringify(was) === JSON.stringify(['Buy milk', 'Call Dave', 'Text Marty 12-30 10:00']), 'what he has: ' + was.join(', '));

  await talk("okay so I'm off Friday and I need to skip the gym today because I'm sore and call Dave tomorrow at 2 and text Marty tomorrow at 4 and we're out of milk and eggs and for the backyard project rent the sod cutter and pray for Thomas he's having surgery Thursday");
  await p.waitForSelector('.drow'); await p.waitForTimeout(400);
  const r = await rows(); console.log('  ' + r.join('\n  '));
  const row = (t) => r.find((x) => x.slice(2).startsWith(t)) || '';
  assert(row("I'm off Friday").includes('Makes Friday a day off') && row('Skip the gym today').includes('Skips gym · today'), 'what Perch will do, in few words');
  assert(row('Call Dave').startsWith('+') && row('Call Dave').includes('On your list. Moves it') && row('Call Dave').includes('Tomorrow'), 'he has the call: it moves');
  assert(row('Text Marty').startsWith('+') && row('Text Marty').includes('Also tomorrow at 10 AM'), 'a text with a time of its own is one more: ' + row('Text Marty'));
  assert(row('Milk').startsWith('-') && row('Milk').includes('On your list') && row('Eggs').startsWith('+'), 'milk is on the list already; eggs are new');
  const over = await p.evaluate(() => { const r = [...document.querySelectorAll('.drow')].find((x) => (x.querySelector('textarea.d-in')?.value ?? '').startsWith('Rent the sod')); let e = r; while (e && !/Backyard/.test(e.textContent)) e = e.parentElement; return !!e && !e.matches('body, html, #root, .flow'); });
  assert(over && row('Rent the sod cutter').startsWith('+'), 'it knows his projects, opened from Talk: the sod cutter is under Backyard');
  assert(row('Thomas') !== '', 'Thomas is for the prayer list');
  const foot = (await p.locator('.flow-foot').innerText()).replace(/\s+/g, ' '); assert(/Put away 7\b/.test(foot), 'seven to put away, the milk left out: ' + foot);
  if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/dump-has.png` });

  await p.click('.flow-foot >> text=/Put away/'); await p.waitForTimeout(900);
  const now = await open(); assert(JSON.stringify(now) === JSON.stringify(['Buy eggs', 'Buy milk', 'Call Dave 12-30 14:00', 'Rent the sod cutter', 'Text Marty 12-30 10:00', 'Text Marty 12-30 16:00']), 'one of each: ' + now.join(', '));
  const loose = await p.locator('.scroller .any').innerText().catch(() => ''); assert(!/Call Dave|Text Marty/.test(loose), "tomorrow's calls aren't on today: " + loose.replace(/\s+/g, ' '));
  const pray = (await all('settings')).find((x) => x.key === 'prayers')?.value.items; assert(pray?.length === 1 && pray[0].text === 'Thomas' && pray[0].notes === "He's having surgery Thursday, Dec 31.", 'prayed for by name, the why in his notes');
  const gym = (await all('blocks')).filter((x) => x.day === '2026-12-29' && /\|gym$/.test(x.source_id ?? '')); assert(gym.length === 1 && (gym[0].deleted_at || gym[0].status === 'skipped'), 'the gym is skipped');
  await p.click('.toast >> text=Undo'); await p.waitForTimeout(1200);
  const back = await open(); assert(JSON.stringify(back) === JSON.stringify(was), 'one Undo, and it is as it was: ' + back.join(', '));
  assert(!((await all('settings')).find((x) => x.key === 'prayers')?.value.items.length), 'the prayer too');

  // Said again in Talk: never a second one by accident.
  await talk('call Dave Thursday at 10'); assert(/You had this one already/.test(await p.locator('.talk-note, .tk-note').last().innerText().catch(async () => said(p))), 'it says he had it');
  assert((await open()).filter((x) => x.startsWith('Call Dave')).join() === 'Call Dave 12-31 10:00', 'one call, on Thursday');
  await p.locator('.talk-chips .chip', { hasText: 'Make a second one' }).last().click(); await p.waitForTimeout(600);
  assert((await open()).filter((x) => x.startsWith('Call Dave')).join() === 'Call Dave,Call Dave 12-31 10:00', 'a second one when he wants it');
  assert(!errs.length, 'no errors ' + errs.join(' | '));
  await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
