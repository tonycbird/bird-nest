/* Every page of every flow (Plan your week, the Morning, Close the day, the dump) on a small phone, a usual one and a big one:
   the buttons at the foot stay on the screen with room at the side, and no words are cut off (Dec 31: "Next" ran off the edge).
   Run like week-money.e2e.cjs (port 4181, the e2e build). */
const { chromium } = require('playwright');
const { until } = require('./help.cjs');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const SHOTS = process.env.SHOTS, URL0 = process.env.URL || 'http://localhost:4181/', at = '2027-01-02T15:00:00Z';
const env = (key, name, group, order, o = {}) => ({ id: 'env:' + key, kind: 'envelope', key, name, group, order, archived: false, updated_at: at, ...o });
const budget = [env('groceries', 'Groceries', 'food', 0), env('dining', 'Dining Out', 'food', 1), env('fuel', 'Fuel', 'transport', 0), env('fun', 'Entertainment', 'fun', 0), env('internet', 'Internet', 'housing', 0), env('income', 'Income', 'income', 0),
  { id: 'plan:2027-01', kind: 'plan', month: '2027-01', amounts: { groceries: 600, dining: 120, fuel: 160, fun: 60, internet: 65 }, carry: {}, updated_at: at }, { id: 'bill:net', kind: 'bill', type: 'expense', name: 'Internet', amount: 65, dueDay: 21, cadence: '', dueMonth: null, anchorDate: '', categoryId: 'internet', updated_at: at }, { id: 'bill:pay', kind: 'bill', type: 'income', name: 'Pay', amount: 1500, dueDay: 0, cadence: 'biweekly', dueMonth: null, anchorDate: '2027-01-08', categoryId: '', updated_at: at },
  { id: 'label:winco foods', kind: 'label', key: 'winco foods', categoryId: 'groceries', updated_at: at }, { id: 'label:pizza place', kind: 'label', key: 'pizza place', categoryId: 'dining', updated_at: at }, { id: 'label:maverik', kind: 'label', key: 'maverik', categoryId: 'fuel', updated_at: at }, { id: 'label:netflix', kind: 'label', key: 'netflix', categoryId: 'fun', updated_at: at }, { id: 'label:spotify', kind: 'label', key: 'spotify', categoryId: 'fun', updated_at: at },
  { id: 'prefs', kind: 'prefs', groups: [{ id: 'income', name: 'Income', isIncome: true }], start: '2027-01', setup_made: at, updated_at: at }];
const T = (id, amount, date, merchant) => ({ id, item_id: 'i1', account_id: 'joint', date, month: date.slice(0, 7), amount, name: '', merchant, pending: false, hint: '', updated_at: at });
const txns = [T('w1', -210.4, '2027-01-05', 'WinCo Foods'), T('w2', -118.2, '2027-01-12', 'WinCo Foods'), T('d1', -86.3, '2027-01-07', 'Pizza Place'), T('d2', -52.2, '2027-01-14', 'Pizza Place'), T('f1', -48.1, '2027-01-13', 'Maverik'), T('wm', -24.2, '2027-01-15', 'Walmart'),
  ...[['2026-10-13', 15.49], ['2026-11-13', 15.49], ['2026-12-13', 15.49], ['2027-01-13', 17.99]].map(([d, a], i) => T('n' + i, -a, d, 'Netflix')), ...['2026-11-04', '2026-12-04', '2027-01-04'].map((d, i) => T('s' + i, -11.99, d, 'Spotify'))];
const status = { ok: true, items: [{ item_id: 'i1', env: 'production', inst_name: 'Idaho Central Credit Union', status: 'ok', error: '', update_status: 'HISTORICAL_UPDATE_COMPLETE', last_sync: Date.parse('2027-01-17T22:23:00Z') }], accounts: [{ account_id: 'joint', item_id: 'i1', name: 'Joint Checking', mask: '1', type: 'depository', subtype: 'checking', current: 912, available: 912, updated: 0 }], count: 6, newest: '2027-01-15', seq: 6, prod_used: 1, prod_limit: 10, last_run: 0 };


(async () => {
  const b = await chromium.launch(), errs = [], bad = []; let seen = 0;
  for (const [w, h] of [[320, 568], [375, 667], [430, 932]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles', hasTouch: true });
    await ctx.addInitScript(() => { localStorage.setItem('nest:focus', JSON.stringify({ money: true })); });
    const p = await ctx.newPage(); await p.clock.install({ time: new Date('2027-01-18T01:00:00Z') }); p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(URL0); await p.waitForTimeout(800);
    await p.evaluate(async ({ budget, txns, status }) => { const db = await new Promise((res) => { const r = indexedDB.open('bird-nest'); r.onsuccess = () => res(r.result); }); await new Promise((res, rej) => { const tx = db.transaction(['budget', 'txns', 'bank', 'calendar'], 'readwrite'), cal = tx.objectStore('calendar'); for (const r of budget) tx.objectStore('budget').put(r); for (const r of txns) tx.objectStore('txns').put(r); tx.objectStore('bank').put({ key: 'status', data: status, updated_at: '2027-01-17T22:30:00Z' }); cal.put({ id: 'x|2027-01-19', day: '2027-01-19', start: '10:00', end: '11:00', title: 'Budget review', all_day: false, calendar: 'anthony@theheart.online', rsvp: 'needsAction', location: null, drive: null }); tx.oncomplete = res; tx.onerror = rej; }); }, { budget, txns, status });
    await p.evaluate(async () => { const db = await new Promise((ok) => { const q = indexedDB.open('bird-nest'); q.onsuccess = () => ok(q.result); }), T = Date.now(), tx = db.transaction('tasks', 'readwrite'); // two loose ones, for "Give your tasks a day"
      ['Walk the roof with Bobby about the leak over the stage', 'Order filters'].forEach((title, i) => tx.objectStore('tasks').put({ id: 'ft' + i, title, areaId: 'inbox', projectId: null, sectionId: null, status: 'open', when: null, due: null, tod: null, time: null, est: null, tags: [], notes: '', checklist: [], important: false, someday: false, waiting: null, repeat: null, grocery: null, order: i, todayOrder: i, createdAt: T, updatedAt: T, doneAt: null, history: [] })); await new Promise((ok) => { tx.oncomplete = ok; }); });
    const look = async (where) => {
      seen++; if (SHOTS) await p.screenshot({ path: `${SHOTS}/${w}-${where.replace(/\W+/g, '-')}.png` });
      const out = await p.evaluate(() => {
        const W = innerWidth, off = []; const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; }, said = (e) => (e.innerText || e.getAttribute('aria-label') || e.className || e.tagName).toString().trim().slice(0, 30);
        for (const e of document.querySelectorAll('.flow-foot .btn')) { if (!vis(e)) continue; const r = e.getBoundingClientRect(); if (r.right > W - 10 || r.left < 6) off.push(`foot "${said(e)}" ${Math.round(r.left)}–${Math.round(r.right)} of ${W}`); if (e.scrollWidth > e.clientWidth + 1) off.push(`cut "${said(e)}"`); }
        const foot = [...document.querySelectorAll('.flow-foot .btn')].filter(vis).map((e) => e.getBoundingClientRect()); for (let i = 1; i < foot.length; i++) if (foot[i].left < foot[i - 1].right + 4 && Math.abs(foot[i].top - foot[i - 1].top) < 20) off.push('two buttons touch');
        for (const e of document.querySelectorAll('.flow-body button, .flow-body .card, .flow-body .kv, .flow-body h2, .flow-body p')) { if (!vis(e) || e.closest('.chips, [style*="overflow"], .hscroll')) continue; const r = e.getBoundingClientRect(); if (r.right > W + 1) off.push(`body "${said(e)}" to ${Math.round(r.right)} of ${W}`); }
        return off;
      });
      for (const x of out) bad.push(`${w} ${where}: ${x}`);
    };
    for (const [name, q] of [['week', '?open=week'], ['morning', '?open=morning'], ['close', '?open=shutdown'], ['dump', '?open=dump']]) {
      await p.goto(URL0 + q); if (!(await until(async () => await p.locator('.flow').count() > 0))) { bad.push(`${w} ${name} didn't open`); continue; }
      await p.waitForTimeout(900); const been = [];
      for (let n = 0; n < 12; n++) {
        const head = (await p.locator('.flow:not(.leaving) h2').last().innerText().catch(() => '')).slice(0, 30); await look(`${name} ${n + 1} ${head}`); been.push(head || '·');
        if (name === 'dump' && n === 0) { await p.locator('.flow textarea').first().fill('Call Dave about the furnace tomorrow. Buy filters for the PF building. Meeting with TJ Friday at 6:30 in the morning.'); await p.waitForTimeout(400); await look('dump typed'); }
        let go = p.locator('.flow:not(.leaving) .flow-foot .btn.primary:visible').last(); // or past it: "Nothing", "Skip"
        if (!(await go.count()) || !(await go.isEnabled())) go = p.locator('.flow:not(.leaving) .flow-foot .btn:visible', { hasText: /skip|nothing|not now|done|next/i }).first(); if (!(await go.count()) || !(await go.isEnabled())) break;
        await go.click(); await p.waitForTimeout(700); if (!(await p.locator('.flow:not(.leaving)').count())) break;
      }
      console.log(`  ${w} ${name}: ${been.join(' · ')}`);
    }
    await ctx.close();
  }
  assert(bad.length === 0, bad.length ? 'off the side or cut: ' + [...new Set(bad)].slice(0, 14).join(' | ') : `${seen} pages: every button on the screen, none cut, none touching`);
  if (errs.length) throw new Error('page errors: ' + errs.join(' | '));
  await b.close(); console.log('ALL GOOD');
})().catch((e) => { console.error(e); process.exit(1); });
