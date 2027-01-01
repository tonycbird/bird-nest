/* His real Dec 14 dictation, said in Talk: "This is my to-do list for tomorrow first we will wake up and check the meat…".
   Talk took it for a calendar plan ("What time is…?"). Now a list said in Talk goes straight to the dump, already sorted:
   ten clean things, all for tomorrow, the Bible verse written right, nothing about the list itself. Put away → his tasks.
   Run:  npx vite build --mode e2e --outDir <dir> && npx vite preview --outDir <dir> --port 4181 &
         URL=http://localhost:4181/ node tests/e2e/dump-talk.e2e.cjs */
const { chromium } = require('playwright');
const { until } = require('./help.cjs');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const SHOTS = process.env.SHOTS;
const THEME = process.env.THEME || 'dark';
const DEC14 = "This is my to-do list for tomorrow first we will wake up and check the meat and get it ready to be filled. Then we will clean the smoker and begin smoking the sticks after those are smoking. We are going to make the breakfast sausages and fill those casings once the snack sticks are done. We will rotate to the sausages at some point we will need to buy letters from the store that I can write Bible verses in we will wrap Thomas's gift and Wright first Corinthians 1013.";

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
  await ctx.addInitScript((t) => { try { localStorage.setItem('nest:theme-mode', t); } catch (e) {} }, THEME);
  await ctx.route('https://api.open-meteo.com/**', (r) => r.fulfill({ status: 503, body: '' }));
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const shot = async (n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/dumptalk-${n}-${THEME}.png` }); };
  await p.clock.install({ time: new Date('2026-12-15T04:39:00Z') }); // Monday Dec 14, 8:39 PM Pacific (his screenshot)
  await p.goto(process.env.URL || 'http://localhost:4181/'); await p.waitForTimeout(1200);

  // Said in Talk: no "What time…?", the dump opens and sorts by itself.
  await p.click('[aria-label="Talk to Perch"]'); await p.waitForTimeout(400);
  await p.fill('textarea.talk-in', DEC14); await p.waitForTimeout(500);
  const hint = await p.locator('.talk-hint, .t-hint, .hint').allInnerTexts().catch(() => []);
  await p.click('[aria-label="Send"]'); await p.waitForTimeout(1500);
  assert(await p.locator('.talk-in').count() === 0, 'Talk steps aside');
  assert(await p.locator('.flow >> text=Brain dump').count() >= 1, 'the dump opens');
  const heads = await p.locator('.dsec .sec-head').allInnerTexts();
  assert(heads.length === 1 && /^Coming up · 10$/i.test(heads[0].trim()), 'sorted already: ten things, all Coming up: ' + heads.join(' | '));
  const titles = await p.locator('.dsec textarea.d-in').evaluateAll((xs) => xs.map((x) => x.value));
  assert(JSON.stringify(titles) === JSON.stringify([
    'Check the meat', 'Get the meat ready to be filled', 'Clean the smoker', 'Begin smoking the sticks', 'Make the breakfast sausages',
    'Fill those casings', 'Rotate to the sausages', 'Buy letters from the store that I can write Bible verses', "Wrap Thomas's gift", 'Write 1 Corinthians 10:13',
  ]), 'each one a thing to do, in his words, the verse written right: ' + titles.join(' | '));
  assert(await p.locator('.dsec .t-meta', { hasText: 'Tue' }).count() === 10 || await p.locator('.dsec .t-meta', { hasText: 'Tomorrow' }).count() === 10, 'each on tomorrow (Tuesday)');
  assert(!titles.some((t) => /to-do|list for|^for$/i.test(t)), 'nothing about the list itself');
  await shot('sorted');

  // Put away: ten tasks for Tuesday.
  await p.click('.flow-foot >> text=Put away'); await p.waitForTimeout(800);
  const all = () => p.evaluate(async () => {
    const db = await new Promise((res) => { const r = indexedDB.open('bird-nest'); r.onsuccess = () => res(r.result); });
    return await new Promise((res) => { const q = db.transaction('tasks').objectStore('tasks').getAll(); q.onsuccess = () => res(q.result); });
  });
  await until(async () => (await all()).filter((t) => t.status === 'open').length >= 10);
  const tasks = await all(), mine = tasks.filter((t) => t.status === 'open');
  assert(mine.length === 10 && mine.every((t) => t.when === '2026-12-15'), 'ten tasks on Tuesday Dec 15: ' + mine.map((t) => t.title + ' ' + t.when).join(' | '));
  assert(mine.some((t) => t.title === 'Write 1 Corinthians 10:13' && !/Wright|1013/.test(t.title)), 'the verse as written');

  // A short plan still goes to the calendar, and two things still get offered, not forced.
  await p.click('[aria-label="Talk to Perch"]'); await p.waitForTimeout(400);
  await p.fill('textarea.talk-in', 'coffee with Marty Friday 3:30 at Java'); await p.waitForTimeout(300);
  await p.click('[aria-label="Send"]'); await p.waitForTimeout(800);
  assert(await p.locator('.flow').count() === 0 && /calendar|Friday/i.test(await p.locator('.talk').innerText()), 'a short plan is still a plan');
  void hint;
  assert(errs.length === 0, 'no page errors: ' + errs.join(' | '));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
