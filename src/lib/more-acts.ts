/* What the phrases in more-words.ts do. Each falls back to what Perch did before (a task, or Claude) when there's nothing
   on his list or his day that matches, so a guess never eats his words. */
import { db, type CalEvent } from "./db";
import * as H from "../head/store";
import type { Task } from "../head/types";
import type { More } from "./more-words";
import { resolveTime } from "./talk-words";
import { matchTasks, type Reply } from "./talk";
import { addDays, minutes, nowHHMM, shortTime } from "./time";
import { completeBlock, loadDay, updateBlock, type RiverBlock } from "./river";
import { addPlan, addsNow, cancelAdd, localId } from "./adds";
import { endOf, moment, startMin } from "./coach";
import { find } from "./remember";
import { WEEKDAY, dowOf, weekKeyOf } from "./week";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const undoChip = { label: "Undo", act: "undo" as const };
const hhmm = (n: number) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayWord = (d: string, today: string) => (d === today ? "today" : d === addDays(today, 1) ? "tomorrow" : d > today && d <= addDays(today, 6) ? WEEKDAY[dowOf(d)] : `${WEEKDAY[dowOf(d)].slice(0, 3)} ${MON[+d.slice(5, 7) - 1]} ${+d.slice(8)}`);
const openTasks = async (): Promise<Task[]> => (await db.tasks.where("status").equals("open").toArray()).filter((t) => !t.grocery);

/** null = nothing matched: the caller does what it did before. */
export async function doMore(i: More, today: string): Promise<Reply | null> {
  switch (i.k) {
    case "moveday": {
      const hits = matchTasks(i.what, await openTasks(), today).filter((h) => h.score >= 0.99 || (h.score >= 0.66 && i.what.split(" ").length >= 3));
      if (!hits.length) { // a plan he made that isn't on Google yet moves too; what's on Google is his
        const a = find(i.what, addsNow().filter((x) => x.status !== "canceled" && x.day >= today).map((x) => ({ text: `${x.title} ${x.who ?? ""}`, x }))).filter((h) => h.full)[0]?.it.x;
        if (a && !a.gid) { const back = await cancelAdd(a.id), { undo } = await addPlan({ title: a.title, day: i.day, start: a.start, end: a.end, place: a.place, who: a.who }); return { text: `${a.title} moved to ${dayWord(i.day, today)}${a.start ? ` at ${shortTime(a.start)}` : ""}.`, undo: async () => { await undo(); await back(); }, chips: [undoChip] }; }
        const e = find(i.what, (await db.calendar.where("day").aboveOrEqual(today).toArray()).filter((x) => x.rsvp !== "declined").map((x) => ({ text: x.title, x }))).filter((h) => h.full)[0]?.it.x;
        return e ? googleOwn(e.title, "Move") : null;
      }
      const top = hits.filter((h) => h.score === hits[0].score);
      if (top.length > 1 && !(top[0].t.when && top[0].t.when <= today && !(top[1].t.when && top[1].t.when <= today))) return { text: "Which one?", chips: top.slice(0, 4).map((h) => ({ label: h.t.title, act: "moveto" as const, arg: `${i.day}:${h.t.id}` })) };
      return moveTask(top[0].t, i.day, today);
    }
    case "moveat": {
      const live = (await loadDay(i.day)).filter((b) => !b.deleted_at && b.status === "open");
      const near = i.day === today ? minutes(nowHHMM()) + 60 : 12 * 60;
      const b = live.find((x) => startMin(x) === resolveTime(i.at, near)) ?? live.find((x) => startMin(x) % 720 === (i.at.h % 12) * 60 + i.at.m);
      const e = (await db.calendar.where("day").equals(i.day).toArray()).find((x) => x.start && minutes(x.start) % 720 === (i.at.h % 12) * 60 + i.at.m);
      if (e || b?.source_type === "calendar") return googleOwn(e?.title ?? b!.title, "Move");
      if (!b) return { text: `I don't see anything at ${i.at.h}${i.at.m ? `:${String(i.at.m).padStart(2, "0")}` : ""} ${dayWord(i.day, today)}.` };
      const to = resolveTime(i.to, startMin(b)), len = Math.max(5, endOf(b) - startMin(b));
      const undo = await updateBlock(b.id, { title: b.title, start: hhmm(to), end: b.end ? hhmm(Math.min(to + len, 1439)) : null, kind: b.kind, icon: b.icon, steps: b.steps.map((s) => ({ label: s.label, value: s.value, done: !!s.done_at })) });
      return { text: `${b.title} is at ${shortTime(hhmm(to))} now (was ${shortTime(b.start)}).`, undo, chips: [undoChip] };
    }
    case "heard": {
      const who = i.who.replace(/^the /i, "").toLowerCase();
      const waits = (await openTasks()).filter((t) => t.waiting?.who && (t.waiting.who.toLowerCase().includes(who) || who.includes(t.waiting.who.toLowerCase())));
      const t = (i.what ? waits.find((x) => matchTasks(i.what!, [x], today).length) : null) ?? (waits.length === 1 || !i.what ? waits[0] : null);
      if (!t) return null;
      if (i.what) { // it's here: that was the whole point of the wait
        const undo = await H.completeTask(t.id);
        return { text: `Got it. ${t.title} from ${t.waiting!.who} is done.`, undo, chips: [undoChip] };
      }
      const undo = await H.updateTask(t.id, { waiting: null, when: today }, { history: `${t.waiting!.who} answered` });
      return { text: `No more waiting on ${t.waiting!.who}. ${t.title} is on today's list.`, undo, chips: [undoChip, { label: "It's done", act: "done", arg: t.id }] };
    }
    case "cancelplan": {
      const mine = addsNow().filter((a) => a.status !== "canceled" && a.day >= today && (!i.day || a.day === i.day)).sort((a, b) => a.day.localeCompare(b.day));
      const a = find(i.what, mine.map((x) => ({ text: `${x.title} ${x.who ?? ""}`, x }))).filter((h) => h.full)[0]?.it.x;
      if (a && !a.gid) { const undo = await cancelAdd(a.id); return { text: `Canceled: ${a.title}, ${dayWord(a.day, today)}.${a.who ? ` Let ${a.who} know?` : ""}`, undo, chips: [undoChip, ...(a.who ? [{ label: `Add “text ${a.who}”`, act: "task" as const, arg: `Text ${a.who} that ${a.title.toLowerCase()} is off` }] : [])] }; }
      const evs = (await db.calendar.where("day").aboveOrEqual(i.day ?? today).toArray()).filter((e) => e.rsvp !== "declined" && (!i.day || e.day === i.day) && (!a || e.id !== localId(a))).sort((x, y) => x.day.localeCompare(y.day));
      const e: CalEvent | undefined = find(i.what, evs.map((x) => ({ text: x.title, x }))).filter((h) => h.full)[0]?.it.x;
      if (e) return googleOwn(e.title, "Cancel");
      const t = matchTasks(i.what, await openTasks(), today)[0];
      if (t && t.score >= 0.99) { const undo = await H.deleteTask(t.t.id); return { text: `Off your list: ${t.t.title}.`, undo, chips: [undoChip] }; }
      return null;
    }
    case "notdone": {
      const t = matchTasks(i.what, await openTasks(), today)[0]?.t;
      if (!t) return null;
      const tmrw = addDays(today, 1);
      return { text: `That's okay. ${t.title} is still on your list${t.when && t.when > today ? ` for ${dayWord(t.when, today)}` : ""}.`, chips: t.when && t.when > today ? undefined : [{ label: "Move it to tomorrow", act: "moveto", arg: `${tmrw}:${t.id}` }] };
    }
    case "timer": {
      const { startTimer } = await import("./timer");
      const { timer, buzz, undo } = await startTimer(i.mins, i.what ? cap(i.what) : "");
      return { text: `${i.mins} ${i.mins === 1 ? "minute" : "minutes"}${i.what ? ` for ${i.what}` : ""}, until ${shortTime(nowHHMM(new Date(timer.at)))}. ${buzz ? "I'll buzz you." : "It's counting down on Today. Turn on Buzz in Settings and I'll reach you anywhere."}`, undo, chips: [undoChip] };
    }
    case "nowdone": {
      const m = moment(await loadDay(today), minutes(nowHHMM()));
      const b: RiverBlock | null = i.what === "work" ? (await loadDay(today)).find((x) => !x.deleted_at && x.status === "open" && ["work", "handyman"].includes(weekKeyOf(x) ?? "")) ?? null : m.now;
      if (i.what && !b) return { text: "Good. Go home." };
      if (!b || b.source_type === "calendar" || b.source_type === "workout") return { text: "Nice. What did you finish? Say “done with…” and I'll check it off." };
      const undo = await completeBlock(b.id);
      return { text: `${b.title} is done. Nice work.`, undo, chips: [undoChip] };
    }
    case "shop": {
      const area = (await db.areas.toArray()).find((a) => a.listMode === "groceries" && !a.archived);
      if (!area) { const t = await H.createTask({ title: `Buy ${i.items.length > 2 ? `${i.items.slice(0, -1).join(", ")} and ${i.items.at(-1)}` : i.items.join(" and ")}`, when: today }); return { text: `Added: ${t.title}.`, undo: async () => { await H.deleteTask(t.id); }, chips: [undoChip] }; }
      const have = new Set((await db.tasks.where("status").equals("open").toArray()).filter((t) => t.grocery).map((t) => t.title.toLowerCase()));
      const fresh = i.items.filter((x) => !have.has(x.toLowerCase())), ids: string[] = [];
      for (const x of fresh) { const t = await H.addGrocery(cap(x), area.id); if (t) ids.push(t.id); }
      if (!ids.length) return { text: i.items.length === 1 ? "That's already on the list." : "Those are already on the list." };
      return { text: `On the grocery list: ${fresh.join(", ")}.`, undo: async () => { for (const id of ids) await H.deleteTask(id); }, chips: [undoChip] };
    }
  }
}
export async function moveTask(t: Task, day: string, today: string): Promise<Reply> {
  if (t.when === day) return { text: `${t.title} is already on ${dayWord(day, today)}.` };
  const late = t.due && day > t.due ? ` It's due ${dayWord(t.due, today)}, though.` : "";
  const undo = await H.updateTask(t.id, { when: day, someday: false }, { history: "moved in Talk" });
  return { text: `${t.title} moved to ${dayWord(day, today)}.${late}`, undo, chips: [undoChip] };
}
/** His Google events are his: Perch says so and offers to remind him. */
const googleOwn = (title: string, verb: "Move" | "Cancel"): Reply => ({ text: `${title} is on your Google Calendar, so I leave it to you there.`, chips: [{ label: "Remind me to", act: "task", arg: `${verb} ${title} on Google Calendar` }] });
