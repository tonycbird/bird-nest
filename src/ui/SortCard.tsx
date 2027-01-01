/* One purchase, one tap (Dec 27): who, how much, and the buckets it's most likely for. A bill it matches comes first,
   then what he's picked for this store before, then what the bank calls it. Used by Money and by Close the day.
   Split it (Dec 31): one Walmart run, two or three buckets. He types one, the last takes the rest. */
import { useEffect, useState } from "react";
import { SKIP, sortPurchase, splitPurchase, type Purchase } from "../lib/budget";
import { fmtMoney } from "../lib/money";
import { mixedFor, storeKeyFor, tidyPayee, type BudgetGroup, type Envelope } from "../lib/money-core.js";
import { toast } from "../lib/toast";
import { BucketForm, dollarsOf } from "./BucketForm";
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
const shelfFor = (p: { hint: string }) => SHELF.find(([re]) => re.test(p.hint || ""))?.[1];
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

/** A split being made: the bucket he touched longest ago takes the rest, so it always comes to the purchase. */
interface Cut { cat: string; amt: string }
export function cutUp(total: number, rows: Cut[], touched: string[]): { auto: string | null; rest: number; of: Record<string, number>; ready: boolean; blank: string | null } {
  const auto = [...rows].reverse().find((r) => !touched.includes(r.cat))?.cat ?? touched.find((c) => rows.some((r) => r.cat === c)) ?? null;
  const cents = (n: number) => Math.round(n * 100), of: Record<string, number> = {};
  let rest = cents(total), blank: string | null = null;
  for (const r of rows) if (r.cat !== auto) { const n = dollarsOf(r.amt) ?? 0; of[r.cat] = n; rest -= cents(n); if (!(n > 0)) blank ??= r.cat; }
  if (auto) of[auto] = rest / 100;
  return { auto, rest: rest / 100, of, blank, ready: rows.length > 1 && !blank && rest > 0 };
}

export function SortCard({ p, v, n = 6, onPicked }: { p: Purchase & { bill?: string | null }; v: SortView; n?: number; onPicked: (id: string) => void }) {
  const { top, rest, mix } = likely(p, v, n), store = storeKeyFor(p), total = Math.abs(p.amount);
  // A store he files more than one way (Walmart…) isn't remembered unless he says so.
  const [more, setMore] = useState(false), [remember, setRemember] = useState(!mix), [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<Cut[] | null>(null), [touched, setTouched] = useState<string[]>([]), [adding, setAdding] = useState(false); // rows: he's splitting it
  useEffect(() => { setMore(false); setRemember(!mix); setBusy(false); setRows(null); setTouched([]); setAdding(false); }, [p.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const nameOf = (k: string) => (k === SKIP ? "Not spending" : v.envelopes.find((e) => e.key === k)?.name ?? "Another bucket");
  const free = (e: unknown) => { setBusy(false); throw e; }; // it didn't save (saves.ts says so): he can tap again
  async function pick(key: string, name: string) {
    if (busy) return; // a fast second tap can't land on the next purchase
    setBusy(true);
    const undo = await sortPurchase(p, key, remember && !!store).catch(free);
    onPicked(p.id);
    toast(key === SKIP ? "✓ Not spending" : `✓ ${name}`, undo);
  }
  function split() {
    setRows(p.parts ? p.parts.map((x) => ({ cat: x.cat, amt: x.amount.toFixed(2) })) : p.cat && p.cat !== SKIP ? [{ cat: p.cat, amt: "" }] : []);
    setTouched(p.parts ? p.parts.map((x) => x.cat) : []);
  }
  // One he typed that now holds the rest keeps what it shows when another takes over.
  const settled = () => { const c = cutUp(total, rows ?? [], touched); return (rows ?? []).map((r) => (r.cat === c.auto && touched.includes(r.cat) ? { ...r, amt: c.rest > 0 ? c.rest.toFixed(2) : "" } : r)); };
  const add = (key: string) => setRows([...settled(), { cat: key, amt: "" }]);
  const flip = (key: string) => { if (rows!.some((r) => r.cat === key)) { setRows(rows!.filter((r) => r.cat !== key)); setTouched((t) => t.filter((c) => c !== key)); } else add(key); };
  const type = (key: string, amt: string) => {
    setRows(settled().map((r) => (r.cat === key ? { ...r, amt } : r)));
    setTouched((t) => [...t.filter((c2) => c2 !== key), key]);
  };
  async function saveSplit() {
    const c = cutUp(total, rows!, touched);
    if (busy || !c.ready) return;
    setBusy(true);
    const parts = [...rows!.filter((r) => r.cat !== c.auto), ...rows!.filter((r) => r.cat === c.auto)].map((r) => ({ cat: r.cat, amount: c.of[r.cat] })); // the rest goes last: if it posts at another amount, that one gives
    const undo = await splitPurchase(p, parts).catch(free);
    onPicked(p.id);
    toast(`✓ Split: ${rows!.map((r) => `${nameOf(r.cat)} ${fmtMoney(c.of[r.cat], true)}`).join(", ")}`, undo);
  }

  const cut = rows && cutUp(total, rows, touched), inCut = (k: string) => !!rows?.some((r) => r.cat === k);
  const press = (k: string, name: string) => (rows ? flip(k) : void pick(k, name));
  const chip = (e: Envelope) => <button key={e.key} className={"mchip" + (rows ? (inCut(e.key) ? " on" : "") : e.key === p.cat || e.key === p.bill ? " on" : "")} aria-pressed={rows ? inCut(e.key) : undefined} onClick={() => press(e.key, e.name)}>{rows && inCut(e.key) && <Icon n="tick" size={14} tone={false} />}{e.name}</button>;
  return (
    <>
      <div className="msort">
        <div className="muted">{short(p.date)}{p.pending ? " · pending" : ""}{p.bill ? " · looks like a bill" : ""}</div>
        <h2>{titleOf(p)}</h2>
        <div className={"mbig" + (p.amount > 0 ? " in" : "")}>{amt(p.amount)}</div>
        {p.parts && !rows && <p className="quiet">{p.parts.map((x) => `${nameOf(x.cat)} ${fmtMoney(x.amount, true)}`).join(" · ")}</p>}
      </div>
      {adding
        ? <BucketForm v={v} month={p.month} group={shelfFor(p)} amount={rows || p.amount > 0 ? undefined : Math.ceil(total)} onCancel={() => setAdding(false)} onDone={(key, name) => { setAdding(false); if (rows) add(key); else void pick(key, name); }} />
        : <>
          {rows && <p className="quiet mcut-ask">{rows.length > 1 ? "Type what each one gets." : "Tap the buckets it goes to."}</p>}
          <div className="mchips">
            {top.map(chip)}
            {rows && rows.filter((r) => r.cat !== SKIP && !top.some((e) => e.key === r.cat) && !(more && rest.some((e) => e.key === r.cat))).map((r) => v.envelopes.find((e) => e.key === r.cat)).filter((e): e is Envelope => !!e).map(chip)}
            {more && rest.map(chip)}
            {(more || !rest.length) && <button className="mchip ghost" onClick={() => setAdding(true)}><Icon n="plus" size={14} tone={false} /> New bucket</button>}
            {!more && rest.length > 0 && <button className="mchip ghost" onClick={() => setMore(true)}>More <Icon n="chevD" size={14} tone={false} /></button>}
            <button className={"mchip ghost" + (inCut(SKIP) ? " on" : "")} aria-pressed={rows ? inCut(SKIP) : undefined} onClick={() => press(SKIP, "")}>{inCut(SKIP) && <Icon n="tick" size={14} tone={false} />}Not spending</button>
            {!rows && p.amount < 0 && <button className="mchip ghost" onClick={split}>{p.parts ? "Change the split" : "Split it"}</button>}
          </div>
          {rows && cut && (
            <div className="mcut">
              {rows.map((r) => <label key={r.cat} className="kv mform"><span>{nameOf(r.cat)}{r.cat === cut.auto && rows.length > 1 && <small>the rest</small>}</span>
                <span className="mamt">$<input aria-label={`${nameOf(r.cat)} gets`} inputMode="decimal" placeholder="0" value={r.cat === cut.auto ? (cut.rest > 0 ? cut.rest.toFixed(2) : "0") : r.amt} onFocus={(e) => e.target.select()} onChange={(e) => type(r.cat, e.target.value)} /></span></label>)}
              {rows.length > 1 && !cut.blank && cut.rest <= 0 && <p className="quiet mnote" role="status">{cut.rest < 0 ? `That's ${fmtMoney(-cut.rest)} more than the purchase.` : `Nothing is left for ${nameOf(cut.auto!)}.`}</p>}
              <div className="sheet-actions"><button className="btn" onClick={() => { setRows(null); setTouched([]); }}>Cancel</button><button className="btn primary" disabled={!cut.ready || busy} onClick={() => void saveSplit()}>Split it</button></div>
            </div>
          )}
        </>}
      {!rows && !adding && store && <label className="kv mremember"><span>{mix ? `Always this for ${titleOf(p)}` : `Remember ${titleOf(p)}`}</span><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /></label>}
      {!rows && !adding && mix && <p className="quiet" style={{ textAlign: "center", marginTop: 6 }}>You've sorted this store more than one way.</p>}
    </>
  );
}
