/* The debt plan (Dec 29): said to Talk or typed, the day the cards are gone, an extra payment moves it, a month later one question.
   Run:  URL=http://localhost:4181/ node tests/e2e/debt.e2e.cjs */
const { chromium } = require('playwright');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const SHOTS = process.env.SHOTS, THEME = process.env.THEME || 'light', URL0 = process.env.URL || 'http://localhost:4181/';
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
  await ctx.addInitScript((t) => { try { localStorage.setItem('nest:theme-mode', t); } catch (e) {} }, THEME);
  await ctx.route('https://api.open-meteo.com/**', (r) => r.fulfill({ status: 503, body: '' }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const shot = async (n) => { if (SHOTS) { await p.waitForTimeout(500); await p.screenshot({ path: `${SHOTS}/db-${n}-${THEME}.png` }); } };
  const last = async () => (await p.locator('.tb.nest .tb-x').last().innerText()).trim();
  const talk = async (t) => { if (!(await p.locator('.talk-in').count())) { await p.click('[aria-label="Talk to Perch"]'); await p.waitForTimeout(300); } await p.fill('textarea.talk-in', t); await p.click('[aria-label="Send"]'); await p.waitForTimeout(1000); return (await p.locator('.tb.nest .tb-x').count()) ? last() : ''; };
  const chip = async (t) => { await p.locator('.talk-chips .chip', { hasText: t }).last().click(); await p.waitForTimeout(800); };
  const sheet = () => p.locator('.sheet.debt').innerText();
  await p.clock.install({ time: new Date('2026-12-29T18:00:00Z') });
  await p.goto(URL0); await p.waitForTimeout(1300);

  let r = await talk('when will we be debt free?'); assert(/^I don't have your cards yet/.test(r), 'starts empty, and says so: ' + r);
  await chip('Debt plan'); assert(/Your debt plan/.test(await sheet()) && /Add a card/.test(await sheet()), 'the empty sheet asks for a card'); await shot('empty');
  await p.click('.db-acts .btn'); await p.waitForTimeout(400); await p.fill('[placeholder="Visa"]', 'Chase'); await p.locator('.db-hint').waitFor(); await p.locator('.jb-f input').nth(1).fill('$2,140'); await shot('add'); await p.locator('.jb-f input').nth(2).fill('24.99'); await p.locator('.jb-f input').nth(3).fill('85');
  await p.click('form .btn.primary'); await p.waitForTimeout(700);
  assert(/Chase/.test(await sheet()) && /Just the minimums/.test(await sheet()), 'on the plan'); await p.click('.sheet.debt .sheet-x'); await p.waitForTimeout(400);

  r = await talk('the Visa balance is $4,860 at 15.99%, minimum 120'); assert(/^Visa: \$4,860, 15\.99%, \$120 minimum\. How much can you pay on your cards a month\?/.test(r), 'the second by voice: ' + r);
  r = await talk("we'll pay $500 a month on the cards"); assert(r === "At $500 a month, your cards are gone by April 2028. That's $868 in interest. Chase is first.", r);
  r = await talk('what if we paid 600 a month?'); assert(/^At \$600 a month, they're gone by January 2028\. That's \d\d* (?:days|months) sooner, and \$\d+ less in interest\.$/.test(r), r); await shot('talk');
  r = await talk('how much do we owe on the credit cards?'); assert(r === '$7,000 on cards (Chase $2,140, Visa $4,860).' || r === '$7,000 on cards (Visa $4,860, Chase $2,140).', r);
  await chip('Debt plan'); let t = await sheet();
  assert(/Cards gone by\sApril\s2028/.test(t) && /\$7,000 to go/.test(t) && /\$500/.test(t), 'the sheet leads with the day'); assert(/\$25 more: \d+ days sooner, \$\d+ saved/.test(t), 'and what $25 more would do'); assert(/Chase\s*Gets the extra: \$380 a month · gone/.test(t), 'which card gets the extra'); await shot('plan');
  await p.click('[aria-label="$25 more a month"]'); await p.click('[aria-label="$25 more a month"]'); await p.waitForTimeout(500); assert(/\$550/.test(await sheet()) && /March 2028|February 2028/.test(await sheet()), 'the steps change it'); await p.click('[aria-label="$25 less a month"]'); await p.waitForTimeout(150); await p.click('[aria-label="$25 less a month"]'); await p.waitForTimeout(400);

  // A payment: the usual one keeps the date, an extra moves it.
  await p.locator('.db-acts .btn.primary').click(); await p.waitForTimeout(400); assert(await p.locator('.db-picks .chip.on', { hasText: 'Chase' }).count() === 1, 'the first card is picked'); await p.fill('.db-big', '300'); await shot('pay'); await p.locator('form .btn.primary').click(); await p.waitForTimeout(800);
  let toast = await p.locator('.toast').innerText(); assert(/^\$1,840 to go\. That moved the date up \d+ days, to March 2028\.|^\$1,840 to go\. That moved the date up \d+ days, to April 2028\./.test(toast), toast);
  assert(/\$300 paid off so far/.test(await sheet()), 'and the bar shows it'); await shot('paid');
  await p.locator('.toast button').first().click(); await p.waitForTimeout(500); assert(/\$7,000 to go/.test(await sheet()), 'undo puts it back'); await p.click('.sheet.debt .sheet-x'); await p.waitForTimeout(300);
  r = await talk('the student loans are 50,000 at 5.5%, payment 195'); assert(/^Student loans: \$50,000, 5\.5%, \$195 a month\./.test(r), r); await chip('Debt plan'); t = await sheet(); assert(/doesn't cover the interest, \$229/.test(t) && /Check forgiveness before you pay extra/.test(t), 'the loan is told straight, forgiveness first'); await p.locator('.db-pslf').scrollIntoViewIfNeeded(); await shot('loan'); await p.click('.sheet.debt .sheet-x'); await p.waitForTimeout(300);

  // A month later: one question on Today.
  await p.clock.setFixedTime(new Date('2027-01-30T18:00:00Z')); await p.goto(URL0); await p.waitForTimeout(1500);
  if (!(await p.locator('.db-ask').count()) && await p.locator('.strips-more').count()) await p.click('.strips-more');
  await p.locator('.db-ask').waitFor({ timeout: 4000 }).catch(() => {}); assert(/What's the \w+ balance\?/.test(await p.locator('.db-ask').innerText()), 'a month on, one question'); await p.locator('.db-ask').scrollIntoViewIfNeeded(); await shot('ask');
  const who = /What's the (\w+)/.exec(await p.locator('.db-ask').innerText())[1]; await p.fill('.db-ask .field', who === 'Chase' ? '1800' : '4700'); await p.click('.db-ask .chip >> nth=0'); await p.waitForTimeout(900);
  toast = await p.locator('.toast').innerText(); assert(/^\$\d+ less than last time\.(?!.*20)/.test(toast), toast); assert(/What's the \w+ balance\?/.test(await p.locator('.db-ask').innerText()) && !(await p.locator('.db-ask').innerText()).includes(who), 'then the other card');
  assert(errs.length === 0, 'no page errors ' + errs.join(' | ')); await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
