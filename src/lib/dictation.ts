/* What the iPhone's dictation gets wrong, put right before anything reads it (Dec 14, his real dump:
   "…we will wrap Thomas's gift and Wright first Corinthians 1013.").
   - Bible references: "first Corinthians 1013" → "1 Corinthians 10:13", "John 316" → "John 3:16",
     "Psalm 23", "Romans chapter 8 verse 28" → "Romans 8:28", "second Timothy 1 7" → "2 Timothy 1:7".
     A run of digits is split by the book's real chapter count, so Psalm 119 stays a chapter.
   - Sound-alikes dictation picks: "Wright" / "right" / "rite" before a verse or "a/the/down/out" → "write".
   Pure and small; used by the dump (phone sorter and the AI check) and Talk. */

/** Each book and how many chapters it has (spoken names → written). */
const BOOKS: [RegExp, string, number][] = [
  [/genesis/, "Genesis", 50], [/exodus/, "Exodus", 40], [/leviticus/, "Leviticus", 27], [/numbers/, "Numbers", 36], [/deuteronomy/, "Deuteronomy", 34],
  [/joshua/, "Joshua", 24], [/judges/, "Judges", 21], [/ruth/, "Ruth", 4], [/samuel/, "Samuel", 31], [/kings/, "Kings", 25], [/chronicles/, "Chronicles", 36],
  [/ezra/, "Ezra", 10], [/nehemiah/, "Nehemiah", 13], [/esther/, "Esther", 10], [/job/, "Job", 42], [/psalms?/, "Psalm", 150], [/proverbs?/, "Proverbs", 31],
  [/ecclesiastes/, "Ecclesiastes", 12], [/song of (?:songs|solomon)/, "Song of Songs", 8], [/isaiah/, "Isaiah", 66], [/jeremiah/, "Jeremiah", 52],
  [/lamentations/, "Lamentations", 5], [/ezekiel/, "Ezekiel", 48], [/daniel/, "Daniel", 12], [/hosea/, "Hosea", 14], [/joel/, "Joel", 3], [/amos/, "Amos", 9],
  [/obadiah/, "Obadiah", 1], [/jonah/, "Jonah", 4], [/micah/, "Micah", 7], [/nahum/, "Nahum", 3], [/habakkuk/, "Habakkuk", 3], [/zephaniah/, "Zephaniah", 3],
  [/haggai/, "Haggai", 2], [/zechariah/, "Zechariah", 14], [/malachi/, "Malachi", 4], [/matthew/, "Matthew", 28], [/mark/, "Mark", 16], [/luke/, "Luke", 24],
  [/john/, "John", 21], [/acts/, "Acts", 28], [/romans/, "Romans", 16], [/corinthians/, "Corinthians", 16], [/galatians/, "Galatians", 6],
  [/ephesians/, "Ephesians", 6], [/philippians/, "Philippians", 4], [/colossians/, "Colossians", 4], [/thessalonians/, "Thessalonians", 5],
  [/timothy/, "Timothy", 6], [/titus/, "Titus", 3], [/philemon/, "Philemon", 1], [/hebrews/, "Hebrews", 13], [/james/, "James", 5], [/peter/, "Peter", 5],
  [/jude/, "Jude", 1], [/revelations?/, "Revelation", 22],
];
/** Books that come in numbered parts, and the chapter counts of each part. */
const PARTS: Record<string, number[]> = { Samuel: [31, 24], Kings: [22, 25], Chronicles: [29, 36], Corinthians: [16, 13], Thessalonians: [5, 3], Timothy: [6, 4], Peter: [5, 3], John: [21, 1, 1] };
const ORD: Record<string, number> = { first: 1, "1st": 1, one: 1, i: 1, "1": 1, second: 2, "2nd": 2, two: 2, ii: 2, "2": 2, third: 3, "3rd": 3, three: 3, iii: 3, "3": 3 };
const BOOK_ALT = BOOKS.map(([re]) => re.source).join("|");
// Optional part ("first", "2nd", "1"), the book, then "chapter 8 verse 28", "8:28", "8 28" or a run of digits "828".
const REF = new RegExp(String.raw`\b(?:(first|second|third|1st|2nd|3rd|one|two|three|1|2|3)\s+)?(${BOOK_ALT})\s+(?:chapter\s+)?(\d{1,4})(?:\s*(?::|\s+verses?\s+|\s+v\.?\s*|\s+)(\d{1,3})(?!\d))?(?:\s*[-–]\s*(\d{1,3}))?\b`, "gi");

/** Chapter count of a book (and part). */
function chaptersOf(name: string, part: number | null): number {
  if (part && PARTS[name]) return PARTS[name][part - 1] ?? 0;
  return BOOKS.find(([, n]) => n === name)?.[2] ?? 0;
}
/** Split a run of digits into chapter:verse using the real chapter count ("1013" in 1 Corinthians → 10:13; "119" in Psalm → 119). */
export function splitRun(run: string, chapters: number): { ch: number; v: number | null } | null {
  const n = +run;
  if (run.length === 1) return n >= 1 && n <= chapters ? { ch: n, v: null } : null;
  if (run.length <= 3 && n >= 1 && n <= chapters) return { ch: n, v: null }; // Psalm 119, Romans 12
  const tries = [1, 2, 3].filter((k) => k < run.length).map((k) => ({ ch: +run.slice(0, k), v: +run.slice(k), lead0: run[k] === "0" }));
  const ok = tries.filter((t) => t.ch >= 1 && t.ch <= chapters && t.v >= 1 && t.v <= 176 && !t.lead0);
  if (!ok.length) return null;
  // Prefer the longer chapter when both fit (1013 → 10:13, not 1:013); for 2–3 digits a 1-digit chapter (316 → 3:16, 57 → 5:7).
  const pick = run.length <= 3 ? ok[0] : ok[ok.length - 1];
  return { ch: pick.ch, v: pick.v };
}

/** Books whose names are only ever books; others ("John", "Mark", "Daniel", "Numbers") need a sign it's Scripture. */
const ONLY_BOOK = /^(?:genesis|exodus|leviticus|deuteronomy|chronicles|nehemiah|psalms?|proverbs?|ecclesiastes|song of (?:songs|solomon)|lamentations|ezekiel|habakkuk|zephaniah|zechariah|haggai|malachi|obadiah|romans|corinthians|galatians|ephesians|philippians|colossians|thessalonians|hebrews|revelations?)$/i;
const CUE = /\b(?:bible|verses?|scripture|passage|read(?:ing)?|memori[sz]e|study|devo(?:tional)?|sermon|preach|teach(?:ing)?|lesson|write|card|journal)\b/i;

/** "first Corinthians 1013" → "1 Corinthians 10:13". Leaves anything that isn't clearly a reference alone. */
export function fixReferences(text: string): string {
  const cued = CUE.test(text);
  return text.replace(REF, (all: string, partW: string | undefined, bookW: string, a: string, b: string | undefined, c: string | undefined, at: number, whole: string) => {
    const book = BOOKS.find(([re]) => new RegExp("^(?:" + re.source + ")$", "i").test(bookW));
    if (!book) return all;
    // A phone number or an address after a name ("Daniel 612-555-1212") is not a verse.
    if (/^\s*[-–.]?\s*\d{3,}/.test(whole.slice(at + all.length))) return all;
    const name = book[1];
    const part = partW ? ORD[partW.toLowerCase()] ?? null : null;
    if (part && !PARTS[name]) return all; // "two Romans" isn't a book
    const told = !!part || /chapter|verse/i.test(all);
    if (!ONLY_BOOK.test(bookW) && !told && !cued) return all;
    const chapters = chaptersOf(name, part);
    if (!chapters) return all;
    let ch: number, v: number | null;
    if (b != null) { ch = +a; v = +b; if (ch < 1 || ch > chapters || v < 1 || v > 176) return all; }
    else { const sp = splitRun(a, chapters); if (!sp) return all; ch = sp.ch; v = sp.v; }
    const end = c && v != null && +c > v ? `-${c}` : "";
    return `${part ? part + " " : ""}${name} ${ch}${v != null ? ":" + v : ""}${end}`;
  });
}

const REF_AHEAD = String.raw`(?:[123]\s+)?[A-Z][a-z]+(?:\s+of\s+[A-Z][a-z]+)?\s+\d+(?::\d+)?`;
const WRITE_THING = String.raw`(?:a|an|the|my|his|her|their|our)\s+(?:\w+\s+)?(?:note|letter|card|check|cheque|verse|verses|list|quote|estimate|invoice|thank[- ]you|review|email|message|reply|response|sign|label)s?\b`;
/** Sound-alikes: "Wright 1 Corinthians 10:13" → "Write…". "right" only before a verse or something you write, so "turn right" stays. */
export function fixSoundAlikes(text: string): string {
  const cap = (w: string) => (w[0] === w[0].toUpperCase() ? "Write" : "write");
  return text
    .replace(new RegExp(String.raw`\b(?:wright|rite)\b(?=\s+(?:${REF_AHEAD}|${WRITE_THING}|down\b|out\b|up\b|back\b|(?:him|her|them|it)\b|bible\b))`, "gi"), cap)
    .replace(new RegExp(String.raw`\bright\b(?=\s+(?:${REF_AHEAD}|${WRITE_THING}|(?:him|her|them)\s+(?:a|an|back)\b))`, "gi"), cap);
}

const SIZE: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, sixteen: 16, twenty: 20, "twenty-four": 24 };
const SZ = `(?:\\d{1,3}|${Object.keys(SIZE).join("|")})`;
const size = (w: string) => SIZE[w.toLowerCase()] ?? w;
/** "2 by 4s", "four by four posts", "20 by 25 by 4" → "2x4s", "4x4 posts", "20x25x4" (Dec 29: "2 by 4s" became "due 4"). */
export function fixSizes(text: string): string {
  return text.replace(new RegExp(`(?<!\\b(?:at|from|until|till|before|after)\\s)\\b(${SZ})\\s+(?:by|x)\\s+(${SZ}?)(?:\\s+(?:by|x)\\s+(${SZ}))?(?='?(?:s|es)?\\b)(?!\\s*(?:o'?clock|am\\b|pm\\b|a\\.m|p\\.m|:\\d))('?(?:s|es)\\b)?`, "gi"),
    (m: string, a: string, b: string, c: string | undefined, pl: string | undefined) => (b ? `${size(a)}x${size(b)}${c ? "x" + size(c) : ""}${pl ? "s" : ""}` : m));
}

/** Everything above, in order. */
export function fixDictation(text: string): string {
  return fixSizes(fixSoundAlikes(fixReferences(text)));
}
