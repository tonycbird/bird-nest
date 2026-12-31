/* A task with a time is also a block on its day (Dec 30). "Call Dave", moved to tomorrow, still sat on Today at 2; done from the
   list, it was still waiting there. Now the two are one thing, whichever one he touches, and one Undo puts both back. */
import "fake-indexeddb/auto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../src/lib/db";
import * as H from "../src/head/store";
import { installRiverBridge, placeTimedTasks, putTaskOnRiver, putTasksOnRiver } from "../src/head/river-bridge";
import { completeBlock, loadDay, moveBlock, softDelete, toggleStep, updateBlock } from "../src/lib/river";
import type { Task } from "../src/head/types";

const D = "2026-12-29", T = "2026-12-30";
afterAll(() => { vi.useRealTimers(); });
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-29T18:00:00Z") });
  await db.delete(); await db.open(); installRiverBridge();
});
const day = async (d = D) => (await loadDay(d)).map((b) => `${b.start}-${b.end} ${b.title} ${b.status}`);
const call = async (f: Partial<Task> = {}) => { const t = await H.createTask({ title: "Call Dave", when: D, time: "14:00", ...f }); await placeTimedTasks(D); return t; };
const task = async (id: string) => (await db.tasks.get(id))!;
const HERE = ["14:00-14:30 Call Dave open"];

describe("the task changes, and its block goes along", () => {
  it("to another day: it leaves today, comes in on its day, and can come back", async () => {
    const t = await call(); expect(await day()).toEqual(HERE);
    const undo = await H.updateTask(t.id, { when: T });
    expect(await day()).toEqual([]); vi.setSystemTime(new Date("2026-12-30T18:00:00Z")); await placeTimedTasks(T); expect(await day(T)).toEqual(HERE);
    vi.setSystemTime(new Date("2026-12-29T18:00:00Z")); await undo(); expect(await day()).toEqual(HERE);
    // Off to tomorrow and back by hand, not Undo: it's here again too.
    await H.updateTask(t.id, { when: T }); await H.updateTask(t.id, { when: D }); expect(await day()).toEqual(HERE);
  });
  it("to a new time, a new length, a new name", async () => {
    const t = await call();
    const a = await H.updateTask(t.id, { time: "16:15" }); expect(await day()).toEqual(["16:15-16:45 Call Dave open"]);
    const b = await H.updateTask(t.id, { est: 60 }); expect(await day()).toEqual(["16:15-17:15 Call Dave open"]);
    const c = await H.updateTask(t.id, { title: "Call Dave back" }); expect(await day()).toEqual(["16:15-17:15 Call Dave back open"]);
    await c(); await b(); await a(); expect(await day()).toEqual(HERE);
  });
  it("a time taken off: it leaves the clock and stays on today's list", async () => {
    const t = await call(), undo = await H.updateTask(t.id, { time: null });
    expect(await day()).toEqual([]); expect((await task(t.id)).when).toBe(D);
    await undo(); expect(await day()).toEqual(HERE);
  });
  it("a time given today: it's there at once", async () => {
    const t = await H.createTask({ title: "Call Dave", when: D }), undo = await H.updateTask(t.id, { time: "14:00" });
    expect(await day()).toEqual(HERE); await undo(); expect(await day()).toEqual([]);
  });
  it("done from the list: done on Today, its steps too, and Undo or a second tap opens it again", async () => {
    const t = await call(), undo = await H.completeTask(t.id);
    expect(await day()).toEqual(["14:00-14:30 Call Dave done"]); expect((await loadDay(D))[0].steps.every((s) => s.done_at)).toBe(true);
    await undo(); expect(await day()).toEqual(HERE); expect((await loadDay(D))[0].steps.some((s) => s.done_at)).toBe(false);
    await H.completeTask(t.id); await H.uncompleteTask(t.id); expect(await day()).toEqual(HERE); expect((await loadDay(D))[0].steps.some((s) => s.done_at)).toBe(false);
  });
  it("deleted, or put on Someday: gone from Today, and back with Undo", async () => {
    const t = await call();
    const a = await H.deleteTask(t.id); expect(await day()).toEqual([]); await a(); expect(await day()).toEqual(HERE);
    const b = await H.updateTask(t.id, { someday: true, when: null }); expect(await day()).toEqual([]); await b(); expect(await day()).toEqual(HERE);
  });
  it("a whole project done or deleted takes its blocks along", async () => {
    const p = await H.createProject({ name: "Deck" }); await call({ projectId: p });
    const a = await H.completeProject(p); expect(await day()).toEqual(["14:00-14:30 Call Dave done"]); await a(); expect(await day()).toEqual(HERE);
    const b = await H.deleteProject(p); expect(await day()).toEqual([]); await b(); expect(await day()).toEqual(HERE);
  });
  it("what he deletes from Today himself stays off; a new time brings it back", async () => {
    const t = await call(); await softDelete((await loadDay(D))[0].id); await placeTimedTasks(D); expect(await day()).toEqual([]);
    await H.updateTask(t.id, { notes: "his cell" }); expect(await day()).toEqual([]);
    await H.updateTask(t.id, { time: "15:00" }); expect(await day()).toEqual(["15:00-15:30 Call Dave open"]);
  });
  it("a task with no day, put on today by hand, stays when its words change", async () => {
    const t = await H.createTask({ title: "Sand the shelf" }); await putTasksOnRiver([t.id], D); expect(await day()).toHaveLength(1);
    await H.updateTask(t.id, { title: "Sand the shelves", notes: "120 grit" }); expect((await loadDay(D))[0].title).toBe("Sand the shelves");
    await H.updateTask(t.id, { when: T }); expect(await day()).toEqual([]);
  });
  it("yesterday's blocks are history", async () => {
    const t = await H.createTask({ title: "Call Dave", when: "2026-12-28", time: "14:00" }); await putTaskOnRiver(t.id, "2026-12-28");
    await H.updateTask(t.id, { when: T }); expect(await day("2026-12-28")).toEqual(HERE);
  });
});

describe("he moves the block, and the task goes along", () => {
  const edit = async (start: string, end: string) => { const b = (await loadDay(D))[0]; return updateBlock(b.id, { title: b.title, start, end, kind: b.kind, icon: b.icon, steps: b.steps.map((s) => ({ label: s.label, value: s.value })) }); };
  it("a new time in its sheet: the task's time (and its buzz) too", async () => {
    const t = await call(), undo = await edit("16:00", "16:30"); expect((await task(t.id)).time).toBe("16:00"); expect(await day()).toEqual(["16:00-16:30 Call Dave open"]);
    await undo(); expect((await task(t.id)).time).toBe("14:00"); expect(await day()).toEqual(HERE);
  });
  it("Tomorrow: the task is for tomorrow", async () => {
    const t = await call(), undo = await moveBlock((await loadDay(D))[0].id); expect((await task(t.id)).when).toBe(T); expect(await day()).toEqual([]); expect(await day(T)).toEqual(HERE);
    await undo(); expect((await task(t.id)).when).toBe(D); expect(await day()).toEqual(HERE); expect(await day(T)).toEqual([]);
  });
  it("done on Today is done on the list; a step un-ticked opens both", async () => {
    const t = await call({ checklist: [{ id: "c1", text: "Find the quote", done: false }] as never }), b = (await loadDay(D))[0], undo = await completeBlock(b.id); expect((await task(t.id)).status).toBe("done");
    await undo(); expect((await task(t.id)).status).toBe("open"); expect(await day()).toEqual(HERE);
    await completeBlock(b.id); await toggleStep(b.steps[0].id); expect((await task(t.id)).status).toBe("open"); expect(await day()).toEqual(HERE);
  });
  it("a slot Perch gave it, moved by hand, doesn't make it an appointment", async () => {
    const t = await H.createTask({ title: "Sand the shelf", when: D }); await putTaskOnRiver(t.id, D, 900); await edit("16:00", "16:30");
    expect((await task(t.id)).time).toBeNull();
  });
  it("a finished block with no steps stays finished when its time is changed", async () => {
    const t = await call(); void t; const b = (await loadDay(D))[0]; await updateBlock(b.id, { title: b.title, start: b.start, end: b.end, kind: b.kind, icon: b.icon, steps: [] });
    await completeBlock(b.id); await updateBlock(b.id, { title: b.title, start: "13:00", end: "13:30", kind: b.kind, icon: b.icon, steps: [] }); expect(await day()).toEqual(["13:00-13:30 Call Dave done"]);
  });
});
