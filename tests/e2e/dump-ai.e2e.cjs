/* Brain dump: the phone sorts it at once, then a second look (Dec 11; turned around Dec 29). The helper's AI is faked here
   and slow. His list is there before it answers. Where the phone had it right, nothing moves. A row it ran together comes
   apart, unless he already touched it. No answer, made-up things, or offline: the phone's list stands.
   Run (cloud build):  VITE_SUPABASE_URL=https://fake.supabase.co VITE_SUPABASE_ANON_KEY=x VITE_CLOUD=on npx vite build --outDir <dir>
                       npx vite preview --outDir <dir> --port 4183 &   URL=http://localhost:4183/ node tests/e2e/dump-ai.e2e.cjs */
const { chromium } = require('playwright');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const SHOTS = process.env.SHOTS;
const session = { access_token: 'aaa.' + Buffer.from(JSON.stringify({ sub: 'u1', exp: 4102444800 })).toString('base64url') + '.sig', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r', user: { id: 'u1', email: 'anthony@example.com', aud: 'authenticated', role: 'authenticated' } };
const DEC11 = 'We are gonna go through and make sure that all this is done this is going to be my work to do list so everything that I need to do today for work I need to go around and make sure all the garbage are clean make sure that all the bathrooms are clean make sure that the kids ministry area is presentable and clean then I need to Do the floors in the lobby and reset the coffee and the hot water Then I believe that is all';
const GOOD = { ok: true, when: 'today', where: 'Work @ Church', items: [
  { title: 'Clean all the garbage cans', when: '', where: '', kind: 'task' },
  { title: 'Clean all the bathrooms', when: '', where: '', kind: 'task' },
  { title: 'Make sure the kids ministry area is presentable and clean', when: '', where: '', kind: 'task' },
  { title: 'Do the floors in the lobby', when: '', where: '', kind: 'task' },
  { title: 'Reset the coffee and the hot water', when: '', where: '', kind: 'task' },
] };
const MADE_UP = { ok: true, when: '', where: '', items: ['Paint the fence', 'Call the plumber', 'Order new chairs'].map((title) => ({ title, when: '', where: '', kind: 'task' })) };

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
  await ctx.addInitScript((s) => { try { localStorage.setItem('sb-fake-auth-token', JSON.stringify(s)); } catch (e) {} }, session);
  await ctx.route(/fake\.supabase\.co/, (route) => {
    const u = new URL(route.request().url());
    const json = (v, s = 200) => route.fulfill({ status: s, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(v) });
    if (route.request().method() === 'OPTIONS') return json({});
    if (u.pathname === '/rest/v1/rpc/nest_claim_gateway') return json(true);
    if (u.pathname.startsWith('/rest/v1/')) return json([]);
    return json({});
  });
  let answer = { status: 200, body: GOOD }, asked = [];
  await ctx.route('**/api/sort', async (route) => {
    asked.push({ auth: route.request().headers().authorization, body: JSON.parse(route.request().postData() || '{}') });
    await new Promise((r) => setTimeout(r, 700));
    route.fulfill({ status: answer.status, contentType: 'application/json', body: JSON.stringify(answer.body) });
  });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const shot = async (n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/dump-ai-${n}.png` }); };
  await p.clock.install({ time: new Date('2026-12-11T19:09:00Z') }); // Friday 11:09 AM Pacific, when he dictated it
  await p.goto(process.env.URL || 'http://localhost:4183/'); await p.waitForTimeout(1200);
  await p.click('[aria-label="Open menu"]'); await p.click('.side-nav >> text=Head'); const fresh = p.locator('button >> text=Start fresh'); if (await fresh.count()) await fresh.click(); await p.waitForTimeout(300);
  await p.click('[aria-label^="Talk to Perch"]'); await p.click('.talk-dump'); await p.waitForTimeout(300);
  await p.fill('textarea.dump', DEC11); await p.waitForTimeout(400);
  assert(await p.locator('.flow-foot >> text=Sort · 5').count() === 1, 'the phone already finds five while he types: ' + await p.locator('.flow-foot').innerText());

  const titles = () => p.locator('.dsec textarea.d-in').evaluateAll((xs) => xs.map((x) => x.value));
  const lede = () => p.locator('.flow .lede').first().innerText();
  const FIVE = ['Clean all the garbage', 'Clean all the bathrooms', 'Make sure the kids ministry area is presentable and clean', 'Do the floors in the lobby', 'Reset the coffee and the hot water'];
  const same = async () => JSON.stringify(await titles()) === JSON.stringify(FIVE);

  // 1. His list is there at once; the AI is still thinking
  await p.click('.flow-foot >> text=Sort');
  await p.waitForTimeout(250);
  assert(await same(), 'the list is there right away: ' + (await titles()).join(' | '));
  assert(/^Double-checking/.test(await lede()), 'and says it is double-checking');
  await shot('first');
  await p.waitForTimeout(900);
  assert(asked.length === 1 && /^Bearer aaa\./.test(asked[0].auth || ''), 'the second look goes to the helper with his sign-in');
  assert(asked[0].body.today === '2026-12-11' && asked[0].body.weekday === 'Friday', 'with today: Friday Dec 11');
  assert(await same() && !/Double-checking/.test(await lede()), 'the phone had it right: nothing moved');
  const heads = await p.locator('.dsec .sec-head').allInnerTexts();
  assert(heads.length === 1 && /^Today · 5$/i.test(heads[0].trim()), 'all five are Today: ' + heads.join(' | '));

  // 2. The helper is down, or makes things up: the list stands
  for (const [w, a] of [['down', { status: 502, body: { ok: false, why: 'AI_ERROR' } }], ['making things up', { status: 200, body: MADE_UP }]]) {
    await p.click('.flow-foot >> text=Back'); await p.waitForTimeout(200);
    answer = a;
    await p.click('.flow-foot >> text=Sort'); await p.waitForTimeout(1300);
    assert(await same(), `helper ${w}: the same five`);
  }

  // 3. Two things the phone ran together come apart; one he already touched is left alone
  const RAN = 'move the couch vacuum under it and call Dave about the quote';
  const APART = { ok: true, when: '', where: '', items: ['Move the couch', 'Vacuum under the couch', 'Call Dave about the quote'].map((title) => ({ title, when: '', where: '', kind: 'task' })) };
  answer = { status: 200, body: APART };
  await p.click('.flow-foot >> text=Back'); await p.waitForTimeout(200);
  await p.fill('textarea.dump', RAN); await p.click('.flow-foot >> text=Sort'); await p.waitForTimeout(250);
  assert(JSON.stringify(await titles()) === JSON.stringify(['Move the couch vacuum under it', 'Call Dave about the quote']), 'the phone runs two together: ' + (await titles()).join(' | '));
  await p.waitForTimeout(1000);
  assert(JSON.stringify(await titles()) === JSON.stringify(['Move the couch', 'Vacuum under the couch', 'Call Dave about the quote']), 'the second look takes them apart, in place: ' + (await titles()).join(' | '));
  await shot('apart');
  await p.click('.flow-foot >> text=Back'); await p.waitForTimeout(200);
  await p.click('.flow-foot >> text=Sort'); await p.waitForTimeout(200);
  await p.locator('.dsec textarea.d-in').first().fill('Move the couch and vacuum'); await p.waitForTimeout(1200);
  assert((await titles())[0] === 'Move the couch and vacuum' && (await titles()).length === 2, 'he fixed that row himself first: it stays his');

  // 4. Offline: no waiting, nobody asked
  await p.click('.flow-foot >> text=Back'); await p.waitForTimeout(200);
  await p.fill('textarea.dump', DEC11); await p.waitForTimeout(300);
  const before = asked.length;
  await ctx.setOffline(true);
  await p.click('.flow-foot >> text=Sort'); await p.waitForTimeout(300);
  assert(asked.length === before && await same(), 'offline: the phone sorts it right away');
  await ctx.setOffline(false);

  // Put away: five things for today, in Work
  await p.click('.flow-foot >> text=Put away'); await p.waitForTimeout(800);
  const looks = p.locator('button >> text=Looks good'); if (await looks.count()) await looks.click();
  await p.waitForTimeout(400);
  const saved = await p.evaluate(async () => {
    const db = await new Promise((res) => { const r = indexedDB.open('bird-nest'); r.onsuccess = () => res(r.result); });
    const all = (s) => new Promise((res) => { const q = db.transaction(s).objectStore(s).getAll(); q.onsuccess = () => res(q.result); });
    const tasks = await all('tasks');
    return tasks.map((t) => t.title);
  });
  assert(['Clean all the garbage', 'Do the floors in the lobby'].every((t) => saved.includes(t)), 'put away: ' + saved.length + ' saved');

  assert(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log('\nDump-AI e2e: all passed');
})().catch((e) => { console.error(e); process.exit(1); });
