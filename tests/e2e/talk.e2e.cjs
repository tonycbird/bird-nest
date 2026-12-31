/* Talk to Nest (Dec 10): the ＋ opens a conversation. Hello with where the day is; it says what it will do while he
   types; everyday things happen right away with Undo; a task said first thing still works like Quick add.
   Run:  npx vite build --mode e2e --outDir <dir> && npx vite preview --outDir <dir> --port 4181 &
         URL=http://localhost:4181/ node tests/e2e/talk.e2e.cjs */
const { chromium } = require('playwright');
const { said } = require('./help.cjs');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const SHOTS = process.env.SHOTS;
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const shot = async (n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/talk-${n}.png` }); };
  await p.clock.install({ time: new Date('2026-11-19T01:20:00Z') }); // Wednesday 5:20 PM Pacific
  await p.goto(process.env.URL || 'http://localhost:4181/'); await p.waitForTimeout(1500);
  const idb = (fn, arg) => p.evaluate(async ([src, a]) => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open('bird-nest'); r.onsuccess = () => res(r.result); r.onerror = rej; });
    const all = (s) => new Promise((res) => { const q = db.transaction(s).objectStore(s).getAll(); q.onsuccess = () => res(q.result); });
    return (0, eval)(src)({ all }, a);
  }, [fn.toString(), arg]);
  const D = '2026-11-18';
  const block = (title) => idb(async ({ all }, [d, t]) => (await all('blocks')).find((x) => x.day === d && x.title === t && !x.deleted_at), [D, title]);
  const last = () => said(p);
  const talk = async (t) => { await p.fill('textarea.talk-in', t); await p.waitForTimeout(300); await p.keyboard.press('Enter'); await p.waitForTimeout(600); };

  // Study waits for his yes (Dec 30).
  assert(!(await block('Study')), 'no Study on the day until he says so');

  // Open: hello, where the day is, a few things to tap. The keyboard is up.
  await p.click('[aria-label="Talk to Perch"]'); await p.waitForTimeout(600);
  assert(await p.locator('.talk-hello h2').innerText() === 'Evening, Anthony.', 'hello for the time of day');
  assert(/Home · Abby \+ baby is now, until 7:00/.test(await p.locator('.talk-hello p').innerText()), 'and where the day is');
  const chips = await p.locator('.talk-hello .chip').allInnerTexts();
  assert(chips.includes("How's tomorrow?") && chips.includes('Help'), 'things to tap: ' + chips.join(', '));
  assert(await p.locator('.talk-top .talk-dump >> text=Empty your head').count() === 1, 'the dump is one tap away, always');
  assert(await p.evaluate(() => document.activeElement?.classList.contains('talk-in')), 'ready to type');
  await shot('hello');

  // It says what it will do before he sends.
  await p.fill('textarea.talk-in', 'push study to 8:30'); await p.waitForTimeout(400);
  assert(await p.locator('.talk-hint').innerText() === 'Moves study to 8:30 · today', 'the line under the box says what will happen');
  await p.keyboard.press('Enter'); await p.waitForTimeout(700);
  assert(await last() === 'Study is on tonight at 8:30 PM.', 'that\'s a yes, and its time');
  assert((await block('Study')).start === '20:30' && !(await block('Study')).loose, 'study is at 8:30 on the day'); await talk('push study to 7:30'); assert(await last() === 'Study is at 7:30 PM tonight now (was 8:30).', 'moved, and where it was'); await p.locator('.talk-chips .chip >> text=Undo').last().click(); await p.waitForTimeout(500);
  await shot('moved');
  assert(await last() === 'Changed back.' && (await block('Study')).start === '20:30', 'Undo puts it back');

  await talk('skip study tonight');
  assert(await last() === 'Skipped Study tonight. Pick it back up tomorrow.', 'skipped, gently');
  assert((await block('Study')).status === 'skipped', 'study is skipped on the River');

  await talk("what's next?");
  assert(/Home · Abby \+ baby is now, until 7:00\. Then it's open\./.test(await last()), 'what is next');
  await talk("How's tomorrow?");
  assert(await last() === 'Tomorrow: Work 8:00–4:30 and Home · Abby + baby at 5:00.', 'tomorrow, in a line: ' + await last());
  assert(await p.locator('.talk-chips .chip >> text=Add devotional').count() === 1, 'and the extras he might want on it, one tap each'); await p.locator('.talk-chips .chip >> text=Add devotional').click(); await p.waitForTimeout(700); assert(await last() === 'Devotional is on tomorrow.', 'a yes, the night before: ' + await last());

  await talk('hide the steps');
  assert(await last() === "They're already quiet lines.", 'steps already off');
  await talk('Can you find time to call my dad this week?');
  assert(/once Perch is signed in/.test(await last()), 'not signed in here: says Claude can answer once it is');
  assert(await p.locator('.talk-chips .chip >> text=Make it a task instead').count() === 1, 'and offers a task instead');
  await talk('Can we eat out tonight?');
  assert(/^I don't have your budget on this phone yet/.test(await last()), 'a budget question with no budget here says so');
  await talk('thanks');
  assert(['Anytime.', 'You got it.', 'Happy to help.'].includes(await last()), 'a warm word back');
  await shot('thread');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  assert(await p.locator('.sheet.talk').count() === 0, 'Escape closes Talk');

  // Quick add, as before: a task said first thing goes in, Talk steps aside, a toast says where.
  await p.click('[aria-label="Talk to Perch"]'); await p.waitForTimeout(500);
  assert(await p.locator('.talk-hello').count() === 0, 'a thread from a minute ago picks up where it was (no hello)');
  await p.keyboard.type('Call Dave tomorrow'); await p.waitForTimeout(400);
  assert(await p.locator('.talk-hint').innerText() === 'Adds a task · Tomorrow', 'it will add a task for tomorrow');
  await p.keyboard.press('Enter'); await p.waitForTimeout(600);
  assert(await p.locator('.sheet.talk').count() === 0, 'Talk closes after a quick task');
  assert(/Added · Call Dave · Tomorrow/.test(await p.locator('.toast').innerText()), 'the toast says where it went');
  const t = await idb(async ({ all }) => (await all('tasks')).find((x) => x.title === 'Call Dave'));
  assert(t && t.when === '2026-11-19', 'the task is in for tomorrow');

  // A buzz from Claude opens Talk.
  await p.goto((process.env.URL || 'http://localhost:4181/') + '?open=talk'); await p.waitForTimeout(1200);
  assert(await p.locator('.sheet.talk').count() === 1, '/?open=talk opens Talk');

  assert(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
