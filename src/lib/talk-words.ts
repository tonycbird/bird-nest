/* Talk to Perch, the words (Dec 10). What he said → what he means. Pure: no database, so it's easy to test.
   The phone does everyday things itself (src/lib/talk.ts); anything it doesn't know goes to Claude. */
import { extraSaid, stretchMove, twoExtras, type ExtraSaid, type Named, type StretchWord } from "./extra-words";
import { addDays } from "./time";
import { dowOf } from "./week";
import type { DayKind } from "./week";
import { affordQ, type AffordQ } from "./afford";
import { moneyQ, type MoneyQ } from "./money-words";
import { bucketSaid, type BucketAct } from "./bucket-words";
import { isPlanTitle, planOf, type Plan } from "./plan-words";
import { bareOf, hear } from "./hear";
import { clockMins, dayIn, timeIn, weekdayOn, type Clock } from "./when";
import { isChore, unGerund } from "./verbs";
import { dateDayWords } from "./dateday";
import { listAsk, listSaid, type ListAsk, type NewList } from "./lists";
import { dateNamed, dateSaid, type KeptDate } from "./dates";
import { blockSaid, dueDay, studiedSaid, studySaid } from "./study";
import { jobSaid, type Job, type JobSaid } from "./jobs";
import { debtSaid, type Debt, type DebtSaid } from "./debt";
import { moreOf, type More } from "./more-words";
import { aheadAsk, dueSaid, type AheadAsk } from "./headsup";
import { keepSaid, type Keep } from "./guard";
import { aboutOf, factAsk, find, forgetOf, lastTimeOf, rememberOf, terms } from "./remember";
import { eachDay, everydayOf, plainly, type DayPart } from "./everyday";
import { prayerOf } from "./pray-words";

export type AskWhat = "next" | "today" | "tomorrow" | "leave" | "bills" | "free" | "meetings" | "week" | "freeweek" | "done" | "doneweek" | "waiting" | "weather" | "work" | "off" | "clock" | "dates" | "hours" | "late" | "weekend" | "start" | "sun" | "date" | "one";
/** A clock time he said: "8:30", "8pm", "noon". `ap` when he said it (or "tonight" did). */
export interface Said { h: number; m: number; ap: "am" | "pm" | null }
export type Intent =
  | { k: "none" }
  | { k: "help"; more?: boolean } | { k: "thanks" } | { k: "hello" }
  | { k: "workouts"; on: boolean }
  | { k: "steps"; on: boolean }
  | { k: "day"; day: string; kind: DayKind; to?: string } // to: several days off, the last one
  | { k: "move"; day: string; what: string; to?: Said; by?: number; dayless?: boolean } // dayless: no day said ("move my meeting with TJ to 7")
  | { k: "skip"; day: string; what: string }
  | { k: "weekly_off"; dow: number; what: string }
  | { k: "ask"; q: AskWhat; day: string; part?: DayPart }
  | { k: "paid"; bill: string }
  | { k: "bill_amount"; bill: string; amount: number }
  | { k: "task"; text: string; sure: boolean; remind?: boolean }
  | { k: "remind"; text: string; inMin: number }
  | { k: "remindAt"; text: string; place: "work" | "home" | "off" | "before" }
  | { k: "here"; where: "home" | "work" | "gym" | "up" | "leaving" | "back" }  // "I'm home" (Dec 29)
  | { k: "night" }
  | { k: "running"; mins: number | null; to: string | null }                  // "I'm running 20 minutes late"
  | { k: "chat"; what: "how" | "praise" | "love" | "who" | "there" | "bad" | "listening" | "mind" | "verse" | "me" | "new" | "sick" | "ache" }
  | { k: "shift"; day: string; start: Clock | null; end: Clock | null }       // "I work 10 to 6 Saturday"
  | { k: "swapdays"; a: string; b: string }
  | { k: "latework"; day: string } | { k: "same"; day: string } | { k: "maps"; to: string } | { k: "math"; text: string } | { k: "clearchat" } | { k: "listof"; kind: "calls" | "errands" | "buy"; place: string | null }
  | { k: "groc"; do: "show" | "clear" | "off" | "got"; items: string[]; raw: string }
  | { k: "startlist"; name: string; steps: string }
  | { k: "clearday"; day: string; part: DayPart | null }
  | { k: "extra"; x: ExtraSaid }                    // "study tonight", "devotional every morning", "lay out my day" (Dec 30)
  | { k: "put"; what: string; part: StretchWord; day: string; raw: string } // "do the garbage cans after work"
  | { k: "said"; text: string; was: Intent }      // a plain statement: the dump's ears read it, else what it would have been
  | { k: "wake"; at: string; day: string | null }
  | { k: "done"; what: string; win: string; ago?: number }
  | { k: "undo" }
  | { k: "waiting"; who: string; what: string; by: string | null }
  | { k: "open"; what: "shutdown" | "morning" | "dump" | "remembered" | "lists" | "study" | "bills" | "settings" | "brief" | "wins" | "money" | "ahead" | "week" | "jobs" | "prayers"; day?: "tomorrow" }
  | { k: "pushall"; day: string }
  | { k: "one"; text: string }
  | { k: "remember"; text: string; strong: boolean }
  | { k: "recall"; q: string; about?: boolean }
  | { k: "forget"; q: string }
  | { k: "lasttime"; what: string }
  | { k: "find"; what: string; ask: "when" | "where" | "done" | "until" }
  | { k: "billpaid"; bill: string }
  | More
  | { k: "job"; job: JobSaid }
  | { k: "namebird"; name: string }
  | { k: "joke" } | { k: "shareweek"; to: string }
  | { k: "look"; mode: "dark" | "light" | "auto" }
  | { k: "keepdate"; date: Omit<KeptDate, "id" | "made"> }
  | { k: "askdate"; id: string }
  | { k: "headsup"; title: string; due: string; opens?: string }
  | { k: "ahead"; ask: AheadAsk }
  | { k: "keep"; keep: Keep }
  | { k: "debt"; debt: DebtSaid }
  | { k: "study"; title: string; due: string; mins: number | null }
  | { k: "blocktime"; what: string; day: string; mins: number; to?: Said }
  | { k: "studied"; mins: number; what: string | null }
  | { k: "studyask"; what: string | null }
  | { k: "newlist"; list: NewList }
  | { k: "list"; ask: ListAsk }
  | { k: "dump"; text: string; strong?: boolean }
  | { k: "few"; text: string }                    // two things in one breath, both clear: done right here (Dec 29)
  | { k: "afford"; q: AffordQ }
  | { k: "money"; q: MoneyQ } | { k: "bucket"; act: BucketAct }
  | { k: "plan"; plan: Plan }
  | { k: "planweek" }
  | { k: "dateday"; day: string | null }
  | { k: "pray"; text: string; notes?: string }
  | { k: "prayers" }
  | { k: "claude"; text: string };

export interface Ctx { today: string; bills?: string[]; envelopes?: string[]; facts?: { text: string }[]; lists?: { name: string }[]; dates?: KeptDate[]; jobs?: Job[]; debts?: Pick<Debt, "id" | "name" | "kind">[]; plain?: boolean; nowMin?: number; part?: boolean; extras?: Named[]; /** He has nothing by that name: read it the way it was. */ noput?: boolean }  // plain: a second look, when the more particular reading found nothing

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
    return { day: weekdayOn(m[2], today, m[1] === "next"), rest: cut(s, m), night: false }; // "next Friday" is next week's, everywhere (Dec 29)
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
const TIME = /(?:^|\s)(?:(?:at|to|till|until|for|by|around|from)\s+)?(noon|midnight|(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?|am|pm|a|p)?)(?=\s|$)/i;

export function saidTime(s: string): { t: Said; rest: string } | null {
  const m = TIME.exec(s);
  if (!m) return null;
  let t: Said;
  if (/^noon$/i.test(m[1])) t = { h: 12, m: 0, ap: "pm" };
  else if (/^midnight$/i.test(m[1])) t = { h: 0, m: 0, ap: "am" };
  else {
    const h = +m[2], mm = m[3] ? +m[3] : 0;
    if (h > 23 || mm > 59) return null;
    const ap = m[4] ? (/^a/i.test(m[4]) ? "am" : "pm") : null;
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
  ["study", /^(study|studying|study time|school|homework|school ?work|reading|lesson)$/],
  ["wind", /^(wind ?down|bed ?time|bed|lights out)$/],
  ["shutdown", /^(shut ?down|close the day|closing the day)$/],
  ["morning", /^(morning|morning routine|morning block|quiet time|devotionals?|devotions?|devos?|bible time)$/],
  ["gym", /^(gym|work ?out|working out|lift|lifting|training|exercise|exercising|the gym)$/],
  ["family", /^(family|family time|home|home time|abby|abby time|home with abby)$/],
  ["work", /^(work|my shift|shift)$/],
  ["handyman", /^(handyman|handyman jobs?|jobs?)$/],
  ["drive-in", /^(drive to work|commute|drive in)$/],
  ["drive-home", /^(drive home)$/],
];
export const aliasOf = (what: string) => ALIASES.find(([, re]) => re.test(what))?.[0] ?? null;
const nameFor = (key: string, mine?: Named[]) => mine?.find((e) => e.key === key)?.title.toLowerCase() ?? ({ morning: "devotional", wind: "wind down" } as Record<string, string>)[key] ?? key;
const clean = (s: string) => s.replace(/^(?:(?:the|my|our|today'?s|tonight'?s|tomorrow'?s|this|that)\s+)+/, "").replace(/\s+(?:block|please|for me|again)$/, "").replace(/[.,!?]+$/, "").trim();

const SCHOOL_RE = /\b(paper|essay|quiz|test|exam|midterm|final|homework|assignment|reading|presentation|sermon|project|thesis|greek|hebrew|study|studying|class)\b/;

/* ---------- questions ---------- */
const QWORD = /^(what|whats|what's|when|when's|whens|where|where's|wheres|how|hows|how's|do|does|did|is|are|am|any|anything|which|who|who's|whos|whose|will|should|can|could|would|tell me|show me|give me|got)\b/;
const isQuestion = (raw: string, s: string) => /\?\s*$/.test(raw) || QWORD.test(s);

function ask(s: string, q: boolean, today: string): Intent | null {
  const d = dayRef(s, today);
  const bare = s.replace(/[?.!]+$/, "").trim();
  // Asking for information, not for something to be done ("can you move…" goes to Claude).
  const info = q && /^(what|whats|what's|when|how|hows|how's|anything|any|am i|do i|have i|show me|tell me|give me|got|is there|are there)\b/.test(s)
    && !/\b(move|cancel|book|schedule|add|remind|find|change|reschedule|email|text|call|write|draft|help me|should i)\b/.test(s);
  if (/^(next|what'?s next|whats next|now|what now)$/.test(bare) || (q && /\b(what'?s next|whats next|what now|what'?s now|what am i (doing|supposed to(?: be doing| do)?)(?: right now| now)?$|what should i (do|be doing)( now)?|where should i be|up next|next up|on now)\b/.test(s)))
    return { k: "ask", q: "next", day: today };
  if (q && /\b((?:when|what time) (do|should|can|must|will) i (leave|head out|go|get going|need to leave)|leave by|when to leave|time to leave)\b/.test(s))
    return { k: "ask", q: "leave", day: d.day ?? today };
  if (/^what time is it( now)?$/.test(bare)) return { k: "ask", q: "clock", day: today };
  if (q && /^(?:when|what time|what hours|do|am) (?:do |am )?i (?:start |go (?:in )?to |have to |need to |supposed to |get off |off |done with |working |have )?(?:be at )?(?:work(?:ing)?)?\b/.test(s) && /\b(work|working|get off work|off work)\b/.test(s)) return { k: "ask", q: "work", day: d.day ?? today };
  if (/^how (?:many hours|much) (?:do|am|will|did) i (?:work|working|on)\b/.test(s)) return { k: "ask", q: "hours", day: d.day ?? today };
  if (/^(?:when(?:'s| is| am)|what day(?:'s| is| am))(?: i| my| our)? (?:next )?(?:off|day off)$/.test(bare)) return { k: "ask", q: "off", day: today };
  if (/^(bills?|my bills|bills due)$/.test(bare) || (info && /\b(bills?|owe|payments? due|anything due|due this week)\b/.test(s)))
    return { k: "ask", q: "bills", day: today };
  const wholeWeek = !d.day && /\b(this week|my week|the week|rest of the week|next (few|7|seven) days|coming up)\b/.test(s);
  // Looking back: "what did I get done today?", "how did my week go?" (Dec 26).
  if (/^(my )?wins$/.test(bare) || (q && /\bwhat (all )?(did|have) (i|we) (get|got|gotten|finish|finished|accomplish|accomplished|do|done)\b|\bhow (did (my|the) (day|week) go|was (my|the|last|this) (day|week))\b|\bdid i get (anything|much) done\b/.test(s)))
    return { k: "ask", q: /\bweek\b/.test(s) ? "doneweek" : "done", day: d.day ?? (/\byesterday\b/.test(s) ? addDays(today, -1) : today) };
  if (/^(waiting on|waiting for|follow ?ups?)$/.test(bare) || (q && /\b(waiting (on|for)|follow(ing)? up (with|on)|owes? (me|us)|haven'?t heard (back )?from)\b/.test(s)))
    return { k: "ask", q: "waiting", day: today };
  if (/^(?:do|will|should|am) (?:i|we) (?:need to |need |have to |going to need to |going to need )?(?:shovel|salt|plow|scrape|(?:bring |wear |take )?(?:a |an |my )?(?:coat|jacket|umbrella|gloves|boots|hat))\b/.test(s)) return { k: "ask", q: "weather", day: d.day ?? today };
  if (/^(the )?(weather|forecast)( today| tomorrow| tonight)?$/.test(bare) || (q && /\b(weather|forecast|temperature|snow(ing)?|rain(ing)?|(how|too) (cold|hot|warm)|freez(e|ing)|icy)\b/.test(s) && !/\b(remind|move|cancel|add|clear|shovel|salt|plow|tires?)\b/.test(s)))
    return { k: "ask", q: "weather", day: d.day ?? today };
  if (info && /\b(free|free time|open time|gaps?|any time|a break)\b/.test(s))
    return { k: "ask", q: wholeWeek ? "freeweek" : "free", day: d.day ?? today };
  if (/^(this week|my week|week)$/.test(bare) || (info && wholeWeek && /\b(look|looking|plan|anything|have|got|on|like|going on|happening|coming up|schedule|meetings?|appointments?|'?s my week|is my week)\b/.test(s)))
    return { k: "ask", q: "week", day: today };
  if (/^(meetings|calendar) this week$/.test(bare)) return { k: "ask", q: "week", day: today };
  if (/^(meetings|calendar)$/.test(bare) || (info && /\b(meetings?|appointments?|on my calendar)\b/.test(s)))
    return { k: "ask", q: "meetings", day: d.day ?? today };
  const onlyDay = d.day && words(d.rest.replace(/[?.!]/g, "").replace(/^(what'?s|whats|what is|how'?s|hows|how is|and)\b/, "").trim()) === 0;
  if (/^(tomorrow|tmrw)$/.test(bare) || (info && d.day && d.day !== today && (onlyDay || /\b(look|looking|plan|anything|have|got|on|like)\b/.test(s))))
    return { k: "ask", q: "tomorrow", day: d.day ?? addDays(today, 1) };
  if (/^(?:my )?(?:list|to-?dos?|tasks|to-?do list)$/.test(bare) || (q && /\bon my plate\b/.test(s))) return { k: "ask", q: d.day && d.day !== today ? "tomorrow" : "today", day: d.day ?? today };
  if (/^(today|my day|schedule|the plan)$/.test(bare) || (info && /\b(my day|today|the day|rest of (the|my) day|left today|this (afternoon|evening)|tonight|schedule|plan)\b/.test(s)))
    return { k: "ask", q: "today", day: today };
  return null;
}

/* ---------- tasks ---------- */
const TASK_LEAD = /^(?:(?:please|hey nest|nest)[, ]+)?(remind me to|remind me about|reminder to|reminder:?|remember to|note to self:?(?: to)?|note:(?: to)?|don'?t (?:let me )?forget to|don'?t forget|(?:i|we) (?:also |still |really |just |probably )*(?:need to|have to|gotta|got to|should|must|ought to)|(?:i|we)'ve got(?:ta| to)|(?:i|we) have got to|(?:i'?m|we'?re) (?:going to|gonna) (?:need to|have to)|(?:i|we)(?:'d| would) (?:like|love) to|(?:i|we) (?:want to|wanna)|(?:someone|somebody|one of us) (?:needs to|has to|should)|need to|have to|gotta|todo:?|to do:?|add (?:a )?task:?|new task:?|task:?|add)\s+/;
const TASK_VERB = /^(call|text|email|e-mail|message|buy|pick up|grab|get|pay|send|book|schedule|fix|repair|order|return|clean|finish|write|check|look into|look at|mow|measure|quote|go to|drop off|bring|take|replace|install|paint|print|sign|submit|renew|cancel|clear|wash|vacuum|update|follow up|reply|respond|ask|tell|meet|plan|read|prep|prepare|sort|file|research|ship|sell|list|post|finish up|start on|work on|set up|hang|patch|caulk|seal|haul|deliver|invoice|bill|charge|pray|visit)\b/;
/* Said on its own, a line that starts with one of these is a thing to do ("salt the walks", "put a new filter in…"). */
const TASK_START = /^(call|text|email|e-mail|message|buy|pick up|grab|get|pay|send|book|schedule|fix|repair|order|return|clean|finish|write|check|look into|look at|mow|measure|quote|go to|drop off|bring|take|replace|install|paint|print|sign|submit|renew|cancel|clear|wash|vacuum|update|follow up|reply|respond|ask|tell|meet|plan|read|prep|prepare|sort|file|research|ship|sell|list|post|finish up|start on|work on|set up|hang|patch|caulk|seal|haul|deliver|invoice|bill|charge|pray|visit|put|set|turn|move|salt|shovel|plow|unlock|lock|open|close|sweep|mop|dust|wipe|scrub|empty|fill|refill|load|unload|rake|trim|cut|build|rotate|swap|switch|drain|flush|stack|store|feed|water|walk|leave|head out|stop by|swing by|run|make|cook|bake|smoke|grill|thaw|confirm|rsvp|register|sign up|apply|upload|download|back up|reset|restart|test|inspect|pack|unpack|organize|declutter|dig|plant|weed|prune|mount|assemble|remove|tear out|pull|dump|recycle|donate|exchange|pick out|drop|mail|scan|copy|record|edit|practice|rehearse|memorize|study|change|winterize|bleed|tighten|oil|grease|sharpen|sand|prime|stain|tile|grout|weld|wire|solder|drill|shop for)\b/;
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

/** A long line with several things in it ("…Tuesday. I'll need a tarp and then…"). */
/** He's handing over a list, not saying one thing (Dec 14: "This is my to-do list for tomorrow first we will…"). */
/* "I need to do the filters on Friday" isn't a list (Dec 29): "to do" counts only when it's the thing's name. */
const LIST_TALK = /\b(?:to-dos?|todos?|to dos|to do list|(?:my|our|the) to do|my list|the list|our list|(?:things|stuff|what) (?:i|we)(?:'ve)? (?:need|have|gotta|got|want) to (?:do|get done)|brain ?dump)\b/i;
/** 2 = clearly a list (straight to the dump, sorted); 1 = maybe a few things (offer); 0 = one thing. */
export function listStrength(t: string, pieces?: (t: string) => string[]): 0 | 1 | 2 {
  const w = t.trim().split(/\s+/).filter(Boolean).length;
  if (w < 6) return 0;
  const n = pieces ? pieces(t).length : (t.match(/[.;!?]\s+\S/g) || []).length + 1;
  if (LIST_TALK.test(t) && w >= 8) return 2;
  if (n >= 3 || (n >= 2 && w >= 22) || w >= 40) return 2;
  if (t.length > 40 && n >= 2) return 1;
  return 0;
}

export function looksLikeMany(t: string, pieces?: (t: string) => string[]): boolean {
  if (t.length <= 40) return false;
  if (pieces) return pieces(t).length >= 2;
  return (t.match(/[.;!?]\s+\S/g) || []).length >= 2;
}

/* "Can you move study after family time?": asked for nicely. What the phone can do, it does; the rest is Claude's, never a task. */
const POLITE = /^(?:(?:hey|hi|ok|okay|so|and|um)[, ]+)*(?:perch[, ]+)?(?:can|could|would|will) you\b/i;
const CHANGE = /^(?:move|push|bump|shift|change|reschedule|cancel|skip|block|make|create|set|mark|save|log|book|schedule)\b/i;

/** What he said → what he means. `pieces` is the dump's splitter (passed in, so this stays pure). */
export function understand(raw: string, ctx: Ctx, pieces?: (t: string) => string[]): Intent {
  const i = read(raw, ctx, pieces);
  if (!POLITE.test(norm(raw))) return i;
  if ((i.k === "moveday" || i.k === "cancelplan") && i.raw) return { ...i, raw: norm(raw) }; // not on his list? his own words go to Claude
  if (((i.k === "task" && !i.remind) || (i.k === "dump" && !i.strong)) && CHANGE.test(i.text.replace(POLITE, "").replace(/^\s*(?:please\s+)?/i, ""))) return { k: "claude", text: norm(raw) };
  return i;
}
/** "We're out of milk and I have a dentist appointment at 3": each half is plain enough to just do. */
const DOES = new Set<Intent["k"]>(["extra", "skip", "day", "shift", "keepdate", "remind", "remindAt", "waiting", "paid", "pray", "done", "groc", "bucket"]); // Perch just does these (lib/dump-do.ts)
const clearOne = (i: Intent) => DOES.has(i.k) || (i.k === "plan" ? !!i.plan.start : i.k === "task" ? i.sure : i.k === "shop" || i.k === "headsup" || (i.k === "remember" && i.strong));
function twoOf(said: string, own: string, ctx: Ctx, pieces?: (t: string) => string[]): Intent | null {
  if (!pieces || ctx.part || LIST_TALK.test(said) || said.split(/\s+/).length > 45) return null;
  const ps = pieces(said);
  return ps.length === 2 && ps.every((x) => clearOne(read(x, { ...ctx, part: true }))) ? { k: "few", text: own } : null;
}
/** More than one thing, and each stands on its own: "I'm off Friday and we're out of milk", "pray for Thomas and call Dave
    tomorrow". It has to be asked first, or the first one takes the rest along with it (Dec 29: the milk was lost). */
function several(said: string, own: string, ctx: Ctx, pieces?: (t: string) => string[]): Intent | null {
  if (!pieces || ctx.part || ctx.plain || said.split(/\s+/).length < 4 || LIST_TALK.test(said) || /^[^.!?]{3,60}:\s|\bprayer list\b/i.test(said)) return null;
  const ps = pieces(said); if (ps.length < 2 || (said.split(/\s+/).length < 6 && ps.some((x) => x.trim().split(/\s+/).length < 2))) return null; // "call Dave and text Marty" is two; "sweep and mop" is one
  const each = ps.map((x) => read(x, { ...ctx, part: true }, pieces)), clear = each.filter(clearOne).length;
  if (ps.length === 2) return clear === 2 && said.split(/\s+/).length <= 45 ? { k: "few", text: own } : null;
  return clear >= 2 && !listSaid(said, pieces) ? { k: "dump", text: own, strong: true } : null;
}
function read(raw: string, ctx: Ctx, pieces?: (t: string) => string[]): Intent {
  // What he said, made plain (Dec 29: "at 6:30 in the morning" was read as 6:30 PM). `own` is his words as he said them,
  // for what's kept word for word: a fact, a prayer, a dump, a question for Claude.
  const ed = { today: ctx.today, nowMin: ctx.nowMin ?? 12 * 60 }, heard = hear(raw, ctx.today) || norm(raw), said = plainly(heard, ed);
  const own = said !== heard && /^remember /.test(said) ? said : norm(raw); // "save this number, 208…, it's the boiler guy"
  if (!said) return { k: "none" };
  const s = said.toLowerCase();
  const plain = s.replace(/[.!]+$/, "").trim();
  const q = isQuestion(said, s);
  const today = ctx.today;

  if (/^(help|\?|what can (you|i) (do|say|ask)( here)?|how do i (use|talk to) (this|you|nest)|what do you do|what are you able to do|show me what you can do)\??$/.test(plain)) return { k: "help" };
  if (/^(?:show me |give me )?(?:some )?(?:more|other) (?:ideas|examples|things (?:you can do|to try))\??$|^what else can (?:you|i) (?:do|say|ask)\??$/.test(plain)) return { k: "help", more: true };
  if (/^(thanks|thank you|thx|ty|ok|okay|k|cool|great|nice|perfect|awesome|got it|sounds good|appreciate it|good|done)( (nest|so much|man|buddy|again))?!*$/.test(plain)) return { k: "thanks" };
  if (/^(hi|hey|hello|yo|good (morning|afternoon|evening)|morning|evening)( (nest|there|buddy))?!*$/.test(plain)) return { k: "hello" };

  // "Move $40 from dining to groceries", "add a bucket for the dog" (Dec 31).
  if (ctx.envelopes?.length) { const bk = bucketSaid(norm(raw), ctx.envelopes, ctx.part); if (bk) return { k: "bucket", act: bk }; }

  // "Study tonight", "gym tomorrow", "my day starts at 6": his extras, said yes to out loud (Dec 30).
  const exc = { today, nowMin: ed.nowMin, extras: ctx.extras }, ex = ctx.plain ? null : extraSaid(said, exc), ex2 = ex || ctx.plain || ctx.part ? null : twoExtras(said, exc);
  if (ex2) return { k: "few", text: ex2 };
  if (ex) return ex.do === "off" ? { k: "skip", day: ex.day, what: nameFor(ex.key, ctx.extras) } : ex.do === "add" && ex.at && !ex.more ? { k: "move", day: ex.day, what: nameFor(ex.key, ctx.extras), to: ex.at } : { k: "extra", x: ex };
  if (/^(?:i |we )?(?:just |already |finally )*(?:read|had|did|got through) (?:my |our |the )?(?:devotionals?|devotions?|devos?|quiet time|bible time)(?: (?:already|today|this morning|tonight))?$/.test(plain)) return { k: "done", what: "devotional", win: "Devotional" };
  const each = q || ctx.part || ctx.plain ? null : eachDay(heard, today); if (each && each.length <= 3) return { k: "few", text: each.join(" and ") };
  const sev = q ? null : several(said, own, ctx, pieces); if (sev) return sev;

  // "Do the garbage cans after work", "put BambooHR at work": into that stretch of the day, no clock.
  const pt = /\?\s*$/.test(said) || /^do (?:i|we|you|they)\b/.test(s) || ctx.noput || ctx.part ? null : stretchMove(said, today); if (pt && !aliasOf(pt.what)) return { k: "put", ...pt };

  // "I don't work tomorrow", "what's late?", "what's on the grocery list?", "I'm home", "goodnight" (Dec 29).
  const day = ctx.plain ? null : everydayOf(said, q, ed);
  if (day && !(day.k === "startlist" && listSaid(said, pieces)) && !(day.k === "recall" && find(said, ctx.facts ?? []).length === 0 && ctx.jobs?.length && jobSaid(said, ctx.jobs, q))) return day;

  // Running the app by voice (Dec 26): "undo that", "close the day", "start my morning". These used to become tasks.
  if (/^(?:(?:oops|no|wait|sorry|actually)[, ]+)?(?:undo(?: (?:that|it|the last one|last))?|take (?:that|it) back|scratch that|never ?mind(?: that)?|put (?:that|it) back)$/.test(plain)) return { k: "undo" };
  const go = plain.replace(/^(?:(?:hey|ok|okay)[, ]+)?(?:perch[, ]+)?(?:(?:let'?s|time to|i want to|i'?m ready to|ready to|can we|please|help me)\s+)?/, "").replace(/\?$/, "");
  if (/^(?:close|end|finish|wrap up|close out|wind up) (?:the|my|our|this) day(?: out)?$|^(?:close|end) (?:the )?day$|^shut ?down(?: (?:the|my) day)?$|^(?:start|do|begin|open) (?:the |my )?shut ?down$/.test(go)) return { k: "open", what: "shutdown" };
  if (/^(?:start|open|begin|do) (?:the|my|our) (?:morning(?: routine)?|day)$|^(?:start|open|begin|do) morning(?: routine)?$|^morning routine$/.test(go)) return { k: "open", what: "morning" };
  if (/^(?:brain ?dump|dump|empty my head|(?:start|open|do) (?:a |the |my )?(?:brain ?)?dump|clear my head)$/.test(go)) return { k: "open", what: "dump" };
  if (/^(?:(?:show|tell|open)(?: me)? )?what (?:do you|have you|are you) (?:remember(?:ed|ing)?|know)(?: for me| about me)?\??$|^(?:my )?(?:notes|facts)$|^what have i told you(?: to remember)?\??$/.test(plain)) return { k: "open", what: "remembered" };
  const allTo = /^(?:push|move|bump|shift|roll|put|send) (?:(?:everything|all of it|it all|them all|all of them|the rest|what'?s left|whatever'?s left)(?: (?:else|over|left|open))?|(?:all|the rest of)(?: of)? (?:my |the |today'?s )?(?:tasks|to-?dos|stuff|things|list))(?: (?:from|for) today)?(?: over)? (?:to|until|till|for|on) (.+)$/.exec(plain);
  if (allTo) { const d = dayRef(allTo[1], today); if (d.day && d.day > today && !d.rest.trim()) return { k: "pushall", day: d.day }; }
  const one = /^(?:my |the |today'?s )?one thing(?: (?:for )?today)?(?: is|:| -)\s+(.+)$/i.exec(said) ?? /^make\s+(.+?)\s+(?:my|the) one thing(?: (?:for )?today)?$/i.exec(said);
  if (one && !q) return { k: "one", text: tidy(one[1].replace(/[.!]+$/, "")) };

  // His prayer list (Dec 12): "pray for Sarah's mom: surgery Friday at 8", "add the Harpers to my prayer list".
  if (/^(?:(?:open|show|see|view|pull up)\s+)?(?:me\s+)?(?:my|the)?\s*prayer\s*list\??$|^(?:my\s+)?prayers\??$|^what(?:'s| is) on my prayer list\??$/.test(plain)) return { k: "prayers" };
  const pr = prayerOf(bareOf(own));
  if (pr) return { k: "pray", ...pr };

  // The debt plan (Dec 29): "the Visa balance is $4,860", "I paid $300 on the Visa", "when will we be debt free?"
  const db = debtSaid(said, ctx.debts ?? [], q); if (db) return { k: "debt", debt: db };

  // "Can we eat out tonight?" "Can we afford hockey tickets + an adventure?" (Dec 11): the budget answers.
  // "How much do we have till payday?" "How much is left for groceries?" "What did we spend at Costco?" (Dec 27)
  if (ctx.envelopes?.length) { const mq = moneyQ(said, ctx.envelopes); if (mq) return { k: "money", q: mq }; }
  const aq = affordQ(said);
  if (aq) return { k: "afford", q: aq };

  // "Plan my week" (Dec 11): the Sunday plan, any time.
  if (/^(?:(?:let'?s|help me|time to|i want to|can we|can you help me|i need to|go)\s+)?plan (?:out )?(?:my|the|this|next) week\b|^(?:weekly plan|plan week|week plan|plan the week|plan your week)$/.test(plain.replace(/\?$/, ""))) return { k: "planweek" };

  // Date day (Dec 15): "date day Tuesday", "no date day this week".
  const dd = dateDayWords(said, today);
  if (dd !== undefined) return { k: "dateday", day: dd };

  // Checklists (Dec 26): "Sunday open checklist: unlock the doors, heat on, salt", "start building rounds", "add the boilers to Sunday open".
  // Dates to remember (Dec 26): "dad's birthday is March 3", "when is dad's birthday?", "whose birthday is next?"
  if (!q) { const kd = dateSaid(said); if (kd) return { k: "keepdate", date: kd }; }
  if (/^(?:birthdays?|(?:my |the )?dates to remember|important dates)$/.test(plain) || (q && /\b(?:birthdays|whose birthday|any(?:one's|body's)? birthdays?|anniversaries)\b/.test(s))) return { k: "ask", q: "dates", day: today };
  if ((q || words(plain) <= 4) && /\b(birthday|bday|b-day|anniversary|baptism|graduation|due date)\b/.test(s) && !TASK_VERB.test(s) && !/^(?:forget|delete|remove)\b/.test(s)) { const d = dateNamed(s, ctx.dates ?? []); if (d) return { k: "askdate", id: d.id }; }

  // What's ahead (Dec 29): "what's coming up in the next 30 days?", "what's due before June 10?", "what do I have in June?"
  if (q || words(plain) <= 5) { const ah = aheadAsk(said, today); if (ah) return { k: "ahead", ask: ah }; }

  // His job cards (Dec 26): "start the Smith job", "pause", "deck screws $38 for the Smith job", "Smith paid", "who hasn't paid me?"
  if (!ctx.plain) { const jb = jobSaid(said, ctx.jobs ?? [], q); if (jb) return { k: "job", job: jb }; }

  // Study planner (Dec 26): "Greek paper due January 9, about 6 hours", "I studied an hour on the paper", "how's the paper coming?"
  if (!q) {
    const bl = blockSaid(said, today);
    if (bl) { const at = saidTime(bl.rest.toLowerCase()); return { k: "blocktime", what: bl.what, day: bl.day, mins: bl.mins, ...(at ? { to: at.t } : {}) }; }
    const kp = keepSaid(said, today); // "block off Friday night for Abby" (Dec 29)
    if (kp) return { k: "keep", keep: kp };
    const st = studySaid(said, today);
    if (st && !/,| and then | then /.test(st.title)) return { k: "study", ...st };
    const did = studiedSaid(said);
    if (did) return { k: "studied", ...did };
    // Heads up (Dec 29): "remember my hunting license expires December 31", "elk applications open May 1 and close June 5".
    const hu = listStrength(said, pieces) < 2 ? dueSaid(said, today) : null;
    if (hu && !billMatch(hu.title, ctx.bills ?? [])) return { k: "headsup", ...hu };
  } else {
    const how = /^(?:how'?s|how is|how are|am i on track (?:for|with)|will i (?:finish|be done with)|where am i (?:on|with)|what'?s left on) (?:the |my )?(.+?)(?: coming(?: along)?| going| looking| in time| on time)?\??$/.exec(plain);
    if (how && SCHOOL_RE.test(how[1]) && !/\b(day|week|tomorrow|today)\b/.test(how[1])) return { k: "studyask", what: how[1] };
  }
  if (/^(?:(?:open|show)(?: me)? )?(?:my |the )?study plans?$|^what (?:should|do) i study(?: tonight| today)?\??$/.test(plain)) return /^what/.test(plain) ? { k: "studyask", what: null } : { k: "open", what: "study" };

  const rd = /^(?:read|tell|say|play|sing)(?: me)?(?: out loud)? (?:(?:my|the) (day|brief|briefing|schedule)|(tomorrow)|my (tomorrow))(?: out loud| to me|,? please)*$|^what'?s my day(?:,)? out loud$|^brief me$/.exec(plain);
  if (rd) return { k: "open", what: "brief", ...(rd[2] || rd[3] ? { day: "tomorrow" as const } : {}) };
  if (/^(?:(?:open|show|see|look at)(?: me)? )?(?:my )?(?:wins|nest|records|streak)$|^(?:what'?s|how'?s) my streak$/.test(plain.replace(/\?$/, ""))) return { k: "open", what: "wins" };
  const nb = /^(?:let'?s )?name (?:the|my|that|our) (?:little )?bird ([\w' -]{1,18})$/i.exec(said.replace(/[.!]+$/, "")) ?? /^(?:let'?s )?call (?:the|my|that|our) (?:little )?bird ([\w'-]{1,18})$/i.exec(said.replace(/[.!]+$/, "")) ?? /^(?:the|my|our) bird'?s name is ([\w' -]{1,18})$/i.exec(said.replace(/[.!]+$/, ""));
  if (nb) return { k: "namebird", name: nb[1].trim().replace(/^./, (c) => c.toUpperCase()) };
  if (/^(?:(?:tell|give)(?: me)? )?(?:a |another |one more )?(?:joke|laugh|dad joke)(?: please)?$|^make me laugh$|^say something funny$/.test(plain)) return { k: "joke" };
  const sw = /^(?:text|send|share|give)(?: (.+?))? (?:my|our|the) week(?: (?:to|with) (.+))?$/i.exec(said.replace(/[.!?]+$/, ""));
  if (sw && !/^(?:me|you)$/i.test(sw[1] ?? "")) return { k: "shareweek", to: (sw[1] ?? sw[2] ?? "").replace(/^(?:my wife|her)$/i, "Abby") };
  if (/^(?:open|show|see|pull up|go to)(?: me)?(?: the| my)? bills$/.test(plain)) return { k: "open", what: "bills" };
  if (/^(?:open|show|see|pull up|go to|start)(?: me)?(?: the| my| our)? (?:money|budget|buckets|envelopes)$/.test(plain)) return { k: "open", what: "money" };
  if (/^(?:open|show|go to)(?: me)?(?: the| my)? settings$/.test(plain)) return { k: "open", what: "settings" };
  const lk = /^(?:(?:turn on|switch to|use|go|change to|make it|set)(?: the)? )?(dark|light|auto(?:matic)?) mode(?: on)?(?:,? please)?$/.exec(plain);
  if (lk) return { k: "look", mode: lk[1].startsWith("auto") ? "auto" : (lk[1] as "dark") };

  // The rest of what he'd naturally say (Dec 26): "push the filters to Friday", "Dave got back to me", "cancel the haircut".
  if (!q && !ctx.plain && listStrength(said, pieces) < 2) {
    const mr = moreOf(said, today, { dayRef: (x, t) => dueDay(x, t) ?? (/^next week$/i.test(x.trim()) ? { day: addDays(t, ((8 - dowOf(t)) % 7) || 7), rest: "" } : /^(?:(?:the )?(?:first|start|beginning) of )?next month$/i.test(x.trim()) ? { day: `${addDays(`${t.slice(0, 8)}28`, 5).slice(0, 8)}01`, rest: "" } : null), saidTime, durMin, aliasOf });
    if (mr) return mr;
    const fc = /^(?:(focus|work|study|read)(?: on)?(?: (?:the |my )?(.+?))?) for (.+?)(?: (?:today|tonight|now))?$/.exec(plain), fm = fc ? durMin(fc[3]) : null;
    if (fc && fm && fm >= 10 && fm <= 8 * 60) return { k: "blocktime", what: tidy(fc[2] ?? (fc[1] === "study" || fc[1] === "read" ? fc[1] : "Focus")), day: today, mins: fm };
  }

  const nl = !q ? listSaid(said, pieces) : null;
  if (nl) return { k: "newlist", list: nl };
  const la = listAsk(said, ctx.lists ?? []);
  if (la) return { k: "list", ask: la };
  if (/^(?:(?:open|show)(?: me)? )?(?:my |the )?check ?lists?$/.test(plain)) return { k: "open", what: "lists" };

  // Perch remembers (Dec 26): "remember the PF filter is 20x25x4", then "what size is the PF filter?".
  const facts = ctx.facts ?? [];
  if (!q) {
    const keep = rememberOf(bareOf(own));
    // "Remember my dentist appointment is Thursday at 2": that's for his calendar, not a fact to look up.
    if (keep?.strong) { const p = planOf(keep.text, today, { nowMin: ctx.nowMin }); if (p?.start && !p.moved && isPlanTitle(p.title)) return { k: "plan", plan: p }; }
    if (keep?.strong) return pieces && pieces(said).length > 1 ? { k: "dump", text: own, strong: true } : { k: "remember", text: keep.text, strong: true };
    const fg = forgetOf(said);
    if (fg && (find(fg, facts).some((h) => h.full) || (/birthday|bday|anniversary|baptism|graduation|due date/i.test(fg) && dateNamed(fg, ctx.dates ?? [])))) return { k: "forget", q: fg };
  } else {
    const lt = lastTimeOf(said);
    if (lt) return { k: "lasttime", what: lt };
    const about = aboutOf(said);
    if (about && find(about, facts).length) return { k: "recall", q: about, about: true };
    // "Is the gym door done?", "is the power bill paid?", "when is the paper due?", "where's the staff meeting?"
    const paidQ = /^(?:is|was|did (?:i|we) pay) (?:the |my |our )?(.+?)(?: bill)?(?: (?:been )?paid)?(?: yet| already| this month)?\??$/.exec(plain);
    if (paidQ && /paid|pay/.test(plain) && billMatch(paidQ[1], ctx.bills ?? [])) return { k: "billpaid", bill: billMatch(paidQ[1], ctx.bills ?? [])! };
    const doneQ = /^(?:is|are|was) (?:the |my |our )?(.+?) (?:done|finished|complete|completed|taken care of|checked off)(?: yet| already)?\??$/.exec(plain) ?? /^(?:did|have) (?:i|we) (?:already )?(?:finish|finished|do|done|complete|completed|take care of) (?:the |my |our )?(.+?)(?: yet| already)?\??$/.exec(plain);
    if (doneQ && !/^(?:it|that|this|everything|anything|much)$/.test(doneQ[1])) return { k: "find", what: doneQ[1], ask: "done" };
    if (/^wh(?:at|ich|o|ere|at's)|^how/.test(plain) && find(said, facts).some((h) => h.full && h.hard >= 2)) return { k: "recall", q: said };
    if (/^(?:when|what time|what day)(?:'s| is| are| was)? (?:the |my |our )?next (?:meeting|appointment|thing|one)$|^(?:what|where)(?:'s| is) (?:the |my |our )?next (?:meeting|appointment)$/.test(plain.replace(/\?$/, ""))) return { k: "find", what: "", ask: "when" };
    const whenQ = /^(?:when|what time|what day)(?:'s| is| are| do i have| does| do we have)? (?:the |my |our )?(.+?)(?: start| due| begin| again| happening)?\??$/.exec(plain);
    if (whenQ && /^(?:when(?:'s| is| are| do| does)|what (?:time|day)(?:'s| is| are| do| does))/.test(plain) && !/\b(?:i|we) (?:next )?(?:leave|free|off|head|go|need|have to|work|start|get)\b|\bfree\b|^what time is it|\bday off\b/.test(plain)) return { k: "find", what: whenQ[1], ask: "when" };
    const whereQ = /^where(?:'s| is| are) (?:the |my |our )?(.+?)\??$/.exec(plain);
    if (whereQ && /\b(meeting|appointment|practice|rehearsal|coffee|lunch|dinner|breakfast|interview|party|training|game|class|huddle|chapel|service)\b/.test(whereQ[1])) return { k: "find", what: whereQ[1], ask: "where" };
  }

  // "Remind me in 20 minutes to…", "remind me Friday at 2 to…", "remind me when I get to work to…" (Dec 26).
  // "Set an alarm for 5", "wake me up at 5 tomorrow": in the morning, unless he says otherwise.
  const wake = !q && /^(?:(?:set|make|start) (?:an |my |the )?alarm(?: clock)?(?: (?:for|at|to))?|wake me(?: up)?(?: (?:at|by))?|get me up(?: (?:at|by))?)\s+(.+)$/i.exec(said.replace(/[.!]+$/, ""));
  if (wake) { const w = timeIn(/^\d/.test(wake[1]) ? `at ${wake[1]}` : wake[1], dayIn(wake[1], today)); if (w) { const c = w.start, late = /\b(?:tonight|this (?:afternoon|evening)|in the (?:afternoon|evening)|nap)\b/i.test(wake[1]), h = !c.ap && c.h < 12 && !late ? { min: c.h * 60 + c.m } : clockMins(c, "wake me"), m = h.min, d = dayIn(wake[1], today)?.day; return { k: "wake", at: `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`, day: d ?? null }; } }
  if (!q && listStrength(said, pieces) < 2) { const rm = remindOf(said); if (rm) return rm; }

  // A list he's handing over (Dec 14): straight to the dump, sorted. Never a calendar plan or one long task.
  if (!q && listStrength(said, pieces) === 2) return twoOf(said, own, ctx, pieces) ?? { k: "dump", text: own, strong: true };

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
  if (q || words(plain) <= 3) {
    const a = ask(s, q, today);
    // "Do I have anything Friday morning?": that part of the day, not all of it (Dec 29).
    const pt = a?.k === "ask" && /^(?:today|tomorrow|meetings|free)$/.test(a.q) ? /\b(morning|afternoon|evening|night|tonight)\b/.exec(s.replace(/\bgood (?:morning|evening)\b/, "")) : null;
    if (a) return pt && a.k === "ask" ? { ...a, part: /night|evening/.test(pt[1]) ? "evening" : (pt[1] as DayPart) } : a;
  }

  // Bills: "paid chase", "chase is paid", "T-Mobile is $92 this month".
  const bills = ctx.bills ?? [];
  if (bills.length) {
    let m = /^(?:i )?(?:just |already )?paid (?:off )?(?:the |my )?(.+?)(?: bill| card)?(?: today| yesterday| already)?$/.exec(plain)
      || /^(?:the |my )?(.+?)(?: bill| card)? (?:is |was |got |has been )?paid(?: off)?(?: today| yesterday| already)?$/.exec(plain);
    if (m && billMatch(m[1], bills)) return { k: "paid", bill: billMatch(m[1], bills)! };
    m = /^(?:the |my )?(.+?)(?: bill)? (?:is|was|will be|came to|comes to|costs?|is going to be) \$?(\d+(?:\.\d{1,2})?)(?: dollars| bucks)?(?: this month| now)?$/.exec(plain);
    if (m && billMatch(m[1], bills)) return { k: "bill_amount", bill: billMatch(m[1], bills)!, amount: +m[2] };
  }

  // "Waiting on tile from Home Depot", "Chris owes me a quote by Friday" (Dec 26): it comes back up, in Close the day.
  if (!q) { const wt = waitingOf(said, today); if (wt) return { k: "waiting", ...wt }; }

  // "My paper is due January 9": a task with a due date.
  const dueIs = !q && /^(?:my |the |our )?(.{2,60}?) (?:is|are) due (?:on |by )?(.{3,30})$/i.exec(said.replace(/[.!]+$/, ""));
  if (dueIs && !/^(it|that|this)$/i.test(dueIs[1])) return { k: "task", text: tidy(`${dueIs[1]} due ${dueIs[2]}`), sure: true };

  // "Done with the gym door", "I finished the paper", "mark order filters done" (Dec 26): checks it off, never a new task.
  if (!q) { const dn = doneOf(said); if (dn) return { k: "done", ...dn }; }

  // A plan with a day: "coffee with Marty Friday 3:30 at Java", "dentist Thursday at 3" → his calendar (Dec 11).
  if (!q) { const p = planOf(said, today, { nowMin: ctx.nowMin }); if (p) return { k: "plan", plan: p }; }
  // "My Greek quiz is Wednesday at 11:59 PM": that's when it's due.
  const eod = !q && /^(?:my |the |our )?(.{2,50}?) (?:is|are) (?:due )?(?:on |by )?(.{3,30}?) (?:at |by )?(?:11:(?:3|4|5)\d PM|midnight)$/i.exec(said.replace(/[.!]+$/, ""));
  if (eod && !/^(it|that|this)$/i.test(eod[1])) return { k: "task", text: tidy(`${eod[1]} due ${eod[2]}`), sure: true };

  if (!q) {
    // "The furnace filter is 20x25x4", with no "remember": only good for looking up, so it's kept (with a way out).
    const plainFact = rememberOf(bareOf(own));
    if (plainFact) return { k: "remember", text: plainFact.text, strong: false };
    // "Gym code": a few bare words that name something he told Perch.
    if (words(plain) <= 6 && !TASK_VERB.test(s) && terms(said).soft.length && find(said, facts).some((h) => h.full)) return { k: "recall", q: said };

    // "I'm off tomorrow", "Friday is a handyman day", "back to normal today".
    const d = dayRef(s, today);
    if (d.day && !TASK_VERB.test(s)) {
      const kind: DayKind | null =
        /\b(day off|off day|sick day|rest day|free day|i'?m off|i am off|im off|i'?m sick|i am sick|(?:take|taking) (?:the day |it |(?:sun|mon|tues|wednes|thurs|fri|satur)day |today |tomorrow )?off|(?:^|\b(?:(?:sun|mon|tues|wednes|thurs|fri|satur)day|today|tomorrow|it|that) )(?:is|'s) off|off work)\b/.test(s) && !/^(?!i\b|i'|im\b|it\b|that\b|today|tomorrow|tonight|(?:sun|mon|tues|wednes|thurs|fri|satur)day|make|take|taking|day off|my\b|we\b|we'|sick|rest|free|off\b|give)[a-z']+ (?:is|has|will|takes|gets|needs|wants)\b/.test(s) ? "off"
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

      // "Move study to tomorrow": tonight's is off; tomorrow has its own (Dec 29: it became a task, "Move study to").
    const later = /^(?:please )?(?:move|push|bump|shift|save|put off)\s+(.+?)\s+(?:to|till|until|for)\s+(.+)$/.exec(plain), to1 = later && aliasOf(clean(later[1])) ? dayRef(later[2], today) : null;
    if (later && to1?.day && to1.day > today && !to1.rest.trim()) return { k: "skip", day: today, what: clean(later[1]) };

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
      const strong = mv && (/^(move|push|shift|bump|slide|reschedule)$/.test(mv[1]) || (mv[1] === "change" && /\bto (?:\d|noon|midnight)/.test(mv[2])));
      if (what && (known || (strong && words(what) <= 5))) {
        if (to && d3.night && to.ap == null && to.h <= 12) to = { ...to, ap: "pm" };
        return { k: "move", day: d3.day ?? today, what, ...(to ? { to } : {}), ...(by != null ? { by } : {}), ...(d3.day || known ? {} : { dayless: true }) };
      }
    }
  }

  // "I'm fixing the deck tomorrow at 9", "we're going to paint the lobby Saturday": to do, on its day.
  const doing = !q && /^(?:(?:i'?m|i am|we'?re|we are|i'?ll|i will|we'?ll|we will) (?:(?:also|just|still|probably|then) )*(?:(?:going to|gonna|planning (?:to|on)) )?|(?=[a-z]+ing\b))(.+)$/i.exec(said.replace(/[.!]+$/, ""));
  if (doing && (isChore(doing[1]) || /^going to\s/i.test(doing[1])) && !/\b(?:late|behind)\b/i.test(doing[1]) && (dayIn(doing[1], today) || timeIn(doing[1]))) return { k: "task", text: tidy(unGerund(doing[1])), sure: true };
  // "I'll be home at 6", "I told Abby I'd be home by 6": where he has to be, with its time.
  const prom = !q && /^(?:(?:i|we) (?:told|promised) ([\w' ]{2,20}?) (?:that )?)?(?:i|we)(?:'d|'ll| would| will) (be (?:home|there|back|at \w[\w' ]{1,24}|done|ready).*)$/i.exec(said.replace(/[.!]+$/, ""));
  if (prom && /\d|noon/.test(prom[2])) return { k: "task", text: tidy(prom[2]), sure: true };
  // Tasks: "remind me to…", "call Dave tomorrow", or a short note.
  const lead = TASK_LEAD.exec(said.toLowerCase());
  if (lead && !q && pieces && pieces(said).length === 2) { const two = twoOf(said, own, ctx, pieces); if (two) return two; }
  if (lead && !q) return { k: "task", text: tidy(said.slice(lead[0].length)), sure: true, ...(/^remind/.test(lead[1]) ? { remind: true } : {}) };
  if (looksLikeMany(said, pieces)) return twoOf(said, own, ctx, pieces) ?? { k: "dump", text: own, strong: false };
  if (q && (find(said, facts).some((h) => h.full) || factAsk(said))) return { k: "recall", q: said };
  if (q) return { k: "claude", text: own };
  if (TASK_START.test(s)) return { k: "task", text: tidy(said), sure: true };
  // "Turn in the church safety form by January 8": a thing to do, with its day (Dec 29).
  if (words(plain) <= 16 && !/^(?:i|i'm|im|i've|we|we're|he|she|they|it|it's|this|that)\b/.test(s) && /\b(?:due|by|before)\s+(?:the\s+)?(?:(?:sun|mon|tues?|wednes|thurs?|fri|satur)day|tomorrow|end of|\d{1,2}(?:\/|st|nd|rd|th)|(?:jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)[a-z]*\.? \d)/.test(s)) return { k: "task", text: tidy(said), sure: true };
  // A plain statement: "the church needs trash bags", "Dave wants the deck done by Friday". The dump's ears know what to make of it (Dec 29).
  const was: Intent = words(plain) <= 8 && !/^(i|i'm|im|i've|we|we're|it|it's|this|that|my)\b/.test(s) ? { k: "task", text: tidy(said), sure: false } : { k: "claude", text: own };
  return pieces && !ctx.plain && !ctx.part ? { k: "said", text: own, was } : was;
}

/* ---------- reminders and check-offs (Dec 26) ---------- */
const NUM: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, "forty-five": 45, "forty five": 45, sixty: 60, "a couple": 2, "a couple of": 2, "a few": 3 };
const DUR = "(half an hour|an hour and a half|(?:\\d+(?:\\.\\d+)?|a couple(?: of)?|a few|an?|one|two|three|four|five|six|ten|fifteen|twenty|thirty|forty(?:[- ]five)?|sixty)\\s*(?:min(?:ute)?s?|h(?:ou)?rs?|hrs?)(?: and a half)?)";
/** "20 minutes", "half an hour", "an hour and a half", "2 hours" → minutes. */
export function durMin(t: string): number | null {
  const s = t.toLowerCase().trim();
  if (s === "half an hour") return 30;
  const m = /^(.+?)\s*(min(?:ute)?s?|h(?:ou)?rs?|hrs?)( and a half)?$/.exec(s);
  if (!m) return null;
  const n = /^\d/.test(m[1]) ? parseFloat(m[1]) : NUM[m[1]];
  if (!n) return null;
  const hour = m[2].startsWith("h");
  return Math.round(n * (hour ? 60 : 1) + (m[3] ? (hour ? 30 : 0.5) : 0));
}
const RM = "^(?:(?:please|hey perch|perch|can you|could you)[, ]+)*(?:remind|buzz|nudge|ping) me";
const WHENW = "(?:(?:on|at|by|this|next|every|each|the|in|and|of|other|tomorrow|today|tonight|tmrw|sun(?:day)?s?|mon(?:day)?s?|tue(?:s|sday)?s?|wed(?:nesday)?s?|thu(?:r|rs|rsday)?s?|fri(?:day)?s?|sat(?:urday)?s?|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|first|second|third|last|\\d[\\d:]*(?:st|nd|rd|th)?(?:\\s?[ap]\\.?m\\.?)?|[ap]\\.?m\\.?|morning|afternoon|evening|night|noon|midnight|days?|weeks?|weekdays?|weekends?|months?|o'?clock),?\\s+)+";
export function remindOf(said: string): Intent | null {
  const t = norm(said).replace(/[.!]+$/, "");
  let m = new RegExp(`${RM} (?:in|after) ${DUR},? (?:to|about|that) (.+)$`, "i").exec(t);
  if (m) { const n = durMin(m[1]); if (n) return { k: "remind", text: tidy(m[2]), inMin: n }; }
  m = new RegExp(`${RM} (?:to|about) (.+?) in ${DUR}$`, "i").exec(t);
  if (m) { const n = durMin(m[2]); if (n) return { k: "remind", text: tidy(m[1]), inMin: n }; }
  m = new RegExp(`${RM} (?:when|once|as soon as) i(?:'m| am)? (?:get |got |arrive |am )?(to work|at work|in to work|into work|home|to the house|off work|off|done with work|done work|leave work|out of work),? to (.+)$`, "i").exec(t);
  if (m) return { k: "remindAt", text: tidy(m[2]), place: /home|house/i.test(m[1]) ? "home" : /off|done|leave|out/i.test(m[1]) ? "off" : "work" };
  m = new RegExp(`${RM} before (?:work|i (?:leave|go)(?: for work| to work)?),? to (.+)$`, "i").exec(t);
  if (m) return { k: "remindAt", text: tidy(m[1]), place: "before" };
  m = new RegExp(`${RM} (${WHENW})(?:to|about|that) (.+)$`, "i").exec(t);
  if (m) return { k: "task", text: tidy(`${m[2]} ${m[1].trim().replace(/,$/, "")}`), sure: true, remind: true };
  return null;
}
/** "Waiting on tile from Home Depot", "waiting on Chris for a quote", "Chris owes me a quote by Friday". */
export function waitingOf(said: string, today: string): { who: string; what: string; by: string | null } | null {
  const t = norm(said).replace(/[.!]+$/, "");
  const W = "^(?:(?:i'?m|we'?re|i am|we are) )?(?:still )?waiting (?:on|for) ";
  const a = new RegExp(`${W}(.+?) from (.+)$`, "i").exec(t);
  const b = a ? null : new RegExp(`${W}(.+?) (?:for|about|to|on) (.+)$`, "i").exec(t);
  const c = a || b ? null : /^((?:my |the )?[\w'&.-]+(?: [\w'&.-]+){0,2}) (?:still )?owes? (?:me|us) (.+)$/i.exec(t);
  const m = a ? { who: a[2], what: a[1] } : b ? { who: b[1], what: b[2] } : c ? { who: c[1], what: c[2] } : null;
  if (!m || /^(i|we|you|they|who|what)$/i.test(m.who)) return null;
  let by: string | null = null;
  const take = (x: string) => { const d = dayRef(x.toLowerCase(), today); if (!d.day) return x; by = d.day; return x.replace(new RegExp(`\\s*(?:\\b(?:by|on|this|next|until|till|before)\\s+)*\\b(?:tonight|today|tomorrow|tmrw|${WD_RE})\\b.*$`, "i"), "").trim(); };
  const who = take(m.who).replace(/^(?:the|my)\s+/i, (x) => (/my/i.test(x) ? "my " : "the ")).trim(), what = take(m.what).trim();
  if (!who || !what || who.split(" ").length > 4) return null;
  return { who: who.charAt(0).toUpperCase() + who.slice(1), what, by };
}
/** "I salted the walks", "called Dave", "we hung the lights": the plain past, and the verb it came from. */
const PAST: Record<string, string> = { swept: "sweep", hung: "hang", sent: "send", paid: "pay", bought: "buy", sold: "sell", built: "build", wrote: "write", fed: "feed", "took out": "take out", "set up": "set up", "put away": "put away", "turned in": "turn in", "picked up": "pick up", "dropped off": "drop off", "got rid of": "get rid of",
  "went to": "go to", "talked to": "talk to", "talked with": "talk to", "met with": "meet with", met: "meet", made: "make", brought: "bring", gave: "give", told: "tell", helped: "help", took: "take", "took down": "take down", "took back": "take back", "put up": "put up", "cleaned up": "clean up", "cleaned out": "clean out", "signed up": "sign up", "sent out": "send out", "looked at": "look at", "looked into": "look into", "worked on": "work on", prayed: "pray", visited: "visit", preached: "preach", taught: "teach", watched: "watch", moved: "move", hauled: "haul", "hauled off": "haul off", ran: "run", dug: "dig", drove: "drive" };
for (const v of "salt shovel plow call text email message order fix repair replace change install clean wash vacuum mop paint patch caulk seal mow rake haul deliver return schedule book submit sign file print invoice bill mail ship list measure quote assemble organize sort empty study update renew cancel walk load unload stack test winterize inspect grout sand stain prime tile weld wire plumb unclog drain flush lock unlock dust polish wipe scrub trim cut weed water feed rotate smoke grill bake cook wrap pack unpack finish".split(" ")) {
  const p = /e$/.test(v) ? v + "d" : /[^aeiou]y$/.test(v) ? v.slice(0, -1) + "ied" : /^(?:mop|ship|trim|plan|stop|wrap|unplug|scrub|unclog)$/.test(v) ? v + v.slice(-1) + "ed" : v + "ed";
  if (v !== "cut" && v !== "feed") PAST[p] = v;
}
PAST.cancelled = "cancel"; PAST.shovelled = "shovel"; PAST.turned = PAST.turned ?? "";
const PAST_RE = new RegExp(`^(?:(i|we)(?:'ve| have)?\\s+)?(?:just\\s+|already\\s+|finally\\s+|also\\s+)*(${Object.keys(PAST).filter((k) => PAST[k]).sort((a, b) => b.length - a.length).join("|")})\\s+(.+)$`, "i");
/** What he says he finished, in the words of the thing itself, plus how to write it down as a win. */
export function doneOf(said: string): { what: string; win: string; ago?: number } | null {
  const t = norm(said).replace(/[.!]+$/, "");
  if (/\b(not|n't|never|almost|nearly|half|when|if|until|before|after|once)\b/i.test(t) || t.split(" ").length > 14) return null;
  const bare = (x: string) => x.replace(/^(?:the|my|our|with|all)\s+/i, "").replace(/\s+(?:today|already|now|just now|this morning|tonight|for today)$/i, "").replace(/^(?:the|my|our)\s+/i, "").trim();
  const out = (x: string, win = x) => { const what = bare(x); return what && !/^(it|that|this|them|everything|all|work|here|for the day|for today|for the night)$/i.test(what) ? { what, win: tidy(win) } : null; };
  let m = /^(?:i(?:'ve| have)?\s+|we(?:'ve| have)?\s+)?(?:just\s+|already\s+|finally\s+)*(finished(?: up)?|completed|wrapped up|knocked out|took care of|crossed off|checked off)\s+(.+)$/i.exec(t);
  if (m) return out(m[2], `${m[1]} ${m[2]}`);
  m = /^(?:i\s+|we\s+)(?:just\s+|already\s+|finally\s+)*got\s+(.+?)\s+(?:done|finished)$/i.exec(t) ?? /^(?:i(?:'m| am)\s+|we(?:'re| are)\s+)?(?:all\s+)?(?:done|finished)(?:\s+with|:|,)\s+(.+)$/i.exec(t);
  if (m) return out(m[1]);
  m = /^(?:mark|check|cross|tick)\s+(?:off\s+)?(.+?)\s+(?:as\s+|off\s+as\s+)?(?:done|off|complete|completed|finished)$/i.exec(t) ?? /^(?:check|cross|tick)\s+off\s+(.+)$/i.exec(t);
  if (m) return out(m[1].replace(/\s+off$/i, ""));
  // "I got the walks salted".
  m = /^(?:i|we)\s+(?:just\s+|finally\s+)*got\s+(.+?)\s+(\w+)$/i.exec(t);
  if (m && PAST[m[2].toLowerCase()]) { const o = out(`${PAST[m[2].toLowerCase()]} ${bare(m[1])}`); return o && { what: o.what, win: tidy(`${m[2]} ${m[1]}`) }; }
  // "I salted the walks", "called Dave" (but not a story: "I called Dave and he wants a quote").
  m = PAST_RE.exec(t);
  if (m && !(/^(?:told|gave)$/i.test(m[2]) && /\b(?:i|we)(?:'d|'ll| would| will| could| can)\b/i.test(m[3])) && !/\b(?:and|but|so|because)\s+(?:he|she|they|it|we|i|now|need|wants?)\b|\b(?:wants?|needs?|said|says)\b|\bmy mind\b|\bmistakes?\b|\ba mess\b|\bsure\b/i.test(m[3]) && !(/^took$/i.test(m[2]) && /^(?:off|the day|a day|forever|a while|too|longer|time)\b/i.test(m[3])) && !(/^(?:moved|ran|told|gave)$/i.test(m[2]) && /\b(?:to|until|out|back|late|into|over) (?:\d|noon|(?:sun|mon|tues|wednes|thurs|fri|satur)day|tomorrow|next|of|by)\b|^(?:out|late|into|over|behind)\b/i.test(m[3])) && (m[1] || (t.split(" ").length <= 8 && !/^(?:set up|put away)$/i.test(m[2])))) { // "set up chairs" is a thing to do; "I set up the chairs" is done
    const ago = /\byesterday\b/i.test(m[3]) ? 1 : 0, obj = m[3].replace(/\s*\b(?:yesterday|last night)\b/i, "").trim();
    const o = out(`${PAST[m[2].toLowerCase()]} ${bare(obj)}`);
    if (o && obj) return { what: o.what, win: tidy(`${m[2]} ${bare(obj) === obj ? obj : obj.replace(/\s+(?:today|already|now|just now|this morning|tonight|for today)$/i, "")}`), ...(ago ? { ago } : {}) };
  }
  m = /^(.+?)\s+(?:is|are)\s+(?:all\s+)?(?:done|finished|complete|completed|taken care of)$/i.exec(t);
  if (m && !/^(what|who|when|it|that|this|everything|work|he|she|they|dinner|lunch|breakfast)$/i.test(m[1])) return out(m[1]);
  return null;
}

const tidy = (t: string) => { const x = t.replace(/\s+to my (list|tasks|inbox)$/i, "").trim(); return x.charAt(0).toUpperCase() + x.slice(1); };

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
const monthDayWord = (d: string) => `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][+d.slice(5, 7) - 1]} ${+d.slice(8)}`;
/* "Friday" is this week's. Further out it says which one: "Friday, Jan 15" (Dec 29). */
const DAYW = (day: string, today: string) => { const w = WD[dowOf(day)][0].toUpperCase() + WD[dowOf(day)].slice(1), n = Math.round((Date.parse(day) - Date.parse(today)) / 864e5); return day === today ? "today" : n === 1 ? "tomorrow" : Math.abs(n) > 6 ? `${w}, ${monthDayWord(day)}` : w; };
export const dayWord = DAYW;
/** "15:30" → "3:30 PM" */
export const clock = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return `${((h + 11) % 12) + 1}${m ? ":" + String(m).padStart(2, "0") : ""} ${h < 12 ? "AM" : "PM"}`; };
export const KIND_WORDS: Record<DayKind, string> = { off: "a day off", handyman: "a handyman day", work: "a work day", usual: "your usual day" };

const PUTW: Record<StretchWord, string> = { before: "Before work", after: "After work", work: "At work", home: "At home", drive: "On the drive", morning: "This morning", afternoon: "This afternoon", evening: "Tonight", any: "Anytime" };
/** What Perch will do with it, shown under the box while he types (so nothing happens by surprise). */
/** "9 AM", or "9–10:30 AM" when it isn't the usual hour. */
export function spanSaid(a: string, b: string | null | undefined): string {
  const len = b ? (+b.slice(0, 2) - +a.slice(0, 2)) * 60 + +b.slice(3) - +a.slice(3) : 60;
  return !b || len === 60 || len <= 0 ? clock(a) : (a < "12:00") === (b < "12:00") ? `${clock(a).slice(0, -3)}–${clock(b)}` : `${clock(a)}–${clock(b)}`;
}
export function preview(i: Intent, today: string, labels: string[] = []): string {
  switch (i.k) {
    case "dateday": return i.day ? `Date day · ${WD[new Date(i.day + "T12:00:00").getDay()].replace(/^./, (c) => c.toUpperCase())}` : "No date day this week";
    case "none": case "thanks": case "hello": case "here": case "night": case "chat": return "";
    case "running": return "Next up, and who to tell";
    case "latework": return "Your hours";
    case "same": return `The same, for ${DAYW(i.day, today)}`;
    case "maps": return `The way to ${i.to}`;
    case "math": return i.text.replace(/\.$/, "");
    case "listof": return "Looks at your list";
    case "clearchat": return "Clears this conversation";
    case "shift": { const w = (c: Clock) => `${((c.h + 11) % 12) + 1}${c.m ? `:${String(c.m).padStart(2, "0")}` : ""}`; return `Work ${i.start && i.end ? `${w(i.start)} to ${w(i.end)}` : i.start ? `starts at ${w(i.start)}` : `ends at ${w(i.end!)}`} · ${DAYW(i.day, today)}`; }
    case "swapdays": return `Swaps ${DAYW(i.a, today)} and ${DAYW(i.b, today)}`;
    case "groc": return i.do === "show" ? "Shows the grocery list" : i.do === "clear" ? "Clears the grocery list" : i.do === "off" ? "Takes it off the grocery list" : "Checks it off the grocery list";
    case "startlist": return `Starts a list · ${i.name}`;
    case "clearday": return `Clears ${!i.part ? DAYW(i.day, today) : i.day === today ? (i.part === "evening" ? "tonight" : `this ${i.part}`) : `${DAYW(i.day, today)} ${i.part}`}`;
    case "said": return preview(i.was, today, labels);
    case "help": return "Shows what Perch understands";
    case "workouts": return i.on ? "Turns workouts on" : "Turns workouts off";
    case "steps": return i.on ? "Brings the steps back" : "Hides the steps";
    case "day": return i.to ? `Days off · ${DAYW(i.day, today)} through ${DAYW(i.to, today)}` : `Makes ${DAYW(i.day, today)} ${KIND_WORDS[i.kind]}`;
    case "move": return `Moves ${i.what}${i.by != null ? ` ${Math.abs(i.by)} min ${i.by > 0 ? "later" : "earlier"}` : i.to ? ` to ${i.to.h === 12 && i.to.ap === "pm" && !i.to.m ? "noon" : `${((i.to.h + 11) % 12) + 1}${i.to.m ? `:${String(i.to.m).padStart(2, "0")}` : ""}${i.to.ap ? ` ${i.to.ap.toUpperCase()}` : ""}`}` : ""}${i.dayless ? "" : ` · ${DAYW(i.day, today)}`}`;
    case "skip": return `Skips ${i.what} · ${DAYW(i.day, today)}`;
    case "weekly_off": return `Off your usual week · ${WD[i.dow][0].toUpperCase() + WD[i.dow].slice(1)}s`;
    case "ask": return "Perch answers right here";
    case "paid": return `Marks ${i.bill} paid`;
    case "bill_amount": return `Sets ${i.bill} to $${i.amount}`;
    case "task": return ["Adds a task", ...labels].join(" · ");
    case "dump": return i.strong ? "A list · Perch sorts it in the dump" : "A few things · Perch offers to sort them";
    case "money": return "Checks the budget";
    case "bucket": { const a = i.act; return a.do === "add" ? `Adds a bucket${a.name ? `: ${a.name}` : ""}` : a.do === "move" ? (a.amount == null ? `Covers ${a.to} from ${a.from}` : `Moves $${a.amount} from ${a.from} to ${a.to}`) : a.do === "by" ? `Gives ${a.name} $${Math.abs(a.amount)} ${a.amount < 0 ? "less" : "more"}` : `Gives ${a.name} $${a.amount}`; }
    case "afford": return i.q.amount != null ? `Checks the budget · $${i.q.amount}` : "Checks the budget";
    case "plan": return i.plan.start ? `Adds to your calendar · ${DAYW(i.plan.day, today)} ${spanSaid(i.plan.start, i.plan.end)}` : i.plan.allDay ? `Adds to your calendar · ${DAYW(i.plan.day, today)} · all day` : `Adds to your calendar · ${DAYW(i.plan.day, today)} · asks the time`;
    case "planweek": return "Opens Plan your week";
    case "pray": return i.notes ? "Adds to your prayer list · with a note" : "Adds to your prayer list";
    case "prayers": return "Opens your prayer list";
    case "remind": return `Buzzes you in ${i.inMin >= 60 && i.inMin % 60 === 0 ? `${i.inMin / 60} ${i.inMin === 60 ? "hour" : "hours"}` : `${i.inMin} min`}`;
    case "few": return "Two things. I'll do both";
    case "wake": return `Buzzes you · ${clock(i.at)}`;
    case "remindAt": return i.place === "before" ? "Buzzes you before work" : i.place === "home" ? "Buzzes you when you're due home" : i.place === "off" ? "Buzzes you when work ends" : "Buzzes you when work starts";
    case "done": return `Checks off ${i.what}`;
    case "undo": return "Undoes the last change";
    case "waiting": return `Keeps an eye on it · ${i.who}`;
    case "open": return i.what === "shutdown" ? "Opens Close the day" : i.what === "morning" ? "Opens your Morning" : i.what === "remembered" ? "Opens what Perch remembers" : i.what === "lists" ? "Opens your checklists" : i.what === "study" ? "Opens your study plan" : "Opens the dump";
    case "pushall": return `Moves what's left to ${DAYW(i.day, today)}`;
    case "one": return "Sets today's one thing";
    case "find": return "Perch looks through your calendar and tasks";
    case "billpaid": return "Checks your bills";
    case "namebird": return `He'll be ${i.name}`;
    case "joke": return "Okay. You asked for it";
    case "shareweek": return "Your week, ready to text";
    case "job": return { quote: "Writes the quote", yes: "Turns the quote into a job", no: "Takes the quote off", made: "What you've made", pot: "What's set aside", spend: "Counts it on that pot", goal: "Sets what you're saving for", hold: "Works out the split", split: "Keeps that split", start: "Starts the clock", pause: "Stops the clock", resume: "Starts the clock again", finish: "Finishes the job", paid: "Marks it paid", part: "Adds it to the job", hours: "Adds the time to the job", owed: "Who still owes you", open: "Opens your jobs" }[i.job.do];
    case "moveday": return `Moves it to ${DAYW(i.day, today)}`;
    case "put": return `${PUTW[i.part]}${i.day === today ? "" : ` · ${DAYW(i.day, today)}`}`;
    case "extra": { const x = i.x; return x.do === "wake" ? `Your day starts at ${clock(x.at)}` : x.do === "layout" ? `Lays out ${DAYW(x.day, today)}` : x.do === "pick" ? "Your extras" : x.do === "ask" ? (x.on ? "Asks about it again" : "Stops asking about it") : x.do === "every" ? "On your week, without asking" : x.do === "add" ? `Goes on ${DAYW(x.day, today)}` : "Off that day"; }
    case "moveat": return `Moves what's then · ${DAYW(i.day, today)}`;
    case "heard": return `No more waiting on ${i.who}`;
    case "cancelplan": return `Takes it off${i.day ? ` · ${DAYW(i.day, today)}` : ""}`;
    case "notdone": return "Keeps it on your list";
    case "nowdone": return i.what ? "Ends your work day" : "Checks off what's now";
    case "shop": return "On the grocery list";
    case "timer": return `Buzzes you in ${i.mins} min`;
    case "look": return `${i.mode === "dark" ? "Dark" : i.mode === "light" ? "Light" : "Follow the sun"}`;
    case "keepdate": return "A date to remember, every year";
    case "askdate": return "Perch knows that one";
    case "headsup": return `Heads up · ${i.opens && i.opens > today ? `opens ${monthDayWord(i.opens)}, ` : ""}due ${monthDayWord(i.due)}`;
    case "keep": return `Keeps it for ${i.keep.title === "Kept free" ? "you" : i.keep.title.charAt(0).toLowerCase() + i.keep.title.slice(1)} · ${DAYW(i.keep.day, today)}`;
    case "debt": return { set: "Updates your debt plan", paid: "Counts it on your debt plan", monthly: "Sets what you pay a month", method: "Changes the order", whatif: "See what it changes", ask: "Your debt plan answers", open: "Opens your debt plan" }[i.debt.do];
    case "ahead": return i.ask.due ? `What's due · ${i.ask.label}` : `What's ahead · ${i.ask.label}`;
    case "study": return i.mins ? `Plans study time · due ${DAYW(i.due, today)}`.replace(/due (\w+day)$/, (_m, d: string) => `due ${Date.parse(i.due) - Date.parse(today) > 6 * 864e5 ? monthDayWord(i.due) : d}`) : "Plans study time · asks how long";
    case "blocktime": return `Sets aside ${i.mins < 60 ? `${i.mins} min` : `${i.mins / 60} ${i.mins === 60 ? "hour" : "hours"}`} · ${DAYW(i.day, today)}`;
    case "studied": return "Counts it toward your study plan";
    case "studyask": return "Checks your study plan";
    case "newlist": return `A checklist · ${i.list.name} · ${i.list.steps.length} ${i.list.steps.length === 1 ? "step" : "steps"}`;
    case "list": return i.ask.do === "open" ? `Opens ${i.ask.name}` : i.ask.do === "add" ? `Adds a step to ${i.ask.name}` : i.ask.do === "take" ? `Takes a step off ${i.ask.name}` : `What's left on ${i.ask.name}`;
    case "remember": return "Perch remembers it";
    case "recall": return "Perch looks through what you've told it";
    case "forget": return "Forgets it";
    case "lasttime": return "Looks through what you've done";
    case "claude": return "Goes to Claude";
  }
}
