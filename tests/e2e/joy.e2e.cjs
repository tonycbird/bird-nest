/* The fun of it (Dec 26): the bird on the wire, his nest, swipes with a real finger, the tick on an iPhone (a switch laid
   over the check), sparkles, sounds off until asked for.   Run:  URL=http://localhost:4181/ node tests/e2e/joy.e2e.cjs */
const { chromium } = require('playwright');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const SHOTS = process.env.SHOTS, THEME = process.env.THEME || 'dark', URL0 = process.env.URL || 'http://localhost:4181/';
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const make = async (o = {}, init) => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles', hasTouch: true, isMobile: true, ...o });
    await ctx.addInitScript((t) => { try { localStorage.setItem('nest:theme-mode', t); } catch (e) {} }, THEME); if (init) await ctx.addInitScript(init);
    await ctx.route('https://api.open-meteo.com/**', (r) => r.fulfill({ status: 503, body: '' }));
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    const cdp = await ctx.newCDPSession(p);
    const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    const swipe = async (loc, dx, { hold, dy = 0 } = {}) => { const r = await loc.boundingBox(); const x = r.x + r.width / 2, y = r.y + r.height / 2; await touch('touchStart', x, y); for (let i = 1; i <= 10; i++) { await touch('touchMove', x + (dx * i) / 10, y + (dy * i) / 10); await p.waitForTimeout(12); } if (hold) await hold(); await touch('touchEnd'); await p.waitForTimeout(700); };
    const talk = async (t) => { if (!(await p.locator('.talk-in').count())) { await p.click('[aria-label="Talk to Perch"]'); await p.waitForTimeout(300); } await p.fill('textarea.talk-in', t); await p.click('[aria-label="Send"]'); await p.waitForTimeout(600); };
    const tasks = () => p.evaluate(async () => { const h = await new Promise((ok) => { const q = indexedDB.open('bird-nest'); q.onsuccess = () => ok(q.result); }); const a = await new Promise((ok) => { h.transaction('tasks').objectStore('tasks').getAll().onsuccess = (e) => ok(e.target.result); }); h.close(); return Object.fromEntries(a.map((t) => [t.title, t])); });
    return { ctx, p, errs, swipe, talk, tasks };
  };
  const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/joy-${n}-${THEME}.png` }); };
  const { p, errs, swipe, talk, tasks } = await make();
  await p.clock.install({ time: new Date('2026-12-29T23:35:00Z') }); // Tuesday 3:35 PM: free until 4
  await p.goto(URL0); await p.locator('.wire .bird').first().waitFor(); const flewIn = await p.locator('.w-in-air .b-fly').count(); await p.waitForTimeout(1500);

  // The bird.
  assert(flewIn === 1 && await p.locator('.b-fly').count() === 0, 'he flies in and lands');
  assert(await p.locator('.wire .w-him').count() === 1 && await p.locator('.w-nest').count() === 1, 'the bird is on the wire, his nest at the end');
  await p.click('.w-him'); await p.waitForTimeout(400);
  const said = await p.locator('.w-say').innerText(); assert(/don't have a name/.test(said), 'he says hello: ' + said); assert(await p.locator('.w-him .b-sing').count() === 1, 'his bill moves while he says it'); await p.waitForTimeout(1000); assert(await p.locator('.w-him .b-sing').count() === 0, 'and stops');
  await p.click('.w-nest'); await p.waitForTimeout(500);
  await p.click('.wn-title'); await p.fill('.wn-name .field', 'pip'); await p.keyboard.press('Enter'); await p.waitForTimeout(400);
  assert(/Pip's nest/.test(await p.locator('.wn-title').innerText()), 'he has a name now');
  assert(/Close a day and he adds his first twig/.test(await p.locator('.wn-lede').innerText()), 'the nest says how it grows');
  assert(await p.evaluate(() => { const e = document.querySelector('.wins'); return e.scrollWidth <= e.clientWidth; }), 'his wins never slide sideways');
  await p.click('.sheet-x'); await p.waitForTimeout(300);
  for (const t of ['add order filters today', 'add call Seth today', 'add fix the gate today']) await talk(t);
  await p.keyboard.press('Escape'); await p.waitForTimeout(500);

  // Swipes on Today.
  const row = (t) => p.locator('.now-sw', { hasText: t });
  assert(await row('Order filters').count() === 1, 'three things to do on Today');
  await swipe(row('Order filters'), 40); assert(await row('Order filters').count() === 1 && (await tasks())['Order filters'].status === 'open', 'a small nudge does nothing');
  await swipe(row('Order filters'), 6, { dy: 90 }); assert((await tasks())['Order filters'].status === 'open', 'scrolling over a task does nothing');
  await swipe(row('Order filters'), 130, { hold: async () => { assert(await row('Order filters').getAttribute('data-end') === 'done', 'past the point it says Done'); await shot(p, 'swipe-done'); } });
  assert((await tasks())['Order filters'].status === 'done' && await row('Order filters').count() === 0, 'swiped right: finished');
  assert(await p.locator('.toast >> text=Undo').count() === 1, 'with an Undo');
  await p.click('.toast >> text=Undo'); await p.waitForTimeout(600); assert((await tasks())['Order filters'].status === 'open' && await row('Order filters').count() === 1, 'Undo: it is back');
  await swipe(row('Call Seth'), -130, { hold: () => shot(p, 'swipe-tomorrow') }); assert((await tasks())['Call Seth'].when === '2026-12-30', 'swiped left: tomorrow');

  // The same in Head, plus all the way left.
  await p.click('[aria-label="Open menu"]'); await p.waitForTimeout(300); await p.click('.side-nav >> text=Head'); await p.waitForTimeout(500);
  const gate = p.locator('.swipe', { hasText: 'Fix the gate' }).first();
  await gate.scrollIntoViewIfNeeded(); await swipe(gate, -290, { hold: async () => assert(await gate.getAttribute('data-end') === 'delete', 'all the way left says Delete') });
  assert(!(await tasks())['Fix the gate'], 'deleted'); await p.click('.toast >> text=Undo'); await p.waitForTimeout(400); assert(!!(await tasks())['Fix the gate'], 'and Undo');
  await p.locator('.swipe .ck').first().tap(); await p.waitForTimeout(80);
  assert(await p.locator('.spark i').count() >= 8, 'a finished thing sparkles where he touched'); await p.waitForTimeout(900); assert(await p.locator('.spark').count() === 0, 'and it is gone in a moment');
  // A timer, a joke, Abby's week, five quick taps.
  await p.click('[aria-label="Open menu"]').catch(() => {}); await p.waitForTimeout(300); await p.click('.side-nav >> text=Today'); await p.waitForTimeout(500);
  await talk('set a timer for 10 minutes for the bread'); const said2 = await p.locator('.tb.nest .tb-x').last().innerText(); assert(/^10 minutes for bread, until \d/.test(said2), 'a timer: ' + said2);
  await talk('tell me a joke'); assert((await p.locator('.tb.nest .tb-x').last().innerText()).length > 20, 'a joke: ' + await p.locator('.tb.nest .tb-x').last().innerText());
  await talk('text Abby my week'); const wk = await p.locator('.tb.nest .tb-x').last().innerText(); assert(/^My week:\nTue: handyman jobs 7:30–3:30/.test(wk) && wk.split('\n').length === 8 && await p.locator('.talk-chips >> text=Text Abby').count() === 1, 'my week for Abby:\n   ' + wk.replace(/\n/g, '\n   '));
  await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  assert(/^(10:00|9:\d\d)$/.test(await p.locator('.tm-line .jb-l-t').innerText()), 'counting down on Today: ' + await p.locator('.tm-line .jb-l-t').innerText()); await shot(p, 'timer');
  await p.clock.fastForward('10:05'); await p.waitForTimeout(700); assert(/Time's up/i.test(await p.locator('.tm-line').innerText()), "time's up"); await p.click('.tm-line >> text=Got it'); await p.waitForTimeout(400); assert(await p.locator('.tm-line').count() === 0, 'and gone');
  for (let i = 0; i < 5; i++) await p.locator('.w-him').dispatchEvent('click'); await p.waitForTimeout(500); assert(await p.locator('.w-loop .b-fly').count() === 1, 'five quick taps: he flies a loop'); await shot(p, 'loop'); await p.waitForTimeout(2300); assert(await p.locator('.w-loop').count() === 0, 'and lands');
  assert(errs.length === 0, 'no page errors ' + errs.join(' | '));

  // An iPhone: a switch over each check, and it still finishes the task, once.
  const ip = await make({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.5 Mobile/15E148 Safari/604.1' }, () => { if (!('switch' in HTMLInputElement.prototype)) Object.defineProperty(HTMLInputElement.prototype, 'switch', { get() { return this.hasAttribute('switch'); }, set(v) { this.toggleAttribute('switch', !!v); }, configurable: true }); });
  await ip.p.clock.install({ time: new Date('2026-12-29T23:35:00Z') }); await ip.p.goto(URL0); await ip.p.waitForTimeout(1500);
  await ip.talk('add order filters today'); await ip.p.keyboard.press('Escape'); await ip.p.waitForTimeout(500);
  assert(await ip.p.locator('.now-sw .hx[switch]').count() === 1, 'iPhone: a switch lies over the check');
  const box = await ip.p.locator('.now-sw .hx').boundingBox(); assert(box.width >= 40 && box.height >= 40, `easy to hit: ${Math.round(box.width)}×${Math.round(box.height)}`);
  await ip.p.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2); await ip.p.waitForTimeout(500);
  const t = (await ip.tasks())['Order filters']; assert(t.status === 'done' && t.history.filter((h) => h.what === 'completed').length === 1, 'one tap, finished once');
  // Night: asleep in his nest, and he still answers.
  await ip.p.clock.setFixedTime(new Date('2026-12-30T06:30:00Z')); await ip.p.goto(URL0); await ip.p.waitForTimeout(1200);
  assert(await ip.p.locator('.w-nest .b-nap').count() === 1 && await ip.p.locator('.w-him').count() === 0, 'late at night he is asleep in the nest'); await ip.p.click('.w-hit'); await ip.p.waitForTimeout(300); assert(/^Zzz/.test(await ip.p.locator('.w-say').innerText()), 'tap him: ' + await ip.p.locator('.w-say').innerText()); await shot(ip.p, 'asleep');
  await ip.p.goto(URL0 + '?open=settings'); await ip.p.waitForTimeout(300);
  assert(ip.errs.length === 0, 'no page errors on the iPhone ' + ip.errs.join(' | '));

  // Less movement asked for: no sparkle, the bird holds still.
  const calm = await make({ reducedMotion: 'reduce' }); await calm.p.clock.install({ time: new Date('2026-12-29T23:35:00Z') }); await calm.p.goto(URL0); await calm.p.waitForTimeout(1500);
  await calm.talk('add order filters today'); await calm.p.keyboard.press('Escape'); await calm.p.waitForTimeout(400); await calm.p.locator('.now-sw .sc').tap(); await calm.p.waitForTimeout(80);
  assert(await calm.p.locator('.spark').count() === 0, 'less movement: no sparkle');
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
