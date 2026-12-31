/* The days people call by name: "New Year's Eve party at 8", "before Thanksgiving" (Dec 29). Pure. */
const p2 = (n: number) => String(n).padStart(2, "0");
const nth = (y: number, m: number, dow: number, n: number) => { const first = new Date(Date.UTC(y, m, 1)).getUTCDay(); return 1 + ((dow - first + 7) % 7) + 7 * (n - 1); };
const last = (y: number, m: number, dow: number) => { const end = new Date(Date.UTC(y, m + 1, 0)); return end.getUTCDate() - ((end.getUTCDay() - dow + 7) % 7); };
function easter(y: number): [number, number] { // the Gregorian computus
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, g = Math.floor((8 * b + 13) / 25), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  return [Math.floor(n / 31) - 1, (n % 31) + 1];
}
const DAYS: [RegExp, (y: number) => [number, number]][] = [
  [/^new\s*year'?s?\s*eve$/i, () => [11, 31]], [/^new\s*year'?s?(?:\s*day)?$/i, () => [0, 1]], [/^christmas\s*eve$/i, () => [11, 24]], [/^christmas(?:\s*day)?$/i, () => [11, 25]],
  [/^valentine'?s?(?:\s*day)?$/i, () => [1, 14]], [/^halloween$/i, () => [9, 31]], [/^(?:the\s+)?(?:4th|fourth)\s+of\s+july$|^independence\s+day$/i, () => [6, 4]], [/^veterans?'?\s*day$/i, () => [10, 11]],
  [/^thanksgiving(?:\s*day)?$/i, (y) => [10, nth(y, 10, 4, 4)]], [/^memorial\s*day$/i, (y) => [4, last(y, 4, 1)]], [/^labor\s*day$/i, (y) => [8, nth(y, 8, 1, 1)]], [/^mother'?s?\s*day$/i, (y) => [4, nth(y, 4, 0, 2)]], [/^father'?s?\s*day$/i, (y) => [5, nth(y, 5, 0, 3)]],
  [/^easter(?:\s*sunday)?$/i, easter], [/^good\s*friday$/i, (y) => { const [m, d] = easter(y), x = new Date(Date.UTC(y, m, d - 2)); return [x.getUTCMonth(), x.getUTCDate()]; }],
];
/** Every one, for a pattern: longest first. */
export const HOLIDAY = "(?:new\\s*year'?s?\\s*eve|new\\s*year'?s?\\s*day|new\\s*year'?s|christmas\\s*eve|christmas(?:\\s*day)?|valentine'?s?(?:\\s*day)?|halloween|(?:the\\s+)?(?:4th|fourth)\\s+of\\s+july|independence\\s+day|veterans?'?\\s*day|thanksgiving(?:\\s*day)?|memorial\\s*day|labor\\s*day|mother'?s?\\s*day|father'?s?\\s*day|easter(?:\\s*sunday)?|good\\s*friday)";
/** The next one, today counts: "Christmas", said December 29, is next year's. */
export function holidayOn(name: string, today: string): string | null {
  const f = DAYS.find(([re]) => re.test(name.replace(/\u2019/g, "'").replace(/\s+/g, " ").trim()))?.[1]; if (!f) return null;
  for (let y = +today.slice(0, 4); ; y++) { const [m, d] = f(y), k = `${y}-${p2(m + 1)}-${p2(d)}`; if (k >= today) return k; }
}
