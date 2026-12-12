/* A calendar person (Dec 11). "Things never get on it, I don't look at it, scheduling with people."
   A plan said in Talk goes on his calendar at once and to Supabase (for Google) after the Undo window; a free-time
   answer copies as a text; the day before a plan with someone, Today offers "Confirm with Marty"; a dump puts its
   plans on the calendar too; Sunday's Plan your week walks the week and gives loose tasks a day.
   Run (cloud build):  VITE_SUPABASE_URL=https://fake.supabase.co VITE_SUPABASE_ANON_KEY=x VITE_CLOUD=on npx vite build --outDir <dir>
                       npx vite preview --outDir <dir> --port 4183 &   URL=http://localhost:4183/ node tests/e2e/calendar.e2e.cjs */
const { chromium } = require('playwright');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const SHOTS = process.env.SHOTS;
const session = { access_token: 'aaa.' + Buffer.from(JSON.stringify({ sub: 'u1', exp: 4102444800 })).toString('base64url') + '.sig', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r', user: { id: 'u1', email: 'anthony@example.com', aud: 'authenticated', role: 'authenticated' } };

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles', permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.addInitScript((s) => { try { localStorage.setItem('sb-fake-auth-token', JSON.stringify(s)); } catch (e) {} }, session);
  const adds = [];   // what reached calendar_adds
  const canceled = [];
  await ctx.route(/fake\.supabase\.co/, async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const json = (v, s = 200) => route.fulfill({ status: s, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(v) });
    if (req.method() === 'OPTIONS') return json({});
    if (u.pathname === '/rest/v1/calendar_adds') {
      if (req.method() === 'POST') { const body = JSON.parse(req.postData() || '{}'); adds.push(...(Array.isArray(body) ? body : [body])); return json([], 201); }
      if (req.method() === 'PATCH') { canceled.push(u.searchParams.get('id')); return json([]); }
      return json(adds.map((a) => ({ id: a.id, status: 'pending', google_id: null, note: null })));
    }
    if (u.pathname === '/rest/v1/rpc/nest_claim_gateway') return json(true);
    if (u.pathname.startsWith('/rest/v1/')) return json([]);
    return json({});
  });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const shot = async (n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/cal-${n}.png` }); };
  await p.clock.install({ time: new Date('2026-12-11T21:05:00Z') }); // Friday 1:05 PM Pacific
  await p.goto(process.env.URL || 'http://localhost:4183/'); await p.waitForTimeout(1500);
  await p.click('[aria-label="Open menu"]'); await p.click('.side-nav >> text=Head'); const fresh = p.locator('button >> text=Start fresh'); if (await fresh.count()) await fresh.click(); await p.waitForTimeout(300);
  await p.click('[aria-label="Open menu"]'); await p.click('.side-nav >> text=Today'); await p.waitForTimeout(300);

  const talk = async (t) => {
    await p.fill('textarea.talk-in', t); await p.waitForTimeout(250);
    await p.click('[aria-label="Send"]'); await p.waitForTimeout(700);
    return (await p.locator('.tb:not(.me) .tb-x').allInnerTexts()).pop();
  };
  await p.click('[aria-label^="Talk to Perch"]'); await p.waitForTimeout(500);

  // 1. A plan → his calendar, at once; to Supabase after the Undo window.
  await p.fill('textarea.talk-in', 'coffee with Marty tomorrow 3:30 at Java'); await p.waitForTimeout(400);
  assert(/Adds to your calendar · tomorrow 3:30 PM/.test(await p.locator('.talk').innerText()), 'while typing: says it goes on the calendar');
  await p.click('[aria-label="Send"]'); await p.waitForTimeout(700);
  const r1 = (await p.locator('.tb:not(.me) .tb-x').allInnerTexts()).pop();
  assert(/^On your calendar: Coffee with Marty · Tomorrow 3:30–4:30 PM at Java\. Google Calendar gets it at the 1:10 check\. I'll remind you to confirm with Marty the day before\.$/.test(r1), 'the answer: ' + r1);
  const local = await p.evaluate(async () => {
    const db = await new Promise((res) => { const r = indexedDB.open('bird-nest'); r.onsuccess = () => res(r.result); });
    return new Promise((res) => { const q = db.transaction('calendar').objectStore('calendar').getAll(); q.onsuccess = () => res(q.result); });
  });
  assert(local.some((e) => e.id.startsWith('perch:') && e.title === 'Coffee with Marty' && e.start === '15:30' && e.end === '16:30' && e.location === 'Java'), 'on the phone right away');
  assert(adds.length === 0, 'not sent yet (time for Undo)');
  await p.clock.runFor(9000); await p.waitForTimeout(600);
  assert(adds.length === 1 && adds[0].title === 'Coffee with Marty' && adds[0].start_time === '15:30' && adds[0].location === 'Java' && adds[0].with_whom === 'Marty', 'sent to Supabase for Google: ' + JSON.stringify(adds[0] || null));
  await shot('plan');

  // Undo before it's sent: nothing goes.
  await talk('dentist Thursday at 3');
  await p.locator('.talk-th > div').last().locator('.chip', { hasText: 'Undo' }).click(); await p.waitForTimeout(500);
  await p.clock.runFor(9000); await p.waitForTimeout(500);
  assert(!adds.some((a) => a.title === 'Dentist'), 'undone: nothing sent');

  // A plan with no time: "What time?" then a bare time.
  const q = await talk('dinner with the Harpers Saturday');
  assert(q === 'What time is dinner with the Harpers tomorrow?', 'asks the time: ' + q);
  const a = await talk('6:30');
  assert(/^On your calendar: Dinner with the Harpers · Tomorrow 6:30–8:30 PM\./.test(a), 'then adds it: ' + a);

  // 2. Scheduling with people: free times, ready to text.
  const f = await talk('When am I free Monday?');
  assert(/^Open Monday: .*[AP]M/.test(f) && !/6 AM–9 PM/.test(f), 'free answer, around his usual Monday: ' + f);
  const copy = p.locator('.talk-th > div').last().locator('.chip', { hasText: 'Copy for a text' });
  assert(await copy.count() === 1, 'a chip to copy it for a text');
  {
    await copy.click(); await p.waitForTimeout(300);
    const clip = await p.evaluate(() => navigator.clipboard.readText());
    assert(/^I'm free Monday .+ What works for you\?$/.test(clip), 'copied: ' + clip);
    assert(await p.locator('.talk-th > div').last().locator('.chip', { hasText: 'Copied' }).count() === 1, 'chip says Copied');
  }
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  const close = p.locator('.talk [aria-label="Close"]'); if (await close.count()) await close.first().click();
  await p.waitForTimeout(400);

  // 3. The day before: confirm with Marty (it's after noon).
  const cf = p.locator('.cf');
  assert(await cf.count() === 1 && /Confirm with Marty/.test(await cf.innerText()) && /Coffee · tomorrow at 3:30/.test(await cf.innerText()), 'Today: confirm with Marty: ' + (await cf.count() ? await cf.innerText() : 'none'));
  const href = await cf.locator('a').getAttribute('href');
  assert(/^sms:[?&]body=/.test(href) && decodeURIComponent(href).includes('Hi Marty, still good for coffee tomorrow at 3:30 PM at Java?'), 'Text opens Messages with the words: ' + decodeURIComponent(href));
  await shot('confirm');
  await cf.locator('button[aria-label^="Done"]').click(); await p.waitForTimeout(300);
  assert(await p.locator('.cf').count() === 0, 'done: the line goes');

  // 4. A dump: its plans go on the calendar too.
  await p.click('[aria-label^="Talk to Perch"]'); await p.waitForTimeout(300);
  await p.click('.talk-dump'); await p.waitForTimeout(300);
  await p.fill('textarea.dump', 'haircut Thursday at 4 and clean the garage and call the plumber'); await p.waitForTimeout(400);
  await p.click('.flow-foot >> text=Sort'); await p.waitForTimeout(800);
  const heads = await p.locator('.dsec .sec-head').allInnerTexts();
  assert(heads.some((h) => /^Your calendar · 1$/i.test(h.trim())), 'review: Your calendar · 1: ' + heads.join(' | '));
  await shot('dump');
  await p.click('.flow-foot >> text=Put away'); await p.waitForTimeout(800);
  const looks = p.locator('button >> text=Looks good'); if (await looks.count()) await looks.click();
  await p.clock.runFor(9000); await p.waitForTimeout(600);
  assert(adds.some((x) => x.title === 'Haircut' && x.start_time === '16:00'), 'the haircut went to Supabase for Google: ' + JSON.stringify(adds.map((x) => [x.title, x.day, x.start_time])));

  // 5. Sunday 5 PM: Plan your week.
  await p.clock.setSystemTime(new Date('2026-12-14T01:00:00Z')); // Sunday Dec 13, 5:00 PM Pacific
  await p.reload(); await p.waitForTimeout(1500);
  const line = p.locator('button[aria-label^="Plan your week"]');
  assert(await line.count() === 1, 'Sunday afternoon: Plan your week on Today');
  await line.click(); await p.waitForTimeout(600);
  assert(/Mon Dec 14 to Sun Dec 20/.test(await p.locator('.flow .lede').first().innerText()), 'step 1: next week, Monday to Sunday');
  assert(await p.locator('.pw-day').count() === 7, 'seven days');
  await shot('week');
  await p.click('.flow-foot >> text=Next'); await p.waitForTimeout(400);
  assert(/What's coming up/.test(await p.locator('.flow h2').first().innerText()), 'step 2: what is coming up');
  await p.click('.flow-foot >> text=Nothing else'); await p.waitForTimeout(500);
  assert(/Give your tasks a day/.test(await p.locator('.flow h2').first().innerText()), 'step 3: tasks');
  const picks = await p.locator('.pw-task').evaluateAll((xs) => xs.map((x) => x.innerText.replace(/\s+/g, ' ')));
  assert(picks.some((t) => /Clean the garage Mon/.test(t)) && picks.some((t) => /plumber/i.test(t)), 'each loose task has a day (home things on the day off): ' + picks.join(' | '));
  await shot('place');
  await p.locator('.flow button.primary', { hasText: 'Place' }).click(); await p.waitForTimeout(600);
  assert(/Your week is set/.test(await p.locator('.flow h2').first().innerText()), 'step 4: set');
  await p.click('.flow-foot >> text=Done'); await p.waitForTimeout(500);
  assert(await p.locator('button[aria-label^="Plan your week"]').count() === 0, 'done: off Today until next Sunday');

  assert(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log('\nCalendar e2e: all passed');
})().catch((e) => { console.error(e); process.exit(1); });
