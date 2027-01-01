/* For the screen tests. Choosing a day or a time the way he does (src/ui/DayPicker.tsx):
   time(p, 'Start', '19:45') · day(p, 'Which day?', '2027-01-05') · onSheet: the picker is already open.
   said(p): Perch's last answer as words (what the speaker reads). On screen a plan or a task is a card with one line under it. */
const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
async function time(p, label, hhmm, { onSheet = false } = {}) {
  if (!onSheet) { await p.locator(`button.df[aria-label^="${label}:"]`).last().click(); await p.waitForTimeout(350); }
  const [h, m] = hhmm.split(':').map(Number), h12 = ((h + 11) % 12) + 1, q = Math.floor(m / 15) * 15;
  await p.locator('[aria-label="Hour"] button', { hasText: new RegExp(`^${h12}$`) }).click();
  await p.locator('[aria-label="Minutes"] button', { hasText: `:${String(q).padStart(2, '0')}` }).click();
  await p.locator('.tp-ap [role=radio]', { hasText: h < 12 ? 'AM' : 'PM' }).click();
  for (let i = q; i < m; i += 5) await p.click('[aria-label="5 minutes later"]');
  await p.locator('.dp-set').click(); await p.waitForTimeout(350);
}
async function day(p, label, iso, { onSheet = false } = {}) {
  if (!onSheet) { await p.locator(`button.df[aria-label^="${label}:"]`).last().click(); await p.waitForTimeout(350); }
  const d = new Date(iso + 'T12:00:00Z'), name = `${DAY[d.getUTCDay()]}, ${MON[d.getUTCMonth()]} ${d.getUTCDate()}`;
  for (let i = 0; i < 24 && !(await p.locator(`.dp-d[aria-label^="${name}"]`).count()); i++) { await p.click('[aria-label="Month after"]'); await p.waitForTimeout(120); }
  await p.locator(`.dp-d[aria-label^="${name}"]`).first().click(); await p.locator('.dp-set').click(); await p.waitForTimeout(350);
}
const lastSaid = (p) => p.evaluate(() => { const all = JSON.parse(localStorage.getItem('nest:talk') || '[]'), m = all.filter((x) => x.who === 'nest').pop(); return { text: m ? m.text.trim() : '', his: all.length > 0 && all[all.length - 1].who !== 'nest' }; });
/** His words are the last thing there: the answer is still coming, so give it a moment. */
const said = async (p) => { await until(async () => { const x = await lastSaid(p); return x.text && !x.his; }, 4000); return (await lastSaid(p)).text; };
/** The last answer's cards as he sees them: "Dinner with the Harpers · Thursday, December 31 · 6–8 PM". */
const card = async (p) => (await p.locator('.tb.nest').last().locator('.tcard .tc-main').allInnerTexts()).map((x) => x.replace(/\s*\n\s*/g, ' · ')).join(' | ');
/* Today (Dec 30): what the top says, and the rows under it as he reads them: "8:00 Work · until 4:30 · leave by 7:40". */
const hero = async (p) => ({ kick: await p.locator('.hero-k').innerText({ timeout: 4000 }).catch(() => ''), title: await p.locator('.hero h2').innerText(), sub: (await p.locator('.hero-p').count()) ? await p.locator('.hero-p').first().innerText() : '' });
const rows = (p, root = '#root') => p.evaluate((sel) => [...document.querySelector(sel).querySelectorAll(sel === '#root' ? '.scroller .drs:not(.tmrw .drs) .dr' : '.dr')].filter((d) => sel !== '#root' || !d.closest('.tmrw')).map((d) => [d.querySelector('.dr-t')?.textContent, [d.querySelector('b')?.textContent, d.querySelector('small')?.textContent].filter(Boolean).join(' · ')].filter(Boolean).join(' ')), root);
const row = (p, text) => p.locator('.scroller .dr', { hasText: text }).first();
/** The lines that need him show one at a time (Dec 30): all of them, please. */
const allStrips = async (p) => { if (await p.locator('.strips-more').count()) { await p.locator('.strips-more').click(); await p.waitForTimeout(250); } };
/** Wait for the thing itself (a slow machine needs longer than a fixed pause), then look. */
const until = async (f, ms = 6000) => { const end = Date.now() + ms; for (;;) { const v = await Promise.resolve().then(f).catch(() => false); if (v || Date.now() > end) return v; await new Promise((r) => setTimeout(r, 80)); } };
module.exports = { time, day, said, card, hero, rows, row, allStrips, until };
