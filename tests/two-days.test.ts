/* One thing on two days (Dec 30): "staff meeting Monday and Wednesday at 9" was one plan on Monday, called "Staff meeting and
   Wednesday". Now each day gets its own, in Talk and in the dump. It's Tuesday, December 29. */
import "fake-indexeddb/auto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { planDump } from "../src/head/dump-sort";
import { inOrder } from "../src/lib/when";
import type { HeadData, HeadSettings } from "../src/head/types";
beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-29T20:00:00Z") }); });
afterAll(() => { vi.useRealTimers(); });
const data = { tasks: new Map(), projects: new Map(), areas: new Map() } as unknown as HeadData, S = { features: {} } as unknown as HeadSettings;
const read = (t: string) => planDump(t, data, S, { nowMin: 720 }).items.map((x) => `${x.title}${x.when ? ` ${x.when.slice(5)}` : ""}${x.due ? ` due ${x.due.slice(5)}` : ""}${x.time ? ` ${x.time}` : ""}`);

describe("each day gets its own", () => {
  it("plans and things to do", () => {
    for (const [said, want] of [
      ["staff meeting Monday and Wednesday at 9 and call Dave", ["Staff meeting 01-04 09:00", "Staff meeting 01-06 09:00", "Call Dave"]],
      ["I have a class Tuesday and Thursday at 6 and text Marty", ["Class 01-05 18:00", "Class 01-07 18:00", "Text Marty"]],
      ["mow the lawn Thursday and Saturday and call Dave", ["Mow the lawn 12-31", "Mow the lawn 01-02", "Call Dave"]],
      ["clean the bathrooms today and tomorrow and call Dave", ["Clean the bathrooms 12-29", "Clean the bathrooms 12-30", "Call Dave"]],
      ["I have practice Monday, Wednesday and Friday at 5 and call Abby", ["Practice 01-04 17:00", "Practice 01-06 17:00", "Practice 01-08 17:00", "Call Abby"]],
    ] as [string, string[]][]) expect(read(said), said).toEqual(want);
  });
  it("a second day that starts something new isn't a list", () => {
    expect(read("haircut Friday and Saturday dinner with Abby at 6")).toEqual(["Haircut 01-01", "Dinner with Abby 01-02 18:00"]);
    expect(read("call Dave Monday and tomorrow I need to get gas")).toEqual(["Call Dave 01-04", "Get gas 12-30"]);
    expect(read("mow the lawn Monday and Tuesday clean the gutters")).toEqual(["Mow the lawn 01-04", "Clean the gutters 01-05"]);
  });
  it("one or the other, or between: by the later one", () => {
    expect(read("call the plumber Monday or Tuesday and text Marty")).toEqual(["Call the plumber due 01-05", "Text Marty"]);
    expect(read("sometime between Monday and Wednesday call the insurance company")).toEqual(["Call the insurance company due 01-06"]);
    expect(read("lunch with Marty Thursday or Friday at noon and call Dave")).toEqual(["Lunch with Marty (or Friday) 12-31 12:00", "Call Dave"]);
  });
  it("every week stays every week", () => {
    const its = planDump("every Monday and Wednesday take out the trash", data, S, { nowMin: 720 }).items; expect(its).toHaveLength(1); expect(its[0].repeat).toBeTruthy();
  });
  it("a list of days goes forward", () => {
    expect(inOrder(["Monday", "Wednesday"], "2026-12-29")).toEqual(["Monday", "next Wednesday"]); expect(inOrder(["tomorrow", "Friday"], "2026-12-29")).toEqual(["tomorrow", "Friday"]);
    expect(inOrder(["Tuesday", "Thursday"], "2026-12-29")).toEqual(["next Tuesday", "next Thursday"]); expect(inOrder(["Thursday", "Friday", "Monday"], "2026-12-29")).toEqual(["Thursday", "Friday", "Monday"]);
  });
});
