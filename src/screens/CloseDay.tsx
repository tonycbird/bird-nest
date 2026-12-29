/* Close the day (Dec 13, ROADMAP N4): the evening bookend to the Morning. Under two minutes.
   1. What you got done: wins first.
   2. Still open: each one to tomorrow or done, or all to tomorrow in one tap.
   3. Money today (Dec 27, only when Money is on and something was bought): purchases to place, one tap each.
   Then loose ends: invites, people to confirm, asks from Slack and mail.
   4. Tomorrow: its shape, and tomorrow's one thing.
   5. Day closed: the rings, and anything to pray about tonight.
   Every door to "Shutdown" (the 7 PM buzz, the Now card, Talk, Head) opens this. */
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, type CalEvent } from "../lib/db";
import { minutes, nowHHMM, shortTime, addDays, today as todayKey } from "../lib/time";
import { completeBlock, loadDay, type RiverBlock } from "../lib/river";
import { startMin } from "../lib/coach";
import { dayPrefs, pickedCalendars, calendarNames } from "../lib/autofill";
import { toAnswer } from "../lib/answers";
import { toConfirm, markConfirmed } from "../lib/adds";
import { oneFor, setOne } from "../lib/morning";
import { markDay, useDays } from "../lib/days";
import { PrayerAdd } from "./Prayers";
import { FlowShell } from "../head/ui/flows";
import { Dusk } from "../ui/Sky";
import { closeOverlay, goTab, useHeadData } from "../head/useHead";
import * as H from "../head/store";
import type { Task } from "../head/types";
import { toast } from "../lib/toast";
import { I, Icon } from "../ui/Icon";
import { blockLook } from "../ui/colors";
import { openAnswers } from "./Answers";
import { RingRow } from "../ui/Rings";
import { Bird } from "../ui/Bird";
import { Nest, rimOf } from "../ui/Nest";
import { useBird } from "../ui/Wire";
import { treasureAt, treasuresOf, twigsOf } from "../lib/birdlife";
import { useFocus } from "../lib/focus";
import { useTonight } from "../lib/money-day";
import { MoneyTonight, moneyTonight } from "./MoneyDay";

const k = (c: string) => ({ ["--k" as string]: c }) as CSSProperties;
const dayStart = (day: string) => new Date(day + "T00:00:00").getTime();
import { checkIns, isAsk } from "../lib/badge";
import { useLists, type CheckList } from "../lib/lists";
export { isAsk };

/** Still open and meant for today or before (not shopping, not someday). */
export function leftovers(tasks: Task[], day: string): Task[] {
  return tasks.filter((t) => t.status === "open" && !t.grocery && !t.someday && !!t.when && t.when <= day && !isAsk(t))
    .sort((a, b) => (a.when ?? "").localeCompare(b.when ?? "") || a.createdAt - b.createdAt);
}
/** Done today: tasks, then River blocks he finished (not the routine ones). */
export function wins(tasks: Task[], blocks: RiverBlock[], day: string, lists: CheckList[] = []): string[] {
  const from = dayStart(day), to = from + 86_400_000;
  const t = tasks.filter((x) => x.status === "done" && (x.doneAt ?? 0) >= from && (x.doneAt ?? 0) < to).sort((a, b) => (a.doneAt ?? 0) - (b.doneAt ?? 0)).map((x) => x.title);
  const b = blocks.filter((x) => !x.deleted_at && x.status === "done" && !["shutdown", "wind", "morning"].includes(x.icon ?? "")).map((x) => x.title);
  return [...new Set([...t, ...b, ...lists.filter((l) => l.log?.includes(day)).map((l) => l.name)])];
}

export function CloseDayFlow() {
  const day = todayKey();
  const tomorrow = addDays(day, 1);
  const [step, setStep] = useState(0);
  // The money step is there only when there's something in it, decided on the first page so the dots never jump.
  const spent = useTonight(day), [money, setMoney] = useState(false);
  useEffect(() => { if (step === 0 && spent !== undefined) setMoney(moneyTonight(spent)); }, [spent, step]);
  // So are "Still open" and "Loose ends" (Dec 28): a whole page to say "Nothing hanging" was one tap too many.
  const { data, ready } = useHeadData(), loose = useLoose(day, tomorrow), [empty, setEmpty] = useState({ left: false, loose: false });
  const noLeft = ready && !leftovers([...data.tasks.values()], day).length, noLoose = ready && loose.ready && loose.none;
  useEffect(() => { if (step === 0) setEmpty((e) => (e.left === noLeft && e.loose === noLoose ? e : { left: noLeft, loose: noLoose })); }, [step, noLeft, noLoose]);
  const pages = ["wins", ...(empty.left ? [] : ["left"]), ...(money ? ["money"] : []), ...(empty.loose ? [] : ["loose"]), "tomorrow", "closed"], at = pages[step], STEPS = pages.length;
  const go = (n: number) => { setStep(n); document.querySelector(".flow-body")?.scrollTo(0, 0); };
  const next = (label = "Next") => <><span className="grow" /><button className="btn primary" onClick={() => go(step + 1)}>{label} <I n="chevR" /></button></>;
  const shell = (body: ReactNode, foot: ReactNode) => (
    <FlowShell title="Close the day" step={step} steps={STEPS} onBack={step ? () => go(step - 1) : null} foot={foot}>{body}</FlowShell>
  );
  useEffect(() => { if (at === "closed") void closeIt(day); }, [at, day]);
  if (at === "wins") return shell(<Wins day={day} />, <><button className="btn quiet" onClick={() => closeOverlay()}>Not tonight</button>{next("Begin")}</>);
  if (at === "left") return shell(<Leftovers day={day} tomorrow={tomorrow} />, next());
  if (at === "money") return shell(<MoneyTonight day={day} />, next());
  if (at === "loose") return shell(<LooseEnds day={day} tomorrow={tomorrow} />, next());
  if (at === "tomorrow") return <Tomorrow day={day} tomorrow={tomorrow} step={step} steps={STEPS} onBack={() => go(step - 1)} onNext={() => go(step + 1)} />;
  return shell(<Closed day={day} />, <><span className="grow" /><button className="btn primary" onClick={() => { closeOverlay(); goTab("today"); toast("Rest well."); }}><I n="tick" /> Done</button></>);
}

/** The day is closed: the ring, his Shutdown block, and Head's own shutdown mark. */
async function closeIt(day: string) {
  const one = await oneFor(day);
  const oneTask = one?.taskId ? await db.tasks.get(one.taskId) : null;
  await markDay(day, { close: true, ...(one && (one.done || oneTask?.status === "done") ? { one: true } : {}) });
  await H.saveSettings({ lastShutdown: day }).catch(() => undefined);
  const b = (await loadDay(day)).find((x) => x.icon === "shutdown" && !x.deleted_at && x.status === "open");
  if (b) await completeBlock(b.id).catch(() => undefined);
}

/* ---------- 1. What you got done ---------- */
function Wins({ day }: { day: string }) {
  const { data } = useHeadData();
  const blocks = useLiveQuery(() => loadDay(day), [day], [] as RiverBlock[]);
  const lists = useLists(), f = useFocus();
  const list = useMemo(() => wins([...data.tasks.values()], blocks ?? [], day, lists), [data, blocks, day, lists]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <Dusk>{f.bird && <Bird size={92} eye={list.length ? "happy" : "open"} />}</Dusk>
      <h2>{new Date().getHours() < 17 ? "Closing early" : "Good evening, Anthony."}</h2>
      <p className="lede">{list.length ? `You got ${list.length} ${list.length === 1 ? "thing" : "things"} done today.` : "Some days are about showing up. That counts."}</p>
      {list.length > 0 && <div className="cd-wins">{list.slice(0, 8).map((w) => <div key={w} className="cd-win"><span className="cd-tick"><Icon n="tick" size={13} tone={false} /></span><span className="grow">{w}</span></div>)}
        {list.length > 8 && <div className="quiet mo-note">and {list.length - 8} more</div>}</div>}
    </>
  );
}

/* ---------- 2. Still open ---------- */
function Leftovers({ day, tomorrow }: { day: string; tomorrow: string }) {
  const { data } = useHeadData();
  const list = useMemo(() => leftovers([...data.tasks.values()], day), [data, day]);
  const later = async (ids: string[]) => {
    const undos: Awaited<ReturnType<typeof H.updateTask>>[] = [];
    for (const id of ids) undos.push(await H.updateTask(id, { when: tomorrow }));
    toast(ids.length === 1 ? "Moved to tomorrow" : `${ids.length} moved to tomorrow`, async () => { for (const u of undos) await u(); });
  };
  const done = async (id: string) => { const u = await H.completeTask(id); toast("Done", u); };
  return (
    <>
      <h2>Still open</h2>
      <p className="lede">{list.length ? "Give each one a home. Nothing has to be finished tonight." : "Nothing left from today."}</p>
      {list.length > 1 && <button className="btn" style={{ width: "100%", marginBottom: 12 }} onClick={() => void later(list.map((t) => t.id))}><I n="chevR" /> All to tomorrow</button>}
      <div className="cd-list">
        {list.map((t) => (
          <div key={t.id} className="cd-row">
            <span className="grow cd-t">{t.title}{t.when && t.when < day && <small className="quiet"> · from {shortDay(t.when)}</small>}</span>
            <button className="btn quiet sm" onClick={() => void later([t.id])}>Tomorrow</button>
            <button className="btn quiet sm" aria-label={`Done: ${t.title}`} onClick={() => void done(t.id)}><I n="tick" /></button>
          </div>
        ))}
      </div>
    </>
  );
}
const shortDay = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("en-US", { weekday: "short" });

/* ---------- 3. Loose ends ---------- */
function useLoose(day: string, tomorrow: string) {
  const { data } = useHeadData();
  const events = useLiveQuery(() => db.calendar.where("day").anyOf(day, tomorrow).toArray(), [day, tomorrow]) as CalEvent[] | undefined;
  const [picked, setPicked] = useState<Set<string> | null>(null);
  useEffect(() => { void (async () => setPicked(pickedCalendars(await dayPrefs(), calendarNames(await db.calendar.toArray()))))(); }, [events?.length]);
  const now = minutes(nowHHMM());
  const invites = picked ? toAnswer(events ?? [], picked, day, now) : [];
  const confirms = toConfirm(events ?? [], day, now);
  const asks = useMemo(() => [...data.tasks.values()].filter((t) => t.status === "open" && isAsk(t) && (!t.when || t.when <= tomorrow)).slice(0, 8), [data, tomorrow]);
  const owed = useMemo(() => checkIns([...data.tasks.values()], day).slice(0, 8), [data, day]); // people he's waiting on (Dec 26)
  const none = !invites.length && !confirms.length && !asks.length && !owed.length;
  return { invites, confirms, asks, owed, none, ready: !!picked && events !== undefined };
}
function LooseEnds({ day, tomorrow }: { day: string; tomorrow: string }) {
  const [, redraw] = useState(0);
  const { invites, confirms, asks, owed, none } = useLoose(day, tomorrow);
  return (
    <>
      <h2>Loose ends</h2>
      <p className="lede">{none ? "Nothing hanging. Nice." : "One tap each. Then they're off your mind."}</p>
      {invites.length > 0 && <button className="mo-need" onClick={() => openAnswers()}><Icon n="calendar" size={16} /> <span className="grow">{invites.length} {invites.length === 1 ? "invite" : "invites"} to answer</span><Icon n="chevR" size={15} tone={false} /></button>}
      {confirms.map((c) => (
        <div key={c.key} className="cd-row">
          <Icon n="talk" size={16} />
          <span className="grow cd-t">Confirm with {c.who ?? "them"} · {c.day === day ? "today" : "tomorrow"}{c.start ? ` ${shortTime(c.start)}` : ""}</span>
          <a className="btn quiet sm" href={`sms:${c.phone ?? ""}${/iPhone|iPad|Mac/.test(navigator.userAgent) ? "&" : "?"}body=${encodeURIComponent(`Still good for ${c.day === day ? "today" : "tomorrow"}${c.start ? " at " + shortTime(c.start) : ""}?`)}`}>Text</a>
          <button className="btn quiet sm" aria-label="Confirmed" onClick={() => { markConfirmed(c.key); redraw((n) => n + 1); }}><I n="tick" /></button>
        </div>
      ))}
      {owed.map((t) => (
        <div key={t.id} className="cd-row">
          <Icon n="waiting" size={16} />
          <span className="grow cd-t">{t.waiting!.who}: {t.title}</span>
          <a className="btn quiet sm" href={`sms:${/iPhone|iPad|Mac/.test(navigator.userAgent) ? "&" : "?"}body=${encodeURIComponent(`Hi ${t.waiting!.who}, just checking in on the ${t.title.charAt(0).toLowerCase() + t.title.slice(1)}. Any update?`)}`}>Text</a>
          <button className="btn quiet sm" onClick={async () => { const u = await H.updateTask(t.id, { waiting: { ...t.waiting!, followUp: addDays(day, 3) } }); toast("Again in 3 days", u); }}>Later</button>
          <button className="btn quiet sm" aria-label={`Got it: ${t.title}`} onClick={async () => { const u = await H.completeTask(t.id); toast("Got it", u); }}><I n="tick" /></button>
        </div>
      ))}
      {asks.map((t) => (
        <div key={t.id} className="cd-row">
          <Icon n="inbox" size={16} />
          <span className="grow cd-t">{t.title}</span>
          <button className="btn quiet sm" onClick={async () => { const u = await H.updateTask(t.id, { when: tomorrow }); toast("On tomorrow", u); }}>Tomorrow</button>
          <button className="btn quiet sm" aria-label={`Done: ${t.title}`} onClick={async () => { const u = await H.completeTask(t.id); toast("Done", u); }}><I n="tick" /></button>
          <button className="btn quiet sm" aria-label={`Not mine: ${t.title}`} onClick={async () => { const u = await H.deleteTask(t.id); toast("Off your list", u); }}><I n="close" /></button>
        </div>
      ))}
    </>
  );
}

/* ---------- 4. Tomorrow ---------- */
function Tomorrow({ day, tomorrow, step, steps, onBack, onNext }: { day: string; tomorrow: string; step: number; steps: number; onBack: () => void; onNext: () => void }) {
  const { data } = useHeadData();
  const blocks = useLiveQuery(() => loadDay(tomorrow), [tomorrow], [] as RiverBlock[]);
  const rows = (blocks ?? []).filter((b) => !b.deleted_at && b.status === "open").sort((a, b) => startMin(a) - startMin(b));
  const options = useMemo(() => [...data.tasks.values()]
    .filter((t) => t.status === "open" && !t.grocery && !t.someday && ((!!t.when && t.when <= tomorrow) || (!!t.due && t.due <= tomorrow)))
    .sort((a, b) => Number(!!b.important) - Number(!!a.important) || (a.due ?? "9").localeCompare(b.due ?? "9") || a.createdAt - b.createdAt)
    .slice(0, 6), [data, tomorrow]);
  const [pick, setPick] = useState<string | null>(null);
  const [other, setOther] = useState("");
  const chosen = other.trim() ? { text: other.trim(), taskId: null } : pick ? { text: options.find((t) => t.id === pick)?.title ?? "", taskId: pick } : null;
  const save = async () => {
    if (chosen) await setOne({ day: tomorrow, text: chosen.text.charAt(0).toUpperCase() + chosen.text.slice(1), taskId: chosen.taskId, done: false });
    onNext();
  };
  void day;
  return (
    <FlowShell title="Close the day" step={step} steps={steps} onBack={onBack}
      foot={<><span className="grow" /><button className="btn primary" onClick={() => void save()}>{chosen ? "Set it" : "Skip"} <I n="chevR" /></button></>}>
      <h2>Tomorrow</h2>
      <p className="lede">{rows.length ? `Starts with ${rows[0].title}${rows[0].start ? " at " + shortTime(rows[0].start) : ""}.` : "Nothing planned yet."}</p>
      {rows.length > 0 && (
        <div className="mo-day">
          {rows.slice(0, 5).map((b) => {
            const look = blockLook(b);
            return <div key={b.id} className="mo-row"><span className="mo-t">{shortTime(b.start)}</span><span className="mo-ic" style={k(look.color)}><Icon n={look.icon} size={15} /></span><span className="grow">{b.title}</span></div>;
          })}
        </div>
      )}
      <div className="lbl" style={{ marginTop: 18 }}>Tomorrow's one thing</div>
      {options.length > 0 && (
        <div className="mo-ones" role="radiogroup" aria-label="Tomorrow's one thing">
          {options.map((t) => (
            <button key={t.id} role="radio" aria-checked={pick === t.id && !other.trim()} className={"mo-one" + (pick === t.id && !other.trim() ? " on" : "")} onClick={() => { setPick(t.id); setOther(""); }}>
              <span className="mo-one-dot" /><span className="grow">{t.title}</span>
            </button>
          ))}
        </div>
      )}
      <input className="field mo-other" placeholder={options.length ? "Or something else" : "What matters most tomorrow?"} value={other} aria-label="Something else" onChange={(e) => setOther(e.target.value)} />
    </FlowShell>
  );
}

/* ---------- 5. Day closed ---------- */
/** He flies home with tonight's twig and tucks it in. The one this twig earned comes with it. */
function FlyHome() {
  const n = Math.max(1, twigsOf(useDays())), prize = treasureAt(n), bird = useBird(), f = useFocus();
  if (!f.bird) return null;
  return (
    <div className="fh">
      <div className="fh-sky" aria-hidden="true">
        <svg className="fh-wire" viewBox="0 0 340 200" preserveAspectRatio="none"><path d="M0 159Q170 183 340 153" /></svg>
        <span className="fh-nest"><Nest n={n} size={132} fresh treasures={treasuresOf(n).map((t) => t.key)} bird={{ eye: "happy" }} birdClass="fh-sit" /></span>
        <span className="fh-bird" style={{ top: 44 + (rimOf(n) + 34) * 1.5 - 96 }}><Bird size={126} fly twig /></span>
      </div>
      <p className="fh-say">{prize ? prize.say : n === 1 ? "The first twig of the nest." : `Twig ${n} is in.${bird.name ? ` ${bird.name} is home.` : ""}`}</p>
    </div>
  );
}

function Closed({ day }: { day: string }) {
  return (
    <>
      <FlyHome />
      <h2 className="fh-h">Day closed.</h2>
      <RingRow day={day} big />
      <div className="lbl" style={{ marginTop: 22 }}>Anything to pray about tonight?</div>
      <PrayerAdd />
    </>
  );
}
