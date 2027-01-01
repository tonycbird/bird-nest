import { useEffect, useState } from "react";
import { DayField } from "../ui/DayPicker";
import { coverBucket, removeBill, saveBill, setPlanAmount, SKIP, useBudget, useOlder, usePlan, wholeOf, type Purchase } from "../lib/budget";
import { amt, SortCard, titleOf } from "../ui/SortCard";
import { BucketForm } from "../ui/BucketForm";
import { fmtMoney } from "../lib/money";
import { GROUP_NAMES, type Bill, type Trends, type Why } from "../lib/money-core.js";
import { addDays as addDay, today } from "../lib/time";
import { useToast } from "../lib/toast";
import { I, Icon } from "../ui/Icon";
import { Layer } from "../ui/Layer";

/* Money (Phase 7): the two sheets behind the Money screen. One sorts purchases one at a time with a
   tap; the other shows an envelope's month and lets him change what it gets. */

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const short = (iso: string) => `${MON[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;
function Frame(props: { label: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <Layer><div className="scrim" onClick={props.onClose}>
      <div className="sheet has-x msheet money" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={props.label}>
        <button className="sheet-x" aria-label="Close" onClick={props.onClose}><Icon n="close" size={18} tone={false} /></button>
        {props.children}
      </div>
    </div></Layer>
  );
}

/** Sort purchases with one tap each. `ids` = just these (re-sorting); otherwise everything still unsorted, newest first. */
export function SortSheet(props: { month?: string; ids?: string[]; older?: boolean; onClose: () => void }) {
  const b = useBudget(props.month), all = useOlder(!!props.older); // older: the last two months, before a fresh start
  const [done, setDone] = useState<string[]>([]);
  const queue = !b ? [] : props.older ? all ?? [] : props.ids ? b.purchases.filter((p) => props.ids!.includes(p.txn ?? p.id) && !done.includes(p.txn ?? p.id)) : b.purchases.filter((p) => !p.cat);
  const p = queue[0] && wholeOf(queue[0]); // one he split opens as the whole purchase
  useEffect(() => { if (b && !p && (!props.older || all)) props.onClose(); }, [b, p, all]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!b || !p) return null;
  return (
    <Frame label="Sort purchases" onClose={props.onClose}>
      <div className="date">{props.ids ? "Sort" : `To sort · ${queue.length}`}</div>
      <SortCard key={p.id} p={p} v={b} onPicked={(id) => setDone((d) => [...d, id])} />
    </Frame>
  );
}

/** Add a bucket. */
export function BucketSheet(props: { month: string; onClose: () => void }) {
  const b = useBudget(props.month);
  if (!b) return null;
  return <Frame label="New bucket" onClose={props.onClose}><h2>New bucket</h2><BucketForm v={b} month={props.month} onDone={props.onClose} onCancel={props.onClose} /></Frame>;
}

/** One bucket in a month: what it gets (tap to change), what's gone, what's left, its bills and purchases. */
export function EnvelopeSheet(props: { month?: string; envKey: string; onClose: () => void; onSort: (ids: string[]) => void; onBill: (id?: string, cat?: string) => void }) {
  const b = useBudget(props.month);
  const toast = useToast();
  const row = b?.bm.rows.find((r) => r.key === props.envKey);
  const env = b?.envelopes.find((e) => e.key === props.envKey);
  const planned = row?.planned ?? 0;
  const [val, setVal] = useState<string | null>(null), [edit, setEdit] = useState(false);
  if (!b || !env) return null;
  if (edit) return (
    <Frame label={`Change ${env.name}`} onClose={props.onClose}><h2>Bucket</h2>
      <BucketForm v={b} month={b.month} bucket={env} bills={b.bills.filter((x) => x.categoryId === env.key && x.type === "expense").length} onDone={(k) => { setEdit(false); if (!k) props.onClose(); }} onCancel={() => setEdit(false)} />
    </Frame>
  );
  const items = b.purchases.filter((p) => p.cat === props.envKey);
  const spent = row?.spent ?? 0, avail = row?.avail ?? planned, left = Math.round((avail - spent) * 100) / 100;
  const carry = Math.round((avail - planned) * 100) / 100;
  const usual = b.usual[props.envKey] ?? 0;
  const shown = val ?? String(planned);

  async function save() {
    if (val == null) return;
    const typed = val.replace(/[$,\s]/g, ""), n = Number(typed);
    setVal(null);
    if (!typed || !Number.isFinite(n) || n === planned) return; // an emptied box is a change of mind, not $0
    const undo = await setPlanAmount(b!.month, props.envKey, n);
    toast(`✓ ${env!.name} · ${fmtMoney(n, true)}`, undo);
  }

  // Over: who can cover it? What's left to budget first, then the buckets with the most to give.
  const need = left < -0.5 && b.month >= b.day.slice(0, 7) ? -left : 0;
  const givers: { key: string | null; name: string; has: number }[] = !need ? [] : [
    ...(b.bm.toBudget >= 1 ? [{ key: null, name: "Left to budget", has: b.bm.toBudget }] : []),
    ...b.bm.rows.filter((r) => r.key !== env.key && !b.bills.some((x) => x.categoryId === r.key && x.type === "expense") && Math.min(r.left, r.planned) >= 1).map((r) => ({ key: r.key, name: r.name, has: Math.min(r.left, r.planned) })).sort((x, y) => y.has - x.has),
  ].slice(0, 5);
  async function cover(g: (typeof givers)[number]) {
    const n = Math.round(Math.min(need, g.has) * 100) / 100;
    const undo = await coverBucket(b!.month, props.envKey, g.key, n);
    toast(`✓ ${fmtMoney(n, true)} from ${g.key ? g.name : "what's left to budget"}`, undo);
  }

  return (
    <Frame label={env.name} onClose={props.onClose}>
      <h2>{env.name}</h2>
      <div className="kv"><span>Planned</span>
        <span className="mamt">$<input aria-label={`${env.name} planned`} inputMode="decimal" value={shown} onChange={(e) => setVal(e.target.value)} onBlur={() => void save()} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} /></span></div>
      {Math.abs(carry) >= 0.01 && <div className="kv"><span className="muted">From last month</span><span className="muted mnum">{fmtMoney(carry)}</span></div>}
      <div className="kv"><span className="muted">Spent</span><span className="muted mnum">{fmtMoney(spent, true)}</span></div>
      <div className="kv"><span>Left</span><b className={"mnum" + (left < -0.5 ? " mneg" : "")}>{fmtMoney(left, true)}</b></div>
      {usual > 0 && <div className="kv"><span className="muted">Usual month</span><span className="muted mnum">{fmtMoney(usual, true)}</span></div>}
      {givers.length > 0 && <>
        <div className="lbl">Cover it from</div>
        <div className="mchips cover">{givers.map((g) => <button key={g.key ?? "left"} className="mchip" onClick={() => void cover(g)}>{g.name} <small>{fmtMoney(g.has, true)}</small></button>)}</div>
      </>}
      {row && row.bills.length > 0 && <>
        <div className="lbl">Bills</div>
        {row.bills.map((x) => (
          <button key={x.id + x.date} className="kv mtx mbill" onClick={() => props.onBill(x.id)}><span><span className="mday">{short(x.date)}</span>{x.name}</span><span className="mnum">{x.paid ? <I n="check" /> : null} {fmtMoney(x.amount)} <I n="edit" /></span></button>
        ))}
      </>}
      <div className="mrowbtns">
        <button className="btn sm madd" onClick={() => props.onBill(undefined, props.envKey)}><I n="plus" tone={false} /> Bill</button>
        <button className="btn sm madd" onClick={() => setEdit(true)}><I n="edit" tone={false} /> Edit bucket</button>
      </div>
      {items.length > 0 && <>
        <div className="lbl">Purchases</div>
        {items.map((p) => (
          <button key={p.id} className="kv mtx" onClick={() => props.onSort([p.txn ?? p.id])}>
            <span><span className="mday">{short(p.date)}</span>{titleOf(p)}{p.txn && <span className="mcat">part of {fmtMoney(Math.abs(p.of!))}</span>}</span><span className="mnum">{amt(p.amount)}</span>
          </button>
        ))}
      </>}
    </Frame>
  );
}

/** Everything this month on the budget account, searchable by store, bucket or amount; tap one to re-sort. */
export function PurchasesSheet(props: { month?: string; onClose: () => void; onSort: (ids: string[]) => void }) {
  const b = useBudget(props.month);
  const [q, setQ] = useState("");
  if (!b) return null;
  const names = new Map(b.envelopes.map((e) => [e.key, e.name]));
  const qq = q.trim().toLowerCase().replace(/^\$/, "");
  const label = (p: Purchase) => (p.cat === SKIP ? "Not spending" : (p.cat && names.get(p.cat)) || "To sort");
  const rows = b.purchases.filter((p) => !qq || (p.merchant || "").toLowerCase().includes(qq) || titleOf(p).toLowerCase().includes(qq) || p.name.toLowerCase().includes(qq) || label(p).toLowerCase().includes(qq) || Math.abs(p.amount).toFixed(2).includes(qq));
  const out = Math.round(-rows.filter((p) => p.amount < 0 && p.cat !== SKIP).reduce((a, p) => a + p.amount, 0) * 100) / 100;
  return (
    <Frame label="Purchases" onClose={props.onClose}>
      <h2>Purchases</h2>
      <input className="field" type="search" placeholder="Store, bucket or amount" aria-label="Search purchases" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="msum">{rows.length} · {fmtMoney(out, true)} out</div>
      {rows.slice(0, 300).map((p) => (
        <button key={p.id} className="kv mtx" onClick={() => props.onSort([p.txn ?? p.id])}>
          <span className="mline"><span className="mday">{short(p.date)}</span><span className="mname">{titleOf(p)}</span><span className={"mcat" + (p.cat ? "" : " todo")}>{label(p)}</span></span>
          <span className="mnum">{amt(p.amount)}</span>
        </button>
      ))}
      {rows.length === 0 && <p className="quiet" style={{ marginTop: 10 }}>Nothing matches.</p>}
    </Frame>
  );
}

const WHY: Record<Why, string> = { bill: "bill", yours: "yours", usual: "usual", target: "goal", spent: "spent so far", trim: "trimmed", extra: "extra", zero: "none" };
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const ago = (m: string, n: number) => { const d = new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 - n, 1); return MON[d.getMonth()]; };

/** The suggested budget for a month, next to what's planned now, with why (bill · usual · trimmed · extra). */
export function SuggestSheet(props: { month: string; onClose: () => void }) {
  const b = useBudget(props.month);
  const toast = useToast();
  if (!b) return null;
  const sg = b.suggestion;
  const now = b.plan.amounts;
  const custom = new Map(b.groups.map((g) => [g.id, g.name]));
  const rows = b.bm.rows.filter((r) => (sg.amounts[r.key] ?? 0) > 0 || (now[r.key] ?? 0) > 0 || sg.why[r.key]);
  const groups = [...new Set(rows.map((r) => r.group))];
  const total = Math.round(Object.values(sg.amounts).reduce((a, x) => a + x, 0) * 100) / 100;
  const ref = b.day.slice(0, 7);
  const same = rows.every((r) => Math.abs((sg.amounts[r.key] ?? 0) - (now[r.key] ?? 0)) < 0.01);

  async function use() {
    const undo = await usePlan(props.month, sg.amounts, sg.mine);
    toast(`✓ ${MONTHS[Number(props.month.slice(5, 7)) - 1]} · suggested budget`, undo);
    props.onClose();
  }

  return (
    <Frame label="Suggested budget" onClose={props.onClose}>
      <h2>Suggested budget</h2>
      <p className="quiet">Bills as billed · everyday at your usual ({ago(ref, 3)}–{ago(ref, 1)}){sg.to ? " · the rest to the Emergency Fund" : ""}</p>
      <div className="kv"><span>In</span><span className="mnum">{fmtMoney(sg.income, true)}</span></div>
      <div className="kv"><span>Suggested</span><span className="mnum">{fmtMoney(total, true)}</span></div>
      <div className="kv"><span>Left to budget</span>{sg.over > 0 ? <b className="mnum mneg">{fmtMoney(sg.over, true)} over</b> : sg.left > 0 ? <b className="mnum">{fmtMoney(sg.left, true)}</b> : <b className="mnum"><I n="check" /> $0</b>}</div>
      {sg.over > 0 && <p className="quiet mnote">Wants trimmed up to ¼. The rest is your call.</p>}
      {sg.left > 0 && <p className="quiet mnote">Give the rest a job.</p>}
      {groups.map((g) => (
        <section key={g}>
          <div className="mgroup">{custom.get(g) ?? GROUP_NAMES[g] ?? "Other"}</div>
          {rows.filter((r) => r.group === g).map((r) => {
            const to = sg.amounts[r.key] ?? 0, was = now[r.key] ?? 0, why = sg.why[r.key];
            return (
              <div key={r.key} className="kv msug">
                <span>{r.name}{why && <span className={"mwhy" + (why === "trim" || why === "extra" ? " on" : "")}>{WHY[why]}</span>}</span>
                <span className="mnum">{Math.abs(to - was) >= 0.01 && <s className="mwas">{fmtMoney(was, true)}</s>} <b>{fmtMoney(to, true)}</b></span>
              </div>
            );
          })}
        </section>
      ))}
      <div className="sheet-actions">
        <button className="btn" onClick={props.onClose}>Not now</button>
        <button className="btn primary" disabled={same} onClick={() => void use()}>{same ? <><I n="check" /> In use</> : "Use it"}</button>
      </div>
    </Frame>
  );
}

/** This month against his usual, per everyday envelope: a brass bar for what's gone, a tick for where
    the usual month would be by today. "Ahead" only when clearly past it; nothing red, nothing naggy. */
export function TrendsSheet({ t, month, onClose, onOpen }: { t: Trends; month: string; onClose: () => void; onOpen: (key: string) => void }) {
  const rows = t.rows;
  const label = (r: Trends["rows"][number]) => (r.usual > 0 ? `usual ${fmtMoney(r.usual, true)}` : "new this month");
  return (
    <Frame label="Compared with usual" onClose={onClose}>
      <h2>Compared with usual</h2>
      <div className="kv"><span className="muted">{MONTHS[Number(month.slice(5, 7)) - 1]} so far</span>
        <span className="muted mnum">{fmtMoney(t.total.now, true)} · usual by now {fmtMoney(t.total.byNow, true)}</span></div>
      {rows.map((r) => {
        const top = Math.max(r.usual, r.now, 1);
        return (
          <div key={r.id} className="mrow tap" role="button" onClick={() => onOpen(r.id)}>
            <div className="kv"><span>{r.name}{r.ahead && <span className="mtag">ahead</span>}</span><b className="mnum">{fmtMoney(r.now, true)}</b></div>
            <div className="mtrend" aria-hidden="true"><span style={{ width: `${Math.round((r.now / top) * 100)}%` }} />{r.usual > 0 && <i style={{ left: `${Math.min(99, Math.round((r.byNow / top) * 100))}%` }} />}</div>
            <div className="msub">{label(r)}</div>
          </div>
        );
      })}
      <p className="quiet" style={{ marginTop: 8 }}>Usual = the middle of the last 3 months. The tick is where a usual month is by today.</p>
    </Frame>
  );
}

const OFTEN: [string, string][] = [["monthly", "Every month"], ["biweekly", "Every 2 weeks"], ["quarterly", "Every 3 months"], ["semiannual", "Every 6 months"], ["yearly", "Once a year"]];
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** The next date in a 2-week series (any date in it works as the anchor). */
function nextInSeries(anchor: string, from: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(anchor)) return from;
  let d = anchor;
  const step = (x: string, n: number) => addDay(x, n);
  while (d < from) d = step(d, 14);
  while (step(d, -14) >= from) d = step(d, -14);
  return d;
}

/** Add or change a bill (or a paycheck): name, amount, how often, when, and its envelope. */
export function BillSheet(props: { id?: string; cat?: string; income?: boolean; onClose: () => void }) {
  const b = useBudget();
  if (!b) return null;
  return <BillForm {...props} b={b} />;
}
function BillForm(props: { id?: string; cat?: string; income?: boolean; onClose: () => void; b: NonNullable<ReturnType<typeof useBudget>> }) {
  const b = props.b;
  const toast = useToast();
  const bill: Bill | undefined = b.bills.find((x) => x.id === props.id);
  const income = bill ? bill.type === "income" : !!props.income;
  const day = today();
  const [f, setF] = useState(() => ({
    name: bill?.name ?? "", amount: bill ? String(bill.amount) : "",
    cadence: bill ? (bill.cadence && OFTEN.some(([k]) => k === bill.cadence) ? bill.cadence : "monthly") : income ? "biweekly" : "monthly",
    dueDay: String(bill?.dueDay || Number(day.slice(8, 10))), dueMonth: String(bill?.dueMonth || Number(day.slice(5, 7))),
    anchor: bill?.anchorDate ? nextInSeries(bill.anchorDate, day) : day, cat: bill?.categoryId ?? props.cat ?? "",
  }));
  if (props.id && !bill) return null;
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const envs = b.envelopes.filter((e) => !e.archived && !b.income.has(e.key)).sort((x, y) => x.name.localeCompare(y.name));
  const amount = Number(f.amount.replace(/[$,\s]/g, ""));
  const ok = f.name.trim().length > 0 && Number.isFinite(amount) && amount > 0 && (income || !!f.cat);

  async function save() {
    if (!ok) return;
    const cad = f.cadence;
    const undo = await saveBill({
      id: bill?.id, type: income ? "income" : "expense", name: f.name.trim().slice(0, 80), amount,
      cadence: cad, dueDay: cad === "biweekly" ? 0 : Math.min(31, Math.max(1, Number(f.dueDay) || 1)),
      dueMonth: cad === "quarterly" || cad === "semiannual" || cad === "yearly" ? Math.min(12, Math.max(1, Number(f.dueMonth) || 1)) : null,
      anchorDate: cad === "biweekly" ? f.anchor : "", categoryId: income ? "" : f.cat, variesBy: bill?.variesBy ?? 0,
    });
    toast(`✓ ${f.name.trim()}`, undo);
    props.onClose();
  }
  async function remove() {
    if (!bill) return;
    const undo = await removeBill(bill.id);
    toast(`🗑 ${bill.name}`, undo);
    props.onClose();
  }

  return (
    <Frame label={bill ? `Edit ${bill.name}` : income ? "New paycheck" : "New bill"} onClose={props.onClose}>
      <h2>{bill ? (income ? "Paycheck" : "Bill") : income ? "New paycheck" : "New bill"}</h2>
      <input className="field" placeholder={income ? "Whose paycheck" : "Bill name"} aria-label="Name" value={f.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} />
      <div className="kv mform"><span>Amount</span><span className="mamt">$<input aria-label="Amount" inputMode="decimal" value={f.amount} placeholder="0" onChange={(e) => set({ amount: e.target.value })} /></span></div>
      <div className="kv mform"><span>How often</span>
        <select className="field sm mselect" aria-label="How often" value={f.cadence} onChange={(e) => set({ cadence: e.target.value })}>{OFTEN.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
      {f.cadence === "biweekly"
        ? <div className="kv mform"><span>{income ? "A payday" : "A due date"}</span><DayField label={income ? "A payday" : "A due date"} className="df-in" value={f.anchor} min={null} onPick={(d) => { if (d) set({ anchor: d }); }} /></div>
        : <div className="kv mform"><span>Day</span><input className="field sm mday-in" aria-label="Day of the month" inputMode="numeric" value={f.dueDay} maxLength={2} onChange={(e) => set({ dueDay: e.target.value.replace(/\D/g, "") })} /></div>}
      {(f.cadence === "quarterly" || f.cadence === "semiannual" || f.cadence === "yearly") &&
        <div className="kv mform"><span>{f.cadence === "yearly" ? "Month" : "Starting"}</span>
          <select className="field sm mselect" aria-label="Month" value={f.dueMonth} onChange={(e) => set({ dueMonth: e.target.value })}>{MONTH_NAMES.map((m, i) => <option key={m} value={String(i + 1)}>{m}</option>)}</select></div>}
      {!income && <div className="kv mform"><span>Bucket</span>
        <select className="field sm mselect" aria-label="Bucket" value={f.cat} onChange={(e) => set({ cat: e.target.value })}>
          {!f.cat && <option value="">Pick one</option>}
          {envs.map((e) => <option key={e.key} value={e.key}>{e.name}</option>)}
        </select></div>}
      <div className="sheet-actions">
        {bill && <button className="btn" aria-label="Remove" style={{ flex: "none" }} onClick={() => void remove()}><I n="trash" /></button>}
        <button className="btn" onClick={props.onClose}>Cancel</button>
        <button className="btn primary" disabled={!ok} onClick={() => void save()}>Save</button>
      </div>
    </Frame>
  );
}

/** The paychecks behind each payday (tap one to change it). */
export function PaychecksSheet(props: { onClose: () => void; onBill: (id?: string) => void }) {
  const b = useBudget();
  if (!b) return null;
  const pay = b.bills.filter((x) => x.type === "income");
  return (
    <Frame label="Paychecks" onClose={props.onClose}>
      <h2>Paychecks</h2>
      {pay.map((x) => (
        <button key={x.id} className="kv mtx" onClick={() => props.onBill(x.id)}>
          <span className="mname">{x.name}</span><span className="mnum">{fmtMoney(x.amount)} <span className="muted">{x.cadence === "biweekly" ? "· 2 wks" : ""}</span> <I n="edit" /></span>
        </button>
      ))}
      <button className="btn sm madd" onClick={() => props.onBill(undefined)}><I n="plus" tone={false} /> Paycheck</button>
    </Frame>
  );
}
