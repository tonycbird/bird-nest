/* Live calendar (Dec 13, ROADMAP N2: "Google events in Perch within minutes").
   Reads a Google Calendar private iCal feed and turns the next days into the same rows Claude's runs send
   (google_id, day, start, end, title, all_day, rsvp, updated, location), in his time zone.
   Repeating meetings are expanded here (RRULE: daily/weekly/monthly/yearly, INTERVAL, COUNT, UNTIL, BYDAY,
   BYMONTHDAY, BYMONTH, BYSETPOS, EXDATE), and one-off changes to a single meeting (RECURRENCE-ID) win.
   Pure: no fetch, no storage, so it's tested on its own (tests/ical.test.ts). */

export interface CalRow {
  google_id: string; day: string; start: string | null; end: string | null; title: string;
  all_day: boolean; rsvp: string; updated?: string; location?: string;
}
interface T { date: string; time?: string; tz?: string; utc?: boolean } // a DTSTART-style value; no time = all day
interface Ev {
  uid: string; rid?: T; summary: string; location?: string; start: T; end?: T; durMs?: number;
  rrule?: Record<string, string>; exdates: T[]; status?: string; modified?: string;
  attendees: { email: string; part: string }[]; organizer?: string;
}

const WIN_TZ: Record<string, string> = {
  "Pacific Standard Time": "America/Los_Angeles", "Mountain Standard Time": "America/Denver", "US Mountain Standard Time": "America/Phoenix",
  "Central Standard Time": "America/Chicago", "Eastern Standard Time": "America/New_York", "UTC": "UTC", "GMT Standard Time": "Europe/London",
};
const zoneOk = new Map<string, boolean>();
function zone(tz: string | undefined, fallback: string): string {
  if (!tz) return fallback;
  const z = WIN_TZ[tz] ?? tz.replace(/^\/[^/]+\/[^/]+\//, ""); // "/mozilla.org/20050126_1/America/Los_Angeles"
  if (!zoneOk.has(z)) { try { new Intl.DateTimeFormat("en-US", { timeZone: z }); zoneOk.set(z, true); } catch { zoneOk.set(z, false); } }
  return zoneOk.get(z) ? z : fallback;
}

const fmts = new Map<string, Intl.DateTimeFormat>();
function parts(ms: number, tz: string): { date: string; time: string } {
  let f = fmts.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    fmts.set(tz, f);
  }
  const p: Record<string, string> = {};
  for (const x of f.formatToParts(new Date(ms))) p[x.type] = x.value;
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour === "24" ? "00" : p.hour}:${p.minute}:${p.second}` };
}
const utcOf = (date: string, time = "00:00:00") => Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10), +time.slice(0, 2), +time.slice(3, 5), +(time.slice(6, 8) || 0));
function offset(ms: number, tz: string): number { const p = parts(ms, tz); return utcOf(p.date, p.time) - ms; }
/** Wall time in a zone → the instant (DST-safe for real times; a skipped hour lands just after it). */
export function zonedMs(date: string, time: string, tz: string): number {
  const guess = utcOf(date, time);
  const o1 = offset(guess - offset(guess, tz), tz);
  return guess - o1;
}
function instant(t: T, tz: string): number { return t.utc ? utcOf(t.date, t.time) : zonedMs(t.date, t.time ?? "00:00:00", zone(t.tz, tz)); }

const addDays = (date: string, n: number) => new Date(utcOf(date) + n * 86_400_000).toISOString().slice(0, 10);
const weekday = (date: string) => new Date(utcOf(date)).getUTCDay(); // 0 = Sunday
const DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
const monthDays = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m = 1..12
const ymd = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

function unescape(v: string): string { return v.replace(/\\n/gi, "\n").replace(/\\([,;\\])/g, "$1").trim(); }
function readT(value: string, params: Record<string, string>): T | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(value.trim());
  if (!m) return null;
  const date = `${m[1]}-${m[2]}-${m[3]}`;
  if (!m[4] || params.VALUE === "DATE") return { date };
  return { date, time: `${m[4]}:${m[5]}:${m[6]}`, utc: !!m[7], tz: m[7] ? undefined : params.TZID };
}

/** Unfold and split a feed into events. */
export function parseIcs(text: string): { name?: string; events: Ev[] } {
  const lines = text.replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").split("\n");
  const events: Ev[] = [];
  let name: string | undefined;
  let cur: Ev | null = null;
  let depth = 0; // VALARM etc. inside an event
  for (const line of lines) {
    if (!line) continue;
    let i = 0, q = false;
    for (; i < line.length; i++) { const c = line[i]; if (c === '"') q = !q; else if (c === ":" && !q) break; }
    const head = line.slice(0, i), value = line.slice(i + 1);
    const [rawName, ...ps] = head.split(";");
    const key = rawName.toUpperCase();
    const params: Record<string, string> = {};
    for (const p of ps) { const j = p.indexOf("="); if (j > 0) params[p.slice(0, j).toUpperCase()] = p.slice(j + 1).replace(/^"|"$/g, ""); }
    if (key === "BEGIN") {
      if (value === "VEVENT" && !cur) { cur = { uid: "", summary: "", start: { date: "" }, exdates: [], attendees: [] }; depth = 0; }
      else if (cur) depth++;
      continue;
    }
    if (key === "END") {
      if (cur && depth > 0) { depth--; continue; }
      if (value === "VEVENT" && cur) { if (cur.uid && cur.start.date) events.push(cur); cur = null; }
      continue;
    }
    if (!cur) { if (key === "X-WR-CALNAME") name = unescape(value); continue; }
    if (depth > 0) continue;
    switch (key) {
      case "UID": cur.uid = value.trim(); break;
      case "SUMMARY": cur.summary = unescape(value); break;
      case "LOCATION": cur.location = unescape(value) || undefined; break;
      case "STATUS": cur.status = value.trim().toUpperCase(); break;
      case "LAST-MODIFIED": cur.modified = value.trim(); break;
      case "DTSTART": { const t = readT(value, params); if (t) cur.start = t; break; }
      case "DTEND": { const t = readT(value, params); if (t) cur.end = t; break; }
      case "RECURRENCE-ID": { const t = readT(value, params); if (t) cur.rid = t; break; }
      case "DURATION": {
        const d = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(value.trim());
        if (d) cur.durMs = ((+(d[1] ?? 0) * 7 + +(d[2] ?? 0)) * 86400 + +(d[3] ?? 0) * 3600 + +(d[4] ?? 0) * 60 + +(d[5] ?? 0)) * 1000;
        break;
      }
      case "RRULE": {
        const r: Record<string, string> = {};
        for (const kv of value.split(";")) { const j = kv.indexOf("="); if (j > 0) r[kv.slice(0, j).toUpperCase()] = kv.slice(j + 1).toUpperCase(); }
        cur.rrule = r; break;
      }
      case "EXDATE": for (const v of value.split(",")) { const t = readT(v, params); if (t) cur.exdates.push(t); } break;
      case "ATTENDEE": cur.attendees.push({ email: value.replace(/^mailto:/i, "").trim().toLowerCase(), part: (params.PARTSTAT ?? "").toUpperCase() }); break;
      case "ORGANIZER": cur.organizer = value.replace(/^mailto:/i, "").trim().toLowerCase(); break;
    }
  }
  return { name, events };
}

/** The start dates (YYYY-MM-DD, in the event's own wall time) a rule makes, from its first through `to`. */
export function ruleDates(start: string, r: Record<string, string>, to: string, untilOk: (date: string) => boolean): string[] {
  const freq = r.FREQ, interval = Math.max(1, +(r.INTERVAL ?? 1) || 1);
  const count = r.COUNT ? +r.COUNT : Infinity;
  const byday = (r.BYDAY ?? "").split(",").filter(Boolean).map((s) => { const m = /^([+-]?\d{1,2})?(SU|MO|TU|WE|TH|FR|SA)$/.exec(s); return m ? { n: m[1] ? +m[1] : 0, wd: DAYS.indexOf(m[2]) } : null; }).filter((x): x is { n: number; wd: number } => !!x);
  const bymd = (r.BYMONTHDAY ?? "").split(",").filter(Boolean).map(Number).filter((n) => n && Math.abs(n) <= 31);
  const bymonth = (r.BYMONTH ?? "").split(",").filter(Boolean).map(Number).filter((n) => n >= 1 && n <= 12);
  const setpos = (r.BYSETPOS ?? "").split(",").filter(Boolean).map(Number).filter(Boolean);
  const out: string[] = [];
  let n = 0, guard = 0;
  const take = (d: string): boolean => { // false = stop
    if (d < start) return true;
    if (d > to || n >= count || !untilOk(d)) return false;
    n++; out.push(d); return true;
  };
  const inMonth = (y: number, m: number): string[] => {
    const last = monthDays(y, m);
    let days: number[] = [];
    if (bymd.length) days = bymd.map((d) => (d > 0 ? d : last + 1 + d)).filter((d) => d >= 1 && d <= last);
    else if (byday.length) {
      for (const { n: k, wd } of byday) {
        const all: number[] = [];
        for (let d = 1; d <= last; d++) if (weekday(ymd(y, m, d)) === wd) all.push(d);
        if (!k) days.push(...all); else { const pick = k > 0 ? all[k - 1] : all[all.length + k]; if (pick) days.push(pick); }
      }
    } else { const d = +start.slice(8, 10); if (d <= last) days = [d]; }
    let list = [...new Set(days)].sort((a, b) => a - b).map((d) => ymd(y, m, d));
    if (setpos.length) list = setpos.map((p) => (p > 0 ? list[p - 1] : list[list.length + p])).filter((x): x is string => !!x).sort();
    return list;
  };
  if (freq === "DAILY") {
    for (let d = start; guard++ < 40_000; d = addDays(d, interval)) {
      if (bymonth.length && !bymonth.includes(+d.slice(5, 7))) { if (d > to) break; continue; }
      if (byday.length && !byday.some((b) => b.wd === weekday(d))) { if (d > to) break; continue; }
      if (!take(d)) break;
    }
  } else if (freq === "WEEKLY") {
    const wkst = DAYS.indexOf(r.WKST ?? "MO");
    const days = (byday.length ? byday.map((b) => b.wd) : [weekday(start)]).map((wd) => (wd - wkst + 7) % 7).sort((a, b) => a - b);
    let w = addDays(start, -((weekday(start) - wkst + 7) % 7));
    outer: for (; guard++ < 10_000; w = addDays(w, 7 * interval)) {
      for (const off of days) {
        const d = addDays(w, off);
        if (bymonth.length && !bymonth.includes(+d.slice(5, 7))) continue;
        if (!take(d)) break outer;
      }
    }
  } else if (freq === "MONTHLY") {
    let y = +start.slice(0, 4), m = +start.slice(5, 7);
    outer: for (; guard++ < 2_000; ) {
      if (!bymonth.length || bymonth.includes(m)) for (const d of inMonth(y, m)) if (!take(d)) break outer;
      if (ymd(y, m, 1) > to) break;
      m += interval; while (m > 12) { m -= 12; y++; }
    }
  } else if (freq === "YEARLY") {
    let y = +start.slice(0, 4);
    outer: for (; guard++ < 300; y += interval) {
      for (const m of bymonth.length ? bymonth : [+start.slice(5, 7)]) for (const d of inMonth(y, m)) if (!take(d)) break outer;
      if (`${y}-01-01` > to) break;
    }
  }
  return out;
}

const idStamp = (t: T, tz: string) => t.time ? new Date(instant(t, tz)).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "") : t.date.replace(/-/g, "");
const keyOf = (t: T, tz: string) => (t.time ? "t" + instant(t, tz) : "d" + t.date);
function iso(stamp?: string): string | undefined {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(stamp ?? "");
  return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z` : undefined;
}

/** The feed's events from `from` through `to` (YYYY-MM-DD in `tz`), as rows. `me` = his address (the calendar's id). */
export function calendarRows(text: string, me: string, from: string, to: string, tz = "America/Los_Angeles"): { name?: string; rows: CalRow[] } {
  const { name, events } = parseIcs(text);
  const mine = me.toLowerCase();
  const overrides = new Set<string>();
  for (const e of events) if (e.rid) overrides.add(e.uid + "|" + keyOf(e.rid, tz));
  const rows: CalRow[] = [];
  const base = (uid: string) => uid.replace(/@google\.com$/i, "");

  const emit = (e: Ev, s: T, id: string) => {
    const rsvpRaw = e.organizer === mine ? "ACCEPTED" : (e.attendees.find((a) => a.email === mine)?.part ?? "ACCEPTED");
    if (rsvpRaw === "DECLINED") return;
    const rsvp = rsvpRaw === "TENTATIVE" ? "tentative" : rsvpRaw === "NEEDS-ACTION" ? "needsAction" : "accepted";
    const common = { title: (e.summary || "(busy)").slice(0, 160), rsvp, updated: iso(e.modified), location: e.location?.slice(0, 160) };
    if (!s.time) { // all day: one row per day it covers
      const days = e.end && !e.end.time && e.end.date > e.start.date ? Math.min(14, Math.round((utcOf(e.end.date) - utcOf(e.start.date)) / 86_400_000)) : Math.max(1, Math.round((e.durMs ?? 86_400_000) / 86_400_000));
      for (let k = 0; k < days; k++) { const d = addDays(s.date, k); if (d >= from && d <= to) rows.push({ google_id: id, day: d, start: null, end: null, all_day: true, ...common }); }
      return;
    }
    const at = instant(s, tz);
    const len = e.durMs ?? (e.end?.time ? instant(e.end, tz) - instant(e.start, tz) : 0);
    const a = parts(at, tz), b = parts(at + Math.max(0, len), tz);
    if (a.date < from || a.date > to) return;
    rows.push({ google_id: id, day: a.date, start: a.time.slice(0, 5), end: b.date === a.date ? b.time.slice(0, 5) : "23:59", all_day: false, ...common });
  };

  for (const e of events) {
    if (e.status === "CANCELLED") continue;
    if (e.rid) { emit(e, e.start, base(e.uid) + "_" + idStamp(e.rid, tz)); continue; } // one changed meeting of a series
    if (!e.rrule) { emit(e, e.start, base(e.uid)); continue; }
    const etz = e.start.utc ? tz : zone(e.start.tz, tz);
    // Wall-clock start in the event's own zone, so a weekly 9:00 stays 9:00 across daylight saving.
    const s0: T = e.start.utc && e.start.time ? (() => { const p = parts(utcOf(e.start.date, e.start.time), tz); return { date: p.date, time: p.time, tz }; })() : e.start;
    let untilOk = (_d: string) => true;
    const u = e.rrule.UNTIL ? readT(e.rrule.UNTIL, {}) : null;
    if (u) {
      const limit = u.time ? utcOf(u.date, u.time) : null;
      untilOk = (d) => (limit === null ? d <= u.date : (s0.time ? zonedMs(d, s0.time, etz) : utcOf(d)) <= limit);
    }
    const ex = new Set(e.exdates.map((t) => keyOf(t.time ? t : t, etz)));
    const last = addDays(to, 1); // a late-evening meeting in another zone can land on our next day
    for (const d of ruleDates(s0.date, e.rrule, last, untilOk)) {
      const inst: T = s0.time ? { date: d, time: s0.time, tz: etz } : { date: d };
      const k = keyOf(inst, etz);
      if (ex.has(k) || overrides.has(e.uid + "|" + k)) continue;
      emit(e, inst, base(e.uid) + "_" + idStamp(inst, etz));
    }
  }
  return { name, rows: rows.sort((x, y) => (x.day + (x.start ?? "")).localeCompare(y.day + (y.start ?? ""))) };
}

/** The calendar a Google private address belongs to, from its path (…/ical/<id>/private-…/basic.ics). */
export function feedCalendar(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" || u.hostname !== "calendar.google.com") return null;
    const m = /^\/calendar\/ical\/([^/]+)\/private-[A-Za-z0-9]+\/basic\.ics$/.exec(u.pathname);
    return m ? decodeURIComponent(m[1]).toLowerCase() : null;
  } catch { return null; }
}

/** Today through six days on, in his time zone. */
/** Five weeks, so "Coming up" can show what's 30 days out (Dec 29; it was a week). */
const CAL_DAYS = 34;
export function calDays(now = Date.now(), tz = "America/Los_Angeles"): { from: string; to: string } {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" });
  const from = f.format(new Date(now));
  return { from, to: new Date(Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8, 10) + CAL_DAYS)).toISOString().slice(0, 10) };
}

