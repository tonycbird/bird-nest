/* The keyboard everywhere he types (Dec 12). His words: "Please fix the way the keyboard interacts at some areas. For
   example in talk it covers the bottom messages." A fake iPhone keyboard (the visual viewport shrinks, the page
   doesn't) comes up in each place he types; the field and the button he needs next must both stay above it.
   Run:  npx vite build --mode e2e --outDir <dir> && npx vite preview --outDir <dir> --port 4181 &
         SEED=/tmp/seed.json URL=http://localhost:4181/ node tests/e2e/keyboard.e2e.cjs */
const { chromium } = require('playwright');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const URL = process.env.URL || 'http://localhost:4181/';
const H = 844, KEYS = 336, SEEN = H - KEYS;
const SHOTS = process.env.SHOTS; // a folder: a picture of each place with the keys up

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const ctx = await b.newContext({ viewport: { width: 390, height: H }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
  await ctx.addInitScript(() => {
    const vv = new EventTarget(); vv.height = innerHeight; vv.width = innerWidth; vv.offsetTop = 0; vv.offsetLeft = 0; vv.scale = 1;
    Object.defineProperty(window, 'visualViewport', { get: () => vv, configurable: true });
    window.__keys = (h) => { vv.height = h == null ? innerHeight : innerHeight - h; vv.dispatchEvent(new Event('resize')); };
  });
  await ctx.route('https://api.open-meteo.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.clock.install({ time: new Date('2026-12-11T12:31:00Z') }); // Friday 4:31 AM Pacific
  await p.goto(URL); await p.waitForTimeout(1500);
  if (process.env.SEED) { // his projects and areas (quick add lives there)
    await p.click('[aria-label="Open menu"]'); await p.click('.side-nav >> text=Head'); await p.waitForTimeout(300);
    await p.setInputFiles('input[type=file]', process.env.SEED); await p.waitForTimeout(900);
    await p.click('[aria-label="Open menu"]'); await p.click('.side-nav >> text=Today'); await p.waitForTimeout(500);
  }

  const inSight = async (sel, what) => {
    const el = p.locator(sel).last();
    assert(await el.count() > 0, `${what}: there`);
    const r = await el.boundingBox();
    assert(r && r.y >= -1 && r.y + r.height <= SEEN + 1, `${what}: above the keyboard (${r ? Math.round(r.y) + '–' + Math.round(r.y + r.height) : 'hidden'} of ${SEEN})`);
  };
  const up = async (field) => { await p.focus(field); await p.evaluate((k) => window.__keys(k), KEYS); await p.waitForTimeout(350); };
  const shot = async (n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/kb-${n}.png`, clip: { x: 0, y: 0, width: 390, height: SEEN } }); };
  const down = async () => { await p.evaluate(() => { document.activeElement?.blur(); window.__keys(null); }); await p.waitForTimeout(300); };
  const tab = async (t) => { await p.click('[aria-label="Open menu"]'); await p.click(`.side-nav >> text=${t}`); await p.waitForTimeout(450); };

  // 1. A block on Today: the title and Save.
  await p.locator('.scroller .dr.fixed .dr-main').first().click(); await p.waitForTimeout(400); await p.click('.ps-days >> text=More'); await p.waitForTimeout(400);
  await p.click('.menu >> text=Change time or steps'); await p.waitForTimeout(400);
  await up('.sheet input');
  await inSight('.sheet input >> nth=0', 'Block: the title');
  await inSight('.sheet-actions >> text=Save', 'Block: Save'); await shot('block');
  await down(); await p.click('.sheet-actions >> text=Cancel'); await p.waitForTimeout(300);

  // 2. Quick add from a project: the box and its button (the sheet drops from the top).
  await tab('Head'); await p.click('.hn >> text=Projects'); await p.waitForTimeout(300);
  await p.locator((await p.locator('.pcard').count()) ? '.pcard' : '.proj-row').first().click(); await p.waitForTimeout(400);
  await p.locator('.linkbtn', { hasText: 'Task' }).first().click(); await p.waitForTimeout(400);
  await up('.qa-input');
  await inSight('.qa-input', 'Quick add: the box');
  await p.keyboard.type('Buy a tarp');
  await inSight('.qa-sheet .btn.primary', 'Quick add: Add'); await shot('quickadd');
  await down(); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  if (await p.locator('.qa-sheet').count()) { await p.mouse.click(195, 820); await p.waitForTimeout(300); }

  // 3. A task's details (the tall sheet): the notes.
  await p.click('.hn >> text=Today'); await p.waitForTimeout(300);
  if (await p.locator('.task').count()) {
    await p.locator('.task').first().click(); await p.waitForTimeout(400);
    const field = (await p.locator('.sheet.tall textarea').count()) ? '.sheet.tall textarea' : '.sheet.tall input';
    await up(field);
    const sh = await p.locator('.sheet.tall').boundingBox();
    assert(sh.y + sh.height <= SEEN + 1 && sh.y >= -1, `Task details: the sheet fits above the keyboard (${Math.round(sh.y)}–${Math.round(sh.y + sh.height)})`);
    await p.locator(field).first().scrollIntoViewIfNeeded();
    await inSight(field + ' >> nth=0', 'Task details: the field'); await shot('task');
    await down(); await p.mouse.click(195, 20); await p.waitForTimeout(300);
  }

  // 4. The Morning: adding to the prayer list, then the dump.
  await p.goto(URL + '?open=morning'); await p.waitForTimeout(1200);
  await p.click('.flow-foot >> text=Begin'); await p.waitForTimeout(300);
  await p.click('.flow-foot >> text=Next'); await p.waitForTimeout(300);
  await up('.mo-add input');
  await inSight('.mo-add input', 'Prayer list: the box');
  await inSight('.flow-foot .btn.primary', 'Prayer list: Next'); await shot('pray');
  await down();
  await p.click('.flow-foot >> text=Next'); await p.waitForTimeout(300); // the dump is right after prayer now (Dec 30)
  await up('textarea.dump');
  await inSight('textarea.dump', 'Morning dump: the box');
  await inSight('.flow-foot .btn', 'Morning dump: Nothing more'); await shot('dump');
  await down();
  await p.click('[aria-label="Close"]').catch(() => {}); await p.waitForTimeout(300);
  if (await p.locator('.flow').count()) { await p.keyboard.press('Escape'); await p.waitForTimeout(300); }

  // 5. Talk: the box and the newest message (the reported one).
  await p.goto(URL); await p.waitForTimeout(1200);
  await p.click('[aria-label^="Talk to Perch"]'); await p.waitForTimeout(500);
  for (const t of ['What\'s next?', 'Bills', 'How\'s tomorrow?']) { await p.fill('textarea.talk-in', t); await p.click('[aria-label="Send"]'); await p.waitForTimeout(400); }
  await up('textarea.talk-in');
  await inSight('textarea.talk-in', 'Talk: the box');
  const last = await p.locator('.talk-th > div').last().boundingBox();
  const th = await p.locator('.talk-th').boundingBox();
  assert(last.y + last.height <= th.y + th.height + 2 && th.y + th.height <= SEEN + 1, 'Talk: the newest message is in sight'); await shot('talk');
  await down();
  const full = await p.locator('.sheet.talk').boundingBox();
  assert(full.y + full.height >= H - 2, 'Talk: back to full height when the keys go');

  // 6. Report a problem (the flag): the words and Send.
  await p.click('[aria-label="Close"]').catch(() => {}); await p.waitForTimeout(300);
  if (await p.locator('.tflag').count()) {
    await p.click('.tflag'); await p.waitForTimeout(400);
    const f = (await p.locator('.tsheet textarea').count()) ? '.tsheet textarea' : '.tsheet input';
    if (await p.locator(f).count()) {
      await up(f);
      await inSight(f + ' >> nth=0', 'Report a problem: the words');
      await inSight('.tsheet .sheet-actions .btn >> nth=-1', 'Report a problem: the button');
      await down();
    }
  }

  assert(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log('\nKeyboard e2e: all passed');
})().catch((e) => { console.error(e); process.exit(1); });
