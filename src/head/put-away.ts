/* Putting a sorted dump away (moved out of the dump's screen, Dec 29, so Talk can do it for two things said in one breath):
   plans to his calendar, facts to what Perch remembers, shopping to its list, the rest to his tasks. One Undo for all of it. */
import * as C from "./core/clearhead.js";
import * as H from "./store";
import type { DumpItem, DumpProject } from "./dump-sort";
import type { HeadData } from "./types";
import { putTaskOnRiver } from "./river-bridge";
import { groceryOn } from "../lib/focus";
import { addPlan } from "../lib/adds";
import { whoOf } from "../lib/plan-words";
import { minutes } from "../lib/time";
import { fixDates } from "../lib/remember";
import { db } from "../lib/db";
import { said } from "./dump-sort";
import { sameTask, whatsNew } from "./same";

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
export interface Away {
  ids: string[];
  /** Today's, with no time yet: the dump gives them one. */
  loose: string[];
  /** "2 on your calendar", "3 to Backyard": for the line that says it's done. */
  parts: string[];
  /** Each plan that went on his calendar, by the dump item it came from. */
  plans: Map<string, string>;
  undo: () => Promise<void>;
}

export async function putAwayItems(kept: DumpItem[], projects: DumpProject[], data: HeadData): Promise<Away> {
  const ids: string[] = [], fresh: string[] = [], again: (() => Promise<void>)[] = [], made: string[] = [], loose: string[] = [], plans = new Map<string, string>();
  const river: (() => Promise<void>)[] = [], planUndos: (() => Promise<void>)[] = [], factUndos: (() => Promise<void>)[] = [], prayUndos: (() => Promise<void>)[] = [];
  const groc = groceryOn() ? C.areaList(data).find((a) => a.listMode === "groceries") : undefined; // groceries wait (Dec 9): "Buy milk" tasks
  const today = C.today();
  // New projects first, so their steps can go in, in the order they were said.
  const projectIds = new Map<string, string>();
  for (const pr of projects) {
    if (!pr.on || !kept.some((i) => i.newProject === pr.key)) continue;
    const id = await H.createProject({ name: pr.name.trim() || "New project", areaId: pr.areaId, outcome: pr.outcome ?? "", deadline: pr.deadline, status: "active" });
    projectIds.set(pr.key, id);
    made.push(id);
  }
  const into: Record<string, number> = {};
  let order = Date.now();
  // What Perch does comes first ("cancel the haircut", then the new one goes on). Whatever it can't do stays, in his words.
  const did: (() => Promise<void>)[] = [], cant = new Set<string>(); let asked = 0;
  for (const it of kept) if (it.dest === "do") {
    const { doNow } = await import("../lib/dump-do"), r = it.act ? await doNow(it.act) : null;
    if (r?.undo) did.push(r.undo); else if (r?.end === "asks") asked++; else if (!r || r.end === "cant") cant.add(it.id);
  }
  for (const it of kept) {
    if (it.dest === "thought") continue;
    if (it.dest === "do" && !cant.has(it.id)) continue;
    if (it.dest === "fact") { const { remember } = await import("../lib/remember"); factUndos.push((await remember(it.title, today)).undo); continue; }
    if (it.dest === "pray") { const { prayFor } = await import("../lib/morning"), r = await prayFor(it.title, it.notes ?? ""); if (r?.news) prayUndos.push(async () => { await r.undo(); }); continue; }
    if (it.dest === "event" && it.when && it.time) {
      const p = { title: it.title, day: it.when, start: it.time, end: it.end && it.end > it.time ? it.end : hhmm(Math.min(minutes(it.time) + (it.est ?? 60), 23 * 60 + 59)), place: it.place ?? null, who: it.who ?? whoOf(it.title) };
      const { add, undo } = await addPlan(p);
      planUndos.push(undo); plans.set(it.id, add.id);
      // It landed on family, his morning or his day off: Talk says so, with another time a tap away (Dec 29).
      const G = await import("../lib/guard"), over = await G.guardFor(p).catch(() => null);
      if (over) (await import("../lib/talk")).tell(`${p.title} is ${G.overWords(over)}.`, [{ label: "Find another time", act: "retime", arg: add.id }, { label: "Keep both", act: "keepboth" }]);
      continue;
    }
    // He has it already, and said something new about it: the one he has gets it (its block on Today goes along).
    const had = it.dupOf && it.adds ? await db.tasks.get(it.dupOf) : undefined;
    if (had && had.status === "open") {
      const p = it.dest === "someday" ? { someday: true, when: null, time: null, tod: null } : { ...whatsNew(had, said(it, today)), ...(it.dest === "shop" || sameTask(it.title, had.title) ? {} : { title: it.title }) };
      if (Object.keys(p).length) again.push(await H.updateTask(had.id, p, { history: "said again in a brain dump" }));
      ids.push(had.id); if (p.when === today && !(p.time ?? had.time)) loose.push(had.id);
      continue;
    }
    if (it.dest === "shop") {
      const t = groc ? await H.addGrocery(it.title, groc.id) : await H.createTask({ title: "Buy " + it.title.replace(/^[A-Z](?=[a-z]*(?:\s|$))/, (c) => c.toLowerCase()), when: it.when });
      if (t) { ids.push(t.id); fresh.push(t.id); }
      continue;
    }
    const projectId = (it.newProject && projectIds.get(it.newProject)) || (it.newProject ? null : it.projectId);
    const when = it.dest === "today" ? today : it.dest === "date" || it.dest === "event" ? it.when : null;
    const t = await H.createTask({
      title: it.dest === "do" ? fixDates(it.title, today) : it.title, notes: it.notes ?? "", when, due: it.dest === "someday" ? null : it.due, time: it.time, tod: (it.tod ?? null) as never,
      est: it.est, contexts: it.contexts, repeat: it.repeat ?? null, areaId: it.areaId, projectId, someday: it.dest === "someday", order: order++,
    });
    ids.push(t.id); fresh.push(t.id);
    if (projectId) { const name = data.projects.get(projectId)?.name ?? projects.find((x) => projectIds.get(x.key) === projectId)?.name; if (name) into[name] = (into[name] ?? 0) + 1; }
    // A time today puts it on the River now (later days get there on their own).
    if (it.time && when === today) river.push(await putTaskOnRiver(t.id, today));
    else if (when === today) loose.push(t.id);
  }
  const thoughts = kept.filter((i) => i.dest === "thought");
  if (thoughts.length) {
    const t = await H.createTask({ title: `Thoughts · ${C.relLabel(C.today())}`, notes: thoughts.map((x) => "- " + x.title).join("\n"), someday: true });
    ids.push(t.id); fresh.push(t.id);
  }
  const where = Object.entries(into).sort((x, y) => y[1] - x[1]).map(([n, c]) => `${c} to ${n}`);
  const todayN = kept.filter((i) => i.dest === "today").length;
  const parts = [...(again.length ? [`${again.length} updated`] : []), ...(did.length ? [`${did.length} done for you`] : []), ...(asked ? [`${asked === 1 ? "a question" : `${asked} questions`} in Talk`] : []), ...(planUndos.length ? [`${planUndos.length} on your calendar`] : []), ...(factUndos.length ? [`${factUndos.length} remembered`] : []), ...(prayUndos.length ? [`${prayUndos.length} on your prayer list`] : []), ...where, ...(todayN ? [`${todayN} today`] : [])].slice(0, 2);
  const undo = async () => {
    for (const u of planUndos) await u();
    for (const u of factUndos) await u();
    for (const u of prayUndos) await u();
    for (const u of river) await u();
    for (const id of fresh) await H.deleteTask(id);
    for (const u of [...again].reverse()) await u();
    for (const id of made) await H.deleteProject(id);
    for (const u of [...did].reverse()) await u();
  };
  return { ids, loose, parts, plans, undo };
}
