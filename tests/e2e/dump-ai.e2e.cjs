/* Brain dump, AI first (Dec 11). His real work dump goes to the helper's AI (faked here); the review shows what it
   sent back, marked "Sorted by AI". When the AI fails, sends something that isn't in his words, or the phone is
   offline, the phone's own sorter does it, and gets the same five things.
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
  assert(await p.locator('.pill >> text=5 found').count() === 1, 'the phone already finds five while he types: ' + await p.locator('.pill').allInnerTexts());

  const titles = () => p.locator('.dsec textarea.d-in').evaluateAll((xs) => xs.map((x) => x.value));
  const lede = () => p.locator('.flow .lede').first().innerText();

  // 1. AI answers
  await p.click('.flow-foot >> text=Sort');
  await p.waitForTimeout(250);
  assert(await p.locator('.flow-foot button[aria-busy="true"]', { hasText: 'Sorting…' }).count() === 1, 'Sort shows "Sorting…" while the AI reads it');
  await shot('sorting');
  await p.waitForTimeout(900);
  assert(asked.length === 1 && /^Bearer aaa\./.test(asked[0].auth || ''), 'the dump goes to the helper with his sign-in');
  assert(asked[0].body.text === DEC11 && asked[0].body.today === '2026-12-11' && asked[0].body.weekday === 'Friday', 'with today: Friday Dec 11');
  assert(JSON.stringify(await titles()) === JSON.stringify(GOOD.items.map((i) => i.title)), 'the five things the AI found: ' + (await titles()).join(' | '));
  assert(/^Sorted by AI/.test(await lede()), 'the review says it was sorted by AI');
  const heads = await p.locator('.dsec .sec-head').allInnerTexts();
  assert(heads.length === 1 && /^Today · 5$/i.test(heads[0].trim()), 'all five are Today: ' + heads.join(' | '));
  await shot('ai');

  // 2. The AI fails: the phone sorts it, the same five
  await p.click('.flow-foot >> text=Back'); await p.waitForTimeout(200);
  answer = { status: 502, body: { ok: false, why: 'AI_ERROR' } };
  await p.click('.flow-foot >> text=Sort'); await p.waitForTimeout(1300);
  assert(JSON.stringify(await titles()) === JSON.stringify(['Clean all the garbage', 'Clean all the bathrooms', 'Make sure the kids ministry area is presentable and clean', 'Do the floors in the lobby', 'Reset the coffee and the hot water']), 'AI down: the phone finds the same five: ' + (await titles()).join(' | '));
  assert(!/Sorted by AI/.test(await lede()), 'and does not say AI');

  // 3. The AI makes things up: not used
  await p.click('.flow-foot >> text=Back'); await p.waitForTimeout(200);
  answer = { status: 200, body: MADE_UP };
  await p.click('.flow-foot >> text=Sort'); await p.waitForTimeout(1300);
  assert(!(await titles()).includes('Paint the fence') && (await titles()).length === 5, 'an answer not in his words is not used');

  // 4. Offline: no waiting at all
  await p.click('.flow-foot >> text=Back'); await p.waitForTimeout(200);
  const before = asked.length;
  await ctx.setOffline(true);
  await p.click('.flow-foot >> text=Sort'); await p.waitForTimeout(300);
  assert(asked.length === before && (await titles()).length === 5, 'offline: the phone sorts it right away');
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
