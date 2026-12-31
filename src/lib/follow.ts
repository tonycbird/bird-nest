/* "Make it 7." "No, in the morning." "Actually Thursday." "At Java instead." "Delete that." (Dec 29)
   People fix a thing right after they hear it back, and "it" is whatever Perch just did. These used to become tasks named
   "Make it 7 instead". This is the words, pure; talk.ts puts the change on the last card. */
import { cutAt, dayIn, lengthIn, timeIn, type Clock } from "./when";

export interface Fix {
  day?: string;
  start?: Clock; end?: Clock | null;
  mins?: number;                       // "make it two hours"
  half?: "am" | "pm";                  // "no, in the morning"
  allDay?: boolean;
  place?: string;
  title?: string;
  swap?: [string, string];             // "with Marty, not TJ": [TJ, Marty]
  by?: number;                         // "push it back an hour": minutes, later or (minus) earlier
}
export type Follow = { k: "fix"; fix: Fix; bare: boolean } | { k: "drop" } | { k: "again"; mins: number } | { k: "remind"; when: string } | { k: "yes" } | { k: "no" } | { k: "repeat" };

/* How a correction starts, and how it names the thing. */
const OOPS = /^(?:(?:no|nope|nah|wait|actually|sorry|oh|oops|ope|hold on|hang on|my bad|i mean|i meant|i meant to say|i said|hmm|well|um|uh|and|but|perch|okay|ok|yeah|yes|not that|not (?:(?:on |at )?(?:today|tonight|tomorrow|(?:sun|mon|tues|wednes|thurs|fri|satur)day|\d{1,2}(?::\d\d)?(?: ?[AP]M)?|noon)))[,. ]+)+/i;
const IT = "(?:it|that|this|that one|this one|the last one|the time|the day|the date|the (?:meeting|appointment|event|plan|task|reminder))";
const MAKE = new RegExp(`^(?:(?:can|could|would) (?:you|we) )?(?:please )?(?:(?:let'?s )?(?:make|change|move|switch|set|push|bump|put|do|reschedule|update|fix|schedule|have|edit) ${IT}(?: (?:to|for|on|be|from .{1,20}? to))?(?: be)?|(?:it|that|this)(?:'s| is| should be| should've been| should have been| was supposed to be|'s supposed to be|'s actually| is actually| needs to be|'s gonna be| starts| is supposed to be)|(?:the )?(?:time|day|date) (?:is|should be)|let'?s (?:do|say|go with)|should be|supposed to be|i need it(?: to be)?|i want it(?: to be)?)\\s+`, "i");
const TAIL = /[, ]*(?:instead|please|actually|not (?:tonight|today|tomorrow|(?:sun|mon|tues|wednes|thurs|fri|satur)day|\d{1,2}(?::\d\d)?(?: ?[AP]M)?|(?:in the )?(?:morning|evening|afternoon)|at night|[AP]M|noon)|thanks|thank you)$/i;
const blank = (x: string) => !x.replace(/\b(?:at|on|to|for|from|in|the|by|starting|and|then|this|next)\b/gi, "").replace(/[^a-z0-9]/gi, "");

/** What he means by it, or null when it's something new. `open`: a thing was just done, so "it" has something to be. */
export function followOf(said: string, today: string): Follow | null {
  const t = said.replace(/\s+/g, " ").trim().replace(/[.!?]+$/, ""), s = t.toLowerCase();
  if (!t || t.split(" ").length > 14) return null;

  if (/^(?:yes|yeah|yep|yup|sure|yes please|please do|do it|go ahead|go for it|sounds good|that works|correct|that's right|right|perfect,? do it|okay do it|ok do it)(?:[, ]+(?:please|perch|thanks|thank you))*$/.test(s)) return { k: "yes" };
  if (/^(?:no|nope|nah|no thanks|no thank you|not now|not really|leave it|leave it alone|never ?mind|don'?t)(?:[, ]+(?:please|perch|thanks|thank you|that's (?:okay|fine)|it's (?:okay|fine)))*$/.test(s)) return { k: "no" };
  if (/^(?:what(?: did you say)?|huh|say (?:that|it) again|repeat (?:that|it)|come again|one more time|read (?:that|it) (?:back|again)(?: to me)?|i didn'?t (?:hear|catch) (?:that|you))$/.test(s)) return { k: "repeat" };
  if (new RegExp(`^(?:(?:no|nope|wait|actually|oh|oops|sorry|okay|ok|never ?mind(?: (?:it|that|this|that one))?)[, ]+)*(?:please )?(?:delete|remove|cancel|scratch|erase|trash|get rid of|take (?:off|out|down|away)|forget(?: about)?|drop|kill|scrap) (?:it|that|this|that one|this one|the last one|the last thing|that last one)(?: off| out| one)?(?: (?:my|the) (?:list|calendar))?(?:,? please)?$|^(?:(?:no|wait|actually)[, ]+)*(?:take (?:it|that) (?:off|out|down|away|back)(?: (?:my|the) (?:list|calendar))?|don'?t (?:add|do|save|put|make|schedule) (?:it|that|this)|i don'?t (?:want|need) (?:it|that|this)(?: (?:one|anymore))?)$`).test(s)) return { k: "drop" };

  let m = /^(?:snooze (?:it|that|this)|remind me (?:about (?:it|that|this) )?again)(?: (?:for|in) (.+))?$/i.exec(t);
  if (m) { const l = m[1] ? lengthIn(`for ${m[1]}`) : null; return { k: "again", mins: l?.mins ?? 60 }; }
  m = /^remind me (?:about |of )?(?:it|that|this)(?: again)? (.+)$/i.exec(t) ?? /^remind me (.+?) (?:about|of) (?:it|that|this)$/i.exec(t);
  if (m && (dayIn(m[1], today) || timeIn(m[1], null))) return { k: "remind", when: m[1] };

  // "Call it coffee with the guys", "change the name to elder meeting"
  m = /^(?:(?:no|wait|actually|oh)[, ]+)*(?:please )?(?:call (?:it|that)|name (?:it|that)|rename (?:it|that)(?: to)?|(?:change|make) the (?:name|title)(?: to| be)?|(?:it|that) should (?:say|be called)|title it) (.{2,60})$/i.exec(t);
  if (m && !/^(?:off|in|back)$/i.test(m[1])) return { k: "fix", bare: false, fix: { title: m[1].charAt(0).toUpperCase() + m[1].slice(1) } };
  // "It's with Marty, not TJ", "Marty not TJ"
  m = /^(?:(?:no|wait|actually|sorry|oh)[, ]+)*(?:it'?s |that'?s |i meant |i said |make (?:it|that) |change (?:it|that) to )?(?:with |for )?((?:[A-Z][\w']*|the [A-Z]\w+)(?: [A-Z][\w']*)?)[, ]+not (?:with |for )?((?:[A-Z][\w']*|the [A-Z]\w+)(?: [A-Z][\w']*)?)$/.exec(t);
  if (m && !dayIn(m[1], today) && !dayIn(m[2], today) && !/^[AP]M$/.test(m[1])) return { k: "fix", bare: false, fix: { swap: [m[2], m[1]] } };

  // "Push it back an hour", "make it 30 minutes earlier"
  m = new RegExp(`^(?:(?:no|wait|actually|okay|ok)[, ]+)*(?:can (?:you|we) )?(?:please )?(?:push|move|bump|shift|slide|make|scoot) (?:it|that|this)(?: (back|later|forward|out|down|up|earlier|ahead))?(?: by)? (.+?)(?: (later|earlier|sooner|ahead|back|up))?$`, "i").exec(t);
  const by = m ? lengthIn(`for ${m[2]}`) : null;
  if (m && by && (m[1] || m[3]) && blank(cutAt(`for ${m[2]}`, by.a, by.b))) return { k: "fix", bare: false, fix: { by: /^(?:up|earlier|ahead|sooner)$/i.test(m[1] ?? "") || /^(?:earlier|sooner|ahead|up)$/i.test(m[3] ?? "") ? -by.mins : by.mins } };
  let x = t, led = false;
  const oops = OOPS.exec(x); if (oops) { x = x.slice(oops[0].length); led = true; }
  const make = MAKE.exec(`${x} `); if (make) { x = x.slice(Math.min(x.length, make[0].length)).trim(); led = true; }
  for (let k = 0; k < 2; k++) { const tail = TAIL.exec(x); if (tail && tail.index > 0) { x = x.slice(0, tail.index).trim(); if (/instead|not |actually/i.test(tail[0])) led = true; } }
  x = x.replace(/^(?:to|for|on)\s+(?=\S)/i, (p) => (/^on|^for|^to/i.test(p) && led ? "" : p)).trim();
  if (!x) return null;
  if (/^(?:in the |the )?(?:morning|a\.?m\.?)(?: time)?$/i.test(x)) return led ? { k: "fix", bare: false, fix: { half: "am" } } : null;
  if (/^(?:in the |at |the )?(?:evening|afternoon|night|p\.?m\.?)(?: time)?$/i.test(x)) return led ? { k: "fix", bare: false, fix: { half: "pm" } } : null;
  if (/^(?:an? )?all[- ]day(?: (?:thing|event))?$/i.test(x)) return led ? { k: "fix", bare: false, fix: { allDay: true } } : null;
  const till = /^(?:until|till|til|end(?:ing)? at|to end at|go(?:ing)? (?:until|till))\s+(.+)$/i.exec(x), te = till ? timeIn(`at ${till[1].replace(/^at /i, "")}`, null) : null;
  if (till && te && blank(cutAt(`at ${till[1].replace(/^at /i, "")}`, te.a, te.b))) return { k: "fix", bare: !led, fix: { end: te.start } };
  const len = lengthIn(/^for /i.test(x) ? x : `for ${x}`); if (len && led && blank(cutAt(/^for /i.test(x) ? x : `for ${x}`, len.a, len.b).replace(/\blong\b/i, ""))) return { k: "fix", bare: false, fix: { mins: len.mins } };

  // The place, on its own or after the time: "at Java", "at 7 at Java"
  const fix: Fix = {}; let y = x;
  const d = dayIn(y, today), w0 = d ? cutAt(y, d.a, d.b) : y, w = /^\d/.test(w0) ? `${/^\d\S*(?: [AP]M)? ?(?:to|until|till|-|–) ?\d/i.test(w0) ? "from" : "at"} ${w0}` : w0, c = timeIn(w, d ?? undefined);
  if (d) { fix.day = d.day; y = w0; if (d.part && !c) fix.half = d.part === "morning" ? "am" : "pm"; }
  if (c) { fix.start = c.start; if (c.end) fix.end = c.end; y = cutAt(w, c.a, c.b); }
  const pl = /^(?:at|over at|in) (?:the )?((?:[A-Z][\w'&-]*|church|home|the church|work|the office|my (?:house|place)|his (?:house|place)|her (?:house|place)|their (?:house|place))(?: [\w'&-]+){0,4})$/.exec(y.trim());
  if (pl && !timeIn(y, null)) { fix.place = /^at the |^in the /i.test(y.trim()) && !/^[A-Z]/.test(pl[1]) ? `the ${pl[1]}` : pl[1]; y = ""; }
  if (!blank(y) || !(fix.day || fix.start || fix.place)) return null;
  // Only a when or a where, with nothing to say it's a correction: still one, right after a card (talk.ts gives it three minutes).
  return { k: "fix", bare: !led, fix };
}
