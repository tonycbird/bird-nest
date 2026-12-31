/* What the everyday phrases do (everyday.ts, Dec 29). Short answers, one Undo, and nothing of his on Google is touched. When
   there's nothing that matches ("I got a haircut" isn't on the grocery list), null: the caller reads it the way it did before. */
import { db } from "./db";
import * as H from "../head/store";
import type { Task } from "../head/types";
import type { DumpItem } from "../head/dump-sort";
import type { Intent } from "./talk-words";
import { dayWord } from "./talk-words";
import { cardOf, clockWord, listWords, matchTasks, nextWords, sayDay, taskCard, whenLabel, type Card, type Chip, type Reply } from "./talk";
import { addDays, minutes, nowHHMM } from "./time";
import { loadDay, skipBlock, updateBlock, type RiverBlock } from "./river";
import type { Clock } from "./when";
import { endOf, startMin } from "./coach";
import { WEEKDAY, blocksFor, dowOf, kindOf, loadWeek, realFor, swapDay, weekKeyOf } from "./week";
import { find } from "./remember";
import { dueBills } from "./budget";
import { dateStore, nameOf, nextOf } from "./dates";
import { moneyOn, focusNow, groceryOn } from "./focus";

type Undo = () => Promise<void>;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const undoChip: Chip = { label: "Undo", act: "undo" };
const nowMin = () => minutes(nowHHMM());
const openAll = async (): Promise<Task[]> => db.tasks.where("status").equals("open").toArray();
const gap = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const all = (us: Undo[]): Undo => async () => { for (const u of [...us].reverse()) await u(); };
const thingsWord = (n: number) => `${n} ${n === 1 ? "thing" : "things"}`;

/* ---------- what's late ---------- */
export async function late(today: string): Promise<Reply> {
  const tasks = (await openAll()).filter((t) => !t.grocery && !t.someday);
  const due = tasks.filter((t) => t.due && t.due < today).sort((a, b) => a.due!.localeCompare(b.due!));
  const slid = tasks.filter((t) => !(t.due && t.due < today) && t.when && t.when < today).sort((a, b) => a.when!.localeCompare(b.when!));
  const bills = moneyOn() || focusNow().bills ? (await dueBills(today, 0, 40).catch(() => [])).filter((b) => !b.paid && b.date < today) : [];
  const from = (d: string) => (d === addDays(today, -1) ? "yesterday" : gap(d, today) < 7 ? WEEKDAY[dowOf(d)] : whenLabel(d, today));
  const n = due.length + slid.length + bills.length;
  if (!n) {
    const left = tasks.filter((t) => t.when === today).length;
    return { text: `Nothing's late. You're caught up.${left ? ` ${left} still to do today.` : ""}` };
  }
  const rows: { words: string; card: Card }[] = [
    ...bills.map((b) => ({ words: `${b.name}, due ${from(b.date)}`, card: { title: b.name, day: b.date, kind: "task" as const, time: `Was due ${from(b.date)}` } })),
    ...due.map((t) => ({ words: `${t.title}, due ${from(t.due!)}`, card: taskCard(t.id, t.title, t.due, `Was due ${from(t.due!)}`) })),
    ...slid.map((t) => ({ words: `${t.title}, from ${from(t.when!)}`, card: taskCard(t.id, t.title, t.when, `From ${from(t.when!)}`) })),
  ];
  const more = n - 5;
  return { text: `${n} late: ${rows.slice(0, 5).map((r) => r.words).join("; ")}${more > 0 ? `; and ${more} more` : ""}.`, cards: rows.slice(0, 5).map((r) => r.card), note: more > 0 ? `And ${more} more.` : "", chips: slid.length ? [{ label: slid.length === 1 ? "Move it to tomorrow" : "Move them to tomorrow", act: "cleardo", arg: `late||${addDays(today, 1)}` }] : undefined };
}

/* ---------- a stretch of days ---------- */
/** One line a day: his plans, then how much there is to do. Every day of it, so a clear one says so. */
export async function daysWords(from: string, n: number, today: string): Promise<string> {
  const [tasks, evs, kept] = await Promise.all([openAll(), db.calendar.where("day").between(from, addDays(from, n - 1), true, true).toArray(), dateStore.all()]);
  const w = await loadWeek(), out: string[] = [];
  for (let k = 0; k < n; k++) {
    const d = addDays(from, k), late = (e: { end?: string | null }) => d !== today || !e.end || minutes(e.end) > nowMin();
    const on = evs.filter((e) => e.day === d && e.rsvp !== "declined").sort((a, b) => Number(!!b.all_day) - Number(!!a.all_day) || (a.start ?? "").localeCompare(b.start ?? ""));
    const parts = [...kept.filter((x) => nextOf(x, today).day === d).map(nameOf), ...on.filter((e) => e.all_day || !e.start).map((e) => e.title), ...on.filter((e) => !e.all_day && e.start && late(e)).map((e) => `${e.title} at ${clockWord(e.start!)}`)];
    const laid = (await loadDay(d)).filter((b) => !b.deleted_at && b.status !== "skipped"), work = laid.some((b) => b.source_type === "week") ? laid.filter((b) => ["work", "handyman"].includes(weekKeyOf(b) ?? "")).map((b) => ({ title: b.title, start: b.start, end: b.end })) : blocksFor(w, d).filter((b) => ["work", "handyman"].includes(b.key)).map((b) => ({ title: b.title, start: b.start, end: b.end as string | null }));
    if (work[0] && (d !== today || !work[0].end || minutes(work[0].end) > nowMin())) parts.unshift(`${work[0].title} ${short(work[0].start)}${work[0].end ? `–${short(work[0].end)}` : ""}`);
    const todo = tasks.filter((t) => !t.grocery && !t.someday && (d === today ? !!t.when && t.when <= today : t.when === d)).length;
    const shown = parts.slice(0, 4), more = parts.length - shown.length;
    out.push(`${d === today ? "Today" : WEEKDAY[dowOf(d)]}: ${shown.length ? `${shown.join(", ")}${more > 0 ? `, and ${more} more` : ""}` : "wide open"}${todo ? `. ${todo} to do` : ""}.`);
  }
  return out.join("\n");
}
const short = (t: string) => { const m = minutes(t); return `${((Math.floor(m / 60) + 11) % 12) + 1}${m % 60 ? `:${String(m % 60).padStart(2, "0")}` : ""}`; };

/* ---------- how a day starts ---------- */
export async function starts(day: string, today: string): Promise<string> {
  const when = cap(dayWord(day, today));
  const laid = (await loadDay(day)).filter((b) => !b.deleted_at && b.status !== "skipped" && !b.loose);
  const week = laid.some((b) => b.source_type === "week") ? [] : realFor(await loadWeek(), day).filter((b) => !b.loose).map((b) => ({ title: b.title, start: b.start }));
  const plan = (await db.calendar.where("day").equals(day).toArray()).filter((e) => e.rsvp !== "declined" && !e.all_day && e.start).sort((a, b) => a.start!.localeCompare(b.start!))[0];
  const first = [...laid.map((b) => ({ title: b.title, start: b.start })), ...week, ...(plan ? [{ title: plan.title, start: plan.start! }] : [])].sort((a, b) => a.start.localeCompare(b.start))[0];
  if (!first) return `Nothing planned ${dayWord(day, today)} yet.`;
  return `${when} starts at ${clockWord(first.start)} with ${first.title}.${plan && plan.start !== first.start ? ` First plan: ${plan.title} at ${clockWord(plan.start!)}.` : plan ? "" : " No plans on your calendar."}`;
}

/* ---------- how long until ---------- */
const lengthWord = (m: number) => (m < 60 ? `${m} ${m === 1 ? "minute" : "minutes"}` : `${Math.floor(m / 60)} ${m < 120 ? "hour" : "hours"}${m % 60 ? ` ${m % 60} min` : ""}`);
export async function until(what: string, today: string): Promise<Reply | null> {
  const now = nowMin(), inDays = (d: string) => { const n = gap(today, d); return n === 0 ? "today" : n === 1 ? "tomorrow" : n < 21 ? `in ${n} days` : n < 70 ? `in ${n} days, about ${Math.round(n / 7)} weeks` : `in ${n} days`; };
  const evs = (await db.calendar.where("day").between(today, addDays(today, 370), true, true).toArray()).filter((e) => e.rsvp !== "declined" && (e.day > today || e.all_day || !e.start || minutes(e.start) > now)).sort((a, b) => a.day.localeCompare(b.day) || (a.start ?? "").localeCompare(b.start ?? ""));
  const say = (title: string, day: string, start?: string | null): Reply => ({ text: day === today && start ? `${title} is at ${clockWord(start)}, in ${lengthWord(minutes(start) - now)}.` : `${title}: ${inDays(day)}, ${day === today || day === addDays(today, 1) ? "" : `${sayDay(day)}`}${start ? `${gap(today, day) > 1 ? " " : ""}at ${clockWord(start)}` : ""}.`.replace(/, (?=\.)/, "") });
  if (!what) { const e = evs.find((x) => !x.all_day && x.start); return e ? say(e.title, e.day, e.start) : { text: "Nothing on your calendar that I can see." }; }
  // A part of his day: "before work", "until the gym"
  const block = (await loadDay(today)).filter((b: RiverBlock) => !b.deleted_at && b.status === "open" && startMin(b) > now).sort((a, b) => startMin(a) - startMin(b)).find((b) => weekKeyOf(b) === what || b.title.toLowerCase() === what || (what === "gym" && b.source_type === "workout") || (/^(?:bed|bedtime|sleep)$/.test(what) && weekKeyOf(b) === "wind"));
  if (block) return { text: `${block.title} is at ${clockWord(block.start)}, in ${lengthWord(startMin(block) - now)}.` };
  if (/^(?:work|shift|the end of (?:work|the day)|i(?:'m| am) off|off work|quitting time)$/.test(what)) { const b = (await loadDay(today)).find((x) => !x.deleted_at && x.status === "open" && ["work", "handyman"].includes(weekKeyOf(x) ?? "") && startMin(x) <= now && endOf(x) > now); if (b) return { text: `${b.title} ends at ${clockWord(b.end!)}, in ${lengthWord(endOf(b) - now)}.` }; }
  const e = find(what, evs.map((x) => ({ text: `${x.title} ${x.location ?? ""}`, x }))).filter((h) => h.full)[0]?.it.x;
  if (e) return say(e.title, e.day, e.all_day ? null : e.start);
  const kd = find(what, (await dateStore.all()).map((d) => ({ text: nameOf(d), d }))).filter((h) => h.full)[0]?.it.d;
  if (kd) return say(nameOf(kd), nextOf(kd, today).day);
  const t = find(what, (await openAll()).filter((x) => x.due || x.when).map((x) => ({ text: x.title, x }))).filter((h) => h.full)[0]?.it.x;
  if (t) { const d = t.due ?? t.when!; return { text: d < today ? `${t.title} was ${t.due ? "due" : "for"} ${whenLabel(d, today)}.` : `${t.title} is ${t.due ? "due" : ""} ${inDays(d)}${gap(today, d) > 1 ? `, ${sayDay(d)}` : ""}.`.replace(/\s+/g, " ") }; }
  const { holidayOn } = await import("./holidays"), hol = holidayOn(what, today); if (hol) return say(cap(what), hol);
  const { dayIn } = await import("./when"), day = dayIn(what, today); if (day && day.a <= 3 && day.b >= what.length - 1) return { text: day.day === today ? "That's today." : `${cap(inDays(day.day))}. It's a ${WEEKDAY[dowOf(day.day)]}.` };
  return null;
}

/* ---------- days off, one or several ---------- */
export async function offDays(from: string, to: string, today: string): Promise<Reply> {
  const us: Undo[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) us.push(await swapDay(d, "off"));
  return { text: `${cap(dayWord(from, today))} through ${gap(today, to) < 7 ? WEEKDAY[dowOf(to)] : whenLabel(to, today)} are days off now. Your plans stay.`, undo: all(us), chips: [undoChip] };
}

/* ---------- his hours, when they change ---------- */
const hm = (n: number) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
/** "I work 10 to 6 Saturday", "until 8 tomorrow": Work moves, the drives go with it, and what the new hours land on steps aside. Only his usual-week blocks; plans stay. */
export async function shift(day: string, from: Clock | null, to: Clock | null, today: string): Promise<Reply> {
  const us: Undo[] = [], load = async () => (await loadDay(day)).filter((b) => !b.deleted_at && b.source_type === "week" && b.status === "open");
  if (day < today) return { text: "That day's behind us." };
  await (await import("./autofill")).dayReady(day).catch(() => undefined);
  let bs = await load(); if (!bs.some((b) => weekKeyOf(b) === "work")) { us.push(await swapDay(day, "work")); bs = await load(); }
  const work = bs.find((b) => weekKeyOf(b) === "work"); if (!work) { await all(us)(); return { text: `I don't see work ${dayWord(day, today)}.` }; }
  const was = [startMin(work), endOf(work)], near = (c: Clock, at: number) => { const n = (c.h % 12) * 60 + c.m; return c.h > 12 ? c.h * 60 + c.m : c.ap ? n + (c.ap === "pm" ? 720 : 0) : Math.abs(n - at) <= Math.abs(n + 720 - at) ? n : n + 720; };
  const a = from ? near(from, was[0]) : was[0]; let z = to ? near(to, Math.max(was[1], a + 240)) : from && a + 60 > was[1] ? a + (was[1] - was[0]) : was[1];
  if (z <= a) z = (z % 720) + 720 > a ? (z % 720) + 720 : a + 480; z = Math.min(z, 1439);
  if (a === was[0] && z === was[1] && !us.length) return { text: `That's already your ${WEEKDAY[dowOf(day)]}: ${short(hm(a))} to ${short(hm(z))}.` };
  const put = async (b: RiverBlock, s: number, e: number) => us.push(await updateBlock(b.id, { title: b.title, start: hm(Math.max(0, s)), end: hm(Math.min(1439, e)), kind: b.kind, icon: b.icon, steps: b.steps.map((x) => ({ label: x.label, value: x.value, done: !!x.done_at })) }));
  await put(work, a, z);
  const inn = bs.find((b) => weekKeyOf(b) === "drive-in"), home = bs.find((b) => weekKeyOf(b) === "drive-home"), len = (b: RiverBlock) => endOf(b) - startMin(b);
  const lo = inn ? a - len(inn) : a, hi = home ? z + len(home) : z; if (inn) await put(inn, lo, a); if (home) await put(home, z, hi);
  const off: string[] = [], fam = bs.find((b) => weekKeyOf(b) === "family");
  if (fam && startMin(fam) !== hi + 10 && hi + 10 < endOf(fam) && (hi > startMin(fam) || startMin(fam) - hi > 15)) await put(fam, hi + 10, endOf(fam));
  for (const b of bs) { const k = weekKeyOf(b); if (["work", "drive-in", "drive-home"].includes(k ?? "")) continue; const now = (await loadDay(day)).find((x) => x.id === b.id)!; if (startMin(now) < hi && endOf(now) > lo) { us.push(await skipBlock(b.id)); off.push(b.title.split(" · ")[0]); } }
  return { text: `${cap(dayWord(day, today))}: work ${short(hm(a))} to ${short(hm(z))}.${off.length ? ` ${listWords(off)} ${off.length === 1 ? "is" : "are"} off that day.` : ""}`, undo: all(us), chips: [undoChip] };
}
/** "Swap Friday and Saturday": each day gets the other's kind. */
export async function swapTwo(x: string, y: string, today: string): Promise<Reply> {
  const w = await loadWeek(), kind = async (d: string) => { const k = await kindOf(d); if (k !== "usual") return k; const b = blocksFor(w, d); return b.some((q) => q.key === "work") ? "work" as const : b.some((q) => q.key === "handyman") ? "handyman" as const : "off" as const; };
  const a = await kind(x), b = await kind(y), W = { off: "a day off", work: "a work day", handyman: "a handyman day", usual: "as usual" };
  if (a === b) return { text: `They're both ${W[a].replace(/^a /, "")}s already.` };
  const u1 = await swapDay(x, b), u2 = await swapDay(y, a);
  return { text: `${cap(dayWord(x, today))} is ${W[b]} now, and ${dayWord(y, today)} is ${W[a]}.`, undo: async () => { await u2(); await u1(); }, chips: [undoChip] };
}

/* ---------- the grocery list ---------- */
const BUY = /^(?:buy|get|pick up|grab)\s+/i;
/** What's on it. With the list put away in Settings, his "Buy milk" tasks are the list. */
const groceries = async () => { const o = (await openAll()).sort((a, b) => a.createdAt - b.createdAt || a.order - b.order); return o.filter((t) => t.grocery || (!groceryOn() && BUY.test(t.title) && t.title.split(" ").length <= 5)); };
const bare = (t: Task) => (t.grocery ? t.title : cap(t.title.replace(BUY, "")));
export async function groc(i: Extract<Intent, { k: "groc" }>): Promise<Reply | null> {
  const on = await groceries(), hit = (x: string) => on.filter((t) => matchTasks(x, [{ ...t, title: bare(t) }], "9999-12-31").some((h) => h.score >= 0.99));
  if (i.do === "show") {
    if (!on.length) return { text: "Nothing on the grocery list." };
    const names = on.map((t) => bare(t).toLowerCase());
    return { text: `${on.length} on the list: ${names.length > 14 ? `${names.slice(0, 14).join(", ")}, and ${names.length - 14} more` : listWords(names)}.` };
  }
  if (i.do === "clear") {
    if (!on.length) return { text: "The grocery list is already empty." };
    const us: Undo[] = []; for (const t of on) us.push(await H.completeTask(t.id));
    return { text: `The grocery list is clear. ${thingsWord(on.length)} checked off.`, undo: all(us), chips: [undoChip] };
  }
  const got = i.items.map((x) => ({ x, t: hit(x) })), found = [...new Set(got.flatMap((g) => g.t))], lost = got.filter((g) => !g.t.length).map((g) => g.x);
  if (!found.length) return i.do === "got" ? null : /\blist\b/i.test(i.raw) ? { text: `${cap(listWords(i.items))} ${i.items.length === 1 ? "isn't" : "aren't"} on the grocery list.` } : null;
  if (i.do === "got" && lost.length) return null; // "I got milk and a haircut": not just the list
  const us: Undo[] = []; for (const t of found) us.push(i.do === "got" ? await H.completeTask(t.id) : await H.deleteTask(t.id));
  const names = listWords(found.map((t) => bare(t).toLowerCase()));
  return { text: i.do === "got" ? `Checked off: ${names}.` : `Off the list: ${names}.`, undo: all(us), chips: [undoChip] };
}

/* ---------- clearing a day ---------- */
const partOf = (hm: string) => (hm < "12:00" ? "morning" : hm < "17:00" ? "afternoon" : "evening");
async function movable(day: string, part: string | null, today: string): Promise<Task[]> {
  const tasks = (await openAll()).filter((t) => !t.grocery && !t.someday && !t.repeat);
  if (day === "late") return tasks.filter((t) => !(t.due && t.due < today) && t.when && t.when < today);
  const on = tasks.filter((t) => (day === today ? !!t.when && t.when <= today : t.when === day));
  if (!part) return on;
  // Its time on the River counts: Perch gave it one.
  const at = new Map((await loadDay(day)).filter((b) => !b.deleted_at && b.source_type === "task").map((b) => [b.source_id, b.start]));
  return on.filter((t) => { const hm = t.time ?? at.get(t.id) ?? null; return hm ? partOf(hm) === part : t.tod === part; });
}
export async function clearDay(day: string, part: string | null, to: string | null, today: string): Promise<Reply> {
  const list = await movable(day, part, today), name = day === "late" ? "late" : part ? `${day === today ? "this" : `${dayWord(day, today)}`} ${part}` : dayWord(day, today);
  if (!list.length) {
    const evs = day === "late" ? [] : (await db.calendar.where("day").equals(day).toArray()).filter((e) => e.rsvp !== "declined" && !e.all_day && e.start && (!part || partOf(e.start) === part)).sort((a, b) => a.start!.localeCompare(b.start!));
    return { text: `No tasks ${name} to move.${evs.length ? ` Just your plans: ${listWords(evs.slice(0, 3).map((e) => `${e.title} at ${clockWord(e.start!)}`))}.` : ""}` };
  }
  if (!to) {
    const next = addDays(day < today ? today : day, 1), after = addDays(next, 1), arg = (d: string) => `${day}|${part ?? ""}|${d}`, label = (d: string) => (d === addDays(today, 1) ? "Tomorrow" : WEEKDAY[dowOf(d)]);
    return { text: `${thingsWord(list.length)} ${name}: ${listWords(list.slice(0, 4).map((t) => t.title))}${list.length > 4 ? `, and ${list.length - 4} more` : ""}. Move ${list.length === 1 ? "it" : "them"} where?`, chips: [{ label: label(next), act: "cleardo", arg: arg(next) }, { label: label(after), act: "cleardo", arg: arg(after) }, { label: "No day", act: "cleardo", arg: arg("none") }, { label: "Leave it", act: "keepboth" }] };
  }
  const us: Undo[] = [];
  for (const t of list) us.push(await H.updateTask(t.id, to === "none" ? { when: null, time: null, tod: null } : { when: to }, { history: "moved in Talk" }));
  const done = to === "none" ? `${thingsWord(list.length)} taken off the day. Still on your list.` : `Moved ${thingsWord(list.length)} to ${dayWord(to, today)}.`;
  return { text: done, undo: all(us), chips: [undoChip] };
}

/* ---------- where he is, good night, a word back ---------- */
export async function here(where: Extract<Intent, { k: "here" }>["where"], today: string): Promise<Reply> {
  const next = await nextWords(today);
  if (where === "up") { const { morningDone } = await import("./morning"); return { text: `Morning, Anthony. ${next}`, chips: nowMin() < 11 * 60 && !morningDone(today) ? [{ label: "Start your morning", act: "open", arg: "morning" }] : undefined }; }
  const hi = where === "home" ? "Welcome home." : where === "back" ? "Welcome back." : where === "gym" ? "Go get it." : where === "leaving" ? "Drive safe." : "Okay.";
  return { text: `${hi} ${next}` };
}
export async function night(today: string): Promise<Reply> {
  const { closed, loadDays } = await import("./days"), day = nowMin() < 4 * 60 ? today : addDays(today, 1), marks = await loadDays();
  return { text: `Sleep well, Anthony. ${await starts(day, today)}`, chips: [...(nowMin() >= 17 * 60 && !closed(marks[today]) ? [{ label: "Close the day first", act: "open" as const, arg: "shutdown" }] : []), ...(day > today ? await (await import("./extra-acts")).nightChips(day, today) : [])] }; // and the extras he might want on tomorrow
}
export async function chat(what: Extract<Intent, { k: "chat" }>["what"], today: string): Promise<Reply> {
  if (what === "how") return { text: `Doing well, thanks. ${await nextWords(today)}` };
  if (what === "praise") return { text: "Thanks, Anthony." };
  if (what === "love") return { text: "That means a lot to a bird." };
  if (what === "who") return { text: "I'm Perch. I keep your day." };
  if (what === "listening") return { text: "Go ahead. I'm listening." };
  if (what === "mind") return { text: "Okay. Want the last one undone?", chips: [{ label: "Undo that", act: "say", arg: "undo that" }] };
  if (what === "sick") return { text: "I'm sorry. Want a reminder to call the doctor?", chips: [{ label: "Yes, remind me", act: "task", arg: "Call the doctor" }] };
  if (what === "ache") return { text: "Sorry. Take it easy today." };
  if (what === "new") return { text: "What is it, and when?" };
  if (what === "verse") return { text: "That's one for your Bible app." };
  if (what === "me") return { text: "Anthony." };
  if (what === "bad") return { text: "My mistake. Undo it, then tell me again?", chips: [{ label: "Undo that", act: "say", arg: "undo that" }] };
  return { text: "I'm here." };
}

/** "I'm running 20 minutes late": what's next, and a text to whoever's waiting, written and ready. */
export async function runningLate(mins: number | null, to: string | null, today: string): Promise<Reply> {
  const { whoOf } = await import("./plan-words"), S = await import("./share-week");
  const on = (await db.calendar.where("day").equals(today).toArray()).filter((e) => e.rsvp !== "declined" && !e.all_day && e.start && minutes(e.start) > nowMin() - 30 && minutes(e.start) < nowMin() + 240).sort((a, b) => a.start!.localeCompare(b.start!));
  const e = (to ? find(to, on.map((x) => ({ text: x.title, x }))).filter((h) => h.full)[0]?.it.x : null) ?? on[0], who = e ? whoOf(e.title) : null;
  const body = `Running ${mins ? `about ${mins} minutes` : "a little"} late. Sorry! See you soon.`, away = e ? minutes(e.start!) - nowMin() : 0;
  const text = e ? `${e.title} is at ${clockWord(e.start!)}${away > 0 ? `, in ${lengthWord(away)}` : ""}.` : `Okay. ${await nextWords(today)}`;
  return { text, chips: [{ label: who ? `Text ${who}` : "Text someone", act: "sms", arg: S.smsHref(who ? await S.numberOf(who) : "", body) }] };
}

/** "Who do I need to call?", "what do I need at Lowe's?": the ones like that on his list. */
export async function listOf(kind: "calls" | "errands" | "buy", place: string | null, today: string): Promise<Reply> {
  const RE = { calls: /^(?:call|phone|text|email|follow up with|get back to|reply to|respond to|contact|talk to)\b/i, errands: /^(?:pick up|drop off|return|go to|run to|stop by|swing by|get|buy|grab|mail|deposit|take .+ to)\b/i, buy: /^(?:buy|get|order|pick up|grab)\b/i }[kind];
  const near = (t: Task) => (t.when ? (t.when <= today ? 0 : 1) : 2), spot = place ? new RegExp(`\\b${place.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/'?s$/, "")}`, "i") : null;
  const list = (await openAll()).filter((t) => !t.someday && (spot ? spot.test(`${t.title} ${t.notes ?? ""}`) : t.grocery ? kind === "buy" : RE.test(t.title))).sort((a, b) => near(a) - near(b) || (a.when ?? a.due ?? "9").localeCompare(b.when ?? b.due ?? "9") || a.createdAt - b.createdAt);
  if (!list.length) return { text: { calls: "No one on your list to call.", errands: "No errands on your list.", buy: place ? `Nothing on your list for ${place.replace(/^./, (c) => c.toUpperCase())}.` : "Nothing to buy on your list." }[kind] };
  const cards = list.slice(0, 6).map((t) => taskCard(t.id, t.title, t.when ?? t.due, t.when ? cap(whenLabel(t.when < today ? today : t.when, today)) : t.due ? `Due ${whenLabel(t.due, today)}` : t.grocery ? "Shopping" : "On your list")), more = list.length - cards.length;
  return { text: `${list.length === 1 ? "One" : list.length}: ${listWords(list.slice(0, 6).map((t) => t.title))}${more > 0 ? `, and ${more} more` : ""}.`, cards, note: more > 0 ? `And ${more} more.` : "" };
}

/* ---------- a question nothing else could answer ---------- */
/** "Who's coming over tonight?", "what do I need to bring to small group?": does anything of his say so? His calendar, his list, what he told Perch. */
export async function lookUp(q: string, today: string): Promise<Reply | null> {
  const { dayIn, cutAt } = await import("./when"), { terms } = await import("./remember"), d = dayIn(q, today), bare = (d ? cutAt(q, d.a, d.b) : q).replace(/\b(?:need|supposed|have to|bring(?:ing)?|happening|going on|about|anyone|anybody|someone|everyone)\b/gi, (x) => (/bring/i.test(x) ? x : " "));
  const n = terms(bare).hard.length; if (!n || (n < 2 && !d && !/\babout\b/i.test(q))) return null;
  const evs = (await db.calendar.where("day").between(d?.day ?? today, d?.day ?? addDays(today, 60), true, true).toArray()).filter((e) => e.rsvp !== "declined").sort((a, b) => a.day.localeCompare(b.day) || (a.start ?? "").localeCompare(b.start ?? ""));
  const tasks = (await openAll()).filter((t) => !d || t.when === d.day || t.due === d.day || (d.day === today && t.when && t.when < today));
  const { factStore, mirror } = await import("./remember"), facts = d ? [] : await factStore.all();
  const on = (day: string, start?: string | null) => `${whenLabel(day, today)}${start ? ` at ${clockWord(start)}` : ""}`;
  const said = [
    ...find(bare, evs.map((e) => ({ text: `${e.title} ${e.location ?? ""}`, say: `${e.title}: ${on(e.day, e.all_day ? null : e.start)}${e.location ? `, ${e.location}` : ""}.` }))),
    ...find(bare, tasks.map((t) => ({ text: `${t.title} ${t.notes ?? ""}`, say: `${t.title}${t.when || t.due ? `: ${t.due && !t.when ? "due " : ""}${on((t.when ?? t.due)!, t.time)}` : ", on your list"}.` }))),
    ...find(bare, facts.map((f) => ({ text: f.text, at: f.at, say: `${mirror(f.text)}.` }))),
  ].filter((h) => h.full).map((h) => (h.it as { say: string }).say.replace(/\.\.$/, "."));
  return said.length ? { text: cap([...new Set(said)].slice(0, 3).join("\n")), chips: [{ label: "Ask Claude", act: "claude", arg: q }] } : null;
}

/* ---------- a plain statement ---------- */
/** What the dump makes of one sentence ("the church needs trash bags"), when it's sure. */
export async function readSaid(text: string): Promise<DumpItem[] | null> {
  const { saidItems } = await import("../head/dump-sort"), [data, s] = await Promise.all([H.loadData(), H.loadSettings()]);
  return saidItems(text, data, s, nowMin());
}
export async function doSaid(text: string, defaults: Partial<Task> | undefined, today: string): Promise<Reply | null> {
  const got = await readSaid(text); if (!got) return null;
  const { putAwayItems } = await import("../head/put-away"), { addsNow } = await import("./adds");
  // Said on Today with no day of its own: it's for today, like anything else he adds there.
  const kept = got.map((x) => (x.dest === "later" && !x.due && defaults?.when ? { ...x, dest: "today" as const, when: defaults.when } : x));
  const r = await putAwayItems(kept, [], await H.loadData()); let k = 0;
  const cards: Card[] = kept.map((x) => {
    const add = r.plans.get(x.id), a = add ? addsNow().find((y) => y.id === add) : null; if (a) return cardOf(a);
    const id = x.dest === "fact" || x.dest === "pray" || x.dest === "do" ? undefined : r.ids[k++], day = x.when ?? x.due ?? (x.dest === "today" ? today : null);
    if (x.dest === "shop") return { title: x.title, day: "", kind: "shop", time: "Shopping" };
    if (x.dest === "fact") return { title: x.title, day: "", kind: "fact", time: "I'll remember" };
    if (x.dest === "pray") return { title: x.title, day: "", kind: "pray", time: "Prayer list" };
    return taskCard(id!, x.title, day, [day ? `${x.due && !x.when ? "Due " : ""}${x.due && !x.when ? whenLabel(day, today) : cap(whenLabel(day, today) === "today" ? "today" : day === addDays(today, 1) ? "tomorrow" : sayDay(day))}` : "On your list", x.time ? clockWord(x.time) : null].filter(Boolean).join(" · "));
  });
  return { text: `Added: ${cards.map((c) => `${c.title}${c.kind === "shop" ? ", for the store" : c.time && c.time !== "On your list" ? `, ${c.time.replace(" · ", " ").toLowerCase().replace(/ (am|pm)\b/g, (x) => x.toUpperCase())}` : ""}`).join("; ")}.`, cards, note: "", undo: r.undo, chips: [undoChip, { label: "Ask Claude instead", act: "claude", arg: text }] };
}
