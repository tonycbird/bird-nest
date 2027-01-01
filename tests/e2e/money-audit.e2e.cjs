/* The money audit (Jan 1, 2027), the parts that are on a screen. By number in the list: 24 a save that fails says so; 25 an emptied
   box changes nothing; 16 "Pay Power" comes off Today when it's paid, and back with Undo; 4 a bank that's gone quiet says so wherever
   its number is; 5 and 34 buzzing off and on again plans every alert, weeks ahead. The family and the numbers are made up.
   Run:  URL=http://localhost:4180/ node tests/e2e/money-audit.e2e.cjs   (W=320 for a small phone, SHOTS=<dir> for pictures) */
const { chromium } = require('playwright'); const { allStrips, until } = require('./help.cjs');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const URL0 = process.env.URL || 'http://localhost:4180/', SHOTS = process.env.SHOTS, THEME = process.env.THEME || 'dark', W = +(process.env.W || 390);
const at = '2026-12-01T00:00:00Z', NOW = '2027-01-12T15:00:00Z', HOUR = 3600e3; // Tuesday, 7 in the morning
const env = (key, name, group, order = 0) => ({ id: 'env:' + key, kind: 'envelope', key, name, group, order, archived: false, updated_at: at });
const bill = (id, name, amount, dueDay, categoryId, o = {}) => ({ id: 'bill:' + id, kind: 'bill', type: 'expense', name, amount, dueDay, cadence: 'monthly', dueMonth: null, anchorDate: '', categoryId, variesBy: 0, updated_at: at, ...o });
const budget = [env('rent', 'Rent', 'housing'), env('power', 'Power', 'housing', 1), env('net', 'Internet', 'housing', 2), env('groceries', 'Groceries', 'food'), env('fun', 'Entertainment', 'fun'), env('income', 'Income', 'income'),
  bill('rent', 'Rent', 1250, 1, 'rent'), bill('power', 'Power', 140, 12, 'power'), bill('net', 'Internet', 65, 14, 'net'), bill('pay', 'Pay', 2000, 0, '', { type: 'income', cadence: 'biweekly', anchorDate: '2026-04-03' }),
  { id: 'prefs', kind: 'prefs', groups: [], start: '2027-01', updated_at: at }, { id: 'plan:2027-01', kind: 'plan', month: '2027-01', amounts: { rent: 1250, power: 140, net: 65, groceries: 600, fun: 40 }, carry: {}, updated_at: at }];
const t = (id, date, amount, merchant, hint = '') => ({ id, item_id: 'i', account_id: 'joint', date, month: date.slice(0, 7), amount, name: merchant.toUpperCase(), merchant, pending: false, hint, updated_at: at });
const txns = [t('a', '2026-12-25', 2000, 'Payroll', 'INCOME_WAGES'), t('b', '2027-01-01', -1250, 'Landlord', 'RENT_AND_UTILITIES_RENT'), t('c', '2027-01-08', 2000, 'Payroll', 'INCOME_WAGES'), t('d', '2027-01-09', -88.4, 'WinCo', 'FOOD_AND_DRINK_GROCERIES'), t('e', '2027-01-10', -23.5, 'Petco')];
const bank = (o = {}, ago = 2) => [{ key: 'status', updated_at: at, data: { ok: true, keys_sandbox: true, keys_production: true, items: [{ item_id: 'i', env: 'production', inst_name: 'Idaho Central Credit Union', status: 'ok', error: '', update_status: 'HISTORICAL_UPDATE_COMPLETE', last_sync: Date.parse(NOW) - HOUR, bank_at: Date.parse(NOW) - ago * HOUR, ...o }],
  accounts: [{ account_id: 'joint', item_id: 'i', name: 'Joint Checking', mask: '1', type: 'depository', subtype: 'checking', current: 1400, available: 1400, updated: Date.parse(NOW) - HOUR }], seq: 1, count: 4, newest: '2027-01-09' } }];
const STUB = () => { // the phone's push, pretended; and a phone that's full, when __full is set
  const keep = (k, v) => { try { if (v !== undefined) sessionStorage.setItem(k, v); return sessionStorage.getItem(k); } catch (e) { return null; } }; // it stays allowed when the page opens again
  try { Object.defineProperty(Notification, 'permission', { get: () => keep('__perm') || 'default', configurable: true }); } catch (e) {} Notification.requestPermission = async () => keep('__perm', 'granted');
  const sub = { endpoint: 'https://web.push.apple.com/fake-address', options: { applicationServerKey: null }, toJSON() { return { endpoint: this.endpoint, keys: { p256dh: 'BPfake', auth: 'fake' } }; }, unsubscribe: async () => { keep('__sub', ''); return true; } }, pm = { subscribe: async () => { keep('__sub', '1'); return sub; }, getSubscription: async () => (keep('__sub') ? sub : null) };
  try { Object.defineProperty(navigator.serviceWorker, 'ready', { get: () => Promise.resolve({ pushManager: pm }), configurable: true }); } catch (e) {}
  for (const f of ['put', 'add']) { const was = IDBObjectStore.prototype[f]; IDBObjectStore.prototype[f] = function (...a) { if (window.__full) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); return was.apply(this, a); }; }
};
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined }), c = await b.newContext({ viewport: { width: W, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles', hasTouch: true });
  await c.addInitScript(STUB); await c.addInitScript((th) => { try { localStorage.setItem('nest:theme-mode', th); const f = JSON.parse(localStorage.getItem('nest:focus') || '{}'); localStorage.setItem('nest:focus', JSON.stringify({ ...f, money: true, bills: true })); } catch (e) {} }, THEME); await c.route('https://api.open-meteo.com/**', (r) => r.fulfill({ status: 503, body: '' }));
  const calls = []; await c.route('**/api/push/**', async (r) => { const op = new URL(r.request().url()).pathname.split('/').pop(); if (op === 'key') return r.fulfill({ json: { key: 'BKZwSlQVDtjTGOIi94ZgiuoNEfRF3gxNpaZXqXXb25BhMSFzXc20WTrT4vPvIcIWFnXplUQK--f3y8HpKfZP6Ps', ready: true } }); calls.push({ op, body: JSON.parse(r.request().postData() || '{}') }); return r.fulfill({ json: { ok: true } }); });
  const p = await c.newPage(), errs = []; p.on('pageerror', (e) => { if (!/quota/i.test(e.message + e.name)) errs.push(e.message); }); await p.clock.install({ time: new Date(NOW) });
  const put = (rows) => p.evaluate(async (rows) => { const h = await new Promise((ok) => { const q = indexedDB.open('bird-nest'); q.onsuccess = () => ok(q.result); }), T = Object.keys(rows), tx = h.transaction(T, 'readwrite'); for (const k of T) for (const r of rows[k]) tx.objectStore(k).put(r); await new Promise((ok) => tx.oncomplete = ok); h.close(); }, rows);
  const get = (tb, id) => p.evaluate(async ([tb, id]) => { const h = await new Promise((ok) => { const q = indexedDB.open('bird-nest'); q.onsuccess = () => ok(q.result); }), v = await new Promise((ok) => { h.transaction(tb).objectStore(tb).get(id).onsuccess = (e) => ok(e.target.result); }); h.close(); return v; }, [tb, id]);
  const shot = async (n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/ma-${n}-${THEME}-${W}.png` }); }, go = async (q = '') => { await p.goto(URL0 + q); await p.waitForTimeout(1300); }, words = async (l) => (await l.innerText()).replace(/\s+/g, ' ').trim();
  const fits = async (w) => assert(await p.evaluate(() => ![...document.querySelectorAll('.scroller *, .sheet *, .toast *')].some((e) => { if (e.closest('svg') || !e.textContent.trim()) return false; const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > innerWidth + 1 || r.left < -1); })), w + ': no words run off the side');
  await go(); await put({ budget, txns, bank: bank() }); await go(); await allStrips(p);

  // 16. Power is due today: it's on the day until it's paid.
  const pay = p.locator('#root').getByText('Pay Power', { exact: true }), line = p.locator('.tmoney');
  assert(await until(() => pay.count()) && await words(line.locator('b')) === '$1,195 till Jan 22', 'Power is due today: “Pay Power” is on the day, and the bank less the two bills is ' + await words(line.locator('b'))); await shot('today');
  await go('?open=bills'); const sheet = p.locator('.sheet[aria-label="Bills"]'), row = (n) => sheet.locator('.bill-r', { hasText: n }).first();
  // 24. The phone is full: the tap says so, and nothing looks paid.
  await p.evaluate(() => { window.__full = true; }); await row('Power').locator('text=Mark paid').click();
  assert(await until(() => p.locator('.toast', { hasText: "That didn't save. Your phone is full" }).count()) && /Due today/.test(await words(row('Power'))), 'the phone is full: it says the save failed, and Power is still due'); await shot('full'); await fits('the words for it');
  await p.evaluate(() => { window.__full = false; }); await p.waitForTimeout(500); await row('Power').locator('text=Mark paid').click(); await p.waitForTimeout(900);
  assert(/Paid/.test(await words(row('Power'))) && !/Mark paid/.test(await words(row('Power'))), 'with room again, the same tap works'); await sheet.locator('.sheet-x').click(); await p.waitForTimeout(700);
  assert(await until(async () => !(await pay.count())), 'paid: “Pay Power” is off the day'); await p.locator('.toast >> text=Undo').click(); assert(await until(() => pay.count()), 'Undo: it’s back'); await shot('undo');

  // 24 again, placing a purchase: nothing is stuck afterwards.
  await go('?open=money'); await p.locator('.mtosort', { hasText: '1 to sort' }).click(); await p.waitForTimeout(500); const chip = p.locator('.msheet .mchip', { hasText: 'Entertainment' }).first();
  await p.evaluate(() => { window.__full = true; }); await chip.click(); assert(await until(() => p.locator('.toast', { hasText: "That didn't save" }).count()) && /Petco/.test(await p.locator('.msheet').innerText()), 'placing a purchase with a full phone: it says so, and the purchase is still there');
  await p.evaluate(() => { window.__full = false; }); await p.waitForTimeout(400); await chip.click(); assert(await until(async () => (await get('budget', 'sort:e'))?.categoryId === 'fun'), 'and the next tap places it');

  // 25. He taps into a bucket's box, empties it, and changes his mind.
  await go('?open=money'); const e = p.locator('.mempty'); if (await e.count()) await e.click(); await p.locator('.mrow', { hasText: 'Groceries' }).first().click(); await p.waitForTimeout(500);
  const box = p.locator('.msheet input').first(); await box.click(); await box.fill(''); await box.blur(); await p.waitForTimeout(500); assert((await get('budget', 'plan:2027-01')).amounts.groceries === 600, 'an emptied box is a change of mind: Groceries keeps its $600');
  await box.click(); await box.fill('0'); await box.blur(); await p.waitForTimeout(500); assert((await get('budget', 'plan:2027-01')).amounts.groceries === 0, 'a typed 0 is a 0'); await p.locator('.toast >> text=Undo').click(); await p.waitForTimeout(500); assert((await get('budget', 'plan:2027-01')).amounts.groceries === 600, 'and Undo puts it back');

  // 4. The bank wants him to sign in again; then it just goes quiet.
  for (const [nm, o, ago, says, long] of [['login', { status: 'login', error: 'ITEM_LOGIN_REQUIRED' }, 60, 'Sign in to your bank again', 'Your bank needs you to sign in again'], ['quiet', {}, 24 * 5, 'No bank update since Jan 7', 'Nothing from the bank since Jan 7']]) {
    await put({ bank: bank(o, ago) }); await go(); assert(await until(async () => (await words(line)).includes(says)), `Today: “${says}”`); await line.scrollIntoViewIfNeeded(); await p.waitForTimeout(250); await shot(nm + '-today'); await fits('Today');
    await go('?open=money'); const pill = p.locator('.mpills .mlow', { hasText: says }); assert(await until(() => pill.count()) && await p.locator('text=/Bank · Today/').count() === 0, 'Money says so too, and doesn’t call it today’s'); await shot(nm + '-money'); await fits('Money');
    await go('?open=low'); assert((await words(p.locator('.sheet.low'))).includes(long), 'and the days until payday don’t guess'); await shot(nm + '-low');
  }
  await put({ bank: bank({ status: 'login', error: 'ITEM_LOGIN_REQUIRED' }, 60) }); await go(); await line.click(); await p.waitForTimeout(600); assert(/Sign in again/.test(await p.locator('#root').innerText()), 'one tap from Today to where he signs in'); await put({ bank: bank() });

  // 5 and 34. Buzzing on, off, and on again.
  const plan = () => [...calls].reverse().find((x) => x.op === 'schedule' && x.body.replace === 'bill:')?.body.items.map((i) => i.id).filter((x) => x.endsWith(':day')).join(' ') || '', want = 'bill:net:2027-01-14:day bill:rent:2027-02-01:day bill:power:2027-02-12:day bill:net:2027-02-14:day';
  await p.click('button >> text=Turn on buzzing'); await until(() => plan().includes('bill:net')); assert(plan().endsWith(want), 'buzzing on: every bill for the next five weeks is planned'); calls.length = 0;
  await p.click('.card button >> text=Turn off'); await until(() => calls.some((x) => x.op === 'off')); await p.waitForTimeout(400); await p.click('button >> text=Turn on buzzing'); await until(() => plan(), 6000); assert(plan().endsWith(want), 'off and on again: all of them, again');
  // 36. Paid, and the phone goes straight back in his pocket.
  assert(plan().includes('bill:power:2027-01-12:day'), 'Power buzzes at 8 this morning'); await go('?open=bills'); await p.waitForTimeout(2500); calls.length = 0; await row('Power').locator('text=Mark paid').click(); await p.waitForTimeout(300);
  await p.evaluate(() => { Object.defineProperty(document, 'visibilityState', { get: () => 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }); await p.waitForTimeout(500); assert(plan() && !plan().includes('bill:power:2027-01-12'), 'Paid, and he leaves at once: this morning’s alert is called off before the phone sleeps');
  assert(errs.length === 0, 'no page errors ' + errs.join(' | ')); await b.close();
})().catch((e) => { console.error(e.message.split('\n').slice(0, 6).join('\n')); process.exit(1); });
