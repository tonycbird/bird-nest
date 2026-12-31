/* The pieces of a day (Dec 30): "treat my day like an open hand with opportunity, and the pieces all spread around."
   A piece is something to do with no clock on it: a task for today, one that's late, something still in his inbox, an extra he
   said yes to. It sits loose, or in a stretch he picked ("Tonight"), and he can move it, date it or drop it whenever he likes.
   One whose stretch goes by isn't missed: it's just loose again. The picking is pure (tests); the moving is at the bottom. */
import * as C from "../head/core/clearhead.js";
import type { HeadData, Task, Tod } from "../head/types";
import { taskIcon } from "../ui/colors";
import type { IconName } from "../ui/icons";
import { iconName } from "../ui/glyphs";
import { db, type Block } from "./db";
import { addBlock, loadDay, patchBlock, softDelete, type RiverBlock, type Undo } from "./river";
import { endOf, startMin } from "./coach";
import { nameCut } from "./text";
import { addDays, minutes, nowHHMM, shortTime } from "./time";
import { hhmm, layDay, startIn, type Shape, type Spot } from "./shape";
import { laneOf } from "./slots";
import { isExtraKey, weekKeyOf } from "./week";
import * as H from "../head/store";

export interface Piece {
  key: string;                         // "t:<task>" or "b:<block>"
  title: string; icon: IconName;
  task?: Task; block?: RiverBlock;
  tag: string; late: boolean; star: boolean; call: boolean;
}
export interface Hand { any: Piece[]; at: Map<string, Piece[]> }

/** The stretch "tonight" (or "this morning") means on this day, if there's one left. */
export function spotForTod(s: Shape, tod: Tod | undefined): Spot | null {
  const left = s.spots.filter((x) => !x.past && x.takes), open = (parts: string[]) => left.find((x) => x.kind === "open" && parts.includes(x.part ?? ""));
  if (tod === "morning") return open(["before", "morning"]) ?? left.find((x) => x.from < 12 * 60) ?? null;
  if (tod === "afternoon") return open(["afternoon", "after"]) ?? left.find((x) => x.from <= 14 * 60 && x.to > 12 * 60 + 30) ?? null;
  if (tod === "evening") return open(["evening"]) ?? left.find((x) => x.to > 18 * 60) ?? null;
  return null;
}
export const todOf = (m: number): Tod => (m < 12 * 60 ? "morning" : m < 17 * 60 ? "afternoon" : "evening");

export interface HandOpts { data: HeadData; day: string; today: string; nowMin: number; blocks: RiverBlock[]; shape: Shape; one?: { taskId: string | null; done: boolean } | null; planned?: Set<string>; /** Shown somewhere else on the same screen already. */ skip?: Set<string> }
export function handOf(o: HandOpts): Hand {
  const { data, day, today, shape: s } = o, isToday = day === today, next = addDays(day, 1), inbox = new Set((C.selectInbox(data) as Task[]).map((t) => t.id));
  const onDay = new Map(o.blocks.filter((b) => b.source_type === "task" && b.source_id && b.status !== "skipped").map((b) => [b.source_id!, b]));
  const any: { p: Piece; rank: number }[] = [], at = new Map<string, Piece[]>();
  const put = (spot: Spot | null, p: Piece, rank: number) => { if (spot) at.set(spot.id, [...(at.get(spot.id) ?? []), p]); else any.push({ p, rank }); };
  const sits = new Map(s.spots.flatMap((x) => x.loose.map((b) => [b.id, x] as const)));

  for (const t of data.tasks.values()) {
    if (!C.isOpen(t) || t.grocery || t.someday || t.waiting || o.planned?.has(t.id) || o.skip?.has(`t:${t.id}`)) continue;
    const mine = isToday ? (t.when ? t.when <= day : t.due ? t.due <= next : inbox.has(t.id)) : t.when === day || (!t.when && t.due === day);
    const b = onDay.get(t.id);
    if (!mine && !(isToday && t.due && t.due <= day)) continue;
    const project = t.projectId ? data.projects.get(t.projectId) : null;
    if (project && project.status !== "active") continue;
    if (b && b.status === "done") continue;
    if (b && !b.loose && !(isToday && endOf(b) <= o.nowMin)) continue; // it has a time, still ahead: that's its line on the day
    const late = !!t.due && t.due < day, star = !!o.one && !o.one.done && o.one.taskId === t.id, icon = taskIcon(t.title);
    const tag = late ? "late" : t.due === day ? (isToday ? "due today" : "due") : t.due === next ? (isToday ? "due tomorrow" : "") : b && !b.loose ? `was ${shortTime(b.start)}` : "";
    const p: Piece = { key: `t:${t.id}`, title: t.title, icon, task: t, block: b, tag, late, star, call: icon === "call" };
    const spot = b?.loose ? sits.get(b.id) ?? null : b ? null : spotForTod(s, t.tod);
    const driving = !!s.nowB && s.now?.drive;
    put(spot, p, star ? 0 : driving && p.call ? 1 : t.important ? 2 : late || t.due === day ? 3 : t.due === next ? 4 : t.when ? 5 : 7);
  }
  for (const b of o.blocks) {
    if (b.status !== "open" || b.source_type === "task") continue;
    const k = weekKeyOf(b), over = isToday && !b.loose && isExtraKey(k) && endOf(b) <= o.nowMin && startMin(b) < endOf(b); // his 7:30 study that didn't happen: loose, not missed
    if (!b.loose && !over) continue;
    const icon = iconName(b.icon, "head");
    put(sits.get(b.id) ?? null, { key: `b:${b.id}`, title: b.title, icon, block: b, tag: over ? `was ${shortTime(b.start)}` : b.source_type === "bill" ? "due today" : "", late: false, star: false, call: icon === "call" }, 6);
  }
  const order = (t?: Task) => t?.todayOrder ?? t?.order ?? 0;
  any.sort((a, b) => a.rank - b.rank || (a.p.task?.due ?? "9").localeCompare(b.p.task?.due ?? "9") || order(a.p.task) - order(b.p.task) || (a.p.task?.createdAt ?? 0) - (b.p.task?.createdAt ?? 0));
  for (const [k, xs] of at) at.set(k, xs.sort((a, b) => Number(b.star) - Number(a.star) || (a.block ? startMin(a.block) : 0) - (b.block ? startMin(b.block) : 0)));
  return { any: any.map((x) => x.p), at };
}

/* ---------- moving them ---------- */
export type Ref = Pick<Piece, "task" | "block">;
const all = (us: Undo[]): Undo => async () => { for (const u of [...us].reverse()) await u(); };
const lenOf = (p: Ref) => (p.block?.end ? Math.max(5, endOf(p.block) - startMin(p.block)) : p.task?.est || 30);

async function sit(p: Ref, day: string, start: string, loose: Block["loose"]): Promise<Undo> {
  const us: Undo[] = [], end = hhmm(Math.min(minutes(start) + lenOf(p), 23 * 60 + 59));
  if (!p.task) {
    if (!p.block) return all(us);
    const k = weekKeyOf(p.block);
    if (p.block.day !== day && isExtraKey(k)) { // each day has its own: this one goes, that one comes
      const { takeExtra } = await import("./extras"), off = await softDelete(p.block.id), on = await takeExtra(day, k!, start, { at: start, loose });
      return async () => { await on?.undo(); await off(); };
    }
    return patchBlock(p.block.id, { day, start, end, loose, status: "open", ...(p.block.shift ? { shift: null } : {}) });
  }
  const id = p.task.id, time = loose ? null : start, tod = loose === "any" ? null : todOf(minutes(start)), t = await db.tasks.get(id);
  if (!t) return all(us);
  us.push(await H.updateTask(id, { when: day, time, tod, someday: false }, { history: loose ? "moved on Today" : `set for ${shortTime(start)}` }));
  const b = (await db.blocks.where("day").equals(day).toArray()).filter((x) => !x.deleted_at && x.source_type === "task" && x.source_id === id).sort((x, y) => Number(y.status === "open") - Number(x.status === "open"))[0];
  if (loose === "any") { if (b) us.push(await patchBlock(b.id, { deleted_at: new Date().toISOString(), left: true })); return all(us); }
  if (b) us.push(await patchBlock(b.id, { start, end, loose, status: "open" }));
  else {
    const steps = (t.checklist || []).filter((c) => c.text.trim()).slice(0, 7).map((c) => ({ label: c.text, done: c.done })), icon = taskIcon(t.title);
    const r = await addBlock({ day, start, end, kind: "head", icon, title: nameCut(t.title), steps, source_type: "task", source_id: id, loose });
    us.push(async () => { await softDelete(r.id); await db.blocks.update(r.id, { left: true }); });
  }
  return all(us);
}
/** Into a stretch: "Before work", "At work", "Tonight". No clock. */
export const placePiece = (p: Ref, day: string, spot: Spot, now: number | null): Promise<Undo> => sit(p, day, startIn(spot, now), "in");
/** Anytime that day. */
export const loosen = (p: Ref, day: string): Promise<Undo> => sit(p, day, p.block?.start ?? "12:00", "any");
/** At a time of its own. A task buzzes then. */
export const timeIt = (p: Ref, day: string, start: string): Promise<Undo> => sit(p, day, start, null);
/** Another day. A task goes there loose; so does an extra. */
export async function toDay(p: Ref, day: string): Promise<Undo> {
  if (p.task) return H.updateTask(p.task.id, { when: day, time: null, someday: false }, { history: "moved on Today" });
  if (!p.block) return async () => undefined;
  const k = weekKeyOf(p.block);
  // Tomorrow has its own Study: this one goes, that one comes.
  if (isExtraKey(k)) { const { takeExtra } = await import("./extras"), { dayPrefs } = await import("./autofill"), off = await softDelete(p.block.id), on = await takeExtra(day, k!, (await dayPrefs()).wake); return async () => { await on?.undo(); await off(); }; }
  return patchBlock(p.block.id, { day, loose: p.block.loose ?? "any", status: "open" });
}
/** Off the day. A task goes to tomorrow; an extra waits to be asked for again. */
export const notToday = (p: Ref, day: string): Promise<Undo> => (p.task ? toDay(p, addDays(day, 1)) : p.block ? softDelete(p.block.id) : Promise.resolve(async () => undefined));

/** "Lay it out for me": each loose piece to the stretch it belongs in. Work at work, calls on the drive, home things at home, the rest where
    there's room. Only a suggestion: one Undo, and every one can still move. */
export async function layOut(ps: Piece[], day: string, s: Shape, now: number | null, lane: (t: Task) => string): Promise<{ n: number; undo: Undo }> {
  const us: Undo[] = [], left = s.spots.filter((x) => !x.past), open = left.filter((x) => x.kind === "open"), find = (k: string) => left.find((x) => x.takes && x.b && weekKeyOf(x.b) === k);
  const load = new Map<string, number>();
  const spare = () => [...open].sort((a, b) => (load.get(a.id) ?? 0) / (a.to - a.from) - (load.get(b.id) ?? 0) / (b.to - b.from))[0];
  let n = 0;
  for (const p of ps) {
    const l = p.task ? lane(p.task) : "home";
    const to = l === "call" ? left.find((x) => x.drive) ?? find("work") ?? spare() : l === "work" ? find("work") ?? find("handyman") ?? spare() : l === "handyman" ? find("handyman") : l === "home" || l === "shop" ? open.find((x) => x.part === "evening") ?? find("family") ?? spare() : l === "study" ? open.find((x) => x.part === "evening") ?? spare() : spare();
    if (!to) continue; // a handyman job on a church day has no place of its own: it stays loose, for him to say
    us.push(await sit(p, day, hhmm(Math.min(startIn2(to, now) + (load.get(to.id) ?? 0), to.to - 1)), "in"));
    load.set(to.id, (load.get(to.id) ?? 0) + 5); n++;
  }
  return { n, undo: all(us) };
}
const startIn2 = (s: Spot, now: number | null) => minutes(startIn(s, now));

/** Where a thing belongs, by its words, its area and its project. */
export const laneFor = (data: HeadData) => (t: Task): string => laneOf(t, (C.areaOfTask(t, data) as { name?: string } | null)?.name ?? "", (t.projectId && data.projects.get(t.projectId)?.name) || "");
/** "Lay out my day", from anywhere (Talk): everything loose on that day, each to its stretch. `had`: how many there were to lay. */
export async function layOutDay(day: string, today: string): Promise<{ n: number; had: number; undo: Undo }> {
  const { dayPrefs } = await import("./autofill"), { oneFor } = await import("./morning"), { activePlans } = await import("./study");
  const [blocks, data, p, one, plans] = await Promise.all([loadDay(day), H.loadData(), dayPrefs(), oneFor(day), activePlans(today).catch(() => [])]);
  const nowMin = minutes(nowHHMM()), now = day === today ? nowMin : null, shape = layDay(blocks, { now, wake: minutes(p.wake) });
  const { any } = handOf({ data, day, today, nowMin, blocks, shape, one, planned: new Set(plans.flatMap((x) => (x.taskId ? [x.taskId] : []))) });
  return { ...(await layOut(any, day, shape, now, laneFor(data))), had: any.length };
}
