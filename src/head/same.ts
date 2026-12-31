/* "Is this already on the list?" — loose enough for "Rent the sod cutter" vs "Rent sod cutter",
   strict enough that "Buy materials" for one job isn't "Buy materials" for another (callers compare within a project). */
import type { Task } from "./types";

const SKIP = new Set(["a", "an", "the", "my", "our", "some", "to", "for", "of", "and", "at", "on", "in", "with", "from", "up", "out", "please"]);

const seen = new Map<string, string>(); // his whole list is read again each time the dump counts
export function normTitle(s: string): string {
  const had = seen.get(s); if (had !== undefined) return had;
  if (seen.size > 4000) seen.clear();
  const n = plainTitle(s); seen.set(s, n); return n;
}
function plainTitle(s: string): string {
  return s.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9\s]/g, " ").split(/\s+/)
    .filter((w) => w && !SKIP.has(w))
    .map((w) => (w.length > 3 ? w.replace(/ies$/, "y").replace(/(?<!s)s$/, "") : w))
    .join(" ");
}
/** One letter off, in a word long enough for a slip ("cuter" for "cutter"). Never a number: room 204 isn't room 214. */
function slip(a: string, b: string): boolean {
  if (a.length < 5 || b.length < 5 || Math.abs(a.length - b.length) > 1 || /\d/.test(a + b)) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  let j = 0; while (j < Math.min(a.length, b.length) - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  return Math.max(a.length, b.length) - i - j <= 1;
}

export function sameTask(a: string, b: string): boolean {
  const x = normTitle(a), y = normTitle(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const A = [...new Set(x.split(" "))], B = [...new Set(y.split(" "))];
  const onlyA = A.filter((w) => !B.includes(w)), onlyB = B.filter((w) => !A.includes(w));
  // One word swapped for another is another thing ("…on the second floor", "…on the third"), however long the rest is.
  if (onlyA.length && onlyB.length) return onlyA.length === onlyB.length && onlyA.every((w) => onlyB.some((v) => slip(w, v)));
  return Math.min(A.length, B.length) >= 2 && Math.min(A.length, B.length) / Math.max(A.length, B.length) >= 0.8 && ![...onlyA, ...onlyB].some((w) => /\d/.test(w));
}

/* ---------- he says it again (Dec 30) ---------- */
/** A kind of job, not one job: "Buy materials" with no project said isn't the one in Jon's project. */
const PLAIN_JOB = /^(?:(?:buy|get|order|pick up|grab|return)\s+(?:the\s+|some\s+|more\s+)?(?:materials?|supplies|parts|stuff|things|tools|lumber|paint|it)|clean up|finish(?: up)?|final walk ?-?through|take\s+(?:some\s+|the\s+)?(?:photos|pictures)|send\s+(?:the\s+|an?\s+)?(?:invoice|quote|estimate|bill))$/i;
/** The open task that's this same thing, if he has it already. */
export function twinTask(title: string, projectId: string | null | undefined, open: Iterable<Task>): Task | undefined {
  const mine = [...open].filter((t) => t.status === "open" && !t.grocery && !t.waiting);
  const here = mine.find((t) => (t.projectId ?? null) === (projectId ?? null) && sameTask(t.title, title));
  if (here || projectId) return here;
  const n = normTitle(title); // said with no project: the one inside a project is still it, when the words are its own
  return n.split(" ").length >= 2 && !PLAIN_JOB.test(title.trim()) ? mine.find((t) => t.projectId && normTitle(t.title) === n) : undefined;
}
export type SaidAgain = Partial<Pick<Task, "when" | "due" | "time" | "tod" | "est" | "repeat">> & { notes?: string | null };
/** What saying it again changes: a day, a time, a due date, the why. Null when it's all there already. */
export function whatsNew(t: Task, x: SaidAgain): Partial<Task> | null {
  const p: Partial<Task> = {};
  if (x.when && x.when !== t.when) p.when = x.when;
  if (x.time && x.time !== t.time) p.time = x.time;
  if (x.due && x.due !== t.due) p.due = x.due;
  if (x.repeat && !t.repeat) p.repeat = x.repeat;
  if (x.est && !t.est) p.est = x.est;
  const said = x.notes?.trim(); if (said && !(t.notes ?? "").toLowerCase().includes(said.toLowerCase())) p.notes = [t.notes?.trim(), said].filter(Boolean).join("\n");
  if (p.time) p.tod = (p.time < "12:00" ? "morning" : p.time < "17:00" ? "afternoon" : "evening") as Task["tod"];
  else if (p.when && x.tod && x.tod !== t.tod) p.tod = x.tod;
  if ((p.when || p.due) && t.someday) p.someday = false;
  return Object.keys(p).length ? p : null;
}

/** He says a thing again. `have`: nothing new. `news`: the one he has gets it. `also`: that one has a time of its own still ahead
    ("take my pills at 8", then "…at noon"), or comes back every week: this is one more. */
export type Again = { kind: "have" } | { kind: "news"; patch: Partial<Task> } | { kind: "also" };
export function againOf(t: Task, x: SaidAgain, today: string, nowMin: number): Again {
  if (t.repeat) return x.when || x.time ? { kind: "also" } : { kind: "have" };
  const patch = whatsNew(t, x); if (!patch) return { kind: "have" };
  const ahead = !!t.time && !!t.when && (t.when > today || (t.when === today && +t.time.slice(0, 2) * 60 + +t.time.slice(3) > nowMin));
  return ahead && (patch.when || patch.time) ? { kind: "also" } : { kind: "news", patch };
}

/* ---------- plans ---------- */
const PLAN_SMALL = new Set([...SKIP, "meeting", "meet", "appointment", "appt", "call", "hey", "i", "have", "got", "morning", "afternoon", "evening", "tonight", "w", "about", "perch", "zoom", "visit"]);
const planWords = (s: string) => [...new Set(normTitle(s).split(" ").filter((w) => w && !PLAN_SMALL.has(w)))];
/** The same plan by another name: "Dentist" and "Dentist appointment". Ask it only about the same day. `loose`: the same hour too, so half the name is enough. */
export function samePlan(a: string, b: string, loose = false): boolean {
  if (normTitle(a) === normTitle(b)) return true;
  const A = planWords(a), B = planWords(b); if (!A.length || !B.length) return false;
  const [s, l] = A.length <= B.length ? [A, B] : [B, A];
  return (loose || s.length === l.length) && s.every((w) => l.includes(w));
}
