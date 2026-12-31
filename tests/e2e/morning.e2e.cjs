/* The Morning (Dec 12): his own routine, one calm step at a time. Weather (faked: snow on the way) with a heads-up for
   the walks, his devotional (a reminder: no Scripture of Perch's own), his prayer list with notes, his day, the dump, and his one thing, which
   then sits on Today until it's done. Also: the keyboard never covers Talk's newest message (a fake iPhone keyboard).
   Run:  npx vite build --mode e2e --outDir <dir> && npx vite preview --outDir <dir> --port 4181 &
         URL=http://localhost:4181/ node tests/e2e/morning.e2e.cjs */
const { chromium } = require('playwright');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const SHOTS = process.env.SHOTS;
const THEME = process.env.THEME || 'dark';
const days = ['2026-12-11', '2026-12-12'];
const hourly = { time: [], temperature_2m: [], weather_code: [], precipitation_probability: [], snowfall: [] };
for (const d of days) for (let h = 0; h < 24; h++) {
  hourly.time.push(`${d}T${String(h).padStart(2, '0')}:00`);
  const snowing = d === days[0] && h >= 10 && h <= 15;
  hourly.temperature_2m.push(snowing ? 29 : 25); hourly.weather_code.push(snowing ? 73 : 3);
  hourly.precipitation_probability.push(snowing ? 80 : 10); hourly.snowfall.push(snowing ? 0.2 : 0);
}
const WX = { daily: { time: days, weather_code: [73, 3], temperature_2m_max: [31.4, 28], temperature_2m_min: [22.2, 18], precipitation_probability_max: [80, 10], snowfall_sum: [1.2, 0], sunrise: ['2026-12-11T07:32', '2026-12-12T07:33'], sunset: ['2026-12-11T15:57', '2026-12-12T15:57'] }, hourly };

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
  await ctx.addInitScript((t) => {
    try { localStorage.setItem('nest:theme-mode', t); } catch (e) {}
    // A stand-in for the iPhone's keyboard: the visual viewport shrinks, the page doesn't.
    const vv = new EventTarget(); vv.height = innerHeight; vv.width = innerWidth; vv.offsetTop = 0; vv.offsetLeft = 0; vv.scale = 1;
    Object.defineProperty(window, 'visualViewport', { get: () => vv, configurable: true });
    window.__keys = (h) => { vv.height = h == null ? innerHeight : innerHeight - h; vv.dispatchEvent(new Event('resize')); };
  }, THEME);
  let wxCalls = 0;
  await ctx.route('https://api.open-meteo.com/**', (r) => { wxCalls++; r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(WX) }); });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const shot = async (n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/morning-${n}-${THEME}.png` }); };
  await p.clock.install({ time: new Date('2026-12-11T12:31:00Z') }); // Friday 4:31 AM Pacific
  await p.goto(process.env.URL || 'http://localhost:4181/'); await p.waitForTimeout(1500);

  // Today: the weather by the date, and the Morning card says start.
  const wx = p.locator('.t-wx');
  assert(await wx.count() === 1 && /31°/.test(await wx.innerText()) && /Snow, high 31°/.test(await wx.getAttribute('aria-label')), 'weather by the date: 31°, snow');
  assert(await p.locator('.door >> text=Start your morning').count() === 1, 'the door: Start your morning');
  await p.locator('.any .pc.ex', { hasText: 'Devotional' }).click(); await p.waitForTimeout(500); // he picks it for today, so the Morning's tick should show on the day
  await shot('today');
  await p.click('.door >> text=Start your morning'); await p.waitForTimeout(600);

  // 1. Good morning
  assert(/Good morning,\s*Anthony\./.test(await p.locator('.mo-hello').innerText()), 'Good morning, Anthony.');
  assert(/Friday, December 11/i.test(await p.locator('.mo-date').innerText()), 'the date');
  const card = await p.locator('.mo-wx').innerText();
  assert(/31°/.test(card) && /22°/.test(card) && /Snow/.test(card) && /Sunrise 7:32/.test(card), 'weather: ' + card.replace(/\s+/g, ' '));
  const up = p.locator('.mo-up').first();
  assert(/About 1 in\. of snow today, starting around 10 AM\./.test(await up.innerText()), 'heads-up for the walks: ' + (await up.innerText()).replace(/\s+/g, ' '));
  await shot('cover');
  await up.locator('button', { hasText: 'Clear and salt the walks' }).click(); await p.waitForTimeout(400);
  assert(await up.locator('text=On today').count() === 1, 'one tap puts it on today');
  await p.click('.flow-foot >> text=Begin'); await p.waitForTimeout(300);

  // 2. Your devotional: his 365-day book first. Perch shows no Scripture of its own (his words, Dec 12).
  assert(/Your devotional/.test(await p.locator('.flow h2').first().innerText()), 'your devotional');
  assert(/December 11/.test(await p.locator('.mo-devo').innerText()) && /Day 345 of 365/.test(await p.locator('.mo-devo').innerText()), 'today\'s page: ' + (await p.locator('.mo-devo').innerText()).replace(/\s+/g, ' '));
  assert(await p.locator('a[href*="esv.org"], a[href*="bible.com"], a[href^="youversion"]').count() === 0 && !/Psalm|Proverbs/.test(await p.locator('.flow').innerText()), 'no readings of Perch\'s own');
  await p.click('.mo-devo'); await p.waitForTimeout(200);
  assert(await p.locator('.mo-devo.done').count() === 1 && /Read/.test(await p.locator('.mo-devo-s').innerText()), 'I read it: marked');
  await shot('devo');
  await p.click('.flow-foot >> text=Next'); await p.waitForTimeout(300);

  // 3. Pray: his ever-going list, with notes for the specifics.
  for (const t of ['Abby and the baby', 'The Heart staff', 'Dad']) { await p.fill('.mo-add input', t); await p.keyboard.press('Enter'); await p.waitForTimeout(250); }
  assert(JSON.stringify(await p.locator('.mo-pray-t b').allInnerTexts()) === JSON.stringify(['Abby and the baby', 'The Heart staff', 'Dad']), 'three on the list');
  await p.locator('.mo-pray-c').first().click(); await p.waitForTimeout(250);
  assert(await p.locator('.mo-pray.on').count() === 1 && await p.locator('.mo-pray-c').first().getAttribute('aria-pressed') === 'true', 'prayed: checked');
  // Notes: tap the words, write the specifics, Done.
  await p.locator('.mo-pray-t').nth(1).click(); await p.waitForTimeout(300);
  await p.fill('.pr-title', 'The Heart staff and volunteers');
  await p.fill('.pr-notes', 'Christmas Eve services\nPastor Ben: rest after');
  await p.click('.sheet-actions >> text=Done'); await p.waitForTimeout(400);
  assert(await p.locator('.mo-pray-t').nth(1).locator('b').innerText() === 'The Heart staff and volunteers' && await p.locator('.mo-pray-t').nth(1).locator('small').innerText() === 'Christmas Eve services', 'words changed, and the first line of the notes shows');
  // Answered: from its sheet; kept below.
  await p.locator('.mo-pray-t').nth(2).click(); await p.waitForTimeout(300);
  await p.click('.sheet-actions >> text=Answered'); await p.waitForTimeout(400);
  assert(await p.locator('.mo-pray').count() === 2 && /Dad/.test(await p.locator('.mo-answered').innerText()), 'answered: remembered below');
  await shot('pray');
  await p.click('.flow-foot >> text=Next'); await p.waitForTimeout(300);

  // 4. Empty your head. What he says is on the very next page.
  assert(/Empty your head/.test(await p.locator('.flow h2').first().innerText()), 'the dump');
  await p.fill('textarea.dump', 'order furnace filters, tonight fold the laundry'); await p.click('.flow-foot >> text=Sort'); await p.waitForTimeout(500);
  assert(await p.locator('.flow h2:visible').count() === 1 && /2 things/.test(await p.locator('.flow h2:visible').innerText()), 'sorted: one heading, 2 things'); await p.click('.flow-foot >> text=Put away'); await p.waitForTimeout(900);

  // 5. Your day (Dec 30: "in the morning I want to be able to review my day, and make changes to where I see fit"): the same board as Today.
  const day = p.locator('.flow .board'), sees = async () => (await day.innerText()).replace(/\s+/g, ' ');
  assert(/Your day/.test(await p.locator('.flow h2').first().innerText()) && /Now Open until 10:40/.test(await sees()) && /11:00 Work/.test(await sees()), 'your day, from now on: ' + (await sees()).slice(0, 120));
  assert(/the evening is yours Fold the laundry/.test(await sees()) && await day.locator('.any .pc', { hasText: 'Order furnace filters' }).count() === 1, 'the laundry is tonight already, the filters are loose');
  assert(await day.locator('.pc.ex, .dr', { hasText: 'Devotional' }).count() === 0, 'the devotional is read: not asked again, not left to do');
  await day.locator('.any .pc', { hasText: 'Order furnace filters' }).locator('.pc-main').click(); await p.waitForTimeout(400); await p.locator('.ps-p', { hasText: 'At work' }).click(); await p.waitForTimeout(700);
  assert(/Work until 5 · leave by 10:40 Order furnace filters/.test(await sees()), 'one tap, and it’s at work'); await shot('day');
  await p.click('.flow-foot >> text=Looks good'); await p.waitForTimeout(300);

  // 6. One thing
  const opts = await p.locator('.mo-one').allInnerTexts();
  assert(opts.some((o) => /Clear and salt the walks/.test(o)), 'one thing: today\'s tasks to pick from: ' + opts.join(' | '));
  await p.locator('.mo-one', { hasText: 'Clear and salt the walks' }).click(); await p.waitForTimeout(200);
  await shot('one');
  await p.click('.flow-foot >> text=Go get it'); await p.waitForTimeout(600);
  assert(await p.locator('.flow').count() === 0, 'done: back to Today');
  const one = p.locator('.any .pc.star');
  assert(await one.count() === 1 && /Clear and salt the walks/.test(await one.innerText()) && /your one thing/.test(await one.innerText()), 'Today: your one thing leads the pieces');
  assert(await p.locator('.any .pc').first().evaluate((e) => e.classList.contains('star')), 'first of all of them');
  assert(await p.locator('.door').count() === 0, 'the Morning is done: its door is gone');
  await shot('today-one');
  await one.locator('.pc-ck').click(); await p.waitForTimeout(600);
  assert(await one.count() === 0 && /That's the one/.test(await p.locator('.toast').last().innerText()), 'done: “That’s the one. Well done.”');
  const task = await p.evaluate(async () => {
    const db = await new Promise((res) => { const r = indexedDB.open('bird-nest'); r.onsuccess = () => res(r.result); });
    const all = await new Promise((res) => { const q = db.transaction('tasks').objectStore('tasks').getAll(); q.onsuccess = () => res(q.result); });
    return all.find((t) => t.title === 'Clear and salt the walks');
  });
  assert(task && task.status === 'done', 'and the task is done');
  assert(wxCalls <= 2, 'the weather asked once or twice, then kept: ' + wxCalls);

  // The keyboard: in Talk, the newest message and the box stay above it.
  await p.click('[aria-label^="Talk to Perch"]'); await p.waitForTimeout(500);
  for (const t of ['What\'s next?', 'How\'s tomorrow?', 'Bills', 'What\'s next?']) { await p.fill('textarea.talk-in', t); await p.click('[aria-label="Send"]'); await p.waitForTimeout(400); }
  await p.focus('textarea.talk-in');
  await p.evaluate(() => window.__keys(336)); await p.waitForTimeout(300);
  assert(await p.evaluate(() => document.documentElement.classList.contains('kb')), 'keyboard up: noticed');
  const box = await p.locator('.sheet.talk').boundingBox();
  assert(box.y + box.height <= 844 - 336 + 1, 'Talk fits above the keyboard: bottom at ' + Math.round(box.y + box.height));
  const last = await p.locator('.talk-th > div').last().boundingBox();
  const th = await p.locator('.talk-th').boundingBox();
  assert(last.y + last.height <= th.y + th.height + 2, 'the newest message is in sight');
  await shot('keyboard');
  await p.evaluate(() => window.__keys(null)); await p.waitForTimeout(300);
  assert(!(await p.evaluate(() => document.documentElement.classList.contains('kb'))), 'keyboard down: back to full height');

  // Not today: one tap on the cover, and the Morning steps aside until tomorrow.
  await p.evaluate(async () => { // a fresh morning: the mark is kept in two places
    const h = await new Promise((ok) => { const q = indexedDB.open('bird-nest'); q.onsuccess = () => ok(q.result); });
    await new Promise((ok) => { const t = h.transaction('settings', 'readwrite'); t.objectStore('settings').delete('mark:morning'); t.oncomplete = ok; }); h.close(); localStorage.removeItem('nest:morning');
  }); await p.goto((process.env.URL || 'http://localhost:4181/') + '?open=morning'); await p.waitForTimeout(1200);
  await p.click('.flow-foot >> text=Not today'); await p.waitForTimeout(400);
  assert(await p.locator('.flow').count() === 0 && await p.locator('.door').count() === 0 && await p.evaluate(() => localStorage.getItem('nest:morning')) === '2026-12-11', 'Not today: closed, and quiet until tomorrow');

  assert(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log('\nMorning e2e: all passed');
})().catch((e) => { console.error(e); process.exit(1); });
