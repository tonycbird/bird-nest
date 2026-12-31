/* Perch remembers (Dec 26, X1): told once in Talk and in a dump, asked for later, found in the list, fixed, forgotten.
   Run:  URL=http://localhost:4181/ node tests/e2e/remember.e2e.cjs */
const { chromium } = require('playwright');
const { said } = require('./help.cjs');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const SHOTS = process.env.SHOTS, THEME = process.env.THEME || 'dark', URL0 = process.env.URL || 'http://localhost:4181/';
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
  await ctx.addInitScript((t) => { try { localStorage.setItem('nest:theme-mode', t); } catch (e) {} }, THEME);
  await ctx.route('https://api.open-meteo.com/**', (r) => r.fulfill({ status: 503, body: '' }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const shot = async (n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/rm-${n}-${THEME}.png` }); };
  await p.clock.install({ time: new Date('2026-12-29T18:00:00Z') });
  await p.goto(URL0); await p.waitForTimeout(1000);
  const talk = async (t) => { if (!(await p.locator('.talk-in').count())) { await p.click('[aria-label="Talk to Perch"]'); await p.waitForTimeout(300); } await p.fill('textarea.talk-in', t); await p.waitForTimeout(250); const hint = await p.locator('.talk-hint').innerText().catch(() => ''); await p.click('[aria-label="Send"]'); await p.waitForTimeout(600); return [await said(p).catch(() => ''), hint]; };
  await p.click('[aria-label="Open menu"]'); await p.waitForTimeout(300);
  assert(await p.locator('.side-nav >> text=Remembered').count() === 0, 'nothing kept yet: the menu stays as it was');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);

  const [got, hint] = await talk('remember the PF furnace filter is 20x25x4');
  assert(got === "Got it. I'll remember: The PF furnace filter is 20x25x4." && /Perch remembers it/.test(hint), 'told in Talk: ' + got);
  assert((await talk('what size is the furnace filter?'))[0] === 'The PF furnace filter is 20x25x4.', 'asked for in his own words');
  assert(/password manager/.test((await talk('remember the bank password is hunter2'))[0]), 'passwords are turned away');
  await talk('the gym door code is 4471');
  // A dump with facts in it: they're kept, the rest are things to do.
  await talk("For tomorrow call Dave about the leak, remember that Seth's extension is 214 and pick up trim, note the kitchen shutoff is behind the dishwasher, salt the walks"); await p.waitForTimeout(1200);
  const facts = await p.locator('.dsec', { hasText: 'Perch remembers' }).locator('textarea.d-in').evaluateAll((xs) => xs.map((x) => x.value));
  assert(JSON.stringify(facts) === JSON.stringify(["Seth's extension is 214", 'The kitchen shutoff is behind the dishwasher']), 'the dump keeps two facts: ' + facts.join(' | '));
  await shot('dump');
  await p.click('.flow-foot >> text=Put away'); await p.waitForTimeout(900);
  assert(/remembered/.test(await p.locator('.toast').innerText()), 'put away says so: ' + (await p.locator('.toast').innerText()).replace(/\s+/g, ' '));

  // The list: from the menu, now that there's something in it.
  await p.click('[aria-label="Open menu"]'); await p.waitForTimeout(300); await p.click('.side-nav >> text=Remembered'); await p.waitForTimeout(500);
  assert(await p.locator('.rm-row').count() === 4, 'four kept');
  assert(await p.locator('.rm-row', { hasText: 'The gym door code is ••••' }).count() === 1, 'a code is covered in the list');
  await shot('list');
  await p.fill('.remembered .field', 'shutoff in the kitchen'); await p.waitForTimeout(250);
  assert(await p.locator('.rm-row').count() === 1, 'type to find one');
  await p.fill('.remembered .field', 'breaker 14 runs the stage lights'); await p.click('[aria-label="Remember this"]'); await p.waitForTimeout(400);
  assert(await p.locator('.rm-row').count() === 5, 'add one right there');
  await p.locator('.rm-row', { hasText: 'gym door' }).click(); await p.waitForTimeout(400);
  assert(await p.locator('.rm-text').inputValue() === 'The gym door code is 4471', 'open it: the whole code');
  await p.fill('.rm-text', 'The gym door code is 9023'); await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  await p.locator('.rm-row', { hasText: 'gym door' }).click(); await p.waitForTimeout(400);
  assert(await p.locator('.rm-text').inputValue() === 'The gym door code is 9023' && /before: The gym door code is 4471/.test(await p.locator('.rm-meta').innerText()), 'fixed, and closing kept it');
  await shot('one');
  await p.click('text=Forget it'); await p.waitForTimeout(400);
  assert(await p.locator('.rm-row').count() === 4, 'forgotten');
  await p.click('.toast >> text=Undo'); await p.waitForTimeout(400);
  assert(await p.locator('.rm-row').count() === 5, 'and back with Undo');
  await p.reload(); await p.waitForTimeout(1200);
  assert((await talk('gym code'))[0] === 'The gym door code is 9023.', 'still there after a restart');
  assert(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
