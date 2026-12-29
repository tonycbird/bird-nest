/* Job money (Dec 29, his pick #5): the quote to send, the day it's on, the split when it's paid, and what's set aside.
   Perch counts; he moves the money. */
import { useState } from "react";
import * as H from "../head/store";
import { closeOverlay, openOverlay } from "../head/useHead";
import { openSheet, type SheetProps } from "../head/ui/sheets";
import { usd, hoursOf, jobStore, patchJob, saidYes, useJobs, type Job } from "../lib/jobs";
import { POTS, POT_NAME, madeIn, movedIt, nextTaxDay, nudgeOf, outStore, resplit, saveSplit, setGoal, shift, spendFrom, splitOf, toMove, unmove, useGoals, usePots, useSplit, type Pot } from "../lib/job-money";
import { orderOf, openCards, useCards, useDebtPlan } from "../lib/debt";
import { addDays, keyLabel, today as todayKey } from "../lib/time";
import { dowOf } from "../lib/week";
import { toast } from "../lib/toast";
import { I, Icon, type IconName } from "../ui/Icon";

const cents = (v: string): number | null => { const n = Math.round(parseFloat(v.replace(/[^0-9.]/g, "")) * 100); return Number.isFinite(n) && n >= 0 ? n : null; };
const POT_ICON: Record<Pot, IconName> = { tax: "bill", cards: "coin", savings: "home", hunting: "target" };
const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); toast("Copied"); } catch { toast("Press and hold the words to copy them"); } };
const dayName = (d: string) => keyLabel(d).replace(" · ", ", ");

/* ---------- the quote ---------- */
export function QuoteBox({ j, text, sms }: { j: Job; text: string; sms: string }) {
  const q = j.quote!, flat = j.flat != null, set = (x: Partial<typeof q>) => void patchJob(j.id, { quote: { ...q, ...x } });
  const sent = () => void patchJob(j.id, { quote: { ...q, sentAt: Date.now(), day: todayKey() }, later: "" });
  const yes = async () => { const u = await saidYes(j.id); toast("It's a job. Which day?", u); }, no = async () => { const u = await jobStore.remove(j.id); closeOverlay(); toast("Off your list. On to the next one.", u); };
  return (
    <>
      <div className="db-month jq">
        {flat ? <><span className="db-l">One price for the work</span><b className="jq-n mnum">{usd(j.flat!)}</b></> : <><span className="db-l">About how long</span>
          <div className="db-step"><button className="iconbtn" aria-label="Half an hour less" disabled={q.hours <= 0.5} onClick={() => set({ hours: Math.max(0.5, q.hours - 0.5) })}><Icon n="minus" size={18} tone={false} /></button><b className="mnum" aria-live="polite">{q.hours} h</b><button className="iconbtn" aria-label="Half an hour more" onClick={() => set({ hours: q.hours + 0.5 })}><Icon n="plus" size={18} tone={false} /></button></div>
          <small>{hoursOf(q.hours * 60)} at {usd(j.rate)} is {usd(Math.round(q.hours * j.rate))}</small></>}
      </div>
      <label className="jb-f jq-m"><span>Materials, about</span><input className="field" inputMode="decimal" placeholder="$0" key={q.materials} defaultValue={q.materials ? (q.materials / 100).toString() : ""} onBlur={(e) => { const c = cents(e.target.value) ?? 0; if (c !== q.materials) set({ materials: c }); }} /></label>
      <div className="lbl jb-lbl">Ready to text</div>
      <pre className="jb-text">{text}</pre>
      <div className="sheet-actions jb-acts"><button className="btn" onClick={() => void copy(text).then(sent)}><I n="copy" /> Copy</button><a className={"btn" + (q.sentAt ? "" : " primary")} href={sms} onClick={sent}><I n="talk" tone={!q.sentAt} /> {q.sentAt ? "Text again" : "Text it"}</a></div>
      <div className="sheet-actions jb-acts"><button className="btn" onClick={() => void no()}>They said no</button><button className={"btn" + (q.sentAt ? " primary" : "")} onClick={() => void yes()}><I n="tick" tone={!q.sentAt} /> They said yes</button></div>
    </>
  );
}
/** They said yes: which day? The next two Tuesdays are a tap away. */
export function DayPick({ j }: { j: Job }) {
  const day = todayKey(), [pick, setPick] = useState(false), tue = addDays(day, ((2 - dowOf(day) + 7) % 7) || 7), title = [j.client, j.what || "job"].filter(Boolean).join(", ");
  const put = async (d: string) => { if (!d) return; const t = await H.createTask({ title, when: d }), u = await patchJob(j.id, { on: d }); setPick(false); toast(`${dayName(d)}, on your list`, async () => { await H.deleteTask(t.id); await u(); }); };
  if (j.on) return <p className="quiet jq-on"><I n="calendar" /> {j.on >= day ? `On your list for ${dayName(j.on)}` : `Was planned for ${dayName(j.on)}`}</p>;
  return (
    <div className="jq-day"><b>Which day?</b><div className="hu-pick">{[tue, addDays(tue, 7)].map((d) => <button key={d} className="chip" onClick={() => void put(d)}>{dayName(d)}</button>)}{pick ? <input className="field" type="date" aria-label="Another day" min={day} autoFocus onChange={(e) => void put(e.target.value)} /> : <button className="chip" onClick={() => setPick(true)}>Another day</button>}</div></div>
  );
}

/* ---------- the split ---------- */
export function SplitBox({ j }: { j: Job }) {
  const s = j.split!, plan = useSplit(), cards = useCards() ?? [], debt = useDebtPlan(), first = orderOf(openCards(cards), debt.method)[0], left = toMove(j), untouched = !Object.keys(s.moved).length;
  if (s.labor <= 0) return null;
  const move = async (k: Pot) => { if (s.moved[k]) { const u = await unmove(j.id, k); toast("Not moved yet", u); return; } const r = await movedIt(j.id, k); if (r) toast(r.words, r.undo); };
  return (
    <div className="js">
      <div className="lbl hu-lbl">{usd(s.labor)} of labor</div>
      <div className="db-list">{POTS.filter((k) => s.cents[k] > 0).map((k) => (
        <button key={k} className={"db-row js-row" + (s.moved[k] ? " on" : "")} onClick={() => void move(k)} aria-pressed={!!s.moved[k]}>
          <span className="cl-c">{s.moved[k] ? <Icon n="check" size={15} tone={false} /> : null}</span>
          <span className="grow"><b>{k === "tax" ? "Hold for taxes" : k === "cards" && first ? `To ${first.name}` : `To ${POT_NAME[k].toLowerCase()}`}</b><small>{s.moved[k] ? "Moved" : k === "tax" ? `${plan.tax}% off the top` : "Tap when you've moved it"}</small></span><b className="mnum">{usd(s.cents[k])}</b>
        </button>))}</div>
      {s.back > 0 && <p className="quiet db-note">{usd(s.back)} for materials is yours back.</p>}
      {untouched && !plan.ok ? <div className="sheet-actions"><button className="btn" onClick={() => void openSheet(SplitSheet, { id: j.id })}>Change it</button><button className="btn primary" onClick={async () => toast("Every job splits this way now", await saveSplit({ ok: true }))}>That's my split</button></div>
        : untouched && left.length > 0 ? <button className="btn quiet jb-re" onClick={() => void openSheet(SplitSheet, { id: j.id })}>Change the split</button> : null}
    </div>
  );
}
export function SplitSheet({ id, done }: SheetProps & { id?: string }) {
  const was = useSplit(), [p, set] = useState(was), eg = splitOf(30000, p);
  const row = (k: Pot, sub: string, by: (n: number) => void) => <div className="js-set"><span className="grow"><b>{POT_NAME[k]}</b><small>{sub}</small></span><button className="iconbtn" aria-label={`Less to ${POT_NAME[k].toLowerCase()}`} disabled={p[k] <= 0} onClick={() => by(-5)}><Icon n="minus" size={16} tone={false} /></button><b className="mnum" aria-live="polite">{p[k]}%</b><button className="iconbtn" aria-label={`More to ${POT_NAME[k].toLowerCase()}`} disabled={p[k] >= (k === "tax" ? 50 : 100)} onClick={() => by(5)}><Icon n="plus" size={16} tone={false} /></button></div>;
  return (
    <>
      <h2>How job money splits</h2>
      {row("tax", "Off the top", (n) => set({ ...p, tax: Math.max(0, Math.min(50, p.tax + n)) }))}
      <div className="lbl hu-lbl">Then what's left</div>
      {(["cards", "savings", "hunting"] as const).map((k) => <div key={k}>{row(k, usd(eg[k]) + " of a $300 job", (n) => set(shift(p, k, n)))}</div>)}
      <p className="quiet db-note">25% is a common amount to hold for taxes. A tax preparer can give you your real number.</p>
      <div className="sheet-actions"><button className="btn primary" onClick={async () => { const u = await saveSplit({ ...p, ok: true }); if (id) await resplit(id); done(undefined); toast("That's your split now", u); }}>That's my split</button></div>
    </>
  );
}

/* ---------- what's set aside ---------- */
export function PotSheet({ k, done }: SheetProps & { k: Pot }) {
  const pots = usePots(), goals = useGoals(), g = goals[k], day = todayKey(), [amt, setAmt] = useState(""), [what, setWhat] = useState(""), [edit, setEdit] = useState(false), [gn, setGn] = useState(g?.name ?? ""), [gc, setGc] = useState(g ? String(g.cents / 100) : "");
  if (!pots) return null;
  const p = pots[k], n = cents(amt), pct = g ? Math.max(0, Math.min(100, Math.round((p.cents / g.cents) * 100))) : 0;
  const goal = async (name: string, c: number | null) => { if (!c) return; const u = await setGoal(k, { name: name.trim(), cents: c }); setEdit(false); toast("Saved", u); };
  return (
    <>
      <h2>{POT_NAME[k]}</h2>
      <p className="lede">{g ? `${usd(p.cents)} of ${usd(g.cents)}${g.name ? ` for the ${g.name.replace(/^./, (c) => c.toLowerCase())}` : ""}.` : `${usd(p.cents)} set aside.`}{p.waiting ? ` ${usd(p.waiting)} more to move.` : ""}{k === "tax" ? ` The next tax day is ${dayName(nextTaxDay(day))}.` : ""}</p>
      {g && !edit && <div className="db-prog"><div className="db-bar" role="img" aria-label={`${pct}% there`}><i style={{ width: `${Math.max(3, pct)}%` }} /></div><small>{pct >= 100 ? "You're there." : `${usd(g.cents - p.cents)} to go`}</small></div>}
      {k !== "tax" && (edit ? <form onSubmit={(e) => { e.preventDefault(); void goal(gn, cents(gc)); }}><div className="two db-two"><label className="jb-f"><span>Saving for</span><input className="field" placeholder="Bow kit" autoFocus value={gn} onChange={(e) => setGn(e.target.value)} /></label><label className="jb-f"><span>How much</span><input className="field" inputMode="decimal" placeholder="$" value={gc} onChange={(e) => setGc(e.target.value)} /></label></div><div className="sheet-actions"><button className="btn primary" type="submit" disabled={!cents(gc)}>Save</button></div></form>
        : <div className="js-goal">{k === "hunting" && !g && <button className="chip" onClick={() => void goal("Bow kit", 400000)}>Bow kit, $4,000</button>}<button className="chip" onClick={() => setEdit(true)}>{g ? "Change the goal" : "Set a goal"}</button></div>)}
      <form className="js-out" onSubmit={(e) => { e.preventDefault(); if (n) void spendFrom(k, n, what).then((u) => { setAmt(""); setWhat(""); toast(`${usd(n)} out of ${POT_NAME[k].toLowerCase()}`, u); }); }}>
        <div className="lbl hu-lbl">{k === "tax" ? "Paid some tax?" : "Spent some?"}</div>
        <div className="row"><input className="field js-amt" inputMode="decimal" placeholder="$" aria-label="How much" value={amt} onChange={(e) => setAmt(e.target.value)} /><input className="field" placeholder={k === "tax" ? "January payment" : k === "hunting" ? "Broadheads" : "What for"} aria-label="What for" value={what} onChange={(e) => setWhat(e.target.value)} /><button className="btn" type="submit" disabled={!n}>Take out</button></div>
      </form>
      {p.lines.length > 0 && <div className="lw-list js-lines">{p.lines.slice(0, 20).map((l) => <div key={l.id} className="kv"><span>{l.what}<small>{dayName(l.day)}</small></span><b className="mnum">{l.cents < 0 ? "–" : "+"}{usd(Math.abs(l.cents))}</b>{l.out && <button className="js-x" aria-label={`Take off ${l.what}`} onClick={async () => toast("Taken off", await outStore.remove(l.out!.id))}><Icon n="close" size={14} tone={false} /></button>}</div>)}</div>}
      <div className="sheet-actions"><button className="btn" onClick={() => done(undefined)}>Done</button></div>
    </>
  );
}
export function Pots({ made }: { made: ReturnType<typeof madeIn> | null }) {
  const pots = usePots(), goals = useGoals(), all = useJobs(); if (!pots) return null;
  const show = (["tax", "savings", "hunting"] as const).filter((k) => pots[k].cents || pots[k].waiting || goals[k]); if (!show.length && !all.length) return null;
  return (
    <>
      <div className="lbl jb-lbl js-lbl"><span>Set aside</span>{made && made.jobs > 0 && <span>{usd(made.cents)} earned this month</span>}</div>
      <div className="db-list">{(show.length ? show : (["hunting"] as const)).map((k) => { const p = pots[k], g = goals[k]; return <button key={k} className="db-row" onClick={() => void openSheet(PotSheet, { k })}><span className="nx-ic js-ic"><Icon n={POT_ICON[k]} size={16} /></span><span className="grow"><b>{POT_NAME[k]}</b>{g ? <small>{g.name ? `${g.name}, ` : ""}{usd(g.cents)}</small> : p.waiting ? <small>{usd(p.waiting)} more to move</small> : null}{g && <span className="db-bar js-bar" aria-hidden="true"><i style={{ width: `${Math.max(3, Math.min(100, Math.round((p.cents / g.cents) * 100)))}%` }} /></span>}</span><b className="mnum">{usd(p.cents)}</b><Icon n="chevR" size={15} tone={false} /></button>; })}</div>
      <button className="btn quiet jb-re" onClick={() => void openSheet(SplitSheet, {})}>How job money splits</button>
    </>
  );
}

/** On Today, one at a time: a quote with no answer, or a finished job nobody's paid. */
export function JobAsk({ today }: { today: string }) {
  const x = nudgeOf(useJobs(), today); if (!x) return null;
  const { j, kind, days } = x, who = j.client || j.what, wait = async () => toast("I'll ask in a few days", await patchJob(j.id, { later: addDays(today, 3) }));
  return (
    <div className="nx nx-strip dd-strip dd-ask">
      <span className="nx-l">Job</span><span className="nx-t" /><span className="nx-ic"><Icon n="job" size={16} /></span>
      <span className="dd-body"><b>{kind === "quote" ? `Did ${who} answer the quote?` : `Has ${who} paid you?`}</b><small>{kind === "quote" ? `Sent ${days} days ago` : `${days} days now`}</small>
        <span className="dd-chips">{kind === "quote" ? <button className="chip" onClick={async () => { const u = await saidYes(j.id); toast("It's a job. Which day?", u); openOverlay("job", { id: j.id }); }}>They said yes</button> : null}<button className="chip" onClick={() => openOverlay("job", { id: j.id })}>{kind === "quote" ? "Text again" : "See the job"}</button><button className="chip" onClick={() => void wait()}>Not yet</button></span>
      </span>
    </div>
  );
}
