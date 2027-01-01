/* Types for the money rules (money-core.js). The JS is the source of truth; it's shared with Claude's tools. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { MoneySummary } from "./money";

export interface Envelope { key: string; name: string; group: string; order: number; archived: boolean; keywords?: string[]; target?: number | null; priority?: string; rollover?: boolean }
export interface BudgetGroup { id: string; name: string; isIncome: boolean }
export interface Plan { month: string; amounts: Record<string, number>; carry?: Record<string, number>; /** the numbers he set himself: they're his again next month */ mine?: Record<string, number> }
export interface Bill { id: string; type: "expense" | "income"; name: string; amount: number; dueDay: number; cadence: string; dueMonth: number | null; anchorDate: string; categoryId: string; variesBy?: number }
export interface Label { key: string; categoryId: string }
export interface Mark { billId: string; month: string; kind: "manual"; amount: number; date: string }
export interface Setup { v: number; from: string; made: string; envelopes: Envelope[]; groups: BudgetGroup[]; plans: Plan[]; bills: Bill[]; labels: Label[]; marks?: Mark[]; history?: [string, number, string, string][]; mixed?: Record<string, Record<string, number>> }
export interface HistoryEntry { date: string; cents: number; cat: string; name: string }
export interface PaycheckBill { id: string; name: string; date: string; amount: number; paid?: boolean; optional?: boolean }
export interface Paycheck {
  start: string; end: string; in: number; expected: number; landed: number; upside: number;
  bills: PaycheckBill[]; billsTotal: number; extra: number; spent: number; left: number; daysLeft: number; perDay: number;
  /** The number to live on: what's in the bank (when known), less the bills still to come, less what the next check can't cover. */
  toCome: number; waiting: { name: string; date: string; amount: number }[]; bank: number | null; coming: number; hold: number;
  /** In the bank, but waiting from earlier months in buckets that keep their leftovers. */
  aside: number; live: number; liveDay: number;
  next: { start: string; end: string; in: number; upside: number; bills: PaycheckBill[]; billsTotal: number; extra: number; left: number };
}
export interface SortTxn { id: string; account_id: string; month: string; date: string; amount: number; merchant: string; name: string; hint: string }
export type How = "you" | "rule" | "hint" | null;
export interface Part { cat: string; amount: number }
export interface SortCtx { sorts: Map<string, string>; splits?: Map<string, Part[]>; labels: Label[]; envelopes: Envelope[]; keys: Set<string>; income?: Set<string>; mixed?: Record<string, Record<string, number>> }

export const SKIP: "_skip";
export function tidyPayee(raw: string): string;
export function merchantKey(raw: string | null | undefined): string;
export function labelSlug(key: string): string;
export function ruleFor(key: string, labels: Label[]): Label | null;
export function learnMerchants(list: any[], textOf: (t: any) => string): Record<string, string>;
export function hintEnvelope(hint: string, envelopes: Envelope[]): string | null;
export function storeKeyFor(t: { merchant: string; name: string }): string | null;
export function sortOf(t: SortTxn & { amount: number }, ctx: SortCtx): { cat: string | null; how: How };
export function isBankAdjustment(text: string | null | undefined): boolean;
export function feeEnvelope(envelopes: Envelope[]): string | null;
export function keywordEnvelope(texts: (string | null | undefined)[], envelopes: Envelope[], skip?: Set<string> | null): string | null;
export function incomeKeys(envelopes: Envelope[], groups?: BudgetGroup[]): Set<string>;
export function partsOf(amount: number, parts: Part[] | null | undefined): Part[];
/** `txn`, `of` and `parts` are there only on one part of a split purchase (`id` is the part's own). */
export type Placed<T> = T & { cat: string | null; how: How; txn?: string; of?: number; parts?: Part[] };
export function placeAll<T extends { id: string; amount: number; merchant: string; name: string; hint: string }>(txns: T[], ctx: SortCtx): Placed<T>[];
export function carryInto(d: PlanInput, month: string, sorted: SortedTxn[]): Record<string, number>;
export function keepOf(bm: BudgetMonth | null, envelopes: Envelope[]): { cat: string; carry: number; left: number }[];
export function makeCtx(d: { envelopes: Envelope[]; labels?: Label[]; sorts?: Map<string, string>; splits?: Map<string, Part[]>; groups?: BudgetGroup[]; mixed?: Record<string, Record<string, number>> }): SortCtx & { income: Set<string> };
export function mixedFor(t: { merchant: string; name: string }, mixed?: Record<string, Record<string, number>>): Record<string, number> | null;
export function matchHistory(entries: HistoryEntry[], bankTxns: { id: string; date: string; amount: number; pending?: boolean }[]): {
  pairs: { txn: string; cat: string; date: string }[]; onlyBird: HistoryEntry[]; onlyBank: any[]; from: string | null; to: string | null; total: number; matched: number;
};
export function billLike(t: { amount: number; date: string; hint?: string; name?: string; merchant?: string }, b: { amount: number; date: string }): boolean;
export function paydays(bills: Bill[], fromISO: string, toISO: string): { date: string; amount: number; upside: number }[];
export function payPeriod(d: { bills: Bill[]; income?: Set<string>; optional?: Set<string>; bank?: { balance: number } | null; marks?: { recurringId: string; date: string }[]; keep?: { cat: string; carry: number; left: number }[]; since?: string | null }, todayISO: string, sorted: any[], statusOf?: ((r: Bill, date: string) => boolean) & { book?: BillBook }): Paycheck | null;
export const GROUP_NAMES: Record<string, string>;
export interface TrendRow { id: string; name: string; now: number; usual: number; byNow: number; ahead: boolean }
export interface Trends { months: string[]; frac: number; rows: TrendRow[]; total: { now: number; usual: number; byNow: number } }
export function trends(sorted: { date: string; amount: number; cat: string | null }[], envelopes: Envelope[], skipCats: Set<string>, todayISO: string): Trends;
export function planFor(month: string, plans: Plan[], bills: Bill[]): { amounts: Record<string, number>; carry: Record<string, number>; own: boolean };
export const GROUP_ORDER: string[];
export function payMonth(iso: string): string;
export interface SortedTxn { id?: string; date: string; amount: number; cat: string | null; hint?: string; merchant?: string; name?: string }
export interface MonthPaycheck { date: string; expected: number; landed: number; amount: number }
export interface MonthIncome { paychecks: MonthPaycheck[]; extra: number; expected: number; total: number }
export function monthIncome(bills: Bill[], month: string, sorted: SortedTxn[], income: Set<string>, todayISO?: string, envelopes?: Envelope[]): MonthIncome;
export function usualSpend(sorted: SortedTxn[], todayISO: string, income?: Set<string>): { months: string[]; by: Record<string, number> };
export type Why = "bill" | "yours" | "usual" | "target" | "spent" | "trim" | "extra" | "zero";
export interface Suggestion { month: string; income: number; amounts: Record<string, number>; why: Record<string, Why>; mine: Record<string, number>; over: number; left: number; to: string | null }
interface PlanInput { envelopes: Envelope[]; groups?: BudgetGroup[]; bills: Bill[]; plans?: Plan[]; income?: Set<string>; start?: string | null }
export function suggestPlan(d: PlanInput, month: string, todayISO: string, sorted: SortedTxn[]): Suggestion;
export interface BudgetBill { id: string; name: string; date: string; amount: number; paid: boolean }
export interface BudgetRowOut { key: string; name: string; group: string; order: number; planned: number; avail: number; spent: number; left: number; bills: BudgetBill[]; paid: boolean }
export interface BudgetMonth { month: string; income: MonthIncome; planned: number; toBudget: number; rows: BudgetRowOut[]; toSort: number; spent: number; left: number }
export function budgetMonth(d: PlanInput, month: string, todayISO: string, sorted: SortedTxn[], plan: { amounts: Record<string, number>; carry?: Record<string, number> } | null, statusOf?: (r: Bill, date: string) => boolean): BudgetMonth;
export interface MonthBillLine { kind: "bill" | "pay"; id: string; name: string; date: string; amount: number; cat: string; paid: boolean }
export function monthBills(bills: Bill[], month: string, statusOf?: (r: Bill, date: string) => boolean): MonthBillLine[];
/** How one due day of a bill was paid: its payment is in the bucket ("bank"), in the bank but not placed yet ("looks"), or marked by hand ("said"). */
export interface BillHit { how: "bank" | "looks" | "said"; amount: number; date: string; txns: SortedTxn[] }
export interface BillBook { of(r: Bill, date: string): BillHit | null }
export function billBook(bills: Bill[], sorted: SortedTxn[], marks?: any[]): BillBook;
export type PaidCheck = ((r: Bill, date: string) => boolean) & { book: BillBook };
export function paidCheck(bills: Bill[], sorted: SortedTxn[], marks?: any[]): PaidCheck;
export function billsDue(bills: Bill[], fromISO: string, toISO: string): { r: Bill; id: string; name: string; date: string; amount: number }[];
export function lateSince(start: string | null | undefined, todayISO: string, sorted?: { date: string }[]): string;
export function planOf(month: string, d: PlanInput, todayISO: string, sorted: SortedTxn[]): { amounts: Record<string, number>; carry: Record<string, number>; base: Record<string, number>; own: boolean };
export function billStatuses(bills: Bill[], monthTxns: any[], marks: any[], monthStr: string, today: Date): { r: Bill; status: string; amount: number; day: number }[];
export function nestSummary(d: {
  envelopes: Envelope[]; groups: BudgetGroup[]; plans: Plan[]; bills: Bill[]; labels: Label[];
  sorts: Map<string, string>; splits?: Map<string, Part[]>; start?: string | null; bank?: { balance: number } | null; txns: SortTxn[]; accounts: Set<string>; marks?: any[]; mixed?: Record<string, Record<string, number>>;
}, todayISO: string): MoneySummary & { source: "nest"; to_budget: number; sorted: { you: number; rule: number; hint: number }; plan_own: boolean; paycheck: Paycheck | null; trends: Trends };
export function buildSetup(bb: any, made?: string): Setup;
export function summarize(data: any, todayISO: string): MoneySummary;
export function nextPayday(recurring: Bill[], today: Date): { date: Date; amount: number } | null;
export function billDaysInMonth(r: any, y: number, m: number): number[];
export function txnLines(t: any): { categoryId: string; amount: number }[];
export function needsCategory(t: any): boolean;
export const isTransfer: (t: any) => boolean;
