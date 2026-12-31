/* Dates to remember and the Sunday look-back (Dec 26, X5): kept in Talk or on the Remembered screen, up a week ahead and on
   the day until he taps it; Plan your week opens with last week.
   Run:  URL=http://localhost:4181/ node tests/e2e/dates.e2e.cjs */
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
  const shot = async (n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/dt-${n}-${THEME}.png` }); };
  const at = async (iso) => { await p.clock.setSystemTime(new Date(iso)); await p.goto(URL0); await p.waitForTimeout(1300); };
  const talk = async (t) => { if (!(await p.locator('.talk-in').count())) { await p.click('[aria-label="Talk to Perch"]'); await p.waitForTimeout(300); } await p.fill('textarea.talk-in', t); await p.click('[aria-label="Send"]'); await p.waitForTimeout(700); return said(p).catch(() => ''); };
  await p.clock.install({ time: new Date('2026-12-29T18:00:00Z') }); // Tuesday 10 AM Pacific
  await p.goto(URL0); await p.waitForTimeout(1200);
  let r = await talk("Dad's birthday is January 5, 1960");
  assert(r === "Got it: Dad's birthday is Jan 5. That's next Tuesday.", 'kept: ' + r);
  r = await talk('Our anniversary is June 14, 2022'); assert(/^Got it: Your anniversary is Jun 14\. I'll bring it up a week ahead, every year\.$/.test(r), 'kept: ' + r);
  r = await talk("when is dad's birthday?"); assert(r === "Dad's birthday is Jan 5, 7 days away. Dad turns 67.", 'asked: ' + r);
  r = await talk('any birthdays coming up?'); assert(/^Next: Dad's birthday, next Tuesday; Your anniversary, Jun 14\.$/.test(r), 'which is next: ' + r);
  r = await talk("Dad's birthday is January 6"); assert(/^Updated: Dad's birthday is Jan 6/.test(r), 'said again: changed, not doubled: ' + r);
  await talk("Dad's birthday is January 5, 1960"); await p.keyboard.press('Escape'); await p.waitForTimeout(500);

  const strip = p.locator('.dd-ask', { hasText: "Dad's birthday" });
  assert(await strip.count() === 1 && /is next Tuesday/.test(await strip.innerText()), 'Today, a week ahead: ' + (await strip.innerText()).replace(/\s+/g, ' '));
  await shot('soon');
  await strip.locator('text=Add a task').click(); await p.waitForTimeout(600);
  await shot('task');
  assert(await strip.count() === 0 && /Get something for Dad's birthday/.test(await talk("what's on my list today?")), 'a task, and it steps aside');

  await at('2027-01-05T15:30:00Z'); // the day, 7:30 AM
  assert(/Dad's birthday: Dad turns 67/.test(await strip.innerText()), 'on the day: Dad turns 67');
  assert(/^sms:/.test(await strip.locator('a.chip').getAttribute('href')), 'one tap to text him');
  await shot('day');
  await strip.locator('text=Got it').click(); await p.waitForTimeout(400); await at('2027-01-05T17:00:00Z');
  assert(await strip.count() === 0, 'tapped away: gone for the year');
  await p.goto(URL0 + '?open=morning'); await p.waitForTimeout(900);

  // The Remembered screen: a Dates list, typed right there, changed, forgotten with an undo.
  await p.goto(URL0); await p.waitForTimeout(900);
  await p.click('[aria-label="Open menu"]'); await p.waitForTimeout(300); await p.click('.side-nav >> text=Remembered'); await p.waitForTimeout(500);
  assert(await p.locator('.remembered .rm-row').count() === 2, 'both dates are listed');
  await p.locator('.remembered .field').last().fill("Micah's birthday is April 2"); await p.keyboard.press('Enter'); await p.waitForTimeout(500);
  assert(await p.locator('.remembered .rm-row', { hasText: "Micah's birthday" }).count() === 1, 'added by typing');
  await shot('list');
  await p.locator('.remembered .rm-row', { hasText: "Micah's birthday" }).click(); await p.waitForTimeout(400);
  await p.click('[aria-label^="The day:"]'); await p.waitForTimeout(350); await p.click('.dp-d[aria-label="April 3"]'); await p.click('.dp-set'); await p.waitForTimeout(350); await shot('edit');
  await p.click('.sheet-actions >> text=Done'); await p.waitForTimeout(400);
  assert(/Apr 3/.test(await p.locator('.remembered .rm-row', { hasText: "Micah's birthday" }).innerText()), 'changed to Apr 3');
  await p.click('.remembered .sheet-x').catch(() => p.keyboard.press('Escape')); await p.waitForTimeout(300);
  await talk("forget Micah's birthday"); r = await talk("when is Micah's birthday?"); assert(!/Apr/.test(r), 'forgotten: ' + r);
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);

  // Finish a few things, push one along three times, then Sunday.
  for (const t of ['call the plumber', 'mop the gym floor', 'order filters']) { await talk('add ' + t); await talk('done with ' + t.replace(/^(call|order) /, (m) => m)); }
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  await talk('add fix the back gate today'); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  await p.evaluate(async () => {
    const open = () => new Promise((res, rej) => { indexedDB.databases().then((ds) => { const n = ds.map((d) => d.name).find((x) => /nest/i.test(x)); const q = indexedDB.open(n); q.onsuccess = () => res(q.result); q.onerror = rej; }); });
    const d = await open(); const st = d.transaction('tasks', 'readwrite').objectStore('tasks');
    await new Promise((res) => { st.getAll().onsuccess = (e) => { const t = e.target.result.find((x) => /back gate/i.test(x.title)); t.reschedules = 4; st.put(t).onsuccess = res; }; });
  });
  await at('2027-01-11T00:30:00Z'); // Sunday Jan 10, 4:30 PM
  await p.locator('button[aria-label^="Plan your week"]').click(); await p.waitForTimeout(800);
  assert(/^Last week$/.test(await p.locator('.flow h2').first().innerText()), 'Plan your week opens with last week');
  const txt = await p.locator('.flow').innerText();
  assert(/You got \d+ things? done/.test(txt) && /mop the gym floor/i.test(txt), 'what got done');
  assert(/Keeps getting moved/i.test(txt) && /Moved 4 times/.test(txt), 'what keeps getting moved');
  await shot('last');
  await p.locator('.lb-drag >> text=Someday').click(); await p.waitForTimeout(500);
  assert(await p.locator('.lb-drag').count() === 0 && /^Last week$/.test(await p.locator('.flow h2').first().innerText()), 'decided, and the page stays put');
  await p.click('.flow-foot >> text=The week ahead'); await p.waitForTimeout(500);
  assert(await p.locator('.pw-day').count() === 7, 'then the week ahead');
  await p.click('.flow [aria-label="Back"]').catch(() => {}); await p.waitForTimeout(300);
  assert(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
