/* Job money (Dec 29): a quote said out loud, texted, a yes, a day, the clock, a numbered invoice, and every dollar split when it's paid.
   Run:  URL=http://localhost:4181/ node tests/e2e/jobmoney.e2e.cjs */
const { chromium } = require('playwright');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const SHOTS = process.env.SHOTS, THEME = process.env.THEME || 'light', URL0 = process.env.URL || 'http://localhost:4181/';
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
  await ctx.addInitScript((t) => { try { localStorage.setItem('nest:theme-mode', t); } catch (e) {} }, THEME);
  await ctx.route('https://api.open-meteo.com/**', (r) => r.fulfill({ status: 503, body: '' }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const shot = async (n) => { if (SHOTS) { await p.waitForTimeout(500); await p.screenshot({ path: `${SHOTS}/jm-${n}-${THEME}.png` }); } };
  const last = async () => (await p.locator('.tb.nest .tb-x').last().innerText()).trim();
  const talk = async (t) => { if (!(await p.locator('.talk-in').count())) { await p.click('[aria-label="Talk to Perch"]'); await p.waitForTimeout(300); } await p.fill('textarea.talk-in', t); await p.click('[aria-label="Send"]'); await p.waitForTimeout(1000); return (await p.locator('.tb.nest .tb-x').count()) ? last() : ''; };
  const chip = async (t) => { await p.locator('.talk-chips .chip', { hasText: t }).last().click(); await p.waitForTimeout(800); return last(); };
  const close = async (s) => { await p.click(`${s} .sheet-x`); await p.waitForTimeout(400); };
  const job = () => p.locator('.sheet.job').innerText();
  await p.clock.install({ time: new Date('2026-12-29T18:00:00Z') });
  await p.goto(URL0); await p.waitForTimeout(1300);

  let r = await talk('quote the Smith job: deck repair, 6 hours and $80 in materials');
  assert(r === "Hi Smith, here's a quote for the deck repair.\nWork: about 6 hours at $50 an hour = $300\nMaterials: about $80\nTotal: about $380\nWant me to put you on the calendar?\nAnthony\nSalt and Light Constructs", 'the quote, ready to text: ' + r.replace(/\n/g, ' / ')); await shot('talk');
  await chip('Send it'); assert(/6 h/.test(await job()) && /They said yes/.test(await job()) && !/Start the clock/.test(await job()), 'a quote has no clock yet'); await shot('quote');
  await p.click('[aria-label="Half an hour more"]'); await p.waitForTimeout(400); assert(/Total: about \$405/.test(await job()), 'half an hour more changes the text'); await p.click('[aria-label="Half an hour less"]'); await p.waitForTimeout(300);
  await p.evaluate(() => { document.querySelectorAll('.sheet.job a[href^="sms"]').forEach((a) => a.addEventListener('click', (e) => e.preventDefault())); }); await p.click('.sheet.job a[href^="sms"]'); await p.waitForTimeout(500); assert(/Text again/.test(await job()), 'marked as sent'); await close('.sheet.job');

  // Three days with no answer: Perch asks, once.
  await p.clock.setFixedTime(new Date('2027-01-02T18:00:00Z')); await p.goto(URL0); await p.waitForTimeout(1500); const ask = p.locator('.dd-ask', { hasText: 'Did Smith answer the quote?' });
  if (!(await ask.count()) && await p.locator('.strips-more').count()) { await p.click('.strips-more'); await p.waitForTimeout(300); }
  assert(await ask.count() === 1 && /Sent 4 days ago/.test(await ask.innerText()), 'four days on, it asks'); await ask.scrollIntoViewIfNeeded(); await shot('ask');
  r = await talk('Smith said yes'); assert(r === 'Good. Smith · Deck repair is a job now, about $380. Which day?', r); await chip('Pick a day'); assert(/Which day\?/.test(await job()) && await p.locator('.jq-day .chip').first().innerText() === 'Tue, Jan 5', 'the next two Tuesdays are a tap away'); await shot('day');
  await p.locator('.jq-day .chip').first().click(); await p.waitForTimeout(600); assert(/On your list for Tue, Jan 5/.test(await job()), 'on the day');

  // The work: the clock, what he bought, over the quote.
  await p.locator('.jb-go').click(); await p.waitForTimeout(300); await p.clock.setFixedTime(new Date('2027-01-03T00:30:00Z')); await p.waitForTimeout(1200); await p.locator('.jb-go').click(); await p.waitForTimeout(500);
  await p.fill('.jb-add .field', 'Deck screws 80'); await p.click('.jb-add .btn'); await p.waitForTimeout(500); assert(/You quoted \$380\. This is \$25 over, so tell Smith before you send it\./.test(await job()), 'over the quote, it says so'); await shot('over');
  await p.locator('.jb-nudge .chip').first().click(); await p.waitForTimeout(200); await p.locator('.jb-nudge .chip').first().click(); await p.waitForTimeout(400);
  await p.locator('.sheet.job .btn.primary', { hasText: "Job's done" }).click(); await p.waitForTimeout(700); assert(/Salt and Light Constructs\nInvoice 1001 · January 2, 2027\n\nHi Smith, the deck repair is done\.\nLabor: 6 hours at \$50 an hour = \$300\nMaterials: \$80 \(deck screws\)\nTotal: \$380\nThank you! Anthony/.test(await job()), 'a numbered invoice'); await shot('invoice'); await close('.sheet.job');

  // Paid: every dollar has a place.
  await talk('the Visa balance is $4,860 at 18%, minimum 120'); await talk("we'll pay 500 a month on the cards");
  r = await talk('Smith paid'); assert(r === "$380 from Smith, paid. Hold $75 for taxes. Then $135 to cards, $45 to savings, $45 to hunting. $80 for materials is yours back. Does that split work?", r); await shot('paid');
  r = await chip('Change it'); assert(/Hold for taxes/.test(await job()) && /To Visa/.test(await job()), 'the split, card by card'); await shot('split');
  await p.locator('.sheet.job .btn', { hasText: 'Change it' }).click(); await p.waitForTimeout(400); await p.click('[aria-label="More to hunting"]'); await p.waitForTimeout(200); assert(/Hunting/.test(await p.locator('.js-set').nth(3).innerText()) && /25%/.test(await p.locator('.js-set').nth(3).innerText()) && /55%/.test(await p.locator('.js-set').nth(1).innerText()), 'a bit more for hunting comes out of the biggest'); await shot('change'); await p.click('[aria-label="Less to hunting"]'); await p.waitForTimeout(150); await p.click('[aria-label="More to cards"]'); await p.waitForTimeout(150); await p.click('[aria-label="More to savings"]').catch(() => {}); await p.waitForTimeout(100);
  const pcts = (await p.locator('.js-set > .mnum').allInnerTexts()).slice(1).map(parseFloat); assert(pcts.reduce((a, x) => a + x, 0) === 100, 'the shares always make 100: ' + pcts.join('/'));
  await p.locator('.sheet:has(.js-set) .sheet-x').click(); await p.waitForTimeout(400); await p.locator('.sheet.job .btn.primary', { hasText: "That's my split" }).click(); await p.waitForTimeout(500);
  await p.locator('.js-row', { hasText: 'Hold for taxes' }).click(); await p.waitForTimeout(400); await p.locator('.js-row', { hasText: 'To hunting' }).click(); await p.waitForTimeout(400); await p.locator('.js-row', { hasText: 'To Visa' }).click(); await p.waitForTimeout(800);
  const toast = await p.locator('.toast').innerText(); assert(/^\$135 on Visa\. \$4,725 to go\./.test(toast), 'the cards share comes off the Visa: ' + toast); await shot('moved'); await close('.sheet.job');

  // What's set aside.
  r = await talk('how much is in the hunting pot?'); assert(r === 'Hunting: $45.', r); r = await talk('hunting goal is $4,000 for the bow kit'); assert(r === 'Bow kit: $45 of $4,000.', r); r = await talk('I spent $20 on broadheads from the hunting pot'); assert(r === '$20 from hunting, broadheads. $25 in it now.', r);
  r = await talk('how much have I made on jobs this month?'); assert(r === '$300 this month, from 1 job. $75 of that is for taxes.', r); r = await talk('how much should I set aside for taxes?'); assert(r === 'Taxes: $75. Next tax day: January 15.', r);
  await chip('Jobs'); const js = await p.locator('.sheet.jobs').innerText(); assert(/Money to move/.test(js) && /Savings\s*\$45/.test(js) && /\$300 earned this month\./.test(js) && /Set aside/.test(js), 'Jobs shows what is left to move and what is set aside'); await shot('jobs');
  await p.locator('.db-row', { hasText: 'Hunting' }).click(); await p.waitForTimeout(500); const pot = await p.locator('.sheet:has(.js-out)').innerText(); assert(/\$25 of \$4,000 for the bow kit\./.test(pot) && /Broadheads/.test(pot) && /Smith · Deck repair/.test(pot), 'the pot, line by line'); await shot('pot');
  assert(errs.length === 0, 'no page errors ' + errs.join(' | ')); await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
