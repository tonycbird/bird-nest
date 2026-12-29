/* One purchase, one tap (Dec 27): who, how much, and the envelopes it's most likely for. A bill it matches comes first,
   then what he's picked for this store before, then what the bank calls it. Used by Money and by Close the day. */
import { useEffect, useState } from "react";
import { SKIP, sortPurchase, type Purchase } from "../lib/budget";
import { fmtMoney } from "../lib/money";
import { mixedFor, storeKeyFor, tidyPayee, type BudgetGroup, type Envelope } from "../lib/money-core.js";
import { toast } from "../lib/toast";
import { Icon } from "./Icon";

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const short = (iso: string) => `${MON[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;
/** A purchase's name, cut at a word (with …) when it's long. */
export const titleOf = (p: Pick<Purchase, "merchant" | "name">) => {
  const t = (p.merchant || tidyPayee(p.name) || p.name || "Purchase").trim();
  if (t.length <= 32) return t;
  const cut = t.slice(0, 32), sp = cut.lastIndexOf(" ");
  return (sp > 16 ? cut.slice(0, sp) : cut).replace(/[\s,.-]+$/, "") + "…";
};
export const amt = (n: number) => (n > 0 ? "+" : "") + fmtMoney(Math.abs(n));

/** What the bank calls it → the shelf to look on first. */
const SHELF: [RegExp, string][] = [[/^FOOD/, "food"], [/^TRANSPORTATION|^TRAVEL/, "transport"], [/^ENTERTAINMENT/, "fun"], [/^RENT|^HOME_IMPROVEMENT/, "housing"], [/^LOAN/, "debtsave"], [/^PERSONAL_CARE|^GENERAL_MERCHANDISE|^MEDICAL/, "personal"], [/^GOVERNMENT_AND_NON_PROFIT/, "giving"]];
/** A word in the store's own name. */
const NAMED: [RegExp, RegExp][] = [[/burger|pizza|grill|\bcafe\b|taco|sushi|diner|kitchen|\bbbq\b|restaurant|brew|\bpub\b|wings|bakery|donut|teriyaki|deli\b/i, /dining|restaurant|eating out/i], [/coffee|espresso|dutch bros/i, /coffee/i], [/\bgas\b|fuel|chevron|exxon|conoco|\bshell\b|texaco/i, /^fuel|^gas/i], [/hardware|lowe'?s|ranch & home/i, /household/i]];
export interface SortView { envelopes: Envelope[]; groups: BudgetGroup[]; purchases: { cat: string | null }[]; mixed: Record<string, Record<string, number>> }
/** The likely envelopes, best first, and the rest by name (pure, for tests). */
export function likely(p: Pick<Purchase, "amount" | "hint" | "merchant" | "name" | "cat"> & { bill?: string | null }, v: SortView, n: number): { top: Envelope[]; rest: Envelope[]; mix: Record<string, number> | null } {
  const incomeGroups = new Set(["income", ...v.groups.filter((g) => g.isIncome).map((g) => g.id)]), mix = mixedFor(p, v.mixed);
  const pool = v.envelopes.filter((e) => !e.archived && (p.amount > 0 || !incomeGroups.has(e.group)));
  const use = new Map<string, number>();
  for (const x of v.purchases) if (x.cat && x.cat !== SKIP) use.set(x.cat, (use.get(x.cat) ?? 0) + 1);
  const shelf = SHELF.find(([re]) => re.test(p.hint || ""))?.[1], named = NAMED.find(([re]) => re.test(p.merchant || p.name))?.[1];
  const score = (e: Envelope) => (p.bill === e.key ? 1e6 : 0) + (p.cat === e.key ? 1e5 : 0) + (mix?.[e.key] ?? 0) * 1e3 + (p.amount > 0 && incomeGroups.has(e.group) ? 500 : 0) + (named?.test(e.name) && p.amount < 0 ? 400 : 0) + (shelf && e.group === shelf ? 200 : 0) + Math.min(199, use.get(e.key) ?? 0);
  const top = [...pool].sort((a, b) => score(b) - score(a) || a.order - b.order).slice(0, n);
  return { top, rest: pool.filter((e) => !top.includes(e)).sort((a, b) => a.name.localeCompare(b.name)), mix };
}

export function SortCard({ p, v, n = 6, onPicked }: { p: Purchase & { bill?: string | null }; v: SortView; n?: number; onPicked: (id: string) => void }) {
  const { top, rest, mix } = likely(p, v, n), store = storeKeyFor(p);
  // A store he files more than one way (Walmart…) isn't remembered unless he says so.
  const [more, setMore] = useState(false), [remember, setRemember] = useState(!mix), [busy, setBusy] = useState(false);
  useEffect(() => { setMore(false); setRemember(!mix); setBusy(false); }, [p.id]); // eslint-disable-line react-hooks/exhaustive-deps
  async function pick(key: string, name: string) {
    if (busy) return; // a fast second tap can't land on the next purchase
    setBusy(true);
    const undo = await sortPurchase(p, key, remember && !!store);
    onPicked(p.id);
    toast(key === SKIP ? "✓ Not spending" : `✓ ${name}`, undo);
  }
  const chip = (e: Envelope) => <button key={e.key} className={"mchip" + (e.key === p.cat || e.key === p.bill ? " on" : "")} onClick={() => void pick(e.key, e.name)}>{e.name}</button>;
  return (
    <>
      <div className="msort">
        <div className="muted">{short(p.date)}{p.pending ? " · pending" : ""}{p.bill ? " · looks like a bill" : ""}</div>
        <h2>{titleOf(p)}</h2>
        <div className={"mbig" + (p.amount > 0 ? " in" : "")}>{amt(p.amount)}</div>
      </div>
      <div className="mchips">
        {top.map(chip)}
        {more && rest.map(chip)}
        {!more && rest.length > 0 && <button className="mchip ghost" onClick={() => setMore(true)}>More <Icon n="chevD" size={14} tone={false} /></button>}
        <button className="mchip ghost" onClick={() => void pick(SKIP, "")}>Not spending</button>
      </div>
      {store && <label className="kv mremember"><span>{mix ? `Always this for ${titleOf(p)}` : `Remember ${titleOf(p)}`}</span><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /></label>}
      {mix && <p className="quiet" style={{ textAlign: "center", marginTop: 6 }}>You've sorted this store more than one way.</p>}
    </>
  );
}
