/* Out loud (Dec 26; a natural voice since Dec 29). "Read me my day", the Morning's button, answers in Talk, the voices in
   Settings. The helper's voice is faked (a third of a second of sound a line). The phone's own robot voice is watched: it must
   never be asked for anything. No voice today (used up, no signal): he's told once, and the words are there to read.
   Run (cloud build on 4183):  URL=http://localhost:4183/ node tests/e2e/voice.e2e.cjs */
const { chromium } = require('playwright');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const SHOTS = process.env.SHOTS, THEME = process.env.THEME || 'dark', URL0 = process.env.URL || 'http://localhost:4183/';
const session = { access_token: 'aaa.' + Buffer.from(JSON.stringify({ sub: 'u1', exp: 4102444800 })).toString('base64url') + '.sig', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r', user: { id: 'u1', email: 'anthony@example.com', aud: 'authenticated', role: 'authenticated' } };
const wav = (sec) => { const n = Math.round(8000 * sec), b = Buffer.alloc(44 + n, 128); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40); return b; };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
  await ctx.addInitScript(([t, s]) => { try { localStorage.setItem('nest:theme-mode', t); localStorage.setItem('sb-fake-auth-token', JSON.stringify(s)); } catch (e) {}
    window.__robot = 0; try { Object.defineProperty(window, 'speechSynthesis', { configurable: true, get() { window.__robot++; return { getVoices: () => [], speak() {}, cancel() {} }; } }); } catch (e) {}
    window.__playing = 0; const P = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { this.addEventListener('playing', () => { window.__playing++; }, { once: true }); return P.call(this); };
  }, [THEME, session]);
  await ctx.route('https://api.open-meteo.com/**', (r) => r.fulfill({ status: 503, body: '' }));
  await ctx.route(/fake\.supabase\.co/, (route) => {
    const u = new URL(route.request().url()), json = (v) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(v) });
    return json(route.request().method() === 'OPTIONS' ? {} : u.pathname === '/rest/v1/rpc/nest_claim_gateway' ? true : u.pathname.startsWith('/rest/v1/') ? [] : {});
  });
  let said = [], say = 'ok';
  await ctx.route('**/api/say', async (route) => {
    const q = JSON.parse(route.request().postData() || '{}'); await new Promise((r) => setTimeout(r, 60));
    if (say === 'cap') return route.fulfill({ status: 429, contentType: 'application/json', body: '{"ok":false,"why":"CAP"}' });
    said.push({ ...q, auth: route.request().headers().authorization });
    return route.fulfill({ status: 200, contentType: 'audio/wav', body: wav(0.35) });
  });
  const p = await ctx.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const shot = async (n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/vo-${n}-${THEME}.png` }); }, words = () => said.map((x) => x.text);
  const talk = async (t) => { if (!(await p.locator('.talk-in').count())) { await p.click('[aria-label^="Talk to Perch"]'); await p.waitForTimeout(300); } await p.fill('textarea.talk-in', t); await p.click('[aria-label="Send"]'); await p.waitForTimeout(700); };
  await p.clock.install({ time: new Date('2026-12-30T12:40:00Z') }); // Wednesday 4:40 AM
  await p.goto(URL0); await p.waitForTimeout(1800);

  await talk('add order filters today'); await p.waitForTimeout(400); assert(said.length === 0, 'quiet until he asks for it');
  await talk('read me my day'); await p.waitForTimeout(700);
  assert(await p.locator('.br-lines.on p.now').count() === 1, 'the line being read is lit'); assert(await p.evaluate(() => { const e = document.querySelector('.flow-body'); return e.scrollWidth <= e.clientWidth; }), 'nothing slides sideways');
  await shot('day'); await p.waitForTimeout(5000);
  assert(words()[0] === "Good morning, Anthony. It's Wednesday, December 30." && words().some((x) => /^Work is 8 to 4:30/.test(x)) && words().some((x) => /Order filters/.test(x)) && /Go get it/.test(words().at(-1)), 'his whole day, out loud: ' + words().join(' | '));
  assert(said.every((x) => x.voice === 'luna' && /^Bearer aaa\./.test(x.auth || '')), 'one natural voice, with his sign-in');
  assert(await p.evaluate(() => window.__playing) >= words().length, 'and every line really played');
  assert(await p.locator('.flow-foot >> text=Again').count() === 1, 'done: Again');
  const n = said.length; await p.click('.flow-foot >> text=Again'); await p.waitForTimeout(600); assert(await p.locator('.br-lines.on p.now').count() === 1 && said.length === n, 'Again costs nothing: the phone kept it');
  await p.click('.flow-foot >> text=Stop'); await p.waitForTimeout(200); const k = await p.evaluate(() => window.__playing); await p.waitForTimeout(1000); assert(await p.locator('.br-lines.on').count() === 0 && await p.evaluate(() => window.__playing) === k, 'Stop: quiet at once');

  // The Morning.
  await p.goto(URL0 + '?open=morning'); await p.waitForTimeout(1500); await p.click('text=Read me my day'); await p.waitForTimeout(900);
  assert(await p.locator('.br-lines.on p.now').count() === 1, 'one tap from the Morning');

  // Used up for today: he's told, and it's there to read.
  say = 'cap'; await p.evaluate(() => caches.delete('perch-voice')); await p.goto(URL0 + '?open=brief&day=tomorrow'); await p.waitForTimeout(1500);
  assert(/Tomorrow is Thursday/.test(await p.locator('.br-lines').innerText()), 'the shortcut opens tomorrow, quiet until a tap');
  await p.click('.flow-foot >> text=Play'); await p.waitForTimeout(700);
  assert(/all the talking I can do today/.test(await p.locator('.br-why').innerText()) && /Tomorrow is Thursday/.test(await p.locator('.br-lines').innerText()), 'used up: said plainly, and the words are there'); await shot('cap');
  await ctx.setOffline(true); await p.click('.flow-foot >> text=Play'); await p.waitForTimeout(500); assert(/No signal/.test(await p.locator('.br-why').innerText()), 'no signal: the same'); await ctx.setOffline(false);
  say = 'ok'; await p.click('.flow-foot >> text=Play'); await p.waitForTimeout(700); assert(await p.locator('.br-why').count() === 0 && await p.locator('.br-lines.on p.now').count() === 1, 'and back');

  // Answers out loud: only when the speaker is on.
  await p.goto(URL0); await p.waitForTimeout(1500); said = []; await talk("what's next?"); await p.waitForTimeout(500); assert(said.length === 0, 'Talk is quiet with the speaker off');
  await p.click('[aria-label="Answers out loud: off"]'); await p.waitForTimeout(600); assert(/I'll answer out loud/.test(words().join()), 'the speaker is on, and says so'); await shot('talk');
  await p.waitForTimeout(500); await talk('what time is it?'); await p.waitForTimeout(500); assert(/^It's \d/.test(words().at(-1)), 'it answers out loud: ' + words().at(-1));
  await p.click('[aria-label="Answers out loud: on"]'); const q = said.length; await talk('what day is it?'); await p.waitForTimeout(500); assert(said.length === q, 'off again: quiet');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);

  // Settings: pick one, hear it.
  await p.goto(URL0 + '?open=settings'); await p.waitForTimeout(1200); if (!(await p.locator('select[aria-label="Perch\'s voice"]').count())) { await p.click('[aria-label="Open menu"]'); await p.click('.side >> text=Settings'); await p.waitForTimeout(700); }
  const sel = p.locator('select[aria-label="Perch\'s voice"]'); await sel.scrollIntoViewIfNeeded(); assert(JSON.stringify(await sel.locator('option').allInnerTexts()) === JSON.stringify(['Luna', 'Arcas', 'Cora', 'Odysseus']), 'four voices to pick from');
  said = []; await sel.selectOption('cora'); await p.waitForTimeout(600); assert(said.length === 1 && said[0].voice === 'cora' && /6:30 in the morning/.test(said[0].text), 'picking one says hello in it'); await shot('settings');
  await p.waitForTimeout(500); await p.click('text=Hear it'); await p.waitForTimeout(400); assert(said.length === 1, 'hearing it again is free');

  assert(await p.evaluate(() => window.__robot) === 0, 'the phone\'s robot voice was never asked for anything');
  assert(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
