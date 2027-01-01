/* Abby's sheet, laid out (Dec 31): what goes in which cell, how it looks, and the graphs. The script inside the Google Sheet only
   draws what this says, so the sheet can change without anyone pasting a script again. Pure, for tests.
   Colors: blue is what's left, gray is what's spent, amber is over. Over is always said in words too. */
import { SKIP, type Numbers } from "./sheet-board";

/** A question she typed on the sheet, and his answer. `k` is the line it's about: "b:groceries", "i:<bill>|<date>", "t:<purchase>", "any". */
export interface Ask { id: string; k: string; label: string; q: string; at: number; a?: string | null; a_at?: number | null }
/** How the sheet is doing, for the phone. at: its last look (0: it hasn't yet). err: the last trouble it had. */
export interface SheetInfo { on: boolean; at: number; err: string; purchases: boolean; kit: boolean; asks: Ask[] }
/** {f} is a formula Perch wrote. Everything else is plain text or a number, and is never run. */
export type Cell = string | number | null | { f: string };
export interface Look { size?: number; bold?: boolean; color?: string; bg?: string; h?: number }
export interface Tab {
  name: string; hidden?: boolean; freeze?: [number, number]; widths: number[];
  rows: { look: string; cells: Cell[]; key?: string; label?: string }[]; // key: what a question on this row is about
  align?: string[]; format?: (string | null)[]; ask?: number; // ask: the column (from 1) she types in; his answer is the next one
}
/** opt: the graph's settings, by Google's own dotted names. range: its cells on the `data` tab (row, column, rows, columns). */
export interface Chart { type: "BAR" | "LINE" | "COLUMN"; stacked?: boolean; range: [number, number, number, number]; row: number; w: number; h: number; opt: Record<string, string | number | boolean | (string | number)[]> }
export interface Board { v: 1; font: string; looks: Record<string, Look>; askBg: string; tabs: Tab[]; data: string; charts: Chart[] }

const INK = "#161D2E", INK2 = "#48506A", INK3 = "#626B84", BLUE = "#2F5BFF", GRAY = "#C3CBDB", AMBER = "#C87A00";
export const LOOKS: Record<string, Look> = {
  title: { size: 22, bold: true, color: INK, h: 40 }, big: { size: 15, bold: true, color: BLUE, h: 30 }, sub: { size: 11, color: INK2, h: 24 }, note: { size: 10, color: INK3, h: 22 }, gap: { size: 6, h: 12 },
  head: { size: 10, bold: true, color: INK3, h: 28 }, group: { size: 10, bold: true, color: INK2, bg: "#F1F4FA", h: 26 }, row: { size: 11, color: INK, h: 30 }, over: { size: 11, color: INK, bg: "#FFF1D6", h: 30 },
  pay: { size: 11, bold: true, color: BLUE, h: 30 }, quiet: { size: 11, color: INK3, h: 30 }, total: { size: 11, bold: true, color: INK, bg: "#F1F4FA", h: 32 }, data: { size: 10 },
};
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WD = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], TZ = "America/Los_Angeles";
const short = (iso: string) => `${MON[+iso.slice(5, 7) - 1]} ${+iso.slice(8, 10)}`, monthName = (m: string) => MONTHS[+m.slice(5, 7) - 1];
const dayName = (iso: string) => `${WD[new Date(iso + "T12:00:00Z").getUTCDay()]}, ${short(iso)}`;
const $ = (n: number) => `$${Math.round(Math.abs(n)).toLocaleString("en-US")}`, cents = (n: number) => `$${Math.abs(n).toFixed(2)}`, r2 = (n: number) => Math.round(n * 100) / 100;
const CLOCK = new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "long", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
export const clock = (now: number) => CLOCK.format(now).replace(/\u202f/g, " ").replace(/ at /, ", ");
/** What's left, for a column of whole dollars: a few cents either way is nothing ("$0", never "$0 over"). */
const flat = (n: number) => (Math.abs(n) < 0.5 ? 0 : r2(n));
const LEFT = '"$"#,##0;"$"#,##0" over";"$"0', MONEY = '"$"#,##0;"-$"#,##0;"$"0', EXACT = '"$"#,##0.00;"+$"#,##0.00';
/** Words as they are, on one line. */
export const clean = (s: unknown, max = 500): string => String(s ?? "").replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2060\ufeff]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max).trim();
/** Bank text and what she types are only ever text: a store called "=IMPORTXML(…)" stays a name (an invisible space goes in front, so
    no spreadsheet ever reads it as a formula). */
export const plain = (s: unknown, max = 160): string => { const t = clean(s, max); return /^[=+\-@'"]/.test(t) ? "\u200b" + t : t; };
const store = (p: { merchant: string; name: string }) => (p.merchant || p.name || "Purchase").trim();

/** The bar in a cell: what's left in blue, what's gone in gray. Over: what was planned in gray, what went past it in amber. */
const strip = (a: number, b: number, c1: string, c2: string): Cell => ({ f: `=SPARKLINE({${r2(a)},${r2(b)}},{"charttype","bar";"max",${r2(a + b)};"color1","${c1}";"color2","${c2}"})` });
const bar = (left: number, avail: number): Cell => (left < -0.004 ? strip(Math.max(0, avail), -left, GRAY, AMBER) : avail > 0 && left > 0 ? strip(left, Math.max(0, avail - left), BLUE, GRAY) : null);

export function boardOf(n: Numbers | null, asks: Ask[], o: { now: number; purchases?: boolean }): Board {
  const board: Board = { v: 1, font: "Inter", looks: LOOKS, askBg: "#EAF0FF", tabs: [], data: "For the graphs", charts: [] };
  const said = new Map(asks.map((a) => [a.k, a])), used = new Set<string>();
  const talk = (k: string): Cell[] => { const a = said.get(k); if (a) used.add(k); return a ? [plain(a.q, 500), a.a ? plain(a.a, 500) : "Anthony has it."] : ["", ""]; };
  if (!n) {
    board.tabs.push({ name: "Buckets", widths: [420], rows: [{ look: "title", cells: ["Our buckets"] }, { look: "sub", cells: ["Nothing here yet. It fills in when a month is started in Perch, under Money."] }, { look: "note", cells: [`Checked ${clock(o.now)}.`] }] });
    return board;
  }
  const shown = n.bm.rows.filter((r) => r.planned >= 0.5 || r.avail >= 0.5 || Math.abs(r.spent) > 0.004), W = 7;
  const wide = (look: string, text: string) => ({ look, cells: [text, ...Array.from({ length: W - 1 }, () => "")] as Cell[] });

  /* ---- Buckets ---- */
  const rows: Tab["rows"] = [wide("title", `${monthName(n.month)} ${n.month.slice(0, 4)}`)], prev = MON[(+n.month.slice(5, 7) + 10) % 12];
  if (!n.begun) rows.push(wide("big", "The plan"), wide("sub", `${monthName(n.month)} hasn't started yet. ${$(n.bm.income.total)} coming in, ${$(n.bm.planned)} planned.`));
  else {
    rows.push(wide("big", n.toSpend < -0.5 ? `${$(n.toSpend)} over for the month` : `${$(n.toSpend)} left to spend this month`));
    if (n.pp) rows.push(wide("sub", n.pp.live < -0.5 ? `The bank comes up ${$(n.pp.live)} short before payday, ${dayName(n.pp.next.start)}.` : `The bank has ${$(Math.max(0, n.pp.live))} to last until payday, ${dayName(n.pp.next.start)}, after bills.`));
  }
  const stale = n.bankAt == null || o.now - n.bankAt > 36 * 3600e3;
  rows.push(wide("note", `Updated ${clock(o.now)}.${stale ? ` The bank last checked in ${n.bankAt ? clock(n.bankAt) : "before this"}, so this may be behind.` : ""}`));
  if (n.toSort.n) rows.push(wide("note", `${n.toSort.n} ${n.toSort.n === 1 ? "purchase" : "purchases"} (${$(n.toSort.sum)}) not in a bucket yet.`));
  rows.push(wide("note", "A question? Type it in the blue column. Anthony gets it on his phone."), wide("gap", ""));
  const top = rows.length + 1;
  rows.push({ look: "head", cells: ["Bucket", "Left", "", "Planned", "Spent", "Ask Anthony", "Answer"] });
  for (const g of [...new Set(shown.map((r) => r.group))]) {
    rows.push(wide("group", n.groups.get(g) ?? "Other"));
    for (const r of shown.filter((x) => x.group === g)) {
      const waited = r2(r.avail - r.planned), due = r.bills.find((b) => !b.paid), over = r.left < -0.5, key = "b:" + r.key;
      const how: Cell = over ? bar(r.left, r.avail) : r.bills.length ? (due ? (n.begun && due.date < n.day ? "not seen paid yet" : `due ${short(due.date)}`) : "paid ✓") : bar(r.left, r.avail);
      rows.push({ look: over ? "over" : r.bills.length && !due ? "quiet" : "row", key, label: r.name, cells: [plain(r.name) + (waited > 0.5 ? ` (+${$(waited)} from ${prev})` : ""), flat(r.left), how, r2(r.avail), r2(r.spent), ...talk(key)] });
    }
  }
  const sum = (f: (r: (typeof shown)[number]) => number) => r2(shown.reduce((a, r) => a + f(r), 0));
  rows.push({ look: "total", cells: ["All buckets", flat(sum((r) => r.left)), "", sum((r) => r.avail), sum((r) => r.spent), "", ""] }, wide("gap", ""), { look: "row", key: "any", label: "Something else", cells: ["Something else?", "", "", "", "", ...talk("any")] });
  const buckets: Tab = { name: "Buckets", freeze: [top, 1], widths: [230, 90, 130, 90, 90, 250, 250], rows, align: ["left", "right", "left", "right", "right", "left", "left"], format: [null, LEFT, null, MONEY, MONEY, null, null], ask: 6 };

  /* ---- Bills ---- */
  const bills: Tab = { name: "Bills", freeze: [3, 0], widths: [80, 230, 90, 150, 250, 250], align: ["left", "left", "right", "left", "left", "left"], format: [null, null, '"$"#,##0;"+$"#,##0', null, null, null], ask: 5, rows: [
    { look: "title", cells: [`${monthName(n.month)}'s bills`, "", "", "", "", ""] }, { look: "gap", cells: ["", "", "", "", "", ""] }, { look: "head", cells: ["Day", "Bill", "Amount", "", "Ask Anthony", "Answer"] },
    ...n.bills.map((b) => { const key = `i:${b.id}|${b.date}`; return b.kind === "pay" ? { look: "pay", cells: [short(b.date), "Payday", -r2(b.amount), "", "", ""] as Cell[] }
      : { look: b.paid ? "quiet" : "row", key, label: `${b.name}, ${short(b.date)}`, cells: [short(b.date), plain(b.name), r2(b.amount), b.paid ? "paid ✓" : n.begun && b.date < n.day ? "not seen paid yet" : "to come", ...talk(key)] }; }),
  ] };
  const owed = n.bills.filter((b) => b.kind === "bill"); bills.rows.push({ look: "total", cells: ["", `${owed.filter((b) => b.paid).length} of ${owed.length} paid`, r2(owed.reduce((a, b) => a + b.amount, 0)), "", "", ""] });

  /* ---- Purchases ---- */
  const list = o.purchases === false ? [] : n.purchases.slice(0, 250), buys: Tab = { name: "Purchases", freeze: [3, 0], widths: [80, 260, 100, 180, 250, 250], align: ["left", "left", "right", "left", "left", "left"], format: [null, null, EXACT, null, null, null], ask: 5, rows: [
    { look: "title", cells: [`${monthName(n.month)}'s purchases`, "", "", "", "", ""] }, { look: "gap", cells: ["", "", "", "", "", ""] }, { look: "head", cells: ["Day", "Store", "Amount", "Bucket", "Ask Anthony", "Answer"] },
    ...list.map((p) => { const key = "t:" + p.id, name = store(p); return { look: p.cat === SKIP ? "quiet" : "row", key, label: `${name.slice(0, 40)}, ${short(p.date)}, ${cents(p.amount)}`,
      cells: [short(p.date), plain(name, 60) + (p.txn ? ` (part of ${cents(p.of ?? p.amount)})` : "") + (p.pending ? " (pending)" : ""), -r2(p.amount), p.cat === SKIP ? "not spending" : p.cat ? plain(n.names.get(p.cat) ?? "") : "not sorted yet", ...talk(key)] as Cell[] }; }),
    ...(list.length ? [] : [{ look: "note", cells: ["", "Nothing yet.", "", "", "", ""] as Cell[] }]),
  ] };

  /* ---- What the graphs are drawn from ---- */
  const day = n.burn, ranked = shown.filter((r) => n.keys.has(r.key)).sort((a, b) => b.avail - a.avail || (a.name < b.name ? -1 : 1)).slice(0, 24), months = n.months, high = Math.max(ranked.length, day.length, months.length) + 1;
  const blank = (k: number): Cell[] => Array.from({ length: k }, () => "");
  const left = (r: { avail: number; left: number; spent: number }): Cell[] => [r2(Math.max(0, r.left)), r2(Math.max(0, Math.min(r.spent, r.avail))), r2(Math.max(0, -r.left))];
  const A: Cell[][] = [["Bucket", "Left", "Spent", "Over"], ...ranked.map((r) => [plain(r.name, 40), ...left(r)])];
  const B: Cell[][] = [["Day", "Left to spend", "An even pace"], ...day.map((x) => [x.d, x.left, x.pace] as Cell[])];
  const C: Cell[][] = [["Month", "Spent", "Left", "Over"], ...months.map((m) => [monthName(m.month), r2(Math.min(m.spent, m.planned)), r2(Math.max(0, m.planned - m.spent)), r2(Math.max(0, m.spent - m.planned))] as Cell[])];
  const data: Tab = { name: board.data, hidden: true, widths: [160, 80, 80, 80, 20, 60, 100, 100, 20, 100, 80, 80, 80], rows: Array.from({ length: high }, (_, i) => ({ look: "data", cells: [...(A[i] ?? blank(4)), "", ...(B[i] ?? blank(3)), "", ...(C[i] ?? blank(4))] })) };

  /* ---- Graphs ---- */
  const base = (t: string): Chart["opt"] => ({ title: t, "titleTextStyle.color": INK, "titleTextStyle.fontSize": 16, "titleTextStyle.bold": true, "legend.position": "top", "legend.textStyle.color": INK2, "legend.textStyle.fontSize": 11, useFirstColumnAsDomain: true });
  const axis = (a: "hAxis" | "vAxis", money: boolean): Chart["opt"] => ({ [`${a}.textStyle.color`]: INK2, [`${a}.textStyle.fontSize`]: 11, [`${a}.gridlines.color`]: money ? "#E8EDF7" : "#FFFFFF", ...(money ? { [`${a}.format`]: "$#,##0" } : {}) });
  let at = 3; const put = (c: Omit<Chart, "row" | "w">) => { board.charts.push({ row: at, w: 640, ...c }); at += Math.ceil(c.h / 21) + 2; };
  if (ranked.length) put({ type: "BAR", stacked: true, range: [1, 1, A.length, 4], h: Math.max(260, 110 + ranked.length * 30), opt: { ...base("What's left in each bucket"), colors: [BLUE, GRAY, AMBER], "bar.groupWidth": "62%", ...axis("hAxis", true), ...axis("vAxis", false) } });
  if (day.length) put({ type: "LINE", range: [1, 6, B.length, 3], h: 340, opt: { ...base("Left to spend, day by day"), colors: [BLUE, "#8A94AC"], "series.0.lineWidth": 3, "series.1.lineWidth": 2, "series.1.lineDashStyle": [6, 4], interpolateNulls: false, ...axis("vAxis", true), ...axis("hAxis", false) } });
  if (months.length > 1) put({ type: "COLUMN", stacked: true, range: [1, 10, C.length, 4], h: 340, opt: { ...base("Month by month"), colors: [GRAY, BLUE, AMBER], ...axis("vAxis", true), ...axis("hAxis", false) } });
  const graphs: Tab = { name: "Graphs", widths: [680], rows: [{ look: "title", cells: [`${monthName(n.month)} in pictures`] }, { look: "note", cells: [!board.charts.length ? "Graphs start with the month." : day.length ? "Blue is what's left. Above the dashed line, you're ahead of an even pace." : "Blue is what's left."] }] };

  // A question about something that isn't on the sheet any more (last month's purchase) stays readable, at the bottom.
  const old = asks.filter((a) => !used.has(a.k));
  if (old.length) rows.push(wide("gap", ""), wide("group", "Earlier questions"), ...old.map((a) => ({ look: "row", key: a.k, label: a.label, cells: [plain(a.label, 80), "", "", "", "", plain(a.q, 500), a.a ? plain(a.a, 500) : "Anthony has it."] as Cell[] })));
  rows.push(wide("gap", ""), wide("note", "Want your own notes or math? Add a tab. Perch leaves it alone."));
  board.tabs = [buckets, graphs, bills, ...(o.purchases === false ? [] : [buys]), data];
  return board;
}
