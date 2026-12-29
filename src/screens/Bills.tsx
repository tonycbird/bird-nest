/* Bills that can't slip (Dec 10): a line under the coach when a bill is due in the next two days or is late,
   and a sheet with the coming bills: Paid / Due / Late in words (never color alone), one tap to say "paid". */
import { useSyncExternalStore } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { dueBills, markBillPaid, type DueBill } from "../lib/budget";
import { fmtMoney } from "../lib/money";
import { useFocus } from "../lib/focus";
import { addDays, keyLabel } from "../lib/time";
import { useToast } from "../lib/toast";
import { Layer } from "../ui/Layer";
import { Icon } from "../ui/Icon";
import { DebtRow } from "./Debt";

let open = false;
const subs = new Set<() => void>();
export function openBills(on = true) { open = on; subs.forEach((f) => f()); }
const useOpen = () => useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb); }; }, () => open, () => open);

const k = (c: string) => ({ "--k": c } as React.CSSProperties);
const short = (day: string) => keyLabel(day).split(" · ")[0];
export function whenWords(b: DueBill, today: string): string {
  if (b.looks) return "Looks paid · it's in the bank";
  if (b.paid) return "Paid";
  if (b.date < today) return `Late · was due ${keyLabel(b.date).split(" · ")[1]}`;
  if (b.date === today) return "Due today";
  if (b.date === addDays(today, 1)) return "Due tomorrow";
  return `Due ${short(b.date)} ${keyLabel(b.date).split(" · ")[1]}`;
}

/** What the line says, or null: late bills first, then ones due in the next two days. */
export function billsLineText(bills: DueBill[], today: string): string | null {
  const soon = bills.filter((b) => !b.paid && b.date >= addDays(today, -7) && b.date <= addDays(today, 2)); // a week late at most: older ones wait in the sheet
  if (!soon.length) return null;
  if (soon.length === 1) {
    const b = soon[0];
    return `${b.name} · ${fmtMoney(b.amount, true)} · ${b.date < today ? "late" : b.date === today ? "due today" : b.date === addDays(today, 1) ? "due tomorrow" : "due " + short(b.date)}`;
  }
  const late = soon.filter((b) => b.date < today).length;
  const total = soon.reduce((a, b) => a + b.amount, 0);
  return `${soon.length} bills · ${fmtMoney(total, true)}${late ? ` · ${late} late` : ""}`;
}

export function BillsLine({ today }: { today: string }) {
  const f = useFocus();
  const on = useOpen();
  const bills = useLiveQuery(() => (f.bills ? dueBills(today, 14, 31) : Promise.resolve([] as DueBill[])), [today, f.bills], [] as DueBill[]);
  const text = f.bills ? billsLineText(bills, today) : null;
  return (
    <>
      {text && (
        <button className="nx nx-strip" style={k("var(--c-money)")} onClick={() => openBills()} aria-label={`${text}. Open bills`}>
          <span className="nx-l">Bills</span><span className="nx-t" />
          <span className="nx-ic"><Icon n="bill" size={16} /></span>
          <b>{text}</b><Icon n="chevR" size={16} tone={false} />
        </button>
      )}
      {on && <BillsSheet today={today} bills={bills} onClose={() => openBills(false)} />}
    </>
  );
}

function BillsSheet({ today, bills, onClose }: { today: string; bills: DueBill[]; onClose: () => void }) {
  const toast = useToast();
  const late = bills.filter((b) => !b.paid && b.date < today && b.date >= addDays(today, -14));
  const soon = bills.filter((b) => !b.paid && b.date >= today);
  const paid = bills.filter((b) => b.paid && b.date >= addDays(today, -10));
  const paidIt = async (b: DueBill) => { const undo = await markBillPaid(b); toast(`Paid · ${b.name}`, undo); };
  const row = (b: DueBill) => (
    <div key={b.id + b.date} className="bill-r">
      <div className="bill-t"><b>{b.name}</b><small>{whenWords(b, today)}</small></div>
      <span className="bill-a">{fmtMoney(b.amount, true)}</span>
      {!b.paid || b.looks ? <button className="btn" onClick={() => void paidIt(b)} aria-label={`Mark ${b.name} paid`}>Mark paid</button> : <span className="bill-ok"><Icon n="check" size={16} tone={false} /> Paid</span>}
    </div>
  );
  return (
    <Layer><div className="scrim" onClick={onClose}>
      <div className="sheet has-x" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Bills">
        <button className="sheet-x" aria-label="Close" onClick={onClose}><Icon n="close" size={18} tone={false} /></button>
        <h2>Bills</h2>
        {late.length > 0 && <><div className="lbl">Late</div>{late.map(row)}</>}
        <div className="lbl" style={{ marginTop: late.length ? 16 : 0 }}>Coming up</div>
        {soon.length ? soon.map(row) : <p className="quiet">Nothing due in the next two weeks.</p>}
        {paid.length > 0 && <><div className="lbl" style={{ marginTop: 16 }}>Paid lately</div>{paid.map(row)}</>}
        <div className="card db-link" onClick={onClose}><DebtRow /></div>
        <p className="quiet" style={{ marginTop: 14 }}>Perch checks the bank a few times a day and marks bills paid by itself. It buzzes two days before and the morning a bill is due.</p>
      </div>
    </div></Layer>
  );
}
