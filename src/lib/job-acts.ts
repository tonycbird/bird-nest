/* What Talk does with a job (Dec 26). The words are in jobs.ts. */
import { type JobSaid, addPart, billed, clockFace, finishJob, hoursOf, jobNamed, jobStore, myRate, nameOfJob, newJob, owed, patchJob, quoteText, quoted, running, saidYes, spent, stage, startClock, stopClock, total, usd } from "./jobs";
import { POT_NAME, gotPaid, madeIn, nextTaxDay, outStore, potOf, saveSplit, setGoal, spendFrom, splitOf, splitPlan, splitWords, type Goal, type Pot } from "./job-money";
import { db } from "./db";
import { today as todayKey } from "./time";
import type { Reply } from "./talk";

const undoChip = { label: "Undo", act: "undo" as const };
const open = (id: string, label = "Open it") => ({ label, act: "open" as const, arg: `job:${id}` });
const jobs = { label: "Jobs", act: "open" as const, arg: "jobs" };
const say = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("en-US", { month: "long", day: "numeric" });
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export async function doJob(a: JobSaid): Promise<Reply> {
  const all = await jobStore.all(), now = Date.now(), live = all.find(running) ?? null;
  switch (a.do) {
    case "start": {
      const had = a.name ? jobNamed(a.name, all.filter((j) => stage(j) === "open")) : null;
      if (had && running(had)) return { text: `The clock's already running on ${nameOfJob(had)}: ${clockFace(spent(had, now))}.`, chips: [open(had.id)] };
      const made = had ? null : await newJob({ client: cap(a.name.replace(/'s$/i, "").replace(/^(?:the|a|my)\s+/i, "").trim()), ...(a.what ? { what: cap(a.what) } : {}) });
      const id = had?.id ?? made!.job.id, clock = await startClock(id);
      if (had && a.what && !had.what) await patchJob(id, { what: cap(a.what) });
      return { text: `Clock's running${a.name ? ` on ${nameOfJob(had ?? made!.job)}` : ""}.${live ? ` I stopped ${nameOfJob(live)}.` : ""}`, undo: async () => { await clock(); if (made) await made.undo(); }, chips: [undoChip, open(id)] };
    }
    case "pause": { if (!live) return { text: "No clock is running." }; const undo = await stopClock(live.id); return { text: `Paused ${nameOfJob(live)} at ${clockFace(spent(live, now))}. Say “back to work” when you are.`, undo, chips: [undoChip, open(live.id)] }; }
    case "resume": { if (live) return { text: `The clock's still running on ${nameOfJob(live)}: ${clockFace(spent(live, now))}.`, chips: [open(live.id)] }; const j = all.filter((x) => stage(x) === "open" && x.clock.length).sort((x, y) => (y.clock.at(-1)?.to ?? 0) - (x.clock.at(-1)?.to ?? 0))[0] ?? all.filter((x) => stage(x) === "open").sort((x, y) => y.made - x.made)[0]; if (!j) return { text: "There's no job going. Say “start the Smith job.”" }; const undo = await startClock(j.id); return { text: `Back on ${nameOfJob(j)}.`, undo, chips: [undoChip, open(j.id)] }; }
    case "finish": { const undo = await finishJob(a.id), j = (await jobStore.get(a.id))!; return { text: `${nameOfJob(j)} is done: ${j.flat == null && billed(j, now) ? `${hoursOf(billed(j, now))}, ` : ""}${usd(total(j, now))}. The text is ready to send.`, undo, chips: [open(a.id, "See the text"), undoChip] }; }
    case "paid": {
      const r = await gotPaid(a.id, now); if (!r) return { text: "I don't see that job.", chips: [jobs] };
      const j = r.job, left = owed(all).length - 1, first = !(await splitPlan()).ok, sp = j.split!, who = j.client || j.what, tail = left > 0 ? ` ${left} still to collect.` : "";
      if (sp.labor <= 0) return { text: `${usd(total(j, now))} from ${who}, paid.${tail || " Everyone's paid up."}`, undo: r.undo, chips: [undoChip] };
      return { text: `${usd(total(j, now))} from ${who}, paid. ${splitWords(sp.cents, sp.back)}${first ? " Does that split work?" : ""}${tail}`, undo: r.undo, chips: [...(first ? [{ label: "That works", act: "say" as const, arg: "that split works" }] : []), open(a.id, first ? "Change it" : "Mark it moved"), undoChip] };
    }
    case "quote": {
      const had = jobNamed(a.client, all.filter((j) => stage(j) === "quote")), rate = await myRate(), q = { hours: a.hours ?? 0, materials: a.materials, day: todayKey() }, x = { client: a.client, what: a.what || had?.what || "", quote: q, ...(a.price != null ? { flat: a.price } : {}) };
      const r = had ? { job: { ...had, ...x, flat: a.price }, undo: await jobStore.save({ ...had, ...x, flat: a.price }) } : await newJob({ ...x, rate });
      return { text: quoteText(r.job), undo: r.undo, chips: [open(r.job.id, "Send it"), undoChip] };
    }
    case "yes": { const undo = await saidYes(a.id), j = (await jobStore.get(a.id))!; return { text: `Good. ${nameOfJob(j)} is a job now, about ${usd(quoted(j))}. Which day?`, undo, chips: [open(a.id, "Pick a day"), undoChip] }; }
    case "no": { const j = all.find((x) => x.id === a.id)!, undo = await jobStore.remove(a.id); return { text: `Okay. ${nameOfJob(j)} is off your list. On to the next one.`, undo, chips: [undoChip] }; }
    case "made": { const m = madeIn(all, a.span, todayKey()); return { text: m.jobs ? `${usd(m.cents)} ${m.label}, from ${m.jobs} ${m.jobs === 1 ? "job" : "jobs"}. ${m.held ? `${usd(m.held)} of that is for taxes.` : ""}`.trim() : `No jobs paid ${m.label} yet.`, chips: [jobs] }; }
    case "pot": {
      const p = potOf(a.pot, all, await outStore.all()), g = ((await db.settings.get("potgoals"))?.value as Partial<Record<Pot, Goal>> | undefined)?.[a.pot], name = POT_NAME[a.pot];
      return { text: `${name}: ${usd(p.cents)}${g ? ` of ${usd(g.cents)}${g.name ? ` for the ${g.name.replace(/^./, (c) => c.toLowerCase())}` : ""}` : ""}.${p.waiting ? ` ${usd(p.waiting)} more is waiting for you to move it.` : ""}${a.pot === "tax" ? ` Next tax day: ${say(nextTaxDay(todayKey()))}.` : ""}`, chips: [jobs] };
    }
    case "hold": { const c = splitOf(a.cents, await splitPlan()); return { text: `From ${usd(a.cents)} of labor: ${splitWords(c).replace(/^Hold/, "hold")}`, chips: [jobs] }; }
    case "spend": { const undo = await spendFrom(a.pot, a.cents, a.what, a.add), p = potOf(a.pot, all, await outStore.all()); return { text: `${usd(a.cents)} ${a.add ? "into" : "from"} ${POT_NAME[a.pot].toLowerCase()}${a.what ? `, ${a.what}` : ""}. ${p.cents < 0 ? `That's ${usd(-p.cents)} more than was in it.` : `${usd(p.cents)} in it now.`}`, undo, chips: [undoChip, jobs] }; }
    case "goal": { const g = { name: a.name.replace(/^./, (c) => c.toUpperCase()), cents: a.cents }, undo = await setGoal("hunting", g), p = potOf("hunting", all, await outStore.all()); return { text: `${g.name || "Hunting"}: ${usd(p.cents)} of ${usd(g.cents)}.`, undo, chips: [undoChip, jobs] }; }
    case "split": { const undo = await saveSplit({ ok: true }); return { text: "Good. I'll split every job that way. It's on Jobs if you want to change it.", undo, chips: [undoChip] }; }
    case "hours": {
      const j = all.find((x) => x.id === a.id); if (!j) return { text: "I don't see that job.", chips: [jobs] };
      const undo = await jobStore.save({ ...j, clock: [...j.clock.filter((c) => c.to != null), { from: now - a.mins * 60_000, to: now }, ...j.clock.filter((c) => c.to == null)] }), k = (await jobStore.get(a.id))!;
      return { text: `${hoursOf(a.mins).replace(/^./, (c) => c.toUpperCase())} on ${nameOfJob(k)}. ${hoursOf(Math.round(spent(k, now) / 60_000))} in all.`, undo, chips: [undoChip, open(a.id)] };
    }
    case "part": { const id = a.id ?? live?.id; if (!id) return { text: "Which job is that for? Say “deck screws $38 for the Smith job.”" }; const undo = await addPart(id, { name: a.name, cents: a.cents }), j = (await jobStore.get(id))!; return { text: `${a.name}, ${usd(a.cents)}, on ${nameOfJob(j)}. ${usd(total(j, now))} so far.`, undo, chips: [undoChip, open(id)] }; }
    case "owed": { const due = owed(all); return due.length ? { text: `${usd(due.reduce((n, j) => n + total(j, now), 0))} to collect: ${due.slice(0, 5).map((j) => `${nameOfJob(j)}, ${usd(total(j, now))}`).join("; ")}.`, chips: [{ label: "Jobs", act: "open", arg: "jobs" }] } : { text: "Everyone's paid up." }; }
    case "open": return a.id ? { text: `${nameOfJob(all.find((x) => x.id === a.id)!)}.`, chips: [open(a.id)] } : { text: all.length ? "Your jobs." : "No jobs yet. Say “start the Smith job” when you get there.", chips: [{ label: "Jobs", act: "open", arg: "jobs" }] };
  }
}
