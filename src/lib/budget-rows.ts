/* The budget, worked out from its rows. Pure: no database, no browser. The app (budget.ts) and the helper on Cloudflare
   (worker/sheet.ts, for Abby's sheet) both start here, so they can never disagree about a bucket. */
import type { BudgetRow, Txn } from "./db";
import type { BankAccount, BankItem, BankStatus } from "./bank";
import { makeCtx, placeAll, type Bill, type BudgetMonth, type Envelope, type HistoryEntry, type Label, type Part, type Placed, type Plan } from "./money-core.js";

const live = (r: BudgetRow) => !r.deleted_at;

/** The accounts that count as the budget: his pick, else Joint Checking (any checking that isn't business). */
export function budgetAccounts(accounts: BankAccount[], picked?: string[] | null): Set<string> {
  if (picked?.length) return new Set(picked);
  const chk = accounts.filter((a) => a.subtype === "checking");
  const joint = chk.filter((a) => /joint/i.test(a.name));
  const pick = joint.length ? joint : chk.filter((a) => !/business/i.test(a.name));
  return new Set((pick.length ? pick : chk.slice(0, 1)).map((a) => a.account_id));
}

/** When the bank itself was last heard from: Plaid's last visit there, or (not known yet) the last pull that worked. */
export const heardAt = (i: Pick<BankItem, "last_sync" | "bank_at"> | undefined): number => i?.bank_at || i?.last_sync || 0;
/** What's really in the budget's account(s), when the bank said so in the last day and a half. Holds and pending purchases
    are already out of "available". */
const FRESH = 36 * 3600_000;
type Status = Pick<BankStatus, "accounts" | "items"> | undefined;
export function balanceOf(status: Status, ids: Set<string>, now = Date.now()): { balance: number; at: number } | null {
  const mine = (status?.accounts ?? []).filter((a) => ids.has(a.account_id));
  if (!mine.length) return null;
  let balance = 0, at = Infinity;
  for (const a of mine) {
    const both = [a.available, a.current].filter((x): x is number => typeof x === "number" && Number.isFinite(x));
    if (!both.length) return null;
    balance += Math.min(...both);
    const item = status?.items.find((i) => i.item_id === a.item_id);
    at = Math.min(at, item?.bank_at || Math.max(a.updated || 0, item?.last_sync || 0));
  }
  return now - at <= FRESH ? { balance: Math.round(balance * 100) / 100, at } : null;
}
/** Has the bank gone quiet? Null when it hasn't (or there's no bank). `login`: it wants him to sign in again. `at`: when it was last
    heard from. Everything that says a number from the bank asks this, so an old one is never passed off as today's. */
export interface Quiet { login: boolean; at: number }
export function bankQuiet(status: Status, ids: Set<string>, now = Date.now()): Quiet | null {
  const need = new Set((status?.accounts ?? []).filter((a) => ids.has(a.account_id)).map((a) => a.item_id)), items = (status?.items ?? []).filter((i) => need.has(i.item_id));
  if (!items.length) return null;
  const login = items.some((i) => i.status === "login"), at = Math.min(...items.map(heardAt));
  return login || (at > 0 && now - at > FRESH) ? { login, at } : null;
}

export interface Loaded {
  envelopes: Envelope[]; plans: Plan[]; bills: Bill[]; labels: Label[]; sorts: Map<string, string>; splits: Map<string, Part[]>;
  marks: { recurringId: string; month: string; kind: "manual"; amount: number; date: string; due?: string }[];
  history: HistoryEntry[]; mixed: Record<string, Record<string, number>>;
  groups: { id: string; name: string; isIncome: boolean }[]; prefs: BudgetRow | undefined; accounts: BankAccount[]; budgetIds: Set<string>;
  bank: { balance: number; at: number } | null; quiet: Quiet | null; start: string | null;
}
export function fromRows(all: BudgetRow[], status?: Pick<BankStatus, "accounts" | "items">, now = Date.now()): Loaded {
  const rows = all.filter(live);
  const by = (k: BudgetRow["kind"]) => rows.filter((r) => r.kind === k);
  const prefs = rows.find((r) => r.id === "prefs");
  const accounts = status?.accounts ?? [], budgetIds = budgetAccounts(accounts, prefs?.accounts);
  return {
    envelopes: by("envelope").map((r) => ({ key: r.key!, name: r.name ?? "", group: r.group ?? "", order: r.order ?? 0, archived: !!r.archived,
      keywords: r.keywords ?? [], target: r.target ?? null, priority: r.priority ?? "", rollover: !!r.rollover })).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name)),
    plans: by("plan").map((r) => ({ month: r.month!, amounts: r.amounts ?? {}, carry: r.carry ?? {}, mine: r.mine ?? {} })),
    bills: by("bill").map((r) => ({ id: r.id.slice(5), type: r.type ?? "expense", name: r.name ?? "", amount: r.amount ?? 0, dueDay: r.dueDay ?? 0, cadence: r.cadence ?? "",
      dueMonth: r.dueMonth ?? null, anchorDate: r.anchorDate ?? "", categoryId: r.categoryId ?? "", variesBy: r.variesBy ?? 0 })),
    labels: by("label").map((r) => ({ key: r.key!, categoryId: r.categoryId ?? "" })),
    sorts: new Map(by("sort").map((r) => [r.txn!, r.categoryId ?? ""])),
    splits: new Map(by("sort").filter((r) => (r.parts?.length ?? 0) > 1).map((r) => [r.txn!, r.parts!])),
    marks: by("mark").map((r) => ({ recurringId: r.billId!, month: r.month!, kind: "manual" as const, amount: r.amount ?? 0, date: r.date ?? "", ...(r.due ? { due: r.due } : {}) })),
    history: (by("history")[0]?.entries ?? []).map(([date, cents, cat, name]) => ({ date, cents, cat, name })),
    groups: prefs?.groups ?? [], mixed: prefs?.mixed ?? {},
    prefs, accounts, budgetIds, bank: balanceOf(status, budgetIds, now), quiet: bankQuiet(status, budgetIds, now), start: prefs?.start ?? null,
  };
}

/** The buckets "left to spend" counts: not one a bill is paid from (even in a month without the bill: that money is waiting for
    it), and not debt or savings. One with nothing planned counts once something's spent from it: that money came from somewhere. */
export function everydayRows(bm: BudgetMonth, bills: Bill[]): BudgetMonth["rows"] {
  const forBill = new Set(bills.filter((b) => b.type === "expense" && b.categoryId).map((b) => b.categoryId));
  return bm.rows.filter((r) => !forBill.has(r.key) && r.group !== "debtsave" && (r.avail > 0 || Math.abs(r.spent) > 0.004));
}

/** Every purchase on the budget's accounts with its bucket (his pick, a rule, the bank's hint, or none yet). A split one is a
    line per part. */
export function sortAll<T extends Pick<Txn, "id" | "account_id" | "amount" | "merchant" | "name" | "hint">>(d: Loaded, txns: T[]) {
  const ctx = makeCtx(d);
  return { ctx, sorted: placeAll(txns.filter((t) => d.budgetIds.has(t.account_id)), ctx) as Placed<T>[] };
}
