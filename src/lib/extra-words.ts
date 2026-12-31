/* His extras, said out loud (Dec 30): "study tonight", "gym tomorrow at 6", "devotional every morning", "stop asking me about study",
   "my day starts at 6", "lay out my day". Pure words only; what each does is in extra-acts.ts. Whole sentences only: when something is
   left over that isn't understood ("study Greek tonight"), it isn't his Study extra, and it's left alone. */
import { addDays } from "./time";
import { cutAt, dayIn, timeIn, type Clock } from "./when";

export type StretchWord = "before" | "after" | "work" | "home" | "drive" | "morning" | "afternoon" | "evening" | "any";
export type ExtraSaid =
  | { do: "add"; key: string; day: string; at?: Clock; part?: StretchWord; from?: string; more?: string[] }   // more: "gym Monday and Wednesday"; "study tonight", "gym tomorrow at 6"; from: "move study to tomorrow" takes tonight's off
  | { do: "off"; key: string; day: string }                                   // "take study off tonight"
  | { do: "every"; key: string; dows: number[]; at?: Clock }                  // "devotional every morning"
  | { do: "ask"; key: string; on: boolean }                                   // "stop asking me about study"
  | { do: "wake"; at: string }                                                // "my day starts at 6"
  | { do: "layout"; day: string }                                             // "lay out my day"
  | { do: "pick"; day: string };                                              // "what extras can I add tomorrow?"
export interface Named { key: string; title: string }
export interface ExCtx { today: string; nowMin: number; extras?: Named[] }

const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const BUILT: [string, string][] = [
  ["study", "study(?:ing)?(?: ?time)?|homework|school ?work"],
  ["gym", "gym|work ?outs?|working out|lifting|lift(?: weights)?|exercis(?:e|ing)|training session"],
  ["morning", "devotionals?|devotions?|devos?|quiet time|bible time"],
  ["wind", "wind(?:ing)?[ -]?down(?: time)?"],
];
/** Which extra a few words name: "the gym", "my devotional", "walk with Abby". */
export function extraNamed(what: string, mine: Named[] = []): string | null {
  const s = what.toLowerCase().replace(/^(?:(?:the|my|our|a|some)\s+)+/, "").replace(/[.,!?]+$/, "").trim();
  return mine.find((m) => m.key.startsWith("x:") && m.title.toLowerCase() === s)?.key ?? BUILT.find(([, re]) => new RegExp(`^(?:${re})$`).test(s))?.[0] ?? null;
}
/* Made once: a long dump asks this of every piece of it. */
const named = (re: string) => new RegExp(`\\b(?:(?:the|my|our|some)\\s+)*(?:${re})\\b`);
const BUILT_RE = BUILT.map(([key, re]): [string, RegExp] => [key, named(re)]);
const nameIn = (s: string, mine: Named[]): { key: string; a: number; b: number } | null => {
  const his = mine.filter((m) => m.key.startsWith("x:") && m.title.length > 3 && s.includes(m.title.toLowerCase())).sort((a, b) => b.title.length - a.title.length).map((m): [string, RegExp] => [m.key, named(esc(m.title.toLowerCase()))]);
  for (const [key, re] of [...his, ...BUILT_RE]) { const m = re.exec(s); if (m) return { key, a: m.index, b: m.index + m[0].length }; }
  return null;
};
/** What's left when the small words are out. Nothing left: that was the whole sentence. */
const LEFT = new Map<string, RegExp>();
const left = (s: string, more: string) => { let re = LEFT.get(more); if (!re) LEFT.set(more, (re = new RegExp(`\\b(?:i|im|ill|id|we|were|well|lets|let|us|me|you|can|could|will|would|to|a|an|the|my|our|it|that|this|for|on|in|at|of|with|please|perch|okay|ok|yes|yeah|yep|also|then|and|just|think|really|actually|definitely|probably|today|tonight|tomorrow|now|again|too|instead|${more})\\b`, "g"))); return s.replace(/[.,!]/g, " ").replace(/'/g, "").replace(re, " ").replace(/\s+/g, " ").trim(); };

const WD = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"], DAY = "(?:sun|mon|tues|wednes|thurs|fri|satur)day";
const DAYLIST = new RegExp(`\\b(?:every |each |on )?${DAY}s?(?:(?:\\s*,\\s*(?:and )?| and | or )(?:on |every )?${DAY}s?)*\\b(?: (?:mornings?|nights?|evenings?))?`), PLURAL = new RegExp(`${DAY}s\\b`), DAYS = new RegExp(DAY, "g");
const dowsIn = (s: string): { dows: number[]; rest: string } | null => {
  let m = /\b(?:every|each) (?:single )?(?:day|morning|night|evening|afternoon)\b|\bdaily\b/.exec(s); if (m) return { dows: [0, 1, 2, 3, 4, 5, 6], rest: cutAt(s, m.index, m.index + m[0].length) };
  m = /\b(?:every |each |on )?(?:weekdays?|week ?nights?|work ?days?)\b/.exec(s); if (m && /every|each|s$/.test(m[0])) return { dows: [1, 2, 3, 4, 5], rest: cutAt(s, m.index, m.index + m[0].length) };
  m = /\b(?:every |each |on )(?:the )?weekends?\b/.exec(s); if (m) return { dows: [0, 6], rest: cutAt(s, m.index, m.index + m[0].length) };
  const list = DAYLIST.exec(s);
  if (!list || !(/^(?:every|each)\b|(?:mornings|nights|evenings)$/.test(list[0]) || PLURAL.test(list[0]))) return null;
  return { dows: [...new Set([...list[0].matchAll(DAYS)].map((x) => WD.indexOf(x[0].slice(0, 3))))], rest: cutAt(s, list.index, list.index + list[0].length) };
};
/** "before work", "at lunch", "whenever": a stretch of the day, and where the words sit. */
export function stretchIn(s: string): { part: StretchWord; a: number; b: number } | null {
  const T: [StretchWord, RegExp][] = [
    ["before", /\b(?:before (?:i go to |i leave for |going to )?work|before my shift|before i (?:leave|go in))\b/],
    ["after", /\b(?:after work|after my shift|when i get off(?: work)?|after i get off(?: work)?)\b/],
    ["drive", /\b(?:on (?:the|my) (?:drive|way)(?: (?:in|home|to work|there|back))?|while i(?:'m| am) driving|in the (?:truck|car))\b/],
    ["work", /\b(?:at work|while i(?:'m| am) at work|during work|during my shift|at the church|on my lunch(?: break)?|at lunch(?: ?time)?|over lunch|on my break)\b/],
    ["home", /\b(?:at home|when i(?:'m| am| get) home|at the house|with the family)\b/],
    ["any", /\b(?:any ?time|whenever|no rush|sometime)\b/],
  ];
  for (const [part, re] of T) { const m = re.exec(s); if (m) return { part, a: m.index, b: m.index + m[0].length }; }
  return null;
}
const partOf = (p: string | null | undefined): StretchWord | undefined => (p === "morning" ? "morning" : p === "afternoon" ? "afternoon" : p ? "evening" : undefined);
const NEG = /\b(?:not|no|never|don'?t|won'?t|can'?t|cannot|didn'?t|skip|without|unless|if|instead of|because|when should|did|went|was|were)\b/;

export function extraSaid(said: string, c: ExCtx): ExtraSaid | null {
  const s = said.toLowerCase().replace(/[’]/g, "'").replace(/[.!]+$/, "").replace(/\s+/g, " ").trim(), mine = c.extras ?? [], { today } = c;
  if (!s || s.length > 120) return null;
  const q = /\?$/.test(s) || /^(?:does|did|is|are|am|was|can|could|should|will|what|when|who|how|why|where) (?:i|we|they|he|she|it|the|my|anyone|there)\b|^do (?:i|we|they|you)\b/.test(s), tmrw = addDays(today, 1), late = c.nowMin >= 21 * 60;

  // "What extras can I add tomorrow?", "tomorrow's extras", "pick my extras"
  if (/\bextras\b/.test(s) && !/\b(?:buy|order|call|get|pick up|bring)\b/.test(s)) { const d = dayIn(s, today); return { do: "pick", day: d?.day ?? (/\btoday\b/.test(s) ? today : c.nowMin >= 15 * 60 ? tmrw : today) }; }
  if (q) return null;

  // "My day starts at 6", "I get up at 5:30 now", "I begin my day around 6am now". One day only ("tomorrow at 5") is something else.
  const w = /^(?:so |okay |ok |hey perch |perch )?(?:(?:my|the) (?:day|morning)s?(?: now| usually| always| really)? (?:starts?|begins?|kicks? off)|i(?:'m| am| now| usually| always| actually)* (?:start(?:ing)?|begin(?:ning)?) (?:my|the|every|each) (?:days?|mornings?)|i(?:'m| am| now| usually| always| actually)* (?:get(?:ting)? up|wake up|waking up|up)|(?:start|begin) my day) (?:now )?(?:at|around|about|by|closer to)(?: about| around)? (.+)$/.exec(s);
  if (w && !dayIn(w[1].replace(/\b(?:every|each) (?:day|morning)\b/, ""), today)) {
    const x = w[1].replace(/\b(?:every|each) (?:day|morning)\b|\b(?:now|these days|most days|from now on|in the morning|usually|instead)\b/g, " ").replace(/\s+/g, " ").trim(), t = timeIn(/^\d/.test(x) ? `at ${x}` : x);
    if (t && !left(cutAt(/^\d/.test(x) ? `at ${x}` : x, t.a, t.b), "about|around|ish|or|so")) { const m = (t.start.h % 12) * 60 + t.start.m; if (t.start.ap !== "pm" && t.start.h <= 12 && m >= 3 * 60 && m < 12 * 60) return { do: "wake", at: `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}` }; }
  }

  // "Lay out my day", "lay it all out for me", "arrange my evening"
  const l = /^(?:(?:can|could) you |please |perch |just |go ahead and |help me )*(?:lay out|arrange|organi[sz]e|sort out|set up|figure out|plan(?: out)?) (?:my |the |all of )?(?:day|today|tomorrow|evening|morning|afternoon|night|tonight|things?|pieces?|stuff|everything)(?: for me)?(?: (?:today|tomorrow|tonight))?(?: for me)?$|^(?:(?:can|could) you |please |perch |just |go ahead and )*lay (?:it|them|everything|my day|today|tomorrow|things)(?: all)? out(?: for me)?(?: (?:today|tomorrow))?(?: for me)?$/.exec(s);
  if (l) return { do: "layout", day: /\btomorrow\b/.test(s) ? tmrw : today };

  const n = s.length <= 90 ? nameIn(s, mine) : null; if (!n) return null;
  const rest = cutAt(s, n.a, n.b);

  // "Stop asking me about study", "you can ask about the gym again"
  if (/\b(?:ask(?:ing)?|offer(?:ing)?|suggest(?:ing)?|remind(?:ing)?|bug(?:ging)?|bring(?:ing)? up|show(?:ing)?)\b/.test(rest) && /\b(?:ask|offer|suggest|bug|bring|show)/.test(rest)) {
    if (left(rest, "stop|quit|dont|do|not|no|longer|need|want|wanna|like|be|ask|asking|asked|offer|offering|suggest|suggesting|bug|bugging|bring|bringing|up|show|showing|about|anymore|any|more|start|have|every|night|day|keep|go|ahead|back")) return null;
    return { do: "ask", key: n.key, on: !/\b(?:stop|quit|don'?t|do not|no longer|anymore)\b/.test(rest) };
  }
  // "Take study off tonight", "remove the gym from tomorrow"
  const offs = /\b(?:take|pull|remove|get|drop)\b/.test(rest) && /\b(?:off|from|out)\b|\bremove\b|\bdrop\b/.test(rest) && !/\bget (?:to|in)\b/.test(rest);
  if (offs && !/\b(?:every|each)\b/.test(rest) && !dowsIn(rest)) { const d = dayIn(rest, today), r = d ? cutAt(rest, d.a, d.b) : rest; return left(r, "take|pull|remove|get|drop|off|from|out|day|list") ? null : { do: "off", key: n.key, day: d?.day ?? today }; }
  if (NEG.test(rest)) return null;
  // "Move study to tomorrow", "save the gym for Friday": tonight's goes, that day's comes.
  if (/^(?:(?:please|can you|could you|let'?s) )*(?:move|push|bump|shift|save|hold|put off|switch) +(?:off )?(?:to|till|until|for) /.test(rest.replace(/\s+/g, " "))) {
    const to = rest.replace(/^.*?\b(?:to|till|until|for) /, ""), dd = dayIn(to, today);
    return dd && dd.day > today && !left(cutAt(to, dd.a, dd.b), "back|night") ? { do: "add", key: n.key, day: dd.day, from: today, ...(partOf(dd.part) ? { part: partOf(dd.part) } : {}) } : null;
  }

  // "Study every Tuesday at 8", "put the gym on Mondays and Wednesdays"
  const e = dowsIn(rest), GO = "want|wanna|like|need|have|has|gotta|got|should|must|love|be|go|going|gonna|get|getting|do|doing|hit|hitting|head|heading|put|add|include|fit|squeeze|make|making|plan|planning|schedule|start|starting|out|back|time|some|day|there";
  if (n.key === "gym" && /\b(?:have|has|got|make|plan|schedule|start|out|back|time|there|need|include)\b/.test(rest) && !/\b(?:go|going|get|hit|head|workout)\b/.test(rest) && !/work/.test(s.slice(n.a, n.b))) return null; // the church has a gym too: "we have the gym Friday" is about that one
  if (e?.dows.length) {
    const t = timeIn(e.rest), r = t ? cutAt(e.rest, t.a, t.b) : e.rest;
    return left(r, `${GO}|by|itself|automatically|always|without|asking|morning|night|evening`) || t?.end ? null : { do: "every", key: n.key, dows: e.dows, ...(t ? { at: t.start } : {}) };
  }
  // "Study tonight", "I want to work out tomorrow morning", "put my devotional on tomorrow", "gym before work Friday"
  const st = stretchIn(rest), rA = st ? cutAt(rest, st.a, st.b) : rest, loosePart = /\b(?:(?:first thing )?in the (morning|afternoon|evening)|at (night))\b/.exec(rA), inThe = loosePart && !dayIn(rA, today) ? loosePart : null; // "in the morning", said tonight: tomorrow's
  const r0 = inThe ? cutAt(rA, inThe.index, inThe.index + inThe[0].length) : rA, d = inThe ? null : dayIn(r0, today), more: string[] = []; let r1 = d ? cutAt(r0, d.a, d.b) : r0;
  if (d) for (let x = dayIn(r1, today); x && more.length < 6; x = dayIn(r1, today)) { if (!/^(?:\s|,|and)*$/.test(r1.slice(Math.min(x.a, d.a), x.a)) || x.day < today) break; let y = x.day; while (y < (more.at(-1) ?? d.day)) y = addDays(y, 7); if (y !== d.day && !more.includes(y)) more.push(y); r1 = cutAt(r1, x.a, x.b); } // "Monday and Wednesday": that Monday, and the Wednesday after it
  const t = timeIn(r1, d), r2 = t ? cutAt(r1, t.a, t.b) : r1;
  if (t?.end || left(r2, `${GO}|first|thing|early`) || (d && d.day < today)) return null;
  const said1 = /\b(?:put|add|include|want|wanna|like|need|should|gotta|have to|fit|squeeze|plan|schedule|let'?s)\b/.test(rest), bareName = !rest.trim();
  if (!d && !t && !st && !inThe && !said1 && !bareName) return null; // "I'm going to the gym": he's on his way
  const part = st?.part ?? partOf(d?.part ?? inThe?.[1] ?? inThe?.[2]) ?? (/\btonight\b/.test(rest) ? "evening" : undefined);
  return { do: "add", key: n.key, day: d?.day ?? (late || (inThe?.[1] === "morning" && c.nowMin >= 10 * 60) ? tmrw : today), ...(t ? { at: t.start } : {}), ...(part && !t ? { part } : {}), ...(more.length ? { more } : {}) };
}

/** "Study tonight and gym tomorrow": two of them. Said back so each half stands on its own. */
export function twoExtras(said: string, c: ExCtx): string | null {
  const m = /^(.+?),? and (.+)$/i.exec(said.replace(/[.!]+$/, "")); if (!m || !extraSaid(m[1], c) || !extraSaid(m[2], c)) return null;
  return `${m[1]} and ${nameIn(m[2].toLowerCase(), c.extras ?? [])?.a === 0 ? "do " : ""}${m[2]}`;
}

/* ---------- one of his things, into a stretch ---------- */
const PARTW: [StretchWord, RegExp][] = [["evening", /\b(?:tonight|this evening|(?:tomorrow|in the) (?:night|evening)|at night)\b/], ["afternoon", /\b(?:this afternoon|(?:tomorrow|in the) afternoon)\b/], ["morning", /\b(?:this morning|(?:tomorrow|in the) morning)\b/]];
/** "tonight", "tomorrow afternoon", "before work": which stretch the words mean, if any. */
export const partIn = (s: string): StretchWord | null => stretchIn(s.toLowerCase())?.part ?? PARTW.find(([, re]) => re.test(s.toLowerCase()))?.[0] ?? null;
/** "Do the garbage cans after work", "move BambooHR to before work tomorrow", "leave the mopping for tonight". He has to have it on his list
    already (extra-acts checks); if not, it's read like anything else he says. */
export function stretchMove(said: string, today: string): { what: string; part: StretchWord; day: string; raw: string } | null {
  const s = said.toLowerCase().replace(/[.!]+$/, "").replace(/\s+/g, " ").trim();
  const m = /^(?:(?:i(?:'ll| will)|let'?s|can you|could you|please|i want to|i(?:'m| am) (?:going to|gonna)) )*(?:move|put|do|leave|save|push|bump|shift|slide|keep|hold|set|switch|bring|get to|knock out)(?: off)? (.+)$/.exec(s); if (!m) return null;
  const st = stretchIn(m[1]), d0 = dayIn(m[1], today), part = st?.part ?? partIn(m[1]); if (!part) return null;
  let what = st ? cutAt(m[1], st.a, st.b) : m[1]; const d = st ? dayIn(what, today) : d0; if (d) what = cutAt(what, d.a, d.b);
  if (timeIn(what) || /\b(?:to|at|till|until|by) (?:about |around )?(?:\d|noon|midnight)/.test(what) || (d && d.day < today)) return null;
  what = what.replace(/\b(?:to|for|until|till|on|in|at|back|off|up|down)\s*$/g, "").replace(/\s+(?:to|for|until|till)\s*$/, "").replace(/^(?:the|my|our|that|this|all the|all my)\s+/, "").trim();
  return what && what.split(" ").length <= 8 && !/^(?:it|that|this|them|everything|all|those|these)$/.test(what) ? { what, part, day: d?.day ?? today, raw: said } : null;
}
