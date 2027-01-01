/* Money in the day (Dec 27), start to payday, with a family-sized budget (made up): Perch offers January once he's closing his
   days, the fresh start, Today's one number, Close the day places the few the rules couldn't, Talk answers, and payday morning.
   Run:  URL=http://localhost:4181/ node tests/e2e/money-day.e2e.cjs */
const { chromium } = require('playwright');
const { said, allStrips, hero, rows, row } = require('./help.cjs');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const SHOTS = process.env.SHOTS, THEME = process.env.THEME || 'dark', URL0 = process.env.URL || 'http://localhost:4181/', W = +(process.env.W || 390), HH = +(process.env.H || 844);
const at = '2026-12-01T00:00:00Z';
const E = [['giving', ['Church Tithe']], ['housing', ['Mortgage / Rent', 'Electric', 'Water & Sewer', 'Internet', 'Household Gas']], ['transport', ['Fuel', 'Car Maintenance']], ['food', ['Groceries', 'Dining Out', 'Coffee Shops']], ['personal', ['Household Supplies', 'Clothing', 'Baby & Kids', 'Phone', 'Medical & Dental']], ['insurance', ['Auto Insurance']], ['fun', ['Entertainment', 'Gifts', 'Subscriptions']], ['debtsave', ['Student Loan', 'Chase Card', 'Visa Platinum', 'Emergency Fund', 'Overdraft Fees']], ['income', ['Income']]];
const key = (n) => n.toLowerCase().replace(/[^a-z]+/g, '-');
const budget = E.flatMap(([group, names]) => names.map((name, order) => ({ id: 'env:' + key(name), kind: 'envelope', key: key(name), name, group, order, archived: false, priority: name === 'Visa Platinum' ? 'payoff' : '', updated_at: at })));
const bill = (name, amount, dueDay, env, o = {}) => budget.push({ id: 'bill:' + key(name), kind: 'bill', type: 'expense', name, amount, dueDay, cadence: '', dueMonth: null, anchorDate: '', categoryId: key(env), variesBy: 0, updated_at: at, ...o });
bill('Rent', 1700, 2, 'Mortgage / Rent'); bill('Electric', 90, 5, 'Electric'); bill('Chase Card', 85, 7, 'Chase Card'); bill('Student Loan', 195.22, 11, 'Student Loan'); bill('Phone', 94.63, 20, 'Phone'); bill('Internet', 65, 24, 'Internet'); bill('Car Insurance', 76.19, 30, 'Auto Insurance');
bill('His pay', 1573.7, 0, 'Income', { type: 'income', cadence: 'biweekly', anchorDate: '2026-04-03', categoryId: '', variesBy: 100 }); bill('Her pay', 402.82, 0, 'Income', { type: 'income', cadence: 'biweekly', anchorDate: '2026-04-03', categoryId: '' });
for (const [k, c] of [['winco', 'groceries'], ['costco', 'groceries'], ['maverik', 'fuel'], ['starbucks', 'coffee-shops'], ['state farm', 'auto-insurance']]) budget.push({ id: 'label:' + k, kind: 'label', key: k, categoryId: c, updated_at: at });
budget.push({ id: 'prefs', kind: 'prefs', groups: [], setup_v: 2, mixed: { walmart: { groceries: 9, 'household-supplies': 7, 'baby-kids': 3 } }, updated_at: at }, { id: 'plan:2026-12', kind: 'plan', month: '2026-12', amounts: { groceries: 500, fuel: 150 }, carry: {}, from: 'suggested', updated_at: at });
let n = 0; const txns = [];
const t = (date, amount, merchant, o = {}) => txns.push({ id: 't' + n++, item_id: 'i1', account_id: 'joint', date, month: date.slice(0, 7), amount, name: merchant, merchant, pending: false, hint: '', updated_at: at, ...o });
for (const m of ['2026-09', '2026-10', '2026-11', '2026-12']) { for (const d of ['04', '11', '18']) { t(`${m}-${d}`, -118.4, 'WinCo'); t(`${m}-${d}`, -42.1, 'Maverik'); } t(`${m}-09`, -61.75, 'Costco Whse'); t(`${m}-15`, -6.4, 'Starbucks'); t(`${m}-16`, -27.3, 'Red Robin', { hint: 'FOOD_AND_DRINK_OTHER_FOOD_AND_DRINK' }); t(`${m}-21`, -33.9, 'Walmart', { hint: 'GENERAL_MERCHANDISE_SUPERSTORES' }); }
t('2026-12-25', 1573.7, 'Heart Of The Cit Payroll', { hint: 'INCOME_WAGES' }); t('2026-12-25', 402.82, 'Heart Of The Cit Payroll', { hint: 'INCOME_WAGES' });
const status = (balance, now) => ({ ok: true, keys_sandbox: true, keys_production: true, items: [{ item_id: 'i1', env: 'production', inst_name: 'Idaho Central Credit Union', status: 'ok', error: '', update_status: '', last_sync: Date.parse(now) }], accounts: [{ account_id: 'joint', item_id: 'i1', name: 'Joint Checking', mask: '9123', type: 'depository', subtype: 'checking', current: balance + 12, available: balance, updated: Date.parse(now) }, { account_id: 'biz', item_id: 'i1', name: 'Small Business Checking', mask: '9381', type: 'depository', subtype: 'checking', current: 900, available: 900, updated: Date.parse(now) }], count: 9, newest: '2026-12-27', seq: 9, prod_used: 1, prod_limit: 10, last_run: 0 });

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const c = await b.newContext({ viewport: { width: W, height: HH }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles', hasTouch: true });
  await c.addInitScript((th) => { try { localStorage.setItem('nest:theme-mode', th); } catch (e) {} }, THEME); await c.route('https://api.open-meteo.com/**', (r) => r.fulfill({ status: 503, body: '' }));
  const p = await c.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const shot = async (nm) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/md-${nm}-${THEME}${W === 390 ? '' : '-' + W}.png` }); };
  const put = (rows) => p.evaluate(async (rows) => { const h = await new Promise((ok) => { const q = indexedDB.open('bird-nest'); q.onsuccess = () => ok(q.result); }); const T = Object.keys(rows), tx = h.transaction(T, 'readwrite'); for (const k of T) for (const r of rows[k]) tx.objectStore(k).put(r); await new Promise((ok) => tx.oncomplete = ok); h.close(); }, rows);
  const get = (tb, id) => p.evaluate(async ([tb, id]) => { const h = await new Promise((ok) => { const q = indexedDB.open('bird-nest'); q.onsuccess = () => ok(q.result); }); const v = await new Promise((ok) => { h.transaction(tb).objectStore(tb).get(id).onsuccess = (e) => ok(e.target.result); }); h.close(); return v; }, [tb, id]);
  const fits = async (w) => assert(await p.evaluate(() => { const bad = [...document.querySelectorAll('.flow-body, .scroller, .sheet')].filter((e) => e.scrollWidth > e.clientWidth + 1); return !bad.length && document.documentElement.scrollWidth <= innerWidth; }), w + ': nothing runs off the side');
  const talk = async (x) => { if (!(await p.locator('.talk-in').count())) { await p.click('[aria-label="Talk to Perch"]'); await p.waitForTimeout(300); } await p.fill('textarea.talk-in', x); await p.click('[aria-label="Send"]'); await p.waitForTimeout(700); return said(p); };
  const go = async (iso) => { await p.clock.setFixedTime(new Date(iso)); await p.goto(URL0); await p.waitForTimeout(1300); };

  // Dec 28, evening. Money is off: nothing about money, until he's closing his days.
  await p.clock.install({ time: new Date('2026-12-29T02:30:00Z') }); await p.goto(URL0); await p.waitForTimeout(1200);
  await put({ budget, txns, bank: [{ key: 'status', data: status(2184.4, '2026-12-29T01:00:00Z'), updated_at: at }] }); await go('2026-12-29T02:30:00Z');
  assert(await p.locator('text=Start January fresh?').count() === 0 && await p.locator('.tmoney').count() === 0, 'Money off, days not closed: Perch says nothing about money');
  const days = Object.fromEntries([1, 2, 3, 4, 5].map((i) => [new Date(Date.UTC(2026, 11, 28 - i)).toISOString().slice(0, 10), { open: true, one: true, close: true }]));
  await put({ settings: [{ key: 'days', value: days, updated_at: at }] }); await go('2026-12-29T02:30:00Z'); await allStrips(p);
  assert(await p.locator('.dd-ask', { hasText: 'Start January fresh?' }).count() === 1 && await p.locator('.dd-ask', { hasText: 'Start January fresh?' }).isVisible(), 'he has closed five days: it offers January, in sight'); await shot('ask');

  // The fresh start.
  await p.click('.dd-ask >> text=Show me'); await p.waitForTimeout(900);
  assert(await p.locator('h1', { hasText: 'Start January fresh' }).count() === 1, 'it opens on the fresh start'); const card = (await p.locator('.sf-card').innerText()).replace(/\s+/g, ' ');
  assert(/In · 3 paychecks \$5,930/.test(card) && /Bills \$2,306/.test(card) && /Three paychecks this month\. Most months have two\./.test(card), 'three paychecks, the bills, the rest: ' + card); await fits('the fresh start'); await shot('fresh');
  assert(await p.locator('.sf-old', { hasText: /\d+ older purchases to place/ }).count() === 1, 'and offers to place older ones first'); await p.click('.sf-old'); await p.waitForTimeout(500);
  const before = +(/(\d+)/.exec(await p.locator('.msheet .date').innerText())[1]); await p.locator('.msheet .mchip', { hasText: 'Household Supplies' }).first().click(); await p.waitForTimeout(700); await p.locator('.msheet .mchip', { hasText: 'Dining Out' }).first().click(); await p.waitForTimeout(700);
  assert(before === 4, `the last two months: ${before} to place`); if (await p.locator('.msheet .sheet-x').count()) await p.click('.msheet .sheet-x'); await p.waitForTimeout(300);
  await p.click('.sf-go'); await p.waitForTimeout(1200);
  assert(await p.locator('.mmonth', { hasText: 'January' }).count() === 1 && /\$0/.test(await p.locator('.mleft').innerText()), 'January is his: every dollar has a job'); await shot('january'); await fits('January');
  assert((await get('budget', 'prefs')).start === '2027-01', 'kept: it starts in January');

  // Today: one number, the same everywhere.
  await p.click('[aria-label="Open menu"]'); await p.waitForTimeout(300); await p.click('.side-nav >> text=Today'); await p.waitForTimeout(600);
  const line = await p.locator('.tmoney b').innerText(); assert(line === '$233 till Jan 8' && await p.locator('.tmoney small').innerText() === '$21 a day' && (W < 360 || (await p.locator('.tmoney b').boundingBox()).height < 30), 'Today, on one line: ' + line); { const x = await p.locator('.tmoney b').boundingBox(), y = await p.locator('.tmoney small').boundingBox(), z = await p.locator('.tmoney > .i').boundingBox(); assert(y.y >= x.y + x.height - 2 && x.x + x.width <= z.x + 1, 'and nothing sits on top of anything'); } await shot('today'); await fits('Today');
  assert(await talk('how much do we have till payday?') === '$233 until Jan 8, after bills. That\'s about $21 a day.', 'Talk says the same'); assert(/^\$2,184 in checking\./.test(await talk("what's in the bank")), 'the bank'); assert(/left in Groceries this month/.test(await talk('how much is left for groceries')), 'an envelope'); assert(/at Costco this month, one trip/.test(await talk('what did we spend at Costco')), 'a store'); await shot('talk');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);

  // Jan 4, evening: three things bought. Two place themselves, one asks.
  t('2027-01-04', -96.12, 'WinCo'); t('2027-01-04', -38.5, 'Maverik'); t('2027-01-03', -22.8, 'Hudsons Hamburgers', { hint: 'FOOD_AND_DRINK_OTHER_FOOD_AND_DRINK' }); t('2027-01-04', -91.3, 'Kootenai Elec Coop'); t('2027-01-02', -1700, 'Landlord', { hint: '' }); t('2026-12-30', -76.19, 'State Farm');
  await put({ txns, bank: [{ key: 'status', data: status(300, '2027-01-05T01:00:00Z'), updated_at: at }] }); await go('2027-01-05T03:05:00Z');
  await p.goto(URL0 + '?open=shutdown'); await p.waitForTimeout(1200); assert(await p.locator('.fdots i').count() === 4, 'Close the day has a money page tonight, and no empty ones');
  await p.click('.flow-foot >> text=Begin'); await p.waitForTimeout(500);
  assert(await p.locator('h2', { hasText: 'Money today' }).count() === 1 && /^3 to place/.test(await p.locator('.flow .lede').innerText()), 'three to place: ' + await p.locator('.flow .lede').innerText());
  assert(/looks like a bill/.test(await p.locator('.msort').innerText()) && await p.locator('.mt-card .mchip.on').innerText() === 'Electric', 'the power payment is seen for what it is, Electric first'); assert(/^\$215 till Friday/.test((await p.locator('.mt-till').innerText()).trim()), 'rent already left the bank: no false alarm while it waits to be placed'); await shot('tonight'); await fits('Money today');
  await p.click('.mt-card .mchip.on'); await p.waitForTimeout(700); assert(/Hudsons/.test(await p.locator('.msort').innerText()), 'one tap, and the next one is there');
  await p.locator('.mt-card .mchip', { hasText: 'Dining Out' }).click(); await p.waitForTimeout(700); assert(/Landlord/.test(await p.locator('.msort').innerText()) && await p.locator('.mt-card .mchip.on').innerText() === 'Mortgage / Rent', 'rent: matched by its amount'); await p.click('.mt-card .mchip.on'); await p.waitForTimeout(800);
  assert(await p.locator('.flow .lede').innerText() === 'All placed.' && await p.locator('.mt-row').count() >= 2, 'all placed'); const till = await p.locator('.mt-till').innerText(); assert(/^\$215 till Friday · \$53 a day$/.test(till.trim()), 'and what that leaves: ' + till); await shot('placed');
  await p.locator('.toast >> text=Undo').click(); await p.waitForTimeout(700); assert(/Landlord/.test(await p.locator('.msort').innerText()) || /to place/.test(await p.locator('.flow .lede').innerText()), 'Undo brings it back'); if (await p.locator('.mt-card .mchip.on').count()) { await p.click('.mt-card .mchip.on'); await p.waitForTimeout(700); }
  for (let i = 0; i < 2; i++) { await p.locator('.flow-foot .btn.primary').last().click(); await p.waitForTimeout(600); } assert(await p.locator('.flow h2 >> text=Day closed.').count() === 1, 'and the day closes');
  await p.click('.flow-foot >> text=Done'); await p.waitForTimeout(400); await p.goto(URL0 + '?open=shutdown'); await p.waitForTimeout(1100); await p.click('.flow-foot >> text=Begin'); await p.waitForTimeout(500); assert(await p.locator('.mt-card').count() === 0, 'opened again: nothing left to ask');

  // Friday Jan 8, 4:35 AM: payday, before the check lands. Chase was due yesterday and hasn't gone out: it still counts. Then both are in.
  await put({ bank: [{ key: 'status', data: status(140, '2027-01-08T10:00:00Z'), updated_at: at }] }); await go('2027-01-08T12:35:00Z'); await p.goto(URL0 + '?open=morning'); await p.waitForTimeout(1200);
  for (let i = 0; i < 4; i++) { await p.locator('.flow-foot .btn').last().click(); await p.waitForTimeout(400); } // to Your day, past the dump
  const pd = (await p.locator('.pd').innerText()).replace(/\s+/g, ' '); assert(/^Payday \$1,977 on its way \$\d+ a day until Jan 22 Yours to live on \$1,742 3 bills before then \$375/.test(pd), 'payday morning: ' + pd); await shot('payday'); await fits('payday');
  t('2027-01-08', 1573.7, 'Heart Of The Cit Payroll', { hint: 'INCOME_WAGES' }); t('2027-01-08', 402.82, 'Heart Of The Cit Payroll', { hint: 'INCOME_WAGES' });
  t('2027-01-08', -85, 'Chase Credit Crd Epay');
  await put({ txns, bank: [{ key: 'status', data: status(2031.52, '2027-01-08T15:00:00Z'), updated_at: at }] }); await go('2027-01-08T15:35:00Z');
  assert(await p.locator('.tmoney .nx-l').innerText().then((x) => /payday/i.test(x)) && /^\$1,742 till Jan 22$/.test(await p.locator('.tmoney b').innerText()), 'it landed: the number did not jump, ' + await p.locator('.tmoney b').innerText());

  // A thin week: short is said in words, in the Morning too.
  await put({ bank: [{ key: 'status', data: status(60, '2027-01-12T10:00:00Z'), updated_at: at }] }); await go('2027-01-12T12:35:00Z'); assert(await p.locator('.tmoney.short b').innerText() === '$135 short today', 'short, and which day: ' + await p.locator('.tmoney b').innerText()); await shot('short');
  // Tap it: the days until payday, the short one marked by a word and a pattern, and one thing to do (Dec 29).
  await p.locator('.tmoney').click(); await p.waitForTimeout(700); const low = p.locator('.sheet.low'), lt = (await low.innerText()).replace(/\s+/g, ' ');
  assert(/^Today is \$135 short/.test(lt) && /Student Loan takes \$195, and the bank will have about \$60\./.test(lt) && /You'd need \$135 more today, and \$\d+ in all before payday\./.test(lt), 'why, and what it takes: ' + lt.slice(0, 190)); assert(await low.locator('.lw-b.short').count() >= 1 && (await low.locator('.lw-b em', { hasText: 'short' }).count()) === 1, 'the short day is marked with a word'); await fits('the days until payday'); await shot('low');
  await low.locator('.sheet-x').click(); await p.waitForTimeout(500); assert(/^Today is \$135 short\./.test(await talk('are we going to overdraft?')), 'Talk says the same'); await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  await put({ bank: [{ key: 'status', data: status(900, '2027-01-12T10:00:00Z'), updated_at: at }] }); await go('2027-01-12T12:35:00Z'); assert(await p.locator('.tmoney.short').count() === 0, 'enough in the bank: no warning'); await p.goto(URL0 + '?open=low'); await p.waitForTimeout(1200); assert(/^You're clear to payday/.test((await low.innerText()).trim()), 'and the days say you are clear'); await shot('clear'); await low.locator('.sheet-x').click(); await p.waitForTimeout(400);
  await put({ bank: [{ key: 'status', data: status(430, '2027-01-12T10:00:00Z'), updated_at: at }] }); await go('2027-01-12T12:35:00Z'); await shot('soon'); await p.goto(URL0 + '?open=low'); await p.waitForTimeout(1200); await shot('low2'); await low.locator('.sheet-x').click(); await p.waitForTimeout(400);
  await put({ bank: [{ key: 'status', data: status(60, '2027-01-12T10:00:00Z'), updated_at: at }] }); await go('2027-01-12T12:35:00Z');
  await p.goto(URL0 + '?open=morning'); await p.waitForTimeout(1200); for (let i = 0; i < 4; i++) { await p.locator('.flow-foot .btn').last().click(); await p.waitForTimeout(400); } assert(await p.locator('.mo-needs', { hasText: 'Today is $135 short' }).count() === 1 && await p.locator('.pd').count() === 0, 'the Morning says so, once');

  // Off again: gone from the day, nothing lost.
  await p.evaluate(() => { localStorage.setItem('nest:focus', JSON.stringify({ ...JSON.parse(localStorage.getItem('nest:focus')), money: false })); localStorage.setItem('nest:money-off', '1'); }); // as the switch in Settings does await go('2027-01-12T20:00:00Z'); assert(await p.locator('.tmoney').count() === 0 && await p.locator('.dd-ask', { hasText: 'fresh' }).count() === 0, 'switched off: gone from Today'); assert((await get('budget', 'prefs')).start === '2027-01', 'nothing lost');
  assert(errs.length === 0, 'no page errors ' + errs.join(' | ')); await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
