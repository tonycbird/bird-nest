import { describe, it, expect } from "vitest";
import { chosenFor, dateChoices, dateDayBuzz, dateDayToday, dateDayWords, dateWeek } from "../src/lib/dateday";
import { understand, preview } from "../src/lib/talk-words";

// Sun Dec 20, Mon Dec 21, Tue Dec 22, Wed Dec 23, 2026.
describe("Date day (It's a date!)", () => {
  it("Sunday picks for the coming Monday or Tuesday; Monday and Tuesday are this week", () => {
    expect(dateWeek("2026-12-20")).toBe("2026-12-21");
    expect(dateWeek("2026-12-21")).toBe("2026-12-21");
    expect(dateWeek("2026-12-22")).toBe("2026-12-21");
    expect(dateWeek("2026-12-23")).toBe("2026-12-28");
    expect(dateChoices("2026-12-20")).toEqual(["2026-12-21", "2026-12-22"]);
    expect(dateChoices("2026-12-22")).toEqual(["2026-12-22"]);
  });
  it("Today: the reminder on the day, a question on Monday or Tuesday when nothing's picked, else nothing", () => {
    const tue = { week: "2026-12-21", day: "2026-12-22" };
    expect(dateDayToday(tue, "2026-12-22")).toBe("today");
    expect(dateDayToday(tue, "2026-12-21")).toBeNull();
    expect(dateDayToday(null, "2026-12-21")).toBe("ask");
    expect(dateDayToday({ week: "2026-12-14", day: "2026-12-15" }, "2026-12-21")).toBe("ask"); // last week's pick doesn't count
    expect(dateDayToday({ week: "2026-12-21", day: null }, "2026-12-21")).toBeNull(); // not this week
    expect(dateDayToday(null, "2026-12-23")).toBeNull();
    expect(chosenFor(tue, "2026-12-20")).toEqual(tue);
  });
  it("one buzz at 9 that morning, only while it's ahead", () => {
    const b = dateDayBuzz({ week: "2026-12-21", day: "2026-12-21" }, "2026-12-20", Date.parse("2026-12-20T20:00:00"));
    expect(b).toHaveLength(1);
    expect(b[0]).toMatchObject({ id: "dateday:2026-12-21", title: "Date day", url: "/?open=today" });
    expect(new Date(b[0].at).getHours()).toBe(9);
    expect(dateDayBuzz({ week: "2026-12-21", day: "2026-12-21" }, "2026-12-21", Date.parse("2026-12-21T10:00:00"))).toEqual([]);
    expect(dateDayBuzz({ week: "2026-12-21", day: null }, "2026-12-20", 0)).toEqual([]);
  });
  it("in Talk: \"date day Tuesday\", \"no date day this week\"", () => {
    expect(dateDayWords("date day Tuesday", "2026-12-20")).toBe("2026-12-22");
    expect(dateDayWords("Date day is today", "2026-12-21")).toBe("2026-12-21");
    expect(dateDayWords("no date day this week", "2026-12-20")).toBeNull();
    expect(dateDayWords("call Dave", "2026-12-20")).toBeUndefined();
    const i = understand("date day monday", { today: "2026-12-20" });
    expect(i).toEqual({ k: "dateday", day: "2026-12-21" });
    expect(preview(i, "2026-12-20")).toBe("Date day · Monday");
  });
});
