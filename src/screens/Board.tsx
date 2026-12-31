/* The day, laid out like an open hand (Dec 30). His words: "The layout of today is so strange… design it about what I'm actually doing…
   treat my day like an open hand with opportunity, and the pieces all spread around… in the morning I want to be able to review my
   day, and make changes to where I see fit."
   Three things, always in this order: what really has a time (his calendar, work, home) with the open time between; the pieces under
   it, loose, to tick, tap or carry; and the extras, asking quietly. The same board is Today, the Morning's "Your day", and tomorrow
   the night before. A row with a picture happens by itself. A row with a circle is his to do. */
import { useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../lib/db";
import { completeBlock, loadDay, type RiverBlock } from "../lib/river";
import { addDays, minutes, nowHHMM, shortTime, today as todayKey } from "../lib/time";
import { ahead, dayLine, layDay, nameOf, underFixed, underOpen, type Shape, type Spot } from "../lib/shape";
import { handOf, laneFor, layOut, loosen, placePiece, toDay, type Hand, type Piece } from "../lib/pieces";
import { offers, takeExtra, dropExtra, type Offer } from "../lib/extras";
import { DAY_DEFAULTS, type DayPrefs } from "../lib/autofill";
import { WEEKDAY, dowOf, isExtraKey, weekKeyOf } from "../lib/week";
import { useSetting } from "../lib/settings";
import { devoRead, oneFor, setDevoRead, setOne, useOne } from "../lib/morning";
import { markDay } from "../lib/days";
import { useStudy } from "./Study";
import { turnFor, type StudyView } from "../lib/study";
import { closeOverlay, useHeadData } from "../head/useHead";
import type { HeadData, Task } from "../head/types";
import { completeTask } from "../head/store";
import { useToast } from "../lib/toast";
import { useGlide } from "../lib/flow";
import { justDone, markJustDone } from "../lib/motion";
import { closedAsk, closingOn, stillWorking, takeClosed } from "../lib/closed";
import { usePickup } from "../ui/pickup";
import { Tap } from "../ui/Tap";
import { Icon } from "../ui/Icon";
import { Layer } from "../ui/Layer";
import { blockLook } from "../ui/colors";
import { openSheet } from "../head/ui/sheets";
import { ExtrasSheet, FixedSheet, PieceSheet, SpotSheet } from "./PieceSheet";

const k = (color: string) => ({ ["--k" as string]: color }) as CSSProperties;

/* ---------- everything about a day, live ---------- */
export interface DayView {
  day: string; today: string; now: number | null; wake: string; blocks: RiverBlock[]; shape: Shape; hand: Hand;
  offers: { front: Offer[]; more: Offer[] }; places: Map<string, string>; data: HeadData; study: StudyView | null; planned: Set<string>;
}
const NONE = { front: [] as Offer[], more: [] as Offer[] };
export const useWake = (): string => ({ ...DAY_DEFAULTS, ...useSetting<Partial<DayPrefs>>("day", {}) }).wake;
/** `skip`: pieces already on the screen somewhere else. */
export function useDay(day: string, skip?: Set<string>): DayView | null {
  const today = todayKey(), nowMin = minutes(nowHHMM()), now = day === today ? nowMin : null, wake = useWake();
  const blocks = useLiveQuery(() => loadDay(day), [day]);
  const { data, ready } = useHeadData(), one = useOne(day), study = useStudy(today, nowMin);
  const ask = useLiveQuery(() => offers(day, wake, now, today), [day, wake, now == null ? -1 : Math.floor(now / 15), today], NONE);
  const places = useLiveQuery(async () => new Map((await db.calendar.where("day").equals(day).toArray()).filter((e) => e.location).map((e) => [e.id, e.location!])), [day], new Map<string, string>());
  const shape = useMemo(() => (blocks ? layDay(blocks, { now, wake: minutes(wake) }) : null), [blocks, now, wake]);
  const planned = useMemo(() => new Set((study?.plans ?? []).flatMap((p) => (p.taskId ? [p.taskId] : []))), [study]);
  const hand = useMemo(() => (blocks && shape ? handOf({ data: ready ? data : ({ ...data, tasks: new Map() } as HeadData), day, today, nowMin, blocks, shape, one, planned, skip }) : null), [data, ready, day, today, nowMin, blocks, shape, one, planned, skip]);
  if (!blocks || !shape || !hand) return null;
  const read = day === today && devoRead(day), want = (o: Offer) => o.key !== "morning" || !read || !!o.block; // read in the Morning: nothing to ask
  return { day, today, now, wake, blocks, shape, hand, offers: read ? { front: ask.front.filter(want), more: ask.more.filter(want) } : ask, places, data, study, planned };
}

/** The tasks this day's board shows, so nothing else on the screen says them again. */
export const onBoard = (v: DayView | null): Task[] => (v ? [...v.hand.any, ...[...v.hand.at.values()].flat()] : []).flatMap((p) => (p.task ? [p.task] : []));

/* ---------- doing one ---------- */
export async function finish(p: Piece): Promise<() => Promise<void>> {
  if (p.block) markJustDone(p.block.id);
  const devo = p.block && weekKeyOf(p.block) === "morning" ? p.block.day : null; if (devo) setDevoRead(devo, true); // his devotional: the Morning knows too
  const back = p.task ? await completeTask(p.task.id) : await completeBlock(p.block!.id), o = p.star ? await oneFor() : null, undo = async () => { await back(); if (devo) setDevoRead(devo, false); };
  if (!o) return undo;
  await setOne({ ...o, done: true }); await markDay(o.day, { one: true }); // his one thing: that ring closes too
  return async () => { await undo(); await setOne(o); await markDay(o.day, { one: false }); };
}
const doneWord = (p: Piece) => (p.star ? "That's the one. Well done." : "Done");
/** A block with a time that's his to do (a task at 10, study at 8), not something that happens (work, a meeting). */
export const isTodo = (b: RiverBlock) => b.source_type === "task" || isExtraKey(weekKeyOf(b)) || !b.source_type || b.source_type === "bill" || b.source_type === "groceries" || b.source_type === "workout" || (b.source_id ?? "").startsWith("study:");
export const pieceOf = (b: RiverBlock, data: HeadData): Piece => {
  const t = b.source_type === "task" && b.source_id ? data.tasks.get(b.source_id) : undefined;
  return { key: t ? `t:${t.id}` : `b:${b.id}`, title: t?.title ?? b.title, icon: blockLook(b).icon, task: t, block: b, tag: "", late: false, star: false, call: blockLook(b).icon === "call" };
};

/* ---------- rows ---------- */
/** His to do: a circle to tick, the words to open, the whole thing to carry. */
export function TodoRow({ p, v, time }: { p: Piece; v: DayView; time?: string }) {
  const toast = useToast();
  const done = async () => { const u = await finish(p); toast(doneWord(p), u); };
  const turn = p.block && weekKeyOf(p.block) === "study" ? turnFor(v.study, v.day, p.block.id) : null;
  const name = turn ? `Study · ${turn.p.title}` : p.title, sub = p.star ? "your one thing" : p.tag;
  return (
    <div className="dr todo" data-piece={p.key} data-noflick={v.now == null ? "" : undefined}>
      <span className="dr-t">{time ?? ""}</span>
      {v.now == null && !p.task ? <span className="dr-dot"><Icon n="tick" size={16} tone={false} /></span> : <span className="sc-w"><button className="dr-ck" aria-label={`Done: ${p.title}`} onClick={() => void done()}><i className="tk" data-pop={p.block && justDone(p.block.id) ? "" : undefined} /></button><Tap onTap={() => void done()} /></span>}
      <button className="dr-main" onClick={() => void openPiece(p, v.day)}><b>{name}</b>{sub && <small className={p.late ? "late" : ""}>{sub}</small>}</button>
    </div>
  );
}
/** Something that happens: its time, its picture, where, and when to leave. */
function FixedRow({ b, leave, v, children }: { b: RiverBlock; leave: number | null; v: DayView; children?: React.ReactNode }) {
  const look = blockLook(b), place = b.source_id ? v.places.get(b.source_id) : null, { name, more } = nameOf(b), sub = [underFixed(b, v.now != null && leave != null && leave <= v.now ? null : leave, place), ...more].filter(Boolean).join(" · "); // already on the road: no "leave by"
  return (
    <div className="dr fixed" style={k(look.color)}>
      <span className="dr-t">{shortTime(b.start)}</span>
      <span className="dr-ic"><Icon n={look.icon} size={18} /></span>
      <span className="dr-body">
        <button className="dr-main" onClick={() => void openFixed(b, v.day, leave)}><b>{name}</b>{sub && <small>{sub}</small>}</button>
        {children}
      </span>
    </div>
  );
}
/** "Office Closed" is on his calendar; his week says Work. The question sits on Work itself (Dec 30). */
export function ClosedAsk({ v }: { v: DayView }) {
  const toast = useToast(), days = v.day === v.today ? [v.today] : [v.day];
  const c = useLiveQuery(() => closingOn(days), [v.day, v.today], null);
  if (!c) return null;
  const w = closedAsk(c, v.today);
  return (
    <span className="dr-ask" role="group" aria-label={`${c.title}. ${w.when}. ${w.ask}`}>
      <span className="dr-say">“{c.title}” is on your calendar{c.days.length > 1 ? `, ${w.when.charAt(0).toLowerCase()}${w.when.slice(1)}` : ""}.</span>
      <span className="chips">
        <button className="chip" onClick={async () => { const r = await takeClosed(c, v.today); toast(r.text, r.undo); }}>{w.yes === "Day off" || w.yes === "Days off" ? "I'm off" : w.yes}</button>
        <button className="chip" onClick={() => { const back = stillWorking(c.id); toast("Okay. Work stays.", back); }}>{w.no}</button>
      </span>
    </span>
  );
}
function SpotRows({ s, v }: { s: Spot; v: DayView }) {
  const inside = [...s.inside.filter((i) => v.now == null || minutes(i.b.end ?? i.b.start) > v.now).map((i) => ({ at: minutes(i.b.start), el: isTodo(i.b) ? <TodoRow key={i.b.id} p={pieceOf(i.b, v.data)} v={v} time={shortTime(i.b.start)} /> : <FixedRow key={i.b.id} b={i.b} leave={i.leave} v={v} /> }))].sort((a, b) => a.at - b.at);
  const loose = (v.hand.at.get(s.id) ?? []).map((p) => <TodoRow key={p.key} p={p} v={v} />);
  const works = s.b && weekKeyOf(s.b) === "work";
  return (
    <div className="spot" data-spot={s.takes || s.drive ? at(v, s.id) : undefined}>
      {s.kind === "open"
        ? <button className="dr open" onClick={() => void openSpot(s, v.day)} aria-label={`Open time, ${s.name}. Put something here`}>
            <span className="dr-t">{s === v.shape.now ? "Now" : shortTime(hm(s.from))}</span><span className="dr-ic"><Icon n="plus" size={15} tone={false} /></span>
            <span className="dr-main"><b>Open</b><small>{underOpen(s, v.shape.bed)}</small></span>
          </button>
        : isTodo(s.b!) ? <TodoRow p={pieceOf(s.b!, v.data)} v={v} time={shortTime(s.b!.start)} />
        : <FixedRow b={s.b!} leave={s.leave} v={v}>{works && <ClosedAsk v={v} />}</FixedRow>}
      {loose}
      {inside.map((x) => x.el)}
    </div>
  );
}
/** Tomorrow's stretches carry their day, so a piece can go from one day to the other. */
const at = (v: DayView, id: string) => (v.now == null ? `${v.day}@${id}` : id);
const hm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** The rest of the day, in order. Where he is now isn't here (the top of Today says that), unless asked for: `here`. */
export function DayRows({ v, here = false }: { v: DayView; here?: boolean }) {
  const list = [...(here && v.shape.now ? [v.shape.now] : []), ...ahead(v.shape)], glide = useGlide<HTMLDivElement>();
  if (!list.length) return null;
  return <div className="drs" ref={glide}>{list.map((s) => <SpotRows key={s.id} s={s} v={v} />)}</div>;
}
/** What he's put into the stretch he's in now. */
export function NowRows({ v }: { v: DayView }) {
  const s = v.shape.now; if (!s) return null;
  const list = v.hand.at.get(s.id) ?? [], inside = s.inside.filter((i) => v.now != null && minutes(i.b.start) > v.now);
  if (!list.length && !inside.length) return null;
  return <div className="drs now-drs">{list.map((p) => <TodoRow key={p.key} p={p} v={v} />)}{inside.map((i) => (isTodo(i.b) ? <TodoRow key={i.b.id} p={pieceOf(i.b, v.data)} v={v} time={shortTime(i.b.start)} /> : <FixedRow key={i.b.id} b={i.b} leave={i.leave} v={v} />))}</div>;
}

/* ---------- the pieces ---------- */
const FEW = 7, FEW_LATE = 4; // after supper there's tomorrow to look at too
/** "Hold one to move it": there until he has, once. */
const HELD = "nest:held-one";
const heldOne = () => { try { return !!localStorage.getItem(HELD); } catch { return true; } };
const didHold = () => { try { localStorage.setItem(HELD, "1"); } catch { /* storage blocked */ } };
export function PieceCard({ p, v }: { p: Piece; v: DayView }) {
  const toast = useToast(), done = async () => { const u = await finish(p); toast(doneWord(p), u); };
  return (
    <div className={"pc" + (p.star ? " star" : "")} data-piece={p.key} data-noflick={v.now == null ? "" : undefined}>
      <span className="sc-w"><button className="pc-ck" aria-label={`Done: ${p.title}`} onClick={() => void done()}><i className="tk" /></button><Tap onTap={() => void done()} /></span>
      <button className="pc-main" onClick={() => void openPiece(p, v.day)}><span>{p.title}</span>{(p.star || p.tag) && <em className={p.late ? "late" : ""}>{p.star ? "your one thing" : p.tag}</em>}</button>
    </div>
  );
}
/** One of the extras: a plus until he says yes, a tick after. */
export function ExtraPill({ o, v, stay = false }: { o: Offer; v: DayView; stay?: boolean }) {
  const toast = useToast(), on = !!o.block;
  const flip = async () => {
    if (on) { toast(`${o.title} is off`, await dropExtra(v.day, o.key)); return; }
    const r = await takeExtra(v.day, o.key, v.wake); if (r && !stay) toast(`${o.title} is on ${v.day === v.today ? "today" : "tomorrow"}`, r.undo);
  };
  return <button className={"pc ex" + (on ? " on" : "")} aria-pressed={on} onClick={() => void flip()}><Icon n={on ? "tick" : "plus"} size={17} tone={false} /><span>{o.title}</span></button>;
}

/** Everything with no place yet, spread out. `night`: tomorrow's, the night before, where the extras are the question. `bare`: just those. */
export function Pieces({ v, night = false, bare = false }: { v: DayView; night?: boolean; bare?: boolean }) {
  const toast = useToast(), glide = useGlide<HTMLDivElement>(), [all, setAll] = useState(false);
  const few = (v.now ?? 0) >= 19 * 60 ? FEW_LATE : FEW, list = v.hand.any, shown = all ? list : list.slice(0, list.length > few + 1 ? few : list.length), more = list.length - shown.length;
  const front = night ? v.offers.front : v.offers.front.filter((o) => !o.block);
  const lay = async () => {
    const r = await layOut(list, v.day, v.shape, v.now, laneFor(v.data)); toast(r.n ? "Laid out. Move any of them." : "No open time left for these.", r.n ? r.undo : undefined);
  };
  const extras = <>{front.map((o) => <ExtraPill key={o.key} o={o} v={v} stay={night} />)}<button className="pc ex dots" aria-label="More extras" onClick={() => void openSheet(ExtrasSheet, { day: v.day })}><Icon n="more" size={18} tone={false} /></button></>;
  return (
    <>
      {night && <section aria-label="Extras for tomorrow"><div className="pc-h"><h3>Want any of these?</h3></div><div className="pcs">{extras}</div></section>}
      {!bare && (!night || list.length > 0) && (
        <section className="any" data-spot={at(v, "any")} aria-label="Anytime">
          <div className="pc-h"><h3>Anytime</h3>{list.length > 1 && <button onClick={() => void lay()}>Lay it out</button>}</div>
          <div className="pcs" ref={glide}>
            {shown.map((p) => <PieceCard key={p.key} p={p} v={v} />)}
            {more > 0 && <button className="pc ex" onClick={() => setAll(true)}><span>{more} more</span></button>}
            {!list.length && !night && <span className="pc-0">Nothing loose.</span>}
            {!night && extras}
          </div>
          {!night && list.length > 0 && !heldOne() && <p className="pc-hint">Hold one to move it. Tap it for more.</p>}
        </section>
      )}
    </>
  );
}

/* ---------- carrying ---------- */
/** Let go of a piece over a stretch, Anytime, or Tomorrow. */
export function useCarry(root: RefObject<HTMLElement | null>, views: (DayView | null)[]): void {
  const toast = useToast(), vs = useRef(views); vs.current = views;
  usePickup(root, (key, spot) => {
    void (async () => {
      const from = vs.current.find((v): v is DayView => !!v && !!find(v, key)), p = from && find(from, key);
      if (!from || !p) return;
      didHold();
      const [side, id] = spot.includes("@") ? spot.split("@") : ["", spot], to = side ? vs.current.find((v) => v?.day === side) ?? from : from;
      if (id === "tomorrow" || id === "today") { toast(id === "today" ? "Today" : "Tomorrow", await toDay(p, id === "today" ? from.today : addDays(from.today, 1))); return; }
      if (id === "any") { toast("Anytime", await loosen(p, to.day)); return; }
      const s = to.shape.spots.find((x) => x.id === id); if (!s || (s.drive && !p.call)) return;
      toast(s === to.shape.now ? "Now" : s.name, await placePiece(p, to.day, s, to.now));
    })();
  }, (key, what) => {
    void (async () => {
      const v = vs.current.find((x) => x?.now != null), p = v && (find(v, key)); if (!v || !p) return;
      if (what === "done") toast(doneWord(p), await finish(p)); else toast("Tomorrow", await toDay(p, addDays(v.today, 1)));
    })();
  });
}
/** The piece his finger is on, by its key. */
const find = (v: DayView, key: string): Piece | undefined => [...v.hand.any, ...[...v.hand.at.values()].flat(), ...v.blocks.filter((b) => b.status === "open" && isTodo(b)).map((b) => pieceOf(b, v.data))].find((p) => p.key === key || (p.block && `b:${p.block.id}` === key));

/* ---------- sheets ---------- */
export const openPiece = (p: Piece, day: string) => openSheet(PieceSheet, { id: p.key, day });
export const openFixed = (b: RiverBlock, day: string, leave: number | null = null) => openSheet(FixedSheet, { id: b.id, day, leave });
export const openSpot = (s: Spot, day: string) => openSheet(SpotSheet, { id: s.id, day });

/** A whole day as a board: its rows, then its pieces. For tomorrow and the Morning. The other day waits at the bottom while he's carrying one. */
export function Board({ day, night = false, bare = false }: { day: string; night?: boolean; bare?: boolean }) {
  const v = useDay(day), box = useRef<HTMLDivElement>(null), views = useMemo(() => [v], [v]), other = day === todayKey() ? "tomorrow" : "today";
  useCarry(box, views);
  return <div className="board" ref={box}>{v && <><DayRows v={v} here /><Pieces v={v} night={night} bare={bare} />{!bare && <div className="b-other" data-spot={other} aria-hidden="true">{other === "today" ? "Today" : "Tomorrow"}</div>}</>}</div>;
}

/** Tomorrow, whenever he wants to look: what's on it, the extras to say yes to, what's loose. */
export function TomorrowSheet() {
  const today = todayKey(), day = addDays(today, 1), v = useDay(day);
  return (
    <Layer><div className="scrim" onClick={closeOverlay}>
      <div className="sheet has-x tall tmrw-s" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Tomorrow">
        <button className="sheet-x" aria-label="Close" onClick={closeOverlay}><Icon n="close" size={18} tone={false} /></button>
        <h2>Tomorrow</h2>
        <p className="lede">{WEEKDAY[dowOf(day)]}. {v ? dayLine(v.shape) : ""}</p>
        <Board day={day} night />
      </div>
    </div></Layer>
  );
}
