/* Protected time (Dec 29, his pick #3): "Family time and rest protected from overbooking." Family, his morning with God,
   his day off, and anything he asks Perch to keep. A plan that lands on one is still made (nothing he says gets lost),
   but Perch says so and offers another time. Plans with Abby or the baby are what the time is for: no warning. */
import { useEffect, useState } from "react";
import { db, type CalEvent } from "./db";
import { addDays, minutes, nowHHMM, today as todayKey } from "./time";
import { loadDay } from "./river";
import { endOf, startMin } from "./coach";
import { dowOf, loadWeek, realFor, weekKeyOf, WEEKDAY, type Week } from "./week";
import { isHold } from "./headsup";
import { dayRef } from "./talk-words";
import type { Plan } from "./plan-words";

export type GuardKind = "family" | "morning" | "rest" | "kept";
export interface Guard { kind: GuardKind; title: string; s: number; e: number }
export const KEEP = "keep:"; // a block he asked Perch to keep
const KIND: Record<string, GuardKind> = { family: "family", morning: "morning", dayoff: "rest" };

/** The protected stretches of a day, from the River once it's laid out, else his usual week. */
export async function guardsOn(day: string, w?: Week): Promise<Guard[]> {
  const river = (await loadDay(day)).filter((b) => !b.deleted_at && b.status === "open"), out: Guard[] = [];
  for (const b of river) {
    if (b.loose) continue; // no clock: nothing to protect
    const k = (b.source_id ?? "").startsWith(KEEP) ? "kept" : KIND[weekKeyOf(b) ?? ""];
    if (k) out.push({ kind: k, title: b.title, s: startMin(b), e: endOf(b) });
  }
  if (!river.some((b) => b.source_type === "week")) for (const b of realFor(w ?? (await loadWeek()), day)) { const k = b.loose ? undefined : KIND[b.key]; if (k) out.push({ kind: k, title: b.title, s: minutes(b.start), e: minutes(b.end) }); }
  return out;
}
const OURS = /\b(?:abby|abigail|my wife|the baby|baby|family|us|the kids?|date (?:night|day)|anniversary|birthday|pediatric\w*|well[- ]child)\b/i;
const WORKY = /\b(?:meeting|mtg|work|shift|job|jobs|training|install|quote|estimate|walkthrough|walk-through|inspection|interview|call|setup|set up|clean|repair|staff|huddle|coverage)\b/i;
/** The protected time a plan lands on (a quarter hour or more), if any. A day off is his to fill, except with work. */
export function hit(gs: Guard[], s: number, e: number, title: string): Guard | null {
  if (OURS.test(title)) return null;
  return gs.filter((g) => Math.min(e, g.e) - Math.max(s, g.s) >= 15 && (g.kind !== "rest" || WORKY.test(title)))
    .sort((a, b) => (["family", "kept", "morning", "rest"].indexOf(a.kind) - ["family", "kept", "morning", "rest"].indexOf(b.kind)))[0] ?? null;
}
export async function guardFor(p: Pick<Plan, "day" | "start" | "end" | "title">): Promise<Guard | null> {
  if (!p.start) return null;
  const s = minutes(p.start); return hit(await guardsOn(p.day), s, p.end ? minutes(p.end) : s + 60, p.title);
}

/* ---------- words ---------- */
const t = (m: number) => { const h = Math.floor(m / 60), x = m % 60; return `${((h + 11) % 12) + 1}${x ? ":" + String(x).padStart(2, "0") : ""}`; };
const ap = (m: number) => (m < 720 ? "AM" : "PM");
export const spanOf = (g: Pick<Guard, "s" | "e">) => (ap(g.s) === ap(g.e) ? `${t(g.s)} to ${t(g.e)} ${ap(g.e)}` : `${t(g.s)} ${ap(g.s)} to ${t(g.e)} ${ap(g.e)}`);
/** "over time with Abby and the baby, 5 to 7 PM" */
export const overWords = (g: Guard) => (g.kind === "family" ? `over time with Abby and the baby, ${spanOf(g)}` : g.kind === "morning" ? `over your morning with God, ${spanOf(g)}` : g.kind === "rest" ? "on your day off" : `over ${g.title.charAt(0).toLowerCase() + g.title.slice(1)}, ${spanOf(g)}`);
/** Short, for a line under a meeting: "over family time". */
export const overShort = (g: Guard) => (g.kind === "family" ? "over family time" : g.kind === "morning" ? "over your morning" : g.kind === "rest" ? "on your day off" : `over ${g.title.charAt(0).toLowerCase() + g.title.slice(1)}`);

/* ---------- another time ---------- */
const EVENING = /\b(?:dinner|supper|party|date night|game night|movie|concert|drinks|bonfire)\b/i;
const LUNCH = /\b(?:lunch|brunch)\b/i, EARLY = /\b(?:breakfast)\b/i;
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
export interface Slot { day: string; start: string; end: string }
/** Up to three open times for a plan, nearest first: not on a meeting, work, a drive, or protected time. */
export async function otherTimes(p: Pick<Plan, "day" | "start" | "end" | "title">, today = todayKey(), nowMin = minutes(nowHHMM())): Promise<Slot[]> {
  const from = minutes(p.start ?? "12:00"), len = p.end ? Math.max(15, minutes(p.end) - from) : 60, w = await loadWeek();
  const [lo, hi] = EVENING.test(p.title) ? [17 * 60, 20 * 60] : LUNCH.test(p.title) ? [11 * 60, 13 * 60 + 30] : EARLY.test(p.title) ? [6 * 60, 10 * 60] : from >= 17 * 60 ? [8 * 60, 20 * 60] : [8 * 60, 18 * 60];
  const out: (Slot & { cost: number })[] = [];
  for (let i = 0; i <= 7; i++) {
    const day = addDays(p.day, i), river = (await loadDay(day)).filter((b) => !b.deleted_at && b.status === "open"), laid = river.some((b) => b.source_type === "week"), gs = await guardsOn(day, w);
    const busy = river.filter((b) => !b.loose && !["study", "shutdown", "wind", "dayoff", "family", "morning"].includes(weekKeyOf(b) ?? "")).map((b) => ({ s: startMin(b), e: endOf(b) }));
    if (!laid) for (const b of realFor(w, day)) if (/^(?:work|handyman|drive-in|drive-home)$/.test(b.key)) busy.push({ s: minutes(b.start), e: minutes(b.end) });
    for (const e of (await db.calendar.where("day").equals(day).toArray())) if (!e.all_day && e.start && e.rsvp !== "declined" && !isHold(e) && !(e.day === p.day && e.start === p.start && e.title === p.title)) busy.push({ s: minutes(e.start), e: e.end && e.end !== e.start ? minutes(e.end) : minutes(e.start) + 30 });
    let best: (Slot & { cost: number }) | null = null;
    for (let s = lo; s <= hi; s += 30) {
      if ((day === today && s < nowMin + 30) || (day === p.day && s === from) || s + len > 22 * 60) continue;
      if (busy.some((b) => Math.min(s + len, b.e) > Math.max(s, b.s)) || hit(gs, s, s + len, p.title)) continue;
      const cost = i * 100 + Math.abs(s - from); if (!best || cost < best.cost) best = { day, start: hhmm(s), end: hhmm(s + len), cost };
    }
    if (best) out.push(best);
  }
  return out.sort((a, b) => a.cost - b.cost).slice(0, 3).sort((a, b) => a.day.localeCompare(b.day) || a.start.localeCompare(b.start)).map(({ day, start, end }) => ({ day, start, end }));
}

/* ---------- "block off Friday night for Abby" ---------- */
export interface Keep { title: string; day: string; start: string; end: string }
const PART: Record<string, [number, number]> = { morning: [8, 12], afternoon: [12, 17], evening: [17, 21], night: [17, 21] };
export function keepSaid(said: string, today: string): Keep | null {
  const s = said.replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim().replace(/[.!]+$/, "").replace(/\b(?:put|place) a hold on\b/i, "block off").replace(/^(?:please )?(?:don'?t|do not) (?:schedule|plan|book|put|add) anything (?:else )?(?:on |for )?/i, "block off ");
  const m = /^(?:please )?(?:can you )?(?:block(?: off| out)?|keep|protect|guard|save|hold|reserve|set aside)\s+(.+)$/i.exec(s), firm = /^(?:please )?(?:can you )?(?:block|protect|guard)\b/i.test(s);
  if (!m || /\?$/.test(s)) return null;
  const f = /\s+(?:for|with)\s+(.+)$/i.exec(m[1]), whom = f?.[1] ?? "", head = f ? m[1].slice(0, f.index) : m[1];
  const d = dayRef(head.toLowerCase(), today); if (!d.day) return null;
  let rest = d.rest, part = /\b(morning|afternoon|evening|night)\b/.exec(head.toLowerCase())?.[1] ?? (/\btonight\b/i.test(head) ? "night" : null);
  const r = /\b(?:from )?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:-|–|to|till|until)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/.exec(rest);
  if (r) rest = rest.replace(r[0], " ");
  // What's left has to be nothing but filler: "keep Friday's receipts" is not a time to keep.
  if (rest.replace(/\b(?:my|the|our|all|whole|entire|day|night|evening|morning|afternoon|free|open|clear|off|from|at|on|this|next|and)\b/g, " ").replace(/[^a-z0-9]/g, "") !== "") return null;
  if (!whom && !part && !r && !firm && !/\b(?:free|open|clear|off|day)\b/i.test(head)) return null;
  let a: number, b: number;
  if (r) {
    const pm = (r[6] ?? r[3] ?? ((+r[4] <= 11 && +r[4] >= 1 && (part === "night" || part === "evening" || +r[1] < 8 || +r[4] < +r[1])) ? "pm" : "am")) === "pm";
    b = ((+r[4] % 12) + (pm ? 12 : 0)) * 60 + +(r[5] ?? 0); a = ((+r[1] % 12) + ((r[3] ?? (pm && +r[1] % 12 <= +r[4] % 12 ? "pm" : "am")) === "pm" ? 12 : 0)) * 60 + +(r[2] ?? 0);
    if (b <= a) return null; part = null;
  } else { const [x, y] = part ? PART[part] : [8, 21]; a = x * 60; b = y * 60; }
  const who = whom.replace(/^(?:my|the|our|a|an|some)\s+/i, "").trim();
  const title = !who ? "Kept free" : /^(?:abby|abigail|wife|date night)$/i.test(who) ? "Time with Abby" : /^(?:family|the family|us|fam|abby and (?:the |our )?(?:baby|\w+)|family time)$/i.test(who) ? "Family time" : /^(?:rest|resting|nothing|me|myself|a nap)$/i.test(who) ? "Rest" : /^(?:god|prayer|church|worship|sabbath)$/i.test(who) ? cap(who) : cap(who);
  return { title, day: d.day, start: hhmm(a), end: hhmm(b) };
}
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
export const keepWords = (k: Keep, today: string) => `${k.day === today ? "Today" : k.day === addDays(today, 1) ? "Tomorrow" : WEEKDAY[dowOf(k.day)]} ${spanOf({ s: minutes(k.start), e: minutes(k.end) })}`;

/** For a list of meetings: which ones sit on protected time, in a few words ("over family time"). */
export function useOver(events: CalEvent[]): Map<string, string> {
  const [m, set] = useState<Map<string, string>>(new Map()), key = events.map((e) => `${e.id}${e.start}${e.end}`).join();
  useEffect(() => {
    let live = true;
    void (async () => {
      const w = await loadWeek(), days = new Map<string, Guard[]>(), out = new Map<string, string>();
      for (const e of events) {
        if (e.all_day || !e.start || e.end === e.start) continue;
        if (!days.has(e.day)) days.set(e.day, await guardsOn(e.day, w));
        const s0 = minutes(e.start), g = hit(days.get(e.day)!, s0, e.end ? minutes(e.end) : s0 + 30, e.title);
        if (g) out.set(e.id, overShort(g));
      }
      if (live) set(out);
    })().catch(() => undefined);
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return m;
}
