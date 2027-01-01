/* Abby's sheet (Dec 31): "build an updating spreadsheet with graphs on google drive for my wife to look at and question."
   Settings: set it up once, on a computer.  Today and Money: her questions, and his answers, which land back on the sheet. */
import { useEffect, useState, useSyncExternalStore } from "react";
import { BankFail, refreshStatus, useBank } from "../lib/bank";
import { useBudget, type BudgetView } from "../lib/budget";
import { fmtMoney } from "../lib/money";
import { answerAsk, sheetPurchases, sheetSetUp, sheetStop, useSheet, waitingAsks, type Ask, type SheetInfo } from "../lib/sheet";
import { CLOUD } from "../lib/supabase";
import { useToast } from "../lib/toast";
import { goTab } from "../head/useHead";
import { I, Icon } from "../ui/Icon";
import { Layer } from "../ui/Layer";

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const short = (iso: string) => `${MON[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;
/** "2 min ago", "today, 5:12 AM", "Jan 5" */
export function lookedAt(ms: number, now = Date.now()): string {
  const m = Math.round((now - ms) / 60000), d = new Date(ms), t = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return m < 2 ? "just now" : m < 60 ? `${m} min ago` : d.toDateString() === new Date(now).toDateString() ? `today, ${t}` : now - ms < 6 * 864e5 ? `${d.toLocaleDateString("en-US", { weekday: "long" })}, ${t}` : `${MON[d.getMonth()]} ${d.getDate()}`;
}
const STUCK = 26 * 3600e3;
const sheetWhy = (e: unknown) => { const w = e instanceof BankFail ? e.why : ""; return w === "SIGN_IN" ? "Sign in first (Settings, Claude)." : w === "OFFLINE" ? "No signal. Try again in a bit." : w === "GONE" ? "She took that one back." : "That didn't go through. Try again in a minute."; };

/* ---------- Settings ---------- */
export function SheetCard() {
  const { status } = useBank(), { info } = useSheet(), toast = useToast();
  const [script, setScript] = useState<string | null>(null), [busy, setBusy] = useState(false), [why, setWhy] = useState(""), [copied, setCopied] = useState(false), [stop, setStop] = useState(false), [since, setSince] = useState(0);
  // While he's setting it up, watch for the sheet's first look. `since` is the helper's own time, so a phone whose clock is off can't miss it.
  const watching = !!script && !(info && (info.at > since || (since > 0 && Date.now() - since < STUCK)));
  useEffect(() => { if (!watching) return; const t = window.setInterval(() => void refreshStatus().catch(() => undefined), 5000); return () => window.clearInterval(t); }, [watching]);
  if (!CLOUD || !status?.items.length || !info) return null; // it's drawn from the bank's purchases
  const run = async (f: () => Promise<unknown>) => { setBusy(true); setWhy(""); try { await f(); } catch (e) { setWhy(sheetWhy(e)); } setBusy(false); };
  const steps = () => run(async () => { setSince(info.at); setCopied(false); setScript(await sheetSetUp()); });
  const copy = async () => { try { await navigator.clipboard.writeText(script!); setCopied(true); toast("✓ Script copied"); } catch { setWhy("Couldn't copy here. Try this in Safari or Chrome on your computer."); } };
  const quiet = info.on && info.at > 0 && Date.now() - info.at > STUCK;
  return (
    <div id="abby-sheet">
      <div className="lbl">Abby's sheet</div>
      <div className="card">
        {!script && !info.on && <>
          <p className="lc-line" style={{ marginTop: 0 }}>A Google Sheet of your buckets, with graphs. It keeps itself up to date. What Abby asks on it comes to you here.</p>
          <button className="btn primary" style={{ width: "100%", marginTop: 10 }} disabled={busy} onClick={() => void steps()}>{busy ? "One moment…" : "Set it up"}</button>
          <p className="quiet lc-line">Best on a computer. About five minutes, once.</p>
        </>}
        {script && <>
          <ol className="lc-steps">
            <li>Open a <a className="linkbtn" href="https://sheets.new" target="_blank" rel="noreferrer">blank Google Sheet</a> in your own Google account, not The Heart's. Signed in to both? Use a private window and go to sheets.new there, so Google can't mix them up.</li>
            <li>In the sheet: Extensions, then Apps Script. Clear what's there.</li>
            <li>Copy the script, and paste it in.
              <button className={"btn" + (copied ? "" : " primary")} style={{ width: "100%", margin: "8px 0 4px" }} onClick={() => void copy()}><I n={copied ? "check" : "copy"} tone={false} /> {copied ? "Copied" : "Copy the script"}</button></li>
            <li>Press Save (the little disk), then Run. The name by Debug should say "start".</li>
            <li>Google asks for permission, and warns you because the script is your own. Pick your account, then Advanced, then "Go to Untitled project". Tick every box, then Continue.</li>
            <li>Back in the sheet, it fills in within a minute. Then share it: Abby, as an Editor, and no one else.</li>
          </ol>
          <div className="kv" role="status"><span>{watching ? "Waiting for the sheet's first look…" : <><I n="check" /> The sheet is working</>}</span></div>
          <button className="btn" style={{ width: "100%", marginTop: 6 }} onClick={() => setScript(null)}>Done</button>
        </>}
        {!script && info.on && <>
          <div className="kv"><span>Last look</span><span className="muted">{info.at ? lookedAt(info.at) : "Not yet"}</span></div>
          <label className="kv"><span>Show each purchase</span><input type="checkbox" checked={info.purchases} disabled={busy} onChange={(e) => void run(() => sheetPurchases(e.target.checked))} /></label>
          {quiet && <p className="quiet mnote"><span className="mflag">!</span> It hasn't looked for a while. In the sheet: Extensions, Apps Script, Run.</p>}
          {info.err && <p className="quiet mnote"><span className="mflag">!</span> The sheet had trouble drawing: {info.err}</p>}
          {!stop
            ? <div className="sheet-actions" style={{ marginTop: 12 }}><button className="btn" disabled={busy} onClick={() => void steps()}>Set-up steps</button><button className="btn" disabled={busy} onClick={() => setStop(true)}>Turn it off</button></div>
            : <><p className="lc-line">Turn it off? The sheet keeps the numbers it has. To start again you'd paste the script again.</p>
              <div className="sheet-actions" style={{ marginTop: 8 }}><button className="btn" onClick={() => setStop(false)}>Keep it</button><button className="btn primary" disabled={busy} onClick={() => void run(async () => { await sheetStop(); setStop(false); toast("Abby's sheet is off"); })}>Turn it off</button></div></>}
        </>}
        {why && <p className="quiet mnote" role="status">{why}</p>}
      </div>
    </div>
  );
}
/** One row in Money: how the sheet is, or where to set it up. */
export function SheetRow() {
  const { status } = useBank(), { info } = useSheet();
  if (!CLOUD || !status?.items.length || !info) return null;
  const go = () => { goTab("settings"); window.setTimeout(() => document.getElementById("abby-sheet")?.scrollIntoView({ block: "center" }), 250); };
  return <button className="kv mtx" onClick={go}><span><I n="layers" /> Abby's sheet</span><span className="muted">{!info.on ? "Set it up" : info.at ? lookedAt(info.at) : "Not running yet"} <I n="chevR" /></span></button>;
}

/* ---------- her questions ---------- */
let open = false;
const subs = new Set<() => void>();
export function openAsks(on = true) { open = on; subs.forEach((f) => f()); }
const useOpen = () => useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb); }; }, () => open, () => open);

/** On Today: "Abby · Asks about Dining Out". At the top of Money: "Abby asks". Nothing when nothing's waiting. */
export function AsksLine({ money }: { money?: boolean }) {
  const { info } = useSheet(), on = useOpen(), w = waitingAsks(info);
  if (!w.length && !on) return null;
  const text = w.length > 1 ? `${w.length} questions` : !w[0] ? "" : w[0].k === "any" ? "A question for you" : `Asks about ${w[0].label.replace(/, [A-Z][a-z]{2} \d.*$/, "")}`;
  return (
    <>
      {w.length > 0 && (money
        ? <button className="mtosort" onClick={() => openAsks()}><I n="talk" /> Abby asks{w.length > 1 ? ` · ${w.length}` : ""} <I n="chevR" /></button>
        : <button className="nx nx-strip" style={{ "--k": "var(--c-money)" } as React.CSSProperties} onClick={() => openAsks()} aria-label={`Abby: ${text}. Open`}>
          <span className="nx-l">Abby</span><span className="nx-t" /><span className="nx-ic"><Icon n="talk" size={16} /></span><b>{text}</b><Icon n="chevR" size={16} tone={false} />
        </button>)}
      {on && <AsksSheet info={info} onClose={() => openAsks(false)} />}
    </>
  );
}

/** What Perch knows about the line she asked about, so he can answer from here. */
export function askFact(a: Pick<Ask, "k">, b: Pick<BudgetView, "bm" | "purchases" | "envelopes" | "billLines"> | undefined): string {
  if (!b) return "";
  const $ = (n: number) => fmtMoney(Math.abs(n), true);
  if (a.k.startsWith("b:")) { const r = b.bm.rows.find((x) => x.key === a.k.slice(2)); return r ? `${$(r.spent)} spent of ${$(r.avail)}. ${r.left < -0.5 ? `${$(r.left)} over.` : `${$(r.left)} left.`}` : ""; }
  if (a.k.startsWith("i:")) { const [id, day] = a.k.slice(2).split("|"), x = b.billLines.find((l) => l.id === id && l.date === day); return x ? `${$(x.amount)}, ${x.paid ? "paid" : `due ${short(x.date)}`}.` : ""; }
  if (a.k.startsWith("t:")) { const p = b.purchases.find((x) => x.id === a.k.slice(2)), e = p?.cat ? b.envelopes.find((x) => x.key === p.cat)?.name : null; return p ? (e ? `It's in ${e}.` : "It isn't in a bucket yet.") : ""; }
  return "";
}

function AskOne({ a, b, onSent }: { a: Ask; b: BudgetView | undefined; onSent: () => void }) {
  const toast = useToast(), [text, setText] = useState(a.a ?? ""), [busy, setBusy] = useState(false), [why, setWhy] = useState(""), [edit, setEdit] = useState(!a.a), fact = askFact(a, b);
  async function send(said: string) {
    if (busy || !said.trim()) return;
    setBusy(true); setWhy("");
    try { const was = a.a ?? ""; await answerAsk(a.id, said); setEdit(false); onSent(); toast("✓ Answered. It's on the sheet within the hour.", () => answerAsk(a.id, was)); }
    catch (e) { setWhy(sheetWhy(e)); }
    setBusy(false);
  }
  return (
    <section className="ask-one" aria-label={`Abby asks: ${a.q}`}>
      <div className="date">{a.k === "any" ? "Anything" : a.label} · {lookedAt(a.at)}</div>
      <p className="ask-q">{a.q}</p>
      {fact && <p className="quiet">{fact}</p>}
      {edit ? <>
        <textarea className="field" rows={2} placeholder="Your answer" aria-label="Your answer" value={text} maxLength={500} onChange={(e) => setText(e.target.value)} />
        <div className="ask-go"><button className="chip" disabled={busy} onClick={() => void send("Let's look at it together tonight.")}>Let's look tonight</button><button className="btn primary sm" disabled={busy || !text.trim()} onClick={() => void send(text)}>{busy ? "Sending…" : "Answer"}</button></div>
      </> : <button className="ask-a" onClick={() => setEdit(true)} aria-label="Change your answer"><I n="check" /> <span>{a.a ?? text}</span></button>}
      {why && <p className="quiet mnote" role="status">{why}</p>}
    </section>
  );
}
function AsksSheet({ info, onClose }: { info: SheetInfo | null; onClose: () => void }) {
  const b = useBudget(), [sent, setSent] = useState<Set<string>>(new Set()), done = (info?.asks ?? []).filter((a) => a.a && !sent.has(a.id)), now = (info?.asks ?? []).filter((a) => !a.a || sent.has(a.id)).sort((x, y) => x.at - y.at);
  useEffect(() => { void refreshStatus().catch(() => undefined); }, []);
  return (
    <Layer><div className="scrim" onClick={onClose}>
      <div className="sheet has-x msheet asks" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Abby asks">
        <button className="sheet-x" aria-label="Close" onClick={onClose}><Icon n="close" size={18} tone={false} /></button>
        <h2>Abby asks</h2>
        {now.map((a) => <AskOne key={a.id} a={a} b={b} onSent={() => setSent((s) => new Set([...s, a.id]))} />)}
        {!now.length && <p className="quiet">Nothing's waiting. What she types on the sheet shows up here.</p>}
        {done.length > 0 && <><div className="lbl">Answered</div>{done.slice(0, 12).map((a) => <AskOne key={a.id} a={a} b={b} onSent={() => undefined} />)}</>}
      </div>
    </div></Layer>
  );
}
