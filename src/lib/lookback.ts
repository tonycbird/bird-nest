/* Sunday look-back (Dec 26, X5): the week that was, before the one ahead. What got done, how many days he closed, and
   anything that keeps getting moved (three times or more), so it's decided instead of dragged along. Only ever says a
   good comparison: more than the week before, never less. */
import { addDays } from "./time";
import type { Days } from "./days";
import type { Task } from "../head/types";
import type { CheckList } from "./lists";
import { doneMins, type StudyPlan } from "./study";

export interface LookBack {
  from: string; to: string;
  done: string[];        // finished, biggest first
  more: number;          // more than the week before (0 when it isn't)
  closed: number; workdays: number;
  dots: { day: string; dot: "closed" | "rest" | "missed" }[];
  study: number;         // minutes studied for something with a due date
  dragging: Task[];      // open, moved three times or more
}
export const DRAG = 3;
const dayAt = (d: string) => new Date(d + "T00:00:00").getTime();
const weight = (t: Task) => Number(t.important || t.priority === "high") * 4 + Number(!!t.due) * 2 + Number(!!t.projectId) * 2 + Math.min(4, (t.est ?? 0) / 30) + Number((t.reschedules || 0) >= DRAG) * 2;

/** The seven days before the week being planned (start is the first day ahead). */
export function lookBack(start: string, tasks: Task[], days: Days, isRest: (d: string) => boolean, lists: CheckList[] = [], plans: StudyPlan[] = []): LookBack {
  const from = addDays(start, -7), to = addDays(start, -1);
  const range = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const finished = (a: string, b: string) => { const x = dayAt(a), y = dayAt(addDays(b, 1)); return tasks.filter((t) => t.status === "done" && !t.grocery && (t.doneAt ?? 0) >= x && (t.doneAt ?? 0) < y); };
  const mine = finished(from, to), before = finished(addDays(from, -7), addDays(to, -7)).length;
  const names = new Map<string, number>();
  for (const t of [...mine].sort((a, b) => weight(b) - weight(a) || (b.doneAt ?? 0) - (a.doneAt ?? 0))) names.set(t.title, (names.get(t.title) ?? 0) + 1);
  for (const l of lists) { const n = (l.log ?? []).filter((d) => d >= from && d <= to).length; if (n) names.set(l.name, (names.get(l.name) ?? 0) + n); }
  const done = [...names].map(([t, n]) => (n > 1 ? `${t} (${n} times)` : t));
  const count = [...names.values()].reduce((a, b) => a + b, 0);
  const dots = range.map((d) => ({ day: d, dot: days[d]?.close ? ("closed" as const) : isRest(d) ? ("rest" as const) : ("missed" as const) }));
  return {
    from, to, done, more: before && count > before ? count - before : 0,
    closed: dots.filter((d) => d.dot === "closed").length, workdays: dots.filter((d) => d.dot !== "rest").length, dots,
    study: plans.reduce((n, p) => n + doneMins({ ...p, log: p.log.filter((x) => x.day >= from && x.day <= to) }), 0),
    dragging: tasks.filter((t) => t.status === "open" && !t.grocery && !t.someday && (t.reschedules || 0) >= DRAG).sort((a, b) => b.reschedules - a.reschedules || a.createdAt - b.createdAt).slice(0, 3),
  };
}
export const countOf = (l: LookBack) => l.done.reduce((n, x) => n + +(/\((\d+) times\)$/.exec(x)?.[1] ?? 1), 0);
/** Anything worth looking back at? A first week, or a quiet one, goes straight to the week ahead. */
export const worthIt = (l: LookBack) => l.done.length > 0 || l.closed > 0 || l.dragging.length > 0;
