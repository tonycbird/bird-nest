/* Bills that can't slip (Dec 10): a line under the coach when a bill is due soon or late, a sheet with Paid / Due /
   Late in words, one tap to say paid, buzzes two days before and the morning it's due, and "paid chase" in Talk.
   Push is stubbed as in buzz.e2e.cjs.
   Run:  npx vite build --outDir <dir> && npx vite preview --outDir <dir> --port 4180 &
         URL=http://localhost:4180/ node tests/e2e/bills.e2e.cjs */
const { chromium } = require('playwright');
const { said, allStrips, hero, rows, row } = require('./help.cjs');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const SHOTS = process.env.SHOTS;
const URL0 = process.env.URL || 'http://localhost:4180/';
const STUB = () => {
  window.__perm = 'default';
  try { Object.defineProperty(Notification, 'permission', { get: () => window.__perm, configurable: true }); } catch (e) {}
  Notification.requestPermission = async () => (window.__perm = 'granted');
  const sub = { endpoint: 'https://web.push.apple.com/fake-address', options: { applicationServerKey: null }, toJSON() { return { endpoint: this.endpoint, keys: { p256dh: 'BPfake', auth: 'fake' } }; }, unsubscribe: async () => true };
  const pm = { subscribe: async () => { window.__subbed = true; return sub; }, getSubscription: async () => (window.__subbed ? sub : null) };
  try { Object.defineProperty(navigator.serviceWorker, 'ready', { get: () => Promise.resolve({ pushManager: pm }), configurable: true }); } catch (e) {}
};
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles', hasTouch: true });
  await ctx.addInitScript(STUB);
  const calls = [];
  await ctx.route('**/api/push/**', async (route) => {
    const op = new URL(route.request().url()).pathname.split('/').pop();
    if (op === 'key') return route.fulfill({ json: { key: 'BKZwSlQVDtjTGOIi94ZgiuoNEfRF3gxNpaZXqXXb25BhMSFzXc20WTrT4vPvIcIWFnXplUQK--f3y8HpKfZP6Ps', ready: true } });
    const body = JSON.parse(route.request().postData() || '{}');
    calls.push({ op, body });
    return route.fulfill({ json: { ok: true, count: (body.items || []).length } });
  });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const shot = async (n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/bills-${n}.png` }); };
  const waitFor = async (fn, ms = 4000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = fn(); if (v) return v; await p.waitForTimeout(100); } return fn(); };
  await p.clock.install({ time: new Date('2026-12-10T17:00:00Z') }); // Thursday 9:00 AM Pacific
  await p.goto(URL0); await p.waitForTimeout(1200);
  await p.evaluate(async () => {
    const db = await new Promise((res) => { const r = indexedDB.open('bird-nest'); r.onsuccess = () => res(r.result); });
    const put = (row) => new Promise((res) => { const tx = db.transaction('budget', 'readwrite'); tx.objectStore('budget').put(row); tx.oncomplete = res; });
    await put({ id: 'bill:chase', kind: 'bill', type: 'expense', name: 'Chase Card', amount: 85, dueDay: 12, categoryId: 'debt', updated_at: 'x' });
    await put({ id: 'bill:tmo', kind: 'bill', type: 'expense', name: 'T-Mobile', amount: 120, dueDay: 4, categoryId: 'phone', updated_at: 'x' });
    await put({ id: 'bill:rent', kind: 'bill', type: 'expense', name: 'Rent', amount: 1400, dueDay: 1, categoryId: 'home', updated_at: 'x' });
    db.close();
  });
  await p.reload(); await p.waitForTimeout(1500);

  // Today: one quiet line, in words (never color alone).
  await allStrips(p); const line = p.locator('.nx', { hasText: 'Bills' });
  assert(await line.locator('b').innerText() === '3 bills · $1,605 · 2 late', 'a line under the coach, the rent from the 1st still on it: ' + await line.locator('b').innerText());
  await shot('line');

  // Buzzing on: two days before at noon, and 8 AM the day it's due. Nothing for bills already late.
  await p.click('[aria-label="Open menu"]'); await p.click('.side-nav >> text=Settings'); await p.waitForTimeout(300);
  await p.click('button >> text=Turn on buzzing');
  const sent = await waitFor(() => [...calls].reverse().find((c) => c.op === 'schedule' && c.body.replace === 'bill:'));
  assert(sent, 'bill buzzes go to the helper');
  assert(sent.body.items.map((i) => i.id).join(' ') === 'bill:chase:2026-12-12:pre bill:chase:2026-12-12:day bill:rent:2027-01-01:pre bill:rent:2027-01-01:day bill:tmo:2027-01-04:pre bill:tmo:2027-01-04:day bill:chase:2027-01-12:pre bill:chase:2027-01-12:day', 'two buzzes for each, five weeks ahead: ' + sent.body.items.map((i) => i.id).join(' '));
  const [pre, day] = sent.body.items;
  assert(new Date(pre.at).toISOString() === '2026-12-10T20:00:00.000Z' && pre.title === 'Chase Card · $85 due Saturday', 'two days before at noon: ' + pre.title);
  assert(new Date(day.at).toISOString() === '2026-12-12T16:00:00.000Z' && /due today/.test(day.title) && day.url === '/?open=bills', 'and 8 AM the day it is due');
  await p.waitForTimeout(300);
  assert(await p.locator('.kv >> text=Bills · 2 days before and the day').count() === 1, 'a switch for bill buzzes');

  // The sheet: Late, Coming up, one tap to say paid (with Undo).
  await p.click('[aria-label="Open menu"]'); await p.click('.side-nav >> text=Today'); await p.waitForTimeout(400); await allStrips(p);
  await line.click(); await p.waitForTimeout(400);
  const sheet = p.locator('.sheet[aria-label="Bills"]');
  assert(await sheet.locator('.bill-r', { hasText: 'T-Mobile' }).locator('text=Late · was due Dec 4').count() === 1, 'late in words');
  assert(await sheet.locator('.bill-r', { hasText: 'Chase Card' }).locator('text=Due Sat Dec 12').count() === 1, 'coming up in words');
  await shot('sheet');
  await sheet.locator('.bill-r', { hasText: 'Chase Card' }).locator('button >> text=Mark paid').click(); await p.waitForTimeout(500);
  assert(/Paid · Chase Card/.test(await p.locator('.toast').innerText()), 'paid, with Undo');
  assert(await sheet.locator('.bill-r', { hasText: 'Chase Card' }).locator('.bill-ok').count() === 1, 'Chase shows Paid');
  const off = await waitFor(() => { const c = [...calls].reverse().find((x) => x.op === 'schedule' && x.body.replace === 'bill:'); return c && !c.body.items.some((i) => i.id.startsWith('bill:chase:2026-12-12')) && c; });
  assert(off && off.body.items.length === 6, 'its buzzes are called off, and the next month’s stay');
  await p.click('.sheet [aria-label="Close"]'); await p.waitForTimeout(300);

  // Talk: "paid t-mobile".
  await p.click('[aria-label="Talk to Perch"]'); await p.waitForTimeout(400);
  await p.fill('textarea.talk-in', 'paid tmobile'); await p.waitForTimeout(300);
  assert(await p.locator('.talk-hint').innerText() === 'Marks T-Mobile paid', 'Talk knows the bill by name');
  await p.keyboard.press('Enter'); await p.waitForTimeout(600);
  assert(await said(p) === 'Marked T-Mobile paid. One less thing.', 'and marks it paid');
  await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  assert(await line.locator('b').innerText() === 'Rent · $1,400 · late', 'nine days late, and it stays: ' + await line.locator('b').innerText());
  await p.click('[aria-label="Talk to Perch"]'); await p.waitForTimeout(300); await p.fill('textarea.talk-in', 'paid rent'); await p.click('[aria-label="Send"]'); await p.waitForTimeout(900); await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  assert(await line.count() === 0, 'paid, all of them: the line goes away');

  assert(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
