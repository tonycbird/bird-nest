/* Talk does it (Dec 26): 118 everyday things said to Talk showed that "remind me at 5" never buzzed, and "done with…",
   "undo that" and "close the day" became new tasks. Here: a reminder is really sent to the phone's push helper and taken
   back when it's done; done / undo / everything to tomorrow; Chris owes a quote comes back in Close the day; "close the
   day" opens it. Push is stubbed (as in buzz.e2e). Works on phone, tablet and computer sizes (W, H).
   Run:  URL=http://localhost:4180/ node tests/e2e/talk-do.e2e.cjs */
const { chromium } = require('playwright');
const { said } = require('./help.cjs');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const SHOTS = process.env.SHOTS, URL0 = process.env.URL || 'http://localhost:4180/';
const STUB = () => {
  window.__perm = localStorage.getItem('t:perm') || 'default'; window.__subbed = !!localStorage.getItem('t:perm'); // kept across loads, like a phone
  try { Object.defineProperty(Notification, 'permission', { get: () => window.__perm, configurable: true }); } catch (e) {}
  Notification.requestPermission = async () => { localStorage.setItem('t:perm', 'granted'); return (window.__perm = 'granted'); };
  const sub = { endpoint: 'https://web.push.apple.com/fake-address', options: { applicationServerKey: null }, toJSON() { return { endpoint: this.endpoint, keys: { p256dh: 'BPfake', auth: 'fake' } }; }, unsubscribe: async () => { window.__subbed = false; return true; } };
  const pm = { subscribe: async () => { window.__subbed = true; return sub; }, getSubscription: async () => (window.__subbed ? sub : null) };
  try { Object.defineProperty(navigator.serviceWorker, 'ready', { get: () => Promise.resolve({ pushManager: pm }), configurable: true }); } catch (e) {}
};

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const ctx = await b.newContext({ viewport: { width: +(process.env.W || 390), height: +(process.env.H || 844) }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
  await ctx.addInitScript(() => { try { localStorage.setItem('nest:theme-mode', 'dark'); } catch (e) {} });
  await ctx.addInitScript(STUB);
  await ctx.route('https://api.open-meteo.com/**', (r) => r.fulfill({ status: 503, body: '' }));
  const calls = [];
  await ctx.route('**/api/push/**', async (route) => {
    const op = new URL(route.request().url()).pathname.split('/').pop();
    if (op === 'key') return route.fulfill({ json: { key: 'BKZwSlQVDtjTGOIi94ZgiuoNEfRF3gxNpaZXqXXb25BhMSFzXc20WTrT4vPvIcIWFnXplUQK--f3y8HpKfZP6Ps', ready: true } });
    const body = JSON.parse(route.request().postData() || '{}'); calls.push({ op, body });
    return route.fulfill({ json: { ok: true, count: (body.items || []).length } });
  });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.clock.install({ time: new Date('2026-12-29T18:00:00Z') }); // Tuesday 10:00 AM Pacific
  const until = async (fn, ms = 4000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = await fn(); if (v) return v; await p.waitForTimeout(100); } return fn(); };
  const shot = async (n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/talkdo-${n}.png` }); };
  const talk = async (t) => { if (!(await p.locator('.talk-in').count())) { await p.click('[aria-label="Talk to Perch"]'); await p.waitForTimeout(300); } await p.fill('textarea.talk-in', t); await p.click('[aria-label="Send"]'); await p.waitForTimeout(600); return (await said(p).catch(() => '')); };
  const plans = () => calls.filter((c) => (c.op === 'schedule' && c.body.replace === 'task:') || (c.op === 'cancel' && c.body.prefix === 'task:'));
  const lastPlan = () => plans().at(-1);

  // Buzz on.
  await p.goto(URL0); await p.waitForTimeout(800);
  await p.click('[aria-label="Open menu"]'); await p.click('.side-nav >> text=Settings'); await p.waitForTimeout(300);
  await p.click('button >> text=Turn on buzzing'); await until(() => calls.find((c) => c.op === 'subscribe')); await p.waitForTimeout(500);
  assert(await p.locator('.kv', { hasText: "Reminders · at a task's time" }).locator('input').isChecked(), 'Settings → Buzz: Reminders, on');
  await p.goto(URL0); await p.waitForTimeout(1000);

  // A reminder really goes to the phone's buzz helper, for the right minute.
  assert(/I'll buzz you at 10:20 AM: Check the oven\./.test(await talk('remind me in 20 minutes to check the oven')), 'remind me in 20 minutes: it says when');
  await until(() => lastPlan()?.body.items?.length === 1);
  const it = lastPlan().body.items[0];
  assert(it.title === 'Check the oven' && new Date(it.at).toISOString() === '2026-12-29T18:20:00.000Z', 'the buzz is set for 10:20 AM: ' + new Date(it.at).toISOString());
  await talk('remind me tomorrow at 5 am to salt the walks');
  await until(() => lastPlan()?.body.items?.length === 2);
  assert(new Date(lastPlan().body.items[1].at).toISOString() === '2026-12-30T13:00:00.000Z', 'and tomorrow at 5:00 AM');
  assert(await talk('done with the oven') === 'Done: Check the oven.', 'done with the oven: checked off');
  assert(await until(() => lastPlan()?.body.items?.length === 1 && lastPlan().body.items[0].title === 'Salt the walks'), 'done early: its buzz is taken back');
  assert(await talk('undo that') === 'Undone.', 'undo that');
  assert(await until(() => lastPlan()?.body.items?.length === 2), 'and the buzz is back');
  await shot('talk');
  assert(/To do: Salt the walks at 5:00\.$/.test(await talk('what do I have tomorrow')) , 'tomorrow includes the reminder');
  assert(/^Waiting on Chris: quote\. I'll bring it up today when you close the day\.$/.test(await talk('Chris owes me a quote by today')), 'Chris owes me a quote');
  assert(/^Moved 1 thing to tomorrow\. Today's clear\.$/.test(await talk('push everything to tomorrow')), 'push everything to tomorrow');

  // "Close the day": it opens, and Chris is a loose end.
  await talk('close the day'); await p.waitForTimeout(500);
  assert(await p.locator('.talk-in').count() === 0 && await p.locator('.flow >> text=Close the day').count() >= 1, '"close the day" opens it');
  await p.click('.flow-foot >> text=Begin'); await p.waitForTimeout(400); // everything moved to tomorrow, so "Still open" isn't there
  const row = p.locator('.cd-row', { hasText: 'Chris: Quote' });
  assert(await row.count() === 1 && /^sms:/.test(await row.locator('a').getAttribute('href')), 'loose ends: Chris: Quote, with a text ready');
  await shot('loose');
  await row.locator('text=Later').click(); await p.waitForTimeout(400);
  assert(await row.count() === 0, 'Later: again in 3 days');
  assert(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
