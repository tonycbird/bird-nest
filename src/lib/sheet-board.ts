/* Abby's sheet (Dec 31, his words: "an updating spreadsheet with graphs on google drive for my wife to look at and question.
   Then Perch will update it daily in the morning to indicate our buckets").
   Each time the budget changes, the phone packs a small kit: the buckets, the plan, the bills, the store rules, and where each
   recent purchase went. The helper keeps it next to the bank's own copy, so any morning it can work the same numbers out with no
   phone open, and the Google Sheet asks it for them. Pure: the phone, the helper and the tests all use this one file. */
import type { BudgetRow, Txn } from "./db";
import type { BankAccount, BankItem } from "./bank";
import { balanceOf, budgetAccounts, everydayRows, heardAt, sortAll, type Loaded } from "./budget-rows";
import { budgetMonth, GROUP_NAMES, keepOf, lateSince, makeCtx, monthBills, paidCheck, payPeriod, placeAll, planOf, SKIP, type Bill, type BudgetGroup, type BudgetMonth, type Envelope, type Label, type MonthBillLine, type Part, type Paycheck, type Placed, type Plan } from "./money-core.js";

export type SheetTxn = Pick<Txn, "id" | "account_id" | "date" | "month" | "amount" | "name" | "merchant" | "hint" | "pending">;
export interface PastMonth { month: string; planned: number; spent: number }
export interface Kit {
  v: 1; rev: string;                      // the newest change in it: an older kit never replaces a newer one
  start: string | null;                   // the first month in it (null: he hasn't started one yet)
  envelopes: Envelope[]; groups: BudgetGroup[]; bills: Bill[]; plans: Plan[]; labels: Label[]; mixed: Record<string, Record<string, number>>;
  marks: Loaded["marks"]; accounts: string[] | null;
  placed: [string, string][];             // purchase → bucket, as the phone has it (new ones follow the store rules)
  loose: string[];                        // the ones it couldn't place (so the helper needn't think about them again)
  splits: [string, Part[]][];
  past: PastMonth[];                      // the months already closed, since the fresh start
}

const two = (n: number) => String(n).padStart(2, "0"), r2 = (n: number) => Math.round(n * 100) / 100;
const monthAdd = (m: string, n: number) => { const d = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1 + n, 1)); return `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}`; };
const dayAdd = (iso: string, n: number) => new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const monthDays = (m: string) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).getUTCDate();

/** Pack the kit (on the phone). This month, the one before it (for leftovers, late purchases and the paycheck that began there),
    and the next one's plan, so the first of the month comes out right even if no phone has opened yet. */
export function kitOf(rows: BudgetRow[], d: Loaded, txns: SheetTxn[], day: string): Kit {
  const rev = rows.reduce((m, r) => (r.kind !== "history" && r.updated_at > m ? r.updated_at : m), "");
  const base = { v: 1 as const, rev, envelopes: d.envelopes, groups: d.groups, bills: d.bills, labels: d.labels, mixed: d.mixed, accounts: d.prefs?.accounts?.length ? d.prefs.accounts : null };
  if (!d.start) return { ...base, start: null, plans: [], marks: [], placed: [], loose: [], splits: [], past: [], labels: [], mixed: {} };
  const cur = day.slice(0, 7), month = d.start > cur ? d.start : cur, start = [monthAdd(month, -1), d.start].sort()[1];
  const { ctx, sorted } = sortAll(d, txns), dd = { ...d, income: ctx.income }, statusOf = paidCheck(d.bills, sorted, d.marks);
  const plans: Plan[] = [], past: PastMonth[] = [];
  for (let m = start; m <= monthAdd(month, 1); m = monthAdd(m, 1)) { const p = planOf(m, dd, day, sorted); plans.push({ month: m, amounts: p.amounts, carry: m === start ? p.carry : p.base }); }
  for (let m = d.start; m < month; m = monthAdd(m, 1)) { const bm = budgetMonth(dd, m, day, sorted, planOf(m, dd, day, sorted), statusOf); past.push({ month: m, planned: bm.planned, spent: bm.spent }); }
  const from = kitFrom({ start }), near = sorted.filter((t) => t.date >= from);
  return { ...base, start, plans, past: past.slice(-11), marks: d.marks.filter((m) => m.month >= monthAdd(start, -1)),
    placed: near.filter((t) => t.cat && !t.txn).map((t) => [t.id, t.cat!]), loose: near.filter((t) => !t.cat).map((t) => t.id), splits: [...d.splits].filter(([id]) => near.some((t) => t.txn === id)) };
}
/** The first day of purchases the numbers need (all the helper reads from the bank's copy): a bill can be paid two months early, and
    what each bill's payments look like goes by the hundred days before (money-core's billBook). */
export const kitFrom = (k: Pick<Kit, "start">) => (k.start ? dayAdd(k.start + "-01", -165) : "9999-12-31");

export interface Numbers {
  day: string; month: string; begun: boolean;
  bm: BudgetMonth; keys: Set<string>;            // keys: the everyday buckets (what "left to spend" counts, as in Money)
  toSpend: number; pp: Paycheck | null; bills: MonthBillLine[]; purchases: Placed<SheetTxn>[]; toSort: { n: number; sum: number };
  burn: { d: number; left: number | null; pace: number }[]; months: PastMonth[]; names: Map<string, string>; groups: Map<string, string>;
  bankAt: number | null; through: string | null;
}
/** The month as Perch shows it, from the kit and the bank's copy. Null until he has started a month. */
export function numbersOf(kit: Kit, txns: SheetTxn[], bank: { accounts: BankAccount[]; items: Pick<BankItem, "item_id" | "last_sync" | "bank_at">[] }, day: string, now: number): Numbers | null {
  if (!kit.start) return null;
  const budgetIds = budgetAccounts(bank.accounts, kit.accounts), cur = day.slice(0, 7), month = kit.start > cur ? kit.start : cur;
  const d: Loaded = { envelopes: kit.envelopes, groups: kit.groups, bills: kit.bills, plans: kit.plans, labels: kit.labels, mixed: kit.mixed, marks: kit.marks, sorts: new Map(kit.placed), splits: new Map(kit.splits),
    history: [], prefs: undefined, accounts: bank.accounts, budgetIds, bank: balanceOf(bank as never, budgetIds, now), quiet: null, start: kit.start };
  const unplaced = new Set(kit.loose), ctx = makeCtx(d);
  const sorted = txns.filter((t) => budgetIds.has(t.account_id)).flatMap((t): Placed<SheetTxn>[] => (unplaced.has(t.id) ? [{ ...t, cat: null, how: null }] : placeAll([t], ctx)));
  const dd = { ...d, income: ctx.income }, statusOf = paidCheck(d.bills, sorted, d.marks);
  const bm = budgetMonth(dd, month, day, sorted, planOf(month, dd, day, sorted), statusOf);
  const optional = new Set(d.envelopes.filter((e) => e.priority === "payoff").map((e) => e.key));
  const pp = payPeriod({ bills: d.bills, income: ctx.income, optional, bank: d.bank, marks: d.marks, keep: month === cur ? keepOf(bm, d.envelopes) : [], since: lateSince(kit.start, day, sorted) }, day, sorted, statusOf);
  const spend = everydayRows(bm, d.bills), keys = new Set(spend.map((r) => r.key)), all = r2(spend.reduce((a, r) => a + r.avail, 0));
  const mine = sorted.filter((t) => t.month === month).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.id < b.id ? -1 : 1)), days = monthDays(month), today = month === cur ? +day.slice(8) : 0;
  const by = Array.from({ length: days + 1 }, () => 0); for (const t of mine) if (t.cat && keys.has(t.cat)) by[+t.date.slice(8, 10)] -= t.amount;
  let gone = 0; const burn = by.slice(1).map((x, i) => { gone += x; return { d: i + 1, left: i + 1 <= today ? r2(all - gone) : null, pace: r2(all * (1 - (i + 1) / days)) }; });
  const loose = mine.filter((t) => !t.cat), synced = bank.items.reduce((m, i) => Math.max(m, heardAt(i)), 0);
  return { day, month, begun: month === cur, bm, keys, toSpend: r2(spend.reduce((a, r) => a + r.left, 0)), pp, bills: monthBills(d.bills, month, statusOf), purchases: mine, toSort: { n: loose.length, sum: r2(loose.reduce((a, t) => a + Math.abs(t.amount), 0)) },
    burn: today ? burn : [], months: [...kit.past.filter((p) => p.month < month), ...(month === cur ? [{ month, planned: bm.planned, spent: bm.spent }] : [])],
    names: new Map(kit.envelopes.map((e) => [e.key, e.name])), groups: new Map([...Object.entries(GROUP_NAMES), ...kit.groups.map((g) => [g.id, g.name] as [string, string])]),
    bankAt: synced || null, through: sorted.reduce<string | null>((m, t) => (!m || t.date > m ? t.date : m), null) };
}
export { SKIP };
