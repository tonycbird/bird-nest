/* Phase 7: money in Perch. Perch's own budget (envelopes, plans, bills, store rules, his sorts) lives in the
   `budget` table and syncs like everything else; purchases come from the bank (txns). The summary the
   Money screen, the Today circle and the bill blocks read is worked out here and kept in `money` under
   "summary", the same place Bird Budgeting's summary used to land, so every reader keeps working. */
import { useLiveQuery } from "dexie-react-hooks";
import { db, nowISO, uid, type BudgetRow, type Txn } from "./db";
import type { BankStatus } from "./bank";
import { fromRows, sortAll, type Loaded } from "./budget-rows";
import { billDaysInMonth, billLike, billsDue, budgetMonth, keepOf, lateSince, matchHistory, monthBills, monthIncome, nestSummary, paidCheck, payMonth, payPeriod, planOf, SKIP, storeKeyFor, suggestPlan, usualSpend, type Bill, type Part, type Placed, type Setup } from "./money-core.js";
import { today } from "./time";
import { everyday, lookAhead } from "./low";
import { subsOf, wentUp, type Sub } from "./subs";
import { weekMoney, type WeekMoney } from "./week-money";
import { MONTHS } from "./money-words";
import type { BucketAct } from "./bucket-words";

export { SKIP };
export { balanceOf, budgetAccounts } from "./budget-rows";

/** The setup rides the money door gzipped (setup_gz) so it fits; older payloads carry it plain. */
export async function unpackSetup(data: { setup?: unknown; setup_gz?: unknown } | undefined | null): Promise<Setup | null> {
  if (!data) return null;
  if (data.setup && typeof data.setup === "object") return data.setup as Setup;
  if (typeof data.setup_gz !== "string" || !data.setup_gz) return null;
  try {
    const bin = Uint8Array.from(atob(data.setup_gz), (c) => c.charCodeAt(0));
    const text = await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
    return JSON.parse(text) as Setup;
  } catch { return null; }
}

/** Bird Budgeting's envelopes, plans, bills, store rules, paid marks and sorting history become Perch's.
    The first setup moves everything in. A newer setup (v2) on a phone that took an older one (v1, Oct 29)
    upgrades it in place: it adds what v1 didn't carry (keywords, targets, marks, history, mixed stores),
    takes Anthony's bill decisions, and keeps everything he has changed since (plans, his sorts, his store
    rules). Anything older or the same is ignored: after that, Perch owns it. */
export async function importSetup(setup: Setup): Promise<boolean> {
  if (!setup || (setup.v !== 1 && setup.v !== 2) || !Array.isArray(setup.envelopes) || !setup.envelopes.length) return false;
  const prefs = await db.budget.get("prefs");
  const had = await db.budget.where("kind").equals("envelope").count();
  if (had && (prefs?.setup_v ?? 1) >= setup.v) return false;
  const at = nowISO();
  const env = (e: Setup["envelopes"][number]) => ({ keywords: e.keywords ?? [], target: e.target ?? null, priority: e.priority ?? "", rollover: !!e.rollover });
  const rows: BudgetRow[] = [];
  if (!had) {
    rows.push(
      ...setup.envelopes.map((e) => ({ id: "env:" + e.key, kind: "envelope" as const, key: e.key, name: e.name, group: e.group, order: e.order, archived: e.archived, ...env(e), updated_at: at })),
      ...setup.plans.map((p) => ({ id: "plan:" + p.month, kind: "plan" as const, month: p.month, amounts: p.amounts, carry: p.carry ?? {}, updated_at: at })),
      ...setup.bills.map(({ id, ...b }) => ({ ...b, id: "bill:" + id, kind: "bill" as const, updated_at: at })),
      ...setup.labels.map((l) => ({ id: "label:" + l.key, kind: "label" as const, key: l.key, categoryId: l.categoryId, updated_at: at })),
    );
  } else {
    // Upgrade: envelopes gain their extras; bills are replaced (there's no bill editing yet, so nothing of his is lost);
    // store rules and plans he may have touched are left as they are, and only missing rules are added.
    const old = new Map((await db.budget.where("kind").anyOf("envelope", "bill", "label").toArray()).map((r) => [r.id, r]));
    for (const e of setup.envelopes) {
      const r = old.get("env:" + e.key);
      rows.push(r ? { ...r, ...env(e), updated_at: at } : { id: "env:" + e.key, kind: "envelope", key: e.key, name: e.name, group: e.group, order: e.order, archived: e.archived, ...env(e), updated_at: at });
    }
    const billIds = new Set(setup.bills.map((b) => "bill:" + b.id));
    rows.push(...setup.bills.map(({ id, ...b }) => ({ ...b, id: "bill:" + id, kind: "bill" as const, updated_at: at })));
    for (const r of old.values()) if (r.kind === "bill" && !billIds.has(r.id) && !r.deleted_at) rows.push({ ...r, deleted_at: at, updated_at: at });
    for (const l of setup.labels) if (!old.has("label:" + l.key)) rows.push({ id: "label:" + l.key, kind: "label", key: l.key, categoryId: l.categoryId, updated_at: at });
  }
  for (const m of setup.marks ?? []) {
    const id = `mark:${m.billId}_${m.month}`;
    if (!had || !(await db.budget.get(id))) rows.push({ id, kind: "mark", billId: m.billId, month: m.month, amount: m.amount, date: m.date, updated_at: at });
  }
  if (setup.history?.length) rows.push({ id: "history", kind: "history", entries: setup.history, updated_at: at });
  rows.push({ ...(prefs ?? {}), id: "prefs", kind: "prefs", setup_made: setup.made, setup_v: setup.v, groups: setup.groups, mixed: setup.mixed ?? prefs?.mixed ?? {}, updated_at: at });
  await db.budget.bulkPut(rows);
  return true;
}

async function load(): Promise<Loaded> {
  const [rows, status] = await Promise.all([db.budget.toArray(), db.bank.get("status")]);
  return fromRows(rows, status?.data as BankStatus | undefined);
}

/** Bird Budgeting's sorting lands on the bank's copy: each past purchase that finds its twin (same cents,
    within 3 days) gets the envelope it had there, as his own pick. Runs again as more history arrives;
    a purchase he has ever sorted himself (even undone) is never touched. */
async function applyHistory(d: Loaded, txns: Txn[]): Promise<number> {
  if (!d.history.length) return 0;
  const mine = txns.filter((t) => d.budgetIds.has(t.account_id));
  const { pairs } = matchHistory(d.history, mine);
  const keys = new Set(d.envelopes.map((e) => e.key));
  const want = pairs.filter((p) => p.cat && keys.has(p.cat));
  if (!want.length) return 0;
  const had = await db.budget.bulkGet(want.map((p) => "sort:" + p.txn));
  const at = nowISO();
  const add: BudgetRow[] = want.filter((_, i) => !had[i]).map((p) => ({ id: "sort:" + p.txn, kind: "sort", txn: p.txn, categoryId: p.cat, from: "bird", updated_at: at }));
  if (add.length) await db.budget.bulkPut(add);
  return add.length;
}

/** A new month starts on the suggested plan (bills, his usual spending, the paychecks that pay for it),
    written down so it's his to change. Only once there's a full month of the bank's history to go on. */
async function startMonthPlan(d: Loaded, txns: Txn[], day: string): Promise<boolean> {
  const month = day.slice(0, 7);
  if (d.plans.some((p) => p.month === month)) return false;
  if ((await db.budget.get("plan:" + month))) return false; // he removed it (deleted row): leave it
  const { ctx, sorted } = sortAll(d, txns);
  if (!sorted.some((t) => t.month < month)) return false;
  // His phone may have begun the month already, with numbers he set. This device's own guess would be newer, and win (Jan 1, 2027:
  // the money audit). Until it has heard from the others the suggestion shows, and nothing is written.
  if (!(await import("./sync")).heardFromOthers()) return false;
  const sg = suggestPlan({ ...d, income: ctx.income }, month, day, sorted);
  await db.budget.put({ id: "plan:" + month, kind: "plan", month, amounts: sg.amounts, carry: {}, mine: sg.mine, from: "suggested", updated_at: nowISO() });
  return true;
}

/** Work the summary out again (after a pull, a sort, a plan change, or a new day). Quiet until there's
    a setup and the bank has purchases on a budget account. */
export async function refreshNestMoney(day = today()): Promise<boolean> {
  let d = await load();
  if (!d.envelopes.length) return false;
  const txns = await db.txns.toArray();
  if (!txns.some((t) => d.budgetIds.has(t.account_id))) return false;
  if (await applyHistory(d, txns)) d = await load();
  if (await startMonthPlan(d, txns, day)) d = await load();
  const s = nestSummary({ ...d, txns, accounts: d.budgetIds }, day);
  await db.money.put({ key: "summary", data: s, updated_at: nowISO() });
  void import("./sheet").then((m) => m.kitSoon()).catch(() => undefined); // Abby's sheet, when it's on
  return true;
}

/** At start: a setup that arrived while an older Perch was running (it kept it with the summary) moves in now. */
export async function startMoney(): Promise<void> {
  const setup = await unpackSetup((await db.money.get("summary"))?.data as never);
  if (setup) await importSetup(setup);
  await refreshNestMoney();
}

/* ---------- what the Money screen needs live ---------- */

/** A purchase with its bucket. One he split is a line per part: `txn` is the purchase itself, `of` its whole amount. */
export type Purchase = Placed<Txn>;
/** The whole purchase behind a line (a part of a split one, or just itself). */
export const wholeOf = (p: Purchase): Purchase => (p.txn ? { ...p, id: p.txn, amount: p.of ?? p.amount, cat: null, how: "you" } : p);
/** One month of the budget, live: the plan (his, or the suggested one), every envelope's plan / spent /
    left, money in, the month's bills, its purchases, his usual month, and the suggestion. */
export function useBudget(month: string = today().slice(0, 7)) {
  return useLiveQuery(async () => {
    const d = await load();
    const day = today();
    const { ctx, sorted } = sortAll(d, await db.txns.toArray());
    const dd = { ...d, income: ctx.income };
    const plan = planOf(month, dd, day, sorted);
    const statusOf = paidCheck(d.bills, sorted, d.marks);
    const purchases: Purchase[] = sorted.filter((t) => t.month === month).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    const bm = budgetMonth(dd, month, day, sorted, plan, statusOf);
    if (d.start && month < d.start) bm.toSort = 0; // before the fresh start: kept, not asked about
    return {
      ...d, month, day, income: ctx.income, plan, purchases, bm,
      billLines: monthBills(d.bills, month, statusOf),
      usual: usualSpend(sorted, day, ctx.income).by,
      suggestion: suggestPlan(dd, month, day, sorted),
      months: [...new Set([...d.plans.map((p) => p.month), day.slice(0, 7)])].sort(), // the months he has a budget for
    };
  }, [month]);
}
export type BudgetView = NonNullable<ReturnType<typeof useBudget>>;

/* ---------- money in the day (Dec 27: "optimize our finances through our daily setting") ---------- */

/** What tonight asks about: purchases the rules couldn't place (since the fresh start, or this month), and any since payday
    that look like a bill still waiting for its payment. Newest first. Plus the last two days' that placed themselves. */
export async function tonight(day: string = today()) {
  const d = await load();
  if (!d.envelopes.length) return null;
  const { ctx, sorted } = sortAll(d, await db.txns.toArray());
  const from = `${d.start ?? day.slice(0, 7)}-01`;
  const waiting = await dueBills(day, 6, 14).then((x) => x.filter((b) => !b.paid || b.looks));
  const billOf = (t: Pick<Txn, "amount" | "date" | "hint">) => waiting.find((b) => billLike(t, b)) ?? null;
  const since = addDaysISO(day, -14);
  const catOf = new Map(d.bills.map((b) => [b.id, b.categoryId]));
  const queue = sorted.filter((t) => !t.cat && t.date <= day && (t.date >= from || (t.date >= since && !!billOf(t)))).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.amount - b.amount))
    .map((t) => ({ ...t, bill: catOf.get(billOf(t)?.id ?? "") || null }));
  const placed = sorted.filter((t) => t.cat && t.cat !== SKIP && t.amount < 0 && t.date >= addDaysISO(day, -1) && t.date <= day && t.date >= from).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.amount - b.amount));
  return { day, queue, placed, start: d.start, envelopes: d.envelopes, groups: d.groups, mixed: d.mixed, purchases: sorted, income: ctx.income };
}
export type Tonight = NonNullable<Awaited<ReturnType<typeof tonight>>>;

/** A fresh start (his January): the budget begins with a month. Its plan is written from his bills and usual spending;
    everything older stays and stops asking to be sorted. Returns undo. */
export async function startFresh(month: string): Promise<() => Promise<void>> {
  const before = await db.budget.bulkGet(["prefs", "plan:" + month]);
  const d = await load(), at = nowISO();
  const { ctx, sorted } = sortAll(d, await db.txns.toArray());
  const sg = suggestPlan({ ...d, income: ctx.income }, month, today(), sorted);
  const [prefs, plan] = before;
  // A plan he has set himself is left alone; one Perch wrote (or none) is written again from today's numbers.
  if (!plan || plan.deleted_at || plan.from === "suggested") await db.budget.put({ id: "plan:" + month, kind: "plan", month, amounts: sg.amounts, carry: {}, from: "suggested", updated_at: at });
  await db.budget.put({ ...(prefs ?? {}), id: "prefs", kind: "prefs", start: month, updated_at: at });
  await refreshNestMoney();
  return async () => {
    const t = nowISO();
    await db.budget.put(prefs ? { ...prefs, updated_at: t } : { id: "prefs", kind: "prefs", updated_at: t });
    await db.budget.put(plan ? { ...plan, updated_at: t } : { id: "plan:" + month, kind: "plan", month, updated_at: t, deleted_at: t });
    await refreshNestMoney();
  };
}
/** The month to begin with: next month in the last week of this one, else this one. */
export function freshMonth(day: string = today()): string {
  const [y, m, dd] = day.split("-").map(Number), last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  if (last - dd > 7) return day.slice(0, 7);
  const n = new Date(Date.UTC(y, m, 1)); return `${n.getUTCFullYear()}-${String(n.getUTCMonth() + 1).padStart(2, "0")}`;
}
/** Older purchases nothing has placed (the last two months): sorting a few makes the first plan truer. */
export function useOlder(on: boolean): Purchase[] | undefined {
  return useLiveQuery(async () => {
    if (!on) return [];
    const d = await load(), day = today();
    return sortAll(d, await db.txns.toArray()).sorted.filter((t) => !t.cat && t.date >= addDaysISO(day, -60) && t.date <= day).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }, [on]);
}
/** What a fresh start would look like for a month (nothing is saved). */
export function useFreshView(month: string) {
  return useLiveQuery(async () => {
    const d = await load(), day = today();
    if (!d.envelopes.length) return null;
    const { ctx, sorted } = sortAll(d, await db.txns.toArray());
    const dd = { ...d, income: ctx.income }, sg = suggestPlan(dd, month, day, sorted), inc = monthIncome(d.bills, month, sorted, ctx.income, day, d.envelopes);
    const sum = (w: (k: string) => boolean) => Math.round(Object.entries(sg.amounts).filter(([k]) => w(k)).reduce((a, [, v]) => a + v, 0) * 100) / 100;
    const extra = sg.to ? sg.amounts[sg.to] ?? 0 : 0;
    const old = sorted.filter((t) => !t.cat && t.date >= addDaysISO(day, -60) && t.date <= day);
    return { month, day, paychecks: inc.paychecks.length, in: inc.total, bills: sum((k) => sg.why[k] === "bill"), everyday: Math.round((sum((k) => sg.why[k] !== "bill") - (sg.to ? extra : 0)) * 100) / 100,
      extra, to: d.envelopes.find((e) => e.key === sg.to)?.name ?? null, over: sg.over, left: sg.left, old: old.length, hasBank: sorted.length > 0 };
  }, [month]);
}

/* ---------- his changes ---------- */

/** Sort one purchase. For a store (not Venmo, a transfer…), remember it so the next one sorts itself. The store's other purchases
    stay in the buckets they're in (Jan 1, 2027: moving one WinCo trip used to take every older one along, last month's too); the
    ones with no bucket yet go by the new rule. Returns undo. */
export async function sortPurchase(t: Pick<Txn, "id" | "merchant" | "name">, categoryId: string, remember = true): Promise<() => Promise<void>> {
  const at = nowISO(), store = remember && categoryId !== SKIP ? storeKeyFor(t) : null, stay: BudgetRow[] = [];
  if (store) {
    const was = await load(), all = (await db.txns.toArray()).filter((x) => x.id !== t.id), place = (d: Loaded) => sortAll(d, all).sorted.filter((x) => !x.txn);
    const now = new Map(place({ ...was, labels: [...was.labels.filter((l) => l.key !== store), { key: store, categoryId }] }).map((x) => [x.id, x.cat]));
    for (const x of place(was)) if (x.cat && x.how !== "you" && now.get(x.id) !== x.cat) stay.push({ id: "sort:" + x.id, kind: "sort", txn: x.id, categoryId: x.cat, from: "rule", updated_at: at });
  }
  const ids = ["sort:" + t.id, ...(store ? ["label:" + store] : []), ...stay.map((x) => x.id)], before = await db.budget.bulkGet(ids);
  await db.budget.bulkPut([{ id: "sort:" + t.id, kind: "sort", txn: t.id, categoryId, updated_at: at }, ...(store ? [{ id: "label:" + store, kind: "label" as const, key: store, categoryId, updated_at: at }] : []), ...stay]);
  await refreshNestMoney();
  return () => putBack(ids, before);
}

/** Split one purchase: so much to each bucket (they're made to add up). No store rule comes of it. Returns undo. */
export async function splitPurchase(t: Pick<Txn, "id">, parts: Part[]): Promise<() => Promise<void>> {
  const id = "sort:" + t.id, before = await db.budget.get(id);
  const top = [...parts].sort((a, b) => b.amount - a.amount)[0]; // a phone on an older Perch counts it all there
  await db.budget.put({ id, kind: "sort", txn: t.id, categoryId: top?.cat ?? "", parts, updated_at: nowISO() });
  await refreshNestMoney();
  return async () => {
    const at = nowISO();
    await db.budget.put(before ? { ...before, updated_at: at } : { id, kind: "sort", txn: t.id, updated_at: at, deleted_at: at });
    await refreshNestMoney();
  };
}

async function planNow(month: string) {
  const d = await load();
  const { ctx, sorted } = sortAll(d, await db.txns.toArray());
  return planOf(month, { ...d, income: ctx.income }, today(), sorted);
}

/** Change what an envelope gets in a month (the rest of that month's plan is kept as it is). It's his number from then on:
    next month starts with it. */
export async function setPlanAmount(month: string, key: string, amount: number): Promise<() => Promise<void>> {
  const id = "plan:" + month, before = await db.budget.get(id), p = await planNow(month);
  p.amounts[key] = Math.max(0, Math.round(amount * 100) / 100);
  const mine = { ...(before?.mine ?? {}), [key]: p.amounts[key] };
  await db.budget.put({ id, kind: "plan", month, amounts: p.amounts, carry: p.base, mine, updated_at: nowISO() });
  await refreshNestMoney();
  return () => putBack([id], [before]);
}

/** Cover a bucket that went over: what it needs comes out of another one's plan, or out of what's left to budget (from: null).
    This month only: neither becomes his number for next month. Returns undo. */
export async function coverBucket(month: string, to: string, from: string | null, amount: number): Promise<() => Promise<void>> {
  const id = "plan:" + month, before = await db.budget.get(id), p = await planNow(month), r2 = (n: number) => Math.round(n * 100) / 100;
  const give = r2(from ? Math.min(amount, p.amounts[from] ?? 0) : amount);
  if (from) p.amounts[from] = r2((p.amounts[from] ?? 0) - give);
  p.amounts[to] = r2((p.amounts[to] ?? 0) + give);
  await db.budget.put({ id, kind: "plan", month, amounts: p.amounts, carry: p.base, mine: before?.mine ?? {}, updated_at: nowISO() });
  await refreshNestMoney();
  return () => putBack([id], [before]);
}

/** Use a whole plan for a month (the suggested one). Returns an undo. */
export async function usePlan(month: string, amounts: Record<string, number>, mine?: Record<string, number>): Promise<() => Promise<void>> {
  const before = await db.budget.get("plan:" + month);
  const p = await planNow(month);
  await db.budget.put({ id: "plan:" + month, kind: "plan", month, amounts: { ...amounts }, carry: p.base, ...(mine ? { mine } : {}), updated_at: nowISO() });
  await refreshNestMoney();
  return async () => {
    const at = nowISO();
    await db.budget.put(before ? { ...before, updated_at: at } : { id: "plan:" + month, kind: "plan", month, updated_at: at, deleted_at: at });
    await refreshNestMoney();
  };
}

/* ---------- buckets he adds, renames, moves and puts away (Dec 31) ---------- */

export interface BucketInput { key?: string; name: string; group: string; rollover?: boolean; /** what it gets, and in which month */ amount?: number | null; month?: string }
export const bucketName = (s: string) => s.trim().replace(/\s+/g, " ").slice(0, 40);
const slug = (s: string) => s.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32) || "bucket";
/** Rows as they were, put back (one that wasn't there goes away again). */
async function putBack(ids: string[], before: (BudgetRow | undefined)[]): Promise<void> {
  const at = nowISO(), now = await db.budget.bulkGet(ids);
  await db.budget.bulkPut(ids.flatMap((id, i) => { const was = before[i], is = now[i]; return was ? [{ ...was, updated_at: at }] : is ? [{ ...is, updated_at: at, deleted_at: at }] : []; }));
  await refreshNestMoney();
}
/** Add a bucket, or change one: its name, its group, whether what's left waits for next month, and (if said) what it gets this
    month. A name he had put away brings that one back, with its past; one he already has is that one. */
export async function saveBucket(b: BucketInput): Promise<{ key: string; undo: () => Promise<void> }> {
  const d = await load(), name = bucketName(b.name);
  const same = d.envelopes.find((e) => e.key !== b.key && bucketName(e.name).toLowerCase() === name.toLowerCase());
  if (!name || (same && !same.archived) || (same && b.key)) return { key: same?.key ?? b.key ?? "", undo: async () => {} };
  let key = b.key ?? same?.key ?? slug(name);
  if (!b.key && !same) { const had = new Set((await db.budget.where("kind").equals("envelope").toArray()).map((r) => r.key)), base = key; for (let n = 2; had.has(key); n++) key = `${base}-${n}`; }
  const id = "env:" + key, planId = b.amount != null && b.month ? "plan:" + b.month : null, ids = [id, ...(planId ? [planId] : [])], before = await db.budget.bulkGet(ids), was = before[0];
  const order = was && !was.archived && was.group === b.group ? was.order ?? 0 : Math.max(-1, ...d.envelopes.filter((e) => e.group === b.group && e.key !== key).map((e) => e.order)) + 1;
  await db.budget.put({ ...(was ?? {}), id, kind: "envelope", key, name, group: b.group, order, archived: false, rollover: b.rollover ?? was?.rollover ?? false, updated_at: nowISO(), deleted_at: null });
  if (planId) await setPlanAmount(b.month!, key, b.amount!); else await refreshNestMoney();
  return { key, undo: () => putBack(ids, before) };
}
/** Put a bucket away. What it got and hasn't spent goes back to "left to budget"; what's already in it stays counted there, even
    what a rule had placed. Not while a bill is paid from it (null). Returns undo. */
export async function hideBucket(key: string): Promise<(() => Promise<void>) | null> {
  const d = await load(), row = await db.budget.get("env:" + key);
  if (!row || d.bills.some((b) => b.categoryId === key && b.type === "expense")) return null;
  const { sorted } = sortAll(d, await db.txns.toArray()), from = `${d.start ?? today().slice(0, 7)}-01`;
  const keep = sorted.filter((t) => t.cat === key && t.how !== "you" && t.date >= from), months = monthsFrom(today(), 2);
  const ids = ["env:" + key, ...months.map((m) => "plan:" + m), ...keep.map((t) => "sort:" + t.id)], before = await db.budget.bulkGet(ids), at = nowISO();
  await db.budget.bulkPut(keep.map((t) => ({ id: "sort:" + t.id, kind: "sort" as const, txn: t.id, categoryId: key, from: "rule" as const, updated_at: at })));
  for (const [i, m] of months.entries()) {
    const p = before[1 + i];
    if (!p || p.deleted_at || !p.amounts?.[key]) continue;
    const spent = Math.max(0, Math.round(sorted.filter((t) => t.cat === key && t.date.slice(0, 7) === m).reduce((a, t) => a - t.amount, 0) * 100) / 100);
    await db.budget.put({ ...p, amounts: { ...p.amounts, [key]: Math.min(p.amounts[key], spent) }, updated_at: at });
  }
  await db.budget.put({ ...row, archived: true, updated_at: at });
  await refreshNestMoney();
  return () => putBack(ids, before);
}

/* ---------- bills (and paychecks) he changes himself ---------- */

export type BillInput = Omit<Bill, "id"> & { id?: string };
const monthsFrom = (day: string, n: number) => Array.from({ length: n }, (_, i) => { const d = new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1 + i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; });
const billTotal = (bills: Bill[], cat: string, month: string) => {
  const [y, m] = month.split("-").map(Number);
  return Math.round(bills.filter((b) => b.type === "expense" && b.categoryId === cat).reduce((a, b) => a + billDaysInMonth(b, y, m - 1).length * (Number(b.amount) || 0), 0) * 100) / 100;
};

/** Change a bill or a paycheck (or add one). A month's plan that was following its bills (planned = what they
    cost) follows the change, this month and next; a plan he set to something else is left alone. Returns undo. */
export async function saveBill(b: BillInput): Promise<() => Promise<void>> {
  const id = b.id ?? uid();
  const d = await load();
  const old = d.bills.find((x) => x.id === id);
  const next: Bill = { ...b, id, amount: Math.round((Number(b.amount) || 0) * 100) / 100 } as Bill;
  const after = [...d.bills.filter((x) => x.id !== id), next];
  const at = nowISO();
  const touched = await followPlans(d, after, [old?.categoryId, next.categoryId], at);
  const before = await db.budget.get("bill:" + id);
  const { id: _i, ...rest } = next; void _i;
  const along = old?.type === "expense" && old.categoryId && next.categoryId && old.categoryId !== next.categoryId ? await paymentsOf(d, old) : null;
  await db.budget.put({ ...(before ?? {}), ...rest, id: "bill:" + id, kind: "bill", deleted_at: null, updated_at: at });
  await refreshNestMoney();
  // To another bucket: its payments go along, and the next ones follow. Left behind, it looked unpaid from then on (Jan 1, 2027).
  const back: (() => Promise<void>)[] = [];
  for (const [i, t] of (along?.txns ?? []).entries()) back.unshift(await sortPurchase(t, next.categoryId, i === 0 && !along!.shared));
  return async () => {
    for (const u of back) await u();
    const t = nowISO();
    await db.budget.put(before ? { ...before, updated_at: t } : { id: "bill:" + id, kind: "bill", updated_at: t, deleted_at: t });
    for (const r of touched) await db.budget.put({ ...r, updated_at: t });
    await refreshNestMoney();
  };
}

/** What paid a bill lately (this month and last, the newest first), and whether its store is paid for another bill in that bucket too. */
async function paymentsOf(d: Loaded, b: Bill): Promise<{ txns: Purchase[]; shared: boolean }> {
  const { sorted } = sortAll(d, await db.txns.toArray()), { book } = paidCheck(d.bills, sorted, d.marks), from = lateSince(d.start, today(), sorted), to = addDaysISO(today(), 31);
  const of = (x: Bill) => billsDue([x], from, to).flatMap((l) => (book.of(x, l.date)?.txns ?? []) as unknown as Purchase[]).filter((t) => t.cat === b.categoryId && !t.txn);
  const txns = [...new Set(of(b))].sort((x, y) => (x.date < y.date ? 1 : -1)), store = txns[0] && storeKeyFor(txns[0]);
  return { txns, shared: d.bills.some((x) => x.id !== b.id && x.type === "expense" && x.categoryId === b.categoryId && of(x).some((t) => storeKeyFor(t) === store)) };
}

/** Take a bill off (it stays in the past months' paid marks); a plan that followed it follows. Returns undo. */
export async function removeBill(id: string): Promise<() => Promise<void>> {
  const row = await db.budget.get("bill:" + id);
  if (!row) return async () => {};
  const d = await load();
  const at = nowISO();
  const touched = await followPlans(d, d.bills.filter((x) => x.id !== id), [row.categoryId], at);
  await db.budget.put({ ...row, deleted_at: at, updated_at: at });
  await refreshNestMoney();
  return async () => {
    const t = nowISO();
    await db.budget.put({ ...row, deleted_at: null, updated_at: t });
    for (const r of touched) await db.budget.put({ ...r, updated_at: t });
    await refreshNestMoney();
  };
}

/** This month's and next month's plans: an envelope planned at exactly what its bills cost follows the bills. */
async function followPlans(d: Loaded, after: Bill[], cats: (string | null | undefined)[], at: string): Promise<BudgetRow[]> {
  const touched: BudgetRow[] = [];
  for (const month of monthsFrom(today(), 2)) {
    const plan = d.plans.find((p) => p.month === month);
    if (!plan) continue;
    const amounts = { ...plan.amounts };
    let changed = false;
    for (const cat of new Set(cats.filter((c): c is string => !!c))) {
      const was = billTotal(d.bills, cat, month), now = billTotal(after, cat, month);
      if (was !== now && Math.abs((amounts[cat] ?? 0) - was) < 0.01) { amounts[cat] = now; changed = true; }
    }
    if (changed) { const row = await db.budget.get("plan:" + month); if (row) { touched.push(row); await db.budget.put({ ...row, amounts, updated_at: at }); } }
  }
  return touched;
}

/** A purchase that was pending posts under a new id: his pick moves with it. */
export async function carrySorts(pairs: [string, string][]): Promise<number> {
  if (!pairs.length) return 0;
  const olds = await db.budget.bulkGet(pairs.map(([, was]) => "sort:" + was));
  const news = await db.budget.bulkGet(pairs.map(([id]) => "sort:" + id));
  const at = nowISO();
  const add: BudgetRow[] = [];
  pairs.forEach(([id], i) => {
    const o = olds[i];
    if (o && !o.deleted_at && o.categoryId && !news[i]) add.push({ id: "sort:" + id, kind: "sort", txn: id, categoryId: o.categoryId, ...(o.from ? { from: o.from } : {}), ...(o.parts ? { parts: o.parts } : {}), updated_at: at });
  });
  if (add.length) await db.budget.bulkPut(add);
  return add.length;
}

/** Tap an account in Settings → Bank to count it in the budget, or not. */
export async function toggleBudgetAccount(accountId: string): Promise<void> {
  const d = await load();
  const now = new Set(d.budgetIds);
  if (now.has(accountId)) now.delete(accountId); else now.add(accountId);
  await db.budget.put({ ...(d.prefs ?? {}), id: "prefs", kind: "prefs", accounts: [...now], updated_at: nowISO() });
  await refreshNestMoney();
}
export function useBudgetAccounts(): Set<string> | undefined {
  return useLiveQuery(async () => (await load()).budgetIds, []);
}

/* ---------- bills that can't slip (Dec 10) ---------- */

/** looks: a payment that's surely this bill is in the bank but nobody has placed it yet (it counts as paid; the sheet says "Looks paid"). */
export interface DueBill { id: string; name: string; amount: number; date: string; paid: boolean; looks?: boolean; /** the day it was paid */ on?: string }
const addDaysISO = (day: string, n: number) => { const [y, m, d] = day.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d + n, 12)).toISOString().slice(0, 10); };
/** His bills from `back` days ago to `ahead` days on, each with paid or not: its payment is in the bank (money-core's billBook says
    which payment paid which), or his own "paid". Works with Money set aside (it only reads). */
export async function dueBills(day: string = today(), ahead = 9, back = 10): Promise<DueBill[]> {
  const d = await load();
  if (!d.bills.length) return [];
  const { sorted } = sortAll(d, await db.txns.toArray()), { book } = paidCheck(d.bills, sorted, d.marks);
  return billsDue(d.bills, addDaysISO(day, -back), addDaysISO(day, ahead))
    .map(({ r, ...l }) => { const hit = book.of(r, l.date); return { ...l, paid: !!hit, ...(hit?.date ? { on: hit.date } : {}), ...(hit?.how === "looks" ? { looks: true } : {}) }; })
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.name.localeCompare(b.name)));
}
/** Every bill still to pay: what's late, as far back as it still counts in what there is to live on, and what's due in the next
    `ahead` days. One that was never paid stays until it is, or he says so, and it's the same list everywhere (Jan 1, 2027: the line on
    Today let go of it after 7 days, the list after 14, the badge after 20). One that only looks paid is paid here. */
export async function openBills(day: string = today(), ahead = 0): Promise<DueBill[]> { return (await billsNow(day, ahead)).filter((b) => !b.paid); }
/** The same, with the ones paid lately, for the Bills list. */
export async function billsNow(day: string = today(), ahead = 14): Promise<DueBill[]> {
  const d = await load(), since = lateSince(d.start, day, sortAll(d, await db.txns.toArray()).sorted);
  return (await dueBills(day, ahead, 62)).filter((b) => (b.paid ? b.date >= addDaysISO(day, -10) : b.date >= since || b.date >= day));
}
/** "Paid" by his word (the bank may not show it for a day or two). Returns Undo. */
export async function markBillPaid(b: Pick<DueBill, "id" | "amount" | "date">, paidOn: string = today()): Promise<() => Promise<void>> {
  const twice = (await db.budget.get("bill:" + b.id))?.cadence === "biweekly"; // more than one a month: the mark says which
  const id = `mark:${b.id}_${twice ? b.date : b.date.slice(0, 7)}`, had = await db.budget.get(id);
  await db.budget.put({ id, kind: "mark", billId: b.id, month: b.date.slice(0, 7), ...(twice ? { due: b.date } : {}), amount: b.amount, date: paidOn, updated_at: nowISO() });
  await refreshNestMoney(); // Abby's sheet hears it
  const took = await import("./money").then((m) => m.billsOffDay(today(), (x) => x === b.id)).catch(() => [] as string[]); // and "Pay Internet" comes off Today
  return async () => { for (const x of took) await (await import("./river")).restoreBlock(x); if (had) await db.budget.put({ ...had, updated_at: nowISO() }); else await db.budget.update(id, { deleted_at: nowISO(), updated_at: nowISO() }); await refreshNestMoney(); };
}
/** His bills by name, for "Chase is $120" and "paid Chase". */
export async function billList(): Promise<{ id: string; name: string; amount: number; dueDay: number }[]> {
  return (await load()).bills.filter((b) => b.type === "expense").map((b) => ({ id: b.id, name: b.name, amount: b.amount, dueDay: b.dueDay }));
}
/** His buckets by name, for "how much is left for groceries?". */
export async function envelopeNames(): Promise<string[]> {
  return (await load()).envelopes.filter((e) => !e.archived).map((e) => e.name);
}
/** "The power bill is $180": the same as changing it on its sheet, so the month's plan follows. */
export async function setBillAmount(id: string, amount: number): Promise<() => Promise<void>> {
  const b = (await load()).bills.find((x) => x.id === id);
  return b ? saveBill({ ...b, amount }) : async () => {};
}

/** Today's month, all of it: the purchases with their buckets, every bucket, and this paycheck. */
async function monthNow(day: string) {
  const d = await load();
  if (!d.envelopes.length) return null;
  const { ctx, sorted } = sortAll(d, await db.txns.toArray()), dd = { ...d, income: ctx.income }, month = day.slice(0, 7);
  const statusOf = paidCheck(d.bills, sorted, d.marks), bm = budgetMonth(dd, month, day, sorted, planOf(month, dd, day, sorted), statusOf);
  const optional = new Set(d.envelopes.filter((e) => e.priority === "payoff").map((e) => e.key));
  return { d, ctx, sorted, bm, optional, pp: payPeriod({ bills: d.bills, income: ctx.income, optional, bank: d.bank, marks: d.marks, keep: keepOf(bm, d.envelopes), since: lateSince(d.start, day, sorted) }, day, sorted, statusOf) };
}
/** What Talk needs for "can we afford…?" (Dec 11): this month's envelopes, this paycheck after its bills,
    late bills, the purchases (for a usual price), and how fresh the bank copy is. Read only. */
export async function moneyNow(day: string = today()) {
  const m = await monthNow(day);
  if (!m) return null;
  const { d, ctx, sorted, bm, optional, pp } = m;
  const newest = sorted.reduce((m, t) => (t.date > m ? t.date : m), "");
  const billCats = new Set(d.bills.filter((b) => b.type === "expense" && b.categoryId).map((b) => b.categoryId));
  const pace = everyday(sorted.filter((t) => t.cat !== SKIP && !ctx.income.has(t.cat ?? "") && !optional.has(t.cat ?? "") && !billCats.has(t.cat ?? "") && !d.bills.some((b) => b.type === "expense" && !t.cat && billLike(t, { amount: b.amount, date: t.date }))), day);
  return { day, rows: bm.rows, pp, pace, low: pp ? lookAhead(pp, day, pace) : null, sorted: sorted.map((t) => ({ date: t.date, amount: t.amount, cat: t.cat, name: t.merchant || t.name })), newest, hasBank: d.budgetIds.size > 0, bank: d.bank, quiet: d.quiet, start: d.start, inc: monthIncome(d.bills, payMonth(pp?.start ?? day), sorted, ctx.income, day, d.envelopes) };
}

/** Sunday's money page and the text to Abby (Dec 31). Null before he has started a month, or with nothing from the bank. */
export async function moneyWeek(day: string, start: string): Promise<WeekMoney | null> {
  const m = await monthNow(day);
  if (!m || !m.d.start || m.d.start > day.slice(0, 7) || !m.sorted.length) return null;
  const { d, ctx, sorted, bm, pp } = m;
  return weekMoney({ today: day, start, begin: d.start, sorted, names: new Map(d.envelopes.map((e) => [e.key, e.name])), income: ctx.income, debt: new Set(d.envelopes.filter((e) => e.group === "debtsave").map((e) => e.key)), bills: d.bills, bm, pp,
    due: await dueBills(day, 14, 0), up: wentUp(subsOf(sorted, new Set([...ctx.income, ...d.bills.map((b) => b.categoryId).filter(Boolean)]), day), addDaysISO(day, -10)) });
}
/** What he pays every month without a bill for it: the bank's list shows them. */
export function useSubs(): Sub[] | undefined {
  return useLiveQuery(async () => {
    const d = await load(), { ctx, sorted } = sortAll(d, await db.txns.toArray());
    return subsOf(sorted, new Set([...ctx.income, ...d.bills.map((b) => b.categoryId).filter(Boolean)]), today());
  }, []);
}

/** A bucket moved, added or changed by voice, this month. What it says back, and undo. */
export async function doBucket(a: BucketAct, day: string = today()): Promise<{ text: string; undo?: () => Promise<void> }> {
  const m = await monthNow(day);
  if (!m) return { text: "I don't have your budget on this phone yet." };
  const now = day.slice(0, 7), month = m.d.start && m.d.start > now ? m.d.start : now, name = MONTHS[Number(month.slice(5, 7)) - 1], $ = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
  const live = m.d.envelopes.filter((e) => !e.archived && !m.ctx.income.has(e.key)), find = (n: string) => live.find((e) => e.name === n), rowOf = (b: typeof m.bm, key: string) => b.rows.find((r) => r.key === key);
  /** After it's done: what's left in it, and whether the month still adds up. */
  const after = async (key: string, it: string, sum = false) => {
    if (month !== now) return "";
    const b = (await monthNow(day))!.bm, x = rowOf(b, key)?.left ?? 0;
    return (x < -0.5 ? ` ${it} still ${$(-x)} over.` : ` ${it.replace(/'s$| is$/, "")} has ${$(x)} left.`) + (sum && b.toBudget < -0.5 ? ` ${name} is ${$(-b.toBudget)} over what's coming in.` : "");
  };
  const lost = { text: "I can't find that bucket." };
  if (a.do === "add") {
    if (!a.name) return { text: "What's it for? Say \"add a bucket for the dog, 45 a month\"." };
    const had = live.find((e) => e.name.toLowerCase() === a.name.toLowerCase());
    if (had) return { text: `You already have ${had.name}.` };
    const away = m.d.envelopes.find((e) => e.archived && bucketName(e.name).toLowerCase() === bucketName(a.name).toLowerCase()); // one he put away comes back where it was
    const { undo } = await saveBucket({ name: away?.name ?? a.name, group: away?.group ?? "personal", ...(a.amount != null ? { amount: a.amount, month } : {}) }), it = bucketName(away?.name ?? a.name);
    return { text: `${away ? `${it} is back` : `Added ${it}`}${a.amount ? `, with ${$(a.amount)} for ${name}` : ""}.`, undo };
  }
  const plan = month === now ? m.bm : null, spare = (key: string) => { const r = plan && rowOf(plan, key); return r ? Math.max(0, Math.min(r.left, r.planned)) : Infinity; };
  if (a.do === "set" || a.do === "by") {
    const e = find(a.name); if (!e) return lost;
    if (a.do === "by" && a.amount < 0 && spare(e.key) < -a.amount - 0.5) return { text: spare(e.key) < 1 ? `${e.name} has nothing to give.` : `${e.name} only has ${$(spare(e.key))} to give.` };
    const amount = a.do === "set" ? a.amount : Math.max(0, ((await planNow(month)).amounts[e.key] ?? 0) + a.amount), undo = await setPlanAmount(month, e.key, amount);
    return { text: `${e.name} gets ${$(amount)} in ${name}.${await after(e.key, "It's", true)}`, undo };
  }
  const f = find(a.from), t = find(a.to);
  if (!f || !t) return lost;
  const short = Math.max(0, -((plan && rowOf(plan, t.key)?.left) ?? 0)), amount = a.amount ?? Math.round(short * 100) / 100;
  if (amount < 0.01) return { text: `${t.name} isn't over.` };
  if (spare(f.key) < amount - 0.5) return { text: spare(f.key) < 1 ? `${f.name} has nothing to give.` : `${f.name} only has ${$(spare(f.key))} to give.` };
  const undo = await coverBucket(month, t.key, f.key, amount);
  return { text: `${$(amount)} moved from ${f.name} to ${t.name}.${await after(t.key, `${t.name} is`)}`, undo };
}
