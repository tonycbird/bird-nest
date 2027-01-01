/* Two-way sync (Dec 26): a phone and a Mac on one account, through a pretend cloud that filters like the real one.
   What's done on one shows on the other, a Mac asleep for two days wakes to the phone's day (no doubled blocks, nothing
   old sent up), Body's logs join, and when nothing changes nothing is sent. Also the sync watch (one buzz two mornings out).
   Run:  URL=http://localhost:4183/ node tests/e2e/twoway.e2e.cjs */
const { chromium } = require('playwright');
const { said } = require('./help.cjs');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const SHOTS = process.env.SHOTS, URL0 = process.env.URL || 'http://localhost:4183/';
const rows = new Map(); let sent = 0; const log = [];
const session = { access_token: 'aaa.' + Buffer.from(JSON.stringify({ sub: 'u1', exp: 4102444800 })).toString('base64url') + '.sig', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r', user: { id: 'u1', email: 'anthony@example.com', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' } };
const cloud = (name) => async (route) => {
  const req = route.request(), u = new URL(req.url()), m = req.method(), p = u.pathname, q = u.searchParams;
  const json = (body, status = 200, h = {}) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*', ...h }, body: JSON.stringify(body) });
  if (m === 'OPTIONS') return json({});
  if (p.startsWith('/auth/')) return json(p.endsWith('/user') ? session.user : session);
  if (p === '/rest/v1/rpc/nest_claim_gateway') return json(true);
  if (p === '/rest/v1/nest_rows' && m === 'POST') {
    const list = JSON.parse(req.postData() || '[]'); sent += list.filter((r) => r.tbl !== 'derived' && r.tbl !== 'device').length;
    for (const r of list) { rows.set(r.tbl + '|' + r.id, JSON.parse(JSON.stringify(r))); log.push(`${name} ${r.tbl}|${r.id}`); }
    return json([], 201);
  }
  if (p === '/rest/v1/nest_rows') {
    let out = [...rows.values()];
    const eq = (k) => { const v = q.get(k); if (v && v.startsWith('eq.')) out = out.filter((r) => String(r[k]) === v.slice(3)); if (v && v.startsWith('in.')) { const s = v.slice(4, -1).split(',').map((x) => x.replace(/"/g, '')); out = out.filter((r) => s.includes(r[k])); } };
    eq('tbl'); if (q.get('deleted_at') === 'is.null') out = out.filter((r) => !r.deleted_at);
    const g = q.get('updated_at'); if (g && g.startsWith('gte.')) out = out.filter((r) => Date.parse(r.updated_at) >= Date.parse(g.slice(4)));
    const ord = (q.get('order') || 'id.asc').split(',').map((x) => x.split('.')[0]);
    out.sort((a, b) => { for (const k of ord) { if (a[k] < b[k]) return -1; if (a[k] > b[k]) return 1; } return 0; });
    const off = +(q.get('offset') || 0), lim = +(q.get('limit') || 1000);
    return json(out.slice(off, off + lim).map((r) => ({ ...r, updated_at: r.updated_at.replace('Z', '+00:00') })));
  }
  return json(m === 'GET' ? (/object/.test(req.headers().accept || '') ? null : []) : [], m === 'GET' ? 200 : 201);
};
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const UA = { phone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1', mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15' };
  const pushes = [];
  const device = async (name, at) => {
    const ctx = await b.newContext({ viewport: name === 'mac' ? { width: 1280, height: 800 } : { width: 390, height: 844 }, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles', userAgent: UA[name] });
    await ctx.addInitScript((s) => { try { if (!localStorage.getItem('sb-fake-auth-token')) localStorage.setItem('sb-fake-auth-token', s); } catch (e) {} }, JSON.stringify(session));
    if (name === 'phone') await ctx.addInitScript(() => { try { if (!localStorage.getItem('nest:push')) localStorage.setItem('nest:push', JSON.stringify({ device: 'd-phone', key: 'k-phone', on: true, rest: true, shutdown: true, morning: true })); } catch (e) {} });
    await ctx.route(/fake\.supabase\.co/, cloud(name));
    await ctx.route('https://api.open-meteo.com/**', (r) => r.fulfill({ status: 503, body: '' }));
    await ctx.route('**/api/push/**', (r) => { pushes.push([r.request().url().split('/').pop(), JSON.parse(r.request().postData() || '{}')]); return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); });
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.clock.install({ time: new Date(at) }); await p.goto(URL0); await p.waitForTimeout(3500);
    return { ctx, p, errs, name };
  };
  const db = (d, f, arg) => d.p.evaluate(async ([src, a]) => {
    const n = (await indexedDB.databases()).map((x) => x.name).find((x) => x === 'bird-nest');
    const h = await new Promise((ok, no) => { const q = indexedDB.open(n); q.onsuccess = () => ok(q.result); q.onerror = no; });
    const all = (t) => new Promise((ok) => { h.transaction(t).objectStore(t).getAll().onsuccess = (e) => ok(e.target.result); });
    const out = await (0, eval)('(' + src + ')')({ all }, a); h.close(); return out;
  }, [f.toString(), arg]);
  const talk = async (d, t) => { const { p } = d; if (!(await p.locator('.talk-in').count())) { await p.click('[aria-label="Talk to Perch"]'); await p.waitForTimeout(300); } await p.fill('textarea.talk-in', t); await p.click('[aria-label="Send"]'); await p.waitForTimeout(700); const r = await said(p).catch(() => ''); await p.keyboard.press("Escape"); await p.waitForTimeout(350); return r; };
  const live = (d, day) => db(d, async ({ all }, x) => (await all('blocks')).filter((k) => k.day === x && !k.deleted_at).map((k) => `${k.start} ${k.title} ${k.status}`).sort(), day);
  const titles = (d) => db(d, async ({ all }) => (await all('tasks')).map((t) => `${t.title}|${t.status}`).sort());
  const same = (a, c) => JSON.stringify(a) === JSON.stringify(c);
  const open = async (d, iso) => { await d.p.clock.setSystemTime(new Date(iso)); await d.p.goto(URL0); await d.p.waitForTimeout(3500); };

  // One phone: nothing two-way runs.
  const phone = await device('phone', '2026-12-29T18:00:00Z'); // Tuesday 10 AM
  await talk(phone, 'add order filters'); await talk(phone, 'the gym door code is 4821'); await phone.p.waitForTimeout(5000);
  assert([...rows.values()].some((r) => r.tbl === 'tasks'), 'the phone sends its rows up');
  assert(await phone.p.evaluate(() => (localStorage.getItem('nest:others') || '[]') === '[]'), 'one device: it knows it is alone');
  const w = pushes.filter(([op, x]) => op === 'schedule' && (x.items || []).some((i) => /^sync:/.test(i.id))).map(([, x]) => x.items.find((i) => /^sync:/.test(i.id)));
  assert(w.length === 1 && new Date(w[0].at).toISOString() === '2026-12-31T17:00:00.000Z' && w[0].title === "Perch hasn't saved since Tuesday", 'the sync watch: one buzz, Thursday 9 AM');

  // The Mac joins: it holds the phone's day, once each.
  const mac = await device('mac', '2026-12-29T18:10:00Z'); await mac.p.waitForTimeout(3000);
  assert(same(await titles(mac), await titles(phone)), 'the Mac has the tasks: ' + (await titles(mac)).join(', '));
  if (process.env.DEBUG) console.log(await live(mac, '2026-12-29'), await live(phone, '2026-12-29'), await db(mac, async ({ all }) => (await all('blocks')).filter((b) => b.day === '2026-12-29').map((b) => [b.title, b.by, b.source_type, b.source_id, b.created_at, b.updated_at, b.deleted_at])));
  assert(same(await live(mac, '2026-12-29'), await live(phone, '2026-12-29')), 'and the same day, no doubles: ' + (await live(mac, '2026-12-29')).length + ' blocks');
  await open(phone, '2026-12-29T18:15:00Z');
  assert(/^Mac$/.test(await phone.p.evaluate(() => JSON.parse(localStorage.getItem('nest:others') || '[]').map((x) => x.name).join())), 'the phone knows about the Mac');
  assert((await phone.p.evaluate(async () => (await indexedDB.databases()).map((x) => x.name))).includes('bird-nest-safety'), 'a safety copy was kept first');
  assert(same(await live(mac, '2026-12-29'), await live(phone, '2026-12-29')), 'the phone\'s day is unchanged');

  // Changes cross while both are open.
  await talk(mac, 'add call the elevator company'); await mac.p.waitForTimeout(500); await mac.p.clock.runFor(6000); await mac.p.waitForTimeout(800);
  await phone.p.clock.runFor(31000); await phone.p.waitForTimeout(1200);
  assert((await titles(phone)).some((t) => /elevator/i.test(t)), 'added on the Mac, on the phone within half a minute, no reload');
  await talk(phone, 'done with order filters'); await phone.p.clock.runFor(6000); await phone.p.waitForTimeout(800); await mac.p.clock.runFor(31000); await mac.p.waitForTimeout(1200);
  assert((await titles(mac)).some((t) => /filters\|done/i.test(t)), 'finished on the phone, finished on the Mac');
  assert(/4821/.test(await talk(mac, "what's the gym door code?")), 'and the Mac remembers what the phone was told');

  // A photo taken on the phone is on the Mac.
  await phone.p.click('[aria-label="Talk to Perch"]'); await phone.p.waitForTimeout(300);
  await phone.p.setInputFiles('.talk input[type=file]', { name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC', 'base64') });
  await phone.p.fill('textarea.talk-in', 'this is the boiler panel'); await phone.p.click('[aria-label="Send"]'); await phone.p.waitForTimeout(1200); await phone.p.keyboard.press('Escape'); await phone.p.clock.runFor(6000); await phone.p.waitForTimeout(800); await mac.p.clock.runFor(31000); await mac.p.waitForTimeout(1200);
  assert(await db(mac, async ({ all }) => { const f = (await all('settings')).find((x) => /boiler panel/i.test((x.value || {}).text || '')); const ph = await all('photos'); return !!f && ph.some((x) => x.id === f.value.photos[0] && x.data.startsWith('data:image/jpeg')); }), 'a photo taken on the phone is on the Mac');

  // Quiet when nothing changes.
  for (const d of [phone, mac, phone, mac]) { await d.p.clock.runFor(125000); await d.p.waitForTimeout(900); }
  const n0 = sent; log.length = 0;
  for (const d of [phone, mac, phone, mac]) { await d.p.clock.runFor(125000); await d.p.waitForTimeout(900); }
  assert(sent === n0, 'nothing changes, nothing is sent ' + log.join(' , '));

  // The Mac sleeps two days; the phone lives them.
  await mac.p.goto('about:blank');
  await open(phone, '2026-12-31T15:30:00Z'); // Thursday 7:30 AM
  await talk(phone, 'add thank the greeters'); await talk(phone, 'done with thank the greeters');
  await phone.p.evaluate(async () => { const f = window.__nestFit; await f.db.doc('logs/2026-12').set({ sessions: { '2026-12-31': { w: 'legs' } }, stretch: {}, meals: {}, warm: {}, sp: {}, _u: Date.now() }); });
  await db(phone, async ({ all }) => (await all('blocks')).length);
  await talk(phone, 'skip study tonight');
  await phone.p.click('[aria-label^="Start your morning"]').catch(() => {}); await phone.p.waitForTimeout(500);
  for (let i = 0; i < 8 && await phone.p.locator('.flow').count(); i++) { await phone.p.locator('.flow-foot .btn.primary, .flow-foot .btn').last().click(); await phone.p.waitForTimeout(350); }
 await phone.p.clock.runFor(6000); await phone.p.waitForTimeout(1200);
  if (SHOTS) await phone.p.screenshot({ path: SHOTS + '/tw-thu.png' });
  const day = await live(phone, '2026-12-31'); assert(!day.some((x) => /Study open/.test(x)), 'Study is skipped on the phone');
  await open(mac, '2026-12-31T19:00:00Z'); await mac.p.waitForTimeout(2500);
  const md = await live(mac, '2026-12-31');
  assert(same(md, day), 'the Mac wakes to the phone\'s Thursday, no doubles\n   ' + md.join('\n   '));
  assert(await mac.p.locator('[aria-label^="Start your morning"]').count() === 0, 'the Mac doesn\'t ask for the Morning again');
  const fit = (d) => db(d, async ({ all }) => Object.keys((await all('fit')).find((x) => x.key === 'logs/2026-12')?.value.sessions ?? {}));
  assert((await fit(mac)).includes('2026-12-31'), 'Thursday\'s workout is on the Mac');
  await open(phone, '2026-12-31T19:10:00Z');
  assert(same(await live(phone, '2026-12-31'), day), 'and the Mac waking changed nothing on the phone');

  // Both edit Body's month with no signal: both days are kept.
  await open(mac, '2026-12-31T19:20:00Z'); await open(phone, '2026-12-31T19:20:08Z');
  await phone.ctx.setOffline(true); await mac.ctx.setOffline(true);
  const logIt = (d, k) => d.p.evaluate(async (x) => { const f = window.__nestFit; const cur = (await f.db.collection('logs').get()).docs.find((y) => y.id === '2026-12').data(); cur.sessions[x] = { w: x }; cur._u = Date.now(); await f.db.doc('logs/2026-12').set(cur); }, k);
  await logIt(phone, '2026-12-29'); await logIt(mac, '2026-12-30');
  await phone.ctx.setOffline(false); await mac.ctx.setOffline(false);
  for (const d of [phone, mac, phone, mac]) { await d.p.clock.runFor(125000); await d.p.waitForTimeout(1200); }
  for (const d of [phone, mac]) { const f = (await fit(d)).sort(); assert(same(f, ['2026-12-29', '2026-12-30', '2026-12-31']), `both workouts on the ${d.name}: ` + f.join(', ')); }

  // February begins (the money audit, Jan 1, 2027). He sets Groceries on the phone in the morning; the Mac opens that night with its own idea of the month.
  const at0 = '2026-12-31T20:00:00Z', E = [['groceries', 'Groceries', 'food'], ['rent', 'Rent', 'housing'], ['income', 'Income', 'income']], tx = [];
  for (const m of ['2026-11', '2026-12', '2027-01']) for (const d of ['06', '13', '20']) tx.push({ id: m + d, item_id: 'i', account_id: 'joint', date: `${m}-${d}`, month: m, amount: -110, name: 'WINCO', merchant: 'WinCo', pending: false, hint: 'FOOD_AND_DRINK_GROCERIES', updated_at: at0 });
  tx.push({ id: 'pay', item_id: 'i', account_id: 'joint', date: '2027-01-22', month: '2027-01', amount: 2000, name: 'PAYROLL', merchant: 'Payroll', pending: false, hint: 'INCOME_WAGES', updated_at: at0 });
  const st = { ok: true, keys_sandbox: true, keys_production: true, items: [{ item_id: 'i', env: 'production', inst_name: 'ICCU', status: 'ok', error: '', update_status: '', last_sync: Date.parse('2027-02-01T14:00:00Z') }], accounts: [{ account_id: 'joint', item_id: 'i', name: 'Joint Checking', mask: '1', type: 'depository', subtype: 'checking', current: 1900, available: 1900, updated: Date.parse('2027-02-01T14:00:00Z') }], seq: 1, count: 10, newest: '2027-01-22' };
  const seed = { budget: [...E.map(([key, name, group], i) => ({ id: 'env:' + key, kind: 'envelope', key, name, group, order: i, archived: false, updated_at: at0 })), { id: 'bill:pay', kind: 'bill', type: 'income', name: 'Pay', amount: 2000, dueDay: 0, cadence: 'biweekly', dueMonth: null, anchorDate: '2026-04-03', categoryId: '', variesBy: 0, updated_at: at0 }, { id: 'prefs', kind: 'prefs', groups: [], start: '2027-01', updated_at: at0 }, { id: 'plan:2027-01', kind: 'plan', month: '2027-01', amounts: { groceries: 330 }, carry: {}, updated_at: at0 }], txns: tx, bank: [{ key: 'status', data: st, updated_at: at0 }, { key: 'seq', data: 1, updated_at: at0 }] };
  for (const d of [phone, mac]) {
    await d.ctx.route('**/api/bank/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(/changes/.test(r.request().url()) ? { ok: true, rows: [], seq: 1, more: false } : st) }));
    await d.p.evaluate(async (S) => { const h = await new Promise((ok) => { const q = indexedDB.open('bird-nest'); q.onsuccess = () => ok(q.result); }), T = Object.keys(S), t = h.transaction(T, 'readwrite'); for (const k of T) for (const r of S[k]) t.objectStore(k).put(r); await new Promise((ok) => t.oncomplete = ok); h.close(); localStorage.setItem('nest:focus', JSON.stringify({ ...JSON.parse(localStorage.getItem('nest:focus') || '{}'), money: true, bills: true })); }, seed);
    await d.p.goto('about:blank');
  }
  const feb = (d) => db(d, async ({ all }) => (await all('budget')).find((x) => x.id === 'plan:2027-02') ?? null);
  await open(phone, '2027-02-01T15:00:00Z'); await phone.p.goto(URL0 + '?open=money'); await phone.p.waitForTimeout(2500); { const e = phone.p.locator('.mempty'); if (await e.count()) await e.click(); }
  await phone.p.locator('.mrow', { hasText: 'Groceries' }).first().click(); await phone.p.waitForTimeout(500); const gb = phone.p.locator('.msheet input').first(); await gb.click(); await gb.fill('700'); await gb.blur(); await phone.p.waitForTimeout(600); await phone.p.clock.runFor(6000); await phone.p.waitForTimeout(1000);
  assert((await feb(phone)).amounts.groceries === 700 && rows.get('budget|plan:2027-02')?.data.amounts.groceries === 700, 'February, on the phone: Groceries gets $700');
  await open(mac, '2027-02-02T04:00:00Z'); await mac.p.waitForTimeout(2500); await mac.p.clock.runFor(6000); await mac.p.waitForTimeout(800);
  assert((await feb(mac))?.amounts.groceries === 700 && rows.get('budget|plan:2027-02').data.amounts.groceries === 700, 'the Mac that night: still $700, there and in the cloud');
  await open(phone, '2027-02-02T14:30:00Z'); assert((await feb(phone)).amounts.groceries === 700, 'and on the phone the next morning');

  await mac.p.goto(URL0 + '?open=settings').catch(() => {}); await mac.p.waitForTimeout(800);
  if (SHOTS) { await mac.p.screenshot({ path: SHOTS + '/tw-mac.png' }); await phone.p.screenshot({ path: SHOTS + '/tw-phone.png' }); }
  for (const d of [phone, mac]) assert(d.errs.length === 0, 'no page errors on the ' + d.name + ' ' + d.errs.join(' | '));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
