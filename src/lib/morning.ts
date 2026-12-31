/* The Morning (Dec 12). His day starts with "Bible + prayer, look over today" (at six now, Dec 30), and
   he likes to brain-dump his day in the morning. He asked for something that would make him want to use Perch: so the
   Morning is his own routine, made calm and beautiful, five minutes, one step at a time.
   This file is the part with no screen: his devotional (a reminder only), his prayer list, the weather (Open-Meteo,
   free, no key) with a heads-up for a maintenance man ("snow tomorrow: salt the walks"), and his one thing. */
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "./db";
import { getMark, setMark } from "./marks";
import { setSetting } from "./settings";
import { addDays, today as todayKey } from "./time";
import { datedNote } from "./when";

/* ---------- his devotional ---------- */
/* Dec 12, his words: "I want to remove all biblical verse of the day / bible info. I ordered a 365 devotional book
   and I think it would be a good reminder to hit that first instead of being fed something different." So Perch shows
   no Scripture of its own: the Morning just points him to his book first, and remembers that he read it. */
export function devoRead(day = todayKey()): boolean { return getMark("devo") === day; }
export function setDevoRead(day: string, on: boolean) { setMark("devo", on ? day : ""); }
/** Which day of 365 it is (a dated devotional is usually read by the date; some count days). */
export function dayOfYear(day: string): number { const [y, m, d] = day.split("-").map(Number); return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 864e5) + 1; }

/* ---------- his prayer list (synced: settings "prayers") ---------- */
/* Dec 12, his words: "One concept I think is key, is an ever going prayer list. Something that I add in prayers, and
   add notes for specifics." Every open prayer is always on the list (no daily rotation), in the order he added them;
   each has notes for the specifics. Answered ones are kept, newest first: a record worth looking back on. */
export interface Prayer {
  id: string; text: string; notes?: string; added: string;
  last: string | null;      // the last day he prayed for it
  prev?: string | null;     // the time before today (so a tap today can be undone exactly)
  answered: string | null;  // the day it was answered
}
const PKEY = "prayers";
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`);
export async function prayers(): Promise<Prayer[]> { return (((await db.settings.get(PKEY))?.value as { items?: Prayer[] } | undefined)?.items) ?? []; }
export const usePrayers = () => useLiveQuery(prayers, [], [] as Prayer[]);
async function savePrayers(items: Prayer[]) { await setSetting(PKEY, { items }); }
/* One change at a time: a tap on the circle right after typing a note must not undo the note (read, change, write). */
let queue: Promise<unknown> = Promise.resolve();
function change<T>(f: (items: Prayer[]) => { items: Prayer[]; out: T }): Promise<T> {
  const run = queue.then(async () => { const r = f(await prayers()); await savePrayers(r.items); return r.out; });
  queue = run.catch(() => undefined);
  return run;
}
const tidy = (t: string) => { const x = t.trim().replace(/\s+/g, " "); return x.charAt(0).toUpperCase() + x.slice(1); };
export function addPrayer(text: string, notes = ""): Promise<Prayer | null> {
  const t = tidy(text);
  if (!t) return Promise.resolve(null);
  const p: Prayer = { id: uid(), text: t, notes: notes.trim() || undefined, added: todayKey(), last: null, answered: null };
  return change((items) => ({ items: [...items, p], out: p }));
}
/** "Pray for Thomas", and he's on the list already: the news goes in his notes, never a second Thomas (Dec 30). `had`: he was there. */
export async function prayFor(text: string, notes = ""): Promise<{ p: Prayer; had: boolean; news: boolean; undo: () => Promise<unknown> } | null> {
  const same = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/^(?:for|my|the|our) /, "").trim(), n = datedNote(notes.trim(), todayKey()), t = tidy(text);
  const was = openPrayers(await prayers()).find((x) => same(x.text) === same(t) && same(t));
  if (!was) { const p = await addPrayer(text, n); return p && { p, had: false, news: true, undo: () => removePrayer(p.id) }; }
  if (!n || (was.notes ?? "").toLowerCase().includes(n.toLowerCase())) return { p: was, had: true, news: false, undo: async () => undefined };
  const p = { ...was, notes: [was.notes, n].filter(Boolean).join("\n") };
  await change((items) => ({ items: items.map((x) => (x.id === was.id ? p : x)), out: undefined }));
  return { p, had: true, news: true, undo: () => change((items) => ({ items: items.map((x) => (x.id === was.id ? { ...x, notes: was.notes } : x)), out: undefined })) };
}
export function togglePrayed(id: string, day = todayKey()): Promise<void> {
  return change((items) => ({ items: items.map((p) => (p.id !== id ? p : p.last === day ? { ...p, last: p.prev ?? null, prev: null } : { ...p, prev: p.last, last: day })), out: undefined }));
}
/** Undo puts back just that prayer as it was (other changes made since stay). */
function undoOne(before: Prayer | undefined, at: number): () => Promise<void> {
  return () => change((items) => {
    if (!before) return { items, out: undefined };
    const i = items.findIndex((p) => p.id === before.id);
    const next = [...items];
    if (i >= 0) next[i] = before; else next.splice(Math.min(at, next.length), 0, before);
    return { items: next, out: undefined };
  });
}
export function answered(id: string, day: string | null = todayKey()): Promise<() => Promise<void>> {
  return change((items) => {
    const at = items.findIndex((p) => p.id === id);
    return { items: items.map((p) => (p.id === id ? { ...p, answered: day } : p)), out: undoOne(items[at], at) };
  });
}
export function removePrayer(id: string): Promise<() => Promise<void>> {
  return change((items) => {
    const at = items.findIndex((p) => p.id === id);
    return { items: items.filter((p) => p.id !== id), out: undoOne(items[at], at) };
  });
}
/** Change the words and/or the notes. */
export function editPrayer(id: string, edit: { text?: string; notes?: string }): Promise<void> {
  const t = edit.text != null ? tidy(edit.text) : null;
  return change((items) => ({ items: items.map((p) => (p.id !== id ? p : { ...p, ...(t ? { text: t } : {}), ...(edit.notes != null ? { notes: edit.notes.trim() || undefined } : {}) })), out: undefined }));
}
/** Move an open prayer to a new place on the list (Dec 12: "hold prayers and move them up in priority").
    `to` counts open prayers only; answered ones keep their record and sit after the open ones. */
export function movePrayer(id: string, to: number): Promise<void> {
  return change((items) => {
    const open = items.filter((p) => !p.answered), done = items.filter((p) => p.answered);
    const from = open.findIndex((p) => p.id === id);
    if (from < 0) return { items, out: undefined };
    const [p] = open.splice(from, 1);
    open.splice(Math.max(0, Math.min(to, open.length)), 0, p);
    return { items: [...open, ...done], out: undefined };
  });
}
/** The open list, in his order (the order he added them, or moved them to). */
export const openPrayers = (items: Prayer[]) => items.filter((p) => !p.answered);
/** Answered ones, newest first (all of them, or within `days`). */
export const answeredList = (items: Prayer[], day: string, days?: number) =>
  items.filter((p) => p.answered && (days == null || p.answered >= addDays(day, -days))).sort((a, b) => b.answered!.localeCompare(a.answered!));

/* ---------- the weather (Open-Meteo, Coeur d'Alene) ---------- */
export interface WxHour { h: number; temp: number; code: number; rain: number; snow: number }
export interface Wx { day: string; hi: number; lo: number; code: number; rain: number; snow: number; sunrise: string | null; sunset: string | null; hours: WxHour[]; tomorrow: { hi: number; lo: number; code: number; snow: number; rain: number } | null; at: number }
const WX_LS = "nest:wx";
const HOME = { lat: 47.68, lon: -116.78 }; // Coeur d'Alene
export const WX_URL = `https://api.open-meteo.com/v1/forecast?latitude=${HOME.lat}&longitude=${HOME.lon}` +
  "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,snowfall_sum,sunrise,sunset" +
  "&hourly=temperature_2m,weather_code,precipitation_probability,snowfall" +
  "&temperature_unit=fahrenheit&precipitation_unit=inch&timezone=America%2FLos_Angeles&forecast_days=2";

/** Open-Meteo's answer → today and tomorrow (pure, for tests). */
export function readWx(j: unknown, day: string): Wx | null {
  const o = j as { daily?: Record<string, unknown[]>; hourly?: Record<string, unknown[]> } | null;
  const d = o?.daily, h = o?.hourly;
  if (!d || !Array.isArray(d.time)) return null;
  const i = (d.time as string[]).indexOf(day);
  if (i < 0) return null;
  const n = (a: unknown[] | undefined, k: number) => (a && typeof a[k] === "number" ? (a[k] as number) : 0);
  const hours: WxHour[] = [];
  if (h && Array.isArray(h.time)) (h.time as string[]).forEach((t, k) => {
    if (t.slice(0, 10) === day) hours.push({ h: +t.slice(11, 13), temp: n(h.temperature_2m, k), code: n(h.weather_code, k), rain: n(h.precipitation_probability, k), snow: n(h.snowfall, k) });
  });
  const tm = (d.time as string[]).indexOf(addDays(day, 1));
  const time = (v: unknown) => (typeof v === "string" && v.length >= 16 ? v.slice(11, 16) : null);
  return {
    day, hi: Math.round(n(d.temperature_2m_max, i)), lo: Math.round(n(d.temperature_2m_min, i)), code: n(d.weather_code, i),
    rain: n(d.precipitation_probability_max, i), snow: Math.round(n(d.snowfall_sum, i) * 10) / 10,
    sunrise: time(d.sunrise?.[i]), sunset: time(d.sunset?.[i]), hours,
    tomorrow: tm >= 0 ? { hi: Math.round(n(d.temperature_2m_max, tm)), lo: Math.round(n(d.temperature_2m_min, tm)), code: n(d.weather_code, tm), snow: Math.round(n(d.snowfall_sum, tm) * 10) / 10, rain: n(d.precipitation_probability_max, tm) } : null,
    at: Date.now(),
  };
}
export function cachedWx(day = todayKey()): Wx | null {
  try { const w = JSON.parse(localStorage.getItem(WX_LS) || "null") as Wx | null; return w && w.day === day ? w : null; } catch { return null; }
}
/** Today's weather: from the phone's copy when it's under an hour old, else asked fresh (offline: the copy, or nothing). */
let asking: { day: string; p: Promise<Wx | null> } | null = null; // Today's chip and the Morning ask at once: one call
export function weather(day = todayKey()): Promise<Wx | null> {
  if (asking?.day === day) return asking.p;
  const p = askWx(day).finally(() => { if (asking?.p === p) asking = null; });
  asking = { day, p };
  return p;
}
async function askWx(day: string): Promise<Wx | null> {
  const c = cachedWx(day);
  if (c && Date.now() - c.at < 3600e3) return c;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return c;
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 8000);
    const r = await fetch(WX_URL, { signal: ctl.signal }).finally(() => clearTimeout(t));
    if (!r.ok) return c;
    const w = readWx(await r.json(), day);
    if (w) { try { localStorage.setItem(WX_LS, JSON.stringify(w)); } catch { /* storage blocked */ } }
    return w ?? c;
  } catch { return c; }
}

/** WMO weather code → a word and an icon. */
export function wxLook(code: number): { word: string; icon: "today" | "partly" | "cloud" | "rain" | "snow" | "storm" | "fog" } {
  if (code === 0) return { word: "Clear", icon: "today" };
  if (code <= 2) return { word: "Partly cloudy", icon: "partly" };
  if (code === 3) return { word: "Cloudy", icon: "cloud" };
  if (code === 45 || code === 48) return { word: "Fog", icon: "fog" };
  if (code >= 51 && code <= 57) return { word: "Drizzle", icon: "rain" };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { word: code === 66 || code === 67 ? "Freezing rain" : "Rain", icon: "rain" };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { word: "Snow", icon: "snow" };
  if (code >= 95) return { word: "Storms", icon: "storm" };
  return { word: "Cloudy", icon: "cloud" };
}
/* ---------- the Morning's sunrise, wearing today's weather ---------- */
/* Dec 26, his words: "on the morning screen I want the image of the sun rising to imitate the weather for that day."
   The kind always agrees with the word on the weather card (both read the day's code). How much sun shows through comes
   from the daylight hours, so a sunny day with one shower doesn't look like a day of rain. */
export type SkyKind = "plain" | "clear" | "partly" | "cloud" | "fog" | "drizzle" | "rain" | "ice" | "snow" | "storm";
export interface SkyLook { kind: SkyKind; heavy: 1 | 2 | 3; sun: "full" | "some" | "faint" | "none"; feel: "hot" | "cold" | null }
export function skyKind(code: number): { kind: SkyKind; heavy: 1 | 2 | 3 } {
  const at = (kind: SkyKind, heavy: 1 | 2 | 3 = 1) => ({ kind, heavy });
  if (code === 56 || code === 66) return at("ice", 1);
  if (code === 57 || code === 67) return at("ice", 2);
  switch (wxLook(code).icon) {
    case "today": return at("clear");
    case "partly": return at("partly", code === 1 ? 1 : 2);
    case "fog": return at("fog");
    case "storm": return at("storm", code >= 96 ? 3 : 2);
    case "snow": return at("snow", code === 75 || code === 86 ? 3 : code === 73 ? 2 : 1);
    case "rain": return code <= 57 ? at("drizzle") : at("rain", code === 65 || code === 82 ? 3 : code === 63 || code === 81 ? 2 : 1);
    default: return at("cloud");
  }
}
/** Today's weather → what the sunrise looks like (no weather yet, or offline: the plain sunrise). */
export function skyOf(w: Wx | null): SkyLook {
  if (!w) return { kind: "plain", heavy: 1, sun: "some", feel: null };
  const { kind, heavy } = skyKind(w.code);
  const feel = w.hi >= 88 ? "hot" : w.hi <= 32 ? "cold" : null;
  if (kind === "clear") return { kind, heavy, sun: "full", feel };
  if (kind === "partly") return { kind, heavy, sun: "some", feel };
  const from = w.sunrise ? +w.sunrise.slice(0, 2) : 7, to = w.sunset ? +w.sunset.slice(0, 2) : 17;
  const light = w.hours.filter((x) => x.h >= from && x.h <= to);
  const shine = light.length ? light.reduce((n, x) => n + (x.code <= 1 ? 1 : x.code === 2 ? 0.6 : x.code === 3 || x.code === 45 || x.code === 48 ? 0.15 : 0), 0) / light.length : kind === "cloud" || kind === "fog" ? 0.15 : 0;
  const most: 1 | 2 | 3 = kind === "snow" && w.snow >= 4 ? 3 : kind === "snow" && w.snow >= 1.5 && heavy < 2 ? 2 : heavy; // a long light snow still piles up
  return { kind, heavy: most, sun: shine >= 0.4 ? "some" : shine >= 0.12 ? "faint" : "none", feel };
}

const hr = (h: number) => `${((h + 11) % 12) + 1} ${h < 12 ? "AM" : "PM"}`;

export interface HeadsUp { text: string; task?: string }
/** What the weather means for his day (he keeps the church's walks and lots safe). At most two. */
export function headsUp(w: Wx, nowHour = 5): HeadsUp[] {
  const out: HeadsUp[] = [];
  const ahead = w.hours.filter((x) => x.h >= nowHour);
  const snowNow = w.snow >= 0.2 || ahead.some((x) => x.snow > 0.05);
  const snowTonight = !!w.tomorrow && w.tomorrow.snow >= 0.5;
  if (snowNow) {
    const first = ahead.find((x) => x.snow > 0.05);
    const amt = w.snow >= 1 ? `About ${Math.round(w.snow)} in. of snow` : "Some snow";
    out.push({ text: `${amt} today${first && first.h > nowHour ? `, starting around ${hr(first.h)}` : ""}.`, task: "Clear and salt the walks" });
  } else if (snowTonight) {
    // Tomorrow's total (it may come overnight or later): honest about the day, not a time it can't promise.
    out.push({ text: `Snow tomorrow, about ${Math.max(1, Math.round(w.tomorrow!.snow))} in. Salt is easier before it falls.`, task: "Put salt out before the snow" });
  }
  const freezingRain = w.code === 66 || w.code === 67 || ahead.some((x) => x.code === 66 || x.code === 67);
  if (freezingRain) out.push({ text: "Freezing rain: the walks will be slick.", task: "Salt the entrances" });
  else if (!snowNow && w.lo <= 30 && (w.rain >= 40 || ahead.some((x) => x.rain >= 50))) out.push({ text: `Rain and ${w.lo}°: watch for ice.`, task: "Check the walks for ice" });
  const wet = ahead.find((x) => x.rain >= 60);
  if (!snowNow && !freezingRain && wet) out.push({ text: `Rain likely around ${hr(wet.h)}.` });
  if (w.hi >= 92) out.push({ text: `Hot: ${w.hi}°. Outside work early.` });
  if (w.lo <= 5) out.push({ text: `Bitter cold: ${w.lo}°. Let the truck warm up.` });
  return out.slice(0, 2);
}

/* ---------- his one thing ---------- */
export interface One { day: string; text: string; taskId: string | null; done: boolean }
export async function oneFor(day = todayKey()): Promise<One | null> {
  const o = (await db.settings.get("one"))?.value as One | undefined;
  return o && o.day === day ? o : null;
}
export const useOne = (day: string) => useLiveQuery(() => oneFor(day), [day], null);
export async function setOne(o: One | null): Promise<void> { await setSetting("one", o); }

/* ---------- the morning itself ---------- */
/** The last day he did the Morning, or "" (Dec 29: a gentler word after a missed one). */
export const lastMorning = (): string => getMark("morning") ?? "";
export function morningDone(day = todayKey()): boolean { return getMark("morning") === day; }
export function markMorningDone(day = todayKey()) { setMark("morning", day); }
/** The greeting, by the clock. */
export function hello(hour: number): string { return hour < 4 ? "Up early" : hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening"; }
