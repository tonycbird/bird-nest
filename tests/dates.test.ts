/* Dates to remember (X5): the words he'd use, the next one, and what to show when. */
import { describe, expect, it } from "vitest";
import { comingUp, dateBuzzes, dateNamed, dateSaid, nameOf, nextOf, sayDate, whenIn, type KeptDate } from "../src/lib/dates";
import { understand } from "../src/lib/talk-words";

const D = (x: Partial<KeptDate>): KeptDate => ({ id: x.id ?? "a", who: "Dad", what: "birthday", md: "03-03", year: null, made: 1, ...x });

describe("said in his words", () => {
  const cases: [string, string, string, string, number | null][] = [
    ["Dad's birthday is March 3", "Dad", "birthday", "03-03", null],
    ["dads birthday is march 3rd", "Dad", "birthday", "03-03", null],
    ["my dad's birthday is the 3rd of March", "Dad", "birthday", "03-03", null],
    ["Our anniversary is June 14, 2022", "", "anniversary", "06-14", 2022],
    ["my birthday is 8/21", "", "birthday", "08-21", null],
    ["Remember that Abby's birthday is May 5th", "Abby", "birthday", "05-05", null],
    ["Mom and Dad's anniversary is October 9", "Mom and Dad", "anniversary", "10-09", null],
    ["Sarah was born May 5, 1998", "Sarah", "birthday", "05-05", 1998],
    ["we got married June 14 2022", "", "anniversary", "06-14", 2022],
    ["Micah's birthday: April 2", "Micah", "birthday", "04-02", null],
    ["my aunt's birthday is on 12/30", "Aunt", "birthday", "12-30", null],
  ];
  it.each(cases)("%s", (said, who, what, md, year) => {
    expect(dateSaid(said)).toEqual({ who, what, md, year });
  });
  it.each(["When is dad's birthday?", "buy a birthday card for dad", "Dad's birthday is soon", "the party is March 3", "dad's birthday is February 30", "plan the birthday party for March 3"])("not a date to keep: %s", (s) => {
    expect(dateSaid(s)).toBeNull();
  });
});

describe("the next one", () => {
  it("this year, today, next year, leap day", () => {
    expect(nextOf(D({}), "2026-12-29")).toEqual({ day: "2027-03-03", days: 64, nth: null });
    expect(nextOf(D({}), "2027-03-03").days).toBe(0);
    expect(nextOf(D({ md: "12-28", year: 1990 }), "2026-12-29")).toMatchObject({ day: "2027-12-28", nth: 37 });
    expect(nextOf(D({ md: "02-29" }), "2027-01-01").day).toBe("2027-02-28");
    expect(nextOf(D({ md: "02-29" }), "2028-01-01").day).toBe("2028-02-29");
  });
  it("names", () => {
    expect(nameOf(D({}))).toBe("Dad's birthday");
    expect(nameOf(D({ who: "", what: "anniversary" }))).toBe("Your anniversary");
    expect(nameOf(D({ who: "James" }))).toBe("James' birthday");
    expect(whenIn({ day: "2027-01-01", days: 3 })).toBe("Friday");
    expect(whenIn({ day: "2027-01-05", days: 7 })).toBe("next Tuesday");
  });
  it("said back", () => {
    expect(sayDate(D({ md: "01-02", year: 1960 }), "2026-12-29")).toBe("Dad's birthday is Jan 2, 4 days away. Dad turns 67.");
    expect(sayDate(D({ who: "", what: "anniversary", md: "06-14", year: 2022 }), "2027-06-14")).toBe("Your anniversary is today. Your 5th.");
    expect(sayDate(D({}), "2026-12-29")).toBe("Dad's birthday is Mar 3, 2 months away.");
  });
});

describe("when it shows", () => {
  const d = D({ md: "01-05" });
  it("from a week ahead until he taps it, then again on the day", () => {
    expect(comingUp([d], "2026-12-28")).toHaveLength(0);
    expect(comingUp([d], "2026-12-29")[0]).toMatchObject({ days: 7, key: "2027:week" });
    const seen = { ...d, seen: ["2027:week"] };
    expect(comingUp([seen], "2027-01-02")).toHaveLength(0);
    expect(comingUp([seen], "2027-01-05")[0].key).toBe("2027:day");
    expect(comingUp([{ ...d, seen: ["2027:week", "2027:day"] }], "2027-01-05")).toHaveLength(0);
    expect(comingUp([{ ...d, seen: ["2027:week", "2027:day"] }], "2027-12-29")).toHaveLength(1);
  });
  it("buzzes a week ahead and on the day, only ones still to come", () => {
    const at = (s: string) => new Date(s).getTime();
    const b = dateBuzzes([d], "2026-12-29", at("2026-12-29T07:00:00"));
    expect(b.map((x) => [x.title, new Date(x.at).getHours()])).toEqual([["Dad's birthday is next Tuesday", 8], ["Dad's birthday is today", 8]]);
    expect(b.every((x) => x.id.length <= 64)).toBe(true);
    expect(dateBuzzes([d], "2026-12-29", at("2026-12-29T09:00:00"))).toHaveLength(1);
    expect(dateBuzzes([D({ md: "06-01" })], "2026-12-29", at("2026-12-29T07:00:00"))).toHaveLength(0);
  });
});

describe("asked in Talk", () => {
  const dates = [D({}), D({ id: "b", who: "", what: "anniversary", md: "06-14" }), D({ id: "c", who: "", md: "08-21" })];
  const ctx = { today: "2026-12-29", bills: [], facts: [], lists: [], dates };
  it("the one he means", () => {
    expect(dateNamed("when is dad's birthday", dates)?.id).toBe("a");
    expect(dateNamed("when's our anniversary", dates)?.id).toBe("b");
    expect(dateNamed("when is my birthday", dates)?.id).toBe("c");
    expect(dateNamed("when is Sam's birthday", dates)).toBeNull();
  });
  it.each([
    ["When is dad's birthday?", "askdate"], ["dad's birthday", "askdate"], ["Dad's birthday is March 3", "keepdate"], ["whose birthday is next?", "ask"], ["forget dad's birthday", "forget"],
    ["buy a birthday card for dad", "task"], ["get dad a birthday present by Friday", "task"],
  ])("%s → %s", (s, k) => { expect(understand(s, ctx as never).k).toBe(k); });
});
