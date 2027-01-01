/* Today (rebuilt Dec 30). His words: "The layout of today is so strange? And doesn't make sense. Also remember I haven't worked out since
   we started this. So how can we design it about what I'm actually doing? And allowing the fluff to be accepted the night before?" and
   "stop being so locked into things, and treat my day like an open hand with opportunity, and the pieces all spread around."
   Top to bottom, always the same: the bird, one line that says where he is ("Open until 7:40"), at most one thing that needs him,
   the rest of the day, his pieces, and tomorrow. Nothing is said twice, and nothing is on his day that he doesn't do. */
import { ListLine } from "./Lists";
import { DatesLine } from "./Remembered";
import { HeadsLine } from "./Ahead";
import { DebtAsk } from "./Debt";
import { JobAsk } from "./JobMoney";
import { Wire } from "../ui/Wire";
import { JobLine } from "./Jobs";
import { TimerLine } from "./Timer";
import { Tap } from "../ui/Tap";
import { StudyAsk, turnWords } from "./Study";
import { turnFor } from "../lib/study";
import { MenuButton } from "../ui/SidePanel";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Dexie from "dexie";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../lib/db";
import { completeBlock, nowStep, toggleStep, type RiverBlock } from "../lib/river";
import { addDays, minutes, nowHHMM, today } from "../lib/time";
import { useToast } from "../lib/toast";
import { useGlide } from "../lib/flow";
import StepPlayer from "./StepPlayer";
import { nav, openOverlay, openTask } from "../head/useHead";
import { dumpWaiting } from "../head/ui/dump";
import { caughtUp, cloud, syncNow } from "../lib/sync";
import { CLOUD } from "../lib/supabase";
import { placeTimedTasks } from "../head/river-bridge";
import { placeBillBlocks, useMoney } from "../lib/money";
import { MoneyAsk, TillLine } from "./MoneyDay";
import { hideBillBlocks, useFocus } from "../lib/focus";
import { AnswersLine } from "./Answers";
import { AsksLine } from "./AbbySheet";
import { BillsLine } from "./Bills";
import { planWeekDue } from "./PlanWeek";
import { clock } from "../lib/talk-words";
import { cachedWx, morningDone, setOne, useOne, weather, wxLook, type Wx } from "../lib/morning";
import { markConfirmed, toConfirm, useAdds, useConfirmKeys, type Confirm } from "../lib/adds";
import { endOf, moment, startMin } from "../lib/coach";
import { dayLine, heroWords } from "../lib/shape";
import { WEEKDAY, blocksFor, dowOf, kindOf, loadWeek, swapDay, weekKeyOf, type DayKind } from "../lib/week";
import { justDone, markJustDone } from "../lib/motion";
import { Layer } from "../ui/Layer";
import { Icon } from "../ui/Icon";
import { blockLook } from "../ui/colors";
import { dateChoices, dateDayToday, markDateDayDone, pickDateDay, useDateDay } from "../lib/dateday";
import { markDay, useDays } from "../lib/days";
import { DayRows, isTodo, NowRows, onBoard, openFixed, openPiece, pieceOf, Pieces, useCarry, useDay, type DayView } from "./Board";
import { player } from "./PieceSheet";

interface Props { online: boolean; onSettings: () => void; }

const k = (color: string) => ({ ["--k" as string]: color }) as CSSProperties;
/* These effects can fire while another write is still open (a live query redraws Today mid-transaction);
   run them on their own, or they'd borrow that write's tables and fail ("objectStore not found"). */
const outside = <T,>(fn: () => Promise<T>) => Dexie.ignoreTransaction(fn);

function dateParts(key: string) {
  const [y, mo, d] = key.split("-").map(Number);
  const t = new Date(Date.UTC(y, mo - 1, d, 12));
  const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...o }).format(t);
  return { weekday: f({ weekday: "long" }), md: f({ month: "short", day: "numeric" }) };
}

/** Re-draw every 30 seconds (and when the phone wakes) so "now" stays true. */
function useClock() {
  const [, tick] = useState(0);
  useEffect(() => {
    const bump = () => tick((n) => n + 1);
    const iv = window.setInterval(bump, 30_000);
    const vis = () => { if (document.visibilityState === "visible") bump(); };
    document.addEventListener("visibilitychange", vis);
    window.addEventListener("focus", bump);
    return () => { window.clearInterval(iv); document.removeEventListener("visibilitychange", vis); window.removeEventListener("focus", bump); };
  }, []);
  return { nowMin: minutes(nowHHMM()), todayKey: today() };
}

/** Quiet housekeeping: tasks with a time sit at it; bills due today show up (while Money is on). */
function useUpkeep(todayKey: string): void {
  const timed = useLiveQuery(() => db.tasks.where("when").equals(todayKey).filter((t) => !!t.time && t.status === "open").primaryKeys(), [todayKey], [] as string[]);
  const timedSig = timed.join(",");
  useEffect(() => { if (timedSig) void outside(async () => { await caughtUp(); return placeTimedTasks(todayKey); }); }, [timedSig, todayKey]);
  // While Money waits (Dec 9: scheduling first), no bill reminders: ones already on the day come off.
  const focus = useFocus(), { summary: money } = useMoney();
  const billSig = focus.money && money?.today === todayKey ? "due:" + money.due_today.map((b) => b.id).join(",") : ""; // none left is news too: what's paid comes off
  useEffect(() => { if (billSig) void outside(async () => { await caughtUp(); return placeBillBlocks(todayKey); }); }, [billSig, todayKey]);
  useEffect(() => { if (!focus.money) void outside(() => hideBillBlocks(todayKey)); }, [focus.money, todayKey]);
}

export default function Today(props: Props) {
  const { nowMin, todayKey } = useClock(), tomorrow = addDays(todayKey, 1);
  useUpkeep(todayKey);
  const [daySheet, setDaySheet] = useState(false), focus = useFocus();
  const kind = useLiveQuery(() => kindOf(todayKey), [todayKey], "usual" as DayKind);
  const v = useDay(todayKey), sig = v ? v.hand.any.map((p) => p.key).join() : "";
  const skip = useMemo(() => new Set(sig ? sig.split(",") : []), [sig]);
  const next = useDay(tomorrow, skip); // tomorrow: what tonight points at, and what the extras are for
  const closed = !!useDays()[todayKey]?.close;
  const late = v ? lateIn(v) : false;                                // after supper: tomorrow opens up right here
  const root = useRef<HTMLDivElement>(null), views = useMemo(() => [v, next], [v, next]);
  useCarry(root, views);
  const playing = player.use().id, blocks = useMemo(() => [...(v?.blocks ?? []), ...(next?.blocks ?? [])], [v, next]), playingBlock = blocks.find((b) => b.id === playing) ?? null;
  const after = (b: RiverBlock) => blocks.find((x) => x.day === b.day && x.status === "open" && !x.loose && x.id !== b.id && startMin(x) >= startMin(b)) ?? null;
  const m = useMemo(() => moment(v?.blocks ?? [], nowMin), [v?.blocks, nowMin]);
  const seen = useMemo(() => new Set(onBoard(v).map((t) => t.id)), [v]);

  const parts = dateParts(todayKey);
  return (
    <>
      <header className="t-head">
        <div className="t-left"><MenuButton />
        <h1 className="t-date"><button className="t-day" onClick={() => setDaySheet(true)} aria-label={`${parts.weekday} ${parts.md}. Change what kind of day it is`}>{parts.weekday} <span>{parts.md}</span><Icon n="chevD" size={18} tone={false} className="t-chev" /></button>
          {kind !== "usual" && <button className="t-kind" onClick={() => setDaySheet(true)}>{KINDS.find((x) => x.k === kind)?.label}</button>}</h1></div>
        <div className="top-actions">
          {!props.online && <span className="offline detail">offline</span>}
          <WxChip day={todayKey} />
        </div>
      </header>
      {focus.bird && <Wire day={todayKey} nowMin={nowMin} blocks={v?.blocks ?? []} m={m} kind={kind ?? "usual"} wake={v?.wake} />}

      <div ref={root}>
        {v && <Hero v={v} next={next} closed={closed} />}
        {v && <NowRows v={v} />}
        <OneLine day={todayKey} />
        <TimerLine />
        <JobLine jobsNow={m.now ? weekKeyOf(m.now) === "handyman" : kind === "handyman"} />
        <ListLine day={todayKey} nowMin={nowMin} />
        {/* What needs him, the most pressing first. One at a time: the rest wait behind "2 more" (Dec 30). */}
        <Strips>
          <SyncLine onSettings={props.onSettings} />
          <AnswersLine today={todayKey} nowMin={nowMin} />
          <ConfirmLine today={todayKey} nowMin={nowMin} />
          <BillsLine today={todayKey} />
          {focus.money && <AsksLine />}
          <DumpLine />
          <PlanWeekLine today={todayKey} nowMin={nowMin} />
          <HeadsLine today={todayKey} skip={seen} />
          <StudyAsk v={v?.study ?? null} today={todayKey} />
          <DatesLine today={todayKey} />
          <MoneyAsk today={todayKey} />
          <DebtAsk today={todayKey} />
          <JobAsk today={todayKey} />
          <DateDayLine today={todayKey} />
        </Strips>

        {v && <DayRows v={v} />}
        {v && !closed && v.shape.night !== "late" && <Pieces v={v} />}
        {focus.money && <TillLine day={todayKey} />}
        {v && <Earlier v={v} />}

        {late && next
          ? <section className="tmrw" aria-label="Tomorrow">
              <div className="pc-h tm-h"><h2>Tomorrow</h2><span>{dateParts(tomorrow).weekday}</span></div>
              <DayRows v={next} />
              <Pieces v={next} night />
            </section>
          : null}
        <div className="t-foot">
          {!late && <button data-spot="tomorrow" onClick={() => openOverlay("tomorrow")}><b>Tomorrow</b><small>{next ? dayLine(next.shape) : ""}</small></button>}
          <button onClick={() => openOverlay("ahead")}><b>Coming up</b><small>The next 30 days</small></button>
        </div>
      </div>

      {daySheet && <DayKindSheet todayKey={todayKey} onClose={() => setDaySheet(false)} />}
      {playingBlock && <StepPlayer block={playingBlock} nextBlock={after(playingBlock)} onClose={() => player.set({ id: null })} onNext={(id) => player.set({ id })} />}
    </>
  );
}

/** The day's work is behind him (or it's seven and nothing's on): the evening is for a look at tomorrow. */
function lateIn(v: DayView): boolean {
  const n = v.now ?? 0;
  if (n >= 20 * 60 + 30) return true;
  return n >= 19 * 60 && !(v.shape.nowB && ["work", "handyman"].includes(weekKeyOf(v.shape.nowB) ?? ""));
}

/** What needs him: one line at a time, the rest behind "2 more" (Dec 26: three; Dec 30: one). */
function Strips({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [n, setN] = useState(0);
  const [all, setAll] = useState(false);
  useEffect(() => { // each line decides for itself whether it's there, so count what's really on the page
    const el = box.current; if (!el) return;
    const count = () => setN(el.childElementCount);
    count(); const o = new MutationObserver(count); o.observe(el, { childList: true });
    return () => o.disconnect();
  }, []);
  const more = n - 1, glide = useGlide<HTMLDivElement>();
  return (
    <>
      <div ref={(e) => { box.current = e; glide(e); }} className={"strips" + (all ? " all" : "")}>{children}</div>
      {more > 0 && !all && <button className="strips-more" onClick={() => setAll(true)}>{more} more<Icon n="chevD" size={16} tone={false} /></button>}
    </>
  );
}

/* ---------- where he is ---------- */
/** Closing the day: from its time in his week (seven), once work is over. Sunday's is Plan your week. */
function useCloseAt(day: string): number { const s = useLiveQuery(async () => blocksFor(await loadWeek(), day).find((b) => b.key === "shutdown")?.start ?? null, [day], null); return s ? minutes(s) : 19 * 60; }

function Hero({ v, next, closed }: { v: DayView; next: DayView | null; closed: boolean }) {
  nav.use(); // redraw when a flow closes (the door to the Morning goes once it's done)
  const toast = useToast(), n = v.now ?? 0, s = v.shape, b = s.nowB, h = heroWords(s, { now: n, closed, tomorrow: next ? `Tomorrow: ${lowerFirst(dayLine(next.shape))}` : null });
  const closeAt = useCloseAt(v.day), working = !!b && ["work", "handyman"].includes(weekKeyOf(b) ?? "");
  const morning = !b && n >= s.wake - 150 && n < 11 * 60 && !morningDone(v.day), evening = !closed && n >= closeAt && !working, week = evening && planWeekDue(v.day, n);
  const turn = b && weekKeyOf(b) === "study" ? turnFor(v.study, v.day, b.id) : null; // the plan's thing for this evening (Dec 26)
  const title = turn ? turn.p.title : h.title, look = b ? blockLook(b) : null;
  return (
    <section className={"hero" + (b ? " on" : "")} aria-label="Now" data-spot={s.now?.takes ? s.now.id : undefined} style={look ? k(look.color) : undefined}>
      {h.kick && <p className="hero-k">{h.kick}</p>}
      <div className="hero-t">
        {look && <span className="now-ic"><Icon n={look.icon} size={22} /></span>}
        <h2 className={titleSize(title, !!b)}>{title}</h2>
        {b && <button className="now-more" aria-label={`More for ${b.title}`} onClick={() => void (isTodo(b) ? openPiece(pieceOf(b, v.data), v.day) : openFixed(b, v.day))}><Icon n="more" size={20} tone={false} /></button>}
      </div>
      {turn ? <p className="hero-p">{turnWords(turn.t, turn.p, v.day)}</p> : h.sub && <p className="hero-p">{h.sub}</p>}
      {b?.end && <div className="now-bar" aria-hidden="true"><i style={{ width: `${Math.round(Math.min(1, Math.max(0, (n - startMin(b)) / Math.max(1, endOf(b) - startMin(b)))) * 100)}%` }} /></div>}
      {b && b.steps.length > 0 && <Steps b={b} />}
      {b && isTodo(b) && b.steps.length <= 1 && <div className="now-acts"><button className="go" onClick={async () => { markJustDone(b.id); toast("Done", await completeBlock(b.id)); }}><Icon n="tick" size={16} tone={false} />Done</button>{turn && <button className="sec" onClick={() => openOverlay("study")}>The plan</button>}</div>}
      {(morning || evening) && (
        <div className="doors">
          {morning && <button className="door" onClick={() => openOverlay("morning")}><Icon n="today" size={18} />Start your morning</button>}
          {evening && (week ? <button className="door" onClick={() => openOverlay("week")}><Icon n="calendar" size={18} />Plan your week</button> : <button className="door" onClick={() => openOverlay("shutdown")}><Icon n="shutdown" size={18} />Close the day</button>)}
        </div>
      )}
    </section>
  );
}
const lowerFirst = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

/** A block with steps of its own (a workout, a checklist he wrote): they show, and tick in place. */
function Steps({ b }: { b: RiverBlock }) {
  const toast = useToast(), cur = nowStep(b), n = b.steps.length, at = cur ? b.steps.indexOf(cur) : 0, from = n > 4 ? Math.max(0, Math.min(at, n - 4)) : 0, shown = b.steps.slice(from, from + 4);
  const tick = async (id: string) => { markJustDone(b.id); const r = await toggleStep(id); if (r.blockDone) toast("Done", r.undo); };
  return (
    <>
      <ol className="now-steps">
        {shown.map((st) => (
          <li key={st.id}>
            <button className={"now-row" + (st.done_at ? " ok" : "") + (cur?.id === st.id ? " cur" : "")} onClick={() => void tick(st.id)} aria-label={`${st.done_at ? "Undo" : "Done"}: ${st.label}`}>
              <span className={"sc" + (st.done_at ? " ok" : "")} data-pop={st.done_at && justDone(b.id) ? "" : undefined}>{st.done_at && <Icon n="tick" size={12} tone={false} />}</span>
              <span className="w">{st.label}</span><span className="v">{st.value ?? ""}</span>
            </button>
          </li>
        ))}
        {n > shown.length && <li className="now-more-steps">{b.doneCount}/{n} done</li>}
      </ol>
      {n > 1 && <div className="now-acts">
        <button className="go" onClick={() => player.set({ id: b.id })}><Icon n="play" size={14} />{b.doneCount ? "Keep going" : "Start"}</button>
        {b.doneCount < n && <button className="sec" onClick={async () => { markJustDone(b.id); toast("Done", await completeBlock(b.id)); }}><Icon n="tick" size={15} tone={false} />All done</button>}
      </div>}
    </>
  );
}

/** The top line is big; a long one steps down so it stays to two lines on a phone. */
const titleSize = (t: string, icon = false) => (t.length > (icon ? 28 : 40) ? "t-s" : t.length > (icon ? 13 : 18) ? "t-m" : undefined);

/** What's behind him: done, or gone by. One line until he taps it. */
function Earlier({ v }: { v: DayView }) {
  const [open, setOpen] = useState(false), from = new Date(v.day + "T00:00:00").getTime(), n = v.now ?? 0;
  const done = [...v.data.tasks.values()].filter((t) => t.status === "done" && (t.doneAt ?? 0) >= from).map((t) => ({ key: t.id, title: t.title, at: t.doneAt ?? 0, ok: true, tap: () => openTask(t.id) }));
  const blocks = v.blocks.filter((b) => b.source_type !== "task" && !["dayoff", "shutdown", "drive-in", "drive-home"].includes(weekKeyOf(b) ?? "") && b.source_type !== "drive" && (b.status === "done" || (b.status === "open" && !b.loose && endOf(b) <= n)))
    .map((b) => ({ key: b.id, title: b.title, at: from + endOf(b) * 60_000, ok: b.status === "done", tap: () => void openFixed(b, v.day) }));
  const all = [...done, ...blocks].sort((a, b) => a.at - b.at), ticked = all.filter((x) => x.ok).length;
  if (!all.length) return null;
  return (
    <section className="earlier">
      <button className="er-h" aria-expanded={open} onClick={() => setOpen(!open)}><Icon n={ticked ? "tick" : "later"} size={16} tone={false} />{ticked ? `${ticked} done today` : "Earlier today"}<Icon n={open ? "chevU" : "chevD"} size={16} tone={false} /></button>
      {open && <div className="er-l">{all.map((x) => <button key={x.key} className={"er" + (x.ok ? " ok" : "")} onClick={x.tap}><Icon n={x.ok ? "tick" : "dot"} size={15} tone={false} /><span>{x.title}</span></button>)}</div>}
    </section>
  );
}

/** Today's weather, small, by the date (Dec 12). Tap: the Morning (where it says what it means for the walks). */
function WxChip({ day }: { day: string }) {
  const [w, setW] = useState<Wx | null>(() => cachedWx(day));
  useEffect(() => { let live = true; void weather(day).then((x) => { if (live && x) setW(x); }); return () => { live = false; }; }, [day]);
  if (!w) return null;
  const look = wxLook(w.code);
  return (
    <button className="t-wx" onClick={() => openOverlay("morning")} aria-label={`${look.word}, high ${w.hi}°, low ${w.lo}°. Open the Morning`}>
      <Icon n={look.icon} size={18} tone={false} /><span>{w.hi}°</span>
    </button>
  );
}

/** His one thing for today (from the Morning), until it's done. When it's one of his tasks, it's the first of his pieces, starred, instead. */
function OneLine({ day }: { day: string }) {
  const o = useOne(day);
  const toast = useToast();
  if (!o || o.taskId || o.done) return null;
  const done = async () => {
    await setOne({ ...o, done: true });
    await markDay(o.day, { one: true }); // that ring closes too (N5)
    toast("That's the one. Well done.", async () => { await setOne({ ...o, done: false }); await markDay(o.day, { one: false }); });
  };
  return (
    <div className="dr todo one" role="group" aria-label={`Your one thing: ${o.text}`}>
      <span className="dr-t" /><span className="sc-w"><button className="dr-ck" aria-label={`Done: ${o.text}`} onClick={() => void done()}><i className="tk" /></button><Tap onTap={() => void done()} /></span>
      <span className="dr-main"><b>{o.text}</b><small>your one thing</small></span>
    </div>
  );
}

/** Sunday afternoon and Monday morning, until it's done: 10 minutes to set up the week (Dec 11). */
function PlanWeekLine({ today: day, nowMin }: { today: string; nowMin: number }) {
  const o = nav.use().overlay; // redraw when the flow closes
  if (o?.name === "week" || !planWeekDue(day, nowMin)) return null;
  return (
    <button className="nx nx-strip" style={k("var(--accent)")} onClick={() => openOverlay("week")} aria-label="Plan your week. About 10 minutes. Open">
      <span className="nx-l">Week</span><span className="nx-t" />
      <span className="nx-ic"><Icon n="calendar" size={16} /></span>
      <b>Plan your week</b><small>10 min</small><Icon n="chevR" size={16} tone={false} />
    </button>
  );
}

/** Date day (Dec 15): on the day, "Pull a card from It's a date!"; on Monday or Tuesday with nothing picked, which day. */
function DateDayLine({ today: day }: { today: string }) {
  const dd = useDateDay();
  const say = useToast();
  const [, redraw] = useState(0);
  const show = dateDayToday(dd, day);
  if (!show) return null;
  if (show === "today") return (
    <div className="nx nx-strip dd-strip" style={k("var(--accent)")}>
      <span className="nx-l">Date</span><span className="nx-t" />
      <span className="nx-ic"><Icon n="heart" size={16} /></span>
      <span className="dd-body"><b>Date day</b><small>Pull a card from It's a date!</small></span>
      <button className="dd-done" aria-label="Date day done" onClick={() => { markDateDayDone(day); redraw((n) => n + 1); say("Have fun.", async () => { markDateDayDone(day, false); redraw((n) => n + 1); }); }}><Icon n="tick" size={16} tone={false} /></button>
    </div>
  );
  const choices = dateChoices(day);
  return (
    <div className="nx nx-strip dd-strip dd-ask" style={k("var(--accent)")}>
      <span className="nx-l">Date</span><span className="nx-t" />
      <span className="nx-ic"><Icon n="heart" size={16} /></span>
      <span className="dd-body"><b>Date day this week?</b>
        <span className="dd-chips">
          {choices.map((d) => <button key={d} className="chip" onClick={() => void pickDateDay(day, d)}>{d === day ? "Today" : "Tomorrow"}</button>)}
          <button className="chip" onClick={() => void pickDateDay(day, null)}>Skip</button>
        </span>
      </span>
    </div>
  );
}

/** A plan with someone tomorrow (from noon) or later today: confirm it with one tap (Dec 11, "scheduling with people"). */
function ConfirmLine({ today: day, nowMin }: { today: string; nowMin: number }) {
  useAdds(); useConfirmKeys();
  const events = useLiveQuery(() => db.calendar.where("day").between(day, addDays(day, 1), true, true).toArray(), [day], []);
  const c = toConfirm(events ?? [], day, nowMin)[0];
  if (!c) return null;
  const when = `${c.day === day ? "today" : "tomorrow"}${c.start ? ` at ${clock(c.start)}` : ""}`;
  const what = c.who ? c.title.replace(new RegExp(`\\s*(?:with|&|and)\\s+(?:the\\s+)?${c.who}\\b`, "i"), "").trim() : c.title;
  const body = c.phone
    ? `Hi${c.who ? " " + c.who.split(" ")[0] : ""}, this is Anthony. Just confirming ${when}. Still good?`
    : `Hi ${c.who}, still good for ${what.toLowerCase() || "our plan"} ${when}${c.place ? ` at ${c.place}` : ""}?`;
  const href = `sms:${c.phone ?? ""}${/iPhone|iPad|Mac/.test(navigator.userAgent) ? "&" : "?"}body=${encodeURIComponent(body)}`;
  return <ConfirmStrip c={c} label={`Confirm with ${c.who ?? "them"}`} sub={`${c.who ? what : c.title} · ${when}`} href={href} />;
}
function ConfirmStrip({ c, label, sub, href }: { c: Confirm; label: string; sub: string; href: string }) {
  return (
    <div className="cf" role="group" aria-label={`${label}: ${sub}`}>
      <span className="nx-ic" style={k("var(--c-people)")}><Icon n="talk" size={16} /></span>
      <b>{label}<small>{sub}</small></b>
      <a href={href} onClick={() => markConfirmed(c.key)}><Icon n="talk" size={15} tone={false} />Text</a>
      <button aria-label="Done, already confirmed" onClick={() => markConfirmed(c.key)}><Icon n="tick" size={16} tone={false} /></button>
    </div>
  );
}

/** A dump he started and didn't put away stays in sight until it is (Dec 2: "missing all my dumps"). */
function DumpLine() {
  const o = nav.use().overlay; // redraw when the dump closes
  const t = o?.name === "dump" ? "" : dumpWaiting();
  if (!t) return null;
  const words = t.split(/\s+/).length;
  return (
    <button className="nx nx-strip" style={k("var(--c-head)")} onClick={() => openOverlay("dump")} aria-label="Your dump is waiting. Open it">
      <span className="nx-l">Dump</span><span className="nx-t" />
      <span className="nx-ic"><Icon n="head" size={16} /></span>
      <b>Waiting to be put away</b><small>{words} words</small><Icon n="chevR" size={16} tone={false} />
    </button>
  );
}

/** When Perch can't sync, his calendar and Claude's tasks stop coming in. Say so, once it has tried (Dec 2). */
const SYNC_STALE_H = 6;
function SyncLine({ onSettings }: { onSettings: () => void }) {
  const c = cloud.use();
  const [, bump] = useState(0);
  if (!CLOUD || !c.checked || c.busy) return null;
  const ageH = c.lastSync ? (Date.now() - Date.parse(c.lastSync)) / 3600_000 : Infinity;
  const out = !c.signedIn;
  if (!out && !c.error && ageH < SYNC_STALE_H) return null;
  const d = c.lastSync ? new Date(c.lastSync) : null;
  const when = d ? (ageH < 20 ? "" : d.toLocaleDateString("en-US", { weekday: "short" }) + " ") + d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).replace(/\s?[AP]M$/i, "") : "";
  const text = out ? "Not syncing" : when ? `Synced ${when}` : "Not synced yet";
  return (
    <button className="nx nx-strip nsync" style={k("var(--warn)")} onClick={() => { if (out) onSettings(); else { void syncNow().then(() => bump((n) => n + 1)); } }}
      aria-label={`${text}${out ? ": signed out. Open Settings to sign in" : ". Try again"}`}>
      <span className="nx-l">Sync</span><span className="nx-t" />
      <span className="nx-ic"><Icon n="sync" size={16} /></span>
      <b>{text}</b><small>{out ? "Sign in" : "Retry"}</small>
    </button>
  );
}

/* ---------- a day that isn't like the rest ---------- */

const KINDS: { k: DayKind; label: string; icon: "today" | "briefcase" | "job" | "weekend" }[] = [
  { k: "usual", label: "Usual", icon: "today" }, { k: "work", label: "Work", icon: "briefcase" },
  { k: "handyman", label: "Handyman", icon: "job" }, { k: "off", label: "Day off", icon: "weekend" },
];
/** Tap the date: Thanksgiving week, a sick day, a Saturday job. Today or tomorrow becomes another kind of day. */
function DayKindSheet({ todayKey, onClose }: { todayKey: string; onClose: () => void }) {
  const toast = useToast();
  const days = [todayKey, addDays(todayKey, 1)];
  const kinds = useLiveQuery(() => Promise.all(days.map(kindOf)), [todayKey], ["usual", "usual"] as DayKind[]);
  const pick = async (day: string, k: DayKind) => {
    const u = await swapDay(day, k);
    toast(k === "usual" ? "↺ Back to usual" : `✓ ${day === todayKey ? "Today" : "Tomorrow"}: ${KINDS.find((x) => x.k === k)!.label.toLowerCase()}`, u);
  };
  return (
    <Layer><div className="scrim" onClick={onClose}>
      <div className="sheet has-x" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="What kind of day">
        <button className="sheet-x" aria-label="Close" onClick={onClose}><Icon n="close" size={18} tone={false} /></button>
        <h2>Not a usual day?</h2>
        {days.map((d, i) => (
          <div key={d} className="dk">
            <div className="lbl" style={{ marginTop: i ? 18 : 0 }}>{i ? "Tomorrow" : "Today"} · {WEEKDAY[dowOf(d)]}</div>
            <div className="dk-row" role="group">
              {KINDS.map((x) => (
                <button key={x.k} className={"dk-c" + (kinds[i] === x.k ? " on" : "")} aria-pressed={kinds[i] === x.k} onClick={() => void pick(d, x.k)}>
                  <Icon n={x.icon} size={20} tone={kinds[i] === x.k} /><span>{x.label}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
        <p className="quiet" style={{ marginTop: 14 }}>Your calendar's events stay. Blocks you've ticked stay.</p>
      </div>
    </div></Layer>
  );
}
