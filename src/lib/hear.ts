/* Hearing him (Dec 29). His words, out loud: "Hey tomorrow I have a meeting at 6:30 in the morning with TJ at Union coffee."
   Perch put it at 6:30 PM and called it "Hey I have a meeting in the morning with TJ".
   Everything that reads what he says used to look for typed-style words ("tomorrow 6:30am"). So this comes first: it turns
   the way people talk into that one plain style, and everything after it reads the same clean words.
     "at half past six in the morning"         → "at 6:30 AM"
     "tomorrow morning I'm meeting TJ at 630"   → "tomorrow I'm meeting TJ at 6:30 AM"
     "a week from Friday", "on the fifth"       → "January 8", "on the 5th"
     "Friday, no wait, Saturday"                → "Saturday"
   It never guesses: AM or PM is only written when he said it. Pure, so it's easy to test. */
import { addDays } from "./time";
import { dowOf } from "./week";
import { HOLIDAY, holidayOn } from "./holidays";
import { isVerb } from "./verbs";

/* ---------- number words ---------- */
const ONES: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
const TEENS: Record<string, number> = { ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50 };
const HW = "(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)"; // an hour, in words
const ONE = "(?:one|two|three|four|five|six|seven|eight|nine)";
const MW = `(?:(?:oh|o|zero)[ -]${ONE}|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|(?:twenty|thirty|forty|fifty)(?:[ -]${ONE})?)`; // minutes, in words
/** "six" → 6, "forty five" → 45, "oh five" → 5, "12" → 12. */
export function numOf(w: string): number {
  const s = w.toLowerCase().replace(/-/g, " ").trim();
  if (/^\d+$/.test(s)) return +s;
  if (s in ONES) return ONES[s];
  if (s in TEENS) return TEENS[s];
  const [a, b] = s.split(" ");
  if (/^(?:oh|o|zero)$/.test(a) && b) return ONES[b] ?? NaN;
  return a in TENS ? TENS[a] + (b ? ONES[b] ?? NaN : 0) : NaN;
}
const ORDINALS: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17, eighteenth: 18, nineteenth: 19, twentieth: 20, thirtieth: 30 };
const ORD = `(?:(?:twenty|thirty)[ -](?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)|${Object.keys(ORDINALS).join("|")})`;
function ordOf(w: string): number { const s = w.toLowerCase().replace(/-/g, " "); const [a, b] = s.split(" "); return b ? TENS[a] + ORDINALS[b] : ORDINALS[s]; }
const nth = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;

/* ---------- days ---------- */
const WD = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const DAY = "(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tues?|weds?|thurs?|thur|fri|sat)";
const FULLDAY = "(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)";
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MON = "(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)";
const wd = (w: string) => WD.findIndex((d) => d.startsWith(w.toLowerCase().slice(0, 3)));
const mon = (w: string) => MONTHS.findIndex((m) => m.startsWith(w.toLowerCase().slice(0, 3)));
const capW = (w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
/** "2027-01-08" → "January 8", which every reader here understands. */
const sayDay = (d: string) => `${capW(MONTHS[+d.slice(5, 7) - 1])} ${+d.slice(8)}`;
const nextWd = (from: string, d: number) => addDays(from, (d - dowOf(from) + 7) % 7);
const COUNT: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, "a couple": 2, "a couple of": 2 };
const CNT = "(?:\\d{1,2}|a couple of|a couple|an?|one|two|three|four|five|six|seven|eight|nine|ten)";
const cnt = (w: string) => (/^\d/.test(w) ? +w : COUNT[w.toLowerCase()] ?? NaN);

/** Is January 5 (the next one) a Tuesday? */
function onThat(d: string, mo: number, n: number, today: string): boolean {
  const y = +today.slice(0, 4), key = (yr: number) => `${yr}-${String(mo + 1).padStart(2, "0")}-${String(n).padStart(2, "0")}`;
  return dowOf(key(y) < today ? key(y + 1) : key(y)) === wd(d);
}
/** Spoken dates → ones the rest of Perch reads. */
function days(t: string, today: string): string {
  return t
    // "on the first of every month" → "every month on the 1st" (the first of the month, once, is just "the 1st")
    .replace(new RegExp(`\\b(?:on\\s+)?the\\s+(${ORD}|\\d{1,2}(?:st|nd|rd|th))\\s+(?:day\\s+)?of\\s+(?:every|each)\\s+month\\b`, "gi"), (m, n: string) => { const d = /^\d/.test(n) ? parseInt(n, 10) : ordOf(n); return d >= 1 && d <= 31 ? `every month on the ${nth(d)}` : m; })
    .replace(new RegExp(`\\b(every|each)\\s+month\\s+on\\s+the\\s+(${ORD})\\b`, "gi"), (_m, e: string, n: string) => `${e} month on the ${nth(ordOf(n))}`)
    // "Tuesday January fifth", "January 5th", "the fifth of January" → "January 5"
    .replace(new RegExp(`\\b(?:on\\s+)?(?:the\\s+)?(${ORD}|\\d{1,2}(?:st|nd|rd|th)?)\\s+(?:day\\s+)?of\\s+(${MON})\\b`, "gi"), (m, n: string, mo: string) => { const d = /^\d/.test(n) ? parseInt(n, 10) : ordOf(n); return d >= 1 && d <= 31 ? `${capW(MONTHS[mon(mo)])} ${d}` : m; })
    .replace(new RegExp(`\\b(${MON})\\.?\\s+(?:the\\s+)?(${ORD})\\b(?!\\s+(?:time|thing|floor|street|avenue|ave)\\b)`, "gi"), (_m, mo: string, n: string) => `${mo} ${ordOf(n)}`)
    .replace(new RegExp(`\\b(${MON})\\.?\\s+the\\s+(\\d{1,2})(?:st|nd|rd|th)\\b`, "gi"), "$1 $2")
    // The weekday said along with its date: the date is enough ("Tuesday, January 5th", "Friday the 8th").
    .replace(new RegExp(`\\b(?:on\\s+|this\\s+|next\\s+)?(${FULLDAY}),?\\s+(?=(on\\s+)?(${MON})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b)`, "gi"), (m, d: string, on: string | undefined, mo: string, n: string) => (on && !onThat(d, mon(mo), +n, today) ? m : "")) // "mow it on Thursday, on January 5th the baby has…" is two days
    .replace(new RegExp(`\\b(on\\s+|this\\s+|next\\s+)?(${FULLDAY}),?\\s+the\\s+(${ORD}|\\d{1,2}(?:st|nd|rd|th))\\b`, "gi"), (m, _p: string | undefined, _d: string, n: string) => { const d = /^\d/.test(n) ? parseInt(n, 10) : ordOf(n); return d >= 1 && d <= 31 ? `on the ${nth(d)}` : m; })
    // "on the fifth" (never "on the first floor", "the second thing")
    .replace(new RegExp(`\\b(on|by|before|until|till|for|due|and)\\s+the\\s+(${ORD})\\b(?=\\s*(?:$|[,.;!?]|\\b(?:at|on|over|with|in|from|for|to|and|we|i|i'm|i've|i'll|we're|we've|we'll|the|abby|he|she|they|you|there|there's|because|so|is|around|by|of|until|if|but|or|then|that|my|our|can|could|put|add|set|schedule|book|make|remind|let's|abby|meeting|coffee|lunch|dinner|breakfast|dentist|doctor|haircut|bible|small|youth|staff|bright|early|first|morning|afternoon|evening|night|\\d)\\b))`, "gi"), (_m, p: string, n: string) => `${p} the ${nth(ordOf(n))}`)
    // "this coming Friday", "Friday coming up" → "this Friday"
    .replace(new RegExp(`\\b(?:(?:on\\s+)?(?:this|the)\\s+(?:up)?coming|(?:on|for|by|until)\\s+coming|(?:on\\s+)?upcoming)\\s+(${FULLDAY})\\b|^coming\\s+(${FULLDAY})\\b`, "gi"), (_m, a?: string, b?: string) => `this ${a ?? b}`) // never "Dave is coming Thursday"
    .replace(new RegExp(`\\b(?:on\\s+|this\\s+)?(${FULLDAY})\\s+coming\\s+up\\b`, "gi"), "this $1")
    // "a week from Friday", "two weeks from tomorrow", "the day after tomorrow", "in 3 days"
    .replace(new RegExp(`\\b(${CNT})\\s+weeks?\\s+from\\s+(?:this\\s+|next\\s+|on\\s+)?(today|tomorrow|now|${FULLDAY})\\b`, "gi"), (m, n: string, d: string) => { const k = cnt(n); if (!k) return m; const from = /^(?:today|now)$/i.test(d) ? today : /^tom/i.test(d) ? addDays(today, 1) : nextWd(today, wd(d)); return sayDay(addDays(from, 7 * k)); })
    .replace(/\b(?:on\s+)?(?:the\s+)?day\s+after\s+(?:tomorrow|tmrw)\b/gi, () => sayDay(addDays(today, 2)))
    .replace(new RegExp(`\\bin\\s+(?:about\\s+)?(${CNT})\\s+(days?|weeks?)\\b(?!\\s+(?:ago|old))`, "gi"), (m, n: string, u: string) => { const k = cnt(n); return k ? sayDay(addDays(today, /^w/i.test(u) ? 7 * k : k)) : m; })
    .replace(new RegExp(`\\b(${CNT})\\s+days\\s+from\\s+(?:now|today)\\b`, "gi"), (m, n: string) => { const k = cnt(n); return k ? sayDay(addDays(today, k)) : m; })
    // "the second weekend of April"
    .replace(new RegExp(`\\b(?:on\\s+)?(?:the\\s+)?(first|second|third|fourth|last)\\s+(weekend|${FULLDAY})\\s+(?:of|in)\\s+(${MON})\\b`, "gi"), (m, n: string, w: string, mo: string) => { const k = mon(mo), y = +today.slice(0, 4) + (k < +today.slice(5, 7) - 1 ? 1 : 0), dow = /weekend/i.test(w) ? 6 : wd(w), first = `${y}-${String(k + 1).padStart(2, "0")}-01`, d1 = nextWd(first, dow), i = ["first", "second", "third", "fourth"].indexOf(n.toLowerCase()); let d = addDays(d1, 7 * Math.max(0, i)); if (i < 0) while (addDays(d, 7).slice(5, 7) === first.slice(5, 7)) d = addDays(d, 7); return d.slice(5, 7) === first.slice(5, 7) ? sayDay(d) : m; })
    // "this week on Thursday", "Thursday of this week"
    .replace(new RegExp(`\\bthis\\s+week,?\\s+(?:on\\s+)?(${FULLDAY})\\b|\\b(?:on\\s+)?(${FULLDAY})\\s+(?:of\\s+)?this\\s+week\\b`, "gi"), (_m, a?: string, b?: string) => `on ${a ?? b}`)
    // "Tuesday of next week", "next week on Tuesday", "Friday after next"
    .replace(new RegExp(`\\b(?:on\\s+)?(${FULLDAY})\\s+(?:of\\s+)?next\\s+week\\b|\\bnext\\s+week,?\\s+(?:on\\s+)?(${FULLDAY})\\b`, "gi"), (_m, a?: string, b?: string) => `next ${a ?? b}`)
    .replace(new RegExp(`\\b(?:the\\s+)?(${FULLDAY})\\s+after\\s+next\\b`, "gi"), (_m, d: string) => sayDay(addDays(nextWd(today, wd(d)), 7)))
    .replace(/\b(?:tmrw|tmr|tmw|tomorow|tommorow|tommorrow)\b/gi, "tomorrow")
    // "at 5 on New Year's Day", "before Thanksgiving": the date. "The New Year's Eve party" keeps its name (when.ts knows its day).
    .replace(new RegExp(`\\b(on|by|before|until|till|after|due)\\s+(${HOLIDAY})(?!\\s+(?:eve|day|party|dinner|lunch|breakfast|service|play|program|tree|lights?|cards?|gifts?|presents?|shopping|list|dance|event|potluck|concert|parade))\\b`, "gi"), (m, p: string, h: string) => { const d = holidayOn(h, today); return d ? `${p} ${sayDay(d)}` : m; });
}

/** "Every other Friday", "every mon wed fri", "once a month", "the first Tuesday of every month": how often, the way the rest of Perch reads it. */
const FULL = (w: string) => capW(WD[wd(w)]);
function often(t: string): string {
  if (!/\b(?:every|each|once|quarterly|biweekly|bi-weekly)\b/i.test(t)) return t;
  return t
    .replace(new RegExp(`\\b(?:on\\s+)?the\\s+(first|second|third|fourth|last|1st|2nd|3rd|4th)\\s+(${DAY})\\s+(?:of|in)\\s+(?:every|each|the)\\s+month\\b`, "gi"), (_m, n: string, d: string) => `every ${{ "1st": "first", "2nd": "second", "3rd": "third", "4th": "fourth" }[n.toLowerCase()] ?? n.toLowerCase()} ${FULL(d)}`)
    .replace(/\b(?:on\s+)?the\s+last\s+day\s+of\s+(?:every|each)\s+month\b/gi, "every month on the last day")
    .replace(new RegExp(`\\b(?:every|each)\\s+(?:other|second)\\s+(${DAY})\\b`, "gi"), (_m, d: string) => `every 2 weeks on ${FULL(d)}`)
    .replace(new RegExp(`\\b(every|each)\\s+(${DAY}(?:(?:\\s*,\\s*(?:and\\s+)?|\\s+and\\s+|\\s*&\\s*|\\s+)${DAY})+)\\b`, "gi"), (_m, e: string, ds: string) => { const xs = [...ds.matchAll(new RegExp(`\\b${DAY}\\b`, "gi"))].map((x) => FULL(x[0])); return `${e} ${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`; })
    .replace(/\bonce\s+(?:a|every|per)\s+(day|week|month|year)\b/gi, "every $1").replace(/\b(?:quarterly|every\s+quarter|once\s+a\s+quarter)\b/gi, "every 3 months").replace(/\b(?:bi-?weekly|every\s+two\s+weeks)\b/gi, "every 2 weeks")
    .replace(new RegExp(`\\b(every|each)\\s+(${FULLDAY})\\s+(morning|afternoon|evening|night)\\b(?!\\s+(?:service|meeting|routine|prayer))`, "gi"), (_m, e: string, d: string, p: string) => `${e} ${d} ${/night/i.test(p) ? "at night" : `in the ${p.toLowerCase()}`}`);
}

/* ---------- clock times ---------- */
/* What people go straight on to: "at seven coffee with Chris". */
const EV = "coffee|java|lunch|dinner|breakfast|brunch|supper|drinks|dessert|meeting|meet|dentist|doctor|dr|haircut|bible|small|youth|staff|church|practice|rehearsal|appointment|interview|date|gym|family|birthday|safety|elder|elders|call|game|movie|class";
/* What can follow a time. Anything else ("at one point", "around seven people") and it isn't one. */
const AFTER = `(?=\\s*(?:$|[,.;:!?)\\n]|(?:a\\.?\\s?m|p\\.?\\s?m)\\b|-?\\s?ish\\b|\\b(?:in|at|on|with|for|to|till|til|until|and|or|but|so|from|tomorrow|today|tonight|this|next|sharp|we|i|i'm|i've|i'll|we're|we'll|he|she|they|the|my|our|because|over|is|then|if|when|there|there's|before|after|by|instead|again|every|please|thanks|thank|no|wait|actually|sorry|or so|maybe|early|bright|can|could|would|will|let's|let|put|add|set|schedule|book|make|remind|remember|block|move|cancel|call|text|email|it's|that|that's|where|which|who|you|they're|he's|she's|abby|also|starting|starts|just|not|a|an|some|another|${EV}|${DAY}|${MON})\\b))`;
const PREP = "(?:at|by|around|about|until|till|til|from|before|after|like|@|between|to)";
const NOTCLOCK = /\b(?:room|chapter|verse|verses|psalm|page|pages|number|unit|apartment|apt|suite|aisle|lot|route|highway|hwy|code|combo|combination|extension|ext|size|model|step|item|option|gate|channel|exit|building|bldg|locker|table|seat|row|version|grade|section|phase|zone|breaker)\s+$|[$#/]\s?$/i;
/** The books of the Bible: "John 3:16" is a verse, "Monday 6:30" isn't. */
export const BOOKS = "(?:genesis|exodus|leviticus|numbers|deuteronomy|joshua|judges|ruth|samuel|kings|chronicles|ezra|nehemiah|esther|job|psalms?|proverbs|ecclesiastes|solomon|songs|isaiah|jeremiah|lamentations|ezekiel|daniel|hosea|joel|amos|obadiah|jonah|micah|nahum|habakkuk|zephaniah|haggai|zechariah|malachi|matthew|mark|luke|john|acts|romans|corinthians|galatians|ephesians|philippians|colossians|thessalonians|timothy|titus|philemon|hebrews|james|peter|jude|revelation)";
const BOOK = new RegExp(`\\b${BOOKS}\\s+$`, "i");
const STREET = /^\s+(?:[NSEW]\.?\s+|north\s+|south\s+|east\s+|west\s+)?[A-Z0-9][\w.]*\s+(?:[A-Z][\w.]*\s+)?(?:st|street|ave|avenue|rd|road|dr|drive|ln|lane|blvd|boulevard|way|ct|court|hwy|highway|loop|place|pl|circle)\b/i;
/* "Breakfast tomorrow 630": right after a day, it's a time too. */
const DAYBEFORE = new RegExp(`\\b(?:tomorrow|today|tonight|${DAY}|morning|afternoon|evening|${MON}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?)[, ]+$`, "i");
/* "At 630 coffee with TJ": said with its minutes after "at", it's a time, unless what follows says it counts something. */
const AT = /\b(?:at|@|around|by)\s+(?:(?:like|about|around|maybe|exactly|roughly)\s+)?$/i;
const UNITS = /^\s*(?:%|percent|dollars?|bucks|cents?|people|kids|guys|pounds?|lbs?|feet|foot|ft|inch(?:es)?|x\b|by\b|miles?|mph|psi|degrees?|gallons?|gigs?|megs?|more|hundred|thousand|volts?|amps?|watts?|sq|square|each|per|an?\s+(?:hour|month|piece|day|week|year|night)|[-/]\s?\d)/i;
/* "Okay so on January 5th at…": nothing said yet but when. */
const JUST_WHEN = new RegExp(`^(?:\\d{1,2}(?:st|nd|rd|th)\\b|[\\s,.\\d:]|\\b(?:let'?s see|let me see|let me think|well|hey|hi|okay|ok|so|oh|um|uh|and|also|then|alright|perch|yeah|just|real quick|you know|i forgot|i just remembered|before i forget|on|at|in|by|around|about|like|the|of|this|next|coming|upcoming|day|after|a|an|week|weeks|days|from|early|morning|afternoon|evening|night|st|nd|rd|th|half|quarter|past|to|till|tomorrow|today|tonight|${ORD}|${HW}|${MW}|${DAY}|${MON}|couple)\\b)*$`, "i");
/* The words a new sentence starts with. */
const STARTS = /^(?:I|I'm|I've|I'll|We|We're|We've|We'll|Then|Also|And|Oh|Okay|So|The|My|Our|There|There's|It|It's|He|She|They|Don't|Remember|Remind|Maybe|Plus|After|Next|Need|Gotta)[,.]?$/;
const two = (n: number) => String(n).padStart(2, "0");
const clk = (h: number, m: number) => (m ? `${h}:${two(m)}` : String(h));

/** Spoken clock times → "6:30", "7". AM and PM come after. */
function clocks(t: string, whole = true): string {
  const skip = (at: number, whole: string) => NOTCLOCK.test(whole.slice(0, at)) || BOOK.test(whole.slice(0, at));
  let s = t
    // a.m. / p.m. every way a phone writes it → " AM", " PM"
    .replace(new RegExp(`(\\d|\\b${HW}|\\b${MW}|o'?clock)\\s*(a|p)(?:\\.\\s?m\\b(\\.)?|\\s?m\\b)(?![a-z])(?=(?:\\s+(\\S+))?)`, "gi"), (_m, n: string, x: string, dot: string | undefined, next: string | undefined, at: number, all: string) => `${n} ${x.toUpperCase()}M${dot && next && /^[A-Z]/.test(next) && (STARTS.test(next) || isVerb(next)) && (whole || !/^I(?:'|$)/.test(next)) && !JUST_WHEN.test(all.slice(0, at).split(/[.;!?\n]\s|,\s+|\s(?:and|then|also|plus|oh)\s/i).pop() ?? "") ? "." : ""}`) // "…6:30 a.m. Call Dave": the dot ended a sentence, too
    .replace(/\bin the (AM|PM|a\.m\.|p\.m\.)(?![a-z])/gi, (_m, x: string) => (/^a/i.test(x) ? "in the morning" : "in the evening"))
    .replace(/\b(?:12|twelve)\s*(?:o'?clock\s+)?noon\b|\bnoon ?time\b|\bmid-?day\b/gi, "noon").replace(/\b(?:12|twelve)\s*(?:o'?clock\s+)?midnight\b/gi, "midnight")
    .replace(/\b(?:12|twelve)\s+PM\b/g, "noon").replace(/\b12 AM\b/g, "midnight")
    // "half past six", "quarter to 7", "a quarter after three"
    .replace(new RegExp(`\\bhalf\\s+past\\s+(${HW}|1[0-2]|[1-9])\\b`, "gi"), (_m, h: string) => `${numOf(h)}:30`)
    .replace(new RegExp(`\\b(?:a\\s+)?quarter\\s+(past|after|to|till|til|until|of|before)\\s+(${HW}|1[0-2]|[1-9])\\b(?!:)`, "gi"), (_m, w: string, h: string) => { const n = numOf(h); return /past|after/i.test(w) ? `${n}:15` : `${n === 1 ? 12 : n - 1}:45`; })
    // "at ten to seven", "around 5 till 8", "at twenty after four" (only after at/around: "ten to seven" alone is a shift)
    .replace(new RegExp(`\\b(at|around|about|by|until|till)\\s+(five|ten|twenty|twenty[ -]five|5|10|20|25)\\s+(?:minutes?\\s+)?(to|till|til|of|before|after|past)\\s+(${HW}|1[0-2]|[1-9])\\b(?!:)${AFTER}`, "gi"), (_m, p: string, mi: string, w: string, h: string) => { const n = numOf(h), k = numOf(mi); return `${p} ${/past|after/i.test(w) ? clk(n, k) : clk(n === 1 ? 12 : n - 1, 60 - k)}`; });
  // "six thirty", "6 thirty", "six oh five"
  s = s.replace(new RegExp(`\\b(${HW}|1[0-2]|[1-9])[ -](${MW})\\b`, "gi"), (m, h: string, mi: string, at: number, whole: string) => {
    const before = whole.slice(0, at), after = whole.slice(at + m.length), mins = numOf(mi), hr = numOf(h);
    if (!(mins >= 0 && mins < 60) || skip(at, whole) || /^\s*(?:%|percent|dollars?|bucks|cents?|people|pounds?|lbs?|feet|foot|inch|x|by|miles?|gallons?|more|hundred|thousand|or so people)\b/i.test(after)) return m;
    const led = new RegExp(`\\b${PREP}\\s+$`, "i").test(before), ends = new RegExp(`^${AFTER}`, "i").test(after) || /^\s*(?:AM|PM)\b/.test(after) || ((AT.test(before) || DAYBEFORE.test(before)) && !UNITS.test(after));
    return (led || DAYBEFORE.test(before)) && ends || ends && /^(?:fifteen|thirty|forty[ -]five|oh)/i.test(mi) ? clk(hr, mins) === String(hr) ? `${hr}` : `${hr}:${two(mins)}` : m;
  });
  // "6 30", "630", "1130" after at/around, or before AM/PM or a part of the day
  const PARTAHEAD = `(?=\\s*(?:AM|PM)\\b|\\s+(?:in the (?:early |late )?(?:morning|afternoon|evening)|at night|tonight|(?:tomorrow|${DAY})\\s+(?:morning|afternoon|evening|night)|this (?:morning|afternoon|evening)))`;
  s = s.replace(new RegExp(`\\b(1[0-2]|[1-9])[ ]([0-5]\\d)\\b(?![:/\\d])`, "g"), (m, h: string, mi: string, at: number, whole: string) => {
    const before = whole.slice(0, at), after = whole.slice(at + m.length);
    if (skip(at, whole) || STREET.test(after)) return m;
    return (new RegExp(`\\b${PREP}\\s+$`, "i").test(before) && new RegExp(`^${AFTER}`, "i").test(after)) || ((AT.test(before) || (DAYBEFORE.test(before) && new RegExp(`^${AFTER}`, "i").test(after))) && !UNITS.test(after)) || new RegExp(`^${PARTAHEAD}`, "i").test(after) ? `${h}:${mi}` : m;
  });
  s = s.replace(/\b(1[0-2]|[1-9])([0-5]\d)\b(?![:/\d%])/g, (m, h: string, mi: string, at: number, whole: string) => {
    const before = whole.slice(0, at), after = whole.slice(at + m.length);
    if (skip(at, whole) || STREET.test(after) || /[\d:.$,-]$/.test(before) || new RegExp(`\\b${MON}\\.?\\s+$`, "i").test(before)) return m;
    if (+mi % 5 && !new RegExp(`^${PARTAHEAD}`, "i").test(after)) return m; // "I weighed in at 201": nobody meets at 2:01
    const led = /\b(?:at|by|around|until|till|til|from|before|after|like|@)\s+$/i.test(before);
    return (led && new RegExp(`^${AFTER}`, "i").test(after)) || ((AT.test(before) || (DAYBEFORE.test(before) && new RegExp(`^${AFTER}`, "i").test(after))) && !UNITS.test(after)) || new RegExp(`^${PARTAHEAD}`, "i").test(after) ? `${h}:${mi}` : m;
  });
  // "at 1830", "1500 hours": the 24-hour way
  s = s.replace(/\b(at|by|around|until|from|to)\s+(1[3-9]|2[0-3])([0-5]\d)(?:\s+hours)?\b(?![:/\d])/gi, (_m, p: string, h: string, mi: string) => `${p} ${clk(+h - 12, +mi)} PM`);
  // Hour words: "at six", "by five", "from nine to five", "seven o'clock", "seven in the morning"
  s = s.replace(new RegExp(`\\b(${HW}|1[0-2]|[1-9])(?::([0-5]\\d))?[ -]?o'?\\s?clock\\b`, "gi"), (m, h: string, mi: string | undefined, at: number, whole: string) => {
    const n = numOf(h), before = whole.slice(0, at);
    if (/\b(?:my|the|that|our|your|this)\s+$/i.test(before)) return `${n}${mi ? ":" + mi : ""} o'clock`; // "move my 3 o'clock" names a meeting
    return `${new RegExp(`\\b${PREP}\\s+$`, "i").test(before) || /\b(?:and|or)\s+$/i.test(before) ? "" : "at "}${n}${mi ? ":" + mi : ""}`.concat(m.endsWith(" ") ? " " : "");
  });
  s = s.replace(new RegExp(`\\b(from|between)\\s+(${HW}|1[0-2]|[1-9])(:[0-5]\\d)?(\\s+(?:AM|PM))?\\s+(to|and|till|til|until)\\s+(${HW})\\b${AFTER}`, "gi"), (_m, a: string, h1: string, m1: string | undefined, ap: string | undefined, mid: string, h2: string) => `${a} ${numOf(h1)}${m1 ?? ""}${ap ?? ""} ${mid} ${numOf(h2)}`);
  s = s.replace(new RegExp(`\\b(from|between)\\s+(${HW})(?=\\s+(?:to|and|till|til|until)\\s+\\d)`, "gi"), (_m, a: string, h: string) => `${a} ${numOf(h)}`);
  s = s.replace(new RegExp(`\\b(at|by|around|about|until|till|til|before|after|like|@|to)(\\s+(?:like|around|about|maybe|probably|say|roughly|exactly))?\\s+(${HW})\\b${AFTER}`, "gi"), (m, p: string, mid: string | undefined, h: string, at: number, whole: string) => (/^one$/i.test(h) && new RegExp(`^\\s+(?:${EV}|a|an|some|of)\\b`, "i").test(whole.slice(at + m.length)) ? m : /^to$/i.test(p) && !/\b(?:move|push|change|switch|bump|reschedule|moved|shift)\b/i.test(whole.slice(0, at)) ? m : `${p}${mid ?? ""} ${numOf(h)}`));
  s = s.replace(new RegExp(`\\b(${HW})(?=\\s+(?:AM|PM)\\b|\\s+in the (?:early |late )?(?:morning|afternoon|evening)\\b|\\s+at night\\b|\\s+(?:tomorrow|${FULLDAY}) (?:morning|afternoon|evening|night)\\b)`, "gi"), (m, h: string, at: number, whole: string) => (/\b(?:the|this|that|no|any|every|only)\s+$/i.test(whole.slice(0, at)) ? m : String(numOf(h))));
  // "5ish", "at like 6:30", "around about 7" → "at 6:30"
  s = s.replace(/\b((?:1[0-2]|[1-9])(?::[0-5]\d)?)[ -]?ish\b/gi, "$1");
  s = s.replace(new RegExp(`\\b(?:at\\s+)?(?:(?:like|around|about|roughly|approximately|probably|maybe|say|exactly|right at|right around)\\s+){1,3}(?:at\\s+)?((?:1[0-2]|[1-9])(?::[0-5]\\d)?)(?=\\s+(?:AM|PM)\\b)`, "gi"), "at $1");
  s = s.replace(new RegExp(`\\b(?:at\\s+)?(?:(?:like|around|about|roughly|approximately|probably|maybe|say|exactly)\\s+){1,3}(?:at\\s+)?((?:1[0-2]|[1-9]):[0-5]\\d|noon|midnight)\\b`, "gi"), "at $1");
  s = s.replace(new RegExp(`\\bat\\s+(?:like|around|about|roughly|approximately|maybe|say|exactly)\\s+(1[0-2]|[1-9])\\b(?![:/\\d])${AFTER}`, "gi"), "at $1");
  s = s.replace(new RegExp(`\\baround\\s+(1[0-2]|[1-9])\\b(?![:/\\d])${AFTER}`, "gi"), "at $1");
  return s.replace(/\b((?:1[0-2]|[1-9])(?::[0-5]\d)?(?: (?:AM|PM))?)\s+(?:sharp|on the dot|or so)\b/gi, "$1").replace(/\b(1[0-2]|[1-9]):00\b/g, "$1");
}

/* ---------- the part of the day → AM or PM ---------- */
type Part = "morning" | "afternoon" | "evening" | "night";
interface Span { a: number; b: number }
interface PartSaid extends Span { part: Part; keep: string }
interface TimeSaid extends Span { h: number; range?: { h1: number; m1: string; h2: number; m2: string; mid: string; lead: string } }
const PARTS: [RegExp, (m: RegExpExecArray) => { part: Part; keep: string }][] = [
  [new RegExp(`\\b(?:bright\\s+and\\s+early|at\\s+the\\s+crack\\s+of\\s+dawn|first\\s+thing(?:\\s+in\\s+the\\s+morning)?|early\\s+(?:in\\s+the\\s+)?morning)(?=\\s|,|$|\\.)`, "gi"), () => ({ part: "morning", keep: "" })],
  [new RegExp(`\\b((?:on\\s+|this\\s+|next\\s+)?(?:tomorrow|${DAY}|${MON}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?|the\\s+\\d{1,2}(?:st|nd|rd|th)))(?:,)?\\s+(?:in\\s+the\\s+)?(?:early\\s+|late\\s+)?(morning|afternoon|evening|night)\\b(?!\\s+(?:meeting|service|shift|crew|routine|prayer|gathering|church|class|practice|rehearsal|football|news))`, "gi"), (m) => ({ part: m[2].toLowerCase() as Part, keep: m[1] })],
  [new RegExp(`\\bearly\\s+(?:on\\s+)?(tomorrow|${FULLDAY})\\b(?!\\s+(?:morning|afternoon|evening|night))|\\b(tomorrow|${FULLDAY})\\s+early\\b(?!\\s+(?:in|morning|afternoon|evening|night))`, "gi"), (m) => ({ part: "morning", keep: m[1] ?? m[2] })],
  [/\bthis\s+(?:early\s+|late\s+)?(morning|afternoon|evening)\b/gi, (m) => ({ part: m[1].toLowerCase() as Part, keep: /evening/i.test(m[1]) ? "tonight" : "today" })],
  [/\btonight\b/gi, (m) => ({ part: "night", keep: m[0] })],
  [/\b(?:early\s+|late\s+)?in\s+the\s+(?:early\s+|late\s+)?(morning|afternoon|evening)s?\b/gi, (m) => ({ part: m[1].toLowerCase() as Part, keep: "" })],
  [/\b(?:late\s+)?(?:at\s+night(?:time)?|in\s+the\s+night)\b/gi, () => ({ part: "night", keep: "" })],
];
/** Only when he said it. "12 at night" is midnight; "2 at night" is before dawn. */
const apOf = (h: number, p: Part): "AM" | "PM" => (p === "morning" ? "AM" : p === "afternoon" || p === "evening" ? "PM" : h >= 5 && h <= 11 ? "PM" : "AM");
/** Said apart ("tomorrow morning I'm meeting TJ at 3")? Then it has to make sense together. */
const fits = (h: number, p: Part) => (p === "morning" ? h >= 3 && h <= 11 : p === "afternoon" ? h === 12 || h <= 6 : p === "evening" ? h >= 4 && h <= 11 : h >= 5 && h <= 12);
const HARD = /[.;!?\n]|\b(?:and\s+then|then|and\s+(?:i|we|he|she|they|i'm|we're|also|call|text|email|pick|get|go|take|drop|send|pay|buy|clean|fix|meet|tell|ask|make|finish|start|do|be|have|need)|but\s+(?:i|we)|so\s+(?:i|we|now|make|remind|don't|call|text|the|my|that)|also|plus)\b/i;

function partsOfDay(t: string): string {
  const RANGE = new RegExp(`\\b(?:(from|between)\\s+)?(1[0-2]|[1-9])(:[0-5]\\d)?\\s*(-|–|—|to|and|till|til|until|through)\\s*(1[0-2]|[1-9])(:[0-5]\\d)?(?![:/\\d%])(?!\\s*(?:AM|PM)\\b)${AFTER}`, "gi");
  const ONE_T = /\b(1[0-2]|[1-9])(:[0-5]\d)?(?![:/\d%])(?!\s*(?:AM|PM)\b)(?!(?:st|nd|rd|th)\b)/g;
  const ps: PartSaid[] = [];
  for (const [re, f] of PARTS) { re.lastIndex = 0; let m: RegExpExecArray | null; while ((m = re.exec(t))) { const a = m.index, b = a + m[0].length; if (/\b(?:it'?s|it is)\s+$/i.test(t.slice(0, a)) && !/^\s*(?:at|around|by|from)\s+\d/i.test(t.slice(b))) continue; /* "it's Tuesday night and I'm beat": now, not a time for what follows */ if (!ps.some((p) => a < p.b && b > p.a)) ps.push({ a, b, ...f(m) }); } }
  if (!ps.length) return t;
  const ts: TimeSaid[] = [];
  let m: RegExpExecArray | null;
  while ((m = RANGE.exec(t))) {
    if (/^and$/i.test(m[4]) && !/^between$/i.test(m[1] ?? "")) continue;
    if (!m[1] && !m[3] && !m[6] && !ps.some((p) => p.a >= m!.index + m![0].length && p.a - (m!.index + m![0].length) <= 2) && !/\b(?:tomorrow|today|tonight|day)\b/i.test(t)) continue;
    ts.push({ a: m.index, b: m.index + m[0].length, h: +m[5], range: { lead: m[1] ? m[1] + " " : "", h1: +m[2], m1: m[3] ?? "", mid: m[4], h2: +m[5], m2: m[6] ?? "" } });
  }
  while ((m = ONE_T.exec(t))) {
    const a = m.index, b = a + m[0].length, before = t.slice(0, a), after = t.slice(b);
    if (ts.some((x) => a < x.b && b > x.a)) continue;
    if (BOOK.test(before) || NOTCLOCK.test(before) || /[\d:.$,/-]$/.test(before) || new RegExp(`\\b${MON}\\.?\\s+$`, "i").test(before) || STREET.test(after)) continue;
    const next = ps.some((p) => p.a >= b && /^[\s,]*$/.test(t.slice(b, p.a))), prev = ps.some((p) => p.b <= a && /^[\s,]*$/.test(t.slice(p.b, a)));
    const led = /\b(?:at|by|around|until|till|til|from|before|after|@|to|about)\s+$/i.test(before);
    // "a 6:30 meeting tomorrow morning": a clock time with its minutes is a time, whatever comes next.
    if (!(m[2] || next || prev || led) || !(m[2] ? !/^\s*(?:%|x\b|-\s?\d)/i.test(after) : new RegExp(`^${AFTER}`, "i").test(after))) continue;
    ts.push({ a, b, h: +m[1] });
  }
  // Each time takes the part of the day right after it, or the nearest one in the same breath that makes sense with it.
  const used = new Set<PartSaid>(), edits: (Span & { to: string })[] = [];
  for (const x of ts) {
    let best: PartSaid | null = null, far = 1e9;
    // Said right before it, and what comes after has a day of its own: "Thursday evening at 9, Friday morning at 7 …"
    const before = ps.find((p) => p.b <= x.a && p.keep && fits(x.h, p.part) && /^[\s,]*(?:(?:at|by|around|about|from|till|until|before|after|like)\s+)*$/i.test(t.slice(p.b, x.a)));
    const own = before && ps.some((p) => p.a >= x.b && p.keep && /^[\s,]*(?:and\s+|then\s+|also\s+)*$/i.test(t.slice(x.b, p.a)));
    if (before && own) { best = before; far = -1; }
    else for (const p of ps) {
      const mid = p.a >= x.b ? t.slice(x.b, p.a) : t.slice(p.b, x.a);
      if (/^[\s,]*$/.test(mid) && p.a >= x.b) { best = p; far = -1; break; }
      if (HARD.test(mid) || !fits(x.h, p.part)) continue;
      // "If it snows tonight I need to be there at 5": tonight is when it snows, not when he's there.
      if (p.b <= x.a && /\b(?:if|when|once|unless|because|since)\b[^.;!?]*$/i.test(t.slice(0, p.a)) && /\b(?:i|i'm|i'll|we|we're|we'll|he|she|they|then)\b/i.test(mid)) continue;
      // "in Spokane Friday at 8 … load the truck Thursday night": that night is Thursday's, not Friday's
      const mineDay = /\b((?:(?:sun|mon|tues|wednes|thurs|fri|satur)day)|tomorrow|today)[\s,]+(?:(?:at|by|around|about|from)\s+)*$/i.exec(t.slice(0, x.a)), itsDay = /\b((?:(?:sun|mon|tues|wednes|thurs|fri|satur)day)|tomorrow|today)\b/i.exec(p.keep);
      // "…to 8:30 tonight and move the gym to 6 tomorrow": six is tomorrow's, and tonight has nothing to say about it
      const after1 = /^\s*(?:on\s+|this\s+|next\s+)?((?:(?:sun|mon|tues|wednes|thurs|fri|satur)day)|tomorrow|today)\b(?!\s+(?:i|we|i'm|we're|abby|is)\b)/i.exec(t.slice(x.b)), mine = mineDay?.[1] ?? after1?.[1], its = itsDay?.[1] ?? (/tonight/i.test(p.keep) ? "today" : undefined);
      if (mine && its && mine.toLowerCase() !== its.toLowerCase()) continue;
      if (mid.length < far) { best = p; far = mid.length; }
    }
    if (!best || (far >= 0 && !fits(x.h, best.part))) continue;
    used.add(best);
    const ap = apOf(x.h, best.part);
    if (x.range) {
      const r = x.range, a1 = r.h1 === 12 ? 0 : r.h1, a2 = r.h2 === 12 ? 0 : r.h2;
      const ap1 = a1 < a2 || (a1 === a2) ? ap : ap === "PM" ? "AM" : "PM"; // "11 to 1 in the afternoon": 11 is still morning
      edits.push({ a: x.a, b: x.b, to: `${r.lead}${r.h1}${r.m1} ${ap1} ${/^(?:-|–|—)$/.test(r.mid) ? "to" : r.mid} ${r.h2}${r.m2} ${ap}` });
    } else edits.push({ a: x.a, b: x.b, to: x.h === 12 && !/:/.test(t.slice(x.a, x.b)) && ap === "PM" ? "noon" : x.h === 12 && !/:/.test(t.slice(x.a, x.b)) ? "midnight" : `${t.slice(x.a, x.b)} ${ap}` });
  }
  // "5:15 AM in the morning", "tomorrow morning at 6:30 AM": said twice, kept once.
  for (const p of ps) {
    if (used.has(p) || p.part === "night" && /tonight/i.test(p.keep)) continue;
    const near = /\b(?:1[0-2]|[1-9])(?::[0-5]\d)? (AM|PM)\b/g; let q: RegExpExecArray | null;
    while ((q = near.exec(t))) { const mid = q.index >= p.b ? t.slice(p.b, q.index) : t.slice(q.index + q[0].length, p.a); if (!HARD.test(mid) && q[1] === apOf(+q[0].split(/[: ]/)[0], p.part)) { used.add(p); break; } }
  }
  for (const p of used) edits.push({ a: p.a, b: p.b, to: p.keep });
  let out = t;
  for (const e of edits.sort((x, y) => y.a - x.a)) out = out.slice(0, e.a) + e.to + out.slice(e.b);
  return out;
}

/* ---------- changing his mind mid-sentence ---------- */
const TIME_SAID = `(?:(?:1[0-2]|[1-9])(?::[0-5]\\d)?(?: (?:AM|PM))?|noon|midnight)`;
const DAY_SAID = `(?:today|tonight|tomorrow|(?:on |this |next )?${FULLDAY}|(?:on )?${MON}\\.? \\d{1,2}(?:st|nd|rd|th)?|(?:on )?the \\d{1,2}(?:st|nd|rd|th))`;
const OOPS = "(?:[, ]+(?:uh|um|er|oh|or))*[, ]+(?:no,?\\s+wait|wait,?\\s+no|no,?\\s+(?:i\\s+mean|sorry|actually|make\\s+(?:it|that))|no|wait|sorry|i\\s+mean[t]?|or\\s+rather|actually|scratch\\s+that|make\\s+(?:that|it)|correction|or\\s+actually)[, ]+(?:it'?s\\s+|make\\s+(?:it|that)\\s+)?";
function corrections(t: string): string {
  return t
    .replace(new RegExp(`\\b(at |by |around )?${TIME_SAID}${OOPS}(?:at |by |around )?(${TIME_SAID})(?=\\s|[,.;!?]|$)`, "gi"), (_m, p: string | undefined, b: string) => (p ?? "at ") + b)
    .replace(new RegExp(`\\b${DAY_SAID}${OOPS}(${DAY_SAID})\\b`, "gi"), "$1")
    // "get the baby's passport, no wait, his social security card": the second one
    .replace(/\b(?:the|a|an|my|our|his|her)\s+(?:[\w'-]+\s+){0,3}?[\w'-]+[, ]+(?:no,?\s+wait|wait,?\s+no|no,?\s+(?:sorry|actually)|scratch\s+that|i\s+mean[t]?|or\s+rather)[, ]+(?=(?:the|a|an|my|our|his|her)\s+[\w'-]+)/gi, "")
    .replace(new RegExp(`\\b(${TIME_SAID}),?\\s+(?:and\\s+)?not\\s+(?:at\\s+)?${TIME_SAID}(?=\\s|[,.;!?]|$)`, "gi"), "$1")
    .replace(new RegExp(`\\b(${DAY_SAID}),?\\s+(?:and\\s+)?not\\s+${DAY_SAID}\\b`, "gi"), "$1");
}

/* ---------- openers, fillers and goodbyes ---------- */
const UM = /(^|[\s,])(?:um+|uh+|uhm+|er+m?|hmm+|mm+)(?=[\s,.!?]|$)[,]?/gi;
const OPENER = /^(?:(?:hey|hi|hello|ok|okay|k|alright|all right|so|well|oh|yeah|yep|yes|and|also|now|please|hey there|good morning|good afternoon|good evening)(?:[\s,.!-]+|$)|(?:hey\s+|hi\s+|ok(?:ay)?\s+)?(?:perch|nest|siri)(?:[\s,.!-]+|$)|(?:real\s+quick|quick\s+(?:note|thing|one|question)|just\s+(?:a\s+)?(?:quick\s+)?(?:heads\s+up|reminder|note|so\s+you\s+know|fyi)|heads\s+up|fyi|by\s+the\s+way|btw|one\s+more\s+thing|another\s+thing|before\s+i\s+forget|let(?:'s|\s+me)\s+see|let\s+me\s+think|guess\s+what|for\s+the\s+record|as\s+a\s+reminder|at\s+(?:one|some)\s+point(?=[\s,]+(?:i|we)\b))(?:[\s,.:;!-]+(?:that\s+)?|$)|i\s+(?:just\s+|almost\s+|totally\s+|completely\s+)?(?:forgot|remembered|realized)(?:\s+to\s+(?:tell|mention|say)(?:\s+(?:you|to\s+you))?)?(?:\s+that)?[\s,]+(?=(?:i|i'm|i've|we|we're|we've|there'?s|there\s+is|tomorrow|tonight|today|on|at|this|next|my|abby|the\s+baby|put|add|set|schedule|book|can|could|make|remind|call|text|email|coffee|lunch|dinner|breakfast|meeting|dentist|doctor|haircut|bible|small|youth|staff|church|sun|mon|tue|wed|thu|fri|sat|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|\d)[a-z]*\b(?!\s+(?:wallet|keys|phone|lunch|bag|jacket|glasses)))|(?:it\s+)?(?:looks|sounds|seems)\s+like[\s,]+(?=(?:i|i'm|i've|we|we're|there|tomorrow|tonight|today|on|the|my|abby)\b)|(?:i\s+)?(?:think|believe|guess|know)(?:\s+that)?[\s,]+(?=(?:i|we)\s+(?:have|'ve|got|am|are|need)\b|(?:i'm|i've|we're|we've|there'?s|tomorrow|tonight)\b)|(?:i\s+(?:want(?:ed)?|need|'d\s+like|would\s+like)\s+(?:to\s+)?(?:let\s+you\s+know|tell\s+you|you\s+to\s+know)(?:\s+that)?[\s,]+))/i;
/* "Can you put…", "could you please remind me…": asked like a question, meant as a do. */
const ASKS = /^(?:can|could|would|will)\s+you\s+(?:please\s+|go\s+ahead\s+and\s+|just\s+|maybe\s+|also\s+)*(?=(?:put|add|schedule|book|set|make|create|remind|remember|move|push|bump|cancel|skip|buzz|note|write\s+down|block|save|mark|change|reschedule|log)\b)|^(?:i\s+(?:need|want|'d\s+like|would\s+like)\s+(?:you\s+)?to|let'?s|go\s+ahead\s+and|i'?d\s+like\s+you\s+to)\s+(?=(?:put|add|schedule|book|set\s+up)\b)/i;
const CLOSER = /(?:[\s,.!]+(?:please|thanks(?:\s+(?:perch|so\s+much|a\s+lot|man))?|thank\s+you(?:\s+(?:perch|so\s+much|very\s+much))?|okay|ok|alright|for\s+me|if\s+you\s+(?:can|could|would)|or\s+something(?:\s+like\s+that)?|you\s+know|i\s+think|i\s+believe|i\s+guess|and\s+stuff|got\s+it|that'?s\s+it|that\s+is\s+it|that'?s\s+all))+[\s.!?]*$/i;

/** How he starts and ends a sentence, when there's something in between worth keeping. */
export function bareOf(t: string): string {
  let s = t.trim();
  const enough = (x: string) => x.replace(/[^a-z0-9 ]/gi, "").trim().split(/\s+/).filter(Boolean).length >= 2;
  for (let i = 0; i < 6; i++) { const m = OPENER.exec(s); if (!m || !m[0] || !enough(s.slice(m[0].length))) break; s = s.slice(m[0].length); }
  const a = ASKS.exec(s); if (a) s = s.slice(a[0].length).replace(/\?+\s*$/, "");
  const c = CLOSER.exec(s); if (c && c.index > 0 && enough(s.slice(0, c.index))) s = s.slice(0, c.index);
  return s.trim();
}

/* ---------- two in one ---------- */
/* "I have two meetings tomorrow, one at 9 with Seth and one at 2 with Chris" → each said on its own. */
const MANY = new RegExp(`\\b(?:(?:i|we)(?:'ve| have| got)?(?: got)? )?(?:two|three|2|3|a couple(?: of)?|a few|both) ((?:[a-z'-]+ ){0,2}?)(meeting|appointment|call|coffee|lunch|dinner|practice|class|game|job|interview|estimate|walkthrough)(?:e?s)?((?: (?:${DAY_SAID}))?)[,:;.]? (?:the first(?: one)?|first one|one)(?: is|'s)? (.+?)(?:,? and |, )(?:then )?(?:another(?: one)?|the other(?: one)?|the second(?: one)?|second one|one)(?: is|'s)? (.+?)(?:(?:,? and |, )(?:then )?(?:another(?: one)?|the other(?: one)?|the last(?: one)?|the third(?: one)?|one)(?: is|'s)? (.+?))?(?=[.;!\\n]|$)`, "i");
function unfold(t: string): string {
  const m = MANY.exec(t); if (!m) return t;
  const each = [m[4], m[5], m[6]].filter(Boolean).map((x) => `${m[1]}${m[2]}${m[3]} ${x.trim()}`.replace(/\s+/g, " ").trim());
  return each.every((x) => /\d|noon/.test(x)) ? `${t.slice(0, m.index)}${each.join(". ")}${t.slice(m.index + m[0].length)}` : t;
}

/* ---------- all of it ---------- */
const tidy = (t: string) => t.replace(/[ \t]+/g, " ").replace(/ +([,.;!?])/g, "$1").replace(/([,;])(?:\s*[,;])+/g, "$1").replace(/(^|\n)[ ,;]+/g, "$1").replace(/,\s*(?=$|\n)/g, "").trim();
/** One line of speech → plain, exact words. `whole`: a sentence said to Perch, so the "hey" and "thanks" go too. */
function line(raw: string, today: string, whole: boolean): string {
  let t = raw.replace(/[\u2018\u2019\u201b\u02bc]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u00a0\u2007\u2009\u202f \t]+/g, " ").trim();
  if (!t) return "";
  t = t.replace(UM, "$1").replace(/[ ]+/g, " ").trim()
    .replace(/\bw\/\s?(?=[a-z])/gi, "with ").replace(/(?<=[a-z0-9] )w(?= [A-Z][a-z]|\s+the\b|\s+my\b)/g, "with").replace(/\bmtg(s?)\b/gi, "meeting$1").replace(/\bappt(s?)\b\.?/gi, "appointment$1"); // typed in a hurry
  if (whole) t = bareOf(t);
  t = often(t); t = clocks(t, whole); t = days(t, today); t = corrections(t); t = partsOfDay(t); t = corrections(t);
  return tidy(unfold(t));
}
/** What he said, ready to be read. Safe to run twice. */
export function hear(raw: string, today: string): string { return line((raw || "").replace(/\s*\n\s*/g, " "), today, true); }
/** The same for a whole dump: his lines stay his lines, and how he starts and ends is the dump's to read. */
export function hearAll(raw: string, today: string): string { return (raw || "").replace(/\r/g, "").split("\n").map((l) => line(l, today, false)).join("\n"); }
