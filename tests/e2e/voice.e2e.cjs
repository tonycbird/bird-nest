/* Out loud (Dec 26): "read me my day", the Morning's button, answers in Talk. The phone's voice is a stand-in that records
   what it's asked to say, and like an iPhone it stays silent unless a tap started it.   Run:  URL=http://localhost:4181/ node tests/e2e/voice.e2e.cjs */
const { chromium } = require('playwright');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const SHOTS = process.env.SHOTS, THEME = process.env.THEME || 'dark', URL0 = process.env.URL || 'http://localhost:4181/';
const VOICE = () => {
  const said = (window.__said = []); let q = [], cur = null, unlocked = false;
  const s = { speaking: false, pending: false, getVoices: () => [{ name: 'Fred', lang: 'en-US', localService: true }, { name: 'Samantha', lang: 'en-US', localService: true }],
    speak(u) { if (!unlocked && !(navigator.userActivation && navigator.userActivation.isActive)) return; unlocked = true; q.push(u); if (!cur) next(); }, cancel() { q = []; const c = cur; cur = null; s.speaking = false; if (c) c.onend && c.onend({}); }, addEventListener() {} };
  const next = () => { cur = q.shift() || null; s.speaking = !!cur; if (!cur) return; const u = cur; if (u.text.trim()) said.push({ text: u.text, voice: u.voice && u.voice.name }); u.onstart && u.onstart({}); setTimeout(() => { if (cur !== u) return; cur = null; u.onend && u.onend({}); next(); }, 350); };
  Object.defineProperty(window, 'speechSynthesis', { value: s, configurable: true });
  window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
};
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
  await ctx.addInitScript((t) => { try { localStorage.setItem('nest:theme-mode', t); } catch (e) {} }, THEME); await ctx.addInitScript(VOICE);
  await ctx.route('https://api.open-meteo.com/**', (r) => r.fulfill({ status: 503, body: '' }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const said = () => p.evaluate(() => window.__said.map((x) => x.text)); const shot = async (n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/vo-${n}-${THEME}.png` }); };
  const talk = async (t) => { if (!(await p.locator('.talk-in').count())) { await p.click('[aria-label="Talk to Perch"]'); await p.waitForTimeout(300); } await p.fill('textarea.talk-in', t); await p.click('[aria-label="Send"]'); await p.waitForTimeout(700); };
  await p.clock.install({ time: new Date('2026-12-30T12:40:00Z') }); // Wednesday 4:40 AM
  await p.goto(URL0); await p.waitForTimeout(1500);
  await talk('add order filters today'); await p.waitForTimeout(400); assert((await said()).length === 0, 'quiet until he asks for it');
  await talk('read me my day'); await p.waitForTimeout(900);
  assert(await p.locator('.br-lines.on p.now').count() === 1, 'the line being read is lit'); assert(await p.evaluate(() => { const e = document.querySelector('.flow-body'); return e.scrollWidth <= e.clientWidth; }), 'nothing slides sideways');
  await shot('day'); await p.waitForTimeout(4000);
  const day = await said(); assert(day[0] === "Good morning, Anthony. It's Wednesday, December 30." && day.some((x) => /^Work is 8 to 4:30/.test(x)) && day.some((x) => /Order filters/.test(x)) && /Go get it/.test(day.at(-1)), 'his whole day, out loud: ' + day.join(' | '));
  assert(await p.evaluate(() => window.__said[0].voice) === 'Samantha', 'in a good voice');
  assert(await p.locator('.flow-foot >> text=Again').count() === 1, 'done: Again');
  await p.click('.flow-foot >> text=Again'); await p.waitForTimeout(500); await p.click('.flow-foot >> text=Stop'); await p.waitForTimeout(500); const n = (await said()).length; await p.waitForTimeout(900); assert((await said()).length === n, 'Stop: quiet at once');
  await p.click('.flow [aria-label="Close"], .flow .sheet-x, .flow-x').catch(() => p.keyboard.press('Escape')); await p.waitForTimeout(400);

  // The Morning.
  await p.goto(URL0 + '?open=morning'); await p.waitForTimeout(1200); await p.click('text=Read me my day'); await p.waitForTimeout(1000);
  assert((await said())[0] === "Good morning, Anthony. It's Wednesday, December 30.", 'one tap from the Morning');

  // Answers out loud: only when the speaker is on.
  await p.goto(URL0); await p.waitForTimeout(1200); await talk("what's next?"); await p.waitForTimeout(500); assert((await said()).length === 0, 'Talk is quiet with the speaker off');
  await p.click('[aria-label="Answers out loud: off"]'); await p.waitForTimeout(500); assert(/I'll answer out loud/.test((await said()).join()), 'the speaker is on, and says so'); await shot('talk');
  await p.waitForTimeout(800); await talk('what time is it?'); await p.waitForTimeout(600); assert(/^It's \d/.test((await said()).at(-1)), 'it answers out loud: ' + (await said()).at(-1));
  // From a Siri shortcut: it opens, and one tap plays (an iPhone needs the tap).
  await p.goto(URL0 + '?open=brief&day=tomorrow'); await p.waitForTimeout(1200); assert((await said()).length === 0 && /Tomorrow is Thursday/.test(await p.locator('.br-lines').innerText()), 'the shortcut opens tomorrow'); await p.click('.flow-foot >> text=Play'); await p.waitForTimeout(600); assert(/^Tomorrow is Thursday/.test((await said())[0]), 'and Play plays it');
  assert(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
