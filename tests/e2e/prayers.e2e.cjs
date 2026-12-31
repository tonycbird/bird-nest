/* His prayer list (Dec 12). His words: "an ever going prayer list. Something that I add in prayers, and add notes for
   specifics." Open from Today, Talk and Head; add, notes, prayed today, answered, take off; it stays after a reload;
   the notes and Done stay above the keyboard.
   Run:  npx vite build --mode e2e --outDir <dir> && npx vite preview --outDir <dir> --port 4181 &
         URL=http://localhost:4181/ node tests/e2e/prayers.e2e.cjs */
const { chromium } = require('playwright');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const URL = process.env.URL || 'http://localhost:4181/';
const SHOTS = process.env.SHOTS, THEME = process.env.THEME || 'light';

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
  await ctx.addInitScript((t) => {
    try { localStorage.setItem('nest:theme-mode', t); } catch (e) {}
    const vv = new EventTarget(); vv.height = innerHeight; vv.width = innerWidth; vv.offsetTop = 0; vv.offsetLeft = 0; vv.scale = 1;
    Object.defineProperty(window, 'visualViewport', { get: () => vv, configurable: true });
    window.__keys = (h) => { vv.height = h == null ? innerHeight : innerHeight - h; vv.dispatchEvent(new Event('resize')); };
  }, THEME);
  await ctx.route('https://api.open-meteo.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const shot = async (n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/prayers-${n}-${THEME}.png` }); };
  await p.clock.install({ time: new Date('2026-12-12T17:05:00Z') }); // Saturday 9:05 AM
  await p.goto(URL); await p.waitForTimeout(1400);
  const names = () => p.locator('.prayers .mo-pray-t b').allInnerTexts();

  // From Today: the praying-hands button.
  await p.click('[aria-label="Open menu"]'); await p.click('.side-nav >> text=Prayer list'); await p.waitForTimeout(400);
  assert(await p.locator('.sheet.prayers').count() === 1 && /stay here until they're answered/.test(await p.locator('.prayers .lede').innerText()), 'the side panel → Prayer list (empty, says how it works)');
  for (const t of ['Abby and the baby', 'Dad']) { await p.fill('.prayers .mo-add input', t); await p.keyboard.press('Enter'); await p.waitForTimeout(250); }
  assert(JSON.stringify(await names()) === '["Abby and the baby","Dad"]', 'added two');

  // Notes for the specifics.
  await p.locator('.prayers .mo-pray-t').nth(1).click(); await p.waitForTimeout(300);
  assert(/Added today/.test(await p.locator('.pr-meta').innerText()), 'its sheet: when it was added');
  await p.fill('.pr-notes', 'Back surgery Jan 6\nPray for a quick recovery');
  await p.click('.pr-prayed'); await p.waitForTimeout(250); // typed, then prayed: both stick
  assert(await p.locator('.pr-prayed.on').count() === 1, 'prayed today, from its sheet');
  await shot('sheet');
  await p.click('.sheet:has(.pr-title) > .sheet-x'); await p.waitForTimeout(400); // closing any way keeps the notes
  const dad = p.locator('.prayers .mo-pray').nth(1);
  assert(await dad.locator('small').innerText() === 'Back surgery Jan 6' && /\bon\b/.test(await dad.getAttribute('class')), 'the list shows the first line of the notes, and prayed');
  assert(/2 on your list · 1 prayed for today/.test(await p.locator('.prayers .lede').innerText()), 'the count');
  await shot('list');
  await p.click('.prayers .sheet-x'); await p.waitForTimeout(300);

  // From Talk: "pray for …: specifics", Undo, and "prayer list".
  await p.click('[aria-label^="Talk to Perch"]'); await p.waitForTimeout(400);
  await p.fill('textarea.talk-in', "Pray for Sarah's mom: surgery Friday at 8");
  await p.waitForTimeout(300);
  assert(/Adds to your prayer list · with a note/.test(await p.locator('.talk-hint').innerText()), 'Talk says what it will do: ' + await p.locator('.talk-hint').innerText());
  await p.click('[aria-label="Send"]'); await p.waitForTimeout(500);
  const last = () => p.locator('.talk-th > div').last().innerText();
  assert(/On your prayer list: Sarah's mom\. The specifics are in its notes\./.test(await last()), 'Talk adds it: ' + (await last()).replace(/\s+/g, ' '));
  await p.fill('textarea.talk-in', 'add the Harpers to my prayer list'); await p.click('[aria-label="Send"]'); await p.waitForTimeout(500);
  await p.locator('.talk-chips button', { hasText: 'Undo' }).last().click(); await p.waitForTimeout(400);
  await p.fill('textarea.talk-in', 'prayer list'); await p.click('[aria-label="Send"]'); await p.waitForTimeout(500);
  assert(/3 on your prayer list\./.test(await last()), 'Undo took the Harpers off; "prayer list" counts: ' + (await last()).replace(/\s+/g, ' '));
  await p.locator('.talk-chips button', { hasText: 'Prayer list' }).last().click(); await p.waitForTimeout(500);
  assert(JSON.stringify(await names()) === `["Abby and the baby","Dad","Sarah's mom"]`, 'opens the list, in his order');
  await p.locator('.prayers .mo-pray-t').nth(2).click(); await p.waitForTimeout(300);
  assert(await p.inputValue('.pr-notes') === 'Surgery Friday, Dec 18 at 8', 'the specifics went into its notes, with the date');

  // The keyboard: notes and Done stay above it.
  await p.focus('.pr-notes'); await p.evaluate(() => window.__keys(336)); await p.waitForTimeout(300);
  const notes = await p.locator('.pr-notes').boundingBox(), done = await p.locator('.sheet-actions >> text=Done').boundingBox();
  assert(notes.y >= 0 && notes.y < 508 && done.y + done.height <= 508 + 1, `keyboard up: notes at ${Math.round(notes.y)}, Done at ${Math.round(done.y + done.height)} of 508`);
  await shot('keys');
  await p.evaluate(() => { document.activeElement.blur(); window.__keys(null); }); await p.waitForTimeout(300);

  // Answered, then back; take off, then undo.
  await p.click('.sheet-actions >> text=Answered'); await p.waitForTimeout(400);
  assert(/Sarah's mom/.test(await p.locator('.prayers .mo-answered').innerText()) && (await names()).length === 2, 'answered: kept below');
  await p.locator('.prayers .mo-ans').first().click(); await p.waitForTimeout(300);
  assert(/Answered today/.test(await p.locator('.pr-meta').innerText()), 'its sheet says when');
  await p.click('.sheet-actions >> text=Back on the list'); await p.waitForTimeout(300);
  await p.click('.sheet-actions >> text=Done'); await p.waitForTimeout(300);
  assert((await names()).length === 3, 'back on the list');
  await p.locator('.prayers .mo-pray-t').first().click(); await p.waitForTimeout(300);
  await p.click('.pr-off'); await p.waitForTimeout(400);
  assert((await names()).length === 2, 'taken off');
  await p.click('.toast >> text=Undo'); await p.waitForTimeout(400);
  assert(JSON.stringify(await names()) === `["Abby and the baby","Dad","Sarah's mom"]`, 'undo: back in its place');

  // It stays: a reload, then the link from a buzz or Head's More menu.
  await p.goto(URL + '?open=prayers'); await p.waitForTimeout(1400);
  assert((await names()).length === 3 && await p.locator('.prayers .mo-pray').nth(1).locator('small').innerText() === 'Back surgery Jan 6', 'after a reload: the list and its notes (?open=prayers)');
  await p.click('.prayers .sheet-x'); await p.waitForTimeout(300);
  await p.click('[aria-label="Open menu"]'); await p.click('.side-nav >> text=Head'); await p.waitForTimeout(400);
  await p.click('.hnav .hn:last-child'); await p.waitForTimeout(300);
  await p.click('.menu >> text=Prayer list'); await p.waitForTimeout(400);
  assert(await p.locator('.sheet.prayers').count() === 1, 'Head → More → Prayer list');

  assert(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log('\nPrayers e2e: all passed');
})().catch((e) => { console.error(e); process.exit(1); });
