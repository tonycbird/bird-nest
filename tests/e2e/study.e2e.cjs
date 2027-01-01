/* Study planner (Dec 26, X4): said in Talk, on Today's Study time, one question after a silent evening, the plan's screen.
   Run:  URL=http://localhost:4181/ node tests/e2e/study.e2e.cjs */
const { chromium } = require('playwright');
const { said, until } = require('./help.cjs');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const SHOTS = process.env.SHOTS, THEME = process.env.THEME || 'dark', URL0 = process.env.URL || 'http://localhost:4181/';
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
  await ctx.addInitScript((t) => { try { localStorage.setItem('nest:theme-mode', t); } catch (e) {} }, THEME);
  await ctx.route('https://api.open-meteo.com/**', (r) => r.fulfill({ status: 503, body: '' }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const shot = async (n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/st-${n}-${THEME}.png` }); };
  const talk = async (t) => { if (!(await p.locator('.talk-in').count())) { await p.click('[aria-label="Talk to Perch"]'); await p.waitForTimeout(300); } await p.fill('textarea.talk-in', t); await p.click('[aria-label="Send"]'); await p.waitForTimeout(700); return said(p).catch(() => ''); };
  await p.clock.install({ time: new Date('2026-12-30T01:00:00Z') }); // Tuesday 5:00 PM Pacific
  await p.goto(URL0); await p.waitForTimeout(1200);
  const r = await talk('Greek paper due January 9, about 6 hours');
  assert(r === "Greek paper, due Sat Jan 9: 8 evenings, starting tonight. You'd finish Wed Jan 6 with 2 to spare.", 'planned: ' + r);
  await shot('talk');
  await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  await p.waitForTimeout(900); assert(await p.locator('.spot', { hasText: 'the evening is yours' }).locator('text=Study · Greek paper').count() === 1, 'Today: tonight\'s Study is the Greek paper, by itself: he asked for it when he made the plan');

  // 7:35 PM: his Study time.
  await p.clock.setSystemTime(new Date('2026-12-30T03:35:00Z')); await p.goto(URL0); await p.waitForTimeout(1200);
  const st = p.locator('.now-drs .dr', { hasText: 'Greek paper' }); assert(await st.count() === 1, 'in the evening it\'s right under the top');
  await shot('now');
  await st.locator('.dr-ck').click(); await p.waitForTimeout(700);
  await p.click('[aria-label="Open menu"]'); await p.waitForTimeout(300); await p.click('.side-nav >> text=Study plan'); await p.waitForTimeout(500);
  assert(/45 minutes of 6 hours/.test(await p.locator('.st-card').innerText()), 'done on Today counts: 45 minutes of 6 hours');
  assert(await p.locator('.st-t').first().innerText().then((t) => /Tomorrow/.test(t)), 'next is tomorrow');
  await shot('plan');
  await p.click('[aria-label^="More time"]'); await p.waitForTimeout(400);
  assert(/45 minutes of 7 hours/.test(await p.locator('.st-card').innerText()), '+ 1h');
  await p.fill('.st .mo-add .field', 'Commentary January 20, 3 hours'); await p.click('[aria-label="Plan it"]'); await p.waitForTimeout(500);
  assert(await p.locator('.st-card').count() === 2, 'a second one, typed right there');
  await p.click('.sheet-x'); await p.waitForTimeout(300);

  // Wednesday night goes by with no word: Thursday morning asks once.
  await p.clock.setSystemTime(new Date('2026-12-31T16:00:00Z')); await p.goto(URL0); await p.waitForTimeout(1300);
  const ask = p.locator('.dd-ask', { hasText: 'Greek paper last night?' });
  assert(await ask.count() === 1, 'one gentle question: Greek paper last night?');
  await shot('ask');
  await ask.locator("text=Didn't happen").click(); await p.waitForTimeout(500);
  assert(await until(async () => await ask.count() === 0), 'answered, and it steps aside');
  assert(/finish|spare|time/i.test(await talk("how's the paper coming?")), 'the plan moved along');
  await talk('done with the Greek paper'); await p.waitForTimeout(300);
  assert(/Tonight: Commentary/.test(await talk('what should I study tonight?')), 'the paper is finished: tonight is the commentary');
  assert(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
