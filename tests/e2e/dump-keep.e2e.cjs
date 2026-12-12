/* Dec 2: "Brain dump is not working and is missing all my dumps." Nothing he says or types may be lost:
   - Talk: iPhone often never marks what it heard as final. Every word still lands in the dump.
   - Closing a sorted dump with ✕ saves it (Undo), instead of throwing it away.
   - A dump he left unsorted stays on Today until it's put away.
   Run:  npx vite build --mode e2e --outDir <dir> && npx vite preview --outDir <dir> --port 4181 &
         URL=http://localhost:4181/ node tests/e2e/dump-keep.e2e.cjs */
const { chromium } = require('playwright');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };

/* A stand-in for the phone's speech recognition. window.__say(parts, how) plays a session:
   how = "never-final" (iPhone: only live results, then it ends), "finals" (each part final as it comes). */
const FAKE_SR = () => {
  class FakeSR {
    constructor() { window.__sr = this; this.continuous = false; this.interimResults = false; }
    start() { window.__srStarted = (window.__srStarted || 0) + 1; }
    stop() { setTimeout(() => this.onend && this.onend(), 50); }
  }
  window.webkitSpeechRecognition = FakeSR; window.SpeechRecognition = FakeSR;
  window.__say = async (parts, how) => {
    const r = window.__sr; const res = [];
    for (let i = 0; i < parts.length; i++) {
      if (how === 'finals') res.push({ isFinal: true, 0: { transcript: parts[i] } });
      else res[0] = { isFinal: false, 0: { transcript: parts.slice(0, i + 1).join(' ') } }; // one live result that keeps growing
      r.onresult({ resultIndex: 0, results: Object.assign([...res], { length: res.length }) });
      await new Promise((ok) => setTimeout(ok, 30));
    }
  };
};

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
  await ctx.addInitScript(FAKE_SR);
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.clock.install({ time: new Date('2026-12-02T15:30:00Z') }); // Wed 7:30 AM Pacific
  await p.goto(process.env.URL || 'http://localhost:4181/'); await p.waitForTimeout(1200);
  await p.click('[aria-label="Open menu"]'); await p.click('.side-nav >> text=Head'); await p.click('button >> text=Start fresh'); await p.waitForTimeout(300);
  await p.click('[aria-label="Talk to Perch"]'); await p.click('.talk-dump'); await p.waitForTimeout(300);

  // Talk on an iPhone: live words only, never "final". He taps Stop.
  await p.click('.flow button:has-text("Talk")'); await p.waitForTimeout(100);
  await p.evaluate(() => window.__say(['call Chris about the leak', 'then empty the baptismal', 'order furnace filters'], 'never-final'));
  await p.waitForTimeout(100);
  assert((await p.inputValue('textarea.dump')) === '', 'while talking, the words show live (not yet in the box)');
  await p.click('.flow button:has-text("Stop")'); await p.waitForTimeout(1500);
  const said = await p.inputValue('textarea.dump');
  assert(said === 'call Chris about the leak then empty the baptismal order furnace filters', 'after Stop, every word is in the dump: ' + JSON.stringify(said));
  assert((await p.evaluate(() => localStorage.getItem('nest-dump-draft'))) === said, "and in the phone's storage right away");

  // A second session where the phone does send finals, then a live tail, then ends on its own: no doubles, nothing lost.
  await p.click('.flow button:has-text("Talk")'); await p.waitForTimeout(100);
  await p.evaluate(async () => {
    const r = window.__sr;
    r.onresult({ resultIndex: 0, results: Object.assign([{ isFinal: true, 0: { transcript: 'buy mulch' } }], { length: 1 }) });
    r.onresult({ resultIndex: 1, results: Object.assign([{ isFinal: true, 0: { transcript: 'buy mulch' } }, { isFinal: false, 0: { transcript: 'and text Thomas' } }], { length: 2 }) });
    r.onend(); // the phone stops listening by itself (it restarts while Talk is on)
  });
  await p.waitForTimeout(200);
  const two = await p.inputValue('textarea.dump');
  assert(two === said + ' buy mulch and text Thomas', 'finals once, the live tail kept when the phone stops by itself: ' + JSON.stringify(two));
  assert(await p.evaluate(() => window.__srStarted) === 3, 'it kept listening after the phone stopped (Talk still on)');
  await p.click('.flow button:has-text("Stop")'); await p.waitForTimeout(1400);
  assert((await p.inputValue('textarea.dump')) === two, 'stopping after that adds nothing twice');

  // Close the dump without sorting: it waits on Today.
  await p.click('.flow [aria-label="Close"]'); await p.waitForTimeout(300);
  await p.click('[aria-label="Open menu"]'); await p.click('.side-nav >> text=Today'); await p.waitForTimeout(400);
  const wait = p.locator('.nx', { hasText: 'Waiting to be put away' });
  assert(await wait.count() === 1, 'Today shows the dump that is waiting');
  await wait.click(); await p.waitForTimeout(400);
  assert((await p.inputValue('textarea.dump')) === two, 'tapping it opens the same dump');

  // Sort, then close with ✕ instead of Put away: it's saved, not lost.
  await p.click('.flow-foot >> text=Sort'); await p.waitForTimeout(400);
  const n = await p.locator('.dsec textarea.d-in').count();
  assert(n >= 4, `sorted into ${n} things`);
  await p.click('.flow [aria-label="Close"]'); await p.waitForTimeout(800);
  assert(await p.locator('.flow').count() === 0, 'the dump closes');
  assert(await p.locator('.toast', { hasText: 'Saved' }).count() === 1, 'and says it saved them (with Undo)');
  const titles = await p.evaluate(async () => { const db = await new Promise((res) => { const r = indexedDB.open('bird-nest'); r.onsuccess = () => res(r.result); }); return await new Promise((res) => { const q = db.transaction('tasks').objectStore('tasks').getAll(); q.onsuccess = () => res(q.result.map((t) => t.title)); }); });
  assert(['Call Chris about the leak', 'Empty the baptismal', 'Order furnace filters'].every((t) => titles.some((x) => x.toLowerCase().startsWith(t.toLowerCase()))), 'his things are tasks now: ' + titles.join(' | '));
  assert(await p.locator('.nx', { hasText: 'Waiting to be put away' }).count() === 0, 'nothing waiting any more');
  assert((await p.evaluate(() => localStorage.getItem('nest-dump-draft'))) === null, 'the draft is cleared');

  assert(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  console.log('Dump keeps everything e2e: all passed');
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
