/* Job cards (Dec 26): every total adds up, the clock is honest, and the words do what he means. */
import "fake-indexeddb/auto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../src/lib/db";
import { billed, clockFace, hoursOf, invoiceText, jobNamed, jobSaid, jobStore, labor, newJob, owed, partOf, running, spent, startClock, stopClock, total, usd, type Job } from "../src/lib/jobs";
import * as T from "../src/lib/talk";

const store: Record<string, string> = {};
vi.stubGlobal("localStorage", { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } });
const MIN = 60_000, J = (x: Partial<Job> = {}): Job => ({ id: "j", client: "Dave Smith", what: "Deck repair", rate: 5000, clock: [], parts: [], day: "2026-12-29", made: 1, ...x });
const ran = (...mins: number[]) => { let t = 0; return mins.map((m) => { const c = { from: t, to: t + m * MIN }; t = c.to + 10 * MIN; return c; }); };

describe("sums", () => {
  it("to the nearest quarter hour, never less than one, plus his nudge", () => {
    for (const [m, want] of [[1, 15], [22, 15], [23, 30], [130, 135], [180, 180]]) expect(billed(J({ clock: ran(m) }), 0), `${m} min`).toBe(want);
    expect(billed(J(), 0)).toBe(0); expect(billed(J({ clock: ran(60), nudge: -15 }), 0)).toBe(45); expect(billed(J({ clock: ran(15), nudge: -60 }), 0)).toBe(0); expect(billed(J({ clock: ran(40, 50) }), 0)).toBe(90);
  });
  it("labor, one price, materials, total", () => {
    const j = J({ clock: ran(135), parts: [{ id: "1", name: "Deck screws", cents: 3849 }, { id: "2", name: "Lumber", cents: 12000 }] });
    expect(labor(j, 0)).toBe(11250); expect(total(j, 0)).toBe(27099); expect(total({ ...j, flat: 30000 }, 0)).toBe(45849); expect(usd(27099)).toBe("$270.99"); expect(usd(112500)).toBe("$1,125");
  });
  it("the clock runs on, and reads like one", () => { const j = J({ clock: [{ from: 0, to: 60 * MIN }, { from: 90 * MIN, to: null }] }); expect(running(j)).toBe(true); expect(spent(j, 100 * MIN)).toBe(70 * MIN); expect(clockFace(3849_000)).toBe("1:04:09"); expect(hoursOf(60)).toBe("1 hour"); expect(hoursOf(135)).toBe("2.25 hours"); expect(hoursOf(15)).toBe("15 minutes"); });
  it("the text: every number adds up, whatever the job", () => {
    expect(invoiceText(J({ clock: ran(135), parts: [{ id: "1", name: "Deck screws", cents: 3800 }] }), 0)).toBe("Hi Dave, the deck repair is done.\nLabor: 2.25 hours at $50 an hour = $112.50\nMaterials: $38 (deck screws)\nTotal: $150.50\nThank you! Anthony");
    expect(invoiceText(J({ client: "", what: "", flat: 20000 }), 0)).toBe("Hi, all done.\nWork: $200\nTotal: $200\nThank you! Anthony");
    let seed = 3; const r = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    for (let i = 0; i < 500; i++) {
      const j = J({ rate: 1000 + Math.floor(r() * 9000), flat: r() < 0.3 ? Math.floor(r() * 90000) : null, clock: ran(...Array.from({ length: Math.floor(r() * 4) }, () => Math.floor(r() * 200))), nudge: (Math.floor(r() * 5) - 2) * 15, parts: Array.from({ length: Math.floor(r() * 4) }, (_, n) => ({ id: String(n), name: "x", cents: 1 + Math.floor(r() * 20000) })) });
      const cents = (l: string) => Math.round(+l.replace(/.*\$([\d,.]+)(?: \(.*)?$/, "$1").replace(/,/g, "") * 100), t = invoiceText(j, 0).split("\n");
      expect(cents(t.find((l) => l.startsWith("Total"))!)).toBe(t.filter((l) => /^(Labor|Work|Materials)/.test(l)).reduce((n, l) => n + cents(l), 0)); expect(total(j, 0)).toBeGreaterThanOrEqual(0);
    }
  });
  it.each([["Deck screws 38", "Deck screws", 3800], ["38.50 deck screws", "Deck screws", 3850], ["$12 of caulk", "Caulk", 1200], ["lumber $1,240.75", "Lumber", 124075], ["45", "Materials", 4500], ["2x4s 31.20", "2x4s", 3120]])("part: %s", (t, name, cents) => expect(partOf(t)).toEqual({ name, cents }));
  it("no price, no part", () => { expect(partOf("deck screws")).toBeNull(); expect(partOf("")).toBeNull(); });
});
describe("words", () => {
  const smith = J({ id: "s", clock: [{ from: 0, to: null }] }), jones = J({ id: "o", client: "Jones", what: "Fence", doneAt: 5, made: 2 }), both = [smith, jones];
  it.each([
    ["start the Smith job", { do: "start", name: "Smith" }], ["start the Smith job, deck repair", { do: "start", name: "Smith", what: "deck repair" }], ["Start the Harper job: two doors and trim.", { do: "start", name: "Harper", what: "two doors and trim" }], ["clock in at the Harpers", { do: "start", name: "Harpers" }], ["start a job", { do: "start", name: "" }], ["pause", { do: "pause" }], ["taking a lunch break", { do: "pause" }], ["stop the clock", { do: "pause" }],
    ["finish the Smith job", { do: "finish", id: "s" }], ["done with the Smith job", { do: "finish", id: "s" }], ["Jones paid me", { do: "paid", id: "o" }], ["Jones paid cash today", { do: "paid", id: "o" }], ["add deck screws $38 to the Smith job", { do: "part", id: "s", name: "Deck screws", cents: 3800 }],
    ["spent $42.50 on lumber", { do: "part", id: "s", name: "Lumber", cents: 4250 }], ["who hasn't paid me?", { do: "owed" }], ["my jobs", { do: "open", id: null }], ["the Smith job", { do: "open", id: "s" }],
    ["start my morning", null], ["start a 25 minute timer", null], ["paid the power bill", null], ["finish the paper", null], ["order filters", null], ["I got a new job", null], ["add milk to the grocery list", null], ["Seth paid for lunch", null], ["the Smith quote is $4,200", null], ["$12 caulk", { do: "part", id: "s", name: "Caulk", cents: 1200 }],
  ])("%s", (t, want) => expect(jobSaid(t, both, /\?$/.test(t))).toEqual(want));
  it("the one he means", () => { expect(jobNamed("Smith's", both)?.id).toBe("s"); expect(jobNamed("the fence", both)?.id).toBe("o"); expect(jobNamed("harper", both)).toBeNull(); });
  it("nothing running: 'pause' isn't about a job", () => { expect(jobSaid("pause", [jones], false)).toBeNull(); expect(jobSaid("back to work", [{ ...smith, clock: [{ from: 0, to: 5 }] }], false)).toEqual({ do: "resume" }); });
});
describe("a Tuesday, said out loud", () => {
  beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"] }); }); afterAll(() => { vi.useRealTimers(); });
  const at = (hm: string) => vi.setSystemTime(new Date(`2026-12-29T${hm}:00-08:00`)), say = async (t: string) => (await T.say(t)).reply;
  beforeEach(async () => { at("09:00"); await db.delete(); await db.open(); T.clearThread(); });
  it("start, break, back, materials, done, paid", async () => {
    expect((await say("start the Smith job")).text).toBe("Clock's running on Smith."); at("11:00"); expect((await say("lunch break")).text).toMatch(/^Paused Smith at 2:00:00/);
    at("11:30"); expect((await say("back to work")).text).toBe("Back on Smith."); expect((await say("add deck screws $38 to the Smith job")).text).toBe("Deck screws, $38, on Smith. $138 so far.");
    at("12:35"); expect((await say("finish the Smith job")).text).toBe("Smith is done: 3 hours, $188. The text is ready to send."); expect((await say("who hasn't paid me?")).text).toBe("$188 to collect: Smith, $188."); expect((await say("Smith paid")).text).toBe("$188 from Smith, paid. Hold $38 for taxes. Then $68 to cards, $22 to savings, $22 to hunting. $38 for materials is yours back. Does that split work?");
    expect(owed(await jobStore.all())).toHaveLength(0);
  });
  it("one clock at a time; every step has an Undo", async () => {
    await say("start the Smith job"); const before = JSON.stringify(await jobStore.all()); at("10:00");
    const r = await say("start the Jones job"); expect(r.text).toBe("Clock's running on Jones. I stopped Smith."); expect((await jobStore.all()).filter(running)).toHaveLength(1);
    await T.tapChip(r.id, r.chips!.find((c) => c.act === "undo")!); expect(JSON.stringify(await jobStore.all())).toBe(before);
  });
  it("stopping twice, or a job that's gone, breaks nothing", async () => { const { job } = await newJob({ client: "X" }); await startClock(job.id); await stopClock(job.id); await stopClock(job.id); await stopClock("nope"); await startClock("nope"); expect((await jobStore.get(job.id))!.clock).toHaveLength(1); });
});
