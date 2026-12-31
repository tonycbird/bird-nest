/* Heads up (Dec 29): said in Talk, up at 30, 14, 7 and 1 day, on the day and after, until he says Done.
   Run:  URL=http://localhost:4181/ node tests/e2e/headsup.e2e.cjs   (SHOTS=dir THEME=light for pictures) */
const { chromium } = require('playwright');
const { said } = require('./help.cjs');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const SHOTS = process.env.SHOTS, THEME = process.env.THEME || 'dark', URL0 = process.env.URL || 'http://localhost:4181/';
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
  await ctx.addInitScript((t) => { try { localStorage.setItem('nest:theme-mode', t); } catch (e) {} }, THEME);
  await ctx.route('https://api.open-meteo.com/**', (r) => r.fulfill({ status: 503, body: '' }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const shot = async (n) => { if (SHOTS) { await p.waitForTimeout(400); await p.screenshot({ path: `${SHOTS}/hu-${n}-${THEME}.png` }); } };
  const at = async (iso) => { await p.clock.setSystemTime(new Date(iso)); await p.goto(URL0); await p.waitForTimeout(1300); };
  const talk = async (t) => { if (!(await p.locator('.talk-in').count())) { await p.click('[aria-label="Talk to Perch"]'); await p.waitForTimeout(300); } await p.fill('textarea.talk-in', t); await p.click('[aria-label="Send"]'); await p.waitForTimeout(900); return (await p.locator('.talk-in').count()) ? (await said(p)).trim() : (await p.locator('.toast').last().innerText()).replace(/\s*Undo\s*$/, '').replace(/\s+/g, ' ').trim(); };
  const shut = async () => { await p.keyboard.press('Escape'); await p.waitForTimeout(450); };
  await p.clock.install({ time: new Date('2026-12-29T18:00:00Z') }); // Tuesday 10 AM Pacific
  await p.goto(URL0); await p.waitForTimeout(1200);

  let r = await talk('elk tag application due June 5'); assert(/^Added · Elk tag application · due Jun 5\. I'll bring it up 30, 14, 7 and 1 day before/.test(r), 'said once: ' + r);
  r = await talk("what's on my list today?"); assert(!/elk/i.test(r), "not on today's list: " + r);
  r = await talk('remember my hunting license expires January 13'); assert(r === "Got it: Hunting license expires, due Jan 13. I'll bring it up 14, 7 and 1 day before.".replace('14, 7', '14, 7') || /Hunting license expires, due Jan 13/.test(r), 'an expiry: ' + r);
  r = await talk('spring bear applications open January 15 and close February 15'); assert(/It opens Jan 15 and closes Feb 15\. I'll say so when it opens\. I'll bring it up 30, 14, 7 and 1 day before it closes\./.test(r), 'a window: ' + r);
  r = await talk('read my Bible every morning at 5'); assert(/Read my Bible · Tomorrow 5:00 AM · every day/.test(r), 'every morning is 5 AM, every day, from tomorrow: ' + r);
  r = await talk('turn in the church safety form by January 8'); assert(/^Added.{1,3}Turn in the church safety form · due Friday, Jan 8\. I'll bring it up 7 and 1 day before/.test(r), '"by" is a due date: ' + r);
  r = await talk("what's due before June 10?"); assert(/^Before June 10:/.test(r) && /Elk tag application \(due\)/.test(r) && /Hunting license/.test(r), 'asked: ' + r.replace(/\n/g, ' / '));
  r = await talk('what do I have in March?'); assert(/^Nothing in March that I know of\./.test(r), 'an empty month: ' + r);
  await shut();
  assert(await p.locator('.hu-line').count() === 0, 'nothing speaks up yet: no line');

  await at('2027-01-01T18:00:00Z'); // Jan 1: the form is 7 days out
  const line = p.locator('.hu-line');
  assert(await line.count() === 1 && /church safety form/i.test(await line.innerText()) && /7 days/.test(await line.innerText()), 'Today, 7 days out: ' + (await line.innerText()).replace(/\s+/g, ' '));
  await shot('today');
  await line.click(); await p.waitForTimeout(600);
  const sheet = p.locator('.ahead'), row = (t) => sheet.locator('.hu-row', { hasText: t });
  assert(/^7\s*days$/.test((await row('church safety form').locator('.hu-d').innerText()).trim()) && await row('church safety form').locator('.hu-acts').count() === 1, 'Coming up opens on it, with its buttons');
  assert(await sheet.locator('.hu-first .hu-tick').count() === 6, 'six dates offered, none ticked'); assert(await sheet.locator('.hu-tick.on').count() === 0 && await sheet.locator('.hu-first .btn.primary').isDisabled(), 'nothing added by itself');
  await shot('sheet');
  await row('church safety form').locator('text=Got it').click(); await p.waitForTimeout(500);
  await sheet.locator('.hu-tick', { hasText: 'estimated tax' }).click(); await sheet.locator('.hu-tick', { hasText: 'deer and elk' }).click(); await p.waitForTimeout(200);
  await sheet.locator('.hu-first').scrollIntoViewIfNeeded(); await shot('first');
  await sheet.locator('.hu-first .btn.primary').click(); await p.waitForTimeout(600);
  assert(await sheet.locator('.hu-first').count() === 0 && await row('estimated tax').count() === 1, 'the two he ticked are on; the offer is gone');
  await sheet.locator('[aria-label="Add something with a day"]').fill('truck tabs expire January 20'); await p.keyboard.press('Enter'); await p.waitForTimeout(600);
  assert(await row('Truck tabs expire').count() === 1, 'typed right there');
  await sheet.locator('.hu-far').click(); await p.waitForTimeout(300); assert(await row('Elk tag application').count() === 1, 'further out: June');
  await row('Hunting license').locator('text=Got it').click(); await p.waitForTimeout(400);
  await sheet.locator('.sheet-x').click(); await p.waitForTimeout(500);
  assert(await line.count() === 0, 'waved off (the license, up since Dec 30, too): quiet again');

  await at('2027-01-07T18:00:00Z'); // the day before
  const piece = p.locator('.any .pc', { hasText: 'church safety form' }); // from the day before it's one of his pieces, and says so itself: nothing is said twice (Dec 30)
  assert(await piece.count() === 1 && /due tomorrow/.test(await piece.innerText()) && !/church safety form/i.test(await line.innerText().catch(() => '')), 'the day before: ' + (await piece.innerText()).replace(/\s+/g, ' '));
  await at('2027-01-09T18:00:00Z'); // the day after
  assert(/late$/.test((await piece.innerText()).trim()), 'past due stays: ' + (await piece.innerText()).replace(/\s+/g, ' '));
  await p.goto(URL0 + '?open=ahead'); await p.waitForTimeout(1200); await shot('late');
  await row('church safety form').locator('text=Pick a day').click(); await p.waitForTimeout(200); await p.locator('.dp-quick >> text=Tomorrow').click(); await p.locator('.dp-set').click(); await p.waitForTimeout(500);
  assert(/you picked Jan 10/.test(await row('church safety form').innerText()), 'given a day');
  await row('church safety form').locator('.chip.on').click(); await p.waitForTimeout(500);
  assert(await row('church safety form').count() === 0, 'Done: gone'); await p.click('text=Undo'); await p.waitForTimeout(500); assert(await row('church safety form').count() === 1, 'and Undo brings it back');
  await row('church safety form').locator('.hu-main').click().catch(() => {}); await p.waitForTimeout(300);
  if (!(await row('church safety form').locator('.chip.on').count())) await row('church safety form').locator('.hu-main').click();
  await row('church safety form').locator('.chip.on').click(); await p.waitForTimeout(400);
  await sheet.locator('.sheet-x').click(); await p.waitForTimeout(400);

  await at('2027-01-15T18:00:00Z'); // the window opens
  const words = (await line.innerText()).replace(/\s+/g, ' '); assert(await p.locator('.any .pc', { hasText: 'Hunting license' }).locator('text=late').count() === 1 && !/Hunting/.test(words) && /more/.test(words), 'Jan 15: what slipped is a piece that says late; the line has the rest: ' + words);
  await p.goto(URL0 + '?open=ahead'); await p.waitForTimeout(1200);
  assert(/Open now, until Feb 15/.test(await row('Spring bear').innerText()), 'the window says it is open');
  await sheet.locator('.sheet-x').click(); await p.waitForTimeout(400);
  await p.goto(URL0 + '?open=morning'); await p.waitForTimeout(900); for (let i = 0; i < 4; i++) { await p.locator('.flow-foot .btn').last().click(); await p.waitForTimeout(450); }
  const mo = await p.locator('.flow').innerText(); assert(/Pay estimated tax[^\n]*\s*due today/i.test(mo) && (mo.match(/Pay estimated tax/g) || []).length === 1 && /Spring bear/.test(mo), 'the Morning says it too, once: ' + mo.replace(/\s+/g, ' ').slice(0, 300)); await shot('morning');
  assert(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
