import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import * as C from "../src/head/core/clearhead.js";
import { findRange, parseQuick } from "../src/head/ranges";
import { db } from "../src/lib/db";
import { freeIn, laneOf } from "../src/lib/slots";
import * as H from "../src/head/store";

const THU = "2026-11-19";
const at = (h: number, m = 0) => h * 60 + m;
beforeEach(async () => { C.setNow(new Date(2026, 10, 19, 7, 0)); await db.delete(); await db.open(); });

describe("a time range is a start and a length", () => {
  const r = (t: string) => { const x = findRange(t); return x && `${x.from}-${x.to}`; };
  it("reads the ways he says it", () => {
    expect(r("Dance rehearsal tonight 6-7")).toBe("18:00-19:00");
    expect(r("Dance rehearsal 6-7pm")).toBe("18:00-19:00");
    expect(r("Christmas rehearsal 6pm-7pm today")).toBe("18:00-19:00");
    expect(r("Staff thing 11-1pm")).toBe("11:00-13:00");
    expect(r("Bid walk-through tomorrow 9:30 to 11")).toBe("09:30-11:00");
    expect(r("Meet Thomas 6–7am Wednesday")).toBe("06:00-07:00");
    expect(r("Lunch with Abby 12-1 today")).toBe("12:00-13:00");
  });
  it("leaves counts and dates alone", () => {
    expect(r("Buy 6-7 bags of mulch")).toBeNull();
    expect(r("2x4s 8-10 ft")).toBeNull();
  });
  it("quick add: the time, the length, a clean title, a colored mark where he typed it", () => {
    const p = parseQuick("Dance rehearsal tonight 6-7", {});
    expect(p.title).toBe("Dance rehearsal");
    expect(p.fields).toMatchObject({ when: THU, time: "18:00", est: 60 });
    const tok = p.tokens.find((t) => t.type === "time")!;
    expect("Dance rehearsal tonight 6-7".slice(tok.start, tok.end)).toBe("6-7");
    expect(tok.label).toBe("6–7pm");
  });
});

describe("where a task belongs", () => {
  it("calls wait for the drive, home for free time, class for study, the rest is work", () => {
    expect(laneOf({ title: "Call Thomas about Dec 2", grocery: null })).toBe("call");
    expect(laneOf({ title: "Mow the lawn", grocery: null })).toBe("home");
    expect(laneOf({ title: "Read chapter 6", grocery: null })).toBe("study");
    expect(laneOf({ title: "Fix the gate latch", grocery: null }, "Handyman Business")).toBe("handyman");
    expect(laneOf({ title: "Order furnace filters for the sanctuary", grocery: null })).toBe("work");
    expect(laneOf({ title: "Schedule the carpet cleaners", grocery: null })).toBe("work");
  });
});

describe("open time", () => {
  it("free stretches go around meetings", () => {
    expect(freeIn({ from: at(8), to: at(16, 30) }, [{ from: at(8, 30), to: at(9, 30) }, { from: at(12), to: at(13) }]))
      .toEqual([{ from: at(8), to: at(8, 30) }, { from: at(9, 30), to: at(12) }, { from: at(13), to: at(16, 30) }]);
  });
});

describe("the dump reads dates that are the topic, not the day", () => {
  it("'text Thomas about Dec 2 details' is for today, about Dec 2", async () => {
    const { planDump } = await import("../src/head/dump-sort");
    const data = await H.loadData();
    const s = await H.loadSettings();
    const it = planDump("text Thomas about Dec 2 details today", data, s).items[0];
    expect(it.title).toMatch(/Dec 2/);
    expect(it.dest).toBe("today");
  });
  it("'dance rehearsal tonight 6-7' lands at 6 for an hour", async () => {
    const { planDump } = await import("../src/head/dump-sort");
    const it = planDump("dance rehearsal tonight 6-7", await H.loadData(), await H.loadSettings()).items[0];
    expect([it.title, it.time, it.est, it.dest]).toEqual(["Dance rehearsal", "18:00", 60, "event"]);
  });
});

describe("how long, said in words", () => {
  it("'30 min', 'for an hour', '1.5 hours', '2 hrs' become the length; the title stays clean", () => {
    const q = (t: string) => { const p = parseQuick(t, {}); return [p.title, p.fields.est]; };
    expect(q("Order furnace filters for the sanctuary 30 min")).toEqual(["Order furnace filters for the sanctuary", 30]);
    expect(q("Walk the roof with Bobby for an hour")).toEqual(["Walk the roof with Bobby", 60]);
    expect(q("Bid 1.5 hours tomorrow")).toEqual(["Bid", 90]);
    expect(q("Paint trim 2 hrs")).toEqual(["Paint trim", 120]);
    expect(q("Buy 4 mowers")).toEqual(["Buy 4 mowers", undefined]);
    expect(parseQuick("call the bank in 2 hours", {}).fields.est).toBeUndefined();
  });
});

