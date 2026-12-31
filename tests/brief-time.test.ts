import { describe, expect, it } from "vitest";
import { briefAt } from "../worker/brief-time";

const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();

describe("the brief waits for the start of his day (Dec 30)", () => {
  const plan = [{ id: "morning:2026-12-31", at: at(31, 6) }, { id: "morning:2027-01-01", at: at(32, 6) }, { id: "shutdown:2026-12-31", at: at(31, 19) }];
  it("written for 5, his day starts at 6: it buzzes at 6", () => {
    expect(briefAt([{ id: "brief:2026-12-31", at: at(31, 5), title: "Work 8–4:30" }], plan)).toEqual([{ id: "brief:2026-12-31", at: at(31, 6), title: "Work 8–4:30" }]);
  });
  it("written late: it goes when it's ready, never back in time", () => {
    expect(briefAt([{ id: "brief:2026-12-31", at: at(31, 6, 20) }], plan)[0].at).toBe(at(31, 6, 20));
  });
  it("no plan for that day: its own time", () => {
    expect(briefAt([{ id: "brief:2027-01-05", at: at(36, 5) }], plan)[0].at).toBe(at(36, 5));
  });
  it("only the brief: a leave-by or a meeting alert never waits", () => {
    const o = [{ id: "o:41", at: at(31, 5, 40) }, { id: "brief:2026-12-31", at: at(31, 5) }];
    expect(briefAt(o, plan).map((x) => x.at)).toEqual([at(31, 5, 40), at(31, 6)]);
  });
});
