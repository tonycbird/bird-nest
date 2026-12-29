import { describe, it, expect } from "vitest";
import { RINGS, weekDots } from "../src/lib/days";
import { isAsk, leftovers, wins } from "../src/screens/CloseDay";
import type { Task } from "../src/head/types";
import type { RiverBlock } from "../src/lib/river";

const mondays = (d: string) => new Date(d + "T12:00:00Z").getUTCDay() === 1;
describe("two rings, and no streak", () => {
  it("his morning with God is not a ring", () => { expect(RINGS.map((r) => r.key)).toEqual(["one", "close"]); });
  it("the week strip, Sunday first", () => {
    const dots = weekDots({ "2026-12-14": { close: true } }, "2026-12-16", mondays);
    expect(dots.map((d) => d.dot)).toEqual(["missed", "closed", "missed", "today", "ahead", "ahead", "ahead"]);
    expect(weekDots({}, "2026-12-16", mondays)[1].dot).toBe("rest");
  });
});

const task = (x: Partial<Task>): Task => ({ id: x.title!, title: "", status: "open", createdAt: 1, notes: "", ...x } as Task);
describe("close the day", () => {
  const day = "2026-12-13";
  const at = new Date(day + "T15:00:00").getTime();
  const tasks = [
    task({ title: "Call Chris", when: day }),
    task({ title: "Order filters", when: "2026-12-11", createdAt: 0 }),
    task({ title: "Next week", when: "2026-12-20" }),
    task({ title: "Milk", when: day, grocery: { cat: "dairy", store: null } }),
    task({ title: "Someday boat", when: day, someday: true }),
    task({ title: "Unlock the gym", notes: "Seth on Slack: can you unlock\n📧 https://theheart.slack.com/archives/C1/p123", when: day }),
    task({ title: "Fixed the door", status: "done", doneAt: at }),
    task({ title: "Old win", status: "done", doneAt: at - 86_400_000 }),
  ];
  it("still open: today and before, not shopping, someday, or Slack asks (those are loose ends)", () => {
    expect(leftovers(tasks, day).map((t) => t.title)).toEqual(["Order filters", "Call Chris"]);
    expect(isAsk(tasks[5])).toBe(true);
  });
  it("wins: today's done tasks, then River blocks he finished (not the routine)", () => {
    const blocks = [{ title: "Youth lunch", status: "done", icon: "people" }, { title: "Shutdown", status: "done", icon: "shutdown" }, { title: "Study", status: "open", icon: "study" }] as RiverBlock[];
    expect(wins(tasks, blocks, day)).toEqual(["Fixed the door", "Youth lunch"]);
  });
});

import { asksToday, needsCount } from "../src/lib/badge";
describe("the icon's number", () => {
  it("only what needs him today", () => {
    expect(needsCount({ invites: 1, confirms: 1, bills: 0, asks: 2, dump: true })).toBe(5);
    expect(needsCount({ invites: 0, confirms: 0, bills: 0, asks: 0, dump: false })).toBe(0);
  });
  it("asks count when they have no day yet or their day has come", () => {
    const ask = (when: string | null, status = "open") => ({ title: "x", status, when, notes: "Seth on Slack: x\n📧 https://theheart.slack.com/archives/C1/p1" }) as unknown as Task;
    expect(asksToday([ask(null), ask("2026-12-13"), ask("2026-12-14"), ask(null, "done"), { title: "plain", status: "open", when: null, notes: "" } as unknown as Task], "2026-12-13")).toBe(2);
  });
});
