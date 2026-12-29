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
import { dayKey } from "./dayKey";
import { blocksFor, dowOf, dropEvery, loadWeek, swapDay, weekKeyOf, weekSourceId, WEEKDAY } from "./week";
import { dayPrefs, fillDays } from "./autofill";
import { setSetting } from "./settings";
import { focusNow, moneyOn, setFocus } from "./focus";
import { billList, dueBills, envelopeNames, markBillPaid, moneyNow, setBillAmount } from "./budget";
import { moneyAnswer } from "./money-words";
import { affordAnswer, bareAmount, envelopeFor, typicalOf, type AffordQ, type Kind, type MoneyView } from "./afford";
import { CLOUD, supabase } from "./supabase";
import { KIND_WORDS, aliasOf, clock, dayWord, preview, resolveTime, understand, type Intent } from "./talk-words";
import { withTime, type Plan } from "./plan-words";
import { addPrayer, openPrayers, prayers, removePrayer } from "./morning";
import { pushPrefs } from "./push";
import { factStore, find, mirror, remember, SECRET } from "./remember";
import { activePlans, doneMins, hoursWord, howLong, leftMins, logStudy, makePlan, SCHOOL, studyView, turnFor } from "./study";
import { dateNamed, dateStore, keepDate, mdWord, nameOf, nextOf, sayDate, whenIn } from "./dates";
import { jobStore } from "./jobs";
import { debtStore } from "./debt";
import { listNamed, listStore, makeList, stepsFrom, ticked, whenWords } from "./lists";
import type { Task } from "../head/types";

export { understand, preview };
export type { Intent };

/* ---------- the thread (kept on this phone) ---------- */
export type ChipAct = "undo" | "claude" | "task" | "dump" | "say" | "doit" | "nothanks" | "copy" | "open" | "done" | "instead" | "study" | "extra" | "moveto" | "sms" | "retime" | "retimeto" | "keepboth";
export interface Chip { label: string; act: ChipAct; arg?: string }
export interface Act { type: string; [k: string]: unknown }
export interface Msg {
  id: string; who: "me" | "nest"; text: string; at: number;
  chips?: Chip[];
  wait?: boolean;          // his words went to Claude; the answer comes at the next check
  acts?: Act[];            // a change Claude offers ("Do it")
  from?: "claude";
  pics?: string[];         // photos that go with the answer (Dec 26)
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
/** A study plan waiting for "how many hours?" (15 minutes). */
let pendingStudy: { title: string; due: string; at: number } | null = null;

/** Perch says something by itself (a plan that couldn't go to Google, …). Shows as new in Talk. */
export function tell(text: string, chips?: Chip[]) { push({ who: "nest", text, unread: true, chips }); }

/** Undo lives with the bubble while the app is open (a change from yesterday is changed back by saying so). */
const undos = new Map<string, Undo>();
export const undoFor = (msgId: string): Undo | undefined => undos.get(msgId);

/* ---------- saying something ---------- */
export interface Reply { text: string; undo?: Undo; chips?: Chip[]; wait?: boolean; task?: boolean; pics?: string[] }
export interface SayOpts { defaults?: Partial<Task> }

async function ctx() {
  const [bills, envelopes, facts, lists, dates, jobs, debts] = await Promise.all([billList().catch(() => []), envelopeNames().catch(() => []), factStore.all().catch(() => []), listStore.all().catch(() => []), dateStore.all().catch(() => []), jobStore.all().catch(() => []), debtStore.all().catch(() => [])]);
  return { today: todayKey(), bills: bills.map((b) => b.name), envelopes, facts, lists, dates, jobs, debts };
}
/** What he said goes into the dump, which opens and sorts it right away (AI first, the phone underneath). */
export async function openDumpSorting(text: string): Promise<void> {
  const { sendToDump, sortWhenOpened } = await import("../head/ui/dump");
  if (text.trim()) { sendToDump(text.trim()); sortWhenOpened(); }
  const { openOverlay } = await import("../head/useHead");
  openOverlay("dump");
}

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
  // Just asked "how many hours?" for a study plan: "6", "about 6 hours".
  const hrs = pendingStudy && Date.now() - pendingStudy.at < 15 * 60e3 && text.trim().split(/\s+/).length <= 5 ? howLong(text) ?? (/^\s*(?:about |maybe |like )?(\d{1,2})\s*$/.test(text) ? +text.replace(/\D/g, "") * 60 : null) : null;
  const intent: Intent = hrs ? { k: "study", title: pendingStudy!.title, due: pendingStudy!.due, mins: hrs } : n != null ? { k: "afford", q: { ...pending!.q, amount: n } } : timed ? { k: "plan", plan: timed } : understand(text, await ctx(), await piecesFn());
  pending = null;
  pendingPlan = null;
  pendingStudy = null;
  let r: Reply;
  try { r = await act(intent, opts, me.id); }
  catch (e) { r = { text: `That didn't work: ${(e as Error).message || "something went wrong"}. Want me to ask Claude?`, chips: [{ label: "Ask Claude", act: "claude", arg: text }] }; }
  const reply = push({ who: "nest", text: r.text, chips: r.chips, wait: r.wait, pics: r.pics });
  if (r.undo) undos.set(reply.id, r.undo);
  return { me, reply, intent };
}

/** A photo with a few words (Dec 26). "Fix this" makes a task with the photo on it; anything else is remembered with it. */
export async function sayPhoto(text: string, file: File, opts: SayOpts = {}): Promise<void> {
  const H = await import("../head/store"), t = text.trim(), today = todayKey();
  const i: Intent = t ? understand(t, await ctx(), await piecesFn()) : { k: "none" };
  const me = push({ who: "me", text: t || "(photo)" });
  try {
    if (i.k === "task" && i.sure) {
      const before = new Set(await db.tasks.toCollection().primaryKeys()), r = await addTask(i.text, opts, i.remind);
      const id = (await db.tasks.toCollection().primaryKeys()).find((k) => !before.has(k)), ph = id ? await H.addPhoto({ kind: "task", id }, file) : undefined;
      patchMsg(me.id, { pics: ph ? [ph] : undefined });
      const m = push({ who: "nest", text: r.text, chips: r.chips }); if (r.undo) undos.set(m.id, r.undo);
      return;
    }
    if (SECRET.test(t)) { push({ who: "nest", text: "That one belongs in a password manager. I don't keep passwords, cards or ID numbers, or photos of them." }); return; }
    const said = t.replace(/^(?:please )?(?:remember|this is|here'?s|here is|note|save)(?: that| this)?[:,]?\s+/i, "");
    const { fact, undo } = await remember(said || "Photo", today);
    const ph = await H.addPhoto({ kind: "fact", id: fact.id }, file);
    patchMsg(me.id, { pics: ph ? [ph] : undefined });
    const m = push({ who: "nest", text: t ? `Got it, with the photo: ${mirror(fact.text)}.` : "Got the photo. What is it?", chips: [{ label: "Undo", act: "undo" }, { label: t ? "See it" : "Name it", act: "open", arg: `fact:${fact.id}` }] });
    undos.set(m.id, undo);
  } catch (e) { push({ who: "nest", text: (e as Error).message || "I couldn't read that photo. Try again?" }); }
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
  } else if (chip.act === "study") { // "Plan study time" on a paper he just added
    drop();
    const [title, due] = (chip.arg ?? "|").split("|");
    pendingStudy = { title, due, at: Date.now() };
    push({ who: "nest", text: `About how many hours will ${title.charAt(0).toLowerCase() === title.charAt(0) ? title : title.replace(/^[A-Z](?=[a-z])/, (c) => (/^(Greek|Hebrew|Old|New|Bible)/.test(title) ? c : c.toLowerCase()))} take?` });
  } else if (chip.act === "extra") { // more study time on a day that has room
    drop();
    const [id, day, start, mins] = (chip.arg ?? "|||").split("|");
    const { addBlock } = await import("./river");
    const p = (await activePlans()).find((x) => x.id === id);
    if (!p) { push({ who: "nest", text: "That plan's been taken off." }); return; }
    const end = hhmm(minutes(start) + +mins);
    const { undo } = await addBlock({ day, start, end, kind: "head", icon: "study", title: `Study · ${p.title}`, steps: [], source_type: null, source_id: `study:${id}` });
    const reply = push({ who: "nest", text: `${cap(whenLabel(day, todayKey()))} ${rangeWord(minutes(start), minutes(end))} is for ${p.title} now. ${await planLine(p.id, todayKey())}`, chips: [{ label: "Undo", act: "undo" }] });
    undos.set(reply.id, undo);
  } else if (chip.act === "instead") { // "Make it a task instead": the fact comes off, the task goes on
    drop();
    const u = undos.get(msgId);
    if (u) { undos.delete(msgId); await u(); }
    const r = await addTask(chip.arg ?? "", opts);
    const reply = push({ who: "nest", text: r.text, chips: r.chips });
    if (r.undo) undos.set(reply.id, r.undo);
  } else if (chip.act === "done") { // "Which one?" → that one
    patchMsg(msgId, { chips: [] });
    const r = await finishTask(chip.arg ?? "");
    const reply = push({ who: "nest", text: r.text, chips: r.chips });
    if (r.undo) undos.set(reply.id, r.undo);
  } else if (chip.act === "moveto") { // "Which one?", "Move it to tomorrow"
    patchMsg(msgId, { chips: [] });
    const [day, ...id] = (chip.arg ?? "").split(":"), t = await db.tasks.get(id.join(":"));
    const r = t ? await (await import("./more-acts")).moveTask(t, day, todayKey()) : { text: "That one's gone." } as Reply;
    const reply = push({ who: "nest", text: r.text, chips: r.chips });
    if (r.undo) undos.set(reply.id, r.undo);
  } else if (chip.act === "retime" || chip.act === "retimeto") { // another time for a plan that landed on protected time (Dec 29)
    patchMsg(msgId, { chips: [] }); undos.delete(msgId);
    const r = chip.act === "retime" ? await retime(chip.arg ?? "", todayKey()) : await retimeTo(chip.arg ?? "", todayKey());
    const reply = push({ who: "nest", text: r.text, chips: r.chips });
    if (r.undo) undos.set(reply.id, r.undo);
  } else if (chip.act === "keepboth") {
    patchMsg(msgId, { chips: (m?.chips ?? []).filter((c) => c.act === "undo") });
    push({ who: "nest", text: "Kept as it is." });
  } else if (chip.act === "dump") {
    drop();
    await openDumpSorting(chip.arg ?? "");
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
  } else if (chip.act === "sms") {
    window.location.href = chip.arg ?? "sms:";
  } else if (chip.act === "copy") {
    try { await navigator.clipboard.writeText(chip.arg ?? ""); patchMsg(msgId, { chips: (m?.chips ?? []).map((c) => (c === chip || c.label === chip.label ? { ...c, label: "Copied" } : c)) }); }
    catch { push({ who: "nest", text: chip.arg ?? "" }); } // no clipboard here: the words, to copy by hand
  } else if (chip.act === "open") {
    const { openOverlay } = await import("../head/useHead");
    const [name, id] = (chip.arg ?? "week").split(":");
    if (name === "fact" && id) { void (await import("../screens/Remembered")).openFact(id); return; }
    if (name === "settings" || name === "money") { (await import("../head/useHead")).goTab(name); return; }
    openOverlay(name, id ? { id } : {});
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
let jokeAt = Math.floor(Date.now() / 864e5) % 12; // a new one first each day
const thanks = ["Anytime.", "You got it.", "Happy to help."];

export function greeting(d = new Date()): string {
  const h = +nowHHMM(d).slice(0, 2);
  return h < 4 ? "Up late, Anthony." : h < 12 ? "Morning, Anthony." : h < 17 ? "Afternoon, Anthony." : "Evening, Anthony.";
}

export async function act(i: Intent, opts: SayOpts = {}, _msgId = ""): Promise<Reply> {
  const today = todayKey();
  switch (i.k) {
    case "dateday": {
      const { pickDateDay } = await import("./dateday");
      await pickDateDay(today, i.day);
      const name = i.day ? new Date(i.day + "T12:00:00").toLocaleDateString("en-US", { weekday: "long" }) : "";
      return { text: i.day ? `Date day is ${name}. Pull a card from It's a date! that morning.` : "No date day this week." };
    }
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
    case "remind": {
      const at = new Date(Date.now() + i.inMin * 60_000);
      return remindTask(i.text, todayOf(at), nowHHMM(at), today, opts);
    }
    case "remindAt": {
      const w = await whenAt(i.place, today);
      if (!w) return { text: `I don't see ${i.place === "home" ? "a time you're home" : "work"} in the next week. What time should I remind you?`, chips: [{ label: "Just add it", act: "task", arg: i.text }] };
      return remindTask(i.text, w.day, w.at, today, opts, i.place === "home" ? "when you're due home" : i.place === "off" ? "when work ends" : "when work starts");
    }
    case "done": return checkOff(i.what, i.win, today, i.ago ?? 0);
    case "waiting": {
      const H = await import("../head/store");
      const bare = i.what.replace(/^(?:a|an|the|my|some)\s+/i, "");
      const followUp = i.by && i.by >= today ? i.by : addDays(today, 3);
      const t = await H.createTask({ title: cap(bare), waiting: { who: i.who, since: today, followUp } });
      return { text: `Waiting on ${i.who}: ${bare}. I'll bring it up ${dayWord(followUp, today)} when you close the day.`, undo: async () => { await H.deleteTask(t.id); }, chips: [{ label: "Undo", act: "undo" }] };
    }
    case "undo": {
      const last = [...thread].reverse().find((m) => undos.has(m.id));
      if (!last) return { text: "Nothing to undo right now." };
      const u = undos.get(last.id)!;
      undos.delete(last.id);
      patchMsg(last.id, { chips: (last.chips ?? []).filter((c) => c.act !== "undo") });
      await u();
      return { text: "Undone." };
    }
    case "namebird": { const was = (await db.settings.get("bird"))?.value ?? {}; await setSetting("bird", { ...(was as object), name: i.name }); const { joy } = await import("./joy"); joy("hello"); return { text: `${i.name} it is. He likes it.`, undo: () => setSetting("bird", was), chips: [{ label: "Undo", act: "undo" }] }; }
    case "joke": { const { JOKES } = await import("./birdlife"); const n = JOKES[jokeAt++ % JOKES.length]; const { joy } = await import("./joy"); joy("hello"); return { text: n, chips: [{ label: "Another", act: "say", arg: "tell me a joke" }] }; }
    case "shareweek": {
      const S = await import("./share-week"), text = await S.weekText(), to = i.to ? await S.numberOf(i.to) : "";
      return { text, chips: [{ label: i.to ? `Text ${cap(i.to)}` : "Text it", act: "sms", arg: S.smsHref(to, text) }, { label: "Copy", act: "copy", arg: text }] };
    }
    case "job": return (await import("./job-acts")).doJob(i.job);
    case "debt": return (await import("./debt-acts")).doDebt(i.debt);
    case "moveday": case "moveat": case "heard": case "cancelplan": case "notdone": case "nowdone": case "shop": case "timer": {
      const r = await (await import("./more-acts")).doMore(i, today);
      if (r) return r;
      const raw = "raw" in i ? i.raw : "";
      return act(understand(raw, { ...(await ctx()), plain: true }, await piecesFn()), opts, _msgId); // nothing like that here: his words, as before
    }
    case "look": { const { setMode, getMode } = await import("./theme"); const was = getMode(); setMode(i.mode); return { text: i.mode === "auto" ? "Light by day, dark by night." : `${cap(i.mode)} mode it is.`, undo: async () => { setMode(was); }, chips: [{ label: "Undo", act: "undo" }] }; }
    case "open": if (i.what === "money") return { text: moneyOn() ? "Your money." : "Money is off. The switch is in Settings." };
      if (i.what === "bills" || i.what === "settings") return { text: i.what === "bills" ? "Your bills." : "Settings." };
      if (i.what === "brief" || i.what === "wins") return { text: i.what === "wins" ? "Here's your nest." : i.day ? "Here's tomorrow." : "Here's your day." };
      return { text: i.what === "shutdown" ? "Let's close the day." : i.what === "morning" ? "Good morning. Here we go." : i.what === "remembered" ? "Here's what I remember." : i.what === "lists" ? "Your checklists." : i.what === "study" ? "Your study plan." : "Empty your head." }; // Talk opens it
    case "pushall": {
      const [H, { leftovers }] = await Promise.all([import("../head/store"), import("../screens/CloseDay")]);
      const left = leftovers(await db.tasks.where("status").equals("open").toArray(), today);
      if (!left.length) return { text: "Nothing left on today to move." };
      const backs: Undo[] = [];
      for (const t of left) backs.push(await H.updateTask(t.id, { when: i.day }));
      return { text: `Moved ${left.length} ${left.length === 1 ? "thing" : "things"} to ${dayWord(i.day, today)}. Today's clear.`, undo: async () => { for (const u of backs) await u(); }, chips: [{ label: "Undo", act: "undo" }] };
    }
    case "remember": {
      if (SECRET.test(i.text)) return { text: "That one belongs in a password manager, like Apple's Passwords app. I don't keep passwords, cards or ID numbers.", };
      const { fact, before, undo } = await remember(i.text, today);
      return {
        text: before ? `Updated: ${mirror(fact.text)}. Before, you'd told me: ${before.text.charAt(0).toLowerCase() + before.text.slice(1)}.` : `Got it. I'll remember: ${mirror(fact.text)}.`,
        undo, chips: [{ label: "Undo", act: "undo" }, ...(i.strong ? [] : [{ label: "Make it a task instead", act: "instead" as const, arg: i.text }])],
      };
    }
    case "recall": return recall(i.q, !!i.about, today);
    case "forget": {
      const kd = /birthday|bday|anniversary|baptism|graduation|due date/i.test(i.q) ? dateNamed(i.q, await dateStore.all()) : null;
      if (kd) { const undo = await dateStore.remove(kd.id); return { text: `Forgotten: ${nameOf(kd)}.`, undo, chips: [{ label: "Undo", act: "undo" }] }; }
      const hits = find(i.q, await factStore.all()).filter((h) => h.full);
      if (!hits.length) return { text: "I don't have that, so there's nothing to forget." };
      if (hits.length > 1) return { text: `I have ${hits.length} like that. Open the list to take off the right one.`, chips: [{ label: "What I remember", act: "open", arg: "remembered" }] };
      const undo = await factStore.remove(hits[0].it.id);
      return { text: `Forgotten: ${mirror(hits[0].it.text)}.`, undo, chips: [{ label: "Undo", act: "undo" }] };
    }
    case "keepdate": {
      const { date, was, undo } = await keepDate(i.date);
      const n = nextOf(date, today);
      return { text: `${was ? "Updated" : "Got it"}: ${nameOf(date)} is ${mdWord(date.md)}. ${n.days === 0 ? "That's today!" : n.days <= 7 ? `That's ${whenIn(n)}.` : "I'll bring it up a week ahead, every year."}`, undo, chips: [{ label: "Undo", act: "undo" }] };
    }
    case "headsup": {
      const H = await import("../head/store"), U = await import("./headsup");
      const same = (await openTasks()).find((t) => t.title.toLowerCase() === i.title.toLowerCase());
      let undo: Undo;
      if (same) undo = await H.updateTask(same.id, { due: i.due, opens: i.opens ?? null });
      else { const { when: _w, ...rest } = opts.defaults ?? {}; void _w; const t = await H.createTask({ ...rest, title: i.title, due: i.due, opens: i.opens ?? null }); undo = async () => { await H.deleteTask(t.id); }; }
      const soon = i.opens && i.opens > today;
      return {
        text: soon ? `Got it: ${i.title}. It opens ${U.dayName(i.opens!, today)} and closes ${U.dayName(i.due, today)}. I'll say so when it opens. ${U.promise(i.due, i.opens!).replace(/before\.$/, "before it closes.")}` : `${same ? "Updated" : "Got it"}: ${i.title}, ${U.dueWords(i.due, today)}. ${U.promise(i.due, today)}`.trim(),
        undo, task: true, chips: [{ label: "Undo", act: "undo" }, ...(SCHOOL.test(i.title) && i.due > today ? [{ label: "Plan study time", act: "study" as const, arg: `${i.title}|${i.due}` }] : [{ label: "Coming up", act: "open" as const, arg: "ahead" }])],
      };
    }
    case "keep": {
      const { addBlock } = await import("./river"), G = await import("./guard"), k = i.keep;
      if (k.day === today && minutes(k.end) <= nowMin() + 15) return { text: "That's already behind us. Which day?" };
      const { undo } = await addBlock({ day: k.day, start: k.start, end: k.end, kind: "life", icon: k.title === "Rest" ? "sleep" : "heart", title: k.title, steps: [], source_type: null, source_id: `${G.KEEP}${uid().slice(0, 8)}` });
      const on = (await db.calendar.where("day").equals(k.day).toArray()).filter((e) => !e.all_day && e.start && e.rsvp !== "declined" && Math.min(minutes(e.end ?? e.start), minutes(k.end)) > Math.max(minutes(e.start), minutes(k.start)));
      const w = (await loadDay(k.day)).some((b) => b.source_type === "week") ? (await loadDay(k.day)).filter((b) => b.status === "open" && /^(?:work|handyman)$/.test(weekKeyOf(b) ?? "")).map((b) => ({ title: b.title, start: b.start, end: b.end ?? b.start })) : blocksFor(await loadWeek(), k.day).filter((b) => /^(?:work|handyman)$/.test(b.key));
      const job = w.find((b) => minutes(b.end) > minutes(k.start) && minutes(b.start) < minutes(k.end));
      return { text: `Kept: ${G.keepWords(k, today)}, ${k.title.charAt(0).toLowerCase() + k.title.slice(1)}. If a plan lands on it, I'll say so.${on.length ? ` You already have ${on[0].title} at ${ampm(on[0].start!)}.` : ""}${job ? ` ${job.title} runs until ${clock(job.end)} that day.` : ""}`, undo, chips: [{ label: "Undo", act: "undo" }] };
    }
    case "ahead": {
      const U = await import("./headsup"), { factsNow } = await import("./ahead"), f = await factsNow(today, Math.max(30, U.gapDays(today, i.ask.to)));
      const last = f.events?.reduce((m, e) => (e.day > m ? e.day : m), "") || null, r = U.aheadAnswer(i.ask, U.aheadList({ ...f, nowMin: nowMin() }, i.ask.from, i.ask.to), today, last);
      return { text: r.text, chips: i.ask.from <= addDays(today, 30) ? [{ label: "Coming up", act: "open", arg: "ahead" }] : undefined };
    }
    case "askdate": { const d = await dateStore.get(i.id); return { text: d ? sayDate(d, today) : "That one's been taken off." }; }
    case "study": {
      if (!i.mins) { pendingStudy = { title: i.title, due: i.due, at: Date.now() }; return { text: `About how many hours will it take?` }; }
      const { plan, undo } = await makePlan(i.title, i.due, i.mins);
      const line = await planLine(plan.id, today);
      const extra = await roomFor(plan.id, today);
      return { text: `${plan.title}, due ${longDay(plan.due, today)}: ${line}`, undo, chips: [...extra, { label: "Undo", act: "undo" }, { label: "See the plan", act: "open", arg: "study" }] };
    }
    case "blocktime": {
      const { addBlock } = await import("./river");
      const v = await studyView(today), plan = find(i.what, v.plans.map((x) => ({ text: x.title, x }))).filter((h) => h.full)[0]?.it.x;
      let from: number | null = i.to ? resolveTime(i.to, 13 * 60) : null;
      if (from == null) {
        const gaps = (await gapsFor(i.day, today)).map(([a, b]) => [Math.max(a, i.day === today ? nowMin() : 8 * 60), b]).filter(([a, b]) => b - a >= i.mins);
        const g = gaps[0];
        if (!g) return { text: `${cap(dayWord(i.day, today))} doesn't have ${hoursWord(i.mins)} open in one piece. Try another day, or say a time and I'll put it there anyway.` };
        from = Math.ceil(g[0] / 15) * 15; if (from + i.mins > g[1]) from = g[0];
      }
      if (from + i.mins > 24 * 60) return { text: "That would run past midnight. Try another time?" };
      const { undo } = await addBlock({ day: i.day, start: hhmm(from), end: hhmm(from + i.mins), kind: plan ? "head" : "life", icon: plan ? "study" : undefined, title: plan ? `Study · ${plan.title}` : i.what, steps: [], source_type: null, source_id: plan ? `study:${plan.id}` : null });
      return { text: `On your day: ${plan ? plan.title : i.what}, ${longDay(i.day, today)} ${rangeWord(from, from + i.mins)}.`, undo, chips: [{ label: "Undo", act: "undo" }] };
    }
    case "studied": {
      const v = await studyView(today, 0);
      const p = i.what ? find(i.what, v.plans.map((x) => ({ text: x.title, x }))).filter((h) => h.full)[0]?.it.x : (turnFor(v, today)?.p ?? v.plans[0]);
      if (!p) return { text: v.plans.length ? `Which one was that for? ${listWords(v.plans.map((x) => x.title))}.` : "No study plan going right now. Tell me what's due and about how long: “Greek paper due January 9, 6 hours”." };
      const undo = await logStudy(p.id, today, i.mins);
      const now = (await activePlans(today)).find((x) => x.id === p.id);
      return { text: now ? `${cap(hoursWord(i.mins))} toward ${p.title}. ${await planLine(p.id, today)}` : `${cap(hoursWord(i.mins))} toward ${p.title}. That's all the time you planned. Well done.`, undo, chips: [{ label: "Undo", act: "undo" }] };
    }
    case "studyask": {
      const v = await studyView(today);
      if (!v.plans.length) return i.what ? findThing(i.what, "when", today) : { text: "No study plan going right now. Tell me what's due and about how long: “Greek paper due January 9, 6 hours”." };
      if (!i.what) { const x = turnFor(v, today); return x ? { text: `Tonight: ${x.p.title}, evening ${x.t.n} of ${x.t.of}.` } : { text: `Nothing tonight. Next is ${v.plans.find((p) => p.id === v.spread.turns[0]?.plan)?.title ?? v.plans[0].title}, ${v.spread.turns[0] ? longDay(v.spread.turns[0].day, today) : "when you have time"}.` }; }
      const p = find(i.what, v.plans.map((x) => ({ text: x.title, x }))).filter((h) => h.full)[0]?.it.x;
      if (!p) return findThing(i.what, "when", today);
      return { text: `${p.title}, due ${longDay(p.due, today)}: ${hoursWord(doneMins(p)) === "0 minutes" ? "not started" : `${hoursWord(doneMins(p))} done`}, ${hoursWord(leftMins(p))} to go. ${await planLine(p.id, today)}`, chips: await roomFor(p.id, today) };
    }
    case "newlist": {
      const { list, was, undo } = await makeList(i.list);
      const n = list.steps.length, ww = whenWords(list);
      return {
        text: `${was ? `${list.name} is updated` : `${list.name} is a checklist now`}: ${n} ${n === 1 ? "step" : "steps"}. ${list.at === "ask" ? `Say “start ${list.name.toLowerCase()}” any time.` : `It comes up ${/^(Every|Weekdays)/.test(ww) ? ww.charAt(0).toLowerCase() + ww.slice(1) : ww}.`}`,
        undo, chips: [{ label: "Undo", act: "undo" }, { label: "Open it", act: "open", arg: `list:${list.id}` }],
      };
    }
    case "list": return aboutList(i.ask, today);
    case "lasttime": return lastTime(i.what, today);
    case "find": return findThing(i.what, i.ask, today);
    case "billpaid": {
      const b = (await dueBills(today, 25, 40)).filter((x) => x.name === i.bill).sort((a, c) => Math.abs(Date.parse(a.date) - Date.parse(today)) - Math.abs(Date.parse(c.date) - Date.parse(today)))[0];
      if (!b) return { text: `I don't see ${i.bill} due around now.` };
      const on = whenLabel(b.date, today);
      return { text: b.paid ? `Yes. ${b.name} is paid ($${fmt(b.amount)}).` : `Not yet. ${b.name} is $${fmt(b.amount)}, ${b.date < today ? `due ${on}, so it's late` : `due ${on}`}.` };
    }
    case "one": {
      const { oneFor, setOne } = await import("./morning");
      const was = await oneFor(today);
      const hit = matchTasks(i.text, await openTasks(), today)[0];
      await setOne({ day: today, text: i.text, taskId: hit && hit.score >= 0.8 ? hit.t.id : null, done: false });
      return { text: `Today's one thing: ${i.text}.`, undo: async () => { await setOne(was); }, chips: [{ label: "Undo", act: "undo" }] };
    }
    case "task": {
      const r = await addTask(i.text, opts, i.remind);
      if (!i.sure) r.chips = [...(r.chips ?? []), { label: "Ask Claude instead", act: "claude", arg: i.text }];
      return r;
    }
    case "dump": if (i.strong) return { text: "Got it. Sorting it now." }; // Talk opens the dump, already sorting (Dec 14)
      return { text: "That sounds like a few things. Want me to sort them out?", chips: [{ label: "Sort them", act: "dump", arg: i.text }, { label: "Ask Claude", act: "claude", arg: i.text }, { label: "Keep as one task", act: "task", arg: i.text }] };
    case "afford": {
      const v = await moneyView(today, i.q.kind);
      const a = affordAnswer(i.q, v);
      if (a.askFor) pending = { q: a.askFor, at: Date.now() };
      // What it would do on the cards instead, for a want that isn't small (Dec 29): the trade-off in dollars and days, once, no lecture.
      if ((a.verdict === "yes" || a.verdict === "tight") && (i.q.amount ?? 0) >= 100) { const D = await import("./debt"), w = D.instead(await D.cardsNow(), await D.debtPlan(), i.q.amount!, today); if (w) a.text += ` On the cards instead, ${D.money(i.q.amount!)} is ${w}.`; }
      return { text: a.text, chips: a.verdict === "none" ? [{ label: "Ask Claude", act: "claude", arg: `Can we afford ${i.q.what}?` }] : undefined };
    }
    case "money": {
      const m = await moneyNow(today).catch(() => null);
      if (!m) return { text: "I don't have your budget on this phone yet." };
      if (moneyOn() && (i.q.q === "low" || (i.q.q === "left" && m.low?.low))) return { text: moneyAnswer(i.q, m), chips: m.low ? [{ label: "See the days", act: "open", arg: "low" }] : undefined };
      return { text: moneyAnswer(i.q, m), chips: moneyOn() && i.q.q === "left" ? [{ label: "Open Money", act: "open", arg: "money" }] : undefined };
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
  const { add, undo } = await addPlan(p);
  const G = await import("./guard"), over = await G.guardFor(p).catch(() => null); // family, his morning, his day off (Dec 29)
  const when = `${whenLabel(p.day, today)} ${spanWords(p.start!, p.end)}`;
  const parts = [`On your calendar: ${p.title} · ${when}${p.place ? ` at ${p.place}` : ""}.`];
  parts.push(CLOUD ? `Google Calendar gets it ${checkWords(today, nowMin())}.` : "It's on Perch. Sign in (Settings → Sync) and it goes to Google too.");
  if (clash) parts.push(`Heads up: that's during ${clash.title}.`);
  if (p.who && !/^abby|abigail$/i.test(p.who)) parts.push(`I'll remind you to confirm with ${p.who} the day before.`);
  if (over) parts.push(`That's ${G.overWords(over)}. Keep it?`);
  return { text: parts.join(" "), undo, chips: over || clash ? [{ label: "Find another time", act: "retime", arg: add.id }, { label: "Keep both", act: "keepboth" }, { label: "Undo", act: "undo" }] : [{ label: "Undo", act: "undo" }] };
}
/** "Find another time": three open ones near it, one tap each. */
async function retime(id: string, today: string): Promise<Reply> {
  const { addsNow } = await import("./adds"), a = addsNow().find((x) => x.id === id);
  if (!a || a.status !== "pending") return { text: "That one's on Google already. Move it there, or say “cancel” and its name, then tell me the new time." };
  const slots = await (await import("./guard")).otherTimes(a, today, nowMin());
  if (!slots.length) return { text: `I don't see an open ${LONG_WORD.test(a.title) ? "evening" : "time"} in the next week. It stays where it is.` };
  return { text: `When instead, for ${a.title}?`, chips: [...slots.map((s) => ({ label: `${s.day === today ? "Today" : whenLabel(s.day, today)} ${clock(s.start)}`, act: "retimeto" as const, arg: `${id}|${s.day}|${s.start}|${s.end}` })), { label: "Leave it", act: "keepboth" as const }] };
}
const LONG_WORD = /\b(?:dinner|supper|party|date night)\b/i;
async function retimeTo(arg: string, today: string): Promise<Reply> {
  const { addsNow, cancelAdd, addPlan } = await import("./adds"), [id, day, start, end] = arg.split("|"), a = addsNow().find((x) => x.id === id);
  if (!a) return { text: "That plan's been taken off." };
  const back = await cancelAdd(id), { undo } = await addPlan({ title: a.title, day, start, end, place: a.place, who: a.who });
  return { text: `Moved: ${a.title} · ${whenLabel(day, today)} ${spanWords(start, end)}.`, undo: async () => { await undo(); await back(); }, chips: [{ label: "Undo", act: "undo" }] };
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
  "· “Remind me at 5 to salt the walks” buzzes you at 5",
  "· “Done with the gym door” checks it off",
  "· “Remember the PF filter is 20x25x4”, then ask me any time",
  "· “Dad's birthday is March 3” comes up every year",
  "· “Sunday open checklist: unlock the doors, heat on, salt the walks”",
  "· “My hunting license expires December 31” comes back in time",
  "· “What's coming up in the next 30 days?”",
  "· “Greek paper due January 9, about 6 hours” plans your evenings",
  "· “Chris owes me a quote by Friday” comes back up Friday",
  "· “Coffee with Marty Friday 3:30” goes on your calendar",
  "· “When am I free Thursday?”",
  "· “Plan my week”",
  "· “Pray for Sarah's mom: surgery Friday” adds to your prayer list",
  "· “Push study to 8:30” moves a block",
  "· “Skip the gym today”",
  "· “Block off Friday night for Abby”",
  "· “I'm off Friday”",
  "· “What do I have this week?” or “What did I get done?”",
  "· “Move everything to tomorrow”, “Undo that”, “Close the day”",
  "· “What's next?” or “When do I leave?”",
  "· “Paid Chase”",
  "· “I paid $300 on the Visa”, “When will we be debt free?”",
  "Anything else goes to Claude, who answers at the next check.",
].join("\n");

function restLine(b: Block): string {
  const key = weekKeyOf(b);
  if (b.source_type === "workout" || key === "gym") return "Rest counts too.";
  if (key === "study") return "Pick it back up tomorrow.";
  return "";
}

function notFound(what: string, day: string, today: string): Reply {
  return { text: `I don't see ${what} on ${dayWord(day, today) === "today" ? "today's" : dayWord(day, today) + "'s"} day.`, chips: [{ label: "Ask Claude", act: "claude", arg: `${what} ${dayWord(day, today)}` }] };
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
    text: on ? "Workouts are back on gym days. I'll put them on your day." : `Workouts are off.${gone.length ? " I took them off today and tomorrow." : ""} Say “workouts on” any time.`,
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
  return "Nothing planned yet.";
}

/** "10 to do, first Check the meat." (the day's tasks; for today, anything late too). */
async function todoLine(day: string, today: string): Promise<string | null> {
  const list = (await openTasks()).filter((t) => !t.someday && !!t.when && (day === today ? t.when <= today : t.when === day))
    .sort((a, b) => Number(!!b.important) - Number(!!a.important) || (a.time ?? "99").localeCompare(b.time ?? "99") || a.createdAt - b.createdAt || a.order - b.order);
  if (!list.length) return null;
  const names = list.slice(0, 3).map((t) => (t.time ? `${t.title} at ${t12(t.time)}` : t.title));
  return list.length <= 3 ? `to do: ${listWords(names)}.` : `${list.length} to do: ${names.join(", ")} and ${list.length - 3} more.`;
}
/** "What do I have this week?": each day's meetings and how much is on it, the days with something. */
async function weekWords(today: string): Promise<string> {
  const [tasks, all] = await Promise.all([openTasks(), db.calendar.where("day").between(today, addDays(today, 6), true, true).toArray()]);
  const out: string[] = [];
  const kept = await dateStore.all();
  for (let n = 0; n < 7; n++) {
    const d = addDays(today, n);
    const evs = all.filter((e) => e.day === d && e.rsvp !== "declined" && !e.all_day && e.start).sort((a, b) => a.start!.localeCompare(b.start!));
    const due = tasks.filter((t) => !t.someday && (n === 0 ? !!t.when && t.when <= today : t.when === d)).length;
    const parts = evs.slice(0, 3).map((e) => `${shortTime(e.start)} ${e.title}`);
    if (evs.length > 3) parts.push(`${evs.length - 3} more`);
    for (const x of kept) if (nextOf(x, today).day === d) parts.push(nameOf(x));
    if (due) parts.push(`${due} to do`);
    if (parts.length) out.push(`${cap(whenLabel(d, today))}: ${parts.join(", ")}.`);
  }
  return out.length ? out.join("\n") : "Nothing on your calendar or list for the next seven days.";
}
/** "What did I get done?": today, a day, or the last seven days. */
async function doneWords(week: boolean, day: string, today: string): Promise<string> {
  const { wins } = await import("../screens/CloseDay");
  const tasks = await db.tasks.where("status").equals("done").toArray();
  const days = week ? Array.from({ length: 7 }, (_, n) => addDays(today, -n)) : [day > today ? today : day];
  const got: string[] = [];
  const lists = await listStore.all();
  for (const d of days) got.push(...wins(tasks, await loadDay(d), d, lists));
  const when = week ? "in the last seven days" : day === today ? "today" : day === addDays(today, -1) ? "yesterday" : `on ${dayWord(day, today)}`;
  if (!got.length) return week || day !== today ? `Nothing checked off ${when}.` : "Nothing checked off yet today. Say “done with…” and I'll count it.";
  const n = got.length;
  return `${n} ${n === 1 ? "thing" : "things"} ${when}: ${n > 5 ? `${got.slice(0, 5).join(", ")} and ${n - 5} more` : listWords(got)}.`;
}
async function weatherWords(day: string, today: string): Promise<string> {
  const { weather, wxLook, headsUp } = await import("./morning");
  const w = await weather(today).catch(() => null);
  if (!w) return "I can't reach the weather right now.";
  if (day === today) return [`${wxLook(w.code).word} today, high ${w.hi}°, low ${w.lo}°.`, ...headsUp(w, Math.floor(nowMin() / 60)).map((u) => u.text)].join(" ");
  if (day === addDays(today, 1) && w.tomorrow) {
    const t = w.tomorrow;
    return `Tomorrow: ${wxLook(t.code).word.toLowerCase()}, high ${t.hi}°, low ${t.lo}°.${t.snow >= 0.5 ? ` About ${Math.max(1, Math.round(t.snow))} in. of snow.` : t.rain >= 50 ? ` ${t.rain}% chance of rain.` : ""}`;
  }
  return "I can see today and tomorrow's weather, not that far out.";
}

export async function answer(q: string, day: string, today: string): Promise<string> {
  if (q === "next") return nextWords(today);
  if (q === "today" || q === "tomorrow") {
    const blocks = (await loadDay(day)).filter((b) => !b.deleted_at && b.status === "open");
    const list = dayItems(day === today ? blocks.filter((b) => endOf(b) > nowMin()) : blocks);
    const todo = await todoLine(day, today); // his tasks too, not just the blocks (Dec 26)
    if (!list.length) return todo ? `${cap(dayWord(day, today))}: ${todo}` : day === today ? "Nothing else on today. Enjoy it." : `Nothing on ${dayWord(day, today)} yet.`;
    const named = list.length > 4 ? `${list.slice(0, 4).join(", ")}, and ${list.length - 4} more` : listWords(list);
    return `${day === today ? `Still ahead today: ${named}.` : `${cap(dayWord(day, today))}: ${named}.`}${todo ? ` ${cap(todo)}` : ""}`;
  }
  if (q === "week") return weekWords(today);
  if (q === "dates") {
    const all = (await dateStore.all()).map((d) => ({ d, n: nextOf(d, today) })).sort((a, b) => a.n.days - b.n.days);
    if (!all.length) return "No dates yet. Say “dad's birthday is March 3” and I'll bring it up every year.";
    return `Next: ${all.slice(0, 4).map((x) => `${nameOf(x.d)}, ${whenIn(x.n)}`).join("; ")}.${all.length > 4 ? ` And ${all.length - 4} more.` : ""}`;
  }
  if (q === "done" || q === "doneweek") return doneWords(q === "doneweek", day, today);
  if (q === "waiting") {
    const list = (await openTasks()).filter((t) => t.waiting).sort((a, b) => (a.waiting!.followUp ?? "9").localeCompare(b.waiting!.followUp ?? "9"));
    if (!list.length) return "You're not waiting on anyone that I know of.";
    return `${list.length === 1 ? "One thing" : `${list.length} things`}: ${list.slice(0, 5).map((t) => `${t.waiting!.who || "someone"} for ${t.title}${t.waiting!.followUp ? (t.waiting!.followUp <= today ? " (check in now)" : ` (check in ${whenLabel(t.waiting!.followUp, today)})`) : ""}`).join("; ")}.`;
  }
  if (q === "weather") return weatherWords(day, today);
  if (q === "hours") {
    const w = await loadWeek(), from = addDays(today, -((dowOf(today) + 6) % 7)); // this week, Monday to Sunday
    let min = 0; const on: string[] = [];
    for (let n = 0; n < 7; n++) {
      const d = addDays(from, n), laid = (await loadDay(d)).filter((b) => b.status !== "skipped" && weekKeyOf(b) === "work").map((b) => ({ start: b.start, end: b.end }));
      const swapped = (await db.settings.get("swap:" + d))?.value, bs = laid.length || swapped || d < today ? laid : blocksFor(w, d).filter((b) => b.key === "work");
      const m = bs.reduce((a, b) => a + (b.end ? Math.max(0, minutes(b.end) - minutes(b.start)) : 0), 0);
      if (m) { min += m; on.push(WEEKDAY[dowOf(d)].slice(0, 3)); }
    }
    return min ? `${+(min / 60).toFixed(1)} hours this week: ${listWords(on)}.` : "I don't see any work this week.";
  }
  if (q === "clock") return `It's ${ampm(nowHHMM())}.`;
  if (q === "work") {
    const w = await loadWeek();
    for (let n = 0; n < 7; n++) {
      const d = addDays(day, n);
      const real = (await loadDay(d)).filter((b) => b.status !== "skipped" && weekKeyOf(b) === "work").map((b) => ({ start: b.start, end: b.end }));
      const b = real[0] ?? blocksFor(w, d).find((x) => x.key === "work");
      if (b && (d !== today || !b.end || minutes(b.end) > nowMin())) {
        const line = `${d === today ? "Today" : cap(whenLabel(d, today))}: ${t12(b.start)}${b.end ? `–${t12(b.end)}` : ""}.`;
        return n === 0 ? line : `You're off ${dayWord(day, today)}. Next is ${line.charAt(0).toLowerCase() === "t" ? line.charAt(0).toLowerCase() + line.slice(1) : line}`;
      }
      if (day !== today && n === 0) continue;
    }
    return "I don't see work in the next week.";
  }
  if (q === "off") {
    const { restDays } = await import("./days");
    const rest = await restDays();
    for (let n = 0; n < 8; n++) { const d = addDays(today, n); if (rest(d)) return n === 0 ? "Today is your day off." : `${cap(whenLabel(d, today) === "Tomorrow" ? "tomorrow" : WEEKDAY[dowOf(d)])} is your next day off.`; }
    return "I don't see a day off in the next week.";
  }
  if (q === "freeweek") {
    const out: string[] = [];
    for (let n = 0; n < 7 && out.length < 4; n++) {
      const d = addDays(today, n);
      const g = (await gapsFor(d, today)).filter(([a, b]) => b - a >= 60).sort((a, b) => b[1] - b[0] - (a[1] - a[0]))[0];
      if (g) out.push(`${cap(whenLabel(d, today))} ${rangeWord(g[0], g[1])}`);
    }
    return out.length ? `Best openings: ${out.join("; ")}.` : "No open hours this week.";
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
/** "by June 5", "before Friday": a due date, not the day to do it (the dump has read it this way since November). */
const byDue = (t: string) => t.replace(/\b(?:by|before|no later than)\s+(?=(?:mon|tue|wed|thu|fri|sat|sun|tomorrow|next|this|the\s+\d|(?:the\s+)?end of|\d{1,2}\/|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*)/i, "due ");
async function parseTask(raw: string) {
  const text = byDue(raw);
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
  return Math.abs(n) < 300 ? `${mon} ${d}` : `${mon} ${d}, ${y}`; // "Jan 9" said in December needs no year
}

/** His phone will buzz for it, or how to turn that on. */
function buzzLine(): string {
  const p = pushPrefs();
  if (!p.on || p.tasks === false) return " Turn on Buzz in Settings and I'll remind you out loud.";
  return " I'll buzz you then.";
}
/** "Remind me tomorrow…" with no clock time: a sensible one, still ahead of now. */
function reminderTime(day: string, tod: string | null | undefined, today: string): string | null {
  const t = tod === "morning" ? 8 * 60 : tod === "afternoon" ? 13 * 60 : tod === "evening" ? 19 * 60 : 9 * 60;
  if (day !== today || t > nowMin() + 5) return hhmm(t);
  const soon = Math.ceil((nowMin() + 60) / 15) * 15; // it's past that already: in about an hour
  return soon <= 21 * 60 ? hhmm(soon) : null;
}
const todayOf = (d: Date) => dayKey(d);
async function remindTask(text: string, day: string, time: string, today: string, opts: SayOpts, why?: string): Promise<Reply> {
  const H = await import("../head/store");
  const t = await H.createTask({ ...(opts.defaults ?? {}), title: text, when: day, time, someday: false });
  const w = whenLabel(day, today);
  const on = pushPrefs().on && pushPrefs().tasks !== false;
  const at = `${day === today ? "" : `${w === "Tomorrow" ? "tomorrow" : w} `}at ${ampm(time)}`;
  return { text: on ? `I'll buzz you ${at}${why ? `, ${why}` : ""}: ${text}.` : `Added: ${text} · ${day === today ? "" : `${w} `}${ampm(time)}.${buzzLine()}`, undo: async () => { await H.deleteTask(t.id); }, chips: [{ label: "Undo", act: "undo" }], task: true };
}
/** When he's next at work, off work, or home, from his River (today first, then the week ahead). */
async function whenAt(place: "work" | "home" | "off", today: string): Promise<{ day: string; at: string } | null> {
  await fillDays().catch(() => undefined);
  const w = await loadWeek();
  for (let n = 0; n < 7; n++) {
    const day = addDays(today, n);
    const real = (await loadDay(day)).filter((b) => b.status !== "skipped").map((b) => ({ key: weekKeyOf(b), start: b.start, end: b.end }));
    const blocks = real.length ? real : blocksFor(w, day).map((b) => ({ key: b.key, start: b.start, end: b.end ?? null }));
    const b = blocks.find((x) => x.key === (place === "home" ? "family" : "work"));
    const at = b && (place === "off" ? b.end : b.start);
    if (at && (n > 0 || minutes(at) > nowMin())) return { day, at };
  }
  return null;
}

/* ---------- study plans (Dec 26) ---------- */
const longDay = (d: string, today: string) => { const w = whenLabel(d, today); return w === "Tomorrow" || w === "today" ? w.toLowerCase() : /^[A-Z][a-z]{2}$/.test(w) ? WEEKDAY[dowOf(d)] : `${WEEKDAY[dowOf(d)].slice(0, 3)} ${w}`; };
/** "8 evenings, starting tonight. You'd finish Wednesday with 2 to spare." */
async function planLine(id: string, today: string): Promise<string> {
  const v = await studyView(today);
  const mine = v.spread.turns.filter((t) => t.plan === id), short = v.spread.short.get(id) ?? 0, spare = v.spread.spare.get(id) ?? 0;
  const eve = `${mine.length} ${mine.length === 1 ? "evening" : "evenings"}`;
  if (!mine.length) return short ? `There's no Study time left before it's due, and it needs ${hoursWord(short)}.` : "Nothing left to plan.";
  const from = mine[0].day === today ? "starting tonight" : `starting ${longDay(mine[0].day, today)}`;
  if (short) return `${cap(eve)} of Study time before then, and about ${hoursWord(short)} won't fit.`;
  const others = v.plans.length > 1 && spare > 0;
  return `${cap(eve)}, ${mine.length === 1 ? from.replace("starting ", "") : from}.${mine.length > 1 ? ` You'd finish ${longDay(mine.at(-1)!.day, today)}${others ? "" : spare > 0 ? ` with ${spare} to spare` : ", just in time"}.` : ""}`;
}
/** When it won't fit: up to two open stretches before it's due (his day off first), one tap each. */
async function roomFor(id: string, today: string): Promise<Chip[]> {
  const v = await studyView(today), short = v.spread.short.get(id) ?? 0, p = v.plans.find((x) => x.id === id);
  if (!p || short <= 0) return [];
  const { restDays } = await import("./days");
  const rest = await restDays();
  const out: { day: string; start: number; mins: number; off: boolean }[] = [];
  for (let d = today, n = 0; d < p.due && n < 14; d = addDays(d, 1), n++) {
    const off = rest(d);
    let gaps = await gapsFor(d, today);
    // A "Day off" fills the day on the River, but it's his to use.
    if (off) { const from = Math.max(9 * 60, d === today ? nowMin() + 15 : 0), busy = (await loadDay(d)).filter((b) => b.status === "open" && weekKeyOf(b) !== "dayoff" && b.kind !== "life"); const to = Math.min(17 * 60, ...busy.map((b) => startMin(b)).filter((s) => s > from)); if (to - from >= 60) gaps = [[from, to]]; }
    const g = gaps.filter(([a, b]) => b - a >= 60 && a >= 8 * 60).sort((a, b) => b[1] - b[0] - (a[1] - a[0]))[0];
    if (g) out.push({ day: d, start: Math.ceil(g[0] / 30) * 30, mins: Math.min(120, g[1] - Math.ceil(g[0] / 30) * 30, Math.max(60, Math.ceil(short / 30) * 30)), off });
  }
  return out.filter((x) => x.mins >= 60).sort((a, b) => Number(b.off) - Number(a.off) || b.mins - a.mins || a.day.localeCompare(b.day)).slice(0, 2)
    .map((x) => ({ label: `${hoursWord(x.mins)} ${x.day === today ? "today" : whenLabel(x.day, today) === "Tomorrow" ? "tomorrow" : WEEKDAY[dowOf(x.day)]} at ${t12(hhmm(x.start)).replace(":00", "")}`, act: "extra", arg: `${id}|${x.day}|${hhmm(x.start)}|${x.mins}` }));
}

/* ---------- his checklists (Dec 26) ---------- */
async function aboutList(a: import("./lists").ListAsk, today: string): Promise<Reply> {
  const l = listNamed(a.name, await listStore.all());
  if (!l) return { text: "I don't see that checklist." };
  const openIt = { label: "Open it", act: "open" as const, arg: `list:${l.id}` };
  if (a.do === "open") return { text: `${l.name}. ${l.steps.length} ${l.steps.length === 1 ? "step" : "steps"}.`, chips: [openIt] };
  if (a.do === "left") {
    const on = ticked(l, today), left = l.steps.filter((s) => !on.has(s.id));
    return { text: left.length ? `${left.length} left on ${l.name}: ${left.length > 5 ? `${left.slice(0, 5).map((s) => s.text).join(", ")} and ${left.length - 5} more` : listWords(left.map((s) => s.text))}.` : `${l.name} is done for today.`, chips: left.length ? [openIt] : undefined };
  }
  if (a.do === "add") {
    if (l.steps.some((s) => s.text.toLowerCase() === a.step.toLowerCase())) return { text: `${a.step} is already on ${l.name}.` };
    const undo = await listStore.save({ ...l, steps: [...l.steps, ...stepsFrom(a.step)] });
    return { text: `Added to ${l.name}: ${a.step}.`, undo, chips: [{ label: "Undo", act: "undo" }] };
  }
  const hit = find(a.step, l.steps).filter((h) => h.full)[0]?.it;
  if (!hit) return { text: `I don't see “${a.step}” on ${l.name}.`, chips: [openIt] };
  const undo = await listStore.save({ ...l, steps: l.steps.filter((s) => s.id !== hit.id) });
  return { text: `Off ${l.name}: ${hit.text}.`, undo, chips: [{ label: "Undo", act: "undo" }] };
}

/* ---------- what he told Perch (Dec 26) ---------- */
const sentence = (t: string) => `${t}${/[.!?]$/.test(t) ? "" : "."}`;
async function recall(q: string, about: boolean, today: string): Promise<Reply> {
  const facts = await factStore.all();
  const hits = find(q, facts).filter((h) => about || h.full);
  if (!hits.length) return { text: "You haven't told me that yet. Say “remember…” with it and I'll have it next time.", chips: [{ label: "Ask Claude", act: "claude", arg: q }] };
  if (hits.length === 1) {
    const f = hits[0].it, old = Date.parse(today) - Date.parse(f.added) > 60 * 864e5;
    return { pics: f.photos?.length ? f.photos.slice(0, 3) : undefined, text: `${f.text === "Photo" ? "Here's the photo." : sentence(mirror(f.text))}${old ? ` (You told me ${whenLabel(f.added, today)}.)` : ""}` };
  }
  const top = hits.slice(0, 5), pics = top.flatMap((h) => h.it.photos?.slice(0, 1) ?? []);
  return { pics: pics.length ? pics.slice(0, 3) : undefined, text: `${top.map((h) => sentence(mirror(h.it.text))).join("\n")}${hits.length > 5 ? `\nAnd ${hits.length - 5} more.` : ""}`, chips: hits.length > 5 ? [{ label: "What I remember", act: "open", arg: "remembered" }] : undefined };
}
/** "When did I last change the filters?": what he checked off, and what he told Perch. */
async function lastTime(what: string, today: string): Promise<Reply> {
  const done = (await db.tasks.where("status").equals("done").toArray()).filter((t) => t.doneAt).map((t) => ({ text: t.title, at: t.doneAt!, day: dayKey(new Date(t.doneAt!)) }));
  const told = (await factStore.all()).map((f) => ({ text: f.text, at: f.at, day: null as string | null }));
  const hit = [...find(what, done), ...find(what, told)].filter((h) => h.full).sort((a, b) => b.it.at - a.it.at)[0];
  if (!hit) return { text: `I don't have that one. Check it off here next time, or say “remember I ${what} today”.`, chips: [{ label: "Ask Claude", act: "claude", arg: `When did I last ${what}?` }] };
  if (!hit.it.day) return { text: sentence(mirror(hit.it.text)) };
  const days = Math.round((Date.parse(today) - Date.parse(hit.it.day)) / 864e5);
  const ago = days === 0 ? "today" : days === 1 ? "yesterday" : days < 14 ? `${days} days ago` : days < 60 ? `${Math.round(days / 7)} weeks ago` : `${Math.round(days / 30)} months ago`;
  return { text: `${cap(ago)}${days > 1 ? `, ${whenLabel(hit.it.day, today)}` : ""}: you checked off “${hit.it.text}”.` };
}

/** "When is the paper due?", "where's the staff meeting?", "is the gym door done?": his calendar, then his tasks. */
async function findThing(what: string, askFor: "when" | "where" | "done", today: string): Promise<Reply> {
  const evs = (await db.calendar.where("day").between(today, addDays(today, 60), true, true).toArray()).filter((e) => e.rsvp !== "declined")
    .filter((e) => e.day !== today || e.all_day || !e.end || minutes(e.end) > nowMin()).sort((a, b) => a.day.localeCompare(b.day) || (a.start ?? "").localeCompare(b.start ?? ""));
  const say = (e: (typeof evs)[number]) => `${e.title}: ${whenLabel(e.day, today)}${e.start && !e.all_day ? ` at ${ampm(e.start)}` : ""}${e.location ? `, ${e.location}` : ""}.`;
  const toAsk: Reply["chips"] = [{ label: "Ask Claude", act: "claude", arg: askFor === "when" ? `When is ${what || "my next meeting"}?` : askFor === "where" ? `Where is ${what}?` : `Is ${what} done?` }];
  if (!what) { const e = evs.find((x) => !x.all_day && x.start); return e ? { text: cap(say(e)) } : { text: "Nothing on your calendar that I can see.", chips: toAsk }; }
  const best = <T extends { text: string }>(xs: T[]) => find(what, xs).filter((h) => h.full)[0]?.it;
  const all = await db.tasks.toArray();
  if (askFor === "done") {
    const o = best(all.filter((t) => t.status === "open" && !t.grocery).map((t) => ({ text: t.title, t })))?.t;
    if (o) return { text: `Not yet. ${o.title}${o.when ? ` is on ${whenLabel(o.when, today)}` : " is still open"}.`, chips: [{ label: "It's done", act: "done", arg: o.id }] };
    const d = best(all.filter((t) => t.status === "done" && t.doneAt).map((t) => ({ text: t.title, at: t.doneAt!, t })))?.t;
    if (d) return { text: `Yes. You checked off ${d.title} ${whenLabel(dayKey(new Date(d.doneAt!)), today)}.` };
    return { text: "I don't see that on your list.", chips: toAsk };
  }
  const e = best(evs.map((x) => ({ text: `${x.title} ${x.location ?? ""}`, x })))?.x;
  if (e) return { text: askFor === "where" && !e.location ? `${say(e)} No place on it.` : say(e) };
  const t = best(all.filter((x) => x.status === "open" && (x.due || x.when)).map((x) => ({ text: x.title, x })))?.x;
  if (t) return { text: `${t.title}: ${[t.when ? `${whenLabel(t.when, today)}${t.time ? ` at ${ampm(t.time)}` : ""}` : null, t.due ? `due ${whenLabel(t.due, today)}` : null].filter(Boolean).join(", ")}.` };
  const f = find(what, await factStore.all()).filter((h) => h.full)[0];
  if (f) return { text: sentence(mirror(f.it.text)) };
  return { ...(await toClaude(askFor === "when" ? `When is ${what}?` : `Where is ${what}?`)), chips: [{ label: "Make it a task instead", act: "task", arg: what }] };
}

/* ---------- "done with…" (Dec 26) ---------- */
const openTasks = async () => (await db.tasks.where("status").equals("open").toArray()).filter((t) => !t.grocery);
const SMALL = new Set("a an the my our to for of on in at with and or it is up out off some this that from by i we me".split(" "));
const stem = (w: string) => w.replace(/'s$/, "").replace(/(?:ing|ed|es|s)$/, "") || w;
const keyWords = (t: string) => [...new Set(t.toLowerCase().replace(/[^a-z0-9' ]+/g, " ").split(/\s+/).filter((w) => w && !SMALL.has(w)).map(stem))];
/** The open tasks he might mean, best first: how much of what he said is in the title; today's ones win a tie. */
export function matchTasks(what: string, tasks: Task[], today: string): { t: Task; score: number }[] {
  const said = keyWords(what);
  if (!said.length) return [];
  return tasks.map((t) => {
    const title = keyWords(t.title);
    const hit = said.filter((w) => title.some((x) => x === w || (w.length >= 4 && x.startsWith(w)) || (x.length >= 4 && w.startsWith(x)))).length;
    return { t, score: hit / said.length, extra: title.length - hit, now: !!t.when && t.when <= today };
  }).filter((x) => x.score >= 0.6).sort((a, b) => b.score - a.score || Number(b.now) - Number(a.now) || a.extra - b.extra || a.t.createdAt - b.t.createdAt || a.t.order - b.t.order);
}
async function finishTask(id: string): Promise<Reply> {
  const H = await import("../head/store");
  const t = await db.tasks.get(id);
  if (!t || t.status !== "open") return { text: "That one's already done." };
  const { oneFor, setOne } = await import("./morning");
  const { markDay } = await import("./days");
  const undo = await H.completeTask(id);
  const today = todayKey(), one = await oneFor(today);
  const wasOne = !!one && !one.done && one.taskId === id;
  if (wasOne) { await setOne({ ...one!, done: true }); await markDay(today, { one: true }); }
  return {
    text: wasOne ? `Done: ${t.title}. That was your one thing. Well done.` : `Done: ${t.title}.`,
    undo: async () => { await undo(); if (wasOne) { await setOne(one); await markDay(today, { one: false }); } },
    chips: [{ label: "Undo", act: "undo" }],
  };
}
async function checkOff(what: string, win: string, today: string, ago = 0): Promise<Reply> {
  const { oneFor, setOne } = await import("./morning");
  const hits = matchTasks(what, await openTasks(), today);
  // Today's one thing, when it isn't a task of its own.
  const one = await oneFor(today);
  if (one && !one.done && !one.taskId && matchTasks(what, [{ title: one.text } as Task], today)[0]?.score >= 0.99) {
    const { markDay } = await import("./days");
    await setOne({ ...one, done: true }); await markDay(today, { one: true });
    return { text: `Done: ${one.text}. That was your one thing. Well done.`, undo: async () => { await setOne(one); await markDay(today, { one: false }); }, chips: [{ label: "Undo", act: "undo" }] };
  }
  if (hits.length) {
    const top = hits.filter((h) => h.score === hits[0].score && (!!h.t.when && h.t.when <= today) === (!!hits[0].t.when && hits[0].t.when <= today));
    const same = top.filter((h) => keyWords(h.t.title).length === keyWords(what).length); // said in full: that one
    if (top.length === 1 || same.length === 1) return finishTask((same.length === 1 ? same[0] : top[0]).t.id);
    return { text: "Which one?", chips: top.slice(0, 4).map((h) => ({ label: h.t.title, act: "done" as const, arg: h.t.id })) };
  }
  // A block on today's River: "done with study".
  const b = aliasOf(what.toLowerCase()) ? await findBlock(today, what.toLowerCase()) : null;
  if (b && b.status === "open" && b.source_type !== "workout") {
    const { completeBlock } = await import("./river");
    const undo = await completeBlock(b.id);
    return { text: `${b.title} is done.`, undo, chips: [{ label: "Undo", act: "undo" }] };
  }
  // Not on the list: it still counts tonight.
  const H = await import("../head/store");
  const t = await H.createTask({ title: win, when: today });
  await H.completeTask(t.id);
  if (ago) { await db.tasks.update(t.id, { doneAt: Date.now() - ago * 864e5 }); return { text: `Noted: ${win}, yesterday.`, undo: async () => { await H.deleteTask(t.id); }, chips: [{ label: "Undo", act: "undo" }] }; }
  return { text: `That wasn't on your list, so I added it to today's wins: ${win}.`, undo: async () => { await H.deleteTask(t.id); }, chips: [{ label: "Undo", act: "undo" }] };
}

async function addTask(text: string, opts: SayOpts, remind = false): Promise<Reply> {
  const H = await import("../head/store");
  const p = await parseTask(text);
  const title = (p.title || text).trim();
  const f: Partial<Task> = { ...(opts.defaults ?? {}), ...p.fields, title: title.charAt(0).toUpperCase() + title.slice(1) };
  if (p.fields.projectId) delete f.areaId;
  if (p.fields.when) delete f.someday;
  const today = todayKey();
  // A due date is not today's job (Dec 29: "elk tag application due June 5" landed on today). Perch brings it up as it gets close.
  if (p.fields.due && !p.fields.when && p.fields.due > today) delete f.when;
  // "Every morning at 5", said at noon: the first one is tomorrow's.
  if (f.repeat && f.when === today && f.time && minutes(f.time) <= nowMin()) { const C = await import("../head/core/clearhead.js"); f.when = C.occurrencesBetween(f.repeat, today, addDays(today, 400), 1)[0] ?? f.when; }
  // "Remind me tomorrow to…" with no clock time still buzzes: morning 8:00, evening 7:00, else 9:00.
  if (remind && f.when && !f.time) { const at = reminderTime(f.when, f.tod, today); if (at) f.time = at; }
  const t = await H.createTask(f);
  const day = f.when ? whenLabel(f.when, today) : null;
  const when = day && f.time ? `${day} ${ampm(f.time)}` : day;
  const shown = f.title!.length > 48 ? f.title!.slice(0, 46).replace(/\s+\S*$/, "") + "…" : f.title; // a long line: the start is enough to know it
  const U = await import("./headsup"), due = f.due && !f.when ? ` · ${U.dueWords(f.due, today)}` : "";
  const every = f.repeat ? ` · ${(await import("../head/core/clearhead.js")).describeRule(f.repeat).toLowerCase()}` : "";
  return { text: `Added: ${shown}${when ? ` · ${when}` : ""}${due}${every}.${f.when && f.time ? buzzLine() : due ? ` ${U.promise(f.due!, today)}`.trimEnd() : ""}`, undo: async () => { await H.deleteTask(t.id); }, chips: [{ label: "Undo", act: "undo" }, ...(f.due && !f.when && SCHOOL.test(f.title!) && f.due > today && f.title!.length < 60 ? [{ label: "Plan study time", act: "study" as const, arg: `${f.title}|${f.due}` }] : [])], task: true };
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
