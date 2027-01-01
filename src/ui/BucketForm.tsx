/* A bucket (Dec 31): its name, the group it's in, what it gets this month, and whether what's left waits for the next one.
   On its own in Money, and inside a purchase when there's no bucket for it yet. */
import { useState } from "react";
import { bucketName, hideBucket, saveBucket } from "../lib/budget";
import { GROUP_NAMES, GROUP_ORDER, type BudgetGroup, type Envelope } from "../lib/money-core.js";
import { toast } from "../lib/toast";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** The groups a bucket can go in: the built-in ones, then his own. Never income. */
export const bucketGroups = (groups: BudgetGroup[]) => [...GROUP_ORDER.map((id) => ({ id, name: GROUP_NAMES[id] })), ...groups.filter((g) => !g.isIncome && !GROUP_ORDER.includes(g.id)).map((g) => ({ id: g.id, name: g.name }))];
export const dollarsOf = (s: string) => { const n = Number(s.replace(/[$,\s]/g, "")); return s.trim() && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null; };

export function BucketForm(props: {
  v: { envelopes: Envelope[]; groups: BudgetGroup[] }; month: string;
  bucket?: Envelope; bills?: number;              // the one he's changing, and how many bills are paid from it
  group?: string; amount?: number;                // a new one: where it likely goes, what it likely gets
  onDone: (key: string, name: string) => void; onCancel: () => void;
}) {
  const { v, bucket: b, month } = props, list = bucketGroups(v.groups);
  const [name, setName] = useState(b?.name ?? ""), [group, setGroup] = useState(list.some((g) => g.id === (b?.group ?? props.group)) ? (b?.group ?? props.group)! : "personal");
  const [keep, setKeep] = useState(!!b?.rollover), [amount, setAmount] = useState(props.amount ? String(props.amount) : ""), [busy, setBusy] = useState(false);
  const typed = bucketName(name).toLowerCase(), same = typed ? v.envelopes.find((e) => e.key !== b?.key && bucketName(e.name).toLowerCase() === typed) : undefined;
  const away = b ? [] : v.envelopes.filter((e) => e.archived && list.some((g) => g.id === e.group)), n = dollarsOf(amount), taken = !!same && (!same.archived || !!b);
  const ok = !!typed && !taken && (!amount.trim() || n !== null) && !busy;

  const free = (e: unknown) => { setBusy(false); throw e; }; // it didn't save (saves.ts says so): he can tap again
  async function save(as?: Envelope) {
    if (as ? busy : !ok) return;
    setBusy(true);
    const said = as?.name ?? bucketName(name);
    const { key, undo } = await saveBucket(as ? { name: as.name, group: as.group } : { key: b?.key, name, group, rollover: keep, ...(!b && n !== null && amount.trim() ? { amount: n, month } : {}) }).catch(free);
    toast(b ? `✓ ${said}` : as || same ? `✓ ${said} is back` : `✓ ${said} added`, undo);
    props.onDone(key, said);
  }
  async function putAway() {
    if (!b || busy) return;
    setBusy(true);
    const undo = await hideBucket(b.key).catch(free);
    if (!undo) { setBusy(false); return; }
    toast(`${b.name} put away`, undo);
    props.onDone("", b.name);
  }

  return (
    <div className="bform">
      <input className="field" placeholder="Bucket name" aria-label="Bucket name" value={name} maxLength={40} autoFocus={!b} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void save(); }} />
      {taken && <p className="quiet mnote" role="status">You already have {same!.name}.</p>}
      <div className="kv mform"><span>Group</span>
        <select className="field sm mselect" aria-label="Group" value={group} onChange={(e) => setGroup(e.target.value)}>{list.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></div>
      {!b && <div className="kv mform"><span>In {MONTHS[Number(month.slice(5, 7)) - 1]}</span><span className="mamt">$<input aria-label="Planned" inputMode="decimal" placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value)} /></span></div>}
      <label className="kv mform"><span>What's left waits for next month</span><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /></label>
      {away.length > 0 && !typed && <>
        <div className="lbl">Or bring one back</div>
        <div className="mchips bform-back">{away.slice(0, 8).map((e) => <button key={e.key} className="mchip" onClick={() => void save(e)}>{e.name}</button>)}</div>
      </>}
      {b && !!props.bills && <p className="quiet mnote">{props.bills === 1 ? "A bill is" : `${props.bills} bills are`} paid from this one. Give {props.bills === 1 ? "it" : "them"} another bucket before you put it away.</p>}
      <div className="sheet-actions">
        {b && <button className="btn" disabled={!!props.bills || busy} onClick={() => void putAway()}>Put away</button>}
        <button className="btn" onClick={props.onCancel}>Cancel</button>
        <button className="btn primary" disabled={!ok} onClick={() => void save()}>{b ? "Save" : "Add"}</button>
      </div>
    </div>
  );
}
