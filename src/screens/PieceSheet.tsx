/* What he can do with one piece (Dec 30): put it somewhere, give it a time, another day, done, or not today. One tap each, and an Undo.
   Work, home and meetings have their own: his hours, a day off, where it is. Everything the old block menu did is under More. */
import { useEffect, useState, type CSSProperties } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../lib/db";
import { completeBlock, moveBlock, skipBlock, softDelete, updateBlock, type RiverBlock } from "../lib/river";
import { addDays, minutes, shortTime, today as todayKey } from "../lib/time";
import { DAY_DEFAULTS, type DayPrefs } from "../lib/autofill";
import { setSetting, useSetting } from "../lib/settings";
import { hhmm, nameOf, placesFor, spotOf, type Spot } from "../lib/shape";
import { loosen, notToday, placePiece, timeIt, toDay, type Piece } from "../lib/pieces";
import { addMine, autoDays, dropExtra, loadExtras, removeMine, setAuto, setRest, takeExtra, type Offer, type When } from "../lib/extras";
import { WEEKDAY, blocksFor, dowOf, dropEvery, isExtraKey, keepEvery, loadWeek, swapDay, weekKeyOf } from "../lib/week";
import { dueWords } from "../lib/headsup";
import { clock } from "../lib/talk-words";
import { DAY1 } from "../lib/lists";
import { toast } from "../lib/toast";
import * as H from "../head/store";
import { createStore, goTab, openOverlay, openTask } from "../head/useHead";
import { openSheet, SheetFrame, type SheetProps } from "../head/ui/sheets";
import { pickDay, pickTime, TimeField } from "../ui/DayPicker";
import { I, Icon } from "../ui/Icon";
import { blockLook } from "../ui/colors";
import { fitApi } from "../body/host";
import { BlockForm } from "./BlockSheet";
import { finish, isTodo, pieceOf, useDay, type DayView } from "./Board";

const k = (c: string) => ({ ["--k" as string]: c }) as CSSProperties;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** The block being gone through step by step (Today shows it). */
export const player = createStore<{ id: string | null }>({ id: null });

export function findPiece(v: DayView, key: string): Piece | null {
  const all = [...v.hand.any, ...[...v.hand.at.values()].flat()], p = all.find((x) => x.key === key);
  if (p) return p;
  const b = v.blocks.find((x) => isTodo(x) && x.status === "open" && (`b:${x.id}` === key || (x.source_type === "task" && `t:${x.source_id}` === key)));
  return b ? pieceOf(b, v.data) : null;
}
const dayName = (v: DayView) => (v.day === v.today ? "today" : v.day === addDays(v.today, 1) ? "tomorrow" : WEEKDAY[dowOf(v.day)]);
/** "Tonight", "Tomorrow at 10 AM", "Anytime today" */
export function whereNow(p: Piece, v: DayView): string {
  if (p.block && !p.block.loose) return `${cap(dayName(v))} at ${clock(p.block.start)}`;
  const s = p.block ? spotOf(v.shape, p.block.id) : [...v.hand.at].find(([, xs]) => xs.some((x) => x.key === p.key))?.[0], spot = typeof s === "string" ? v.shape.spots.find((x) => x.id === s) : s;
  return spot ? (spot === v.shape.now ? "Now" : v.now == null ? `${cap(dayName(v))}, ${spot.name.toLowerCase()}` : spot.name) : `Anytime ${dayName(v)}`;
}
const t = (m: number) => shortTime(hhmm(m)).replace(/:00$/, "");
const spanOf = (s: Spot, v: DayView) => (s === v.shape.now ? `until ${t(s.to)}` : s.part === "evening" && s.to >= v.shape.bed ? `from ${t(s.from)}` : `${t(s.from)} to ${t(s.to)}`);

/** Close by itself once the thing it's about is gone. */
function useGone(gone: boolean, done: (v: unknown) => void) { useEffect(() => { if (gone) done(undefined); }, [gone]); } // eslint-disable-line react-hooks/exhaustive-deps

/* ---------- a thing to do ---------- */
export function PieceSheet({ id, day, done }: SheetProps & { id: string; day: string }) {
  const v = useDay(day), p = v ? findPiece(v, id) : null;
  useGone(!!v && !p, done);
  if (!v || !p) return null;
  const at = p.block ? spotOf(v.shape, p.block.id)?.id : [...v.hand.at].find(([, xs]) => xs.some((x) => x.key === p.key))?.[0], timed = !!p.block && !p.block.loose;
  const key = p.block ? weekKeyOf(p.block) : null, extra = isExtraKey(key), go = async (word: string, u: Promise<() => Promise<void>>) => { const undo = await u; done(undefined); toast(word, undo); };
  const sub = [whereNow(p, v), p.task?.due ? dueWords(p.task.due, v.today) : ""].filter(Boolean).join(" · ");
  const seen = new Set<string>(), places = placesFor(v.shape, p.call).filter((s) => !seen.has(s.name) && !!seen.add(s.name));
  return (
    <SheetFrame title={p.title} foot={<>
      {p.task ? <button className="btn" onClick={() => { done(undefined); openTask(p.task!.id); }}>Details</button> : <button className="btn" onClick={() => void go(`${p.title} is off ${dayName(v)}`, notToday(p, day))}>{v.now == null ? "Take it off" : "Not today"}</button>}
      {key === "morning" && v.now != null ? <button className="btn primary" onClick={() => { done(undefined); openOverlay("morning"); }}><I n="play" tone={false} /> Start</button>
        : p.block?.steps.length && v.now != null ? <button className="btn primary" onClick={() => { done(undefined); player.set({ id: p.block!.id }); }}><I n="play" tone={false} /> Step by step</button>
        : <button className="btn primary" onClick={() => void go("Done", finish(p))}><I n="tick" tone={false} /> Done</button>}
    </>}>
      <p className="lede ps-sub">{sub}</p>
      <div className="ps-go" role="group" aria-label="Where does it go?">
        {places.map((s) => <button key={s.id} className={"ps-p" + (at === s.id ? " on" : "")} aria-pressed={at === s.id} onClick={() => void go(s === v.shape.now ? "Now" : s.name, placePiece(p, day, s, v.now))}><b>{s === v.shape.now ? "Now" : s.name}</b><small>{spanOf(s, v)}</small></button>)}
        <button className={"ps-p" + (timed ? " on" : "")} aria-pressed={timed} onClick={async () => { const x = await pickTime({ title: "What time?", value: timed ? p.block!.start : null }); if (x) await go(`${cap(dayName(v))} at ${clock(x)}`, timeIt(p, day, x)); }}><b>At a time</b><small>{timed ? clock(p.block!.start) : "you pick"}</small></button>
        <button className={"ps-p" + (!at && !timed ? " on" : "")} aria-pressed={!at && !timed} onClick={() => void go("Anytime", loosen(p, day))}><b>Anytime</b><small>no rush</small></button>
      </div>
      <div className="chips ps-days">
        {v.day === v.today && <button className="chip" onClick={() => void go("Tomorrow", toDay(p, addDays(day, 1)))}>Tomorrow</button>}
        {v.day !== v.today && <button className="chip" onClick={() => void go("Today", toDay(p, v.today))}>Today</button>}
        {p.task && <button className="chip" onClick={async () => { const d = await pickDay({ title: "Which day?" }); if (d) await go(d === v.today ? "Today" : `${WEEKDAY[dowOf(d)]}`, toDay(p, d)); }}>Another day</button>}
        {key === "gym" && v.now != null && <button className="chip" onClick={() => { done(undefined); openBody(null); }}>Open my workout</button>}
        {(p.block && !extra) || timed || extra ? <button className="chip" onClick={() => { done(undefined); if (p.block) void openMore(p.block, v.today); }}>More</button> : null}
      </div>
    </SheetFrame>
  );
}

/* ---------- something that happens ---------- */
export function FixedSheet({ id, day, leave, done }: SheetProps & { id: string; day: string; leave: number | null }) {
  const v = useDay(day), b = v?.blocks.find((x) => x.id === id && !x.deleted_at) ?? null;
  const ev = useLiveQuery(async () => (b?.source_type === "calendar" && b.source_id ? (await db.calendar.get(b.source_id)) ?? null : null), [b?.source_id], null);
  useGone(!!v && !b, done);
  if (!v || !b) return null;
  const key = weekKeyOf(b), work = key === "work", cal = b.source_type === "calendar", place = ev?.location ?? "";
  const set = async (start: string | null, end: string | null) => {
    if (work) { const { shift } = await import("../lib/everyday-acts"), c = (x: string | null) => (x ? { h: +x.slice(0, 2) % 12 || 12, m: +x.slice(3), ap: +x.slice(0, 2) < 12 ? ("am" as const) : ("pm" as const) } : null); const r = await shift(day, c(start), c(end), v.today); toast(r.text, r.undo); return; }
    const from = start ?? b.start, len = b.end ? minutes(b.end) - minutes(b.start) : 30, to = end ?? (start ? hhmm(Math.min(minutes(from) + len, 1439)) : b.end);
    toast("Changed", await updateBlock(b.id, { title: b.title, start: from, end: to, kind: b.kind, icon: b.icon, steps: b.steps.map((s) => ({ label: s.label, value: s.value, done: !!s.done_at })) }));
  };
  const span = b.end ? `${clock(b.start)} to ${clock(b.end)}` : clock(b.start);
  return (
    <SheetFrame title={nameOf(b).name} foot={<button className="btn primary" onClick={() => done(undefined)}>Okay</button>}>
      <p className="lede ps-sub">{[span, ...nameOf(b).more, place ? place.split(",")[0] : "", leave != null ? `leave by ${shortTime(hhmm(leave))}` : ""].filter(Boolean).join(" · ")}</p>
      {cal ? <p className="quiet">It's on your Google Calendar. Change it there and it follows here.</p> : (
        <div className="two"><TimeField label="Start" value={b.start} onPick={(x) => { if (x) void set(x, null); }} /><TimeField label="End" value={b.end} empty="No end" onPick={(x) => { if (x) void set(null, x); }} /></div>
      )}
      <div className="chips ps-days">
        {place && <a className="chip" href={`https://maps.apple.com/?daddr=${encodeURIComponent(place)}`}>Directions</a>}
        {(work || key === "handyman") && <button className="chip" onClick={async () => { const u = await swapDay(day, "off"); done(undefined); toast(`${cap(dayName(v))} is a day off. Your plans stay.`, u); }}>I'm off {dayName(v)}</button>}
        {!work && key !== "handyman" && <button className="chip" onClick={async () => { const u = await skipBlock(b.id); done(undefined); toast(`${b.title} is off ${dayName(v)}`, u); }}>Not {dayName(v)}</button>}
        <button className="chip" onClick={() => { done(undefined); void openMore(b, v.today); }}>More</button>
      </div>
    </SheetFrame>
  );
}

/* ---------- open time: what goes here? ---------- */
export function SpotSheet({ id, day, done }: SheetProps & { id: string; day: string }) {
  const v = useDay(day), s = v?.shape.spots.find((x) => x.id === id) ?? null, [text, setText] = useState("");
  useGone(!!v && !s, done);
  if (!v || !s) return null;
  const here = v.hand.at.get(s.id) ?? [], extras = v.offers.front.filter((o) => !o.block);
  const add = async () => { const x = text.trim(); if (!x) return; setText(""); const made = await H.createTask({ title: cap(x), when: day }); await placePiece({ task: made }, day, s, v.now); toast(`Added: ${made.title}`, async () => { await H.deleteTask(made.id); }); };
  return (
    <SheetFrame title={s === v.shape.now ? "Now" : s.name} foot={<button className="btn primary" onClick={() => done(undefined)}>Okay</button>}>
      <p className="lede ps-sub">Open {spanOf(s, v)}. What would you like in it?</p>
      <div className="pcs">
        {here.map((p) => <button key={p.key} className="pc ex on" aria-pressed="true" onClick={() => void loosen(p, day)}><Icon n="tick" size={17} tone={false} /><span>{p.title}</span></button>)}
        {v.hand.any.slice(0, 12).map((p) => <button key={p.key} className="pc ex" aria-pressed="false" onClick={() => void placePiece(p, day, s, v.now)}><Icon n="plus" size={17} tone={false} /><span>{p.title}</span></button>)}
        {extras.map((o) => <button key={o.key} className="pc ex" aria-pressed="false" onClick={() => void takeExtra(day, o.key, v.wake, { at: hhmm(Math.max(s.from, v.now ?? 0)), loose: "in" })}><Icon n="plus" size={17} tone={false} /><span>{o.title}</span></button>)}
      </div>
      <form className="row mo-add" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <input className="field" placeholder="Something else" aria-label="Something else" value={text} enterKeyHint="done" onChange={(e) => setText(e.target.value)} />
        <button className="btn" type="submit" aria-label="Add it" disabled={!text.trim()}><I n="plus" /></button>
      </form>
    </SheetFrame>
  );
}

/* ---------- the extras ---------- */
const PARTS: { p: When; l: string }[] = [{ p: "morning", l: "Morning" }, { p: "day", l: "Daytime" }, { p: "evening", l: "Evening" }];
export function ExtrasSheet({ day, done }: SheetProps & { day?: string }) {
  const v = useDay(day ?? todayKey()), saved = useLiveQuery(loadExtras, [], null), week = useLiveQuery(loadWeek, [], null);
  const [text, setText] = useState(""), [part, setPart] = useState<When>("day"), [open, setOpen] = useState<string | null>(null), prefs = { ...DAY_DEFAULTS, ...useSetting<Partial<DayPrefs>>("day", {}) };
  if (!v || !saved || !week) return null;
  const list = [...v.offers.front, ...v.offers.more], word = dayName(v);
  const flip = async (o: Offer) => { if (o.block) await dropExtra(v.day, o.key); else await takeExtra(v.day, o.key, v.wake); };
  const add = async () => { const x = text.trim(); if (!x) return; setText(""); const r = await addMine(x, part); toast(`${cap(x)} is one of your extras`, r.undo); };
  return (
    <SheetFrame title="Extras" foot={<button className="btn primary" onClick={() => done(undefined)}>Done</button>}>
      <p className="lede ps-sub">Good things that wait for your yes. Nothing here lands by itself unless you say so.</p>
      {day && <><div className="lbl">For {word}</div><div className="pcs">{list.map((o) => <button key={o.key} className={"pc ex" + (o.block ? " on" : "")} aria-pressed={!!o.block} onClick={() => void flip(o)}><Icon n={o.block ? "tick" : "plus"} size={17} tone={false} /><span>{o.title}</span></button>)}</div></>}
      <div className="lbl">How each one works</div>
      <div className="card ex-list">
        {list.map((o) => { const days = autoDays(week, o.key), n = days.filter(Boolean).length, on = open === o.key; return (
          <div key={o.key} className="ex-row">
            <button className="ex-h" aria-expanded={on} onClick={() => setOpen(on ? null : o.key)}><Icon n={o.icon} size={18} /><span className="grow">{o.title}<small>{n === 7 ? "Every day" : n ? days.flatMap((d, i) => (d ? [WEEKDAY[i].slice(0, 3)] : [])).join(", ") : o.rest ? "Resting" : "Asks the night before"}</small></span><Icon n={on ? "chevU" : "chevD"} size={16} tone={false} /></button>
            {on && <div className="ex-b">
              <p className="quiet">On these days, without asking:</p>
              <div className="cl-days" role="group" aria-label={`Days for ${o.title}`}>{DAY1.map((d, i) => <button key={i} className={"cl-d" + (days[i] ? " on" : "")} aria-pressed={days[i]} aria-label={WEEKDAY[i]} onClick={() => void setAuto(o.key, i, !days[i], v.wake)}>{d}</button>)}</div>
              <label className="kv"><span>Ask me about it</span><input type="checkbox" checked={!o.rest} onChange={(e) => void setRest(o.key, !e.target.checked)} /></label>
              {o.key === "gym" && <label className="kv"><span>Put my workout plan on gym days</span><input type="checkbox" checked={prefs.workout} onChange={(e) => void setSetting("day", { ...prefs, workout: e.target.checked })} /></label>}
              {o.mine && <button className="btn sm" onClick={async () => toast(`${o.title} is gone`, await removeMine(o.key))}><I n="trash" /> Remove it</button>}
            </div>}
          </div>); })}
      </div>
      <div className="lbl">One of your own</div>
      <form className="row mo-add" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <input className="field" placeholder="Walk with Abby" aria-label="One of your own" value={text} enterKeyHint="done" onChange={(e) => setText(e.target.value)} />
        <button className="btn" type="submit" aria-label="Add it" disabled={!text.trim()}><I n="plus" /></button>
      </form>
      {text.trim() && <div className="chips ps-days" role="radiogroup" aria-label="When">{PARTS.map((x) => <button key={x.p} type="button" role="radio" aria-checked={part === x.p} className={"chip" + (part === x.p ? " on" : "")} onClick={() => setPart(x.p)}>{x.l}</button>)}</div>}
    </SheetFrame>
  );
}

/* ---------- everything else a block can do ---------- */
export const openMore = (b: RiverBlock, today: string) => openSheet(BlockMenu, { b, today });
function BlockMenu({ b, today, done }: SheetProps & { b: RiverBlock; today: string }) {
  const look = blockLook(b), wd = WEEKDAY[dowOf(b.day)], key = weekKeyOf(b), extra = isExtraKey(key);
  // "Every Wednesday" shows when this block isn't the week's yet (one he made, one he changed, an extra he said yes to).
  const differs = useLiveQuery(async () => {
    if (b.source_type && b.source_type !== "week") return false;
    if (!key) return true;
    const w = blocksFor(await loadWeek(), b.day).find((x) => x.key === key);
    return !w || (extra ? !w.auto : false) || w.start !== b.start || w.end !== b.end || w.title !== b.title;
  }, [b.id, b.start, b.end, b.title], false);
  const go = async (word: string, u: Promise<() => Promise<void>>) => { const undo = await u; done(undefined); toast(word, undo); };
  return (
    <SheetFrame title={<><span className="ring on" style={k(look.color)}><Icon n={look.icon} size={17} /></span>{b.title}</>}>
      <p className="quiet" style={{ margin: "-6px 0 10px" }}>{b.day === today ? "Today" : wd}{b.loose ? "" : ` · ${shortTime(b.start)}${b.end ? `–${shortTime(b.end)}` : ""}`}</p>
      <div className="menu">
        {b.source_type === "workout" && <button onClick={() => { openBody(b.source_id); done(undefined); }}><I n="lift" /> Open in Body</button>}
        {b.source_type === "task" && b.source_id && <button onClick={() => { openTask(b.source_id!); done(undefined); }}><I n="head" /> Open task</button>}
        {b.steps.length > 0 && b.status !== "done" && <button onClick={() => { done(undefined); player.set({ id: b.id }); }}><I n="play" /> Step by step</button>}
        <button onClick={() => { done(undefined); void openSheet(BlockForm, { day: b.day, block: b }); }}><I n="edit" /> Change time or steps</button>
        {differs && <button onClick={() => void go(`Every ${wd}`, keepEvery(b, b.steps.map((s) => ({ label: s.label, value: s.value })), today))}><I n="calendar" /> Every {wd}</button>}
        {b.status !== "done" && <button onClick={() => void go("Done", completeBlock(b.id))}><I n="check" /> Mark done</button>}
        <button onClick={() => void go(b.status === "skipped" ? "Back on" : "Skipped", skipBlock(b.id))}><I n={b.status === "skipped" ? "undo" : "skip"} /> {b.status === "skipped" ? "Un-skip" : "Skip today"}</button>
        {!key && <button onClick={() => void go("Moved to tomorrow", moveBlock(b.id))}><I n="arrow" /> Tomorrow</button>}
        {key && !extra
          ? <button className="danger" onClick={() => void go(`Off on ${wd}s`, dropEvery(b, today))}><I n="trash" /> Not on {wd}s</button>
          : <button className="danger" onClick={() => void go("In Trash", softDelete(b.id))}><I n="trash" /> Delete</button>}
      </div>
    </SheetFrame>
  );
}
/** A Body block opens the matching Fitness screen: the logger for the workout, the stretch session otherwise. */
function openBody(sourceId?: string | null) {
  goTab("body");
  const api = fitApi();
  if (!api || !sourceId) return;
  const [date, key] = sourceId.split("|"), plan = api.plan(date), main = plan.blocks.find((x) => x.key === "main");
  if (key === "main" && main?.wid) api.openWorkout(date, main.wid);
  else if (key === "cool") api.openStretch(date, "s2");
  else if (key === "warm") api.openToday(date);
  else api.openStretch(date, key);
}
