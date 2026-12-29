/* Two rings (Dec 13; Dec 29: "a daily rhythm that is protected on the calendar, with no guilt streaks").
   One thing = the day's one thing got done. Close = he closed the day. His morning with God is not a ring, and nothing
   counts days in a row: a missed one is just a day. The week's checks and the bird's twigs stay; they only ever add up.
   Kept in settings "days" (synced), the last 90 days. */
import { db } from "./db";
import { joy } from "./joy";
import { setSetting, useSetting } from "./settings";
import { addDays, today as todayKey } from "./time";
import { blocksFor, loadWeek } from "./week";

export interface DayMark { open?: boolean; one?: boolean; close?: boolean }
export type Days = Record<string, DayMark>;
export type Ring = "one" | "close";
export const RINGS: { key: Ring; label: string }[] = [{ key: "one", label: "One thing" }, { key: "close", label: "Close" }];

export async function loadDays(): Promise<Days> { return ((await db.settings.get("days"))?.value as Days | undefined) ?? {}; }
export const useDays = () => useSetting<Days>("days", {});

/** Mark a ring (or take it back). Two years are kept: the nest is made of closed days (Dec 26). */
export async function markDay(day: string, patch: DayMark): Promise<void> {
  const all = await loadDays();
  const next: Days = { ...all, [day]: { ...all[day], ...patch } };
  const keep = addDays(todayKey(), -800);
  for (const d of Object.keys(next)) if (d < keep) delete next[d];
  await setSetting("days", next);
  if ((patch.close && !all[day]?.close) || (patch.one && !all[day]?.one)) joy(patch.close ? "closed" : "ring");
}

export const closed = (m?: DayMark) => !!m?.close;

export type Dot = "closed" | "rest" | "missed" | "today" | "ahead";
/** This week, Sunday to Saturday, for the strip. */
export function weekDots(days: Days, today: string, isRest: (day: string) => boolean): { day: string; dot: Dot }[] {
  const dow = new Date(today + "T12:00:00Z").getUTCDay();
  const start = addDays(today, -dow);
  return Array.from({ length: 7 }, (_, i) => {
    const d = addDays(start, i);
    const dot: Dot = closed(days[d]) ? "closed" : d > today ? "ahead" : d === today ? "today" : isRest(d) ? "rest" : "missed";
    return { day: d, dot };
  });
}

/** Which days are rest: a day he made a day off, or a day off in his usual week (Monday). */
export async function restDays(): Promise<(day: string) => boolean> {
  const w = await loadWeek();
  const swaps = new Map<string, string>();
  for (const s of await db.settings.where("key").startsWith("swap:").toArray()) {
    const kind = (s.value as { kind?: string } | undefined)?.kind;
    if (kind) swaps.set(s.key.slice(5), kind);
  }
  return (day: string) => {
    const k = swaps.get(day);
    if (k) return k === "off";
    return blocksFor(w, day).some((b) => b.key === "dayoff");
  };
}

/** A month as rows of seven (Sunday first); null where the month hasn't begun or is over. */
export function monthGrid(month: string): (string | null)[] {
  const [y, m] = month.split("-").map(Number), first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(), n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (string | null)[] = [...Array<null>(first).fill(null), ...Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`)];
  while (cells.length % 7) cells.push(null);
  return cells;
}
