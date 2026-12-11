import "fake-indexeddb/auto";
import { beforeAll, describe, expect, it } from "vitest";
import * as C from "../src/head/core/clearhead.js";
import * as H from "../src/head/store";
import { frame, makeSure, planDump } from "../src/head/dump-sort";

/* Dec 11: his real work dump, dictated with no punctuation, came out as 9 things: "Go through", "Make sure that all this is d…",
   "Go around", "Clean make sure that all t…", "Believe that is all"… The talk about the list is now read as its day and place,
   "make sure" starts a new thing, and "go around and…" is how, not a thing. This is also what Perch falls back to offline. */
const DEC11 = "We are gonna go through and make sure that all this is done this is going to be my work to do list so everything that I need to do today for work I need to go around and make sure all the garbage are clean make sure that all the bathrooms are clean make sure that the kids ministry area is presentable and clean then I need to Do the floors in the lobby and reset the coffee and the hot water Then I believe that is all";
const FRI = "2026-12-11", SAT = "2026-12-12";
let data: Awaited<ReturnType<typeof H.loadData>>, s: Awaited<ReturnType<typeof H.loadSettings>>;
let work = "", home = "";
const plan = (t: string) => planDump(t, data, s).items.map((i) => [i.title, i.dest, i.when, i.areaId === work ? "work" : i.areaId === home ? "home" : null]);
beforeAll(async () => {
  C.setNow(new Date(2026, 11, 11, 11, 9));
  work = await H.createArea({ name: "Work @ Church" });
  home = await H.createArea({ name: "Home" });
  data = await H.loadData(); s = await H.loadSettings();
});

describe("his Dec 11 work dump", () => {
  it("five things, all today, all work", () => {
    expect(plan(DEC11)).toEqual([
      ["Clean all the garbage", "today", FRI, "work"],
      ["Clean all the bathrooms", "today", FRI, "work"],
      ["Make sure the kids ministry area is presentable and clean", "today", FRI, "work"],
      ["Do the floors in the lobby", "today", FRI, "work"],
      ["Reset the coffee and the hot water", "today", FRI, "work"],
    ]);
  });
  it("the opening and the closing become a header", () => {
    expect(frame(DEC11).split("\n")[0]).toBe("work today:");
    expect(frame(DEC11)).not.toMatch(/believe that is all|all this is done|to do list/i);
  });
});

describe("talk about the list", () => {
  it("a day and place said first", () => {
    expect(plan("Okay so tomorrow for home I need to mow the lawn make sure the gutters are clean and take the trash out that's it")).toEqual([
      ["Mow the lawn", "date", SAT, "home"], ["Clean the gutters", "date", SAT, "home"], ["Take out the trash", "date", SAT, "home"],
    ]);
  });
  it("here's what I need to get done… I think that's all", () => {
    expect(plan("Here's what I need to get done today call Chris about the leak order furnace filters and empty the baptismal I think that's all").map((x) => x[0]))
      .toEqual(["Call Chris about the leak", "Order furnace filters", "Empty the baptismal"]);
  });
  it("these are my tasks for Friday at church… that's everything", () => {
    expect(plan("These are my tasks for Friday at church I need to fix the sanctuary door then make sure the coffee bar is stocked then I believe that's everything")).toEqual([
      ["Fix the sanctuary door", "today", FRI, "work"], ["Stock the coffee bar", "today", FRI, "work"],
    ]);
  });
  it("a real thing that starts like an opening is kept", () => {
    expect(plan("I'm gonna go through the garage and toss the old paint").map((x) => x[0])).toEqual(["Go through the garage", "Toss the old paint"]);
    expect(plan("Fix the door. That's all").map((x) => x[0])).toEqual(["Fix the door"]);
    expect(frame("call dave about the quote")).toBe("call dave about the quote");
  });
});

describe("make sure", () => {
  it("a state becomes the doing", () => {
    expect(makeSure("make sure all the garbage are clean")).toBe("clean all the garbage");
    expect(makeSure("make sure that the doors are locked")).toBe("lock the doors");
    expect(makeSure("make sure the dishwasher is emptied")).toBe("empty the dishwasher");
    expect(makeSure("make sure that the building is good to go")).toBe("make sure the building is good to go");
  });
  it("each make sure is its own thing", () => {
    expect(plan("make sure the doors are locked make sure the lights are off make sure that the alarm is set").map((x) => x[0]))
      .toEqual(["Lock the doors", "Make sure the lights are off", "Make sure the alarm is set"]);
  });
});
