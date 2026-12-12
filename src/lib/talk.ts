/* Talk to Perch (Dec 10). His words: "I really want to focus on making it designed in a way that i will enjoy using it.
   It converstating with me in an apporpreate way." The ＋ opens Talk: one place to add a task, change the day, or ask.
   Everyday things are done right here on the phone, with Undo (the words: src/lib/talk-words.ts). Anything else goes
   to Claude, who answers at the next check (nest_talk, migration 0008) and buzzes. Claude can offer a change; it only
   happens when he taps "Do it". The voice: short, warm, specific, never naggy, no emoji. */
import { useSyncExternalStore } from "react";
import { db, type Block } from "./db";
import { loadDay, skipBlock, restoreBlock, updateBlock, type RiverBlock, type Undo } from "./river";
import { moment, endOf, startMin } from "./coach";
import { addDays, minutes, nowHHMM, shortTime, today as todayKey } from "./time";
import { blocksFor, dowOf, dropEvery, loadWeek, swapDay, weekKeyOf, weekSourceId, WEEKDAY } from "./week";
import { dayPrefs, fillDays } from "./autofill";
import { setSetting } from "./settings";
import { focusNow, setFocus } from "./focus";
import { billList, dueBills, markBillPaid, moneyNow, setBillAmount } from "./budget";
import { affordAnswer, bareAmount, envelopeFor, typicalOf, type AffordQ, type Kind, type MoneyView } from "./afford";
import { CLOUD, supabase } from "./supabase";
import { KIND_WORDS, aliasOf, clock, dayWord, preview, resolveTime, understand, type Intent } from "./talk-words";
import { withTime, type Plan } from "./plan-words";
import { addPrayer, openPrayers, prayers, removePrayer } from "./morning";
import type { Task } from "../head/types";

export { understand, preview };
export type { Intent };

/* ---------- the thread (kept on this phone) ---------- */
export type ChipAct = "undo" | "claude" | "task" | "dump" | "say" | "doit" | "nothanks" | "copy" | "open";
export interface Chip { label: string; act: ChipAct; arg?: string }
export interface Act { type: string; [k: string]: unknown }
export interface Msg {
  id: string; who: "me" | "nest"; text: string; at: number;
  chips?: Chip[];
  wait?: boolean;          // his words went to Claude; the answer comes at the next check
  acts?: Act[];            // a change Claude offers ("Do it")
  from?: "claude";
  unread?: boolean;
}
const LS = "nest:talk";
const OUT = "nest:talk:out";
const KEEP = 14 * 864e5;
const MAX = 80;

function load(): Msg[] {
  try { return (JSON.parse(localStorage.getItem(LS) || "[]") as Msg[]).filter((m) => m && m.id && Date.now() - m.at < KEEP).slice(-MAX); }
  catch { return []; }
}
let thread = load();
const subs = new Set<() => void>();
function save(next: Msg[]) {
  thread = next.slice(-MAX);
  try { localStorage.setItem(LS, JSON.stringify(thread)); } catch { /* storage blocked */ }
  subs.forEach((f) => f());
}
export const threadNow = () => thread;
export const useThread = () => useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb); }; }, () => thread, () => thread);
export const unreadCount = () => thread.filter((m) => m.unread).length;
export const useUnread = () => useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb); }; }, unreadCount, unreadCount);
export function markRead() { if (thread.some((m) => m.unread)) save(thread.map((m) => (m.unread ? { ...m, unread: false } : m))); }
export function clearThread() { undos.clear(); save([]); }
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
function push(m: Omit<Msg, "id" | "at"> & { id?: string }): Msg {
  const msg: Msg = { id: m.id ?? uid(), at: Date.now(), ...m } as Msg;
  save([...thread, msg]);
  return msg;
}
function patchMsg(id: string, p: Partial<Msg>) { save(thread.map((m) => (m.id === id ? { ...m, ...p } : m))); }

/** A budget check waiting for "how much?" (15 minutes). */
let pending: { q: AffordQ; at: number } | null = null;
/** A plan waiting for "what time?" (15 minutes). */
let pendingPlan: { plan: Plan; at: number } | null = null;

/** Perch says something by itself (a plan that couldn't go to Google, …). Shows as new in Talk. */
export function tell(text: string) { push({ who: "nest", text, unread: true }); }

/** Undo lives with the bubble while the app is open (a change from yesterday is changed back by saying so). */
const undos = new Map<string, Undo>();
export const undoFor = (msgId: string): Undo | undefined => undos.get(msgId);

/* ---------- saying something ---------- */
export interface Reply { text: string; undo?: Undo; chips?: Chip[]; wait?: boolean; task?: boolean }
export interface SayOpts { defaults?: Partial<Task> }

async function ctx() { return { today: todayKey(), bills: (await billList().catch(() => [])).map((b) => b.name) }; }
async function piecesFn() { const { pieces } = await import("../head/dump-sort"); return pieces; }

/** What Perch makes of it, for the line under the box while he types. */
export async function previewOf(text: string): Promise<string> {
  const c = await ctx();
  const i = understand(text, c, await piecesFn());
  let labels: string[] = [];
  if (i.k === "task") { try { labels = (await parseTask(i.text)).tokens.map((t) => t.label); } catch { /* fine */ } }
  return preview(i, c.today, labels);
}

/** He said something: his bubble, then Perch's answer. */
export async function say(text: string, opts: SayOpts = {}): Promise<{ me: Msg; reply: Msg; intent: Intent }> {
  const me = push({ who: "me", text: text.trim() });
  // Just asked "how much?" for a budget check: a bare amount answers it.
  const n = pending && Date.now() - pending.at < 15 * 60e3 ? bareAmount(text) : null;
  // Just asked "what time?" for a plan: a bare time answers it.
  const timed = pendingPlan && Date.now() - pendingPlan.at < 15 * 60e3 ? withTime(pendingPlan.plan, text) : null;
  const intent: Intent = n != null ? { k: "afford", q: { ...pending!.q, amount: n } } : timed ? { k: "plan", plan: timed } : understand(text, await ctx(), await piecesFn());
  pending = null;
  pendingPlan = null;
  let r: Reply;
  try { r = await act(intent, opts, me.id); }
  catch (e) { r = { text: `That didn't work: ${(e as Error).message || "something went wrong"}. Want me to ask Claude?`, chips: [{ label: "Ask Claude", act: "claude", arg: text }] }; }
  const reply = push({ who: "nest", text: r.text, chips: r.chips, wait: r.wait });
  if (r.undo) undos.set(reply.id, r.undo);
  return { me, reply, intent };
}

/** A chip under a bubble. */
export async function tapChip(msgId: string, chip: Chip, opts: SayOpts = {}): Promise<void> {
  const m = thread.find((x) => x.id === msgId);
  const drop = () => patchMsg(msgId, { chips: (m?.chips ?? []).filter((c) => c !== chip && c.label !== chip.label) });
  if (chip.act === "undo") {
    const u = undos.get(msgId);
    drop();
    if (!u) { push({ who: "nest", text: "That one's too old to undo from here. Tell me what to change back." }); return; }
    undos.delete(msgId);
    await u();
    push({ who: "nest", text: "Changed back." });
  } else if (chip.act === "claude") {
    drop();
    const r = await toClaude(chip.arg ?? "");
    push({ who: "nest", text: r.text, wait: r.wait });
  } else if (chip.act === "task") {
    drop();
    const r = await addTask(chip.arg ?? "", opts);
    const reply = push({ who: "nest", text: r.text, chips: r.chips });
    if (r.undo) undos.set(reply.id, r.undo);
  } else if (chip.act === "dump") {
    drop();
    const { sendToDump } = await import("../head/ui/dump");
    if (chip.arg) sendToDump(chip.arg);
    const { openOverlay } = await import("../head/useHead");
    openOverlay("dump");
  } else if (chip.act === "say") {
    await say(chip.arg ?? chip.label, opts);
  } else if (chip.act === "doit") {
    const acts = m?.acts ?? [];
    patchMsg(msgId, { chips: [], acts: [] });
    const done: string[] = []; const backs: Undo[] = [];
    for (const a of acts) {
      const i = fromAct(a);
      if (!i) continue;
      const r = await act(i, opts, msgId);
      done.push(r.text);
      if (r.undo) backs.push(r.undo);
    }
    const reply = push({ who: "nest", text: done.length ? done.join(" ") : "Nothing to change after all.", chips: backs.length ? [{ label: "Undo", act: "undo" }] : undefined });
    if (backs.length) undos.set(reply.id, async () => { for (const u of backs.reverse()) await u(); });
  } else if (chip.act === "copy") {
    try { await navigator.clipboard.writeText(chip.arg ?? ""); patchMsg(msgId, { chips: (m?.chips ?? []).map((c) => (c === chip || c.label === chip.label ? { ...c, label: "Copied" } : c)) }); }
    catch { push({ who: "nest", text: chip.arg ?? "" }); } // no clipboard here: the words, to copy by hand
  } else if (chip.act === "open") {
    const { openOverlay } = await import("../head/useHead");
    openOverlay(chip.arg ?? "week");
  } else if (chip.act === "nothanks") {
    patchMsg(msgId, { chips: [], acts: [] });
    push({ who: "nest", text: "Okay, left it as is." });
  }
}

/* ---------- doing it ---------- */
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const t12 = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")}`; };
const ampm = (hhmm: string) => `${t12(hhmm)} ${+hhmm.slice(0, 2) < 12 ? "AM" : "PM"}`;
const hhmm = (min: number) => { const t = Math.max(0, Math.min(min, 23 * 60 + 59)); return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`; };
const listWords = (xs: string[]) => (xs.length <= 1 ? xs.join("") : xs.slice(0, -1).join(", ") + " and " + xs[xs.length - 1]);
const nowMin = () => minutes(nowHHMM());
const thanks = ["Anytime.", "You got it.", "Happy to help."];

export function greeting(d = new Date()): string {
  const h = +nowHHMM(d).slice(0, 2);
  return h < 4 ? "Up late, Anthony." : h < 12 ? "Morning, Anthony." : h < 17 ? "Afternoon, Anthony." : "Evening, Anthony.";
}

export async function act(i: Intent, opts: SayOpts = {}, _msgId = ""): Promise<Reply> {
  const today = todayKey();
  switch (i.k) {
    case "none": return { text: "I'm here." };
    case "help": return { text: HELP };
    case "thanks": return { text: thanks[Date.now() % thanks.length] };
    case "hello": {
      const { morningDone } = await import("./morning");
      const early = nowMin() >= 3 * 60 && nowMin() < 11 * 60 && !morningDone(today);
      return { text: `${greeting()} ${await nextWords(today)}`, chips: early ? [{ label: "Start your morning", act: "open", arg: "morning" }] : undefined };
    }
    case "workouts": return workouts(i.on, today);
    case "steps": return steps(i.on, today);
    case "day": {
      const undo = await swapDay(i.day, i.kind);
      const d = cap(dayWord(i.day, today));
      return { text: i.kind === "usual" ? `${d} is back to your usual day.` : `${d} is ${KIND_WORDS[i.kind]} now. I kept anything you'd already started.`, undo, chips: [{ label: "Undo", act: "undo" }] };
    }
    case "move": return move(i.day, i.what, i.to ? { t: i.to } : { by: i.by ?? 0 }, today);
    case "skip": {
      const b = await findBlock(i.day, i.what);
      if (!b) return notFound(i.what, i.day, today);
      if (b.status === "skipped") return { text: `${b.title} is already skipped ${dayWord(i.day, today)}.` };
      const undo = await skipBlock(b.id);
      const when = i.day === today && startMin(b) >= 17 * 60 ? "tonight" : dayWord(i.day, today);
      return { text: `Skipped ${b.title} ${when}. ${restLine(b)}`.trim(), undo, chips: [{ label: "Undo", act: "undo" }] };
    }
    case "weekly_off": {
      const key = aliasOf(i.what);
      const w = await loadWeek();
      let next = today; while (dowOf(next) !== i.dow) next = addDays(next, 1);
      const wb = blocksFor(w, next).find((x) => x.key === key || x.title.toLowerCase().includes(i.what));
      if (!wb) return { text: `${cap(i.what)} isn't part of your usual ${WEEKDAY[i.dow]}.` };
      const real = (await db.blocks.where("day").equals(next).toArray()).find((b) => !b.deleted_at && weekKeyOf(b) === wb.key && b.status === "open");
      const pseudo = { id: real?.id ?? "talk-none", day: next, source_type: "week", source_id: weekSourceId(next, wb.key) } as Block;
      const undo = await dropEvery(real ?? pseudo, today);
      return { text: `No more ${wb.title} on ${WEEKDAY[i.dow]}s. Your usual week is updated.`, undo, chips: [{ label: "Undo", act: "undo" }] };
    }
    case "ask": {
      const text = await answer(i.q, i.day, today);
      // "When am I free Thursday?": the open times, ready to text to whoever asked (Dec 11).
      const copy = i.q === "free" ? await freeText(i.day, today) : null;
      return { text, chips: copy ? [{ label: "Copy for a text", act: "copy", arg: copy }] : undefined };
    }
    case "plan": {
      if (!i.plan.start) {
        pendingPlan = { plan: i.plan, at: Date.now() };
        return { text: `What time is ${i.plan.title.charAt(0).toLowerCase() + i.plan.title.slice(1)} ${dayWord(i.plan.day, today) === "today" || dayWord(i.plan.day, today) === "tomorrow" ? dayWord(i.plan.day, today) : "on " + dayWord(i.plan.day, today)}?` };
      }
      return planReply(i.plan, today);
    }
    case "planweek": return { text: "Let's set up your week. About 10 minutes.", chips: [{ label: "Plan your week", act: "open", arg: "week" }] };
    case "pray": {
      const p = await addPrayer(i.text, i.notes ?? "");
      if (!p) return { text: "Who or what should I add to your prayer list?" };
      return {
        text: `On your prayer list: ${p.text}.${p.notes ? " The specifics are in its notes." : ""}`,
        undo: async () => { await removePrayer(p.id); },
        chips: [{ label: "Undo", act: "undo" }, { label: "Prayer list", act: "open", arg: "prayers" }],
      };
    }
    case "prayers": {
      const n = openPrayers(await prayers()).length;
      return { text: n ? `${n} on your prayer list.` : "Your prayer list is empty. Say “pray for …” to add someone.", chips: [{ label: "Prayer list", act: "open", arg: "prayers" }] };
    }
    case "paid": {
      const b = (await dueBills(today, 20, 40)).filter((x) => x.name === i.bill).sort((a, c) => Number(a.paid) - Number(c.paid) || a.date.localeCompare(c.date))[0];
      if (!b) return { text: `I don't see ${i.bill} due right now.` };
      if (b.paid) return { text: `${b.name} is already marked paid for this month.` };
      const undo = await markBillPaid(b);
      return { text: `Marked ${b.name} paid. One less thing.`, undo, chips: [{ label: "Undo", act: "undo" }] };
    }
    case "bill_amount": {
      const b = (await billList()).find((x) => x.name === i.bill);
      if (!b) return { text: `I don't see a bill called ${i.bill}.` };
      const undo = await setBillAmount(b.id, i.amount);
      return { text: `${b.name} is $${fmt(i.amount)} now (was $${fmt(b.amount)}).`, undo, chips: [{ label: "Undo", act: "undo" }] };
    }
    case "task": {
      const r = await addTask(i.text, opts);
      if (!i.sure) r.chips = [...(r.chips ?? []), { label: "Ask Claude instead", act: "claude", arg: i.text }];
      return r;
    }
    case "dump": return { text: "That sounds like a few things. Want me to sort them out?", chips: [{ label: "Sort them", act: "dump", arg: i.text }, { label: "Ask Claude", act: "claude", arg: i.text }, { label: "Keep as one task", act: "task", arg: i.text }] };
    case "afford": {
      const v = await moneyView(today, i.q.kind);
      const a = affordAnswer(i.q, v);
      if (a.askFor) pending = { q: a.askFor, at: Date.now() };
      return { text: a.text, chips: a.verdict === "none" ? [{ label: "Ask Claude", act: "claude", arg: `Can we afford ${i.q.what}?` }] : undefined };
    }
    case "claude": {
      const r = await toClaude(i.text);
      return { ...r, chips: [{ label: "Make it a task instead", act: "task", arg: i.text }] };
    }
  }
}

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2));

/* ---------- plans → his Google Calendar (Dec 11) ---------- */
async function planReply(p: Plan, today: string): Promise<Reply> {
  const { addPlan, clashWith } = await import("./adds");
  const clash = await clashWith(p);
  const { undo } = await addPlan(p);
  const when = `${whenLabel(p.day, today)} ${spanWords(p.start!, p.end)}`;
  const parts = [`On your calendar: ${p.title} · ${when}${p.place ? ` at ${p.place}` : ""}.`];
  parts.push(CLOUD ? `Google Calendar gets it ${checkWords(today, nowMin())}.` : "It's on Perch. Sign in (Settings → Sync) and it goes to Google too.");
  if (clash) parts.push(`Heads up: that's during ${clash.title}.`);
  if (p.who) parts.push(`I'll remind you to confirm with ${p.who} the day before.`);
  return { text: parts.join(" "), undo, chips: [{ label: "Undo", act: "undo" }] };
}
/** "15:30", "16:30" → "3:30–4:30 PM"; across noon → "11 AM–12:30 PM". */
export function spanWords(a: string, b: string | null): string {
  if (!b) return clock(a);
  const ca = clock(a), cb = clock(b);
  return ca.slice(-2) === cb.slice(-2) ? `${ca.slice(0, -3)}–${cb}` : `${ca}–${cb}`;
}

/** What's taken on a day: the River once it's there (today, tomorrow); further out, his usual week and his meetings. */
async function busyOf(day: string): Promise<{ s: number; e: number }[]> {
  const river = (await loadDay(day)).filter((b) => !b.deleted_at && b.status === "open");
  const spans = river.map((b) => ({ s: startMin(b), e: endOf(b) }));
  if (!river.some((b) => b.source_type === "week")) {
    const gym = (await dayPrefs()).workout;
    for (const x of blocksFor(await loadWeek(), day)) if (!x.gym || gym) spans.push({ s: minutes(x.start), e: minutes(x.end) });
    const evs = (await db.calendar.where("day").equals(day).toArray()).filter((e) => !e.all_day && e.start && e.rsvp !== "declined");
    for (const e of evs) spans.push({ s: minutes(e.start!), e: e.end && e.end !== e.start ? minutes(e.end) : minutes(e.start!) + 30 });
  }
  return spans.sort((a, b) => a.s - b.s);
}
/** The open half hours (or more) between 6 AM and 9 PM. */
async function gapsFor(day: string, today: string): Promise<[number, number][]> {
  let from = day === today ? Math.max(nowMin(), 6 * 60) : 6 * 60;
  const until = 21 * 60;
  const out: [number, number][] = [];
  for (const b of await busyOf(day)) {
    if (b.s - from >= 30 && from < until) out.push([from, Math.min(b.s, until)]);
    from = Math.max(from, b.e);
  }
  if (until - from >= 30) out.push([from, until]);
  return out;
}
/** 360, 480 → "6–8 AM"; 690, 780 → "11:30 AM–1 PM". */
function rangeWord(a: number, b: number): string {
  const ap = (x: number) => (x < 12 * 60 ? "AM" : "PM");
  const t = (x: number) => t12(hhmm(x)).replace(/:00$/, "");
  return ap(a) === ap(b) ? `${t(a)}–${t(b)} ${ap(b)}` : `${t(a)} ${ap(a)}–${t(b)} ${ap(b)}`;
}
/** The open times of a day as a line to text someone: "I'm free Thursday 6–8 AM or 4:30–7 PM. What works for you?" */
async function freeText(day: string, today: string): Promise<string | null> {
  const gaps = await gapsFor(day, today);
  if (!gaps.length) return null;
  const d = day === today ? "today" : day === addDays(today, 1) ? "tomorrow" : WEEKDAY[dowOf(day)];
  const list = gaps.slice(0, 3).map(([a, b]) => rangeWord(a, b));
  return `I'm free ${d} ${list.length > 1 ? list.slice(0, -1).join(", ") + " or " + list[list.length - 1] : list[0]}. What works for you?`;
}
const HELP = [
  "Talk to me like you'd text a friend. A few things I can do right away:",
  "· “Call Dave tomorrow” adds a task",
  "· “Coffee with Marty Friday 3:30” goes on your calendar",
  "· “When am I free Thursday?”",
  "· “Plan my week”",
  "· “Pray for Sarah's mom: surgery Friday” adds to your prayer list",
  "· “Push study to 8:30” moves a block",
  "· “Skip the gym today”",
  "· “I'm off Friday”",
  "· “What's next?” or “When do I leave?”",
  "· “Paid Chase”",
  "Anything else goes to Claude, who answers at the next check.",
].join("\n");

function restLine(b: Block): string {
  const key = weekKeyOf(b);
  if (b.source_type === "workout" || key === "gym") return "Rest counts too.";
  if (key === "study") return "Pick it back up tomorrow.";
  return "";
}

function notFound(what: string, day: string, today: string): Reply {
  return { text: `I don't see ${what} on ${dayWord(day, today) === "today" ? "today's" : dayWord(day, today) + "'s"} River.`, chips: [{ label: "Ask Claude", act: "claude", arg: `${what} ${dayWord(day, today)}` }] };
}

/** The block he means: "study", "the gym", "wind down", or words from its title. */
export async function findBlock(day: string, what: string): Promise<RiverBlock | null> {
  const all = (await loadDay(day)).filter((b) => !b.deleted_at);
  const key = aliasOf(what);
  const live = (xs: RiverBlock[]) => xs.find((b) => b.status === "open") ?? xs[0] ?? null;
  if (key === "gym") {
    const w = all.filter((b) => b.source_type === "workout").sort((a, b) => a.start.localeCompare(b.start));
    if (w.length) return live(w);
    return live(all.filter((b) => weekKeyOf(b) === "gym"));
  }
  if (key) { const k = live(all.filter((b) => weekKeyOf(b) === key)); if (k) return k; }
  const w = what.toLowerCase();
  return live(all.filter((b) => b.title.toLowerCase().includes(w))) ?? live(all.filter((b) => w.split(" ").every((x) => b.title.toLowerCase().includes(x))));
}

async function move(day: string, what: string, how: { t?: import("./talk-words").Said; by?: number }, today: string): Promise<Reply> {
  const b = await findBlock(day, what);
  if (!b) return notFound(what, day, today);
  const from = startMin(b);
  const len = Math.max(5, endOf(b) - from);
  const to = how.t ? resolveTime(how.t, from) : from + (how.by ?? 0);
  if (to < 0 || to + len > 24 * 60) return { text: `That would run past midnight. Try another time?` };
  if (to === from) return { text: `${b.title} is already at ${t12(b.start)}.` };
  const start = hhmm(to), end = b.end ? hhmm(to + len) : null;
  const undoA = await updateBlock(b.id, { title: b.title, start, end, kind: b.kind, icon: b.icon, steps: b.steps.map((s) => ({ label: s.label, value: s.value, done: !!s.done_at })) });
  const backs: Undo[] = [undoA];
  // The drive to the gym goes with the workout.
  if (b.source_type === "workout") {
    const drive = (await loadDay(day)).find((x) => !x.deleted_at && x.status === "open" && weekKeyOf(x) === "gym");
    if (drive) {
      const d = to - from;
      const dl = Math.max(5, endOf(drive) - startMin(drive));
      backs.push(await updateBlock(drive.id, { title: drive.title, start: hhmm(startMin(drive) + d), end: drive.end ? hhmm(startMin(drive) + d + dl) : null, kind: drive.kind, icon: drive.icon, steps: [] }));
    }
  }
  const others = (await loadDay(day)).filter((x) => x.id !== b.id && !x.deleted_at && x.status === "open" && weekKeyOf(x) !== "gym" && x.source_type !== "workout")
    .filter((x) => startMin(x) < to + len && endOf(x) > to);
  const when = day === today ? (to >= 17 * 60 ? " tonight" : "") : ` ${dayWord(day, today)}`;
  const clash = others.length ? ` It overlaps ${listWords(others.slice(0, 2).map((x) => x.title))}.` : "";
  return { text: `${b.title} is at ${ampm(start)}${when} now (was ${t12(b.start)}).${clash}`, undo: async () => { for (const u of backs.reverse()) await u(); }, chips: [{ label: "Undo", act: "undo" }] };
}

async function workouts(on: boolean, today: string): Promise<Reply> {
  const p = await dayPrefs();
  if (p.workout === on) return { text: on ? "Workouts are already on for gym days." : "Workouts are already off." };
  await setSetting("day", { ...p, workout: on });
  const gone: string[] = [];
  if (!on) {
    const t = new Date().toISOString();
    for (const day of [today, addDays(today, 1)]) for (const b of await loadDay(day)) {
      if (b.deleted_at || b.status !== "open" || b.steps.some((s) => s.done_at)) continue;
      if (b.source_type === "workout" || weekKeyOf(b) === "gym") { await db.blocks.update(b.id, { deleted_at: t, updated_at: t }); gone.push(b.id); }
    }
  } else void fillDays().catch(() => undefined);
  const undo: Undo = async () => { await setSetting("day", { ...p }); for (const id of gone) await restoreBlock(id); };
  return {
    text: on ? "Workouts are back on gym days. I'll put them on the River." : `Workouts are off.${gone.length ? " I took them off today and tomorrow." : ""} Say “workouts on” any time.`,
    undo, chips: [{ label: "Undo", act: "undo" }],
  };
}

const QUIET = new Set(["morning", "study", "shutdown", "wind"]);
async function steps(on: boolean, today: string): Promise<Reply> {
  const was = focusNow().lighter;
  if (was === !on) return { text: on ? "The steps are already showing." : "They're already quiet lines." };
  setFocus({ lighter: !on });
  const backs: Undo[] = [];
  const w = await loadWeek();
  for (const day of [today, addDays(today, 1)]) for (const b of await loadDay(day)) {
    const key = weekKeyOf(b);
    if (!key || !QUIET.has(key) || b.deleted_at || b.status !== "open" || b.steps.some((s) => s.done_at)) continue;
    const want = on ? blocksFor(w, day).find((x) => x.key === key)?.steps ?? [] : [];
    if (!on && !b.steps.length) continue;
    if (on && (b.steps.length || !want.length)) continue;
    backs.push(await updateBlock(b.id, { title: b.title, start: b.start, end: b.end, kind: b.kind, icon: b.icon, steps: want }));
  }
  const undo: Undo = async () => { setFocus({ lighter: was }); for (const u of backs.reverse()) await u(); };
  return { text: on ? "Steps are back on Morning, Study and Wind down." : "Done. Morning, Study and Wind down are quiet lines now.", undo, chips: [{ label: "Undo", act: "undo" }] };
}

/* ---------- the budget, for "can we afford…?" ---------- */
async function moneyView(today: string, kind: Kind): Promise<MoneyView | null> {
  const m = await moneyNow(today).catch(() => null);
  if (!m) return null;
  const rows = m.rows.map((r) => ({ key: r.key, name: r.name, group: r.group, left: r.left, avail: r.avail, spent: r.spent }));
  const env = envelopeFor(kind, rows);
  const late = (await dueBills(today, 0, 14).catch(() => [])).filter((b) => !b.paid && b.date < today).map((b) => ({ name: b.name, amount: b.amount }));
  return {
    day: today, rows, late, newest: m.newest,
    pp: m.pp ? { left: m.pp.left, end: m.pp.end, next: { start: m.pp.next.start, left: m.pp.next.left } } : null,
    typical: env ? typicalOf(env.key, m.sorted, today) : null,
  };
}

/* ---------- answers he can get right here ---------- */
/** A day in a few words: drives left out, the workout as one thing, long blocks as a range ("Work 8:00–4:30"). */
function dayItems(blocks: RiverBlock[]): string[] {
  const out: string[] = [];
  let gym = false;
  for (const b of [...blocks].sort((x, y) => x.start.localeCompare(y.start))) {
    if (b.icon === "drive" || b.source_type === "drive") continue;
    if (b.source_type === "workout") { if (!gym) out.push(`the workout at ${t12(b.start)}`); gym = true; continue; }
    out.push(b.end && endOf(b) - startMin(b) >= 180 ? `${b.title} ${t12(b.start)}–${t12(b.end)}` : `${b.title} at ${t12(b.start)}`);
  }
  return out;
}

async function nextWords(today: string): Promise<string> {
  const m = moment(await loadDay(today), nowMin());
  if (m.now) return `${m.now.title} is now${m.now.end ? `, until ${t12(m.now.end)}` : ""}.${m.next ? ` Then ${m.next.title} at ${t12(m.next.start)}.` : ""}`;
  if (m.next) return `You're free until ${t12(m.next.start)}. Then ${m.next.title}.`;
  if (m.over) return "That's the day. Rest well.";
  return "Nothing on the River yet.";
}

export async function answer(q: string, day: string, today: string): Promise<string> {
  if (q === "next") return nextWords(today);
  if (q === "today" || q === "tomorrow") {
    const blocks = (await loadDay(day)).filter((b) => !b.deleted_at && b.status === "open");
    const list = dayItems(day === today ? blocks.filter((b) => endOf(b) > nowMin()) : blocks);
    if (!list.length) return day === today ? "Nothing else on today. Enjoy it." : `Nothing on ${dayWord(day, today)} yet.`;
    const named = list.length > 4 ? `${list.slice(0, 4).join(", ")}, and ${list.length - 4} more` : listWords(list);
    return day === today ? `Still ahead today: ${named}.` : `${cap(dayWord(day, today))}: ${named}.`;
  }
  if (q === "leave") {
    const drives = (await loadDay(day)).filter((b) => !b.deleted_at && b.status === "open" && (b.icon === "drive" || b.source_type === "drive"))
      .filter((b) => day !== today || startMin(b) >= nowMin() - 5).sort((a, b) => a.start.localeCompare(b.start));
    const d = drives[0];
    if (!d) return day === today ? "Nothing to drive to for the rest of today." : `No drives on ${dayWord(day, today)}.`;
    const to = d.title.replace(/^Drive\s*·\s*/, "").replace(/^Drive (to )?/i, "");
    return `Leave by ${ampm(d.start)}${day === today ? "" : " " + dayWord(day, today)} for ${to}.`;
  }
  if (q === "bills") {
    const bills = (await dueBills(today, 14, 14)).filter((b) => !b.paid);
    if (!bills.length) return "No bills due in the next two weeks.";
    const late = bills.filter((b) => b.date < today);
    const soon = bills.filter((b) => b.date >= today);
    const word = (b: { name: string; amount: number; date: string }) => `${b.name} $${fmt(b.amount)} ${b.date === today ? "today" : b.date === addDays(today, 1) ? "tomorrow" : WEEKDAY[dowOf(b.date)].slice(0, 3) + " " + +b.date.slice(8)}`;
    const parts: string[] = [];
    if (late.length) parts.push(`Late: ${listWords(late.map(word))}.`);
    if (soon.length) parts.push(`Coming up: ${listWords(soon.slice(0, 4).map(word))}${soon.length > 4 ? `, and ${soon.length - 4} more` : ""}.`);
    return parts.join(" ") + " Say “paid” and the name when one's done.";
  }
  if (q === "free") {
    const gaps = await gapsFor(day, today);
    if (!gaps.length) return `No open half hours ${day === today ? "left today" : dayWord(day, today)}.`;
    return `Open ${day === today ? "today" : dayWord(day, today)}: ${listWords(gaps.slice(0, 4).map(([a, b]) => rangeWord(a, b)))}.`;
  }
  if (q === "meetings") {
    const evs = (await db.calendar.where("day").equals(day).toArray()).filter((e) => e.rsvp !== "declined" && !e.all_day && e.start)
      .filter((e) => day !== today || !e.end || minutes(e.end) > nowMin()).sort((a, b) => (a.start ?? "").localeCompare(b.start ?? ""));
    if (!evs.length) return `No meetings ${day === today ? "left today" : dayWord(day, today)}.`;
    return `${cap(dayWord(day, today))}: ${listWords(evs.slice(0, 5).map((e) => `${e.title} at ${shortTime(e.start)}`))}.`;
  }
  return "I'm not sure. Want me to ask Claude?";
}

/* ---------- tasks ---------- */
async function parseTask(text: string) {
  const H = await import("../head/store");
  const C = await import("../head/core/clearhead.js");
  const { parseQuick } = await import("../head/ranges");
  const [data, s] = await Promise.all([H.loadData(), H.loadSettings()]);
  const pctx = {
    weekStart: s.weekStart ?? 1,
    projects: [...data.projects.values()].filter((p) => p.status !== "done" && p.status !== "archived").map((p) => ({ id: p.id, name: p.name })),
    areas: C.areaList(data).map((a) => ({ id: a.id, name: a.name })),
    contexts: s.contexts || [],
    today: todayKey(), // Perch's day (Pacific), not whatever zone the device thinks it's in
  };
  return parseQuick(text, pctx);
}

/** "today", "Tomorrow", "Sat", "Dec 12": a task's day from Perch's own today. */
export function whenLabel(day: string, today: string): string {
  if (day === today) return "today";
  if (day === addDays(today, 1)) return "Tomorrow";
  const n = (Date.parse(day) - Date.parse(today)) / 864e5;
  if (n > 1 && n < 7) return WEEKDAY[dowOf(day)].slice(0, 3);
  const [y, m, d] = day.split("-").map(Number);
  const mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1];
  return y === +today.slice(0, 4) ? `${mon} ${d}` : `${mon} ${d}, ${y}`;
}

async function addTask(text: string, opts: SayOpts): Promise<Reply> {
  const H = await import("../head/store");
  const p = await parseTask(text);
  const title = (p.title || text).trim();
  const f: Partial<Task> = { ...(opts.defaults ?? {}), ...p.fields, title: title.charAt(0).toUpperCase() + title.slice(1) };
  if (p.fields.projectId) delete f.areaId;
  if (p.fields.when) delete f.someday;
  const t = await H.createTask(f);
  const when = f.when ? whenLabel(f.when, todayKey()) : null;
  const shown = f.title!.length > 48 ? f.title!.slice(0, 46).replace(/\s+\S*$/, "") + "…" : f.title; // a long line: the start is enough to know it
  return { text: `Added: ${shown}${when ? ` · ${when}` : ""}.`, undo: async () => { await H.deleteTask(t.id); }, chips: [{ label: "Undo", act: "undo" }], task: true };
}

/* ---------- Claude ---------- */
interface Out { id: string; said: string; at: number }
const loadOut = (): Out[] => { try { return JSON.parse(localStorage.getItem(OUT) || "[]") as Out[]; } catch { return []; } };
const saveOut = (o: Out[]) => { try { localStorage.setItem(OUT, JSON.stringify(o)); } catch { /* storage blocked */ } };

/** When Claude next looks (his runs, Pacific): 4:07 every day, 10:10 / 1:10 / 4:10 Sunday to Friday, 8:40 every evening. */
export function nextCheck(today: string, now: number): { day: string; at: number } {
  for (let k = 0; k < 3; k++) {
    const day = addDays(today, k);
    const work = dowOf(day) !== 6;
    const times = [4 * 60 + 7, ...(work ? [10 * 60 + 10, 13 * 60 + 10, 16 * 60 + 10] : []), 20 * 60 + 40];
    const t = times.find((x) => k > 0 || x > now + 2);
    if (t != null) return { day, at: t };
  }
  return { day: addDays(today, 1), at: 4 * 60 + 7 };
}
export function checkWords(today: string, now: number): string {
  const c = nextCheck(today, now);
  if (c.at < 5 * 60) return "first thing in the morning";
  const t = t12(hhmm(c.at));
  if (c.day !== today) return `at the ${t} check tomorrow`;
  return `at the ${t} check${c.at >= 17 * 60 ? " tonight" : ""}`;
}

async function toClaude(text: string): Promise<Reply> {
  if (!text.trim()) return { text: "What should I ask Claude?" };
  if (!CLOUD) return { text: "Claude can answer this once Perch is signed in (Settings → Sync). Want it as a task for now?" };
  const id = uid();
  saveOut([...loadOut(), { id, said: text.trim().slice(0, 1000), at: Date.now() }]);
  void flushTalk().catch(() => undefined);
  return { text: `I'll ask Claude. You'll have an answer ${checkWords(todayKey(), nowMin())}, and I'll buzz you.`, wait: true };
}

/** His words for Claude go up (kept on the phone until they do). */
export async function flushTalk(): Promise<number> {
  if (!CLOUD) return 0;
  const out = loadOut();
  if (!out.length) return 0;
  const { data } = await supabase.auth.getSession();
  if (!data.session) return 0;
  let sent = 0;
  for (const o of out) {
    const r = await supabase.from("nest_talk").insert({ id: o.id, said: o.said, said_at: new Date(o.at).toISOString() });
    if (r.error && r.error.code !== "23505") { if (/nest_talk|relation|schema cache/i.test(r.error.message)) return sent; throw new Error(r.error.message); }
    sent++;
    saveOut(loadOut().filter((x) => x.id !== o.id));
  }
  return sent;
}

/** Claude's answers come down: a bubble each (with "Do it" when Claude offers a change), then marked seen. */
export async function pullTalk(): Promise<number> {
  if (!CLOUD) return 0;
  await flushTalk();
  const r = await supabase.from("nest_talk").select("id,said,reply,act,replied_at").not("replied_at", "is", null).is("seen_at", null).order("replied_at").limit(20);
  if (r.error) { if (/nest_talk|relation|schema cache/i.test(r.error.message)) return 0; throw new Error(r.error.message); }
  const rows = (r.data ?? []) as { id: string; said: string; reply: string | null; act: Act[] | null; replied_at: string }[];
  for (const row of rows) {
    receive(row);
    await supabase.from("nest_talk").update({ seen_at: new Date().toISOString() }).eq("id", row.id);
  }
  return rows.length;
}

/** One answer from Claude: a bubble (with "Do it" when Claude offers a change). Once only. */
export function receive(row: { id: string; said: string; reply: string | null; act: Act[] | null; replied_at: string }): boolean {
  const id = "c:" + row.id;
  if (thread.some((m) => m.id === id)) return false;
  const acts = (Array.isArray(row.act) ? row.act : []).filter((a) => fromAct(a));
  const asked = thread.some((m) => m.who === "me" && m.text === row.said && Date.now() - m.at < 3 * 864e5);
  const quote = asked ? "" : `\u201c${row.said.slice(0, 80)}\u201d\n`;
  // The waiting note on his question is answered now.
  const settled = thread.map((m) => (m.wait && m.at <= Date.parse(row.replied_at) ? { ...m, wait: false } : m));
  save([...settled, { id, at: Date.now(), who: "nest", from: "claude", text: quote + (row.reply || "").trim(), unread: true, acts: acts.length ? acts : undefined,
    chips: acts.length ? [{ label: "Do it", act: "doit" }, { label: "No thanks", act: "nothanks" }] : undefined }]);
  return true;
}

/** A change Claude offers, as one of the things Perch already knows how to do (anything else is ignored). */
export function fromAct(a: Act): Intent | null {
  const str = (k: string) => (typeof a[k] === "string" ? (a[k] as string).trim() : "");
  const day = /^\d{4}-\d{2}-\d{2}$/.test(str("day")) ? str("day") : todayKey();
  switch (a.type) {
    case "task": {
      const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      const w = str("when"), iso = /^\d{4}-(\d{2})-(\d{2})$/.exec(w);
      const when = iso ? `${MON[+iso[1] - 1]} ${+iso[2]}` : w;
      return str("title") ? { k: "task", text: str("title") + (when ? " " + when : ""), sure: true } : null;
    }
    case "move": {
      const m = /^(\d{2}):(\d{2})$/.exec(str("start"));
      return m && str("block") ? { k: "move", day, what: str("block").toLowerCase(), to: { h: +m[1], m: +m[2], ap: +m[1] >= 12 ? "pm" : "am" } } : null;
    }
    case "skip": return str("block") ? { k: "skip", day, what: str("block").toLowerCase() } : null;
    case "day": return ["off", "work", "handyman", "usual"].includes(str("kind")) ? { k: "day", day, kind: str("kind") as "off" } : null;
    case "workouts": return typeof a.on === "boolean" ? { k: "workouts", on: a.on } : null;
    case "steps": return typeof a.on === "boolean" ? { k: "steps", on: a.on } : null;
    case "paid": return str("bill") ? { k: "paid", bill: str("bill") } : null;
    case "bill_amount": return str("bill") && typeof a.amount === "number" && a.amount > 0 ? { k: "bill_amount", bill: str("bill"), amount: a.amount } : null;
    case "weekly_off": return typeof a.weekday === "number" && a.weekday >= 0 && a.weekday <= 6 && str("block") ? { k: "weekly_off", dow: a.weekday, what: str("block").toLowerCase() } : null;
  }
  return null;
}

/** A few things to tap when the thread is quiet, for the time of day. */
export async function suggestions(): Promise<string[]> {
  const n = nowMin();
  const today = todayKey();
  const out: string[] = [];
  if (n < 17 * 60) out.push("What's next?");
  const drive = (await loadDay(today)).some((b) => !b.deleted_at && b.status === "open" && (b.icon === "drive" || b.source_type === "drive") && startMin(b) > n);
  if (drive && n < 17 * 60) out.push("When do I leave?");
  if (n >= 15 * 60) out.push("How's tomorrow?");
  if (focusNow().bills && (await dueBills(today, 3, 7).catch(() => [])).some((b) => !b.paid)) out.push("Bills");
  out.push("Help");
  return out.slice(0, 4);
}
