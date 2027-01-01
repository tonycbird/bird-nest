/* Soft movement (Dec 28): what leaves eases out, never blocks a tap, and is really gone after. One button at the foot of
   a flow, empty pages skipped, Today's lines in line. */
const { chromium } = require('playwright');
const { until } = require('./help.cjs');
const U = process.env.URL || 'http://localhost:4181/';
let ok = true; const check = (n, v, x = '') => { console.log(`${v ? '✓' : '✗'} ${n}${v ? '' : ' ' + JSON.stringify(x)}`); if (!v) ok = false; };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const open = async (iso, extra = {}) => {
    const c = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles', hasTouch: true, ...extra });
    await c.route('https://api.open-meteo.com/**', (r) => r.fulfill({ status: 503, body: '' }));
    const p = await c.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); if (iso) await p.clock.install({ time: new Date(iso) });
    return { c, p, errs };
  };
  // Press something and watch the piece frame by frame: [ms, top, left, opacity] or null once it's gone.
  const watch = (p, sel, press, ms = 700) => p.evaluate(([sel, press, ms]) => new Promise((done) => {
    const out = [], t0 = performance.now(); document.querySelector(press).click();
    const f = () => { const e = document.querySelector(sel), r = e && e.getBoundingClientRect(); out.push(r ? [Math.round(performance.now() - t0), Math.round(r.top), Math.round(r.left), +(+getComputedStyle(e).opacity).toFixed(2)] : null); performance.now() - t0 < ms ? requestAnimationFrame(f) : done(out); };
    requestAnimationFrame(f);
  }), [sel, press, ms]);
  const moves = (w) => new Set(w.filter(Boolean).map((x) => x.slice(1).join())).size;

  { // 1. sheets and flows
    const { c, p, errs } = await open(null);
    await p.goto(U + '?open=prayers'); await p.waitForTimeout(1200);
    let w = await watch(p, '.sheet', '.sheet [aria-label="Close"]');
    check('a sheet slides away instead of vanishing', moves(w) >= 5 && w.at(-1) === null, w.slice(-2));
    await p.click('[aria-label="Talk to Perch"]'); await p.waitForTimeout(500);
    await p.evaluate(() => document.querySelector('.sheet.talk [aria-label="Close"]').click());
    const g = await p.evaluate(() => { const e = document.querySelector('.leaving'); return e && { inert: e.inert, hidden: e.getAttribute('aria-hidden'), dialogs: e.querySelectorAll('[role=dialog]').length }; });
    check('on its way out it is out of reach', !!g && g.inert && g.hidden === 'true' && g.dialogs === 0, g);
    await p.mouse.click(30, 38); await p.waitForTimeout(500); // straight away, through where the sheet still is
    check('the next tap already works', await p.locator('.side.on').count() === 1);
    check('nothing is left behind', await p.locator('.leaving').count() === 0);
    await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    await p.goto(U + '?open=morning'); await p.waitForTimeout(1200);
    w = await watch(p, '.pg:not(.leaving)', '.flow-foot .btn.primary'); const xs = w.filter(Boolean).map((x) => x[2]);
    check('the next page comes in from the right', xs[0] > 10 && xs.at(-1) === 0, xs.slice(0, 4));
    w = await watch(p, '.pg:not(.leaving)', '.flow [aria-label="Back"]'); const ys = w.filter(Boolean).map((x) => x[2]);
    check('going back, from the left', ys[0] < -10 && ys.at(-1) === 0, ys.slice(0, 4));
    w = await watch(p, '.flow', '.flow [aria-label="Close"]');
    check('a flow eases out', moves(w) >= 5 && w.at(-1) === null, w.slice(-2));
    // 2. the foot: one next thing, always in the same place
    await p.goto(U + '?open=morning'); await p.waitForTimeout(1200);
    for (let i = 0; i < 3; i++) { await p.click('.flow-foot .btn.primary'); await p.waitForTimeout(350); } // good morning, devotional, pray
    const foot = async () => (await p.locator('.flow-foot .btn').allInnerTexts()).map((t) => t.trim());
    check('nothing written: the way on', (await foot()).join('|') === 'Nothing more', await foot());
    await p.fill('.dump', 'call dave tomorrow, order the filters, mow the lawn'); await p.waitForTimeout(200);
    check('something written: Sort, in its place', (await foot()).length === 1 && /^Sort/.test((await foot())[0]), await foot());
    await p.click('.flow-foot >> text=Sort'); await p.waitForTimeout(900);
    check('sorted: Back and Put away', (await foot()).join('|').startsWith('Back|Put away'), await foot());
    check('no errors', !errs.length, errs); await c.close();
  }
  { // 3. Close the day skips what's empty
    const { c, p } = await open('2026-12-29T03:10:00Z'); await p.goto(U + '?open=shutdown'); await p.waitForTimeout(1400);
    check('nothing open, nothing loose: three pages', await p.locator('.fdots i').count() === 3, await p.locator('.fdots i').count());
    await p.click('.flow-foot .btn.primary'); await p.waitForTimeout(500);
    check('straight to Tomorrow', await until(async () => (await p.locator('.flow h2').allInnerTexts()).join() === 'Tomorrow'));
    w: { const w = await watch(p, '.flow:not(.leaving)', '.flow-foot .btn.primary'); check('the last page moves inside the same frame', moves(w) === 1 && w.every(Boolean), w.slice(0, 3)); }
    check('one flow on the page', await p.locator('.flow').count() === 1); await c.close();
    const d = await open('2026-12-29T03:10:00Z'); await d.p.goto(U); await d.p.waitForTimeout(1200);
    await d.p.click('[aria-label="Talk to Perch"]'); await d.p.fill('textarea.talk-in', 'add order the filters today'); await d.p.click('[aria-label="Send"]'); await d.p.waitForTimeout(500);
    await d.p.goto(U + '?open=shutdown'); await d.p.waitForTimeout(1400); await d.p.click('.flow-foot .btn.primary'); await d.p.waitForTimeout(500);
    check('something open: its page is there', (await d.p.locator('.flow h2').innerText()) === 'Still open'); await d.c.close();
  }
  { // 4. Today: one set of columns, and nothing under Talk at the end
    const { c, p } = await open('2026-12-30T16:20:00Z'); await p.goto(U); await p.waitForTimeout(1200);
    await p.click('[aria-label="Talk to Perch"]'); await p.fill('textarea.talk-in', "dad's birthday is January 3"); await p.click('[aria-label="Send"]'); await p.waitForTimeout(500);
    await p.goto(U); await p.waitForTimeout(1500);
    const x = await p.evaluate(() => { const l = (s) => [...document.querySelectorAll(s)].map((e) => Math.round(e.getBoundingClientRect().left)); return { icon: [...new Set([...l('.scroller .dr-ic'), ...l('.strips .nx-ic')])], word: [...new Set([...l('.scroller .dr-main b'), ...l('.strips .nx b')])], strips: document.querySelectorAll('.strips .nx').length }; });
    check('the lines share the rows’ columns', x.strips >= 1 && x.icon.length === 1 && x.word.length === 1, x);
    await p.evaluate(() => document.querySelector('.scroller').scrollTo(0, 99999)); await p.waitForTimeout(300);
    const under = await p.evaluate(() => { const f = document.querySelector('.talk-fab').getBoundingClientRect(); return [...document.querySelectorAll('.main button, .main a')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.right > f.left && r.left < f.right && r.bottom > f.top && r.top < f.bottom; }).map((e) => e.className); });
    check('at the end of the page, nothing sits under Talk', !under.length, under);
    check('no more capitals', await p.evaluate(() => ![...document.querySelectorAll('.main *')].some((e) => getComputedStyle(e).textTransform === 'uppercase'))); await c.close();
  }
  { // 5. less movement when he asks for it
    const { c, p } = await open(null, { reducedMotion: 'reduce' }); await p.goto(U + '?open=prayers'); await p.waitForTimeout(1200);
    await p.click('.sheet [aria-label="Close"]'); await p.waitForTimeout(40);
    check('reduced motion: it simply closes', await p.locator('.sheet').count() === 0); await c.close();
  }
  await b.close(); console.log(ok ? 'FLOW OK' : 'FLOW FAILED'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
