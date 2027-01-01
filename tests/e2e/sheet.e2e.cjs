/* Abby's sheet, all the way round (Dec 31): he sets it up in Settings, copies the script, the script fills a (stand-in) Google Sheet
   from the helper's real code, Abby types a question, it's on Today, he answers, and the answer is on the sheet.
   Cloud build, like bank.e2e.cjs:  URL=http://localhost:4183/ node tests/e2e/sheet.e2e.cjs */
const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const os = require('node:os'), path = require('node:path');
const bundle = path.join(os.tmpdir(), `sheet-world-${process.pid}.cjs`);
execFileSync('node_modules/.bin/rolldown', ['tests/fixtures/sheet-world.ts', '--format', 'cjs', '--platform', 'node', '--file', bundle], { stdio: 'ignore' });
const { world } = require(bundle), { until } = require('./help.cjs');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const SHOTS = process.env.SHOTS, URL0 = process.env.URL || 'http://localhost:4183/';
const session = { access_token: 'aaa.' + Buffer.from(JSON.stringify({ sub: 'u1', exp: 4102444800 })).toString('base64url') + '.sig', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r', user: { id: 'u1', email: 'a@example.com', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' } };
const at = '2027-01-01T15:00:00Z', env = (key, name, group, order, o = {}) => ({ id: 'env:' + key, kind: 'envelope', key, name, group, order, archived: false, updated_at: at, ...o });
const budget = [env('groceries', 'Groceries', 'food', 0), env('dining', 'Dining Out', 'food', 1), env('fuel', 'Fuel', 'transport', 0), env('household', 'Household', 'personal', 0), env('internet', 'Internet', 'housing', 0), env('income', 'Income', 'income', 0),
  { id: 'plan:2027-01', kind: 'plan', month: '2027-01', amounts: { groceries: 600, dining: 120, fuel: 160, household: 100, internet: 65 }, carry: {}, updated_at: at },
  { id: 'bill:net', kind: 'bill', type: 'expense', name: 'Internet', amount: 65, dueDay: 28, cadence: '', dueMonth: null, anchorDate: '', categoryId: 'internet', updated_at: at }, { id: 'bill:pay', kind: 'bill', type: 'income', name: 'Pay', amount: 1500, dueDay: 0, cadence: 'biweekly', dueMonth: null, anchorDate: '2027-01-08', categoryId: '', updated_at: at },
  { id: 'label:winco foods', kind: 'label', key: 'winco foods', categoryId: 'groceries', updated_at: at }, { id: 'label:pizza place', kind: 'label', key: 'pizza place', categoryId: 'dining', updated_at: at }, { id: 'prefs', kind: 'prefs', groups: [{ id: 'income', name: 'Income', isIncome: true }], start: '2027-01', setup_made: at, updated_at: at }];
const T = (id, amount, date, merchant) => ({ id, item_id: 'i', account_id: 'joint', date, month: date.slice(0, 7), amount, name: '', merchant, pending: false, hint: '', updated_at: at });
const txns = [T('w1', -210.4, '2027-01-03', 'WinCo Foods'), T('d1', -86.3, '2027-01-05', 'Pizza Place'), T('d2', -52.2, '2027-01-08', 'Pizza Place'), T('wm', -84.2, '2027-01-09', 'Walmart')];

(async () => {
  const b = await chromium.launch(); const errs = [];
  for (const theme of ['light', 'dark']) {
    let now = Date.parse('2027-01-11T16:00:00Z'); // Mon, 8:00 AM Pacific
    const W = world(1840, () => now, txns);
    const status = () => ({ ok: true, keys_sandbox: true, keys_production: true, items: [{ item_id: 'i', env: 'production', inst_name: 'Idaho Central Credit Union', status: 'ok', error: '', update_status: 'HISTORICAL_UPDATE_COMPLETE', last_sync: now - 3600e3 }], accounts: [{ account_id: 'joint', item_id: 'i', name: 'Joint Checking', mask: '1', type: 'depository', subtype: 'checking', current: 1840, available: 1840, updated: now - 3600e3 }], count: txns.length, newest: '2027-01-09', seq: 4, prod_used: 1, prod_limit: 10, last_run: 0, sheet: W.D.d.info() });
    const ctx = await b.newContext({ viewport: { width: +(process.env.W || 390), height: +(process.env.H || 844) }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles', hasTouch: true, permissions: ['clipboard-read', 'clipboard-write'] });
    await ctx.addInitScript(([s, t]) => { if (t === 'light') localStorage.setItem('nest:focus', JSON.stringify({ money: true })); localStorage.setItem('sb-fake-auth-token', JSON.stringify(s)); localStorage.setItem('nest:theme-mode', t); }, [session, theme]); // the dark one is his computer: nobody turned Money on there
    await ctx.route(/fake\.supabase\.co/, (r) => { const u = new URL(r.request().url()), json = (v) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(v) }); if (r.request().method() === 'OPTIONS') return json({}); if (u.pathname === '/rest/v1/rpc/nest_claim_gateway') return json(true); if (u.pathname.startsWith('/rest/v1/money_summary')) return json(null); return json(u.pathname.startsWith('/rest/v1/') ? [] : {}); });
    let offline = false;
    await ctx.route('**/api/bank/**', (r) => { const op = new URL(r.request().url()).pathname.split('/').pop(); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(op === 'changes' ? { ok: true, rows: JSON.parse(r.request().postData() || '{}').since < 4 && theme === 'dark' ? txns.map((t, i) => ({ id: t.id, item_id: t.item_id, account_id: t.account_id, date: t.date, amount: t.amount, name: t.name, merchant: t.merchant, pending: 0, pending_id: null, hint: t.hint, removed: 0, seq: Math.min(4, i + 1) })) : [], seq: 4, more: false } : status()) }); });
    await ctx.route('**/api/sheet/**', async (r) => { if (offline) return r.abort(); const a = await W.door(new URL(r.request().url()).pathname.split('/').pop(), r.request().postData() || '', r.request().headers()['authorization'] || ''); return r.fulfill({ status: a.status, contentType: 'application/json', body: a.text }); });
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message)); await p.clock.install({ time: new Date(now) });
    const shot = async (n) => { if (SHOTS) { await p.waitForTimeout(350); await p.screenshot({ path: `${SHOTS}/${n}-${theme}.png` }); } };
    const tick = async (ms) => { now += ms; await p.clock.runFor(ms); };
    await p.goto(URL0); await p.waitForTimeout(700);
    await p.evaluate(async ({ budget, txns, status }) => { const db = await new Promise((res) => { const r = indexedDB.open('bird-nest'); r.onsuccess = () => res(r.result); }); await new Promise((res, rej) => { const tx = db.transaction(['budget', 'txns', 'bank'], 'readwrite'); for (const r of budget) tx.objectStore('budget').put(r); if (status) { for (const r of txns) tx.objectStore('txns').put(r); tx.objectStore('bank').put({ key: 'status', data: status, updated_at: '2027-01-11T14:30:00Z' }); tx.objectStore('bank').put({ key: 'seq', data: 4, updated_at: '2027-01-11T14:30:00Z' }); } tx.oncomplete = res; tx.onerror = rej; }); }, { budget, txns, status: theme === 'dark' ? null : status() }); // the computer has only what syncs: the budget
    await p.reload(); await p.waitForTimeout(1200);
    if (theme === 'dark') assert(await p.evaluate(() => JSON.parse(localStorage.getItem('nest:focus') || '{}').money) === true, 'January was started on his phone: Money is on here too, by itself');
    if (theme === 'dark') { await until(async () => (await p.evaluate(() => new Promise((res) => { const r = indexedDB.open('bird-nest'); r.onsuccess = () => { const q = r.result.transaction('txns').objectStore('txns').count(); q.onsuccess = () => res(q.result); }; }))) === 4); }

    // Set it up
    await p.click('[aria-label="Open menu"]'); await p.click('.side-nav >> text=Settings'); await p.waitForTimeout(600);
    const card = p.locator('#abby-sheet'); await card.scrollIntoViewIfNeeded(); assert(await card.locator('button', { hasText: 'Set it up' }).count() === 1, `${theme}: Settings offers Abby's sheet once the bank is linked`); await shot('sheet-off');
    await card.locator('button', { hasText: 'Set it up' }).click(); await p.waitForTimeout(900);
    assert(await card.locator('.lc-steps li').count() === 6 && await card.locator('text=Waiting for the sheet\'s first look…').count() === 1, 'six steps, and it waits for the sheet'); await card.locator('button', { hasText: 'Copy the script' }).click(); await p.waitForTimeout(250);
    const code = await p.evaluate(() => navigator.clipboard.readText()); assert(code.includes(`const PERCH = "${new URL(URL0).origin}"`) && /const KEY = "sk_[\w-]{40,}"/.test(code) && await card.locator('button', { hasText: 'Copied' }).count() === 1, 'the script on the clipboard has this Perch\'s address and a key'); await card.scrollIntoViewIfNeeded(); await shot('sheet-steps');
    await tick(3000); await p.waitForTimeout(500); assert(!!W.D.meta.get('kit') && JSON.parse(W.D.meta.get('kit')).placed.length === 3 && JSON.parse(W.D.meta.get('kit')).loose.length === 1, 'the kit is there, with where every purchase went');

    // He runs it in the Google Sheet
    const G = W.sheet(code); G.start(); const cell = (tab, words, c) => { const s = G.book.tab(tab), r = G.find(tab, words, tab === 'Buckets' ? 1 : 2); return r ? s.at(r, c).v : null; };
    assert(G.book.sheets.map((s) => s.name).join() === 'Buckets,Graphs,Bills,Purchases,For the graphs' && cell('Buckets', 'Groceries', 2) === 389.6 && cell('Buckets', 'Dining Out', 2) === -18.5, 'the sheet fills in: Groceries $390 left, Dining Out $19 over');
    await tick(6000); await p.waitForTimeout(600); assert(await card.locator('text=The sheet is working').count() === 1, 'and Perch sees that it works');
    await card.locator('button', { hasText: 'Done' }).click(); await p.waitForTimeout(200); assert(await card.locator('.kv', { hasText: 'Last look' }).locator('text=just now').count() === 1, 'Settings says when it last looked'); await shot('sheet-on');

    // The same numbers as Money
    await p.click('[aria-label="Open menu"]'); await p.click('.side-nav >> text=Money'); await p.waitForTimeout(600);
    const row = async (n) => (await p.locator('.money .mrow', { hasText: n }).first().innerText()).replace(/\n/g, ' '); assert(/\$390 of 600/.test(await row('Groceries')) && /\$19 over of 120/.test(await row('Dining Out')), 'the same numbers as Money on his phone');
    assert(await p.locator('.mmore .kv', { hasText: 'Abby\'s sheet' }).locator('text=just now').count() === 1, 'Money has a row for the sheet');

    // He sorts the Walmart run: the sheet follows
    await p.locator('button.mtosort', { hasText: '1 to sort' }).click(); await p.waitForTimeout(300); await p.locator('.msheet .mchip', { hasText: 'Household' }).click(); await p.waitForTimeout(500); await tick(3000); await p.waitForTimeout(500); G.refresh();
    assert(cell('Buckets', 'Household', 2) === 15.8 && cell('Purchases', 'Walmart', 4) === 'Household', 'he sorts a purchase; at its next look the sheet has it too');

    // Abby asks
    G.type('Buckets', G.find('Buckets', 'Dining Out'), 6, 'Why is this over already?'); now += 60e3; G.type('Purchases', G.find('Purchases', 'Walmart', 2), 5, 'What was this?'); assert(W.buzzed.length === 2 && G.book.tab('Buckets').at(G.find('Buckets', 'Dining Out'), 7).v === 'Sent to Anthony.', 'Abby types two questions; each buzzes him once');
    await p.goto(URL0 + '?open=today'); await p.waitForTimeout(1500); await tick(3000); await p.waitForTimeout(800);
    await p.locator('.strips-more').click({ timeout: 1500 }).catch(() => undefined); await p.waitForTimeout(200);
    const line = p.locator('.nx-strip', { hasText: 'Abby' }); assert(await line.count() === 1 && await line.locator('text=2 questions').count() === 1, 'Today: "Abby · 2 questions"'); await shot('asks-today');
    await line.click(); await p.waitForTimeout(700); const dlg = p.locator('.sheet.asks');
    assert(await dlg.locator('.ask-one').count() === 2 && /Dining Out · /.test(await dlg.locator('.ask-one .date').first().innerText()) && await dlg.locator('text=$139 spent of $120. $19 over.').count() === 1 && await dlg.locator('text=It\'s in Household.').count() === 1, 'the oldest first, with what Perch knows about each'); await shot('asks');
    offline = true; await dlg.locator('textarea').first().fill('Date night, and pizza for the crew.'); await dlg.locator('button', { hasText: 'Answer' }).first().click(); await p.waitForTimeout(400);
    assert(await dlg.locator('text=No signal. Try again in a bit.').count() === 1 && await dlg.locator('textarea').first().inputValue() === 'Date night, and pizza for the crew.', 'no signal: it says so and keeps his words');
    offline = false; await dlg.locator('button', { hasText: 'Answer' }).first().click(); await p.waitForTimeout(700); assert(await dlg.locator('.ask-a', { hasText: 'Date night, and pizza for the crew.' }).count() === 1, 'answered');
    await dlg.locator('.chip', { hasText: 'Let\'s look tonight' }).click(); await p.waitForTimeout(700); assert(await dlg.locator('textarea').count() === 0, 'one tap: let\'s look tonight'); await shot('asks-done');
    G.refresh(); assert(cell('Buckets', 'Dining Out', 7) === 'Date night, and pizza for the crew.' && cell('Purchases', 'Walmart', 6) === 'Let\'s look at it together tonight.', 'both answers are on the sheet');
    await p.locator('.sheet.asks .sheet-x').click(); await p.waitForTimeout(500); assert(await p.locator('.nx-strip', { hasText: 'Abby' }).count() === 0, 'and Today is clear again');
    await p.goto(URL0 + '?open=asks'); await p.waitForTimeout(1500); assert(await p.locator('.sheet.asks .lbl', { hasText: 'Answered' }).count() === 1, 'the buzz opens her questions, answered ones underneath'); await p.locator('.sheet.asks .sheet-x').click(); await p.waitForTimeout(400);

    // Purchases off, then the whole thing off
    await p.click('[aria-label="Open menu"]'); await p.click('.side-nav >> text=Settings'); await p.waitForTimeout(700); await card.scrollIntoViewIfNeeded();
    await card.locator('label', { hasText: 'Show each purchase' }).click(); await p.waitForTimeout(500); G.refresh(); assert(!G.book.sheets.some((s) => s.name === 'Purchases') && cell('Buckets', 'Walmart, Jan 9, $84.20', 6) === 'What was this?', 'purchases off: that tab goes, and her question about one stays');
    await card.locator('button', { hasText: 'Set-up steps' }).click(); await p.waitForTimeout(600); await card.locator('button', { hasText: 'Copy the script' }).click(); await p.waitForTimeout(200); assert(await p.evaluate(() => navigator.clipboard.readText()) === code, 'copying it again gives the same script, so the sheet he has keeps working'); await card.locator('button', { hasText: 'Done' }).click();
    await card.locator('button', { hasText: 'Turn it off' }).click(); await p.waitForTimeout(200); assert(await card.locator('text=Turn it off? The sheet keeps the numbers it has.').count() === 1, 'off asks first'); await card.locator('button.primary', { hasText: 'Turn it off' }).click(); await p.waitForTimeout(600);
    assert(await card.locator('button', { hasText: 'Set it up' }).count() === 1 && G.refresh() === false && G.triggers.length === 0 && cell('Buckets', 'Groceries', 2) === 389.6, 'off: the sheet stops asking and keeps what it has');
    assert(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), 'nothing runs off the side');
    if (theme === 'dark') { await p.locator('label', { hasText: 'Money' }).last().click(); await p.waitForTimeout(400); await p.reload(); await p.waitForTimeout(1200); assert(await p.evaluate(() => JSON.parse(localStorage.getItem('nest:focus')).money) === false && await p.locator('#abby-sheet').count() === 0, 'turned off here, it stays off here'); }
    await ctx.close();
  }
  if (errs.length) throw new Error('page errors: ' + errs.join(' | '));
  await b.close(); console.log('ALL GOOD');
})().catch((e) => { console.error(e); process.exit(1); }).finally(() => require('node:fs').rmSync(bundle, { force: true }));
