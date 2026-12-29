/* Scheduling first (Dec 9): Money and groceries wait until he brings them back in Settings → Coming later.
   Claude's grocery items go to Trash once (his own stay).
   Run:  npx vite build --mode e2e --outDir <dir> && npx vite preview --outDir <dir> --port 4181 &
         URL=http://localhost:4181/ node tests/e2e/focus.e2e.cjs */
const { chromium } = require('playwright');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const SHOTS = process.env.SHOTS;
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
  const p = await ctx.newPage();
  await p.clock.install({ time: new Date('2026-12-16T18:00:00Z') }); // a Wednesday, 10 AM Pacific: Head is open (not its night screen)
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(process.env.URL || 'http://localhost:4181/'); await p.waitForTimeout(1200);

  // The side panel's places: Today · Head. No Money, and Body waits under Extras (Dec 13 cut pass).
  const tabs = await p.locator('.side-nav[aria-label="Places"] .side-w').allInnerTexts();
  assert(tabs.join('|') === 'Today|Head', 'places while Money waits: ' + tabs.join(' · '));

  // Head: start fresh (makes the usual lists, Errands & Groceries among them).
  await p.click('[aria-label="Open menu"]'); await p.click('.side-nav >> text=Head'); await p.waitForTimeout(300);
  await p.click('button >> text=Start fresh'); await p.waitForTimeout(500);
  await p.click('.hnav .hn:last-child'); await p.waitForTimeout(250);
  assert(await p.locator('.menu >> text=Groceries').count() === 0, 'More has no Groceries while they wait');
  await p.keyboard.press('Escape'); await p.mouse.click(195, 30); await p.waitForTimeout(250);

  // Claude's evening run had added Milk and Eggs; Diapers is his own.
  await p.evaluate(async () => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open('bird-nest'); r.onsuccess = () => res(r.result); r.onerror = rej; });
    const all = (s) => new Promise((res) => { const q = db.transaction(s).objectStore(s).getAll(); q.onsuccess = () => res(q.result); });
    const put = (s, row) => new Promise((res, rej) => { const tx = db.transaction(s, 'readwrite'); tx.objectStore(s).put(row); tx.oncomplete = res; tx.onerror = rej; });
    const area = (await all('areas')).find((a) => a.listMode === 'groceries');
    const now = Date.now(), iso = new Date().toISOString();
    const T = (id, title, cat) => ({ id, title, notes: '', status: 'open', when: null, due: null, time: null, tod: null, est: null, areaId: area.id, projectId: null, sectionId: null,
      contexts: [], checklist: [], someday: false, important: false, waiting: null, repeat: null, grocery: { cat, store: null }, order: now, createdAt: now, history: [], updated_at: iso });
    await put('tasks', T('g-milk', 'Milk · 1 gal', 'dairy'));
    await put('tasks', T('g-eggs', 'Eggs · 2 dozen', 'dairy'));
    await put('tasks', T('g-diapers', 'Diapers', 'baby'));
    await put('proposals', { id: 'pg1', kind: 'grocery', payload: { items: [{ name: 'Milk', amt: '1 gal' }, { name: 'Eggs', amt: '2 dozen' }] }, reason: null, status: 'applied', needs_google: false, created_at: iso, updated_at: iso, day_key: iso.slice(0, 10) });
    localStorage.removeItem('nest:claude-groceries-cleared');
  });
  await p.reload(); await p.waitForTimeout(4800);
  const left = await p.evaluate(async () => {
    const db = await new Promise((res) => { const r = indexedDB.open('bird-nest'); r.onsuccess = () => res(r.result); });
    return await new Promise((res) => { const q = db.transaction('tasks').objectStore('tasks').getAll(); q.onsuccess = () => res(q.result.filter((t) => t.grocery && t.status === 'open').map((t) => t.title)); });
  });
  assert(left.join('|') === 'Diapers', "Claude's grocery items went to Trash, his own stayed: " + left.join(', '));
  assert(/2 grocery items Claude added are in Trash/.test(await p.locator('.toast').innerText().catch(() => '')), 'and Nest says so, with Undo');
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/focus-toast.png` });

  // Settings → Coming later brings them back.
  await p.click('[aria-label="Open menu"]'); await p.click('.side-nav >> text=Settings'); await p.waitForTimeout(400);
  const card = p.locator('.card', { hasText: 'Scheduling first' });
  await card.scrollIntoViewIfNeeded();
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/focus-settings.png` });
  assert(await p.locator('.lbl >> text=Bank').count() === 0, 'no Bank card while Money waits');
  await card.locator('.kv', { hasText: 'Groceries' }).locator('input').click(); await p.waitForTimeout(200);
  await card.locator('.kv', { hasText: 'Money' }).locator('input').click(); await p.waitForTimeout(300);
  const tabs2 = await p.locator('.side-nav[aria-label="Places"] .side-w').allInnerTexts();
  assert(tabs2.join('|') === 'Today|Head|Money', 'Money back on: its place returns (' + tabs2.join(' · ') + ')');
  await p.click('[aria-label="Open menu"]'); await p.click('.side-nav >> text=Head'); await p.waitForTimeout(300);
  await p.click('.hnav .hn:last-child'); await p.waitForTimeout(250);
  assert(await p.locator('.menu >> text=Groceries').count() === 1, 'Groceries back on: in More again');
  await p.reload(); await p.waitForTimeout(800);
  assert((await p.locator('.side-nav[aria-label="Places"] .side-w').allInnerTexts()).includes('Money'), 'the choice is remembered');
  assert(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await b.close();
  console.log('Focus e2e: all passed');
})().catch((e) => { console.error(e); process.exit(1); });
