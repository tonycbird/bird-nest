/* Job cards (Dec 26): the clock, what he bought, photos, and the total ready to text. */
import { useEffect, useRef, useState } from "react";
import { closeOverlay, openOverlay } from "../head/useHead";
import { openSheet, type SheetProps } from "../head/ui/sheets";
import { quoteText, quoted, addPart, billed, clockFace, finishJob, hoursOf, invoiceText, jobStore, labor, newJob, nameOfJob, owed, partOf, partsSum, patchJob, running, setRate, spent, stage, startClock, stopClock, total, usd, useJobs, type Job } from "../lib/jobs";
import { keyLabel, nowHHMM, shortTime, today as todayKey } from "../lib/time";
import { POT_NAME, gotPaid, madeIn, stillToMove, toMove } from "../lib/job-money";
import { DayPick, Pots, QuoteBox, SplitBox } from "./JobMoney";
import { setSetting, useSetting } from "../lib/settings";
import { toast } from "../lib/toast";
import { I, Icon } from "../ui/Icon";
import { Layer } from "../ui/Layer";
import { PhotoStrip } from "../ui/Photos";
import { Tap } from "../ui/Tap";

/** Redraws each second while a clock runs (and only then). */
export function useTick(on: boolean): number {
  const [now, set] = useState(() => Date.now());
  useEffect(() => { set(Date.now()); if (!on) return; const t = window.setInterval(() => set(Date.now()), 1000); return () => window.clearInterval(t); }, [on]);
  return now;
}
const dayWord = (d: string) => (d === todayKey() ? "Today" : keyLabel(d).split(" · ")[1] ?? d);
const timeOf = (at: number) => shortTime(nowHHMM(new Date(at)));

/* ---------- one job ---------- */
function Details({ id, done }: SheetProps & { id: string }) {
  const j = useJobs().find((x) => x.id === id), payLine = useSetting<string>("jobpay", "");
  if (!j) return <p className="quiet">This job's been taken off.</p>;
  const f = (k: "client" | "what" | "phone" | "address", label: string, type = "text", ph = "") => <label className="jb-f"><span>{label}</span><input className="field" type={type} placeholder={ph} defaultValue={j[k] ?? ""} onBlur={(e) => { const v = e.target.value.trim(); if (v !== (j[k] ?? "")) void patchJob(id, { [k]: v }); }} /></label>;
  const money = (v: string) => { const n = Math.round(parseFloat(v.replace(/[^0-9.]/g, "")) * 100); return Number.isFinite(n) && n >= 0 ? n : null; };
  return (
    <>
      <h2>The job</h2>
      {f("client", "Customer", "text", "Name")}{f("what", "What", "text", "Deck repair")}{f("phone", "Phone", "tel")}{f("address", "Address")}
      <label className="jb-f"><span>Your rate, an hour</span><input className="field" inputMode="decimal" defaultValue={(j.rate / 100).toString()} onBlur={(e) => { const c = money(e.target.value); if (c != null && c !== j.rate) { void patchJob(id, { rate: c }); void setRate(c); } }} /></label>
      <label className="jb-f"><span>Or one price for the work</span><input className="field" inputMode="decimal" placeholder="Leave empty to use the clock" defaultValue={j.flat != null ? (j.flat / 100).toString() : ""} onBlur={(e) => { void patchJob(id, { flat: e.target.value.trim() ? money(e.target.value) : null }); }} /></label>
      <label className="jb-f"><span>How they can pay you, on every invoice</span><input className="field" placeholder="Venmo, check or cash" defaultValue={payLine} onBlur={(e) => { const v = e.target.value.trim(); if (v !== payLine) void setSetting("jobpay", v); }} /></label>
      <div className="sheet-actions">
        <button className="btn" onClick={async () => { const u = await jobStore.remove(id); done(undefined); closeOverlay(); toast("Job taken off", u); }}><I n="trash" /> Take it off</button>
        <button className="btn primary" onClick={() => done(undefined)}>Done</button>
      </div>
    </>
  );
}

export function JobCard({ id }: { id: string }) {
  const all = useJobs(), j = all.find((x) => x.id === id);
  const on = !!j && running(j), now = useTick(on);
  const [part, setPart] = useState("");
  const [who, setWho] = useState(""), payLine = useSetting<string>("jobpay", "");
  if (!j) return <Layer><div className="scrim" onClick={closeOverlay}><div className="sheet has-x job" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Job"><button className="sheet-x" aria-label="Close" onClick={closeOverlay}><Icon n="close" size={18} tone={false} /></button><h2>Job</h2><p className="lede">This one's been taken off.</p></div></div></Layer>;
  const st = stage(j), min = billed(j, now), sum = total(j, now), text = st === "quote" ? quoteText(j) : invoiceText(j, now, payLine), over = j.quote && st !== "quote" && st !== "paid" ? sum - quoted(j) : 0;
  const flip = async () => { if (on) toast("Clock stopped", await stopClock(id)); else await startClock(id); };
  const add = async () => { const p = partOf(part); if (!p) { toast("Add what it cost too: “deck screws 38”"); return; } setPart(""); toast(`${p.name}, ${usd(p.cents)}`, await addPart(id, p)); };
  const nudge = (d: number) => void patchJob(id, { nudge: (j.nudge ?? 0) + d });
  const paidUp = async () => { const r = await gotPaid(id); if (r) toast(`${usd(sum)}, paid`, r.undo); };
  const sms = `sms:${(j.phone ?? "").replace(/[^\d+]/g, "")}${/iPhone|iPad|Mac/.test(navigator.userAgent) ? "&" : "?"}body=${encodeURIComponent(text)}`;
  return (
    <Layer><div className="scrim" onClick={closeOverlay}>
      <div className="sheet has-x tall job" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={nameOfJob(j)}>
        <button className="sheet-x" aria-label="Close" onClick={closeOverlay}><Icon n="close" size={18} tone={false} /></button>
        {!j.client && !j.what ? (
          <form className="jb-new" onSubmit={(e) => { e.preventDefault(); const [c, ...w] = who.split(/\s*[,:–-]\s+|,\s*/); if (c.trim()) void patchJob(id, { client: c.trim().replace(/^./, (x) => x.toUpperCase()), what: w.join(", ").trim() }); }}>
            <h2>Whose job?</h2><div className="row mo-add"><input className="field" autoFocus placeholder="Smith, deck repair" aria-label="Whose job" value={who} onChange={(e) => setWho(e.target.value)} /><button className="btn primary" type="submit" disabled={!who.trim()} aria-label="Save"><I n="tick" /></button></div>
          </form>
        ) : <button className="jb-name" onClick={() => void openSheet(Details, { id })}><h2>{j.client || j.what}</h2>{j.client && j.what && <span>{j.what}</span>}<Icon n="edit" size={15} tone={false} /></button>}

        {st === "quote" ? <QuoteBox j={j} text={text} sms={sms} /> : <>
        {st === "open" && j.quote?.yesAt && !j.clock.length && <DayPick j={j} />}
        {st === "paid" && j.split && <SplitBox j={j} />}
        {!(st === "paid" && j.split) && <div className={"jb-clock" + (on ? " on" : "")}>
          <div className="jb-face" role="timer" aria-label={`${Math.round(spent(j, now) / 60000)} minutes`}>{clockFace(spent(j, now))}</div>
          <p>{on ? `Since ${timeOf(j.clock[j.clock.length - 1].from)}` : j.clock.length ? "Stopped" : "Ready when you are"}</p>
          {st === "open" && <span className="jb-go-w"><button className="jb-go" onClick={() => void flip()}><Icon n={on ? "pause" : "play"} size={26} tone={false} />{on ? "Pause" : j.clock.length ? "Back to work" : "Start the clock"}</button><Tap onTap={() => void flip()} /></span>}
        </div>}

        <div className="jb-sum">
          <div><span>{j.flat != null ? "The work" : min ? `${hoursOf(min)} at ${usd(j.rate)}` : "Labor"}</span><b>{usd(labor(j, now))}</b></div>
          {j.flat == null && min > 0 && st !== "paid" && <div className="jb-nudge"><button className="chip" onClick={() => nudge(-15)} disabled={min < 15} aria-label="15 minutes less">– 15 min</button><button className="chip" onClick={() => nudge(15)} aria-label="15 minutes more">+ 15 min</button></div>}
          {j.parts.map((p) => <div key={p.id} className="jb-part"><span>{p.name}</span><b>{usd(p.cents)}</b>{st !== "paid" && <button aria-label={`Take off ${p.name}`} onClick={async () => toast("Taken off", await patchJob(id, { parts: j.parts.filter((x) => x.id !== p.id) }))}><Icon n="close" size={14} tone={false} /></button>}</div>)}
          {st !== "paid" && <form className="row mo-add jb-add" onSubmit={(e) => { e.preventDefault(); void add(); }}><input className="field" placeholder="Deck screws 38" aria-label="What you bought and what it cost" value={part} onChange={(e) => setPart(e.target.value)} /><button className="btn" type="submit" aria-label="Add it" disabled={!part.trim()}><I n="plus" /></button></form>}
          <div className="jb-total"><span>Total</span><b>{usd(sum)}</b></div>
          {j.quote && st !== "paid" && <p className="quiet jb-q">{over > 0 ? `You quoted ${usd(quoted(j))}. This is ${usd(over)} over, so tell ${j.client || "them"} before you send it.` : `You quoted ${usd(quoted(j))}.`}</p>}
        </div>

        <PhotoStrip owner={{ kind: "job", id }} photos={j.photos ?? []} />

        {st === "open" ? (
          <div className="sheet-actions"><button className="btn primary" disabled={!j.clock.length && j.flat == null && !j.parts.length} onClick={async () => toast("Nice work.", await finishJob(id))}><I n="tick" /> Job's done</button></div>
        ) : (
          <>
            <div className="lbl jb-lbl">Ready to text</div>
            <pre className="jb-text">{text}</pre>
            <div className="sheet-actions jb-acts">
              <button className="btn" onClick={async () => { try { await navigator.clipboard.writeText(text); toast("Copied"); } catch { toast("Press and hold the words to copy them"); } }}><I n="copy" /> Copy</button>
              {st === "owed" ? <a className="btn" href={sms} onClick={() => void patchJob(id, { sentAt: Date.now() })}><I n="talk" /> Text it</a> : null}
              {st === "owed" ? <button className="btn primary" onClick={() => void paidUp()}><I n="tick" /> Paid</button> : <button className="btn" onClick={() => void patchJob(id, { paidAt: null, ...(j.split && !Object.keys(j.split.moved).length ? { split: undefined } : {}) })}>Not paid after all</button>}
            </div>
            {st === "owed" && <button className="btn quiet jb-re" onClick={() => void patchJob(id, { doneAt: null })}>Not finished yet</button>}
          </>
        )}
        </>}
      </div>
    </div></Layer>
  );
}

/* ---------- all of them ---------- */
export async function beginJob(x: Partial<Job> = {}, clock = true): Promise<string> { const { job } = await newJob(x); if (clock) await startClock(job.id); openOverlay("job", { id: job.id }); return job.id; }
export async function newQuote(): Promise<void> { const { job } = await newJob({ quote: { hours: 2, materials: 0, day: todayKey() } }); openOverlay("job", { id: job.id }); }
export function JobsSheet() {
  const all = useJobs(), now = useTick(all.some(running));
  const open = all.filter((j) => stage(j) === "open").sort((a, b) => Number(running(b)) - Number(running(a)) || b.made - a.made), due = owed(all), paid = all.filter((j) => stage(j) === "paid").sort((a, b) => (b.paidAt ?? 0) - (a.paidAt ?? 0));
  const month = new Date(now).getMonth(), year = new Date(now).getFullYear(), got = paid.filter((j) => { const d = new Date(j.paidAt!); return d.getMonth() === month && d.getFullYear() === year; });
  const asked = all.filter((j) => stage(j) === "quote").sort((a, b) => b.made - a.made), move = stillToMove(all), made = madeIn(all, "month", todayKey());
  const row = (j: Job, sub: string) => <button key={j.id} className="rm-row" onClick={() => openOverlay("job", { id: j.id })}><span className="grow">{nameOfJob(j)}<small className="cl-when">{sub}</small></span><b className="jb-amt">{usd(total(j, now))}</b><Icon n="chevR" size={16} tone={false} /></button>;
  return (
    <Layer><div className="scrim" onClick={closeOverlay}>
      <div className="sheet has-x tall jobs" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Jobs">
        <button className="sheet-x" aria-label="Close" onClick={closeOverlay}><Icon n="close" size={18} tone={false} /></button>
        <h2>Jobs</h2>
        <p className="lede">{due.length ? `${usd(due.reduce((n, j) => n + total(j, now), 0))} to collect from ${due.length === 1 ? nameOfJob(due[0]).split(" · ")[0] : `${due.length} jobs`}.` : got.length ? `${usd(made.cents)} earned this month.` : "Start the clock when you get there. The total is ready to text when you're done."}</p>
        <div className="jb-two"><button className="btn" onClick={() => void newQuote()}><I n="doc" /> Write a quote</button><button className="btn primary" onClick={() => void beginJob()}><I n="play" tone={false} /> Start a job</button></div>
        {move.length > 0 && <><div className="lbl jb-lbl">Money to move</div><div className="rm-list">{move.map((j) => <button key={j.id} className="rm-row" onClick={() => openOverlay("job", { id: j.id })}><span className="grow">{nameOfJob(j)}<small className="cl-when">{toMove(j).map((k) => POT_NAME[k]).join(", ")}</small></span><b className="jb-amt">{usd(toMove(j).reduce((n, k) => n + j.split!.cents[k], 0))}</b><Icon n="chevR" size={16} tone={false} /></button>)}</div></>}
        {open.length > 0 && <><div className="lbl jb-lbl">Going</div><div className="rm-list">{open.map((j) => row(j, running(j) ? `${clockFace(spent(j, now))} and counting` : spent(j, now) ? hoursOf(billed(j, now)) : dayWord(j.day)))}</div></>}
        {asked.length > 0 && <><div className="lbl jb-lbl">Waiting on a yes</div><div className="rm-list">{asked.map((j) => <button key={j.id} className="rm-row" onClick={() => openOverlay("job", { id: j.id })}><span className="grow">{nameOfJob(j)}<small className="cl-when">{j.quote!.sentAt ? `Sent ${dayWord(j.quote!.day).toLowerCase() === "today" ? "today" : dayWord(j.quote!.day)}` : "Not sent yet"}</small></span><b className="jb-amt">{usd(quoted(j))}</b><Icon n="chevR" size={16} tone={false} /></button>)}</div></>}
        {due.length > 0 && <><div className="lbl jb-lbl">Not paid yet</div><div className="rm-list">{due.map((j) => row(j, `Done ${dayWord(j.day).toLowerCase() === "today" ? "today" : dayWord(j.day)}${j.sentAt ? " · texted" : " · not texted yet"}`))}</div></>}
        <Pots made={due.length ? made : null} />
        {paid.length > 0 && <><div className="lbl jb-lbl">Paid</div><div className="rm-list">{paid.slice(0, 12).map((j) => row(j, dayWord(j.day)))}</div></>}
      </div>
    </div></Layer>
  );
}

/** On Today: the clock while it runs; on a handyman day, a way to start one. */
export function JobLine({ jobsNow }: { jobsNow: boolean }) {
  const all = useJobs(), live = all.find(running), now = useTick(!!live), first = useRef(true);
  useEffect(() => { first.current = false; }, []);
  if (live) {
    const long = now - live.clock[live.clock.length - 1].from > 9 * 3600e3;
    return (
      <div className="nx nx-strip jb-line">
        <button className="jb-l-main" onClick={() => openOverlay("job", { id: live.id })} aria-label={`${nameOfJob(live)}, the clock is running. Open`}><span className="nx-l">{long ? "Still?" : "Job"}</span><b className="jb-l-t">{clockFace(spent(live, now))}</b><span className="jb-l-n">{nameOfJob(live)}</span></button>
        <button className="chip" onClick={async () => toast("Clock stopped", await stopClock(live.id))} aria-label="Pause the clock"><Icon n="pause" size={16} tone={false} /> Pause</button>
      </div>
    );
  }
  if (!jobsNow) return null;
  const open = all.filter((j) => stage(j) === "open").sort((a, b) => b.made - a.made)[0];
  return (
    <button className="nx nx-strip" onClick={() => (open ? openOverlay("jobs") : void beginJob())} aria-label={open ? "Your jobs. Open" : "Start a job"}>
      <span className="nx-l">Job</span><span className="nx-t" /><span className="nx-ic"><Icon n={open ? "job" : "play"} size={16} tone={false} /></span><b>{open ? nameOfJob(open) : "Start a job"}</b><small>{open ? "Paused" : "Clock + total"}</small><Icon n="chevR" size={16} tone={false} />
    </button>
  );
}
