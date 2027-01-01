/* Plan your week (Dec 11). His words: "I would love to be a calendar person but I am not." His pick: 10 minutes on
   Sunday, 2 each morning, and Perch does the placing. Sunday's shutdown is this (a buzz at its time); it's also on
   Today Sunday afternoon and Monday morning until it's done, and in Talk ("plan my week").
   0. Last week (Dec 26): what got done, days closed, what keeps getting moved. Skipped when there's nothing to show.
   1. Your week: each day's shape and meetings, invites to answer.
      Money (Dec 31), when it's on: last week's spending, this week's bills, what to watch, and a text to Abby.
   2. What's coming up: a dump for the week. Plans with a day and time go on his Google Calendar.
   3. Give your tasks a day: Perch picks a day for each loose task (work things on work days, home things on days
      off, study on study nights, no more than three a day); a tap changes it.
   4. Set. */
import { chosenFor, dateChoices, pickDateDay, useDateDay } from "../lib/dateday";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, type CalEvent } from "../lib/db";
import { addDays, minutes, nowHHMM, shortTime, today as todayKey } from "../lib/time";
import { blocksFor, dowOf, kindOf, loadWeek, WEEKDAY, type Week } from "../lib/week";
import { dayPrefs, pickedCalendars, calendarNames } from "../lib/autofill";
import { getMark, setMark } from "../lib/marks";
import { doublesIn, toAnswer } from "../lib/answers";
import { nameOf, nextOf, useDates } from "../lib/dates";
import { laneOf, type Lane } from "../lib/slots";
import { FlowFoot, FlowShell } from "../head/ui/flows";
import { DumpInline } from "../head/ui/dump";
import { openMenu } from "../head/ui/actions";
import { closeOverlay, useHeadData } from "../head/useHead";
import * as H from "../head/store";
import { toast } from "../lib/toast";
import { I, Icon } from "../ui/Icon";
import { openAnswers } from "./Answers";
import { useOver } from "../lib/guard";
import { LastWeek, useLookBack } from "./LookBack";
import { MoneyWeekPage, textAbbyMoney, useMoneyWeek } from "./MoneyWeek";
import type { LookBack } from "../lib/lookback";
import type { Task } from "../head/types";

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
  return getMark("week") !== weekStart(today, nowMin);
}
const markPlanned = (start: string) => setMark("week", start);

type Page = "last" | "week" | "money" | "dump" | "tasks" | "done";
export type DayKindWord = "work" | "handyman" | "off";
export interface DayInfo { day: string; kind: DayKindWord; shape: string; study: boolean }
async function dayInfo(w: Week, day: string): Promise<DayInfo> {
  const swap = await kindOf(day);
  const bl = blocksFor(w, day);
  const work = bl.find((b) => b.key === "work");
  const handy = bl.find((b) => b.key === "handyman");
  const nights = w.days.some((d) => d.some((b) => b.key === "study" && b.auto)), study = nights ? bl.some((b) => b.key === "study" && b.auto) : true; // the evenings he's said are for study; none said: any of them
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

/** Date day (Dec 15): Monday or Tuesday this week, for a card from "It's a date!". */
function DatePick({ today }: { today: string }) {
  const dd = chosenFor(useDateDay(), today);
  const choices = dateChoices(today);
  if (!choices.length) return null;
  const opt = (day: string | null, label: string) => {
    const on = !!dd && dd.day === day;
    return <button key={label} role="radio" aria-checked={on} className={"chip" + (on ? " on" : "")} onClick={() => void pickDateDay(today, day)}>{label}</button>;
  };
  return (
    <div className="pw-date">
      <div className="pw-date-h"><Icon n="heart" size={16} /> <b>Date day</b><span>A card from It's a date!</span></div>
      <div className="chips" role="radiogroup" aria-label="Date day this week">
        {choices.map((d) => opt(d, dowOf(d) === 1 ? "Monday" : "Tuesday"))}
        {opt(null, "Not this week")}
      </div>
    </div>
  );
}

export function PlanWeekFlow() {
  const nowMin = minutes(nowHHMM());
  const today = todayKey();
  const start = useMemo(() => weekStart(today, nowMin), [today]); // eslint-disable-line react-hooks/exhaustive-deps
  const days = useMemo(() => weekDays(start), [start]);
  const back = useLookBack(start);
  const [last, setLast] = useState<LookBack | null>(null); // last week's page, once there is one (it stays even when he clears it)
  const cash = useMoneyWeek(today, start), [money, setMoney] = useState(false); // its page is there from the start, or not at all
  const [step, setStep] = useState<Page | null>(null), [none, setNone] = useState(false); // none: no loose task, so no page for them
  useEffect(() => { if (back === undefined || cash === undefined) return; if (back) setLast(back); if (step === null) { setMoney(!!cash); setStep(back ? "last" : "week"); } }, [back, cash, step]);
  const pages: Page[] = [...(last ? ["last" as const] : []), "week", ...(money ? ["money" as const] : []), "dump", ...(none ? [] : ["tasks" as const]), "done"];
  const dates = useDates();
  const [info, setInfo] = useState<DayInfo[] | null>(null);
  const events = useLiveQuery(() => db.calendar.where("day").between(days[0], days[6], true, true).toArray(), [days[0]], [] as CalEvent[]);
  const [picked, setPicked] = useState<Set<string> | null>(null);
  useEffect(() => { void (async () => { const w = await loadWeek(); setInfo(await Promise.all(days.map((d) => dayInfo(w, d)))); })(); }, [days]);
  useEffect(() => { void (async () => setPicked(pickedCalendars(await dayPrefs(), calendarNames(await db.calendar.toArray()))))(); }, [events.length]);
  const mine = (events ?? []).filter((e) => !!picked && !!e.calendar && picked.has(e.calendar) && e.rsvp !== "declined")
    .sort((a, b) => (a.day + (a.all_day ? "" : a.start ?? "")).localeCompare(b.day + (b.all_day ? "" : b.start ?? "")));
  const invites = picked ? toAnswer(events ?? [], picked, today, nowMin).filter((e) => e.day <= days[6]) : [];
  const doubles = picked ? doublesIn(events ?? [], picked, today, nowMin).filter((d) => d.day <= days[6]) : [];
  const [placed, setPlaced] = useState(0), over = useOver(mine);
  const go = (p: Page) => { setStep(p); document.querySelector(".flow-body")?.scrollTo(0, 0); };
  const pastDump = async () => { const empty = !looseIn(await db.tasks.toArray(), days).length; setNone(empty); go(empty ? "done" : "tasks"); };
  const title = "Plan your week";
  const at = Math.max(0, pages.indexOf(step ?? pages[0]));
  const shell = (body: ReactNode, foot: ReactNode) => (
    <FlowShell title={title} step={at} steps={pages.length} onBack={at > 0 ? () => go(pages[at - 1]) : null} foot={foot}>{body}</FlowShell>
  );
  const next = (label = "Next", more?: ReactNode) => <>{more}<span className="grow" /><button className="btn primary" onClick={() => go(pages[at + 1])}>{label} <I n="chevR" /></button></>;
  if (step === null) return shell(null, null);
  if (step === "last" && last) return shell(<LastWeek l={last} />, next("The week ahead"));
  if (step === "money" && cash) return shell(<MoneyWeekPage w={cash} today={today} />, next("Next", <button className="btn" style={{ whiteSpace: "nowrap" }} onClick={() => void textAbbyMoney(cash, today)}><I n="talk" /> Text Abby</button>));

  if (step === "week") {
    const meetings = mine.filter((e) => !e.all_day && !isReminder(e)).length;
    return shell(
      <>
        <h2>Your week</h2>
        <p className="lede">{dayLabel(days[0])} to {dayLabel(days[6])} · {meetings} {meetings === 1 ? "meeting" : "meetings"}</p>
        <DatePick today={today} />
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
            const special = dates.filter((x) => nextOf(x, today).day === d);
            return (
              <section key={d} className="pw-day">
                <div className="pw-head"><b>{dayLabel(d)}</b><span>{info?.[i]?.shape ?? ""}</span></div>
                {special.map((x) => <div key={x.id} className="pw-ev"><span className="pw-t"><Icon n="gift" size={15} /></span><span className="pw-n">{nameOf(x)}</span></div>)}
                {evs.length ? evs.map((e) => (
                  <div key={e.id} className="pw-ev">
                    <span className="pw-t">{e.all_day ? "All day" : isReminder(e) ? "Due" : shortTime(e.start!)}</span>
                    <span className="pw-n">{e.title}{e.rsvp === "needsAction" ? <em> · not answered</em> : null}{e.id.startsWith("perch:") ? <em> · going to Google</em> : null}{over.has(e.id) ? <span className="over"><Icon n="heart" size={14} tone={false} /> {over.get(e.id)!.replace(/^./, (c) => c.toUpperCase())}</span> : null}</span>
                  </div>
                )) : special.length ? null : <div className="pw-none">Nothing on the calendar</div>}
              </section>
            );
          })}
        </div>
      </>,
      next());
  }
  if (step === "dump" || step === "money") {
    return shell(
      <>
        <h2>What's coming up?</h2>
        <p className="lede">Appointments, plans with people, due dates, things to get done. Plans with a day and time go on your calendar.</p>
        <DumpInline onDone={() => void pastDump()} />
      </>,
      <><span className="grow" /><button className="btn" onClick={() => void pastDump()}>Nothing else <I n="chevR" /></button></>);
  }
  if (step === "tasks") return shell(<PlaceTasks days={days} info={info ?? []} onPlaced={(n) => { setPlaced(n); go("done"); }} />, null);
  const added = mine.filter((e) => e.id.startsWith("perch:")).length, met = mine.filter((e) => !e.all_day && !isReminder(e)).length;
  return shell(
    <div className="pw-done">
      <span className="pw-done-ic"><Icon n="calendar" size={26} /></span>
      <h2>Your week is set</h2>
      <p className="lede">{[met === 1 ? "1 meeting" : `${met || "No"} meetings`, added ? `${added} going on your calendar` : "", placed ? `${placed} ${placed === 1 ? "task" : "tasks"} placed` : ""].filter(Boolean).join(" · ")}.</p>
      <p className="lede">Each morning, Today shows you the day. See you then.</p>
    </div>,
    <><button className="btn" onClick={async () => { const S = await import("../lib/share-week"); window.location.href = S.smsHref(await S.numberOf("Abby"), await S.weekText(start)); }}><I n="talk" /> Text Abby</button><span className="grow" /><button className="btn primary" onClick={() => { markPlanned(start); closeOverlay(); toast("Your week is set"); }}><I n="tick" /> Done</button></>);
}

/** Tasks with no day, or one that's gone by. June's tag isn't this week's job: heads up has it. */
const looseIn = (tasks: Task[], days: string[]) => tasks
  .filter((t) => t.status === "open" && !t.someday && !t.grocery && ((!t.when && !t.projectId) || (!!t.when && t.when < days[0])) && !(!t.when && ((t.due && t.due > addDays(days[6], 14)) || (t.opens && t.opens > days[6]))))
  .sort((a, b) => Number(!!b.when) - Number(!!a.when) || (a.due ?? "9").localeCompare(b.due ?? "9") || a.createdAt - b.createdAt)
  .slice(0, 12);

/** Step 3: a day for each loose task, ready to accept with one tap. */
function PlaceTasks({ days, info, onPlaced }: { days: string[]; info: DayInfo[]; onPlaced: (n: number) => void }) {
  const { data } = useHeadData();
  const loose = useMemo(() => looseIn([...data.tasks.values()], days), [data, days]);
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
      <FlowFoot><span className="grow" /><button className="btn primary" onClick={() => void place()}><I n="tick" /> {n ? `Place ${n}` : "Next"}</button></FlowFoot>
    </>
  );
}
