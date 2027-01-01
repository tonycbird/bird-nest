/* Buckets by voice (Dec 31): "move $40 from dining to groceries", "add a bucket for the dog, 45 a month", "make groceries 650".
   Strict on purpose: it needs a bucket he has, or the word itself, and an amount. Anything else stays what it was. Pure. */
import { envNamed } from "./money-words";

/** move: no amount means "cover what it's over by". by: a bit more or less, out of what's left to budget. */
export type BucketAct = { do: "move"; from: string; to: string; amount: number | null } | { do: "by"; name: string; amount: number } | { do: "add"; name: string; amount: number | null } | { do: "set"; name: string; amount: number };
/** "Forty", "a hundred", "two hundred and fifty": as numbers. */
const ONES = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"], TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const TENW = `(${TENS.slice(2).join("|")})(?:[ -](${ONES.slice(1, 10).join("|")}))?`, SMALL = `(${ONES.slice(10).join("|")}|${ONES.slice(1, 10).join("|")})`, WORDN = new RegExp(`\\b(?:(?:(a|${ONES.slice(1, 10).join("|")}) (hundred|thousand)(?: (?:and )?(?:${TENW}|${SMALL}))?)|${TENW}|${SMALL})(?= (?:dollars|bucks|from|out of|to|into|in|more|a month|per month|each month)\\b|$)`, "gi");
const asNumbers = (s: string) => s.replace(WORDN, (_m, h, big, t1, o1, s1, t2, o2, s2) => { const one = (w?: string) => (w ? Math.max(0, w.toLowerCase() === "a" ? 1 : ONES.indexOf(w.toLowerCase())) : 0), ten = (w?: string) => (w ? TENS.indexOf(w.toLowerCase()) * 10 : 0); return String((h ? one(h) * (/^t/i.test(big) ? 1000 : 100) : 0) + ten(t1 ?? t2) + one(o1 ?? o2) + one(s1 ?? s2)); });
const tidy = (s: string) => asNumbers(s.replace(/[‘’]/g, "'").replace(/(\d),(?=\d{3}\b)/g, "$1").replace(/[,;:!?]+/g, " ").replace(/\.(?!\d)/g, " ").replace(/\s+/g, " ").trim());
const LEAD = "^(?:(?:please|ok|okay|hey|perch|can you|could you|let's|i want to|i'd like to|we need to|i need to|go ahead and)\\s+)*", AMT = "\\$?(\\d+(?:\\.\\d{1,2})?)(?:\\s?(?:dollars|bucks))?", EACH = "(?:\\s(?:a|per|each|every|this|for the|for this) month|\\smonthly|\\sfor (?:january|february|march|april|may|june|july|august|september|october|november|december))?";
const re = (s: string) => new RegExp(LEAD + s + "(?:\\s(?:please|thanks|thank you))?$", "i");
const MOVE = [re(`(?:move|take|shift|transfer|pull|borrow|put|send)\\s${AMT}\\s(?:more\\s)?(?:from|out of)\\s(.+?)\\s(?:and (?:put|move) it\\s)?(?:to|into|in|for|toward|towards)\\s(.+?)`)],
  INTO = [re(`(?:move|put|shift|add|send)\\s${AMT}\\s(?:more\\s)?(?:to|into|in|toward|towards)\\s(.+?)\\s(?:from|out of)\\s(.+?)`)], COVER = re(`cover\\s(.+?)\\s(?:with|by)\\s${AMT}\\s(?:from|out of)\\s(.+?)`), COVER_ALL = re("cover\\s(.+?)\\s(?:from|with|out of|using)\\s(.+?)");
const MORE = re(`(?:add|put|give)\\s${AMT}\\s(?:more\\s)?(?:to|into|in|toward|towards|for)\\s(.+?)`), MORE2 = re(`give\\s(.+?)\\s${AMT}\\smore`), LESS = re(`(?:take|pull|cut)\\s${AMT}\\s(?:out of|from|off|off of)\\s(.+?)`);
/** A bucket whose name could be something on his day (or on the wall): "change gym to 630" is a time. These need a dollar sign or the word. */
const DAYISH = /\b(?:gym|workout|work|study|devot\w*|coffee|church|school|dinner|lunch|breakfast|haircuts?|dates?|kids?|baby|doctor|dentist|vet|sports?|hockey|camp\w*|heat\w*|music|lessons?|meetings?|class(?:es)?)\b/i, CLOCK = /^(?:1[0-2]|[1-9])[0-5][05]$/;
// A name needs "for", "called" or "named" in front of it: "a bucket list", "a bucket of paint" and "a bucket truck" aren't money.
const NEW = "(?:add|make|create|start|set up|give me|new)\\s(?:me\\s|us\\s)?(?:(?:a|an|another|one more)\\s)?(?:new\\s)?", GETS = `(?:\\s(?:with|at|for|and put|and give it)?\\s?${AMT}(?:\\sin it)?${EACH})`;
const ADD = re(`${NEW}(?:budget\\s|money\\s)?bucket(?:\\s(?:called|named|for)\\s(.+?))?${GETS}?`), ADD2 = re(`${NEW}(?:budget\\s|money\\s)?envelope\\s(?:called|named|for)\\s(.+?)${GETS}`), ADD3 = re(`${NEW}(.+?)\\sbucket${GETS}`);
const SET = [re(`(?:set|change|raise|lower|bump|drop|cut|make)\\s(?:up\\s|down\\s)?(.+?)(?:\\s(?:up|down))?\\s(?:to|at)\\s${AMT}${EACH}`), re(`(?:make|give)\\s(.+?)\\s${AMT}${EACH}`)], SET_MOVE = re(`move\\s(.+?)\\s(?:up\\s|down\\s)?to\\s${AMT}${EACH}`);

/** A real bucket, the kind that holds water. */
const PAIL = /\b(?:leak\w*|drips?|mop\w*|water|paint|roof|ceiling|sink|rain|ice|list|trash|sand|salt)\b/i;
/** `part`: one of several things he said. There a new bucket, or a new number for one, needs the money said. */
export function bucketSaid(said: string, names: string[], part = false): BucketAct | null {
  const s = tidy(said), cash = /\$|\bdollars\b|\bbucks\b|\ba month\b|\bbudget\b/i.test(s), money = cash || /\bbucket\b|\benvelope\b/i.test(s);
  if (!names.length || s.length > 140) return null;
  const two = (from: string, to: string, amt: string | null): BucketAct | null => { const f = envNamed(from, names), t = envNamed(to, names), amount = amt == null ? null : Number(amt); return f && t && f !== t && (amount == null || amount > 0) ? { do: "move", from: f, to: t, amount } : null; };
  for (const r of MOVE) { const m = r.exec(s); if (m) { const x = two(m[2], m[3], m[1]); if (x) return x; } }
  for (const r of INTO) { const m = r.exec(s); if (m) { const x = two(m[3], m[2], m[1]); if (x) return x; } }
  { const m = COVER.exec(s); if (m) { const x = two(m[3], m[1], m[2]); if (x) return x; } }
  { const m = COVER_ALL.exec(s); if (m) { const x = two(m[2], m[1], null); if (x) return x; } }
  if (money) { const m = MORE.exec(s), n = MORE2.exec(s), l = LESS.exec(s), name = envNamed(m?.[2] ?? n?.[1] ?? l?.[2] ?? "", names), amount = Number(m?.[1] ?? n?.[2] ?? l?.[1] ?? 0); const less = !!l && !m && !n;
    if (name && amount > 0 && !(less && /saving|emergency/i.test(name) && !/\b(?:bucket|budget|envelope)\b/i.test(s))) return { do: "by", name, amount: less ? -amount : amount }; } // "take $40 out of savings" is a trip to the bank
  { const m = part && !cash ? null : ADD.exec(s) ?? ADD2.exec(s) ?? ADD3.exec(s); if (m && (cash || !PAIL.test(m[1] ?? ""))) { const name = (m[1] ?? "").replace(/^(?:the|our|my|a|an)\s/i, "").replace(/\s(?:with|at|for|and)$/i, "").trim(); return { do: "add", name: name ? name.charAt(0).toUpperCase() + name.slice(1) : "", amount: m[2] ? Number(m[2]) : null }; } }
  // "Set coffee to 9" could be a time: it takes a dollar sign, the word, or an amount nobody would call a time.
  if (!part || money) for (const r of money ? [...SET, SET_MOVE] : SET) { const m = r.exec(s); if (m) { const name = envNamed(m[1], names), amount = Number(m[2]); if (name && (money || (amount >= 13 && !DAYISH.test(m[1]) && !(/\sat\s\d/.test(s) && CLOCK.test(m[2]))))) return { do: "set", name, amount }; } }
  return null;
}
