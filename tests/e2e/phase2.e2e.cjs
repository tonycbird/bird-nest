/* Phase 2 end-to-end checks in a phone-sized Chromium.
   Run:  npm run build && npx vite preview --port 4180 &
         node tests/e2e/make-seed.mjs /tmp/seed.json
         SEED=/tmp/seed.json URL=http://localhost:4180/ node tests/e2e/phase2.e2e.cjs
   Needs Playwright (npx playwright, or a global install). Not part of `npm test`. */
const { chromium } = require('playwright'), { time } = require('./help.cjs');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport:{width:390,height:844}, serviceWorkers:'block', timezoneId:'America/Los_Angeles' });
  await ctx.addInitScript(() => { try { const f = JSON.parse(localStorage.getItem('nest:focus') || '{}'); localStorage.setItem('nest:focus', JSON.stringify({ ...f, extras: true })); } catch (e) {} }); // Body, Plan tomorrow etc. wait under Extras (Dec 13)
  const p = await ctx.newPage();
  await p.clock.setFixedTime(new Date('2026-10-15T15:00:00Z'));
  const errs=[]; p.on('pageerror', e=>errs.push('PAGE '+e.message));
  await p.goto((process.env.URL || 'http://localhost:4180/')); await p.waitForTimeout(700);
  await p.waitForTimeout(2300); // let it finish laying out the usual day (Body's workout lands last), then clear it all
  // These checks start from an empty River: keep the workout from landing on it by itself (that's tested in phase3).
  await p.evaluate(async () => { const db = await new Promise((res) => { const r = indexedDB.open('bird-nest'); r.onsuccess = () => res(r.result); }); await new Promise((res) => { const tx = db.transaction(['settings', 'blocks', 'steps'], 'readwrite'); tx.objectStore('blocks').clear(); tx.objectStore('steps').clear(); tx.objectStore('settings').put({ key: 'day', value: { workout: false, calendars: null, week: false }, updated_at: new Date().toISOString() }); tx.oncomplete = res; }); const all = await new Promise((res) => { const q = db.transaction('blocks').objectStore('blocks').getAll(); q.onsuccess = () => res(q.result); }); await new Promise((res) => { const tx = db.transaction('blocks', 'readwrite'); for (const x of all) if (x.source_type === 'week') tx.objectStore('blocks').delete(x.id); tx.oncomplete = res; }); });
  await p.reload(); await p.waitForTimeout(700);
  // Talk (the ＋) from Today: a task said first thing lands today and the sheet steps aside
  await p.click('[aria-label="Talk to Perch"]'); await p.keyboard.type('Call Smith ~15m'); await p.keyboard.press('Enter'); await p.waitForTimeout(500);
  assert(await p.locator('.any .pc', { hasText: 'Call Smith' }).count() === 1, 'quick add from Today shows up as one of its pieces');
  await p.click('.any .pc-main >> text=Call Smith'); await p.waitForTimeout(400); await p.locator('.ps-p', { hasText: 'At a time' }).click(); await p.waitForTimeout(300); await time(p, '', '08:00', { onSheet: true }); await p.waitForTimeout(500);
  assert(await p.locator('.hero h2 >> text=Call Smith').count() === 1, "given a time, it's what's now");
  // finish it there → task done
  await p.click('.hero .now-acts >> text=Done'); await p.waitForTimeout(500);
  await p.click('[aria-label="Open menu"]'); await p.click('.side-nav >> text=Head'); await p.waitForTimeout(300);
  // Head first run → Start fresh
  await p.click('button >> text=Start fresh'); await p.waitForTimeout(500);
  await p.click('.hnav .hn:last-child'); await p.waitForTimeout(250); await p.click('.menu >> text=Done'); await p.waitForTimeout(300);
  assert(await p.locator('.task.done >> text=Call Smith').count() === 1, 'finishing the River block completed the task (Logbook)');
  // Templates: Handyman Job
  await p.click('.hn >> text=Projects'); await p.click('[aria-label="New project"]'); await p.click('text=From a template'); await p.waitForTimeout(300);
  await p.click('.qd button >> text=Handyman Job'); await p.fill('input[placeholder="Smith bathroom remodel"]', 'Jones deck'); await p.click('text=Create'); await p.waitForTimeout(600);
  assert(await p.locator('h1 >> text=Jones deck').count() === 1, 'template created the project');
  assert(await p.locator('.sec-head >> text=Close out').count() === 1, 'template sections present');
  // Delete project → Trash → restore
  await p.click('[aria-label="Project options"]'); await p.click('.menu >> text=Delete project'); await p.click('.sheet-actions >> text=Delete'); await p.waitForTimeout(500);
  await p.click('.hnav .hn:last-child'); await p.waitForTimeout(250); await p.click('.menu >> text=Head settings'); await p.waitForTimeout(250); await p.click('text=Recently deleted'); await p.waitForTimeout(300);
  assert(await p.locator('text=Jones deck').count() >= 1, 'deleted project waits in Recently deleted');
  await p.locator('.kv >> text=Jones deck').locator('xpath=..').locator('button >> text=').first().click().catch(async()=>{ await p.locator('button >> text=').first().click(); });
  await p.waitForTimeout(500);
  await p.click('.hn >> text=Projects');
  assert(await p.locator('.pcard >> text=Jones deck').count() === 1, 'restore brings it back');
  // Day planner tomorrow → put on tomorrow's River
  await p.click('.hn >> text=Today'); await p.click('[aria-label=More]'); await p.click('.menu >> text=Plan tomorrow'); await p.waitForTimeout(300);
  await p.fill('.day-planner input', 'Pick up trailer'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  await p.click("text=Put on tomorrow's day"); await p.waitForTimeout(500);
  await p.click('.flow-foot >> text=Done');
  await p.click('[aria-label="Open menu"]'); await p.click('.side-nav >> text=Today'); await p.waitForTimeout(400); await p.locator('.t-foot button', { hasText: 'Tomorrow' }).click(); await p.waitForTimeout(500);
  assert(await p.locator('.tmrw-s .dr', { hasText: 'Pick up trailer' }).count() + await p.locator('.tmrw-s .pc', { hasText: 'Pick up trailer' }).count() === 1, 'tomorrow has it, once'); await p.click('.tmrw-s .sheet-x'); await p.waitForTimeout(300);
  // Shutdown in the evening → quiet screen on Head
  await p.clock.setFixedTime(new Date('2026-10-16T02:30:00Z')); // 7:30 PM PT Oct 15
  await p.click('[aria-label="Open menu"]'); await p.click('.side-nav >> text=Head'); await p.click('.hn >> text=Today'); await p.click('.top-actions [aria-label=More]'); await p.waitForTimeout(250); await p.click('.sheet >> text=Close the day'); await p.waitForTimeout(300);
  for (let i=0;i<5;i++){ const nx = await p.$('.flow-foot .btn.primary'); if (nx) { await nx.click(); await p.waitForTimeout(350);} } // Close the day (Dec 13): Begin, Next, Next, Skip, Done
  await p.click('[aria-label="Open menu"]'); await p.click('.side-nav >> text=Head'); await p.waitForTimeout(400);
  assert(await p.locator('text=Off for the night').count() === 1, 'after shutdown, Head shows the quiet screen');
  await p.click('text=Open Head anyway'); await p.waitForTimeout(300);
  assert(await p.locator('.hnav').count() === 1, '"Open Head anyway" works');
  console.log(errs.length ? errs.join('\n') : 'no page errors');
  await b.close();
})().catch(e => { console.error(e.message); process.exit(1); });
