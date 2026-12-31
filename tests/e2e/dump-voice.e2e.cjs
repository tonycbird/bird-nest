/* The dump, out loud (Dec 29: "dial in the brain dump… as smooth as possible"). A phone that hears: his words show as he
   says them, Done waits for the last ones, the list is there at once with every day and time where he said it, and a day, a
   time or a morning-or-night guess is one tap to fix. Put away: tasks, shopping and plans, each in its place. Undo: all back.
   Run (e2e build on 4181):  node tests/e2e/dump-voice.e2e.cjs   (THEME=dark|light) */
const { chromium } = require('playwright');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const URL0 = process.env.URL || 'http://localhost:4181/', THEME = process.env.THEME || 'dark';
const SAID = "okay so tomorrow at 6:30 in the morning I have a meeting with TJ at Union coffee and then I need to call Dave about the quote and coffee with Marty Friday at 7 we're out of milk and diapers and unlock the building at 6 on Sunday oh and Greek reading is due Friday the gym door won't close";
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
  await ctx.addInitScript((t) => { try { localStorage.setItem('nest:theme-mode', t); } catch (e) {}
    // Words come in as he talks; the last ones only after he stops, the way the iPhone does it.
    window.__sr = null; window.__late = '';
    window.SpeechRecognition = window.webkitSpeechRecognition = function () { const me = this; window.__sr = me; me.start = () => {}; me.abort = () => me.onend && me.onend(); me.stop = () => { setTimeout(() => { if (window.__late) { me.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: window.__late }], { isFinal: true })] }); window.__late = ''; } me.onend(); }, 250); }; };
    window.__hear = (t) => { const me = window.__sr; me.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: t }], { isFinal: false })] }); };
  }, THEME);
  await ctx.route('https://api.open-meteo.com/**', (r) => r.fulfill({ status: 503, body: '' }));
  const p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.clock.install({ time: new Date('2026-12-29T20:20:00Z') }); // Tuesday 12:20 PM Pacific
  await p.goto(URL0 + '?open=dump'); await p.waitForSelector('textarea.dump');

  await p.click('.dump-mic'); await p.waitForTimeout(200);
  assert(/Listening/.test(await p.locator('.dump-mic').innerText()), 'it says it is listening');
  await p.evaluate(() => window.__hear('okay so tomorrow at 6:30 in the morning')); await p.waitForTimeout(200);
  assert(/6:30 in the morning$/.test(await p.inputValue('textarea.dump')), 'his words show while he is still talking');
  await p.evaluate((t) => window.__hear(t), SAID); await p.waitForTimeout(300);
  await p.evaluate((t) => { window.__late = t; }, SAID + ' and someday I want to build a treehouse');
  await p.click('.flow-foot .btn.primary'); await p.waitForTimeout(700);

  const rows = async () => p.locator('.drow').evaluateAll((xs) => xs.map((x) => `${x.querySelector('textarea').value} | ${[...x.querySelectorAll('.t-meta > *')].map((y) => y.textContent.trim()).join(' · ')}`));
  let r = await rows();
  const want = ['Meeting with TJ | Tomorrow · 6:30–7:30 AM · Union Coffee', 'Coffee with Marty | Fri · 7–8 AM · 7 PM?', 'Unlock the building | Sun · 6 AM', 'Greek reading | Due Fri', 'Call Dave about the quote | Day', 'Fix the gym door | Day · Note', 'Milk | ', 'Diapers | ', 'Build a treehouse | '];
  assert(want.every((w) => r.includes(w)) && r.length === want.length, 'one breath, nine things, each on its day at its time:\n    ' + r.join('\n    '));

  // One tap: it was the evening
  await p.locator('.drow', { has: p.locator('.dr-b.flip') }).locator('.dr-b.flip').click(); await p.waitForTimeout(150);
  r = await rows(); assert(r.includes('Coffee with Marty | Fri · 7–8 PM · 7 AM?'), 'morning or night: one tap');
  // A day for Dave: the calendar waits for him
  const row = (t) => p.locator('.drow').filter({ has: p.locator(`button[aria-label="Move ${t}"]`) });
  await row('Call Dave about the quote').locator('.dr-b.none').click(); await p.waitForTimeout(350);
  assert(await p.locator('.dp-set:disabled').count() === 1 && (await rows()).includes('Call Dave about the quote | Day'), 'the calendar opens with nothing picked');
  await p.locator('.dp-quick .chip', { hasText: 'Tomorrow' }).click(); await p.click('.dp-set'); await p.waitForTimeout(450);
  assert((await rows()).includes('Call Dave about the quote | Tomorrow'), 'Dave is tomorrow');
  // What he said about it
  await row('Fix the gym door').locator('.dr-b', { hasText: 'Note' }).click(); await p.waitForTimeout(150);
  assert(/won't close/.test(await p.locator('.dr-note').innerText()), 'the note opens: ' + await p.locator('.dr-note').innerText());

  await p.click('.flow-foot >> text=Put away'); await p.waitForTimeout(1200);
  const looks = p.locator('button >> text=Looks good'); if (await looks.count()) { await looks.click(); await p.waitForTimeout(400); }
  const saved = () => p.evaluate(async () => {
    const db = await new Promise((res) => { const q = indexedDB.open('bird-nest'); q.onsuccess = () => res(q.result); });
    const all = await new Promise((res) => { const q = db.transaction('tasks').objectStore('tasks').getAll(); q.onsuccess = () => res(q.result); });
    return { tasks: all.filter((t) => !t.deletedAt && t.status !== 'dropped').map((t) => `${t.title}|${t.when ?? ''}|${t.time ?? ''}|${t.due ?? ''}|${t.grocery ? 'shop' : ''}`), adds: JSON.parse(localStorage.getItem('nest:adds') || '[]').map((a) => `${a.title}|${a.day}|${a.start}|${a.place ?? ''}`) };
  });
  const s = await saved();
  assert(s.adds.includes('Meeting with TJ|2026-12-30|06:30|Union Coffee') && s.adds.includes('Coffee with Marty|2027-01-01|19:00|'), 'the plans are plans, mornings are mornings: ' + s.adds.join(', '));
  assert(s.tasks.some((t) => t.startsWith('Unlock the building|2027-01-03|06:00')) && s.tasks.some((t) => /^(?:Buy m|M)ilk\|/.test(t)) && s.tasks.some((t) => /^Greek reading\|[^|]*\|\|2027-01-01/.test(t)) && s.tasks.some((t) => t.startsWith('Call Dave about the quote|2026-12-30')), 'the rest are where they go: ' + s.tasks.join(', '));

  await p.click('.toast button, .toast >> text=Undo'); await p.waitForTimeout(900);
  const u = await saved();
  assert(u.adds.length === 0 && !u.tasks.some((t) => /Unlock the building|[Mm]ilk|Call Dave/.test(t)), 'Undo takes all of it back: ' + JSON.stringify(u));
  assert(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close(); console.log(`\nDump-voice e2e (${THEME}): all passed`);
})().catch((e) => { console.error(e); process.exit(1); });
