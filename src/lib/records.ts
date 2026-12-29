/* His records, from what's already on the phone (Dec 26). Pure, for tests. */
import type { Task } from "../head/types";

const dayKey = (at: number) => { const d = new Date(at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
export interface Records { total: number; month: number; best: { n: number; day: string } | null }
/** Things finished: ever, this month, and the most in one day. Shopping doesn't count. */
export function recordsOf(tasks: Task[], month: string): Records {
  const by = new Map<string, number>(); let total = 0, inMonth = 0;
  for (const t of tasks) { if (t.status !== "done" || t.grocery || !t.doneAt) continue; const d = dayKey(t.doneAt); by.set(d, (by.get(d) ?? 0) + 1); total++; if (d.startsWith(month)) inMonth++; }
  let best: Records["best"] = null;
  for (const [day, n] of by) if (!best || n > best.n || (n === best.n && day > best.day)) best = { n, day };
  return { total, month: inMonth, best };
}
