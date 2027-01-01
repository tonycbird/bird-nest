/* Buckets (Dec 31): add one, rename it, put it away and bring it back; split a Walmart run; cover one that went over;
   leftovers that wait for next month. Mid-February, so January's leftovers are in.
   Run like money-nest.e2e.cjs (port 4181, the e2e build). */
const { chromium } = require('playwright');
const { said } = require('./help.cjs');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const SHOTS = process.env.SHOTS, URL0 = process.env.URL || 'http://localhost:4181/';
const at = '2027-02-01T15:00:00Z';
const env = (key, name, group, order, o = {}) => ({ id: 'env:' + key, kind: 'envelope', key, name, group, order, archived: false, updated_at: at, ...o });
const plan = (month) => ({ id: 'plan:' + month, kind: 'plan', month, amounts: { groceries: 500, dining: 120, fuel: 150, household: 100, car: 80, internet: 65 }, carry: {}, updated_at: at });
const budget = [
  env('groceries', 'Groceries', 'food', 0), env('dining', 'Dining Out', 'food', 1), env('fuel', 'Fuel', 'transport', 0), env('car', 'Car Repairs', 'transport', 1, { rollover: true }), env('household', 'Household', 'personal', 0),
  env('internet', 'Internet', 'housing', 0), env('income', 'Income', 'income', 0), env('camping', 'Camping', 'fun', 0, { archived: true }),
  plan('2027-01'), plan('2027-02'),
  { id: 'bill:net', kind: 'bill', type: 'expense', name: 'Internet', amount: 65, dueDay: 20, cadence: '', dueMonth: null, anchorDate: '', categoryId: 'internet', updated_at: at },
  { id: 'bill:pay', kind: 'bill', type: 'income', name: 'Pay', amount: 1500, dueDay: 0, cadence: 'biweekly', dueMonth: null, anchorDate: '2027-01-08', categoryId: '', updated_at: at },
  { id: 'label:winco foods', kind: 'label', key: 'winco foods', categoryId: 'groceries', updated_at: at }, { id: 'label:pizza place', kind: 'label', key: 'pizza place', categoryId: 'dining', updated_at: at }, { id: 'label:les schwab', kind: 'label', key: 'les schwab', categoryId: 'car', updated_at: at },
  { id: 'prefs', kind: 'prefs', groups: [], start: '2027-01', setup_made: at, mixed: { walmart: { groceries: 5, household: 4 } }, updated_at: at },
];
const t = (id, amount, date, merchant, o = {}) => ({ id, item_id: 'i1', account_id: 'joint', date, month: date.slice(0, 7), amount, name: '', merchant, pending: false, hint: '', updated_at: at, ...o });
const txns = [t('j1', -30, '2027-01-15', 'Les Schwab'), t('w1', -210.4, '2027-02-03', 'WinCo Foods'), t('d1', -86.3, '2027-02-05', 'Pizza Place'), t('d2', -72.2, '2027-02-08', 'Pizza Place'), t('wm', -84.2, '2027-02-09', 'Walmart'), t('vet', -118.75, '2027-02-10', 'Lakewood Vet', { hint: 'MEDICAL_VETERINARY_SERVICES' })];
const status = { ok: true, items: [{ item_id: 'i1', env: 'production', inst_name: 'Idaho Central Credit Union', status: 'ok', error: '', update_status: 'HISTORICAL_UPDATE_COMPLETE', last_sync: Date.parse('2027-02-11T14:23:00Z') }],
  accounts: [{ account_id: 'joint', item_id: 'i1', name: 'Joint Checking', mask: '1', type: 'depository', subtype: 'checking', current: 1400, available: 1400, updated: 0 }], count: 6, newest: '2027-02-10', seq: 6, prod_used: 1, prod_limit: 10, last_run: 0 };

(async () => {
  const b = await chromium.launch(); const errs = [];
  for (const theme of ['light', 'dark']) {
    const ctx = await b.newContext({ viewport: { width: +(process.env.W || 390), height: +(process.env.H || 844) }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles', hasTouch: true });
    await ctx.addInitScript((th) => { localStorage.setItem('nest:focus', JSON.stringify({ money: true })); localStorage.setItem('nest:theme-mode', th); }, theme);
    const p = await ctx.newPage(); await p.clock.install({ time: new Date('2027-02-11T16:00:00Z') }); // Thu, 8:00 AM Pacific
    p.on('pageerror', (e) => errs.push(e.message));
    const shot = async (n) => { if (SHOTS) { await p.waitForTimeout(350); await p.screenshot({ path: `${SHOTS}/${n}-${theme}.png` }); } };
    await p.goto(URL0); await p.waitForTimeout(800);
    await p.evaluate(async ({ budget, txns, status }) => {
      const db = await new Promise((res) => { const r = indexedDB.open('bird-nest'); r.onsuccess = () => res(r.result); });
      await new Promise((res, rej) => { const tx = db.transaction(['budget', 'txns', 'bank'], 'readwrite');
        for (const r of budget) tx.objectStore('budget').put(r); for (const r of txns) tx.objectStore('txns').put(r);
        tx.objectStore('bank').put({ key: 'status', data: status, updated_at: '2027-02-11T14:30:00Z' }); tx.oncomplete = res; tx.onerror = rej; });
    }, { budget, txns, status });
    await p.reload(); await p.waitForTimeout(1200);
    await p.locator('.tmoney').click(); await p.waitForTimeout(500);
    const row = (n) => p.locator('.money .mrow', { hasText: n }).first(), dlg = () => p.locator('.msheet').last(), toast = () => p.locator('.toast').last().innerText();
    const undo = async () => { await p.locator('.toast button', { hasText: 'Undo' }).last().click(); await p.waitForTimeout(400); };

    // Leftovers: $80 a month since January, $30 spent
    assert(/Car Repairs\s*\$130\s*of 130/.test((await row('Car Repairs').innerText()).replace(/\n/g, ' ')), `${theme}: January's $50 waited: $130 of $130`);
    await shot('budget');
    await row('Car Repairs').click(); await p.waitForTimeout(300);
    assert(await dlg().locator('.kv', { hasText: 'From last month' }).locator('text=$50').count() === 1, 'its sheet says what came from last month'); await shot('bucket');
    await p.locator('.msheet .sheet-x').click(); await p.waitForTimeout(400);

    // Over: cover it from another bucket, one tap, and back again
    await row('Dining Out').click(); await p.waitForTimeout(300);
    assert(await dlg().locator('text=Cover it from').count() === 1, 'Dining Out is $39 over: who can cover it?'); await shot('over');
    const givers = await dlg().locator('.mchips.cover .mchip').allInnerTexts(); assert(/^Left to budget/.test(givers[0]) && givers.some((g) => /^Groceries/.test(g)) && !givers.some((g) => /Internet/.test(g)), 'what\'s left to budget first, then the fullest buckets, never a bill: ' + givers.join(' | ').replace(/\n/g, ' '));
    await dlg().locator('.mchips.cover .mchip', { hasText: 'Groceries' }).click(); await p.waitForTimeout(500);
    assert(/39 from Groceries/.test(await toast()) && await dlg().locator('text=Cover it from').count() === 0 && await dlg().locator('.kv', { hasText: 'Left' }).locator('text=$0').count() === 1, 'covered: $39 came from Groceries');
    await undo(); assert(await dlg().locator('text=Cover it from').count() === 1, 'undo puts it back');
    await p.locator('.msheet .sheet-x').click(); await p.waitForTimeout(400);

    // Split the Walmart run
    await p.locator('button.mtosort:not(.mlow)', { hasText: '2 to sort' }).click(); await p.waitForTimeout(400);
    assert(await dlg().locator('h2', { hasText: 'Lakewood Vet' }).count() === 1, 'newest first: the vet');
    // No bucket for it: make one right here
    if (await dlg().locator('.mchip', { hasText: 'More' }).count()) await dlg().locator('.mchip', { hasText: 'More' }).click(); await dlg().locator('.mchip', { hasText: 'New bucket' }).click(); await p.waitForTimeout(250);
    assert(await dlg().locator('input[aria-label="Planned"]').inputValue() === '119', 'a new bucket starts with what this cost'); await dlg().locator('input[aria-label="Bucket name"]').fill('Dog'); await shot('new-inline');
    await dlg().locator('button.primary', { hasText: 'Add' }).click(); await p.waitForTimeout(700);
    assert(await dlg().locator('h2', { hasText: 'Walmart' }).count() === 1, 'the vet went into Dog, and the next one is up');
    assert(await dlg().locator('text=You\'ve sorted this store more than one way.').count() === 1, 'Walmart is never guessed'); await shot('sort');
    await dlg().locator('.mchip', { hasText: 'Split it' }).click(); await p.waitForTimeout(150);
    assert(await dlg().locator('button.primary').isDisabled(), 'nothing to split yet');
    await dlg().locator('.mchip', { hasText: 'Groceries' }).click(); await dlg().locator('.mchip', { hasText: 'Household' }).click(); await p.waitForTimeout(150);
    const amt = (n) => dlg().locator(`input[aria-label="${n} gets"]`);
    assert(await amt('Household').inputValue() === '84.20' && await dlg().locator('button.primary').isDisabled(), 'the last one holds the rest until he types');
    await amt('Groceries').fill('60'); assert(await amt('Household').inputValue() === '24.20', '60 to Groceries leaves 24.20 for Household'); await shot('split');
    await amt('Groceries').fill('90'); assert(await dlg().locator('text=That\'s $5.80 more than the purchase.').count() === 1 && await dlg().locator('button.primary').isDisabled(), 'more than the purchase: it says so, and won\'t save');
    await amt('Groceries').fill('60'); await amt('Household').fill('30'); assert(await amt('Groceries').inputValue() === '54.20', 'typing the other one moves the rest to the first');
    await amt('Groceries').fill('60'); await dlg().locator('button.primary', { hasText: 'Split it' }).click(); await p.waitForTimeout(700);
    assert(await p.locator('.msheet').count() === 0 && /Split: Groceries \$60, Household \$24/.test(await toast()), 'saved, and that was the last one: ' + (await toast()).replace(/\n/g, ' '));
    assert(/\$230\s*of 500/.test((await row('Groceries').innerText()).replace(/\n/g, ' ')), 'Groceries: $500 less WinCo and its part of Walmart'); assert(/\$76\s*of 100/.test((await row('Household').innerText()).replace(/\n/g, ' ')), 'Household has its part');
    assert(/Dog[\s\S]*\$0/.test(await row('Dog').innerText()), 'Dog: planned $119, spent $118.75');
    await row('Household').click(); await p.waitForTimeout(300); assert(await dlg().locator('text=part of $84.20').count() === 1, 'its part says what it\'s part of'); await shot('part');
    await dlg().locator('button.mtx', { hasText: 'Walmart' }).click(); await p.waitForTimeout(400);
    const again = p.locator('.msheet').last(); assert(await again.locator('.mbig', { hasText: '$84.20' }).count() === 1 && await again.locator('text=Groceries $60 · Household $24').count() === 1, 'tapping a part opens the whole purchase and its split');
    await again.locator('.mchip', { hasText: 'Change the split' }).click(); await p.waitForTimeout(150); assert(await again.locator('input[aria-label="Groceries gets"]').inputValue() === '60.00' && await again.locator('input[aria-label="Household gets"]').inputValue() === '24.20', 'and the amounts are there to change');
    await again.locator('button', { hasText: 'Cancel' }).click(); await again.locator('.mchip', { hasText: 'Household' }).click(); await p.waitForTimeout(600);
    assert(await p.locator('.msheet').last().locator('text=part of').count() === 0, 'one bucket after all'); await undo(); assert(await p.locator('.msheet').last().locator('text=part of $84.20').count() === 1, 'undo brings the split back');
    await p.locator('.msheet .sheet-x').last().click(); await p.waitForTimeout(400);

    // Add, rename, put away, bring back
    await p.locator('button.madd', { hasText: 'Bucket' }).click(); await p.waitForTimeout(300);
    assert(await dlg().locator('text=Or bring one back').count() === 1 && await dlg().locator('.bform-back .mchip', { hasText: 'Camping' }).count() === 1, 'a new bucket, or one he put away'); await shot('new');
    await dlg().locator('input[aria-label="Bucket name"]').fill('groceries'); await p.waitForTimeout(100);
    assert(await dlg().locator('text=You already have Groceries.').count() === 1 && await dlg().locator('button.primary').isDisabled(), 'never two of a name');
    await dlg().locator('input[aria-label="Bucket name"]').fill('Date nights'); await dlg().locator('select[aria-label="Group"]').selectOption({ label: 'Fun & Recreation' }).catch(async () => { await dlg().locator('select[aria-label="Group"]').selectOption('fun'); });
    await dlg().locator('input[aria-label="Planned"]').fill('$60'); await dlg().locator('label', { hasText: 'waits for next month' }).click(); await dlg().locator('button.primary', { hasText: 'Add' }).click(); await p.waitForTimeout(600);
    assert(/\$60\s*of 60/.test((await row('Date nights').innerText()).replace(/\n/g, ' ')), 'Date nights: $60 of $60');
    await row('Date nights').click(); await p.waitForTimeout(300); await dlg().locator('button', { hasText: 'Edit bucket' }).click(); await p.waitForTimeout(250); await shot('edit');
    assert(await dlg().locator('label input[type=checkbox]').isChecked(), 'it keeps its leftovers');
    await dlg().locator('input[aria-label="Bucket name"]').fill('Date days'); await dlg().locator('button.primary', { hasText: 'Save' }).click(); await p.waitForTimeout(600); assert(await dlg().locator('h2', { hasText: 'Date days' }).count() === 1, 'renamed');
    await dlg().locator('button', { hasText: 'Edit bucket' }).click(); await p.waitForTimeout(200); await dlg().locator('button', { hasText: 'Put away' }).click(); await p.waitForTimeout(700);
    assert(await row('Date days').count() === 0 && /put away/.test(await toast()), 'put away'); await undo(); assert(await row('Date days').count() === 1, 'undo brings it back');
    await row('Internet').click(); await p.waitForTimeout(300); await dlg().locator('button', { hasText: 'Edit bucket' }).click(); await p.waitForTimeout(200);
    assert(await dlg().locator('button', { hasText: 'Put away' }).isDisabled() && await dlg().locator('text=A bill is paid from this one.').count() === 1, 'not while a bill is paid from it'); await shot('edit-bill');
    await dlg().locator('button', { hasText: 'Cancel' }).click(); await p.locator('.msheet .sheet-x').click(); await p.waitForTimeout(300);
    assert(!/envelope/i.test(await p.locator('.money').innerText()), 'nothing says envelope'); await shot('after');

    // By voice (typed here): move, add, set; each with undo
    const planned = async (n) => Number((/of ([\d,.]+)/.exec((await row(n).innerText()).replace(/\n/g, ' ')) || [])[1]?.replace(/,/g, '')), g0 = await planned('Groceries'), d0 = await planned('Household');
    const talk = async (t) => { if (!(await p.locator('.talk-in').count())) { await p.click('[aria-label="Talk to Perch"]'); await p.waitForTimeout(300); } const n = await p.locator('.tb.nest').count(); await p.fill('textarea.talk-in', t); await p.click('[aria-label="Send"]'); await p.waitForFunction((k) => document.querySelectorAll('.tb.nest').length > k, n, { timeout: 6000 }).catch(() => {}); await p.waitForTimeout(700); return said(p); };
    const undoSaid = async () => { await p.locator('.talk-chips .chip', { hasText: 'Undo' }).last().click(); await p.waitForTimeout(600); };
    const r1 = await talk('Move $10 from household to groceries'); assert(/\$10 moved from Household to Groceries\./.test(r1), 'Talk: ' + r1.trim()); await shot('talk');
    assert(await planned('Groceries') === g0 + 10 && await planned('Household') === d0 - 10, `moved: ${g0} and ${d0}, then ${await planned('Groceries')} and ${await planned('Household')}`);
    await undoSaid(); assert(await planned('Groceries') === g0 && await planned('Household') === d0, 'and back again');
    const r2 = await talk('add a bucket for vet bills, 45 a month'); assert(/Added Vet bills, with \$45 for /.test(r2), 'Talk: ' + r2.trim()); assert(await row('Vet bills').count() === 1, 'it is on Money'); await undoSaid(); assert(await row('Vet bills').count() === 0, 'and gone again');
    const r3 = await talk('Move $5,000 from household to groceries'); assert(/Household only has \$/.test(r3), 'Talk: ' + r3.trim());
    const wide = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1); assert(!wide, 'nothing runs off the side');
    await ctx.close();
  }
  if (errs.length) throw new Error('page errors: ' + errs.join(' | '));
  await b.close(); console.log('ALL GOOD');
})().catch((e) => { console.error(e); process.exit(1); });
