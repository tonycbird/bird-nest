/* Plan your week (Dec 11). His words: "I would love to be a calendar person but I am not." His pick: 10 minutes on
   Sunday, 2 each morning, and Perch does the placing. Sunday's shutdown is this (a buzz at its time); it's also on
   Today Sunday afternoon and Monday morning until it's done, and in Talk ("plan my week").
   1. Your week: each day's shape and meetings, invites to answer.
   2. What's coming up: a dump for the week. Plans with a day and time go on his Google Calendar.
   3. Give your tasks a day: Perch picks a day for each loose task (work things on work days, home things on days
      off, study on study nights, no more than three a day); a tap changes it.
   4. Set. */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, type CalEvent } from "../lib/db";
import { addDays, minutes, nowHHMM, shortTime, today as todayKey } from "../lib/time";
import { blocksFor, dowOf, kindOf, loadWeek, WEEKDAY, type Week } from "../lib/week";
import { dayPrefs, pickedCalendars, calendarNames } from "../lib/autofill";
import { doublesIn, toAnswer } from "../lib/answers";
import { laneOf, type Lane } from "../lib/slots";
import { FlowShell } from "../head/ui/flows";
import { DumpInline } from "../head/ui/dump";
import { openMenu } from "../head/ui/actions";
import { closeOverlay, useHeadData } from "../head/useHead";
import * as H from "../head/store";
import { toast } from "../lib/toast";
import { I, Icon } from "../ui/Icon";
import { openAnswers } from "./Answers";
import type { Task } from "../head/types";

const DONE_LS = "nest:week-planned";
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayLabel = (d: string) => `${WEEKDAY[dowOf(d)].slice(0, 3)} ${MON[+d.slice(5, 7) - 1]} ${+d.slice(8)}`;

/** The week being planned: from tomorrow when it's afternoon (Sunday evening), else from today (Monday morning). */
export function weekStart(today: string, nowMin: number): string { return nowMin >= 12 * 60 ? addDays(today, 1) : today; }
export const weekDays = (start: string) => Array.from({ length: 7 }, (_, i) => addDays(start, i));
/** Sunday from 4 PM, or Monday before noon, until this week is planned. */
export function planWeekDue(today: string, nowMin: number): boolean {
  const dow = dowOf(today);
  const due = (dow === 0 && nowMin >= 16 * 60) || (dow === 1 && nowMin < 12 * 60);
  if (!due) return false;
  try { return localStorage.getItem(DONE_LS) !== weekStart(today, nowMin); } catch { return true; }
}
const markPlanned = (start: string) => { try { localStorage.setItem(DONE_LS, start); } catch { /* storage blocked */ } };

export type DayKindWord = "work" | "handyman" | "off";
export interface DayInfo { day: string; kind: DayKindWord; shape: string; study: boolean }
async function dayInfo(w: Week, day: string): Promise<DayInfo> {
  const swap = await kindOf(day);
  const bl = blocksFor(w, day);
  const work = bl.find((b) => b.key === "work");
  const handy = bl.find((b) => b.key === "handyman");
  const study = bl.some((b) => b.key === "study");
  const t = (x: string) => shortTime(x).replace(/:00/, "");
  if (swap === "off") return { day, kind: "off", shape: "Day off", study };
  if (swap === "handyman" || (!work && handy && swap !== "work")) return { day, kind: "handyman", shape: "Handyman day", study };
  if (work || swap === "work") return { day, kind: "work", shape: work ? `Work ${t(work.start)}–${t(work.end)}` : "Work", study };
  return { day, kind: "off", shape: "Day off", study };
}

/** A day for each loose task (pure, for tests). Work things on work days, handyman things on handyman days, home and
    errands on days off (else any day), study on study nights, calls any day; never past its due date; three a day at most. */
export function suggestDays(tasks: { id: string; lane: Lane; due: string | null }[], days: DayInfo[]): Map<string, string> {
  const load = new Map(days.map((d) => [d.day, 0]));
  const out = new Map<string, string>();
  for (const t of tasks) {
    const fits = (d: DayInfo) =>
      t.lane === "work" ? d.kind === "work" : t.lane === "handyman" ? d.kind === "handyman" : t.lane === "study" ? d.study
      : t.lane === "home" || t.lane === "shop" ? d.kind !== "work" : true;
    const ok = days.filter((d) => !t.due || d.day <= t.due);
    const pool = ok.filter(fits).length ? ok.filter(fits) : ok.length ? ok : days.slice(0, 1);
    const pick = pool.find((d) => (load.get(d.day) ?? 0) < 3) ?? [...pool].sort((a, b) => (load.get(a.day) ?? 0) - (load.get(b.day) ?? 0))[0];
    out.set(t.id, pick.day);
    load.set(pick.day, (load.get(pick.day) ?? 0) + 1);
  }
  return out;
}

const isReminder = (e: CalEvent) => !e.all_day && !!e.start && e.end === e.start;

export function PlanWeekFlow() {
  const nowMin = minutes(nowHHMM());
  const today = todayKey();
  const start = useMemo(() => weekStart(today, nowMin), [today]); // eslint-disable-line react-hooks/exhaustive-deps
  const days = useMemo(() => weekDays(start), [start]);
  const [step, setStep] = useState(0);
  const [info, setInfo] = useState<DayInfo[] | null>(null);
  const events = useLiveQuery(() => db.calendar.where("day").between(days[0], days[6], true, true).toArray(), [days[0]], [] as CalEvent[]);
  const [picked, setPicked] = useState<Set<string> | null>(null);
  useEffect(() => { void (async () => { const w = await loadWeek(); setInfo(await Promise.all(days.map((d) => dayInfo(w, d)))); })(); }, [days]);
  useEffect(() => { void (async () => setPicked(pickedCalendars(await dayPrefs(), calendarNames(await db.calendar.toArray()))))(); }, [events.length]);
  const mine = (events ?? []).filter((e) => !!picked && !!e.calendar && picked.has(e.calendar) && e.rsvp !== "declined")
    .sort((a, b) => (a.day + (a.all_day ? "" : a.start ?? "")).localeCompare(b.day + (b.all_day ? "" : b.start ?? "")));
  const invites = picked ? toAnswer(events ?? [], picked, today, nowMin).filter((e) => e.day <= days[6]) : [];
  const doubles = picked ? doublesIn(events ?? [], picked, today, nowMin).filter((d) => d.day <= days[6]) : [];
  const [placed, setPlaced] = useState(0);
  const go = (n: number) => { setStep(n); document.querySelector(".flow-body")?.scrollTo(0, 0); };
  const title = "Plan your week";
  const shell = (body: ReactNode, foot: ReactNode, back = true) => (
    <FlowShell title={title} step={step} steps={4} onBack={back && step ? () => go(step - 1) : null} foot={foot}>{body}</FlowShell>
  );
  const next = (label = "Next") => <><span className="grow" /><button className="btn primary" onClick={() => go(step + 1)}>{label} <I n="chevR" /></button></>;

  if (step === 0) {
    const meetings = mine.filter((e) => !e.all_day && !isReminder(e)).length;
    return shell(
      <>
        <h2>Your week</h2>
        <p className="lede">{dayLabel(days[0])} to {dayLabel(days[6])} · {meetings} {meetings === 1 ? "meeting" : "meetings"}</p>
        {(invites.length > 0 || doubles.length > 0) && (
          <button className="nx nx-strip pw-ask" onClick={() => openAnswers()} aria-label="Answer invites and pick between double-booked meetings">
            <span className="nx-l">Answer</span><span className="nx-t" />
            <span className="nx-ic"><Icon n="calendar" size={16} /></span>
            <b>{[invites.length ? `${invites.length} ${invites.length === 1 ? "invite" : "invites"}` : "", doubles.length ? `${doubles.length} double-booked` : ""].filter(Boolean).join(" · ")}</b>
            <Icon n="chevR" size={16} tone={false} />
          </button>
        )}
        <div className="pw-days">
          {days.map((d, i) => {
            const evs = mine.filter((e) => e.day === d);
            return (
              <section key={d} className="pw-day">
                <div className="pw-head"><b>{dayLabel(d)}</b><span>{info?.[i]?.shape ?? ""}</span></div>
                {evs.length ? evs.map((e) => (
                  <div key={e.id} className="pw-ev">
                    <span className="pw-t">{e.all_day ? "All day" : isReminder(e) ? "Due" : shortTime(e.start!)}</span>
                    <span className="pw-n">{e.title}{e.rsvp === "needsAction" ? <em> · not answered</em> : null}{e.id.startsWith("perch:") ? <em> · going to Google</em> : null}</span>
                  </div>
                )) : <div className="pw-none">Nothing on the calendar</div>}
              </section>
            );
          })}
        </div>
      </>,
      next(), false);
  }
  if (step === 1) {
    return shell(
      <>
        <h2>What's coming up?</h2>
        <p className="lede">Appointments, plans with people, due dates, things to get done. Plans with a day and time go on your calendar.</p>
        <DumpInline onDone={() => go(2)} />
      </>,
      <><span className="grow" /><button className="btn" onClick={() => go(2)}>Nothing else <I n="chevR" /></button></>);
  }
  if (step === 2) return shell(<PlaceTasks days={days} info={info ?? []} onPlaced={(n) => { setPlaced(n); go(3); }} />, null);
  const added = mine.filter((e) => e.id.startsWith("perch:")).length;
  return shell(
    <div className="pw-done">
      <span className="pw-done-ic"><Icon n="calendar" size={26} /></span>
      <h2>Your week is set</h2>
      <p className="lede">{[`${mine.filter((e) => !e.all_day && !isReminder(e)).length} meetings`, added ? `${added} going on your calendar` : "", placed ? `${placed} ${placed === 1 ? "task" : "tasks"} placed` : ""].filter(Boolean).join(" · ")}.</p>
      <p className="lede">Each morning, Today shows you the day. See you then.</p>
    </div>,
    <><span className="grow" /><button className="btn primary" onClick={() => { markPlanned(start); closeOverlay(); toast("Your week is set"); }}><I n="tick" /> Done</button></>);
}

/** Step 3: a day for each loose task, ready to accept with one tap. */
function PlaceTasks({ days, info, onPlaced }: { days: string[]; info: DayInfo[]; onPlaced: (n: number) => void }) {
  const { data } = useHeadData();
  const loose = useMemo(() => {
    const first = days[0];
    return [...data.tasks.values()]
      .filter((t) => t.status === "open" && !t.someday && !t.grocery && ((!t.when && !t.projectId) || (!!t.when && t.when < first)))
      .sort((a, b) => Number(!!b.when) - Number(!!a.when) || (a.due ?? "9").localeCompare(b.due ?? "9") || a.createdAt - b.createdAt)
      .slice(0, 12);
  }, [data, days]);
  const lane = (t: Task) => laneOf(t, (t.areaId && data.areas.get(t.areaId)?.name) || "", (t.projectId && data.projects.get(t.projectId)?.name) || "");
  const suggested = useMemo(() => suggestDays(loose.map((t) => ({ id: t.id, lane: lane(t), due: t.due })), info.length ? info : days.map((d) => ({ day: d, kind: "work" as const, shape: "", study: false }))),
    [loose, info]); // eslint-disable-line react-hooks/exhaustive-deps
  const [pick, setPick] = useState<Record<string, string | null>>({});
  const dayOf = (id: string) => (id in pick ? pick[id] : suggested.get(id) ?? null);
  const choose = (t: Task) => void openMenu(t.title, [
    ...days.map((d) => ({ text: dayLabel(d), icon: "calendar", run: () => setPick((p) => ({ ...p, [t.id]: d })) })),
    "-",
    { text: "Not this week", icon: "inbox", run: () => setPick((p) => ({ ...p, [t.id]: null })) },
  ] as never);
  const place = async () => {
    const undos: (() => Promise<void>)[] = [];
    for (const t of loose) { const d = dayOf(t.id); if (d) undos.push(await H.updateTask(t.id, { when: d }, { history: "placed in Plan your week" })); }
    if (undos.length) toast(`${undos.length} placed`, async () => { for (const u of undos.reverse()) await u(); });
    onPlaced(undos.length);
  };
  const n = loose.filter((t) => dayOf(t.id)).length;
  return (
    <>
      <h2>Give your tasks a day</h2>
      <p className="lede">{loose.length ? "Perch picked a day for each. Tap a day to change it." : "Nothing loose. Every task already has a day."}</p>
      {loose.length > 0 && (
        <div className="tlist pw-tasks">
          {loose.map((t) => {
            const d = dayOf(t.id);
            return (
              <div key={t.id} className="task pw-task">
                <div className="t-body"><span className="t-title">{t.title}</span>{t.when && <div className="t-meta"><span>Was {dayLabel(t.when)}</span></div>}</div>
                <button className={"pill pw-pick" + (d ? "" : " off")} onClick={() => choose(t)} aria-label={`${t.title}: ${d ? dayLabel(d) : "not this week"}. Change`}>{d ? dayLabel(d).split(" ")[0] : "Later"}</button>
              </div>
            );
          })}
        </div>
      )}
      <div className="row" style={{ marginTop: 14 }}>
        <span className="grow" />
        <button className="btn primary" onClick={() => void place()}><I n="tick" /> {n ? `Place ${n}` : "Next"}</button>
      </div>
    </>
  );
}
