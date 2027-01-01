/* Things he says in a dump that aren't things to do later: "I'm off Friday", "skip the gym today", "paid Chase", "I already
   called Dave", "Dad's birthday is March 3" (Dec 29: they became tasks named "Don't work" and "Paid chase"). Talk already knows
   what they mean, so the dump asks it, lists them under "Perch will do", and does them on Put away. Whatever it can't do then
   stays as a task in his own words: nothing he said is lost. */
import { calendarNames, dayPrefs, pickedCalendars } from "./autofill";
import { db } from "./db";
import { openPrayers, prayers } from "./morning";
import type { HeadData, Task } from "../head/types";
import { pieces } from "../head/dump-sort";
import { matchTasks, talkCtx, type Reply } from "./talk";
import { aliasOf, preview, understand, type Ctx, type Intent } from "./talk-words";
import { blocksFor, loadWeek } from "./week";
import { dayIn } from "./when";
import { eachDay } from "./everyday";

export interface Doing { act: Intent; hint: string; /** His words for this one, when he said two at once ("paid Chase and the power bill"). */ title?: string; /** Who it was about: the next "him" is him. */ who?: string }
/** A thing to do now · fact: to remember, in plain words · "drop": only talk ("thanks", "I'm home") · "back": he took the last one back · null: the dump's own to read. */
/** `at`: the day he's in the middle of talking about, and whether he goes on with "so…" (then it was only the reason). */
export type Doer = ((said: string, at?: { day?: string | null; so?: boolean }) => Doing | Doing[] | { fact: string } | "drop" | "back" | null) & { have?: Have };
/** What he has already, so a dump never makes a second one (head/dump-sort.ts, haveIt). His tasks come with the dump's own data. */
export interface Have { plans: { title: string; day: string; start: string | null }[]; prayers: { text: string; notes?: string }[] }

const JOINED = /^(?:(?:and|oh|also|then|so|plus|okay|ok|um|uh|well|but|yeah|anyway|perch|hey perch)[\s,]+)+/i;
const PLAIN = new Set<Intent["k"]>(["extra", "weekly_off", "shift", "swapdays", "clearday", "keepdate", "studied", "remind", "remindAt", "wake", "keep", "dateday", "paid", "bill_amount", "waiting", "one", "skip", "move", "moveat", "cancelplan", "pushall", "bucket"]);
/** Said as done: "I already…", "done with…", "finished…", "…is done". Not a story ("I went to the store"). */
/* Why, not what: "skip the gym today because I'm sore", "I get off at 2 so I can make the appointment". */
const WHY = /\s+(?:because|since|'?cause|cuz)\s+(?:i|i'm|we|we're|my|it|it's|the|there|there's|he|she|they|abby|abby's)\b.*$|\s+so\s+(?:that\s+)?(?:i|we)\s+can\b.*$|\s+so\s+(?:i'?m|i am|we'?re|we are)\s+off(?:\s+(?:then|too))?$/i;
const BACK = /^(?:(?:oops|oh|no|nope|wait|sorry|actually|but|hold on)[\s,]+)*(?:never ?mind|scratch that|undo that|forget (?:it|that)|take that back)(?:\s+that)?$/i;
const CHORES = "mopped|vacuumed|swept|mowed|cleaned|fixed|called|texted|emailed|sent|mailed|changed|replaced|salted|shoveled|plowed|washed|ordered|locked up|unlocked|emptied|folded|watered|fed|returned|dropped off|picked up|put away|took out|turned in|signed|printed|hung|patched|painted|sealed|scrubbed|restocked|filed|scheduled|booked|canceled|cancelled";
const DONE = new RegExp(`^(?:i|we) (?:just |already |finally )*(?:${CHORES}) (?!me\\b|us\\b)\\S|${/\balready\b|^(?:i'?m |we'?re )?(?:all )?(?:done|finished) (?:with|the|my|our)\b|^(?:i|we) (?:just )?(?:finished|knocked out|took care of|wrapped up)\b|^(?:i|we) (?:just |finally )?got (?:the |my |our )?.+ (?:done|finished|in|up|out|(?!need)[a-z]{3,}ed)$|\b(?:is|are) (?:all )?(?:done|finished|taken care of)$/i.source}`, "i");

const RUNS_OUT = /\b(?:expires?|expiring|runs? out|opens?|closes?|renews?|is up|lapses?|good (?:through|until|till))\b/i;
/* "The boiler guy's name is Rick": worth keeping, and never a note on the next thing. */
const NAMES = /'s (?:first |last |full )?(?:name|phone|cell|number|phone number|cell number|address|email|extension|shoe size|size|gate code|code|wifi|birthday) is\b/i;

const WD = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const longDay = (d: string, today: string) => (Date.parse(d) - Date.parse(today) === 864e5 ? "tomorrow" : WD[new Date(`${d}T12:00:00Z`).getUTCDay()]);

/** `off`: a day that's already off in his week. "Tomorrow is my day off, so…" is then only the day for what follows. */
export function doerOf(c: Ctx, open: Task[], off: (day: string) => boolean, groceries: string[] = [], idle: (i: Intent) => string | null = () => null): Doer {
  const today = c.today, heard = new Map<string, ReturnType<Doer>>(); // he adds to the end: what came before is read once
  return (said, at = {}) => {
    const k = `${at.day ?? ""}|${at.so ? 1 : 0}|${said}`, had = heard.get(k); if (had !== undefined) return had;
    const r = hearIt(said, at); if (heard.size > 600) heard.clear(); heard.set(k, r); return r;
  };
  function hearIt(said: string, at: { day?: string | null; so?: boolean }): ReturnType<Doer> {
    const whole = said.replace(JOINED, "").replace(/[.\s]+$/, "").trim(); if (BACK.test(whole)) return "back";
    const t = whole.replace(WHY, "").replace(/\boff (?:the|my|our) list$/i, "off the grocery list").replace(/^((?:push|move|bump|shift|change)\b.+?)\s+instead of\s+.+$/i, "$1").trim(); if (!t || t.split(/\s+/).length > 24) return null;
    const kept = t.replace(/^(?:i |we )?(?:can'?t|cannot|don'?t(?: let me)?) forget (?:that |about )?(?=.+\b(?:is|are|expires?|on)\b)/i, "");
    const ear = (x: string) => understand(x, { ...c, part: true }, pieces);
    // "Never mind the haircut": off his list if it's on it; if it isn't, there's nothing to do.
    const drop = t.match(/^never ?mind (?:about )?(?:the |my |our |that )?(.{3,40})$/i); if (drop) { const hit = matchTasks(drop[1], open, today)[0]; return hit && hit.score >= 0.99 ? { act: { k: "cancelplan", what: drop[1].toLowerCase(), day: null, raw: `cancel ${drop[1]}` }, hint: `Takes “${hit.t.title}” off your list` } : "drop"; }
    // "I'm off Monday and Wednesday": each day.
    const days = eachDay(t, today)?.map((x) => ({ x, act: ear(x) })); if (days && days.every((d) => PLAIN.has(d.act.k) || d.act.k === "day")) return days.map((d) => ({ act: d.act, hint: preview(d.act, today), title: d.x.charAt(0).toUpperCase() + d.x.slice(1) }));
    // "Paid Chase and the power bill": two bills.
    const both = t.match(/^(?:i |we )?(?:just |already )?(paid) (.+? and .+)$/i);
    if (both) { const all = both[2].split(/\s*,\s*(?:and\s+)?|\s+and\s+/i).map((x) => `Paid ${x.trim()}`), acts = all.map(ear); if (all.length > 1 && acts.every((x) => x.k === "paid")) return acts.map((x, n) => ({ act: x, hint: preview(x, today), title: all[n] })); }
    let i = ear(kept);
    // "…the office is closed", in the middle of talking about tomorrow: tomorrow.
    if (!dayIn(t, today) && at.day && !PLAIN.has(i.k) && i.k !== "day" && /^(?:the |our )?(?:office|church|building)\b.*\bclosed$|^(?:i|we)(?:'m| am|'re| are)?\s*(?:not|don'?t|won'?t)\b.*\bwork(?:ing)?$|^(?:i'm|i am|we're|we are) (?:off|closed)$/i.test(t)) { const w = ear(`${t} ${at.day === today ? "today" : longDay(at.day, today)}`); if (w.k === "day") i = w; }
    // "Tomorrow I work at 7 and I get off at 3:30": tomorrow is the day for both.
    if (at.day && at.day !== today && !dayIn(t, today)) { if (i.k === "extra") { if ("day" in i.x && i.x.day === today) i = { ...i, x: { ...i.x, day: at.day } }; } else if ("day" in i && i.day === today) i = { ...i, day: at.day } as Intent; else if (i.k === "wake" && !i.day) i = { ...i, day: at.day }; }
    // His words for the row, without the run-up and the reason: "I need to skip the gym today because I'm sore" → "Skip the gym today".
    // A reason with a plan or news in it stays: "…so I can make the baby's appointment at 3", "…so I can't make lunch with Marty".
    const why = whole.match(WHY)?.[0] ?? "", full = why && (/\d|\bcan'?t\b/i.test(why) || dayIn(why, today)) ? whole : t;
    const bare = full.replace(/^(?:(?:please|can you|could you|would you|i need to|i have to|i want to|i gotta|i should|i think i'm gonna|we need to|we have to)\s+)+(?=[a-z]+\s)/i, ""), words1 = bare.charAt(0).toUpperCase() + bare.slice(1);
    // The hint in his capitals: "Moves meeting with TJ to 7".
    const his = "what" in i && typeof i.what === "string" ? t.match(new RegExp(i.what.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"))?.[0] : null;
    const yes = (x: Intent, hint = idle(x) ?? preview(his ? ({ ...x, what: his } as Intent) : x, today)): Doing => ({ act: x, hint, title: words1 }); // "skip the gym", and it isn't on: it says so
    if (PLAIN.has(i.k)) return i.k === "move" && !aliasOf(i.what) && !/\b(?:meeting|appointment|coffee|lunch|dinner|breakfast|call|haircut|dentist|doctor|interview|practice|plan|group|class|study|service|rehearsal|checkup|check-up|visit|walkthrough|training|lesson)\b/i.test(i.what) ? null : yes(i);
    switch (i.k) {
      case "undo": return "back";
      case "moveday": return /^(?:(?:can|could) (?:you|we) |let'?s |please |i need to |we need to )*(?:push|move|bump|shift|postpone|delay|reschedule|switch|slide)\b|\bcan wait\b|\binstead\b|\bput off\b/i.test(t) ? yes(i) : null; // "schedule the elevator inspection Monday" is a thing to do
      case "thanks": case "hello": case "here": case "night": case "running": case "clearchat": return "drop";
      case "remember": return i.strong ? (/^(?:save|write down|jot down|note)\b/i.test(t) ? { fact: i.text } : null) : NAMES.test(i.text) ? { fact: i.text } : null;
      case "chat": return i.what === "sick" || i.what === "ache" ? null : "drop";
      case "day": return !i.to && i.kind === "off" && off(i.day) ? (/^(?:i'?m|i am|we'?re|we are) taking (?:\w+ ){1,2}(?:off|instead)$/i.test(t) ? "drop" : null) : i.kind === "work" && !off(i.day) ? null : yes(i);
      case "groc": return i.do === "show" ? null : i.do !== "got" ? yes(i) : i.items.some((x) => groceries.some((g) => g.includes(x.toLowerCase()) || x.toLowerCase().includes(g))) ? yes(i) : /\b(?:milk|eggs?|bread|butter|cheese|meat|chicken|beef|fruit|vegetables|cereal|coffee|sugar|flour|rice|pasta|diapers|wipes|formula|snacks|juice|yogurt|bananas|apples|potatoes|onions|soap|shampoo|toothpaste|detergent)\b/i.test(t) ? "drop" : null; // got, and it wasn't on the list: nothing to do
      case "study": return i.mins && /\bdue\b/i.test(t) ? yes(i) : null;
      case "headsup": return RUNS_OUT.test(t) && !/^(?:renew|get|call|check|turn|sign|send|file|submit|finish|pay|do|make|take)\b/i.test(t) ? yes(i) : null; // "due January 8" is a task with its day
      case "newlist": return i.list.steps.length >= 2 ? yes(i) : null;
      case "list": return i.ask.do === "add" || i.ask.do === "take" ? yes(i) : null;
      case "blocktime": return /^(?:block|set aside|reserve|carve|hold|protect)\b/i.test(t) ? yes(i) : null;
      case "job": { const id = "id" in i.job ? i.job.id : null, j = c.jobs?.find((x) => x.id === id); return ["paid", "hours", "part", "yes", "no"].includes(i.job.do) ? { ...yes(i), ...(j?.client ? { who: j.client } : {}) } : null; }
      case "debt": return ["set", "paid", "monthly"].includes(i.debt.do) ? yes(i) : null;
      case "done": {
        const hit = matchTasks(i.what, open, today)[0]; // on his list: checked off. Not on it, but plainly said as done: a win.
        return hit && hit.score >= 0.99 ? yes(i, `Checks off “${hit.t.title}”`) : DONE.test(t) && !at.so ? yes(i, "Counts it as done") : null;
      }
      default: return null;
    }
  }
}

/** The doer for right now: his bills, lists, jobs and week as they are. */
export async function doerFor(data: HeadData): Promise<Doer> {
  const [c, w, swaps, cal, prefs, pray] = await Promise.all([talkCtx(), loadWeek(), db.settings.where("key").startsWith("swap:").toArray(), db.calendar.toArray().catch(() => []), dayPrefs(), prayers().catch(() => [])]);
  const mine = pickedCalendars(prefs, calendarNames(cal));
  const have: Have = {
    plans: cal.filter((e) => e.day >= c.today && e.rsvp !== "declined" && (e.id.startsWith("perch:") || !e.calendar || mine.has(e.calendar))).map((e) => ({ title: e.title, day: e.day, start: e.all_day ? null : e.start })),
    prayers: openPrayers(pray).map((p) => ({ text: p.text, notes: p.notes })),
  };
  const kinds = new Map(swaps.map((s) => [s.key.slice(5), (s.value as { kind?: string } | null)?.kind]));
  const off = (day: string) => (kinds.get(day) ? kinds.get(day) === "off" : !blocksFor(w, day).some((b) => b.key === "work" || b.key === "handyman"));
  const now = [...data.tasks.values()].filter((t) => t.status === "open");
  return Object.assign(doerOf(c, now.filter((t) => !t.grocery), off, now.filter((t) => t.grocery || /^buy /i.test(t.title)).map((t) => t.title.toLowerCase().replace(/^buy\s+/, "")), await (await import("./extra-acts")).idleNow(c.today).catch(() => undefined)), { have });
}

/** Does it, the way Talk would. `asks`: it needs one more word from him, so Talk holds the question. `cant`: nothing matched; the caller keeps his words. */
export async function doNow(i: Intent): Promise<{ undo?: () => Promise<void>; text: string; end: "did" | "asks" | "cant" | "nothing" }> {
  const T = await import("./talk"), r: Reply | null = await T.act(i).catch(() => null);
  if (!r) return { text: "", end: i.k === "groc" ? "nothing" : "cant" };
  if (r.undo) return { undo: r.undo, text: r.text, end: "did" };
  if (r.none) return { text: r.text, end: "nothing" };
  const add = r.chips?.find((c) => c.act === "task" && c.label === "Add it"); // "push the filters to Friday", and there were none: on his list for Friday
  if (add) { const t = await T.act({ k: "task", text: add.arg ?? "", sure: true }).catch(() => null); if (t?.undo) return { undo: t.undo, text: t.text, end: "did" }; }
  const asks = (r.chips ?? []).filter((c) => c.act !== "claude");
  if (asks.length) { T.tell(r.text, r.chips); return { text: r.text, end: "asks" }; }
  return { text: r.text, end: ["moveday", "move", "moveat", "cancelplan", "job", "debt", "list", "bucket"].includes(i.k) ? "cant" : "nothing" };
}
