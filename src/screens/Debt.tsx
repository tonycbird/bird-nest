/* One debt plan (Dec 29, his pick #4). About a minute a month: the day the cards are gone, which one gets the extra,
   and how much sooner each payment made it. He types nothing twice, and Perch never moves money. */
import { useState } from "react";
import { compare, debtStore, guessNote, loanWords, minOf, money, monthYear, monthlyOf, moved, openCards, orderOf, paidWords, payDebt, payoff, saveDebt, setDebtPlan, stale, useCards, useDebtPlan, type Debt } from "../lib/debt";
import { closeOverlay, openOverlay } from "../head/useHead";
import { openSheet, type SheetProps } from "../head/ui/sheets";
import { addDays, keyLabel, today as todayKey } from "../lib/time";
import { setWithUndo, useSetting } from "../lib/settings";
import { toast } from "../lib/toast";
import { I, Icon } from "../ui/Icon";
import { Layer } from "../ui/Layer";

const num = (v: string): number | null => { const n = parseFloat(v.replace(/[^0-9.]/g, "")); return Number.isFinite(n) && n >= 0 ? n : null; };
const PSLF = "https://studentaid.gov/pslf/employer-search";

/** One card or loan: its name, what's left, its rate, the least he can pay. */
export function DebtForm({ d, kind = "card", done }: SheetProps & { d?: Debt; kind?: Debt["kind"] }) {
  const [k, setK] = useState<Debt["kind"]>(d?.kind ?? kind), [f, set] = useState({ name: d?.name ?? "", bal: d ? String(d.balance) : "", rate: d?.rate != null ? String(d.rate) : "", min: d?.min != null ? String(d.min) : "" });
  const at = (x: keyof typeof f) => ({ value: f[x], onChange: (e: React.ChangeEvent<HTMLInputElement>) => set({ ...f, [x]: e.target.value }) }), bal = num(f.bal), ok = !!f.name.trim() && bal != null;
  const save = async () => { if (!ok) return; const { undo } = await saveDebt({ ...(d ? { id: d.id } : {}), name: f.name, kind: k, ...(d && Math.abs(bal! - d.balance) < 0.005 ? {} : { balance: bal! }), rate: num(f.rate), min: num(f.min) }); done(undefined); toast(d ? "Saved" : `${f.name.trim()} is on the plan`, undo); };
  return (
    <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <h2>{d ? d.name : k === "card" ? "Add a card" : "Add a loan"}</h2>
      {!d && <div className="seg db-kind" role="group" aria-label="What is it"><button type="button" className={k === "card" ? "on" : ""} aria-pressed={k === "card"} onClick={() => setK("card")}>Card</button><button type="button" className={k === "loan" ? "on" : ""} aria-pressed={k === "loan"} onClick={() => setK("loan")}>Loan</button></div>}
      <label className="jb-f"><span>Name</span><input className="field" placeholder={k === "card" ? "Visa" : "Student loan"} autoFocus={!d} {...at("name")} /></label>
      <label className="jb-f"><span>What's left on it</span><input className="field" inputMode="decimal" placeholder="$" {...at("bal")} /></label>
      <div className="two db-two">
        <label className="jb-f"><span>Rate, %</span><input className="field" inputMode="decimal" placeholder="17.99" {...at("rate")} /></label>
        <label className="jb-f"><span>{k === "card" ? "Minimum a month" : "Payment a month"}</span><input className="field" inputMode="decimal" placeholder="$" {...at("min")} /></label>
      </div>
      {k === "card" && !f.rate && <p className="quiet db-hint">No rate handy? Leave it. Perch uses the usual 22% until you find it.</p>}
      <div className="sheet-actions">
        {d && <button type="button" className="btn" onClick={async () => { const u = await debtStore.remove(d.id); done(undefined); toast("Taken off the plan", u); }}><I n="trash" /> Take it off</button>}
        <button type="submit" className="btn primary" disabled={!ok}>{d ? "Save" : "Add it"}</button>
      </div>
    </form>
  );
}

/** He paid some. */
function PayForm({ id, done }: SheetProps & { id?: string }) {
  const all = useCards() ?? [], plan = useDebtPlan(), day = todayKey(), cards = orderOf(openCards(all), plan.method), rest = all.filter((d) => d.kind === "loan" && d.balance > 0.5);
  const [pick, setPick] = useState(id ?? ""), [amt, setAmt] = useState(""), to = pick || cards[0]?.id || "", n = num(amt), one = all.find((d) => d.id === to);
  const go = async () => { if (!n || !one) return; const r = await payDebt(one.id, n, all, plan, day); done(undefined); if (r) toast(paidWords(r), r.undo); };
  return (
    <form onSubmit={(e) => { e.preventDefault(); void go(); }}>
      <h2>You paid some</h2>
      <div className="db-picks" role="group" aria-label="On which one">{[...cards, ...rest].map((d) => <button key={d.id} type="button" className={"chip" + (d.id === to ? " on" : "")} aria-pressed={d.id === to} onClick={() => setPick(d.id)}>{d.id === to && <Icon n="check" size={14} tone={false} />}{d.name}</button>)}</div>
      <label className="jb-f"><span>How much</span><input className="field db-big" inputMode="decimal" placeholder="$" autoFocus value={amt} onChange={(e) => setAmt(e.target.value)} /></label>
      <div className="sheet-actions"><button type="submit" className="btn primary" disabled={!n || !one}>Count it</button></div>
    </form>
  );
}
export const openPay = (id?: string) => openSheet(PayForm, { id });

export function DebtSheet() {
  const day = todayKey(), all = useCards(), plan = useDebtPlan();
  if (!all) return null;
  const cards = orderOf(openCards(all), plan.method), gone = all.filter((d) => d.balance <= 0.5), loans = all.filter((d) => d.kind === "loan" && d.balance > 0.5);
  const monthly = monthlyOf(plan, cards), x = payoff(all, monthly, plan.method, day), more = payoff(all, monthly + 25, plan.method, day), need = x.needs;
  const left = cards.reduce((n, d) => n + d.balance, 0), from = all.filter((d) => d.kind === "card").reduce((n, d) => n + Math.max(d.start ?? 0, d.balance), 0), paid = from - left, better = moved(x, more), save = x.ok && more.ok ? x.interest - more.interest : 0;
  const step = (n: number) => void setDebtPlan({ monthly: Math.max(5, Math.round((monthly + n) / 5) * 5) }), note = guessNote(all), both = cards.length > 1 ? compare(cards, monthly, day) : "";
  const when = (id: string) => { const o = x.order.find((y) => y.id === id); return o ? `gone ${monthYear(o.done)}` : ""; };
  const row = (d: Debt, i: number | null, sub: string) => (
    <button key={d.id} className="db-row" onClick={() => void openSheet(DebtForm, { d })}>
      {i != null && <span className={"db-n" + (i === 0 ? " first" : "")} aria-hidden="true">{i + 1}</span>}
      <span className="grow"><b>{d.name}</b><small>{sub}</small></span><b className="mnum">{money(d.balance)}</b><Icon n="chevR" size={15} tone={false} />
    </button>
  );
  return (
    <Layer><div className="scrim" onClick={closeOverlay}>
      <div className="sheet has-x tall debt" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Debt plan">
        <button className="sheet-x" aria-label="Close" onClick={closeOverlay}><Icon n="close" size={18} tone={false} /></button>
        <h2>{cards.length ? (x.ok ? `Cards gone by ${monthYear(x.done).replace(" ", "\u00a0")}` : "The cards aren't going down") : gone.some((d) => d.kind === "card") ? "Your cards are paid off" : "Your debt plan"}</h2>
        <p className="lede">{cards.length ? (x.ok ? `${money(left)} to go. About ${money(x.interest)} of interest on the way.` : `${money(monthly)} a month doesn't cover it. The minimums come to ${money(need)}.`) : gone.some((d) => d.kind === "card") ? "Every one. That money is yours now." : "Add each card once. Perch works out the day they're gone, and which one to pay first."}</p>
        {cards.length > 0 && <>
          {paid >= 1 && <div className="db-prog"><div className="db-bar" role="img" aria-label={`${Math.round((paid / from) * 100)}% paid off`}><i style={{ width: `${Math.max(3, Math.round((paid / from) * 100))}%` }} /></div><small>{money(paid)} paid off so far</small></div>}
          <div className="db-month">
            <span className="db-l">{plan.monthly == null ? "Just the minimums, each month" : "You pay, each month"}</span>
            <div className="db-step"><button className="iconbtn" aria-label="$25 less a month" onClick={() => step(-25)} disabled={monthly - 25 < Math.min(need, monthly)}><Icon n="minus" size={18} tone={false} /></button><b className="mnum" aria-live="polite">{money(monthly)}</b><button className="iconbtn" aria-label="$25 more a month" onClick={() => step(25)}><Icon n="plus" size={18} tone={false} /></button></div>
            {better && <small>{money(25)} more: {better}{save >= 1 ? `, ${money(save)} saved` : ""}</small>}
          </div>
          <div className="lbl hu-lbl">{cards.length > 1 ? "In this order" : "Your card"}</div>
          <div className="db-list">{cards.map((d, i) => row(d, cards.length > 1 ? i : null, [cards.length > 1 ? (i === 0 ? `Gets the extra: ${money(x.toTarget)} a month` : `${money(minOf(d))} a month for now`) : d.rate != null ? `${d.rate}%` : "", when(d.id)].filter(Boolean).join(" · ")))}</div>
          {both && !/^Both ways/.test(both) && <div className="db-way"><div className="seg" role="group" aria-label="Which first"><button className={plan.method === "snowball" ? "on" : ""} aria-pressed={plan.method === "snowball"} onClick={() => void setDebtPlan({ method: "snowball" })}>Smallest first</button><button className={plan.method === "avalanche" ? "on" : ""} aria-pressed={plan.method === "avalanche"} onClick={() => void setDebtPlan({ method: "avalanche" })}>Highest rate first</button></div><p className="quiet">{both}</p></div>}
          {note && <p className="quiet db-note">{note}</p>}
        </>}
        <div className="sheet-actions db-acts">
          <button className={"btn" + (all.length ? "" : " primary")} onClick={() => void openSheet(DebtForm, {})}><I n="plus" tone={false} /> {all.length ? "Add one" : "Add a card"}</button>
          {cards.length + loans.length > 0 && <button className="btn primary" onClick={() => void openPay()}><I n="check" tone={false} /> I paid some</button>}
        </div>
        {loans.length > 0 && <>
          <div className="lbl hu-lbl">Loans</div>
          <div className="db-list">{loans.map((d) => row(d, null, loanWords(d, day)))}</div>
          {loans.some((d) => /student|school|college|sallie|nelnet|mohela|aidvantage/i.test(d.name)) && <div className="lw-fix db-pslf"><Icon n="idea" size={18} /><div><b>Check forgiveness before you pay extra here.</b><p>If the loan is federal and in the name of whoever works full time for a church or nonprofit, what's left can be wiped out after 120 payments.</p><a className="btn sm" href={PSLF} target="_blank" rel="noreferrer">Look up the employer</a></div></div>}
        </>}
        {gone.length > 0 && <><div className="lbl hu-lbl">Paid off</div><div className="db-list">{gone.map((d) => <button key={d.id} className="db-row" onClick={() => void openSheet(DebtForm, { d })}><span className="grow"><b>{d.name}</b></span><Icon n="check" size={17} tone={false} /></button>)}</div></>}
      </div>
    </div></Layer>
  );
}

/** Once a month, on Today: "What's the Visa balance?" He types the number and it's done. */
export function DebtAsk({ today }: { today: string }) {
  const all = useCards(), plan = useDebtPlan(), later = useSetting<string>("debtlater", ""), [v, setV] = useState("");
  const d = all && later <= today ? stale(all, today)[0] : undefined;
  if (!d || !all) return null;
  const n = num(v), save = async () => { if (n == null) return; setV(""); const before = payoff(all, monthlyOf(plan, all), plan.method, today), { debt, undo } = await saveDebt({ id: d.id, name: d.name, balance: n }), now = all.map((y) => (y.id === d.id ? debt : y)), x = payoff(now, monthlyOf(plan, now), plan.method, today), mv = before.ok && x.ok ? moved(before, x) : "", diff = d.balance - n; toast(n <= 0.5 ? `${d.name} is paid off!` : `${diff >= 1 ? `${money(diff)} less than last time.` : diff <= -1 ? `${money(-diff)} more than last time.` : "Same as last time."}${x.ok && !stale(now, today).length ? ` ${mv ? "Now" : "Still"} ${monthYear(x.done)}.` : ""}`, undo); };
  return (
    <form className="nx nx-strip dd-strip dd-ask db-ask" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <span className="nx-l">Cards</span><span className="nx-t" />
      <span className="nx-ic"><Icon n="coin" size={16} /></span>
      <span className="dd-body"><b>What's the {d.name} balance?</b><small>Last: {money(d.balance)}, {keyLabel(d.at).split(" · ")[1]}</small>
        <span className="dd-chips"><input className="field" inputMode="decimal" placeholder="$" aria-label={`${d.name} balance`} value={v} onChange={(e) => setV(e.target.value)} /><button className="chip" type="submit" disabled={n == null}>Save</button><button className="chip" type="button" onClick={async () => { toast("I'll ask in a few days", await setWithUndo("debtlater", addDays(today, 3))); }}>Later</button></span>
      </span>
    </form>
  );
}
/** The row on Money and Bills. */
export function DebtRow({ cls = "kv mtx" }: { cls?: string }) {
  const all = useCards(), plan = useDebtPlan(), cards = openCards(all ?? []), x = cards.length ? payoff(all ?? [], monthlyOf(plan, cards), plan.method, todayKey()) : null;
  return <button className={cls} onClick={() => openOverlay("debt")}><span><I n="target" /> Debt plan</span><span className="muted">{x?.ok ? monthYear(x.done) : ""} <I n="chevR" /></span></button>;
}
