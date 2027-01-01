/* The fake month (Jan 1, 2027: the money audit). A made-up family's bank from Dec 29 to Feb 3, lived a day at a time the way he
   would: the bank checks in overnight, he opens Perch at 6:30, sorts a few at 8:30 in the evening, says "paid" once. Every morning
   Perch's numbers are held against the right answers, which come from tests/fixtures/fake-month.py (separate code, worked out from
   plain definitions, sharing nothing with Perch). And every alert that would have buzzed his phone is checked: on time, once, and
   never for a bill that's paid. */
import "fake-indexeddb/auto";
import { beforeAll, describe, expect, it, vi } from "vitest";
import month from "./fixtures/fake-month.json";

const ENV = vi.hoisted(() => {
  const g = globalThis as unknown as Record<string, unknown>, env = (g.process as { env: Record<string, string | undefined> }).env, ls = new Map<string, string>();
  env.TZ = "America/Los_Angeles";
  g.localStorage = { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => void ls.set(k, v), removeItem: (k: string) => void ls.delete(k) };
  return env;
});
vi.mock("../src/lib/supabase", () => ({ CLOUD: true, configured: true, ALLOWED_EMAIL: "", supabase: { auth: { getSession: async () => ({ data: { session: { access_token: "t", user: { id: "u" } } } }) } } }));

import { db, type BudgetRow } from "../src/lib/db";
import * as B from "../src/lib/budget";
import { everydayRows } from "../src/lib/budget-rows";
import { syncBank } from "../src/lib/bank";
import { syncBills } from "../src/lib/bill-buzz";
import { setPushPrefs } from "../src/lib/push";
import { setFocus } from "../src/lib/focus";
import { lookAhead } from "../src/lib/low";
import { kitOf, numbersOf } from "../src/lib/sheet-board";
import { fromRows } from "../src/lib/budget-rows";
import { storeKeyFor } from "../src/lib/money-core.js";

interface Line { id: string; date: string; amount: number; store: string; hint: string; pending: boolean; was: string | null; seen: string; gone: string | null; cat: string | null; how: string | null; split: { cat: string; amount: number }[] | null }
interface Bucket { planned: number; avail: number; spent: number; left: number }
interface Answer { bank: number; month: { buckets: Record<string, Bucket>; income: number; planned: number; to_budget: number; to_sort: number; left_to_spend: number }; bills: { id: string; name: string; amount: number; date: string; paid: string | null }[]; next: string; coming: number; owed: number; aside: number; hold: number; live: number; walk: [string, number][]; due_today: string[]; late: string[] }
const M = month as unknown as { budget: BudgetRow[]; rules: Record<string, string>; txns: Line[]; marks: { bill: string; due: string; said: string }[]; answers: Record<string, Answer>; alerts: string[] };
const DAYS = Object.keys(M.answers).sort(), START = "2026-12", r2 = (n: number) => Math.round(n * 100) / 100;
const clock = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00`).getTime();

/* ---- the helper on Cloudflare, standing in ---- */
let feed: Record<string, unknown>[] = [], status: Record<string, unknown> = {};
let planned: { id: string; at: number; title: string; body?: string }[] = [];
const ok = (v: unknown) => new Response(JSON.stringify({ ok: true, ...(v as object) }), { status: 200 });
vi.stubGlobal("fetch", async (url: string, init?: { body?: string }) => {
  const body = init?.body ? (JSON.parse(init.body) as Record<string, never>) : ({} as Record<string, never>);
  if (url.endsWith("/bank/changes")) { const rows = feed.filter((r) => (r.seq as number) > Number(body.since ?? 0)); return ok({ rows, seq: rows.length ? rows[rows.length - 1].seq : body.since, more: false }); }
  if (url.endsWith("/bank/status")) return ok(status);
  if (url.endsWith("/push/schedule")) { const { items, replace } = body as unknown as { items: typeof planned; replace?: string }; planned = planned.filter((i) => !(replace && i.id.startsWith(replace))).concat(items); return ok({ count: planned.length }); }
  if (url.endsWith("/push/cancel")) { const { prefix } = body as unknown as { prefix?: string }; planned = planned.filter((i) => !(prefix && i.id.startsWith(prefix))); return ok({}); }
  return ok({});
});

export interface Snap { day: string; rows: Record<string, Bucket>; toSpend: number; toBudget: number; toSort: number; next: string; live: number; walk: [string, number][]; bills: Record<string, boolean>; dueToday: string[]; sheet: { rows: Record<string, Bucket>; toSpend: number; live: number; paid: Record<string, boolean>; toSort: number } }
const seen: Record<string, Snap> = {}, fired: string[] = [], firedFull: string[] = [];
const dump: Record<string, unknown> = {};

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  await db.budget.bulkPut([...M.budget, ...Object.entries(M.rules).map(([store, cat]) => { const key = storeKeyFor({ merchant: store, name: store.toUpperCase() })!; return { id: "label:" + key, kind: "label" as const, key, categoryId: cat, updated_at: "2026-10-01T00:00:00Z" }; }),
    ...M.txns.filter((t) => t.how && t.how !== "rule" && t.how < DAYS[0]).map((t) => ({ id: "sort:" + t.id, kind: "sort" as const, txn: t.id, categoryId: t.cat!, updated_at: "2026-10-01T00:00:00Z" }))]); // what he had placed before the story begins
  setFocus({ money: true, bills: true }); setPushPrefs({ on: true });
  let seq = 0;
  const raw = (t: Line, o = {}) => ({ id: t.id, item_id: "i", account_id: "joint", date: t.date, amount: t.amount, name: t.store.toUpperCase(), merchant: t.store, pending: t.pending ? 1 : 0, pending_id: t.was ?? "", hint: t.hint, removed: 0, seq: ++seq, ...o });
  const ring = (to: number) => { const now = Date.now(); for (const i of planned.filter((x) => x.at > now && x.at <= to).sort((a, b) => a.at - b.at)) { const d = new Date(i.at), two = (n: number) => String(n).padStart(2, "0"); const when = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`, m = /^bill:(.+):(\d{4}-\d\d-\d\d):(pre|day)$/.exec(i.id); if (m && m[1] !== "low") fired.push(`${when} ${m[1]} ${m[2]} ${m[3]}`); firedFull.push(`${when} ${i.title} · ${i.body}`); } planned = planned.filter((x) => x.at > to); };
  for (const [n, day] of DAYS.entries()) {
    const a = M.answers[day];
    // Overnight the bank checks in; at 6:30 he opens Perch.
    for (const t of M.txns) { if (n === 0 ? t.seen <= day : t.seen === day) feed.push(raw(t)); if (n === 0 ? t.gone && t.gone <= day : t.gone === day) feed.push(raw(t, { removed: 1 })); }
    vi.setSystemTime(clock(day, "06:30")); const now = Date.now(), pendingOut = r2(M.txns.filter((t) => t.pending && t.seen <= day && !(t.gone && t.gone <= day)).reduce((s, t) => s + t.amount, 0));
    status = { ok: true, keys_sandbox: false, keys_production: true, items: [{ item_id: "i", env: "production", inst_name: "ICCU", status: "ok", error: "", update_status: "", last_sync: now, bank_at: now }], accounts: [{ account_id: "joint", item_id: "i", name: "Joint Checking", mask: "1", type: "depository", subtype: "checking", current: r2(a.bank - pendingOut), available: a.bank, updated: now }], count: 1, newest: day, seq, prod_used: 1, prod_limit: 10, last_run: now };
    if (!(await db.bank.get("status"))) await db.bank.put({ key: "status", data: status, updated_at: new Date(now).toISOString() });
    await syncBank(); await syncBills();
    seen[day] = await look(day, now);
    if (ENV.SNAPS) dump[day] = Object.fromEntries(await Promise.all((["budget", "txns", "bank", "money"] as const).map(async (t) => [t, await db.table(t).toArray()])));
    ring(clock(day, "20:30"));
    // The evening: he places what asks, and once he says "paid".
    vi.setSystemTime(clock(day, "20:30"));
    for (const t of M.txns.filter((x) => x.how === day && x.seen <= day && !x.was)) { const p = (await db.txns.get(t.id))!; if (t.split) await B.splitPurchase(p, t.split); else await B.sortPurchase(p, t.cat!); }
    for (const k of M.marks.filter((x) => x.said === day)) await B.markBillPaid({ id: k.bill, amount: a.bills.find((b) => b.id === k.bill)!.amount, date: k.due }, day);
    await syncBills(); ring(clock(DAYS[n + 1] ?? "2027-02-04", "06:30"));
  }
  if (ENV.SNAPS) { const fs = (await import(/* @vite-ignore */ ["node", "fs"].join(":"))) as { writeFileSync(f: string, s: string): void }; fs.writeFileSync(ENV.SNAPS, JSON.stringify(dump)); } // for the screens (tests/e2e/fake-month.e2e.cjs)
  vi.useRealTimers();
}, 120_000);

/** What Perch says this morning. */
async function look(day: string, now: number): Promise<Snap> {
  const m = (await B.moneyNow(day))!, s = (await db.money.get("summary"))!.data, line = (r: { planned: number; avail: number; spent: number; left: number }): Bucket => ({ planned: r.planned, avail: r.avail, spent: r.spent, left: r.left });
  const bills = (await db.budget.where("kind").equals("bill").toArray()).filter((b) => !b.deleted_at), dueNow = await B.dueBills(day, 14, 31);
  const rows = await db.budget.toArray(), st = status as never as Parameters<typeof fromRows>[1], txns = await db.txns.toArray(), kit = kitOf(rows, fromRows(rows, st, now), txns, day), N = numbersOf(kit, txns, st as never, day, now)!;
  return { day, rows: Object.fromEntries(m.rows.map((r) => [r.key, line(r)])), toSpend: r2(everydayRows({ rows: m.rows } as never, bills as never).reduce((a, r) => a + r.left, 0)), toBudget: s.to_budget!, toSort: N.toSort.n, next: m.pp!.next.start, live: m.pp!.live,
    walk: lookAhead(m.pp!, day, 0)!.days.map((d) => [d.date, d.balance]), bills: Object.fromEntries(dueNow.map((b) => [`${b.id} ${b.date}`, b.paid])), dueToday: s.due_today.map((b) => b.name).sort(),
    sheet: { rows: Object.fromEntries(N.bm.rows.map((r) => [r.key, line(r)])), toSpend: N.toSpend, live: N.pp!.live, paid: Object.fromEntries(N.bills.filter((b) => b.kind === "bill").map((b) => [`${b.id} ${b.date}`, b.paid])), toSort: N.toSort.n } };
}
/** Every morning that disagrees, in words. */
const wrong = (f: (s: Snap, a: Answer) => string[]) => DAYS.flatMap((d) => f(seen[d], M.answers[d]).map((x) => `${d.slice(5)}  ${x}`));
const near = (a: number, b: number) => Math.abs(a - b) < 0.006, usd = (n: number) => n.toFixed(2);
const inView = (a: Answer, d: string) => a.bills.filter((b) => b.date >= START + "-01" && b.date >= new Date(Date.parse(d + "T12:00:00Z") - 31 * 864e5).toISOString().slice(0, 10) && b.date <= new Date(Date.parse(d + "T12:00:00Z") + 14 * 864e5).toISOString().slice(0, 10));

describe("a month with known answers", () => {
  it("every bucket, every morning: planned, spent, left", () => { expect(wrong((s, a) => Object.entries(a.month.buckets).flatMap(([k, b]) => { const r = s.rows[k] ?? { planned: 0, avail: 0, spent: 0, left: 0 }; return (["planned", "avail", "spent", "left"] as const).filter((f) => !near(r[f], b[f])).map((f) => `${k} ${f}: says ${usd(r[f])}, is ${usd(b[f])}`); }))).toEqual([]); });
  it("left to spend", () => { expect(wrong((s, a) => (near(s.toSpend, a.month.left_to_spend) ? [] : [`says ${usd(s.toSpend)}, is ${usd(a.month.left_to_spend)}`]))).toEqual([]); });
  it("left to budget (what comes in, less what's planned)", () => { expect(wrong((s, a) => (near(s.toBudget, a.month.to_budget) ? [] : [`says ${usd(s.toBudget)}, is ${usd(a.month.to_budget)}`]))).toEqual([]); });
  it("how many wait to be sorted", () => { expect(wrong((s, a) => (s.toSort === a.month.to_sort ? [] : [`says ${s.toSort}, is ${a.month.to_sort}`]))).toEqual([]); });
  it("which bills are paid", () => { expect(wrong((s, a) => inView(a, s.day).filter((b) => s.bills[`${b.id} ${b.date}`] !== !!b.paid).map((b) => `${b.name} due ${b.date.slice(5)}: says ${s.bills[`${b.id} ${b.date}`] === undefined ? "nothing" : s.bills[`${b.id} ${b.date}`] ? "paid" : "not paid"}, is ${b.paid ? "paid" : "not paid"}`))).toEqual([]); });
  it("the number to live on, and until when", () => { expect(wrong((s, a) => (near(s.live, a.live) && s.next === a.next ? [] : [`says ${usd(s.live)} till ${s.next.slice(5)}, is ${usd(a.live)} till ${a.next.slice(5)}`]))).toEqual([]); });
  it("the days ahead (what the low-balance warning walks)", () => { expect(wrong((s, a) => { const bad = a.walk.filter(([d, b]) => { const x = s.walk.find(([y]) => y === d); return x && !near(x[1], b); }); return bad.length ? [`${bad.length} days off, first ${bad[0][0].slice(5)}: says ${usd(s.walk.find(([y]) => y === bad[0][0])![1])}, is ${usd(bad[0][1])}`] : []; })).toEqual([]); });
  it("what to pay today", () => { expect(wrong((s, a) => (s.dueToday.join() === a.due_today.join() ? [] : [`says [${s.dueToday}], is [${a.due_today}]`]))).toEqual([]); });
  it("Abby's sheet says the same as the phone, and both are right", () => { expect(wrong((s, a) => [...(near(s.sheet.live, a.live) ? [] : [`live: says ${usd(s.sheet.live)}, is ${usd(a.live)}`]), ...(near(s.sheet.toSpend, a.month.left_to_spend) ? [] : [`left to spend: says ${usd(s.sheet.toSpend)}, is ${usd(a.month.left_to_spend)}`]),
    ...(s.sheet.toSort === a.month.to_sort ? [] : [`to sort: says ${s.sheet.toSort}, is ${a.month.to_sort}`]), ...Object.entries(a.month.buckets).filter(([k, b]) => !near(s.sheet.rows[k]?.left ?? 0, b.left)).map(([k, b]) => `${k} left: says ${usd(s.sheet.rows[k]?.left ?? 0)}, is ${usd(b.left)}`),
    ...a.bills.filter((b) => b.date.slice(0, 7) === s.day.slice(0, 7) && s.sheet.paid[`${b.id} ${b.date}`] !== (b.paid === "bank" || b.paid === "said")).map((b) => `${b.name} ${b.date.slice(5)}: says ${s.sheet.paid[`${b.id} ${b.date}`] ? "paid" : "not paid"}, is ${b.paid ?? "not paid"}`)])).toEqual([]); });
  it("every alert: on time, once, and never for a paid bill", () => { const miss = M.alerts.filter((x) => !fired.includes(x)), extra = fired.filter((x) => !M.alerts.includes(x)), twice = fired.filter((x, i) => fired.indexOf(x) !== i); expect({ missed: miss, shouldNotHave: extra, twice }).toEqual({ missed: [], shouldNotHave: [], twice: [] }); });
});
