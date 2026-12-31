/* The Morning (Dec 12): his own routine, one calm step at a time: "Bible + prayer, look over today", and the brain dump he likes to do
   each morning. About five minutes past his devotional and prayer.
   1. Good morning: the day, a sunrise wearing today's weather (Sky.tsx), and what the weather means for the walks.
   2. Your devotional: a reminder to open his 365-day book first (Perch shows no Scripture of its own; his words).
   3. Pray: his ever-going list (all of it, with notes; see Prayers.tsx), answered ones remembered.
   4. Empty your head: the dump. Today's things land loose.
   5. Your day (Dec 30: "in the morning I want to be able to review my day, and make changes to where I see fit"): the whole day as a
      board, everything he just said on it. Move any of it. And what needs him.
   6. One thing: the one that matters most today. It stays on Today until it's done. */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, type CalEvent } from "../lib/db";
import { addDays, minutes, nowHHMM, shortTime, today as todayKey } from "../lib/time";
import { dayLine } from "../lib/shape";
import { tickExtra } from "../lib/extras";
import { Board, onBoard, useDay } from "./Board";
import { dayPrefs, pickedCalendars, calendarNames } from "../lib/autofill";
import { toAnswer } from "../lib/answers";
import { toConfirm } from "../lib/adds";
import { dueBills } from "../lib/budget";
import { focusNow } from "../lib/focus";
import { useMoneyNow } from "../lib/money-day";
import { PaydayCard, ShortRow } from "./MoneyDay";
import { answeredList, dayOfYear, devoRead, headsUp, hello, lastMorning, markMorningDone, openPrayers, setDevoRead, setOne, skyOf, usePrayers, weather, wxLook, cachedWx, type Wx } from "../lib/morning";
import { AnsweredRows, PrayerAdd, PrayerRows } from "./Prayers";
import { FlowShell } from "../head/ui/flows";
import { DumpInline } from "../head/ui/dump";
import { openOverlay, closeOverlay } from "../head/useHead";
import * as H from "../head/store";
import { prime, useCanSpeak } from "../lib/speak";
import { toast } from "../lib/toast";
import { I, Icon } from "../ui/Icon";
import { Sky } from "../ui/Sky";
import { openAnswers } from "./Answers";
import { WEEKDAY, dowOf } from "../lib/week";
import { comingUp, nameOf, useDates, whenIn } from "../lib/dates";
import { HeadsRows } from "./Ahead";

const MON = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const STEPS = 6;

export function MorningFlow() {
  const day = todayKey();
  const [step, setStep] = useState(0);
  const [wx, setWx] = useState<Wx | null>(() => cachedWx(day));
  useEffect(() => { let live = true; void weather(day).then((w) => { if (live && w) setWx(w); }); return () => { live = false; }; }, [day]);
  const go = (n: number) => { setStep(n); document.querySelector(".flow-body")?.scrollTo(0, 0); };
  const next = (label = "Next") => <><span className="grow" /><button className="btn primary" onClick={() => go(step + 1)}>{label} <I n="chevR" /></button></>;
  const shell = (body: ReactNode, foot: ReactNode) => (
    <FlowShell title="Morning" step={step} steps={STEPS} onBack={step ? () => go(step - 1) : null} foot={foot}>{body}</FlowShell>
  );
  // "Not today" lives here (not as an ✕ on Today's strip): the strip stays one clean line (Dec 12 audit).
  const notToday = <button className="btn quiet" onClick={() => { markMorningDone(day); closeOverlay(); }}>Not today</button>;
  if (step === 0) return shell(<Cover day={day} wx={wx} />, <>{notToday}{next("Begin")}</>);
  if (step === 1) return shell(<Devotional day={day} />, next());
  if (step === 2) return shell(<Pray day={day} />, next());
  if (step === 3) return shell(
    <>
      <h2>Empty your head</h2>
      <p className="lede">Everything on your mind. Perch sorts it, and today's things land on your day next.</p>
      <DumpInline planToday onDone={() => go(4)} />
    </>,
    <><span className="grow" /><button className="btn" onClick={() => go(4)}>Nothing more <I n="chevR" /></button></>);
  if (step === 4) return shell(<YourDay day={day} />, next("Looks good"));
  return <OneThing day={day} onBack={() => go(4)} />;
}

/** Yesterday's Morning didn't happen, but he's done them before. No count, no score: the day just starts here (Dec 29). */
const missed = (day: string) => { const last = lastMorning(); return !!last && last < addDays(day, -1); };

/* ---------- 1. Good morning ---------- */
function Cover({ day, wx }: { day: string; wx: Wx | null }) {
  const h = +nowHHMM().slice(0, 2);
  const look = wx ? wxLook(wx.code) : null;
  const ups = wx ? headsUp(wx, h) : [];
  const [added, setAdded] = useState<string[]>([]), voice = useCanSpeak();
  async function addTask(title: string) {
    const t = await H.createTask({ title, when: day });
    setAdded((a) => [...a, title]);
    toast(`Added: ${title}`, async () => { await H.deleteTask(t.id); setAdded((a) => a.filter((x) => x !== title)); });
  }
  return (
    <div className="mo-cover">
      <Sky look={skyOf(wx)} />
      <p className="mo-date">{WEEKDAY[dowOf(day)]}, {MON[+day.slice(5, 7) - 1]} {+day.slice(8)}</p>
      <h2 className="mo-hello">{hello(h)},<br />Anthony.</h2>
      {wx && look && (
        <div className="mo-wx" aria-label={`${look.word}, high ${wx.hi}, low ${wx.lo}`}>
          <span className="mo-wx-ic"><Icon n={look.icon} size={30} /></span>
          <div className="grow">
            <b>{wx.hi}° <span>/ {wx.lo}°</span></b>
            <small>{look.word}{wx.rain >= 30 && look.icon !== "rain" && look.icon !== "snow" ? ` · ${wx.rain}% rain` : ""}{wx.sunrise ? ` · Sunrise ${shortTime(wx.sunrise)}` : ""}</small>
          </div>
        </div>
      )}
      {ups.map((u) => (
        <div key={u.text} className="mo-up">
          <span>{u.text}</span>
          {u.task && (added.includes(u.task)
            ? <span className="mo-up-done"><Icon n="tick" size={15} tone={false} /> On today</span>
            : <button className="btn sm" onClick={() => void addTask(u.task!)}><I n="plus" /> {u.task}</button>)}
        </div>
      ))}
      {voice && <button className="btn mo-listen" onClick={() => { prime(); openOverlay("brief", { auto: true }); }}><I n="play" tone={false} /> Read me my day</button>}
      <p className="mo-lede">{missed(day) ? "It's here when you're ready. Nothing to catch up on." : "Your devotional, prayer, your day, and the one thing that matters most."}</p>
    </div>
  );
}

/* ---------- 2. Your devotional ---------- */
function Devotional({ day }: { day: string }) {
  const [read, setRead] = useState(() => devoRead(day));
  const flip = () => { setRead(!read); setDevoRead(day, !read); void tickExtra(day, "morning", !read); }; // on his day too, when he'd picked it
  const d = new Date(day + "T12:00:00");
  return (
    <>
      <h2>Your devotional</h2>
      <p className="lede">Start with your book. Today's page first.</p>
      <button className={"mo-devo" + (read ? " done" : "")} aria-pressed={read} onClick={flip}>
        <span className="mo-devo-ic"><Icon n={read ? "tick" : "study"} size={22} /></span>
        <span className="grow">
          <b>{MON[d.getMonth()]} {d.getDate()}</b>
          <small>Day {dayOfYear(day)} of 365</small>
        </span>
        <span className="mo-devo-s">{read ? "Read" : "I read it"}</span>
      </button>
    </>
  );
}

/* ---------- 3. Pray ---------- */
function Pray({ day }: { day: string }) {
  const all = usePrayers();
  const list = openPrayers(all);
  const done = answeredList(all, day, 30);
  return (
    <>
      <h2>Pray</h2>
      <p className="lede">{list.length ? "Check each one as you pray. Tap one for its notes." : "Who and what is on your heart? Add them once; they stay on your list until they're answered."}</p>
      <PrayerRows items={list} day={day} />
      <PrayerAdd />
      <AnsweredRows items={done} day={day} />
    </>
  );
}

/* ---------- 5. Your day ---------- */
function YourDay({ day }: { day: string }) {
  const now = minutes(nowHHMM()), v = useDay(day);
  const events = useLiveQuery(() => db.calendar.where("day").equals(day).toArray(), [day], [] as CalEvent[]);
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [bills, setBills] = useState<{ name: string; amount: number; late: boolean }[]>([]);
  useEffect(() => { void (async () => setPicked(pickedCalendars(await dayPrefs(), calendarNames(await db.calendar.toArray()))))(); }, [events.length]);
  useEffect(() => { if (focusNow().bills) void dueBills(day, 0, 20).then((b) => setBills(b.filter((x) => !x.paid && x.date <= day).map((x) => ({ name: x.name, amount: x.amount, late: x.date < day })))).catch(() => undefined); }, [day]);
  const invites = picked ? toAnswer(events ?? [], picked, day, now).filter((e) => e.day === day) : [];
  const confirms = toConfirm(events ?? [], day, now).filter((c) => c.day === day);
  const needs = invites.length + confirms.length + bills.length;
  const cash = useMoneyNow(day);
  const special = comingUp(useDates(), day); // birthdays and the like, today or within the week
  const seen = useMemo(() => new Set(onBoard(v).map((t) => t.id)), [v]);
  return (
    <>
      <h2>Your day</h2>
      <p className="lede">{v ? dayLine(v.shape) : ""} {v?.shape.spots.some((s) => s.kind === "fixed" && !s.past) ? "The rest is yours." : "It's all yours."}</p>
      <PaydayCard day={day} m={cash} />
      <Board day={day} />
      {special.map((x) => <div key={x.d.id} className="mo-need mo-date-up"><Icon n="gift" size={16} /> <span className="grow">{nameOf(x.d)} is {whenIn(x)}</span></div>)}
      <HeadsRows today={day} skip={seen} />
      {(needs > 0 || !!cash?.low?.low || (!!cash?.pp && cash.pp.start !== day && cash.pp.live < -0.5)) && (
        <div className="mo-needs">
          <div className="lbl">Needs you</div>
          <ShortRow day={day} m={cash} />
          {invites.length > 0 && <button className="mo-need" onClick={() => openAnswers()}><Icon n="calendar" size={16} /> <span className="grow">{invites.length} {invites.length === 1 ? "invite" : "invites"} to answer</span><Icon n="chevR" size={15} tone={false} /></button>}
          {confirms.map((c) => <div key={c.key} className="mo-need"><Icon n="talk" size={16} /> <span className="grow">Confirm with {c.who ?? "them"}{c.start ? ` · ${shortTime(c.start)}` : ""}</span></div>)}
          {bills.map((b) => <div key={b.name} className="mo-need"><Icon n="bill" size={16} /> <span className="grow">{b.name} ${Math.round(b.amount)} {b.late ? "is late" : "is due today"}</span></div>)}
        </div>
      )}
    </>
  );
}

/* ---------- 6. One thing ---------- */
function OneThing({ day, onBack }: { day: string; onBack: () => void }) {
  const v = useDay(day), options = useMemo(() => onBoard(v).slice(0, 6), [v]); // the same pieces he just laid out, the pressing ones first
  const [pick, setPick] = useState<string | null>(null);
  const [other, setOther] = useState("");
  const chosen = other.trim() ? { text: other.trim(), taskId: null } : pick ? { text: options.find((t) => t.id === pick)?.title ?? "", taskId: pick } : null;
  async function finish() {
    if (chosen) await setOne({ day, text: chosen.text.charAt(0).toUpperCase() + chosen.text.slice(1), taskId: chosen.taskId, done: false });
    markMorningDone(day);
    closeOverlay();
    toast(chosen ? "Go get it." : "Have a good day.");
  }
  return (
    <FlowShell title="Morning" step={5} steps={STEPS} onBack={onBack}
      foot={<><span className="grow" /><button className="btn primary" onClick={() => void finish()}><I n="tick" /> {chosen ? "Go get it" : "Done"}</button></>}>
      <h2>Your one thing</h2>
      <p className="lede">If you only get one thing done today, make it this one.</p>
      {options.length > 0 && (
        <div className="mo-ones" role="radiogroup" aria-label="Your one thing">
          {options.map((t) => (
            <button key={t.id} role="radio" aria-checked={pick === t.id && !other.trim()} className={"mo-one" + (pick === t.id && !other.trim() ? " on" : "")} onClick={() => { setPick(t.id); setOther(""); }}>
              <span className="mo-one-dot" /><span className="grow">{t.title}</span>
            </button>
          ))}
        </div>
      )}
      <input className="field mo-other" placeholder={options.length ? "Or something else" : "What matters most today?"} value={other} aria-label="Something else"
        onChange={(e) => setOther(e.target.value)} />
    </FlowShell>
  );
}
