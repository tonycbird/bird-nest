/* Close the day + three rings (Dec 13, ROADMAP N4/N5). Sunday 7:05 PM: the side panel leads with Close the day;
   wins first, leftovers to tomorrow in one tap, a Slack ask as a loose end, tomorrow's one thing, then "Day closed"
   with the Close ring filled. Today shows the rings, and the week strip counts Monday (his day off) as rest.
   Run:  npx vite build --mode e2e --outDir <dir> && npx vite preview --outDir <dir> --port 4181 &
         URL=http://localhost:4181/ node tests/e2e/closeday.e2e.cjs */
const { chromium } = require('playwright');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const SHOTS = process.env.SHOTS;
const THEME = process.env.THEME || 'light';

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
  await ctx.addInitScript((t) => { try { localStorage.setItem('nest:theme-mode', t); } catch (e) {} }, THEME);
  // The icon badge (N7): record what Perch sets.
  await ctx.addInitScript(() => { window.__badge = null; navigator.setAppBadge = async (n) => { window.__badge = n; }; navigator.clearAppBadge = async () => { window.__badge = 0; }; });
  await ctx.route('https://api.open-meteo.com/**', (r) => r.fulfill({ status: 503, body: '' }));
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const shot = async (n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/closeday-${n}-${THEME}.png` }); };
  await p.clock.install({ time: new Date('2026-12-14T03:05:00Z') }); // Sunday Dec 13, 7:05 PM Pacific
  await p.goto(process.env.URL || 'http://localhost:4181/'); await p.waitForTimeout(1200);
  const idb = (fn, arg) => p.evaluate(async ([src, a]) => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open('bird-nest'); r.onsuccess = () => res(r.result); r.onerror = rej; });
    const put = (s, row) => new Promise((res, rej) => { const tx = db.transaction(s, 'readwrite'); tx.objectStore(s).put(row); tx.oncomplete = res; tx.onerror = rej; });
    const get = (s, k) => new Promise((res) => { const q = db.transaction(s).objectStore(s).get(k); q.onsuccess = () => res(q.result); });
    return (0, eval)(src)({ put, get }, a);
  }, [fn.toString(), arg]);
  const D = '2026-12-13';
  await idb(async ({ put }, d) => {
    const now = Date.now(), at = new Date(d + 'T15:00:00').getTime();
    const T = (id, x) => put('tasks', { id, title: id, notes: '', status: 'open', when: null, due: null, createdAt: now, updatedAt: now, order: 0, tags: [], checklist: [], history: [], ...x });
    await T('Fixed the gym door', { status: 'done', doneAt: at });
    await T('Call Chris about the leak', { when: d });
    await T('Order furnace filters', { when: '2026-12-11' });
    await T('Unlock the gym for Seth', { notes: 'Seth on Slack: can you unlock it\n📧 https://theheart.slack.com/archives/C1/p1', when: d });
    await T('Text Marty back', { when: '2026-12-14', important: true });
    await put('settings', { key: 'days', value: { '2026-12-12': { open: true, close: true }, '2026-12-11': { close: true } }, updated_at: new Date().toISOString() });
  }, D);
  await p.reload(); await p.waitForTimeout(1800);

  // The icon's number: only what needs him today (the Slack ask).
  assert(await p.evaluate(() => window.__badge) === 1, 'the icon badge: 1 (the Slack ask)');

  // Today: a door to it, and nothing that counts or scores (Dec 29, Dec 30).
  assert(await p.locator('.door >> text=Plan your week').count() === 1 && await p.locator('.scroller .rings').count() === 0, 'Sunday evening: the door is Plan your week; no rings to close on Today');
  assert(!/streak|in a row/i.test(await p.locator('.scroller').innerText()), 'and no streak');
  await shot('today');

  // The side panel after 5 PM: Close the day first.
  await p.click('[aria-label="Open menu"]'); await p.waitForTimeout(400);
  const firstRhythm = p.locator('.side-nav').nth(1).locator('.side-w').first();
  assert((await firstRhythm.innerText()).trim() === 'Close the day', 'evening: Close the day leads the rhythms');
  await firstRhythm.click(); await p.waitForTimeout(600);

  // 1. Wins
  assert(await p.locator('.flow h2 >> text=Good evening, Anthony.').count() === 1, 'Close the day opens: Good evening');
  assert(/1 thing done today/.test(await p.locator('.flow .lede').innerText()) && await p.locator('.cd-win >> text=Fixed the gym door').count() === 1, 'wins first: what got done');
  await shot('wins');
  await p.click('.flow-foot >> text=Begin'); await p.waitForTimeout(400);

  // 2. Still open: the Slack ask isn't here (it's a loose end); all to tomorrow in one tap, with Undo.
  const rows = p.locator('.cd-list .cd-row');
  assert(await rows.count() === 2, 'still open: two (today + Friday)');
  assert(await p.locator('.cd-list >> text=from Fri').count() === 1, 'an older one says where it came from');
  await shot('open');
  await p.click('text=All to tomorrow'); await p.waitForTimeout(600);
  assert(await rows.count() === 0 && /Nothing left/.test(await p.locator('.flow .lede').innerText()), 'all moved to tomorrow');
  const moved = await idb(({ get }) => get('tasks', 'Call Chris about the leak'));
  assert(moved.when === '2026-12-14', 'it lands on tomorrow');
  await p.click('.flow-foot >> text=Next'); await p.waitForTimeout(400);

  // 3. Loose ends: the Slack ask, with Tomorrow / done / not mine.
  assert(await p.locator('.flow h2 >> text=Loose ends').count() === 1, 'loose ends');
  const ask = p.locator('.cd-row', { hasText: 'Unlock the gym for Seth' });
  assert(await ask.count() === 1, 'a Slack ask shows here');
  await shot('loose');
  await ask.locator('[aria-label^="Done"]').click(); await p.waitForTimeout(500);
  assert(await ask.count() === 0, 'done in one tap');
  await p.waitForTimeout(400);
  assert(await p.evaluate(() => window.__badge) === 0, 'the badge clears when nothing needs him');
  await p.click('.flow-foot >> text=Next'); await p.waitForTimeout(400);

  // 4. Tomorrow: pick its one thing (the important one is first).
  assert(await p.locator('.flow h2 >> text=Tomorrow').count() === 1 && /Monday\. A day off\./.test(await p.locator('.flow .lede').innerText()), 'tomorrow: ' + await p.locator('.flow .lede').innerText());
  await p.locator('.flow .pc.ex', { hasText: 'Devotional' }).click(); await p.waitForTimeout(500); assert(await p.locator('.flow .pc.ex.on', { hasText: 'Devotional' }).count() === 1, 'a yes to the devotional, the night before');
  const first = p.locator('.mo-ones .mo-one').first();
  assert((await first.innerText()).includes('Text Marty back'), 'tomorrow\'s choices: the important one first');
  await first.click();
  await shot('tomorrow');
  await p.click('.flow-foot >> text=Set it'); await p.waitForTimeout(800);

  // 5. Day closed: the Close ring is filled.
  assert(await p.locator('.flow h2 >> text=Day closed.').count() === 1, 'Day closed.'); assert(await p.evaluate(() => { const e = document.querySelector('.flow-body'); return e.scrollWidth <= e.clientWidth; }), 'and nothing slides sideways while he flies home');
  const big = p.locator('.flow .rings.big');
  assert(await big.locator('.rg.on').count() === 1 && /Day closed/.test(await big.innerText()) && !/streak/.test(await big.innerText()), 'the Close ring fills: Day closed');
  // Seen, not just marked: the closed ring is filled, an open one is hollow (Dec 26: a style name had it hollow everywhere).
  await p.waitForTimeout(400);
  const fill = (sel) => p.locator(sel).first().evaluate((e) => getComputedStyle(e).backgroundColor);
  const full = await fill('.flow .rings.big .rg.on .rg-o'), hollow = await fill('.flow .rings.big .rg:not(.on) .rg-o');
  assert(full !== hollow && !/, 0\)$|transparent/.test(full) && /, 0\)$|transparent/.test(hollow), `the ring looks filled: ${full} vs ${hollow}`);
  const one = await idb(({ get }) => get('settings', 'one'));
  assert(one.value.day === '2026-12-14' && one.value.text === 'Text Marty back', 'tomorrow\'s one thing is set');
  await shot('closed');
  await p.click('.flow-foot >> text=Done'); await p.waitForTimeout(700);
  assert(await p.locator('.flow').count() === 0, 'closes');

  // Today again: the day is closed, and it says rest. The two rings at the end of Close the day open the week strip; Monday off reads as rest, never a miss.
  assert(await p.locator('.hero h2').innerText() === 'Rest well.' && await p.locator('.door').count() === 0, 'Today: Rest well, and no doors');
  assert(/Devotional/.test(await p.locator('.tmrw').innerText()), 'tomorrow has what he said yes to');
  await p.evaluate(() => { document.querySelector('[aria-label="Open menu"]').click(); }); await p.waitForTimeout(400); await p.locator('.side-w', { hasText: 'Close the day' }).click(); await p.waitForTimeout(500);
  for (let i = 0; i < 7 && !(await p.locator('.flow .rings.big').count()); i++) { await p.locator('.flow-foot .btn.primary').last().click(); await p.waitForTimeout(450); }
  await p.locator('.flow .rings.big').click(); await p.waitForTimeout(500);
  const dots = p.locator('.wk-dots .wk');
  assert(await dots.count() === 7, 'the week strip: 7 days');
  assert(await dots.nth(0).evaluate((e) => e.className) === 'wk closed', 'Sunday (today) closed');
  assert(await dots.nth(1).evaluate((e) => e.className) === 'wk ahead', 'Monday is ahead');
  await shot('week');
  await p.click('.sheet-actions >> text=Done'); await p.waitForTimeout(400);

  // The 7 PM buzz opens it too (?open=shutdown).
  await p.goto((process.env.URL || 'http://localhost:4181/') + '?open=shutdown'); await p.waitForTimeout(1200);
  assert(await p.locator('.flow h2 >> text=Good evening, Anthony.').count() === 1, 'the buzz link opens Close the day');
  assert(errs.length === 0, 'no page errors: ' + errs.join(' | '));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
