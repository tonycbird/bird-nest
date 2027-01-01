/* The fake month on the real screens (Jan 1, 2027: the money audit). tests/fake-month.test.ts lives the month and saves each morning
   (SNAPS=/tmp/snaps.json); this opens Perch on a phone-sized screen at 6:30 on some of them, reads every place a number is shown,
   and holds it against the right answers (tests/fixtures/fake-month.py).
   Run:  SNAPS=/tmp/snaps.json npx vitest run tests/fake-month.test.ts && SNAPS=/tmp/snaps.json URL=http://localhost:4180/ node tests/e2e/fake-month.e2e.cjs */
const { chromium } = require('playwright'); const fs = require('fs'); const { said, allStrips, until } = require('./help.cjs');
const SN = JSON.parse(fs.readFileSync(process.env.SNAPS || '/tmp/snaps.json', 'utf8')), F = JSON.parse(fs.readFileSync(__dirname + '/../fixtures/fake-month.json', 'utf8'));
const URL0 = process.env.URL || 'http://localhost:4180/', DAYS = (process.env.DAYS || '2026-12-31,2027-01-01,2027-01-08,2027-01-12,2027-01-20,2027-01-22,2027-01-30,2027-02-01').split(','), SHOTS = process.env.SHOTS, THEME = process.env.THEME || 'dark', W = +(process.env.W || 390);
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const short = (d) => `${MON[+d.slice(5, 7) - 1]} ${+d.slice(8)}`, $ = (n) => `$${Math.round(Math.abs(n)).toLocaleString('en-US')}`, gap = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const word = (d, today) => { const n = gap(today, d); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n > 1 && n < 7 ? WD[new Date(d + 'T12:00:00Z').getUTCDay()] : short(d); };
const NAME = Object.fromEntries(F.budget.filter((r) => r.kind === 'envelope').map((r) => [r.key, r.name])), FORBILL = new Set(F.budget.filter((r) => r.kind === 'bill' && r.type === 'expense').map((r) => r.categoryId));
let n = 0; const bad = []; const check = (day, where, says, is) => { n++; if (String(says) !== String(is)) bad.push(`${day.slice(5)}  ${where}: says ${says}, is ${is}`); };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  for (const day of DAYS) {
    const a = F.answers[day], c = await b.newContext({ viewport: { width: W, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles', hasTouch: true });
    await c.addInitScript((th) => { try { localStorage.setItem('nest:theme-mode', th); const f = JSON.parse(localStorage.getItem('nest:focus') || '{}'); localStorage.setItem('nest:focus', JSON.stringify({ ...f, money: true, bills: true })); } catch (e) {} }, THEME); await c.route('https://api.open-meteo.com/**', (r) => r.fulfill({ status: 503, body: '' }));
    const p = await c.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message)); await p.clock.install({ time: new Date(`${day}T14:30:00Z`) }); await p.goto(URL0); await p.waitForTimeout(900);
    await p.evaluate(async (rows) => { const h = await new Promise((ok) => { const q = indexedDB.open('bird-nest'); q.onsuccess = () => ok(q.result); }); const T = Object.keys(rows), tx = h.transaction(T, 'readwrite'); for (const k of T) { tx.objectStore(k).clear(); for (const r of rows[k]) tx.objectStore(k).put(r); } await new Promise((ok) => tx.oncomplete = ok); h.close(); }, SN[day]);
    const shot = async (w) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/fm-${day.slice(5)}-${w}-${THEME}.png` }); }, txt = async (l) => (await l.innerText()).replace(/\s+/g, ' ').trim();
    const go = async (u) => { await p.goto(URL0 + u); await p.waitForTimeout(1100); };
    const live = a.live < -0.5 ? `${$(a.live)} short` : $(a.live);

    await go(''); await allStrips(p);
    { const t = await until(async () => (await p.locator('.tmoney b').count()) && txt(p.locator('.tmoney b')), 5000), low = a.walk.find(([, v]) => v < -0.5); if (!low) check(day, 'Today, the money line', t, `${live} till ${word(a.next, day)}`);
      const open = a.bills.filter((x) => !x.paid && gap(day, x.date) >= -31 && gap(day, x.date) <= 2), strip = p.locator('.nx', { hasText: 'Bills' }); const says = (await strip.count()) ? await txt(strip.locator('b')) : 'nothing';
      const sum = open.reduce((s, x) => s + x.amount, 0), lates = open.filter((x) => x.date < day).length; check(day, 'Today, the bills line', says, !open.length ? 'nothing' : open.length === 1 ? `${open[0].name} · ${$(sum)} · ${open[0].date < day ? 'late' : open[0].date === day ? 'due today' : gap(day, open[0].date) === 1 ? 'due tomorrow' : 'due ' + WD[new Date(open[0].date + 'T12:00:00Z').getUTCDay()].slice(0, 3)}` : `${open.length} bills · ${$(sum)}${lates ? ` · ${lates} late` : ''}`); await shot('today'); }

    await go('?open=bills'); { const s = p.locator('.sheet[aria-label="Bills"]'); await s.waitFor({ timeout: 4000 }); const rows = await s.locator('.bill-r').evaluateAll((els) => els.map((e) => [e.querySelector('b').innerText, e.querySelector('small').innerText, e.querySelector('.bill-a').innerText].join(' | ')));
      const says = new Map(rows.map((r) => { const [nm, w, amt] = r.split(' | '); return [nm + '|' + (/^(Late|Due)/.test(w) ? 'open' : 'paid'), w + ' ' + amt]; }));
      for (const x of a.bills.filter((x) => !x.paid && gap(day, x.date) >= -31 && gap(day, x.date) <= 14)) check(day, `Bills list, ${x.name} (due ${short(x.date)})`, [...says.keys()].includes(x.name + '|open') ? 'not paid' : 'paid or missing', 'not paid');
      check(day, 'Bills list, how many are open', rows.filter((r) => /\| (Late|Due)/.test(r)).length, a.bills.filter((x) => !x.paid && gap(day, x.date) >= -31 && gap(day, x.date) <= 14).length); await shot('bills'); }

    await go('?open=money'); await until(() => p.locator('.mhero').count(), 5000);
    { const m = a.month, kv = async (l) => txt(p.locator('.mhero .kv', { hasText: l }).first()).then((t) => (/(−?\$[\d,]+)/.exec(t) || ['?'])[0]); const bal = Math.abs(m.to_budget) < 0.5, h = await txt(p.locator('h1.sentence'));
      check(day, 'Money, the top', h, bal ? `${m.left_to_spend < -0.5 ? '−' : ''}${$(m.left_to_spend)} left to spend` : m.to_budget > 0 ? `${$(m.to_budget)} left to budget` : `${$(m.to_budget)} over`); check(day, 'Money, In', await kv('In'), $(m.income)); check(day, 'Money, Planned', await kv('Planned'), $(m.planned));
      const e = p.locator('.mempty'); if (await e.count()) await e.click(); await p.waitForTimeout(200);
      for (const [k, v] of Object.entries(m.buckets)) { const r = p.locator('.mrow', { has: p.locator(`.kv > span:first-child:text-matches("^${NAME[k]}")`) }).first(); if (!(await r.count())) { check(day, `Money, ${NAME[k]}`, 'missing', $(v.left)); continue; } const t = await txt(r), paid = await r.locator('.mpaid').count();
        if (!paid) check(day, `Money, ${NAME[k]}`, (/(\$[\d,]+ over|−?\$[\d,]+)/.exec(t.replace(NAME[k], '')) || ['?'])[0], v.left < -0.5 ? `${$(v.left)} over` : `${v.left <= -0.5 ? '−' : ''}${$(v.left)}`); }
      await shot('money'); await p.click('.mseg >> text=Bills'); await p.waitForTimeout(300); const mine = a.bills.filter((x) => x.date.slice(0, 7) === day.slice(0, 7)), done = mine.filter((x) => x.paid && x.paid !== 'looks'), foot = await txt(p.locator('.mnext', { hasText: /Paid \d/ }).first());
      check(day, 'Money, Bills: paid', (/Paid \d+ of \d+/.exec(foot) || ['?'])[0], `Paid ${done.length} of ${mine.length}`); check(day, 'Money, Bills: dollars', (/\$[\d,]+ of \$[\d,]+/.exec(foot) || ['?'])[0], `${$(done.reduce((s, x) => s + x.amount, 0))} of ${$(mine.reduce((s, x) => s + x.amount, 0))}`);
      const pay = p.locator('.mpay'); check(day, 'Money, Until payday', (await txt(pay.locator('.mpay-hero'))).split(' · ')[0], a.live < -0.5 ? `${$(a.live)} short` : `${$(a.live)} to live on`); check(day, 'Money, next payday', (/Payday · \w+ · (\w+ \d+)/.exec(await txt(pay)) || [])[1], short(a.next)); await shot('moneybills'); }

    await go('?open=low'); { const s = p.locator('.sheet.low'); await s.waitFor({ timeout: 4000 }); const low = a.walk.find(([, v]) => v < -0.5), h = await txt(s.locator('h2')); if (!low) check(day, 'The days until payday', h, "You're clear to payday"); await shot('low'); }

    await go(''); const ask = async (q) => { if (!(await p.locator('.talk-in').count())) { await p.click('[aria-label="Talk to Perch"]'); await p.waitForTimeout(300); } await p.fill('textarea.talk-in', q); await p.click('[aria-label="Send"]'); await p.waitForTimeout(700); return said(p); };
    check(day, 'Talk, "how much do we have till payday?"', (await ask('how much do we have till payday?')).split(', after')[0], `${$(a.live)} until ${word(a.next, day)}`);
    check(day, 'Talk, "what bills are due?": late', ((await ask('what bills are due?')).match(/Late: (.*?)\. (?:Coming|Say)/) || ['', 'none'])[1].split(/, | and /).filter((x) => x && x !== 'none').length, a.bills.filter((x) => !x.paid && x.date < day && gap(x.date, day) <= 14).length);
    { const big = Math.round(a.live) + 100, r = await ask(`can we afford $${big} for tires?`); check(day, `Talk, "can we afford $${big}?" (there's ${$(a.live)})`, /^Yes/.test(r) ? 'yes' : /^Not this paycheck/.test(r) ? 'no' : r.slice(0, 40), 'no'); }
    check(day, 'page errors', errs.length, 0); await c.close();
  }
  for (const x of bad) console.log('✗ ' + x); console.log(`\n${n} places read on ${DAYS.length} mornings; ${bad.length} wrong`); await b.close(); process.exit(bad.length ? 1 : 0);
})().catch((e) => { console.error(e.message.split('\n').slice(0, 4).join('\n')); process.exit(1); });
