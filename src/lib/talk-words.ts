/* Talk to Perch, the words (Dec 10). What he said → what he means. Pure: no database, so it's easy to test.
   The phone does everyday things itself (src/lib/talk.ts); anything it doesn't know goes to Claude. */
import { addDays } from "./time";
import { dowOf } from "./week";
import type { DayKind } from "./week";
import { affordQ, type AffordQ } from "./afford";
import { planOf, type Plan } from "./plan-words";

export type AskWhat = "next" | "today" | "tomorrow" | "leave" | "bills" | "free" | "meetings";
/** A clock time he said: "8:30", "8pm", "noon". `ap` when he said it (or "tonight" did). */
export interface Said { h: number; m: number; ap: "am" | "pm" | null }
export type Intent =
  | { k: "none" }
  | { k: "help" } | { k: "thanks" } | { k: "hello" }
  | { k: "workouts"; on: boolean }
  | { k: "steps"; on: boolean }
  | { k: "day"; day: string; kind: DayKind }
  | { k: "move"; day: string; what: string; to?: Said; by?: number }
  | { k: "skip"; day: string; what: string }
  | { k: "weekly_off"; dow: number; what: string }
  | { k: "ask"; q: AskWhat; day: string }
  | { k: "paid"; bill: string }
  | { k: "bill_amount"; bill: string; amount: number }
  | { k: "task"; text: string; sure: boolean }
  | { k: "dump"; text: string }
  | { k: "afford"; q: AffordQ }
  | { k: "plan"; plan: Plan }
  | { k: "planweek" }
  | { k: "pray"; text: string; notes?: string }
  | { k: "prayers" }
  | { k: "claude"; text: string };

export interface Ctx { today: string; bills?: string[] }

const WD = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const WD_RE = "(sun|mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?)(?:day)?";
const wdIndex = (w: string) => WD.findIndex((d) => d.startsWith(w.slice(0, 3)));

export const norm = (t: string) =>
  t.replace(/[‘’‛]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();

/** "today", "tonight", "tomorrow", "friday", "next tuesday": the day it means, and the words without it. */
export function dayRef(s: string, today: string): { day: string | null; rest: string; night: boolean } {
  let m = /\b(tonight|today|this (?:morning|afternoon|evening))\b/.exec(s);
  if (m) return { day: today, rest: cut(s, m), night: /tonight|evening/.test(m[1]) };
  m = /\b(tomorrow|tmrw|tmr)( (?:night|morning|evening))?\b/.exec(s);
  if (m) return { day: addDays(today, 1), rest: cut(s, m), night: /night|evening/.test(m[2] || "") };
  m = new RegExp(`\\b(?:(on|this|next) )?${WD_RE}\\b`).exec(s);
  if (m && (/day$/.test(m[0]) || m[1])) {
    let n = (wdIndex(m[2]) - dowOf(today) + 7) % 7;
    if (m[1] === "next" && n === 0) n = 7;
    return { day: addDays(today, n), rest: cut(s, m), night: false };
  }
  return { day: null, rest: s, night: false };
}
const cut = (s: string, m: RegExpExecArray) => (s.slice(0, m.index) + " " + s.slice(m.index + m[0].length)).replace(/\s+/g, " ").trim();

/** "every friday" / "on fridays" / "fridays": the weekday, for a change to his usual week. */
function weekly(s: string): { dow: number; rest: string } | null {
  const m = new RegExp(`\\b(?:on |every |each )?${WD_RE}s\\b|\\b(?:every|each) ${WD_RE}\\b`).exec(s);
  if (!m) return null;
  return { dow: wdIndex(m[1] || m[2]), rest: cut(s, m) };
}

const REL = /\b(?:(back|later|forward|up|earlier|ahead|out)\s+)?(?:by\s+)?(an?\s+hour|half\s+an?\s+hour|(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)|(\d{1,3})\s*(?:minutes?|mins?|m))\b(?:\s+(later|earlier|back|forward|sooner|ahead))?/;
const TIME = /(?:^|\s)(?:(?:at|to|till|until|for|by|around|from)\s+)?(noon|midnight|(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?|am|pm|a|p)?)(?=\s|$)/;

export function saidTime(s: string): { t: Said; rest: string } | null {
  const m = TIME.exec(s);
  if (!m) return null;
  let t: Said;
  if (m[1] === "noon") t = { h: 12, m: 0, ap: "pm" };
  else if (m[1] === "midnight") t = { h: 0, m: 0, ap: "am" };
  else {
    const h = +m[2], mm = m[3] ? +m[3] : 0;
    if (h > 23 || mm > 59) return null;
    const ap = m[4] ? (m[4][0] === "a" ? "am" : "pm") : null;
    if (ap && (h < 1 || h > 12)) return null;
    t = { h, m: mm, ap: h > 12 ? null : ap };
  }
  return { t, rest: (s.slice(0, m.index) + " " + s.slice(m.index + m[0].length)).replace(/\s+/g, " ").trim() };
}

/** Minutes after midnight for a time he said, near the block's own time when he didn't say AM or PM. */
export function resolveTime(t: Said, near: number, night = false): number {
  if (t.h > 12) return t.h * 60 + t.m;
  const base = (t.h % 12) * 60 + t.m;
  const am = base, pm = base + 12 * 60;
  if (t.ap === "am") return am;
  if (t.ap === "pm" || night) return pm;
  return Math.abs(am - near) <= Math.abs(pm - near) ? am : pm;
}

/* ---------- blocks he can name ---------- */
export const ALIASES: [string, RegExp][] = [
  ["study", /^(study|studying|study time|school|homework|reading|lesson)$/],
  ["wind", /^(wind ?down|bed ?time|bed|lights out)$/],
  ["shutdown", /^(shut ?down)$/],
  ["morning", /^(morning|morning routine|morning block|quiet time)$/],
  ["gym", /^(gym|workout|lift|lifting|training|exercise|the gym)$/],
  ["family", /^(family|family time|home|home time|abby|abby time|home with abby)$/],
  ["work", /^(work|my shift|shift)$/],
  ["handyman", /^(handyman|handyman jobs?|jobs?)$/],
  ["drive-in", /^(drive to work|commute|drive in)$/],
  ["drive-home", /^(drive home)$/],
];
export const aliasOf = (what: string) => ALIASES.find(([, re]) => re.test(what))?.[0] ?? null;
const clean = (s: string) => s.replace(/^(?:(?:the|my|our|today'?s|tonight'?s|tomorrow'?s|this|that)\s+)+/, "").replace(/\s+(?:block|please|for me|again)$/, "").replace(/[.,!?]+$/, "").trim();

/* ---------- questions ---------- */
const QWORD = /^(what|whats|what's|when|where|how|hows|how's|do|does|did|is|are|am|any|anything|which|who|will|should|can|could|would|tell me|show me|give me|got)\b/;
const isQuestion = (raw: string, s: string) => /\?\s*$/.test(raw) || QWORD.test(s);

function ask(s: string, q: boolean, today: string): Intent | null {
  const d = dayRef(s, today);
  const bare = s.replace(/[?.!]+$/, "").trim();
  // Asking for information, not for something to be done ("can you move…" goes to Claude).
  const info = q && /^(what|whats|what's|when|how|hows|how's|anything|any|am i|do i|have i|show me|tell me|give me|got|is there|are there)\b/.test(s)
    && !/\b(move|cancel|book|schedule|add|remind|find|change|reschedule|email|text|call|write|draft|help me|should i)\b/.test(s);
  if (/^(next|what'?s next|whats next|now|what now)$/.test(bare) || (q && /\b(what'?s next|whats next|what now|what'?s now|what am i (doing|supposed to)|what should i (do|be doing)( now)?|where should i be|up next|next up|on now)\b/.test(s)))
    return { k: "ask", q: "next", day: today };
  if (q && /\b(when (do|should|can|must|will) i (leave|head out|go|get going|need to leave)|leave by|when to leave|time to leave)\b/.test(s))
    return { k: "ask", q: "leave", day: d.day ?? today };
  if (/^(bills?|my bills|bills due)$/.test(bare) || (info && /\b(bills?|owe|payments? due|anything due|due this week)\b/.test(s)))
    return { k: "ask", q: "bills", day: today };
  if (info && /\b(free|free time|open time|gaps?|any time|a break)\b/.test(s))
    return { k: "ask", q: "free", day: d.day ?? today };
  if (/^(meetings|calendar)$/.test(bare) || (info && /\b(meetings?|appointments?|on my calendar)\b/.test(s)))
    return { k: "ask", q: "meetings", day: d.day ?? today };
  const onlyDay = d.day && words(d.rest.replace(/[?.!]/g, "").replace(/^(what'?s|whats|what is|how'?s|hows|how is|and)\b/, "").trim()) === 0;
  if (/^(tomorrow|tmrw)$/.test(bare) || (info && d.day && d.day !== today && (onlyDay || /\b(look|looking|plan|anything|have|got|on|like)\b/.test(s))))
    return { k: "ask", q: "tomorrow", day: d.day ?? addDays(today, 1) };
  if (/^(today|my day|schedule|the plan)$/.test(bare) || (info && /\b(my day|today|the day|rest of (the|my) day|left today|this (afternoon|evening)|tonight|schedule|plan)\b/.test(s)))
    return { k: "ask", q: "today", day: today };
  return null;
}

/* ---------- tasks ---------- */
const TASK_LEAD = /^(?:(?:please|hey nest|nest)[, ]+)?(remind me to|reminder to|reminder:?|remember to|don'?t (?:let me )?forget to|don'?t forget|i need to|i have to|i gotta|i've got to|i got to|need to|have to|gotta|todo:?|to do:?|add (?:a )?task:?|new task:?|task:?|add)\s+/;
const TASK_VERB = /^(call|text|email|e-mail|message|buy|pick up|grab|get|pay|send|book|schedule|fix|repair|order|return|clean|finish|write|check|look into|look at|mow|measure|quote|go to|drop off|bring|take|replace|install|paint|print|sign|submit|renew|cancel|clear|wash|vacuum|update|follow up|reply|respond|ask|tell|meet|plan|read|prep|prepare|sort|file|research|ship|sell|list|post|finish up|start on|work on|set up|hang|patch|caulk|seal|haul|deliver|invoice|bill|charge|pray|visit)\b/;
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

/** A long line with several things in it ("…Tuesday. I'll need a tarp and then…"). */
export function looksLikeMany(t: string, pieces?: (t: string) => string[]): boolean {
  if (t.length <= 40) return false;
  if (pieces) return pieces(t).length >= 2;
  return (t.match(/[.;!?]\s+\S/g) || []).length >= 2;
}

/** What he said → what he means. `pieces` is the dump's splitter (passed in, so this stays pure). */
export function understand(raw: string, ctx: Ctx, pieces?: (t: string) => string[]): Intent {
  const said = norm(raw);
  if (!said) return { k: "none" };
  const s = said.toLowerCase();
  const plain = s.replace(/[.!]+$/, "").trim();
  const q = isQuestion(said, s);
  const today = ctx.today;

  if (/^(help|\?|what can (you|i) (do|say|ask)( here)?|how do i (use|talk to) (this|you|nest)|what do you do)\??$/.test(plain)) return { k: "help" };
  if (/^(thanks|thank you|thx|ty|ok|okay|k|cool|great|nice|perfect|awesome|got it|sounds good|appreciate it|good|done)( (nest|so much|man|buddy|again))?!*$/.test(plain)) return { k: "thanks" };
  if (/^(hi|hey|hello|yo|good (morning|afternoon|evening)|morning|evening)( (nest|there|buddy))?!*$/.test(plain)) return { k: "hello" };

  // His prayer list (Dec 12): "pray for Sarah's mom: surgery Friday at 8", "add the Harpers to my prayer list".
  if (/^(?:(?:open|show|see|view|pull up)\s+)?(?:me\s+)?(?:my|the)?\s*prayer\s*list\??$|^(?:my\s+)?prayers\??$|^what(?:'s| is) on my prayer list\??$/.test(plain)) return { k: "prayers" };
  const pr = prayerOf(said);
  if (pr) return { k: "pray", ...pr };

  // "Can we eat out tonight?" "Can we afford hockey tickets + an adventure?" (Dec 11): the budget answers.
  const aq = affordQ(said);
  if (aq) return { k: "afford", q: aq };

  // "Plan my week" (Dec 11): the Sunday plan, any time.
  if (/^(?:(?:let'?s|help me|time to|i want to|can we|can you help me|i need to|go)\s+)?plan (?:out )?(?:my|the|this|next) week\b|^(?:weekly plan|plan week|week plan|plan the week|plan your week)$/.test(plain.replace(/\?$/, ""))) return { k: "planweek" };

  // Steps on the quiet blocks, and workouts on gym days (both also in Settings).
  if (/\bsteps\b/.test(s) && !/\bstep (by|one)\b/.test(s)) {
    if (/\b(hide|no|drop|turn off|stop showing|don'?t (show|want|need)|without|remove|get rid of|lose|less)\b/.test(s)) return { k: "steps", on: false };
    if (/\b(show|bring back|turn on|want|add|put back|give me)\b/.test(s)) return { k: "steps", on: true };
  }
  const someDay = dayRef(s, today).day;
  if (/\b(workouts?|gym|lifting|lifts)\b/.test(s) && !someDay && !weekly(s)) {
    if (/\b(turn off|stop|hide|no more|don'?t (show|want|need|put|do)|remove|get rid of|disable|pause|off)\b/.test(s)) return { k: "workouts", on: false };
    if (/\b(turn on|bring back|show|resume|enable|put back|on again|back on)\b|\bon$/.test(s)) return { k: "workouts", on: true };
  }

  // Questions Perch can answer here.
  if (q || words(plain) <= 2) { const a = ask(s, q, today); if (a) return a; }

  // Bills: "paid chase", "chase is paid", "T-Mobile is $92 this month".
  const bills = ctx.bills ?? [];
  if (bills.length) {
    let m = /^(?:i )?(?:just |already )?paid (?:off )?(?:the |my )?(.+?)(?: bill| card)?(?: today| yesterday| already)?$/.exec(plain)
      || /^(?:the |my )?(.+?)(?: bill| card)? (?:is |was |got |has been )?paid(?: off)?(?: today| yesterday| already)?$/.exec(plain);
    if (m && billMatch(m[1], bills)) return { k: "paid", bill: billMatch(m[1], bills)! };
    m = /^(?:the |my )?(.+?)(?: bill)? (?:is|was|will be|came to|comes to|costs?|is going to be) \$?(\d+(?:\.\d{1,2})?)(?: dollars| bucks)?(?: this month| now)?$/.exec(plain);
    if (m && billMatch(m[1], bills)) return { k: "bill_amount", bill: billMatch(m[1], bills)!, amount: +m[2] };
  }

  // A plan with a day: "coffee with Marty Friday 3:30 at Java", "dentist Thursday at 3" → his calendar (Dec 11).
  if (!q) { const p = planOf(said, today); if (p) return { k: "plan", plan: p }; }

  if (!q) {
    // "I'm off tomorrow", "Friday is a handyman day", "back to normal today".
    const d = dayRef(s, today);
    if (d.day && !TASK_VERB.test(s)) {
      const kind: DayKind | null =
        /\b(day off|off day|sick day|rest day|free day|i'?m off|i am off|im off|i'?m sick|i am sick|(?:take|taking) (?:the day |it )?off|(?:is|'s) off|off work)\b/.test(s) ? "off"
        : /\b(handyman day|(?:is|'s|be|make \w+) (?:a )?handyman\b|doing handyman|handyman (?:today|tomorrow|on))\b/.test(s) || /\bhandyman day\b/.test(s) ? "handyman"
        : /\b(work ?day|i'?m working|i am working|im working|working (?:today|tomorrow|on|this)|i have work|i work (?:today|tomorrow|on|this)|(?:is|'s) a work)\b/.test(s) ? "work"
        : /\b(back to (?:normal|usual)|(?:is|'s|be) (?:a )?(?:normal|usual|regular)(?: day)?|normal day|usual day|regular day)\b/.test(s) ? "usual"
        : null;
      if (kind) return { k: "day", day: d.day, kind };
    }

    // "No study on Fridays": off his usual week.
    const wk = weekly(s);
    if (wk && /\b(no|not|skip|drop|stop|cancel|remove|without|don'?t)\b/.test(s)) {
      const what = clean(wk.rest.replace(/\b(no more|no|not|skip|drop|stop|cancel|remove|without|i don'?t|don'?t|do|have|any|anymore|on)\b/g, " ").replace(/\s+/g, " ").trim());
      if (what) return { k: "weekly_off", dow: wk.dow, what };
    }

    // "Skip study tonight", "no gym today".
    const sk = /^(?:let'?s |i'?ll |i'?m |i will |gonna |going to )?(skip|skipping|cancel|drop|scrap|ditch|bail on|no|not doing|forget|pass on)\s+(.+)$/.exec(plain);
    if (sk) {
      const d2 = dayRef(sk[2], today);
      const what = clean(d2.rest);
      if (what && (d2.day || aliasOf(what)) && words(what) <= 4 && !TASK_VERB.test(what)) return { k: "skip", day: d2.day ?? today, what };
    }

    // "Push study to 8:30", "move the gym to 6 tomorrow", "study at 9 tonight", "push study back an hour".
    const mv = /^(move|push|shift|bump|slide|reschedule|put|change|start|make|do|set)\s+(.+)$/.exec(plain);
    const body = mv ? mv[2] : plain;
    const d3 = dayRef(body, today);
    let rest = d3.rest, by: number | undefined, to: Said | undefined;
    const r = REL.exec(rest);
    if (r && mv) {
      const mins = /half/.test(r[2]) ? 30 : /^an? hour/.test(r[2]) ? 60 : r[3] ? Math.round(parseFloat(r[3]) * 60) : +(r[4] || 0);
      const back = /^(up|earlier|ahead|sooner)$/.test(r[1] || "") || /^(earlier|sooner|ahead)$/.test(r[5] || "");
      by = back ? -mins : mins;
      rest = cut(rest, r);
    } else {
      const t = saidTime(rest);
      if (t) { to = t.t; rest = t.rest; }
    }
    if (by != null || to) {
      const what = clean(rest.replace(/\b(back|later|earlier|forward|up)\b/g, " ").replace(/\s+/g, " "));
      const known = aliasOf(what);
      const strong = mv && /^(move|push|shift|bump|slide|reschedule)$/.test(mv[1]);
      if (what && (known || (strong && words(what) <= 5))) {
        if (to && d3.night && to.ap == null && to.h <= 12) to = { ...to, ap: "pm" };
        return { k: "move", day: d3.day ?? today, what, ...(to ? { to } : {}), ...(by != null ? { by } : {}) };
      }
    }
  }

  // Tasks: "remind me to…", "call Dave tomorrow", or a short note.
  const lead = TASK_LEAD.exec(said.toLowerCase());
  if (lead && !q) return { k: "task", text: tidy(said.slice(lead[0].length)), sure: true };
  if (looksLikeMany(said, pieces)) return { k: "dump", text: said };
  if (q) return { k: "claude", text: said };
  if (TASK_VERB.test(s)) return { k: "task", text: tidy(said), sure: true };
  if (words(plain) <= 8 && !/^(i|i'm|im|i've|we|we're|it|it's|this|that|my)\b/.test(s)) return { k: "task", text: tidy(said), sure: false };
  return { k: "claude", text: said };
}

const tidy = (t: string) => { const x = t.replace(/\s+to my (list|tasks|inbox)$/i, "").trim(); return x.charAt(0).toUpperCase() + x.slice(1); };

/** "chase" → "Chase Card" (a word of the bill's name starts with what he said). */
/** "Pray for X", "prayer request: X", "add X to my prayer list" → the prayer, and any specifics after a colon or dash. */
export function prayerOf(said: string): { text: string; notes?: string } | null {
  const t = norm(said).replace(/[.!]+$/, "");
  const m =
    /^(?:please\s+)?(?:add\s+(?:a\s+)?)?prayer(?:\s+request(?:\s+for)?\s*[:\-–—]?|\s+for|\s*[:\-–—])\s*(.+)$/i.exec(t) ?? // not "prayer meeting Thursday"
    /^(?:i\s+(?:need|want|have|got)\s+to\s+|(?:please\s+)?remember\s+to\s+|remind\s+me\s+to\s+|let'?s\s+|please\s+)?pray\s+(?:for|about|over)\s+(.+)$/i.exec(t) ??
    /^(?:add|put)\s+(.+?)\s+(?:to|on)\s+(?:my|the|our)\s+prayer\s+list$/i.exec(t) ??
    /^(.+?)\s+(?:goes\s+)?on\s+(?:my|the)\s+prayer\s+list$/i.exec(t);
  if (!m) return null;
  const all = m[1].trim();
  const cut = /\s*(?::|—|–|\s-\s|\.\s+)\s*/.exec(all);
  const text = (cut ? all.slice(0, cut.index) : all).trim();
  const notes = cut ? all.slice(cut.index + cut[0].length).trim() : "";
  if (!text) return null;
  return notes ? { text, notes: notes.charAt(0).toUpperCase() + notes.slice(1) } : { text };
}

export function billMatch(said: string, names: string[]): string | null {
  const w = said.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\b(the|my|bill|card|payment)\b/g, " ").replace(/\s+/g, " ").trim();
  if (!w) return null;
  const flat = (n: string) => n.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  const sq = (n: string) => flat(n).replace(/ /g, "");
  return names.find((n) => flat(n) === w || sq(n) === w.replace(/ /g, ""))
    ?? names.find((n) => flat(n).startsWith(w) || (w.length >= 3 && sq(n).startsWith(w.replace(/ /g, ""))))
    ?? names.find((n) => flat(n).split(" ").some((x) => x.length >= 3 && (x.startsWith(w) || w.startsWith(x))))
    ?? names.find((n) => w.length >= 4 && flat(n).includes(w))
    ?? null;
}

/* ---------- a few words back ---------- */
const DAYW = (day: string, today: string) => (day === today ? "today" : day === addDays(today, 1) ? "tomorrow" : WD[dowOf(day)][0].toUpperCase() + WD[dowOf(day)].slice(1));
export const dayWord = DAYW;
/** "15:30" → "3:30 PM" */
export const clock = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return `${((h + 11) % 12) + 1}${m ? ":" + String(m).padStart(2, "0") : ""} ${h < 12 ? "AM" : "PM"}`; };
export const KIND_WORDS: Record<DayKind, string> = { off: "a day off", handyman: "a handyman day", work: "a work day", usual: "your usual day" };

/** What Perch will do with it, shown under the box while he types (so nothing happens by surprise). */
export function preview(i: Intent, today: string, labels: string[] = []): string {
  switch (i.k) {
    case "none": case "thanks": case "hello": return "";
    case "help": return "Shows what Perch understands";
    case "workouts": return i.on ? "Turns workouts on" : "Turns workouts off";
    case "steps": return i.on ? "Brings the steps back" : "Hides the steps";
    case "day": return `Makes ${DAYW(i.day, today)} ${KIND_WORDS[i.kind]}`;
    case "move": return `Moves ${i.what}${i.by != null ? ` ${Math.abs(i.by)} min ${i.by > 0 ? "later" : "earlier"}` : ""} · ${DAYW(i.day, today)}`;
    case "skip": return `Skips ${i.what} · ${DAYW(i.day, today)}`;
    case "weekly_off": return `No ${i.what} on ${WD[i.dow][0].toUpperCase() + WD[i.dow].slice(1)}s`;
    case "ask": return "Perch answers right here";
    case "paid": return `Marks ${i.bill} paid`;
    case "bill_amount": return `Sets ${i.bill} to $${i.amount}`;
    case "task": return ["Adds a task", ...labels].join(" · ");
    case "dump": return "A few things · Perch offers to sort them";
    case "afford": return i.q.amount != null ? `Checks the budget · $${i.q.amount}` : "Checks the budget";
    case "plan": return i.plan.start ? `Adds to your calendar · ${DAYW(i.plan.day, today)} ${clock(i.plan.start)}` : `Adds to your calendar · ${DAYW(i.plan.day, today)} · asks the time`;
    case "planweek": return "Opens Plan your week";
    case "pray": return i.notes ? "Adds to your prayer list · with a note" : "Adds to your prayer list";
    case "prayers": return "Opens your prayer list";
    case "claude": return "Goes to Claude";
  }
}
