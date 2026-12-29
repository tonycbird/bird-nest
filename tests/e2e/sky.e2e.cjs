/* The Morning's sunrise wears today's weather (Dec 26, his words: "I want the image of the sun rising to imitate the
   weather for that day"). Each kind of day, faked: the picture and the word on the weather card always agree; the sun
   shows as much as the day does; the picture stays inside its frame; no weather = the plain sunrise; reduced motion = still.
   Run:  npx vite build --mode e2e --outDir <dir> && npx vite preview --outDir <dir> --port 4181 &
         URL=http://localhost:4181/ node tests/e2e/sky.e2e.cjs   (THEME=light|dark, SHOTS=<dir> for pictures) */
const { chromium } = require('playwright');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('✓', m); };
const SHOTS = process.env.SHOTS, THEME = process.env.THEME || 'dark', URL0 = process.env.URL || 'http://localhost:4181/';
const DAY = '2026-12-26', NEXT = '2026-12-27';
/** A day: the day's code, the code of its daylight hours (or a list, by hour from 7 to 16), high, low, snow. */
function wx(code, hours, hi = 41, lo = 33, snow = 0) {
  const at = (h) => (Array.isArray(hours) ? (hours[h - 7] ?? hours[hours.length - 1]) : hours);
  const hourly = { time: [], temperature_2m: [], weather_code: [], precipitation_probability: [], snowfall: [] };
  for (const d of [DAY, NEXT]) for (let h = 0; h < 24; h++) { hourly.time.push(`${d}T${String(h).padStart(2, '0')}:00`); hourly.temperature_2m.push(hi); hourly.weather_code.push(at(h)); hourly.precipitation_probability.push(0); hourly.snowfall.push(0); }
  return { daily: { time: [DAY, NEXT], weather_code: [code, 3], temperature_2m_max: [hi, 40], temperature_2m_min: [lo, 30], precipitation_probability_max: [0, 0], snowfall_sum: [snow, 0], sunrise: [`${DAY}T07:38`, `${NEXT}T07:38`], sunset: [`${DAY}T16:03`, `${NEXT}T16:04`] }, hourly };
}
const DAYS = [
  ['clear', wx(0, 0), 'clear', 'full', /Clear/],
  ['clear-cold', wx(0, 0, 24, 8), 'clear', 'full', /Clear/, 'sk-cold'],
  ['clear-hot', wx(0, 0, 95, 61), 'clear', 'full', /Clear/, 'sk-hot'],
  ['partly', wx(2, 2), 'partly', 'some', /Partly cloudy/],
  ['cloudy', wx(3, 3), 'cloud', 'faint', /Cloudy/],
  ['fog', wx(45, 45), 'fog', 'faint', /Fog/],
  ['drizzle', wx(53, 53), 'drizzle', 'none', /Drizzle/],
  ['rain', wx(63, 63), 'rain', 'none', /Rain/],
  ['downpour', wx(65, 65), 'rain', 'none', /Rain/],
  ['shower', wx(61, [1, 1, 1, 61, 2, 1, 1, 0, 0, 0]), 'rain', 'some', /Rain/],
  ['freezing-rain', wx(66, 66, 32, 27), 'ice', 'none', /Freezing rain/],
  ['snow', wx(73, 73, 30, 22, 1.2), 'snow', 'none', /Snow/],
  ['big-snow', wx(75, 75, 28, 19, 6), 'snow', 'none', /Snow/],
  ['storms', wx(95, 95, 78, 55), 'storm', 'none', /Storms/],
  ['no-weather', null, 'plain', 'some', null],
];
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  for (const [name, w, kind, sun, word, feel] of DAYS) {
    const still = name === 'rain' && !SHOTS;
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block', timezoneId: 'America/Los_Angeles', reducedMotion: still ? 'reduce' : 'no-preference' });
    await ctx.addInitScript((t) => { try { localStorage.setItem('nest:theme-mode', t); } catch (e) {} }, THEME);
    await ctx.route('https://api.open-meteo.com/**', (r) => (w ? r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(w) }) : r.fulfill({ status: 503, body: '' })));
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-26T12:31:00Z')); // Saturday 4:31 AM Pacific (animations still run)
    await p.goto(URL0 + '?open=morning'); await p.waitForSelector('.mo-sky'); await p.waitForTimeout(SHOTS ? 2600 : 700);
    const sky = p.locator('.mo-sky');
    const cls = await sky.getAttribute('class');
    assert(await sky.getAttribute('data-sky') === kind && cls.includes(`sk-sun-${sun}`) && (!feel || cls.includes(feel)), `${name}: ${kind}, sun ${sun}${feel ? ', ' + feel : ''}`);
    if (word) assert(word.test(await p.locator('.mo-wx').innerText()), `${name}: the card says the same: ${word.source}`);
    else assert(await p.locator('.mo-wx').count() === 0, 'no weather: the plain sunrise and no card');
    const box = await sky.boundingBox();
    assert(box.height > 150 && box.height < 200 && box.width < 390 && await p.evaluate(() => document.querySelector('.flow-body').scrollWidth <= document.querySelector('.flow-body').clientWidth), `${name}: inside its frame (${Math.round(box.width)}×${Math.round(box.height)})`);
    if (still) assert(await p.evaluate(() => document.querySelector('.mo-sky').getAnimations({ subtree: true }).length) === 0, 'reduced motion: a still picture');
    assert(errs.length === 0, `${name}: no page errors ${errs.join(' | ')}`);
    if (SHOTS) { await sky.screenshot({ path: `${SHOTS}/sky-${name}-${THEME}.png` }); if (['snow', 'clear', 'shower'].includes(name)) await p.screenshot({ path: `${SHOTS}/page-${name}-${THEME}.png` }); }
    await ctx.close();
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
