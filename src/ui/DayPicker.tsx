/* Picking a day and a time (Dec 29). His recording: he opened "Another day", the iPhone's own box filled in today by itself,
   and Perch saved it before he had touched a thing. "Needs to have a stall and I can be able to select the date."
   So Perch has its own, and one rule: nothing is chosen until he taps it, and nothing is saved until he taps Set.
   Every date and time in the app is picked here (tests/pickers.test.ts keeps the phone's own boxes out). */
import { useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, type CalEvent } from "../lib/db";
import { addDays, minutes, today as todayKey } from "../lib/time";
import { dowOf } from "../lib/week";
import { clock } from "../lib/talk-words";
import { calendarNames, dayPrefs, pickedCalendars } from "../lib/autofill";
import { isHold } from "../lib/headsup";
import { openSheet, SheetFrame, type SheetProps } from "../head/ui/sheets";
import { useHeadSettings } from "../head/useHead";
import type { Tod } from "../head/types";
import { Icon } from "./Icon";

/* ---------- words ---------- */
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const p2 = (n: number) => String(n).padStart(2, "0");
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
/** "Tuesday, January 5" · "Tue, Jan 5" · with the year when it isn't this one or the next few months. */
export function dayWords(d: string, o: { short?: boolean; today?: string; noYear?: boolean } = {}): string {
  const [y, m, n] = d.split("-").map(Number), t = o.today ?? todayKey(), far = !o.noYear && Math.abs(Date.parse(d) - Date.parse(t)) > 300 * 864e5;
  const mon = o.short ? MONTHS[m - 1].slice(0, 3) : MONTHS[m - 1];
  return o.noYear ? `${mon} ${n}` : `${o.short ? DAYS[dowOf(d)].slice(0, 3) : DAYS[dowOf(d)]}, ${mon} ${n}${far ? `, ${y}` : ""}`;
}
/** "today", "tomorrow", "in 9 days", "12 days ago" */
function gapWords(d: string, t: string): string {
  const n = Math.round((Date.parse(d) - Date.parse(t)) / 864e5);
  return n === 0 ? "Today" : n === 1 ? "Tomorrow" : n === -1 ? "Yesterday" : n > 0 ? (n < 14 ? `In ${n} days` : n < 70 ? `In ${Math.round(n / 7)} weeks` : `In ${Math.round(n / 30.4)} months`) : n > -14 ? `${-n} days ago` : n > -70 ? `${Math.round(-n / 7)} weeks ago` : n > -700 ? `${Math.round(-n / 30.4)} months ago` : `${Math.round(-n / 365)} years ago`;
}

/* ---------- what's already on each day (a dot under it, and its plans when he taps it) ---------- */
function usePlans(from: string, to: string, on: boolean): Map<string, CalEvent[]> {
  const list = useLiveQuery(async () => {
    if (!on) return [];
    const all = await db.calendar.where("day").between(from, to, true, true).toArray(), picked = pickedCalendars(await dayPrefs(), calendarNames(await db.calendar.toArray()));
    return all.filter((e) => e.rsvp !== "declined" && !isHold(e) && (!e.calendar || picked.has(e.calendar) || e.id.startsWith("perch:")));
  }, [from, to, on]);
  return useMemo(() => {
    const m = new Map<string, CalEvent[]>();
    for (const e of (list ?? []).sort((a, b) => (a.start ?? "").localeCompare(b.start ?? ""))) m.set(e.day, [...(m.get(e.day) ?? []), e]);
    return m;
  }, [list]);
}

/* ---------- the day ---------- */
export interface DayPicked { day: string | null; tod?: Tod; someday?: boolean }
export interface DayAsk {
  title?: string; value?: string | null;
  /** The first day he can pick: today unless said. `null`: any day, past ones too. */
  min?: string | null;
  /** Morning, afternoon or evening, once a day is chosen (tasks). */
  times?: boolean; tod?: Tod;
  someday?: boolean; clear?: string;
  /** A birthday: the month and the day, no year. */
  noYear?: boolean;
}
const TIMES: { id: Tod; name: string }[] = [{ id: null, name: "Any time" }, { id: "morning", name: "Morning" }, { id: "afternoon", name: "Afternoon" }, { id: "evening", name: "Evening" }];

/* The first page is the next five weeks, not the month: on December 29 the days he wants are in January. */
const WEEKS = 5;
type Page = { now: true; dir: number } | { now: false; y: number; m: number; dir: number };

export function DaySheet(p: SheetProps & DayAsk) {
  const t = todayKey(), min = p.min === undefined ? (p.noYear ? null : t) : p.min, ws = useHeadSettings().weekStart ?? 1;
  const nowFrom = addDays(t, -((dowOf(t) - ws + 7) % 7)), nowTo = addDays(nowFrom, WEEKS * 7 - 1), rolling = min === t && !p.noYear;
  const monthOf = (d: string) => ({ y: +d.slice(0, 4), m: +d.slice(5, 7) - 1 });
  const pageFor = (d: string, dir = 0): Page => (rolling && d <= nowTo ? { now: true, dir } : { now: false, ...monthOf(d), dir });
  const [day, setDay] = useState<string | null>(p.value ?? null);
  const [tod, setTod] = useState<Tod>(p.tod ?? null);
  const [page, setPage] = useState<Page>(() => pageFor(p.value && (min == null || p.value >= min) ? p.value : min && min > t ? min : t));
  const [year, setYear] = useState<number | null>(null); // choosing a month: the year on show
  // The month after the ones the first page already shows whole.
  const next0 = (() => { const { y, m } = monthOf(nowTo), whole = nowTo.slice(8) === p2(daysIn(y, m)), k = y * 12 + m + (whole ? 1 : 0); return { y: Math.floor(k / 12), m: k % 12 }; })();
  const go = (n: number) => setPage((x) => {
    if (x.now) return n > 0 ? { now: false, ...next0, dir: 1 } : x;
    if (p.noYear) return { ...x, m: (x.m + n + 12) % 12, dir: n };
    const k = x.y * 12 + x.m + n;
    return rolling && k < next0.y * 12 + next0.m ? { now: true, dir: -1 } : { now: false, y: Math.floor(k / 12), m: k % 12, dir: n };
  });
  const cur = page.now ? monthOf(t) : page, len = page.now ? WEEKS * 7 : daysIn(p.noYear ? 2024 : cur.y, cur.m);
  const first = page.now ? nowFrom : `${cur.y}-${p2(cur.m + 1)}-01`, last = page.now ? nowTo : `${cur.y}-${p2(cur.m + 1)}-${p2(len)}`;
  const cells = Array.from({ length: len }, (_, i) => (page.now ? addDays(nowFrom, i) : `${p.noYear && cur.m === 1 && i === 28 ? 2024 : cur.y}-${p2(cur.m + 1)}-${p2(i + 1)}`));
  const blanks = p.noYear || page.now ? 0 : (dowOf(first) - ws + 7) % 7;
  const plans = usePlans(first, last, !p.noYear);
  const back = page.now ? false : p.noYear || min == null || first > min;
  const set = (d: string | null) => { if (d) p.done({ day: d, tod, someday: false }); };
  const pick = (d: string) => { if (d === day) { set(d); return; } setDay(d); if (d < first || d > last) setPage(pageFor(d, d > last ? 1 : -1)); };
  const x0 = useRef<{ x: number; y: number } | null>(null);
  const sat = addDays(t, (6 - dowOf(t) + 7) % 7), mon = addDays(t, ((8 - dowOf(t)) % 7) || 7);
  const quick = p.noYear || min == null ? [] : ([["Today", t], ["Tomorrow", addDays(t, 1)], ...(sat > addDays(t, 1) ? [["Sat", sat]] : []), [dowOf(t) === 1 ? "Next Mon" : "Mon", mon]] as [string, string][]).filter(([, d], i, a) => d >= min && a.findIndex((x) => x[1] === d) === i);
  const on = day ? plans.get(day) ?? [] : [], inView = !!day && day >= first && day <= last;
  const short = !!(p.clear && p.value) || !!p.someday, end = monthOf(nowTo);
  const label = p.noYear ? MONTHS[cur.m] : !page.now ? `${MONTHS[cur.m]} ${cur.y}` : +nowTo.slice(8) < 8 || end.m === cur.m ? `${MONTHS[cur.m]} ${cur.y}` : `${MONTHS[cur.m]} – ${MONTHS[end.m]}`;
  return (
    <SheetFrame title={p.title ?? "Which day?"} foot={<>
      {p.clear && p.value && <button className="btn quiet" onClick={() => p.done({ day: null, tod: null, someday: false })}>{p.clear}</button>}
      {p.someday && <button className="btn quiet" onClick={() => p.done({ day: null, tod: null, someday: true })}>Someday</button>}
      <button className="btn primary dp-set" disabled={!day} onClick={() => set(day)}>{day ? `Set ${dayWords(day, { short, noYear: p.noYear, today: t })}` : "Pick a day"}</button>
    </>}>
      {quick.length > 0 && (
        <div className="dp-quick">{quick.map(([w, d]) => <button key={w} className={"chip" + (d === day ? " on" : "")} aria-pressed={d === day} aria-label={dayWords(d, { today: t })} onClick={() => { setYear(null); pick(d); }}>{w}</button>)}</div>
      )}
      <div className="dp-top">
        <button className="iconbtn" aria-label={year != null ? "Year before" : "Month before"} disabled={year != null ? min != null && year <= +min.slice(0, 4) : !back} onClick={() => (year != null ? setYear(year - 1) : go(-1))}><Icon n="chevL" size={18} tone={false} /></button>
        <button className="dp-month" aria-expanded={year != null} onClick={() => setYear(year != null ? null : cur.y)}>{year != null && !p.noYear ? year : label}<Icon n={year != null ? "chevU" : "chevD"} size={15} tone={false} /></button>
        <button className="iconbtn" aria-label={year != null ? "Year after" : "Month after"} onClick={() => (year != null ? setYear(year + 1) : go(1))}><Icon n="chevR" size={18} tone={false} /></button>
      </div>
      {year != null ? (
        <div className="dp-months">{MONTHS.map((m, i) => <button key={m} className={"dp-m" + (i === cur.m && year === cur.y ? " on" : "")} disabled={min != null && `${year}-${p2(i + 1)}-31` < min} onClick={() => { setPage({ now: false, y: year, m: i, dir: 0 }); setYear(null); }}>{m.slice(0, 3)}</button>)}</div>
      ) : (
        <div key={first} className="dp-days" data-dir={page.dir} role="group" aria-label={label}
          onTouchStart={(e) => { x0.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
          onTouchEnd={(e) => { const s = x0.current; x0.current = null; if (!s) return; const dx = e.changedTouches[0].clientX - s.x, dy = e.changedTouches[0].clientY - s.y; if (Math.abs(dx) > 52 && Math.abs(dx) > Math.abs(dy) * 1.5) { if (dx < 0) go(1); else if (back) go(-1); } }}>
          {!p.noYear && Array.from({ length: 7 }, (_, i) => <span key={i} className="dp-w" aria-hidden>{DAYS[(ws + i) % 7].slice(0, 1)}</span>)}
          {Array.from({ length: blanks }, (_, i) => <span key={`b${i}`} />)}
          {cells.map((d) => {
            const n = plans.get(d)?.length ?? 0, sel = !!day && (p.noYear ? day.slice(5) === d.slice(5) : day === d), isToday = d === t && !p.noYear, turn = page.now && d.slice(8) === "01";
            return (
              <button key={d} className={"dp-d" + (isToday ? " today" : "") + (sel ? " on" : "")} disabled={min != null && d < min} aria-pressed={sel}
                aria-label={`${dayWords(d, { noYear: p.noYear, today: t })}${isToday ? ", today" : ""}${n ? `, ${n} ${n === 1 ? "plan" : "plans"}` : ""}`} onClick={() => pick(d)}>
                {turn && <em aria-hidden>{MONTHS[+d.slice(5, 7) - 1].slice(0, 3)}</em>}<i>{+d.slice(8)}</i>{n > 0 && <u aria-hidden>{Array.from({ length: Math.min(n, 3) }, (_, k) => <b key={k} />)}</u>}
              </button>
            );
          })}
        </div>
      )}
      {!p.noYear && <p className="dp-on" aria-live="polite">{day ? <><b>{gapWords(day, t)}</b>{inView ? (on.length ? ` · ${on.slice(0, 3).map((e) => `${e.title}${e.start && !e.all_day ? ` ${clock(e.start)}` : ""}`).join(" · ")}${on.length > 3 ? ` · and ${on.length - 3} more` : ""}` : " · Nothing planned yet") : ""}</> : "Tap a day. A dot means something's planned."}</p>}
      {p.times && <div className={"seg dp-tod" + (day ? "" : " wait")} role="radiogroup" aria-label="Time of day">{TIMES.map((x) => <button key={x.name} role="radio" aria-checked={tod === x.id} disabled={!day} className={tod === x.id ? "on" : ""} onClick={() => setTod(x.id)}>{x.name}</button>)}</div>}
    </SheetFrame>
  );
}
/** Ask for a day. `undefined`: he closed it, and nothing changes. `null`: no day. */
export async function pickDay(ask: DayAsk = {}): Promise<string | null | undefined> { const r = await openSheet<DayPicked>(DaySheet, ask); return r === undefined ? undefined : r.day; }

/* ---------- the time ---------- */
export interface TimeAsk { title?: string; value?: string | null; clear?: string; /** Which half of the day an hour means until he says: "am" for a morning thing. */ lean?: "am" | "pm" }
export function TimeSheet(p: SheetProps & TimeAsk) {
  const v = p.value ? minutes(p.value) : null;
  const [h, setH] = useState<number | null>(v == null ? null : ((Math.floor(v / 60) + 11) % 12) + 1);
  const [m, setM] = useState(v == null ? 0 : v % 60);
  const [ap, setAp] = useState<"am" | "pm" | null>(v == null ? null : v < 720 ? "am" : "pm");
  const half = ap ?? (h == null ? null : p.lean ?? (h >= 7 && h <= 11 ? "am" : "pm")); // 7 to 11 is morning, until he says
  const out = h == null || !half ? null : `${p2((h % 12) + (half === "pm" ? 12 : 0))}:${p2(m)}`;
  const nudge = (n: number) => { if (!out) return; const x = (minutes(out) + n + 1440) % 1440; setH(((Math.floor(x / 60) + 11) % 12) + 1); setM(x % 60); setAp(x < 720 ? "am" : "pm"); };
  return (
    <SheetFrame title={p.title ?? "What time?"} foot={<>
      {p.clear && p.value && <button className="btn quiet" onClick={() => p.done(null)}>{p.clear}</button>}
      <button className="btn primary dp-set" disabled={!out} onClick={() => out && p.done(out)}>{out ? `Set ${clock(out)}` : "Pick a time"}</button>
    </>}>
      <div className="tp-h" role="group" aria-label="Hour">{Array.from({ length: 12 }, (_, i) => i + 1).map((x) => <button key={x} className={"dp-m" + (x === h ? " on" : "")} aria-pressed={x === h} onClick={() => setH(x)}>{x}</button>)}</div>
      <div className="tp-m" role="group" aria-label="Minutes">
        {[0, 15, 30, 45].map((x) => <button key={x} className={"dp-m" + (x === m ? " on" : "")} aria-pressed={x === m} onClick={() => setM(x)}>:{p2(x)}</button>)}
      </div>
      <div className="tp-ap">
        <div className="seg" role="radiogroup" aria-label="Morning or night">{(["am", "pm"] as const).map((x) => <button key={x} role="radio" aria-checked={half === x} className={half === x ? "on" : ""} onClick={() => setAp(x)}>{x.toUpperCase()}</button>)}</div>
        <span className="tp-5"><button className="chip" disabled={!out} aria-label="5 minutes earlier" onClick={() => nudge(-5)}>−5</button><button className="chip" disabled={!out} aria-label="5 minutes later" onClick={() => nudge(5)}>+5</button></span>
      </div>
    </SheetFrame>
  );
}
export const pickTime = (ask: TimeAsk = {}): Promise<string | null | undefined> => openSheet<string | null>(TimeSheet, ask);

/* ---------- in a form ---------- */
/** A day in a form: what's chosen, or "Pick a day". Tapping it asks; closing changes nothing. */
export function DayField(p: DayAsk & { label: string; value: string | null; onPick: (d: string | null) => void; empty?: string; className?: string }) {
  const { label, value, onPick, empty = "Pick a day", className = "", ...ask } = p;
  return (
    <button type="button" className={`field sm df ${className}`.trim()} aria-label={`${label}: ${value ? dayWords(value, { noYear: p.noYear }) : "none"}`} onClick={async () => { const d = await pickDay({ title: label, value, ...ask }); if (d !== undefined && d !== value) onPick(d); }}>
      <Icon n="calendar" size={16} tone={false} /><span className={value ? "" : "df-0"}>{value ? dayWords(value, { short: true, noYear: p.noYear }) : empty}</span>
    </button>
  );
}
export function TimeField(p: TimeAsk & { label: string; value: string | null; onPick: (t: string | null) => void; empty?: string; className?: string }) {
  const { label, value, onPick, empty = "Pick a time", className = "", ...ask } = p;
  return (
    <button type="button" className={`field sm df ${className}`.trim()} aria-label={`${label}: ${value ? clock(value) : "none"}`} onClick={async () => { const t = await pickTime({ title: label, value, ...ask }); if (t !== undefined && t !== value) onPick(t); }}>
      <Icon n="later" size={16} tone={false} /><span className={value ? "" : "df-0"}>{value ? clock(value) : empty}</span>
    </button>
  );
}
