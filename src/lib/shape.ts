/* The shape of a day (Dec 30). His words: "stop being so locked into things, and treat my day like an open hand with opportunity,
   and the pieces all spread around." So a day is the few things that really have a time (his calendar, work, home) with open time
   between them. Everything else is a piece: it sits in a stretch ("Before work", "Tonight") with no clock, or nowhere in particular.
   Nothing here is saved. It works out what's fixed, what's open, what each stretch is called, and the words at the top of Today. */
import { dur, endOf, moment, startMin } from "./coach";
import type { RiverBlock } from "./river";
import { shortTime } from "./time";
import { weekKeyOf } from "./week";

export const BED = 22 * 60;
const SMALL = 25;            // open time shorter than this isn't worth a line
const NOON = 12 * 60, FIVE = 17 * 60;

export type Part = "before" | "after" | "morning" | "afternoon" | "evening";
export interface Spot {
  id: string;                // "open:360" or "b:<block>"
  kind: "open" | "fixed";
  from: number; to: number;
  name: string;              // "Before work", "At work", "Tonight"
  part?: Part;               // open time only
  b: RiverBlock | null;      // the fixed thing
  leave: number | null;      // when he has to be out the door for it
  takes: boolean;            // a piece can go here
  drive: boolean;            // a drive: only calls go here
  inside: { b: RiverBlock; leave: number | null }[]; // things with a time inside it (staff chapel, inside Work)
  loose: RiverBlock[];       // pieces sitting here, no clock
  past: boolean;
}
export interface Shape {
  spots: Spot[];                                  // in order, the ones behind him too (past)
  now: Spot | null;                               // where he is: a fixed thing, or open time
  nowB: RiverBlock | null;                        // what's on (chapel, while Work goes on around it)
  leads: Map<string, RiverBlock>;                 // a drive, and what it's for
  adrift: RiverBlock[];                           // pieces with no stretch, or whose stretch went by: still his today
  dayoff: boolean;
  night: "early" | "late" | null;                 // before his day starts, or after bed
  wake: number; bed: number;
}

const DRIVES = new Set(["drive-in", "drive-home"]);
const BACK = new Set(["dayoff", "shutdown"]);     // they say what kind of day it is; they take no time
export const isDrive = (b: RiverBlock) => b.source_type === "drive" || DRIVES.has(weekKeyOf(b) ?? "") || (weekKeyOf(b) === "gym" && b.icon === "drive");
/** Long things hold other things: Work, handyman jobs, home, a day at camp. */
const holds = (b: RiverBlock) => ["work", "handyman", "family"].includes(weekKeyOf(b) ?? "") || (!isDrive(b) && endOf(b) - startMin(b) >= 180);
const insideName = (b: RiverBlock) => { const k = weekKeyOf(b); return k === "work" ? "At work" : k === "handyman" ? "On the job" : k === "family" ? "At home" : `During ${b.title}`; };

export interface LayOpts { now: number | null; wake: number; bed?: number }
export function layDay(blocks: RiverBlock[], o: LayOpts): Shape {
  const live = blocks.filter((b) => !b.deleted_at && b.status === "open"), dayoff = live.some((b) => weekKeyOf(b) === "dayoff");
  const hard = live.filter((b) => !b.loose && !BACK.has(weekKeyOf(b) ?? "")).sort((a, b) => startMin(a) - startMin(b) || endOf(b) - endOf(a));
  const now = o.now, today = now != null, bed = Math.max(o.bed ?? BED, ...hard.filter((b) => startMin(b) < 24 * 60 && startMin(b) >= NOON).map((b) => Math.min(endOf(b), 24 * 60)));

  // The drives belong to where they lead: "Work, leave by 7:40".
  const leave = new Map<string, number>(), leads = new Map<string, RiverBlock>(), work = hard.find((b) => weekKeyOf(b) === "work"), way = hard.find((b) => weekKeyOf(b) === "drive-in");
  // Moved up for a seven o'clock prayer before work: that's what it's for.
  const atWork = way && work ? hard.find((b) => b.source_type === "calendar" && startMin(b) >= endOf(way) && startMin(b) < startMin(work) && !hard.some((x) => x.source_type === "drive" && x.source_id === b.source_id)) ?? work : work;
  for (const d of hard) {
    const k = weekKeyOf(d);
    const to = d.source_type === "drive" ? hard.find((b) => b.source_type === "calendar" && b.source_id === d.source_id) : k === "drive-in" ? atWork : k === "drive-home" ? work : k === "gym" && d.icon === "drive" ? hard.find((b) => b.source_type === "workout") : undefined;
    if (!to) continue;
    leads.set(d.id, to);
    if (k !== "drive-home") leave.set(to.id, startMin(d));
  }

  const spot = (b: RiverBlock): Spot => ({ id: `b:${b.id}`, kind: "fixed", from: startMin(b), to: endOf(b), name: isDrive(b) ? "On the drive" : holds(b) ? insideName(b) : b.title, b, leave: leave.get(b.id) ?? null, takes: holds(b), drive: isDrive(b), inside: [], loose: [], past: today && endOf(b) <= now! });
  const fixed: Spot[] = [], drives: Spot[] = [];
  for (const b of hard) {
    if (leads.has(b.id)) { drives.push(spot(b)); continue; }
    const home = fixed.find((s) => s.takes && startMin(b) >= s.from && startMin(b) < s.to);
    if (home) home.inside.push({ b, leave: leave.get(b.id) ?? null }); else fixed.push(spot(b));
  }

  // Open time: what's left between his day's start and bed, cut at noon and at five so a whole day off is three easy stretches.
  const early = today && now! < o.wake && now! >= o.wake - 150, from0 = early ? Math.floor(now! / 5) * 5 : o.wake;
  const gaps: { from: number; to: number }[] = [];
  let at = from0;
  for (const b of hard) { const s = startMin(b), e = endOf(b); if (s > at) gaps.push({ from: at, to: Math.min(s, bed) }); at = Math.max(at, e); if (at >= bed) break; }
  if (at < bed) gaps.push({ from: at, to: bed });
  const cut = (g: { from: number; to: number }): { from: number; to: number }[] => { for (const c of [NOON, FIVE]) if (g.from <= c - 60 && g.to >= c + 60) return [{ from: g.from, to: c }, ...cut({ from: c, to: g.to })]; return [g]; };
  const here = (g: { from: number; to: number }) => today && now! >= g.from && now! < g.to;
  const job = fixed.find((s) => ["work", "handyman"].includes(weekKeyOf(s.b!) ?? "")), jobWord = job && weekKeyOf(job.b!) === "handyman" ? "the jobs" : "work";
  const open: Spot[] = gaps.flatMap(cut).filter((g) => g.to - g.from >= SMALL || here(g)).map((g) => {
    const mid = (g.from + g.to) / 2, part: Part = job && g.to <= job.from && (way ? startMin(way) : job.leave ?? job.from) - g.to <= 30 && g.from < job.from ? "before" : job && g.from >= job.to && g.from < FIVE ? "after" : g.from >= FIVE || mid >= FIVE + 30 ? "evening" : mid < NOON + 15 ? "morning" : "afternoon";
    const name = part === "before" ? `Before ${jobWord}` : part === "after" ? `After ${jobWord}` : today ? { morning: "This morning", afternoon: "This afternoon", evening: "Tonight" }[part] : { morning: "Morning", afternoon: "Afternoon", evening: "Evening" }[part];
    return { id: `open:${g.from}`, kind: "open", ...g, name, part, b: null, leave: null, takes: true, drive: false, inside: [], loose: [], past: today && g.to <= now! } as Spot;
  });
  // Two stretches with one name (a coffee in the middle of the morning): say when.
  for (const s of open) if (open.some((x) => x !== s && x.name === s.name && !x.past && !s.past)) s.name = `${s.name} · ${shortTime(hhmm(s.from))}`;

  const spots = [...fixed, ...open, ...drives].sort((a, b) => a.from - b.from || a.to - b.to);
  // Where the pieces sit. One whose stretch went by isn't late: it's just loose again.
  const adrift: RiverBlock[] = [];
  for (const b of live.filter((x) => x.loose).sort((a, c) => a.start.localeCompare(c.start) || a.created_at.localeCompare(c.created_at))) {
    const s = startMin(b), fits = (x: Spot) => x.takes || (x.drive && b.icon === "call");
    const home = b.loose === "any" ? undefined : spots.find((x) => fits(x) && s >= x.from && s < x.to && (x.kind === "open" || x.takes || x.drive)) ?? spots.find((x) => fits(x) && x.from >= s) ?? (s >= bed ? [...spots].reverse().find((x) => x.kind === "open") : undefined);
    if (home && !home.past) home.loose.push(b); else adrift.push(b);
  }

  let nowSpot: Spot | null = null, nowB: RiverBlock | null = null;
  if (today) {
    nowB = moment(hard, now!).now;
    nowSpot = nowB ? spots.find((x) => x.b?.id === nowB!.id || x.inside.some((i) => i.b.id === nowB!.id)) ?? null : open.find(here) ?? null;
  }
  return { spots, now: nowSpot, nowB, leads, adrift, dayoff, night: !today || nowSpot ? null : now! < o.wake ? "early" : now! >= bed ? "late" : null, wake: o.wake, bed };
}

export const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
/** What's still ahead, in order: fixed things and open time. Where he is now isn't in it (the top of Today says that). A drive shows only
    when something waits on it (a call). */
export const ahead = (s: Shape): Spot[] => s.spots.filter((x) => !x.past && x !== s.now && (!x.drive || x.loose.length > 0 || !x.leave && !ledTo(s, x)));
const ledTo = (s: Shape, d: Spot) => s.spots.some((x) => x !== d && (x.leave === d.from || (weekKeyOf(d.b!) === "drive-home" && weekKeyOf(x.b ?? ({} as RiverBlock)) === "work") || x.inside.some((i) => i.leave === d.from)));
/** Where a piece can go: open time and the long things, now or ahead. A call can go on a drive. */
export const placesFor = (s: Shape, call = false): Spot[] => s.spots.filter((x) => !x.past && (x.takes || (call && x.drive)));
/** Where one sits now. */
export const spotOf = (s: Shape, id: string): Spot | null => s.spots.find((x) => x.loose.some((b) => b.id === id)) ?? null;

/* ---------- the words at the top ---------- */
/** A calendar's long name, just the name: "All Church Prayer · PF Campus · Jalon Closer" → "All Church Prayer", and the rest. */
export const nameOf = (b: { title: string; source_type?: string | null }): { name: string; more: string[] } => { const [name, ...more] = b.source_type === "calendar" ? b.title.split(/\s+·\s+/) : [b.title]; return { name, more }; };
/** At the top, one name is enough: "Home", with "Abby + baby" under it. */
export const headOf = (b: RiverBlock): { head: string; rest: string } => { const { name, more } = nameOf(b), [head, ...w] = weekKeyOf(b) ? name.split(/\s+·\s+/) : [name]; return { head, rest: [...w, ...more].join(" · ") }; };
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** "7:40", and "7" on the hour. */
export const oclock = (m: number) => shortTime(hhmm(m)).replace(/:00$/, "");
const ampm = (m: number) => `${oclock(m)} ${m % 1440 < NOON ? "AM" : "PM"}`;
/** At six in the morning "until 6:30" is half an hour away. When it means tonight, it says so (Dec 30). */
const far = (m: number, now: number) => (now < NOON && m >= NOON && m - NOON > now ? ampm(m) : oclock(m));
export interface Hero { kick: string; title: string; sub: string; icon: boolean }
const hello = (m: number) => (m < 4 * 60 ? "Up late" : m < NOON ? "Good morning" : m < FIVE ? "Good afternoon" : "Good evening");
/** "drive to work" is a drive; "Meeting with TJ" is a name. */
const lower = (t: string) => (/^(?:Work|Home|Handyman|Study|Drive|Gym|Lunch|Dinner|Breakfast|Coffee|Meeting|Haircut)\b/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t);

/** The next thing with a time, after now: what it is, when it starts or when he leaves for it. */
export function nextFixed(s: Shape, now: number): { b: RiverBlock; at: number; leave: number | null } | null {
  const all = s.spots.flatMap((x) => (x.kind === "fixed" ? [...(x.drive && ledTo(s, x) ? [] : [{ b: x.b!, at: x.from, leave: x.leave }]), ...x.inside.map((i) => ({ b: i.b, at: startMin(i.b), leave: i.leave }))] : []));
  const out = (x: { at: number; leave: number | null }) => (x.leave != null && x.leave > now ? x.leave : x.at); // when he has to move: the door for work comes before a huddle ten minutes earlier than it
  return all.filter((x) => x.at > now).sort((a, b) => out(a) - out(b) || a.at - b.at)[0] ?? null;
}

/** "In 8 minutes" */
const inMin = (m: number) => (m >= 60 ? `In ${dur(m)}` : m <= 1 ? "In a minute" : `In ${m} minutes`);
export function heroWords(s: Shape, o: { now: number; closed?: boolean; tomorrow?: string | null }): Hero {
  const n = o.now, next0 = nextFixed(s, n), next = next0 && { ...next0, name: nameOf(next0.b).name }, H = (kick: string, title: string, sub = "", icon = false): Hero => ({ kick, title, sub, icon });
  if (s.nowB) {
    const b = s.nowB, k = weekKeyOf(b), until = `until ${far(endOf(b), n)}`;
    const around = s.now?.b && s.now.b.id !== b.id && endOf(s.now.b) > endOf(b) ? s.now.b : null; // a meeting that runs past home time doesn't go back to it
    if (isDrive(b)) { const to = k === "drive-home" ? undefined : s.leads.get(b.id); return H("Now", b.title.replace(/^Drive\s*·\s*(.+?)(?:\s+·.*)?$/, "Drive to $1"), to ? `${cap(nameOf(to).name)} starts at ${oclock(startMin(to))}.` : k === "drive-home" ? `Home by ${oclock(endOf(b))}.` : `There by ${oclock(endOf(b))}.`, true); }
    const { head, rest } = headOf(b);
    return H(`Now, ${until}`, head, around ? `Then back ${weekKeyOf(around) === "family" ? "home" : `to ${lower(headOf(around).head)}`}, until ${oclock(endOf(around))}.` : rest, true); // what's inside it is listed right below
  }
  if (o.closed) return H("Day closed", "Rest well.", o.tomorrow ?? "");
  if (s.night === "early") return H(n < 4 * 60 ? "Up late" : "", "Sleep well.", `Your day starts at ${oclock(s.wake)}.`);
  if (s.night === "late" || !s.now) return H("", "Sleep well.", o.tomorrow ?? "");
  const out = next ? next.leave ?? next.at : null;
  // Leaving for a 7:00 prayer at church is leaving for work.
  const toWork = !!next && s.spots.some((x) => x.drive && weekKeyOf(x.b!) === "drive-in" && s.leads.get(x.b!.id)?.id === next.b.id), goal = !next ? "" : toWork ? "work" : lower(next.name);
  if (next && out != null && out - n < 15) return next.leave != null && out > n ? H(inMin(out - n), `Leave for ${goal}`, `${toWork && weekKeyOf(next.b) !== "work" ? cap(next.name) : "It"} starts at ${oclock(next.at)}.`) : H(inMin(next.at - n), headOf(next.b).head, headOf(next.b).rest, true);
  const kick = n < 11 * 60 || n >= FIVE ? `${hello(n)}, Anthony.` : "Right now";
  if (!next) return n >= FIVE ? H(kick, "The evening is open", "") : s.dayoff ? H(kick, n < 11 * 60 ? "Your day is open" : "The rest of the day is open", "Day off.") : H(kick, n < 11 * 60 ? "Your day is open" : "The rest of the day is open");
  return H(kick, `Open until ${far(out!, n)}`, next.leave != null ? `Then you leave for ${goal}.` : `Then ${lower(next.name)}.`);
}

/** The line under a fixed thing: "until 4:30 · leave by 7:40". */
export function underFixed(b: RiverBlock, leave: number | null, place?: string | null): string {
  return [b.end ? `until ${oclock(endOf(b))}` : "", place ? place.split(",")[0] : "", leave != null ? `leave by ${oclock(leave)}` : ""].filter(Boolean).join(" · ");
}
/** The line under open time. */
export function underOpen(s: Spot, bed = BED): string { return s.part === "evening" && s.to >= bed ? "the evening is yours" : `until ${oclock(s.to)}`; }

/** Where a new piece's start goes, so it lands in this stretch after what's there. */
export function startIn(s: Spot, now: number | null): string {
  const from = now != null && now > s.from && now < s.to ? Math.min(s.to - 1, Math.ceil(now / 5) * 5) : s.from;
  const last = Math.max(from, ...s.loose.map((b) => startMin(b) + 1));
  return hhmm(Math.min(last, s.to - 1));
}

/** One line about a day, for the night before: "Work 8:00 to 4:30." */
export function dayLine(s: Shape): string {
  const f = s.spots.filter((x) => x.kind === "fixed" && !x.drive), job = f.find((x) => ["work", "handyman"].includes(weekKeyOf(x.b!) ?? ""));
  const first = f[0];
  if (s.dayoff && !first) return "A day off.";
  if (!first) return "Wide open.";
  const t = (b: RiverBlock) => `${cap(nameOf(b).name)} at ${ampm(startMin(b))}`;
  return job && first === job ? `Work starts at ${oclock(job.from)}.`.replace("Work", job.b!.title) : `It starts with ${t(first.b!)}.`.replace("with W", "with w").replace("with H", "with h");
}
