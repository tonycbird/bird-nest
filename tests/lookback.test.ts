/* Sunday look-back (X5): last week's numbers. Week being planned starts Mon Jan 4 2027, so last week is Dec 28 to Jan 3. */
import { describe, expect, it } from "vitest";
import { countOf, lookBack, worthIt } from "../src/lib/lookback";
import type { Task } from "../src/head/types";

const T = (title: string, x: Partial<Task> = {}): Task => ({ id: title, title, status: "open", someday: false, grocery: null, priority: "normal", important: false, due: null, projectId: null, est: null, reschedules: 0, createdAt: 1, ...x }) as Task;
const done = (title: string, day: string, x: Partial<Task> = {}) => T(title, { id: title + day, status: "done", doneAt: new Date(day + "T15:00:00").getTime(), ...x });
const START = "2027-01-04", rest = (d: string) => new Date(d + "T12:00:00Z").getUTCDay() === 1;

describe("last week", () => {
  it("counts only the seven days before, the big ones first, repeats once with a count", () => {
    const l = lookBack(START, [
      done("Mop", "2026-12-29"), { ...done("Mop", "2026-12-30") }, done("Send the budget", "2027-01-03", { important: true }),
      done("Old", "2026-12-27"), done("Milk", "2026-12-30", { grocery: { cat: "Dairy", store: null } }), done("Next week", "2027-01-04"),
    ], {}, rest);
    expect(l.done).toEqual(["Send the budget", "Mop (2 times)"]);
    expect(countOf(l)).toBe(3); expect(l.more).toBe(2); expect([l.from, l.to]).toEqual(["2026-12-28", "2027-01-03"]);
  });
  it("never says less than the week before", () => {
    expect(lookBack(START, [done("a", "2026-12-22"), done("b", "2026-12-23"), done("c", "2026-12-30")], {}, rest).more).toBe(0);
    expect(lookBack(START, [done("c", "2026-12-30")], {}, rest).more).toBe(0); // no week before: nothing to compare
  });
  it("days closed; a day off is rest", () => {
    const l = lookBack(START, [], { "2026-12-29": { close: true }, "2026-12-30": { close: true }, "2027-01-04": { close: true } }, rest);
    expect([l.closed, l.workdays]).toEqual([2, 6]); expect(l.dots[0].dot).toBe("rest"); expect(worthIt(l)).toBe(true);
  });
  it("checklists and study count", () => {
    const l = lookBack(START, [], {}, rest, [{ id: "l", name: "Sunday open", steps: [], log: ["2027-01-03", "2026-12-27"] } as never], [{ id: "p", title: "P", due: "2027-02-01", mins: 300, made: 1, taskId: null, log: [{ day: "2026-12-29", mins: 45 }, { day: "2026-12-20", mins: 45 }] }]);
    expect(l.done).toEqual(["Sunday open"]); expect(l.study).toBe(45);
  });
  it("what keeps getting moved: three times or more, still open, three at most", () => {
    const l = lookBack(START, [T("gate", { reschedules: 5 }), T("fence", { reschedules: 3 }), T("ok", { reschedules: 2 }), T("gone", { reschedules: 9, status: "done", doneAt: 1 }), T("later", { reschedules: 4, someday: true }), T("x", { reschedules: 3, createdAt: 2 }), T("y", { reschedules: 3, createdAt: 3 })], {}, rest);
    expect(l.dragging.map((t) => t.title)).toEqual(["gate", "fence", "x"]);
  });
  it("a first week shows nothing", () => { expect(worthIt(lookBack(START, [T("a")], {}, rest))).toBe(false); });
});
