/* Every screen on every kind of device (Dec 26, his words: "run test on all platforms"): Android phones, a small iPhone,
   iPads and computers, light and dark. Nothing runs off the side, no button is out of reach, a big word is never split,
   and no page errors. (Safari's own engine is checked apart, with WebKitGTK; see PROGRESS Dec 26.)
   Run:  URL=http://localhost:4181/ node tests/e2e/devices.e2e.cjs   (SHOTS=<dir> for pictures) */
const { chromium } = require('playwright');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const SHOTS = process.env.SHOTS, URL0 = process.env.URL || 'http://localhost:4181/';
const DEVICES = [['Android small', 360, 640, true], ['Pixel', 412, 915, true], ['Galaxy fold', 344, 882, true], ['iPhone SE', 320, 568, true], ['iPhone', 393, 852, true], ['iPad', 820, 1180, true], ['Windows laptop', 1366, 768, false], ['Mac', 1440, 900, false], ['Big screen', 1920, 1080, false]];
const SCREENS = { Today: '', Morning: '?open=morning', 'Close the day': '?open=shutdown', 'Plan your week': '?open=week', Prayers: '?open=prayers', Bills: '?open=bills', Talk: '?open=talk', Dump: '?open=dump' };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  for (const [name, w, h, touch] of DEVICES) for (const theme of ['light', 'dark']) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
    await ctx.addInitScript((t) => { try { localStorage.setItem('nest:theme-mode', t); } catch (e) {} }, theme);
    await ctx.route('https://api.open-meteo.com/**', (r) => r.fulfill({ status: 503, body: '' }));
    const p = await ctx.newPage(); const errs = [], bad = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-16T03:05:00Z')); // Tuesday 7:05 PM: Close the day is now, Date day asks
    const look = async (n) => {
      const r = await p.evaluate(() => {
        const W = document.documentElement.clientWidth, off = [];
        for (const e of document.querySelectorAll('body *')) {
          const r = e.getBoundingClientRect(); if (!r.width || !r.height || e.closest('.mo-sky,svg,[aria-hidden=true]')) continue;
          if (r.right > W + 1.5 || r.left < -1.5) { let q = e.parentElement, held = false; while (q && q !== document.body) { if (/auto|scroll|hidden|clip/.test(getComputedStyle(q).overflowX)) { held = true; break; } q = q.parentElement; } if (!held && getComputedStyle(e).visibility !== 'hidden') off.push(e.className + ' ' + Math.round(r.left) + '–' + Math.round(r.right)); }
        }
        const lost = [...document.querySelectorAll('.flow-foot button, .talk .send, .talk-in, .sheet-x, .dr-ck, .pc-ck, .pc-main, .dr-main')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || (!e.closest('.drs, .pcs') && (r.bottom > innerHeight + 1 || r.top < 0))); }).map((e) => e.className);
        // A word of the big Now title broken across lines: wider than the title's own box.
        const split = [...document.querySelectorAll('.hero h2')].filter((e) => { const c = document.createElement('canvas').getContext('2d'); const s = getComputedStyle(e); c.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; return e.innerText.split(/\s+/).some((x) => c.measureText(x).width * 0.94 > e.clientWidth + 1); }).map((e) => e.innerText);
        return { off: off.slice(0, 3), lost, split };
      });
      if (r.off.length) bad.push(`${n} runs off: ${r.off}`); if (r.lost.length) bad.push(`${n} out of reach: ${r.lost}`); if (r.split.length) bad.push(`${n} splits: ${r.split}`);
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/dev-${name.replace(/ /g, '')}-${theme}-${n.replace(/ /g, '')}.png` });
    };
    // A few pieces, one with a long name and one with a very long word (Dec 30: Today as an open hand).
    await p.goto(URL0); await p.waitForTimeout(700);
    await p.evaluate(async () => { const h = await new Promise((ok) => { const q = indexedDB.open('bird-nest'); q.onsuccess = () => ok(q.result); }), T = Date.now(), tx = h.transaction('tasks', 'readwrite');
      ['Walk the roof with Bobby about the leak over the stage and the gutters on the north side', 'Order filters', 'Reorganize-the-maintenance-supplies-in-the-dogwood', 'Call Thomas', 'Mow'].forEach((title, i) => tx.objectStore('tasks').put({ id: 'dv' + i, title, areaId: 'inbox', projectId: null, sectionId: null, status: 'open', when: '2026-12-15', due: i === 1 ? '2026-12-14' : null, tod: null, time: null, est: null, tags: [], notes: '', checklist: [], important: false, someday: false, waiting: null, repeat: null, grocery: null, order: i, todayOrder: i, createdAt: T, updatedAt: T, doneAt: null, history: [] }));
      await new Promise((ok) => { tx.oncomplete = ok; }); h.close(); });
    for (const [n, u] of Object.entries(SCREENS)) { await p.goto(URL0 + u); await p.waitForTimeout(750); await look(n); }
    await p.clock.setFixedTime(new Date('2026-12-16T18:05:00Z')); await p.goto(URL0); await p.waitForTimeout(800); await look('Today at work');
    await p.locator('.any .pc-main').first().click(); await p.waitForTimeout(450); await look('One piece');
    await p.clock.setFixedTime(new Date('2026-12-16T03:05:00Z'));
    for (const n of ['Settings', 'Head']) { await p.goto(URL0); await p.waitForTimeout(500); await p.click('[aria-label="Open menu"]'); await p.waitForTimeout(250); await p.click(`.side-nav >> text=${n}`); await p.waitForTimeout(450); await look(n); }
    assert(!bad.length && !errs.length, `${name} ${w}×${h} ${theme}: 12 screens clean${bad.length ? ' ' + bad.join(' ; ') : ''}${errs.length ? ' errors: ' + errs.join(' | ') : ''}`);
    await ctx.close();
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
