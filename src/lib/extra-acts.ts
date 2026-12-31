/* What his extras do when he talks about them (extra-words.ts, Dec 30). Yes to one, or off it goes; every Tuesday without asking; when his
   day starts; and "lay out my day". Short answers, one Undo. */
import { db } from "./db";
import { completeBlock, loadDay, type RiverBlock, type Undo } from "./river";
import { addDays, minutes, nowHHMM } from "./time";
import { clock, dayWord, resolveTime, type Intent } from "./talk-words";
import type { Chip, Reply } from "./talk";
import { extraNamed, type ExtraSaid, type Named, type StretchWord } from "./extra-words";
import { BUILT_IN, dropExtra, loadExtras, offers, setAuto, setRest, takeExtra } from "./extras";
import { dayPrefs, dayReady } from "./autofill";
import { setSetting } from "./settings";
import { endOf, startMin } from "./coach";
import { layDay, startIn, type Shape, type Spot } from "./shape";
import { layOutDay, loosen, placePiece, spotForTod } from "./pieces";
import { WEEKDAY, blocksFor, loadWeek, weekKeyOf, weekSourceId } from "./week";
import { cut } from "./text";

const undoChip: Chip = { label: "Undo", act: "undo" };
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const all = (us: Undo[]): Undo => async () => { for (const u of [...us].reverse()) await u(); };
const nowMin = () => minutes(nowHHMM());
const oc = (hhmm: string) => clock(hhmm).replace(/ (AM|PM)$/, (x) => x);

/** The ones Talk can hear by name. */
export async function extraNames(): Promise<Named[]> { return [...BUILT_IN, ...(await loadExtras()).mine].map((e) => ({ key: e.key, title: e.title })); }
const titleOf = async (key: string) => (await extraNames()).find((e) => e.key === key)?.title ?? "That";
const lower = (t: string) => (/^(?:Study|Gym|Devotional|Wind down)$/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t);
const about = (t: string) => ({ Gym: "the gym", Devotional: "your devotional", "Wind down": "winding down" })[t] ?? lower(t);
/** "tonight", "tomorrow", "Friday" */
const dayIs = (day: string, today: string, at: number) => (day === today && at >= 17 * 60 ? "tonight" : dayWord(day, today));

export async function shapeOf(day: string, today: string): Promise<{ shape: Shape; blocks: RiverBlock[]; now: number | null }> {
  const [blocks, p] = [await loadDay(day), await dayPrefs()], now = day === today ? nowMin() : null;
  return { blocks, now, shape: layDay(blocks, { now, wake: minutes(p.wake) }) };
}
/** The stretch he named, on that day, if it's still ahead. */
export function spotSaid(s: Shape, part: StretchWord): Spot | null {
  const left = s.spots.filter((x) => !x.past), keyed = (k: string[]) => left.find((x) => x.takes && x.b && k.includes(weekKeyOf(x.b) ?? "")) ?? null;
  if (part === "work") return keyed(["work", "handyman"]);
  if (part === "home") return keyed(["family"]) ?? spotForTod(s, "evening");
  if (part === "drive") return left.find((x) => x.drive) ?? null;
  if (part === "before") return left.find((x) => x.part === "before") ?? null;
  if (part === "after") return left.find((x) => x.part === "after") ?? spotForTod(s, "evening");
  return part === "any" ? null : spotForTod(s, part);
}
/** " It overlaps Work." for one with a time. */
const clash = (blocks: RiverBlock[], id: string, a: number, b: number) => { const on = blocks.filter((x) => x.id !== id && x.status === "open" && !x.deleted_at && !x.loose && weekKeyOf(x) !== "dayoff" && startMin(x) < b && endOf(x) > a); return on.length ? ` It overlaps ${list(on.slice(0, 2).map((x) => x.title))}.` : ""; };

export async function doExtra(x: ExtraSaid, today: string): Promise<Reply> {
  const p = await dayPrefs(), wake = p.wake;
  switch (x.do) {
    case "wake": {
      if (p.wake === x.at) return { text: `That's when your day starts already: ${oc(x.at)}.` };
      await setSetting("day", { ...p, wake: x.at });
      return { text: `Your day starts at ${oc(x.at)} now.`, undo: async () => { await setSetting("day", p); }, chips: [undoChip] };
    }
    case "layout": {
      if (x.day > addDays(today, 1)) await dayReady(x.day).catch(() => undefined);
      const r = await layOutDay(x.day, today);
      return r.n ? { text: `Laid out ${r.n === 1 ? "one thing" : `${r.n} things`} for ${dayWord(x.day, today)}. Move any of them.`, undo: r.undo, chips: [undoChip, ...(x.day === addDays(today, 1) ? [{ label: "Show me", act: "open" as const, arg: "tomorrow" }] : [])] } : { text: r.had ? "There's no open time left for these today." : `Nothing loose ${dayWord(x.day, today)}. You're set.` };
    }
    case "pick": return pickFor(x.day, today);
    case "ask": {
      const t = await titleOf(x.key), undo = await setRest(x.key, !x.on, today);
      return { text: x.on ? `Okay. I'll ask about ${about(t)} the night before.` : `Okay. I'll stop asking about ${about(t)}. It waits under the three dots.`, undo, chips: [undoChip] };
    }
    case "every": {
      const t = await titleOf(x.key), us: Undo[] = [], at = x.at ? hhmm(resolveTime(x.at, x.key === "morning" || x.key === "gym" ? 7 * 60 : 19 * 60)) : undefined;
      for (const d of x.dows) us.push(await setAuto(x.key, d, true, wake, at));
      const n = x.dows.length, on = n === 7 ? "every day" : n === 5 && !x.dows.includes(0) && !x.dows.includes(6) ? "every weekday" : `on ${list(x.dows.map((d) => `${WEEKDAY[d]}s`))}`;
      return { text: `${t} is on ${on}${at ? ` at ${oc(at)}` : ""} now, without asking.`, undo: all(us), chips: [undoChip] };
    }
    case "off": {
      const t = await titleOf(x.key), b = await onDay(x.day, x.key);
      if (!b || b.status !== "open") return notOn(x.key, x.day, today);
      return { text: `${t} is off ${dayIs(x.day, today, startMin(b))}.`, undo: await dropExtra(x.day, x.key), chips: [undoChip] };
    }
    case "add": {
      const r = await addExtra(x, today, wake); if (!x.more?.length) return r;
      const us = r.undo ? [r.undo] : []; for (const d of x.more) { const y = await addExtra({ ...x, day: d, more: undefined }, today, wake); if (y.undo) us.push(y.undo); }
      return { text: `${await titleOf(x.key)} is on ${list([x.day, ...x.more].map((d) => dayWord(d, today)))}.`, ...(us.length ? { undo: all(us), chips: [undoChip] } : {}) };
    }
  }
}
const hhmm = (n: number) => `${String(Math.floor(n / 60) % 24).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
const onDay = async (day: string, key: string) => (await loadDay(day)).find((b) => !b.deleted_at && b.source_id === weekSourceId(day, key)) ?? null;

async function addExtra(x0: Extract<ExtraSaid, { do: "add" }>, today: string, wake: string): Promise<Reply> {
  const t = await titleOf(x0.key); let x = x0, clockAt: number | null = null;
  if (x.at) { // "gym at 6", said at eight in the evening: the next 6 there is
    const cur = await onDay(x.day, x.key), near = cur?.status === "open" ? startMin(cur) : x.key === "morning" || x.key === "gym" ? 7 * 60 : 19 * 60;
    clockAt = resolveTime(x.at, near);
    if (x.day === today && clockAt < nowMin()) { if (x.at.ap == null && x.at.h <= 12 && clockAt + 720 > nowMin() && clockAt < 720) clockAt += 720; else x = { ...x, day: addDays(today, 1) }; }
  }
  await dayReady(x.day).catch(() => undefined); // a day further on is laid out first, so there's a before and an after
  const { shape, now } = await shapeOf(x.day, today), had = await onDay(x.day, x.key), was = had?.status === "open" ? had : null;
  if (was && !x.at && !x.part) return { text: `${t} is on ${dayIs(x.day, today, startMin(was))} already.` };
  const gone = x.from && x.from !== x.day ? await onDay(x.from, x.key) : null, back: Undo[] = gone?.status === "open" ? [await dropExtra(x.from!, x.key)] : []; // "move study to tomorrow"
  let at: string | undefined, loose: "in" | "any" | null = "in", say = "";
  if (clockAt != null) { at = hhmm(clockAt); loose = null; say = ` at ${oc(at)}`; }
  else if (x.part === "any") loose = "any";
  else if (x.part) { const s = spotSaid(shape, x.part); if (!s) return { text: `There's no ${PART[x.part]} left ${dayWord(x.day, today)}.`, chips: [{ label: `Just put it on ${dayWord(x.day, today)}`, act: "say", arg: `put ${lower(t)} on ${dayWord(x.day, today)}` }] }; at = startIn(s, now); say = x.part === "evening" ? "" : `, ${cut(s.name, 30).toLowerCase().replace(/ · .*/, "")}`; }
  const r = await takeExtra(x.day, x.key, wake, { ...(at ? { at } : {}), loose });
  if (!r) return { text: "I can't find that one." };
  const b = (await db.blocks.get(r.id))!, evening = x.part === "evening" || startMin(b) >= 17 * 60, when = x.day === today && evening ? "tonight" : x.part === "evening" && x.day === addDays(today, 1) ? "tomorrow night" : dayWord(x.day, today);
  return { text: `${t} is on ${when}${say}.${x.at ? clash(await loadDay(x.day), b.id, startMin(b), endOf(b)) : ""}`, undo: all([...back, r.undo]), chips: [undoChip] };
}

/** "Skip study tonight", and it isn't on: nothing to skip, and no lecture. */
export async function notOn(key: string, day: string, today: string, more = " Nothing to skip."): Promise<Reply> {
  const t = await titleOf(key), when = day === today && !["morning", "gym"].includes(key) ? "tonight" : dayWord(day, today);
  return { text: `${t} isn't on ${when}.${more}`, chips: [{ label: "Put it on", act: "say", arg: `put ${lower(t)} on ${dayWord(day, today)}` }], none: true };
}
/** The same for a dump's review, before anything is put away: "Gym isn't on today". Null when it is on, or it isn't an extra. */
export async function idleNow(today: string): Promise<(i: Intent) => string | null> {
  const [names, live, w] = await Promise.all([extraNames(), db.blocks.where("day").aboveOrEqual(today).toArray(), loadWeek()]), soon = addDays(today, 1);
  return (i) => {
    const key = i.k === "skip" ? extraNamed(i.what, names) : i.k === "extra" && i.x.do === "off" ? i.x.key : null, day = i.k === "skip" ? i.day : i.k === "extra" && i.x.do === "off" ? i.x.day : null;
    if (!key || !day || live.some((b) => b.day === day && !b.deleted_at && b.status === "open" && (weekKeyOf(b) === key || (key === "gym" && b.source_type === "workout")))) return null;
    if (day > soon && blocksFor(w, day).some((b) => b.key === key && !!b.auto)) return null; // laid out when that day is near
    return `${names.find((n) => n.key === key)?.title ?? cap(key)} isn't on ${dayWord(day, today)}`;
  };
}

/** "What extras can I add?": the ones waiting for a yes, one tap each. */
export async function pickFor(day: string, today: string): Promise<Reply> {
  const { front, more } = await offers(day, (await dayPrefs()).wake, day === today ? nowMin() : null, today), on = front.filter((o) => o.block), ask = [...front, ...more].filter((o) => !o.block);
  const text = [on.length ? `${list(on.map((o) => o.title))} ${on.length === 1 ? "is" : "are"} on ${dayWord(day, today)}.` : "", ask.length ? `${on.length ? "Want" : `For ${dayWord(day, today)}, want`} any of these?` : "That's all of them."].filter(Boolean).join(" ");
  return { text, chips: ask.slice(0, 5).map((o) => addChip(o.title, day, today)) };
}
const addChip = (title: string, day: string, today: string): Chip => ({ label: title, act: "say", arg: `put ${lower(title)} on ${dayWord(day, today)}` });
/** The night before: up to two extras he's likely to want, as chips (good night, "how's tomorrow?"). */
export async function nightChips(day: string, today: string): Promise<Chip[]> {
  if (day !== addDays(today, 1) || nowMin() < 17 * 60) return [];
  const { front } = await offers(day, (await dayPrefs()).wake, null, today).catch(() => ({ front: [] }));
  return front.filter((o) => !o.block).slice(0, 2).map((o) => ({ ...addChip(o.title, day, today), label: `Add ${lower(o.title)}` }));
}
const PART: Record<StretchWord, string> = { before: "time before work", after: "time after work", work: "work", home: "home time", drive: "drive", morning: "morning", afternoon: "afternoon", evening: "evening", any: "time" };

/** "I did my devotional", "done with study": counted, whether or not it was on today. Null when it's the lift itself (Body keeps that). */
export async function didExtra(key: string, today: string): Promise<Reply | null> {
  const t = await titleOf(key), b = await onDay(today, key), us: Undo[] = [];
  if (b?.status === "done") return { text: `${t} is done already. Good.` };
  if (key === "gym" && (await loadDay(today)).some((x) => !x.deleted_at && x.source_type === "workout" && x.status === "open")) return null;
  let id = b && b.status === "open" ? b.id : null;
  if (!id) { const r = await takeExtra(today, key, (await dayPrefs()).wake, { at: nowHHMM(), loose: "in" }); if (!r) return null; id = r.id; us.push(r.undo); }
  us.push(await completeBlock(id));
  if (key === "morning") { const M = await import("./morning"); if (!M.devoRead(today)) { M.setDevoRead(today, true); us.push(async () => { M.setDevoRead(today, false); }); } }
  return { text: `${t} is done. ${key === "gym" ? "That counts." : "Well done."}`, undo: all(us), chips: [undoChip] };
}

/** "Do the garbage cans after work": one of his things into a stretch. Null: nothing of his by that name. */
export async function putPiece(i: { what: string; part: StretchWord; day: string }, today: string): Promise<Reply | null> {
  const T = await import("./talk"), hits = T.matchTasks(i.what, (await db.tasks.where("status").equals("open").toArray()).filter((t) => !t.grocery), today).filter((h) => h.score >= 0.99 || (h.score >= 0.66 && i.what.split(" ").length >= 3));
  if (!hits.length) return null;
  const top = hits.filter((h) => h.score === hits[0].score), t = top[0].t;
  if (top.length > 1 && !(t.when && t.when <= today && !(top[1].t.when && top[1].t.when <= today))) return { text: "Which one?", chips: top.slice(0, 4).map((h) => ({ label: h.t.title, act: "say" as const, arg: `put ${h.t.title} ${PUT[i.part]}${i.day === today ? "" : ` ${dayWord(i.day, today)}`}` })) };
  return putTask(t.id, i.part, i.day, today);
}
const PUT: Record<StretchWord, string> = { before: "before work", after: "after work", work: "at work", home: "at home", drive: "on the drive", morning: "in the morning", afternoon: "in the afternoon", evening: "tonight", any: "anytime" };
/** He's in it already: his words for it. */
const NOW_PUT: Partial<Record<StretchWord, string>> = { morning: "this morning", afternoon: "this afternoon" };
export async function putTask(id: string, part: StretchWord, day: string, today: string): Promise<Reply | null> {
  const t = await db.tasks.get(id); if (!t) return null;
  await dayReady(day).catch(() => undefined);
  const { shape, now, blocks } = await shapeOf(day, today), block = blocks.find((b) => b.source_type === "task" && b.source_id === id && b.status === "open"), ref = { task: t, block }, on = dayWord(day, today);
  if (part === "any") return { text: `${t.title}: anytime ${on}.`, undo: await loosen(ref, day), chips: [undoChip] };
  const s = spotSaid(shape, part); if (!s) return { text: `There's no ${PART[part]} left ${on}.`, chips: [{ label: day === today ? "Tomorrow instead" : "Anytime that day", act: "say", arg: day === today ? `put ${t.title} ${PUT[part]} tomorrow` : `put ${t.title} anytime ${on}` }] };
  return { text: `${t.title}: ${s === shape.now ? NOW_PUT[part] ?? PUT[part] : cut(s.name, 40).replace(/ · .*/, "").toLowerCase()}${day === today ? "" : `, ${on}`}.`, undo: await placePiece(ref, day, s, now), chips: [undoChip] };
}
