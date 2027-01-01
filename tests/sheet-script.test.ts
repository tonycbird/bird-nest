import { beforeEach, describe, expect, test, vi } from "vitest";
import { desk } from "./fixtures/desk";
import { google } from "./fixtures/google";
import { budget, row, tx } from "./sheet-board.test";
import { fromRows } from "../src/lib/budget-rows";
import { kitOf, type SheetTxn } from "../src/lib/sheet-board";
import { sheetScript } from "../src/lib/sheet-script";
import type { BudgetRow } from "../src/lib/db";
import type { Ask } from "../src/lib/sheet-layout";
import { askBuzzAt, askBuzzes, dayOf } from "../worker/sheet";

/* Abby's sheet, end to end on this side of Google: the phone's kit, the helper, and the script drawing into a strict stand-in. */
const at = (iso: string) => Date.parse(iso), HOST = "https://bird-nest.example";
const BUYS: SheetTxn[] = [tx("rent", -1400, "2027-01-02", "Landlord", { hint: "RENT_AND_UTILITIES_RENT" }), tx("w1", -210.4, "2027-01-03", "WinCo"), tx("pz", -140, "2027-01-05", "Pizza Place"), tx("wm", -84.2, "2027-01-06", "Walmart"), tx("evil", -12, "2027-01-06", '=IMPORTXML("http://x","//a")'), tx("sv", -9.5, "2027-01-04", "7-Eleven"), tx("f", 15, "2027-01-04", "WinCo")];
let now = at("2027-01-07T13:12:00Z"), D: ReturnType<typeof desk>, G: ReturnType<typeof google>, key = "", rows: BudgetRow[], fresh: Ask[] = [], down = false;
const pack = (day = dayOf(now), buys = BUYS) => { rows.forEach((r) => { r.updated_at = "2027-01-01T00:00:0" + (n++ % 10) + "Z"; }); return JSON.stringify(kitOf(rows, fromRows(rows, { accounts: [{ account_id: "joint", item_id: "i", name: "Joint Checking", subtype: "checking" }] as never, items: [] }), buys, day)); };
let n = 0;
const col = (tab: string, c: number) => { const s = G.book.tab(tab), last = s.getLastRow(); return Array.from({ length: last }, (_, i) => String(s.cells[i + 1]?.[c]?.v ?? "")); };
const line = (tab: string, words: string) => { const s = G.book.tab(tab), r = G.find(tab, words); return r ? Array.from({ length: 7 }, (_, i) => { const c = s.cells[r]?.[i + 1]; return c?.f ? "ƒ" : c?.v ?? ""; }) : null; };
beforeEach(() => {
  now = at("2027-01-07T13:12:00Z"); D = desk(1400, now - 3600e3); D.buy(...BUYS); rows = budget("2027-01", ["2027-01", "2027-02"]); fresh = []; down = false;
  key = D.d.on(); D.d.kit(pack());
  G = google(sheetScript(key, HOST), (path, k, body) => { if (down) return { status: 503, text: "" }; if (path !== "/api/sheet/board") throw new Error(path); const r = D.d.board(k, body, now); fresh.push(...r.fresh); return r; });
});

describe("the script he pastes", () => {
  test("it has the address and the key, none of the checking notes, and reads in plain words", () => {
    const s = sheetScript(key, HOST); expect(s).toContain(`const PERCH = "${HOST}"`); expect(s).toContain(`const KEY = "${key}"`); expect(s).not.toMatch(/@param|@returns|@type|GoogleAppsScript|__KEY__|__PERCH__/); expect(s).toContain("@OnlyCurrentDoc"); expect(s.length).toBeLessThan(14_000);
    expect(() => sheetScript('sk_"; steal(); "', HOST)).toThrow(); expect(() => sheetScript(key, 'https://x"')).toThrow();
  });
  test("Run: it sets its clock, builds the tabs, and clears away the empty one", () => {
    G.start(); expect(G.triggers).toEqual([{ fn: "refresh", kind: "every 1h" }, { fn: "refresh", kind: "open" }, { fn: "asked", kind: "edit" }]);
    expect(G.book.name).toBe("Our buckets"); expect(G.book.sheets.map((s) => s.name)).toEqual(["Buckets", "Graphs", "Bills", "Purchases", "For the graphs"]); expect(G.book.sheets.map((s) => s.hidden)).toEqual([false, false, false, false, true]); expect(G.book.active.name).toBe("Buckets");
    const b = G.book.tab("Buckets"); expect(b.noGrid).toBe(true); expect([...b.hiddenCols]).toEqual([8, 9]); expect(b.guards[0]).toMatchObject({ warn: true, open: [[1, 6, 1000, 1]] }); expect(b.frozen).toEqual([col("Buckets", 1).indexOf("Bucket") + 1, 1]);
    G.start(); expect(G.triggers, "run twice: still three").toHaveLength(3); expect(G.book.sheets).toHaveLength(5);
  });
  test("the buckets: left, planned and spent, the words for what's over, and what's due", () => {
    G.start(); // $1,400 in the bank, less December's internet, never seen paid expect(col("Buckets", 1).slice(0, 4)).toEqual(["January 2027", "$665 left to spend this month", "The bank has $1,335 to last until payday, Friday, Jan 8, after bills.", "Updated Thursday, Jan 7, 5:12 AM."]);
    expect(line("Buckets", "Groceries")).toEqual(["Groceries", 404.6, "ƒ", 600, 195.4, "", ""]); expect(line("Buckets", "Dining Out")).toEqual(["Dining Out", -20, "ƒ", 120, 140, "", ""]);
    expect(line("Buckets", "Rent")!.slice(0, 5)).toEqual(["Rent", 0, "paid ✓", 1400, 1400]); expect(line("Buckets", "Internet")!.slice(0, 5)).toEqual(["Internet", 65, "due Jan 28", 65, 0]);
    const s = G.book.tab("Buckets"), r = G.find("Buckets", "Dining Out"), g = G.find("Buckets", "Groceries"); expect(s.at(r, 2).format).toContain('" over"'); expect(s.at(r, 1).bg).toBe("#FFF1D6"); expect(s.at(g, 6).bg).toBe("#EAF0FF"); expect(s.at(g, 3).f).toMatch(/^=SPARKLINE\(\{404\.6,195\.4\},\{"charttype","bar";"max",600;/);
    const t = line("Buckets", "All buckets")!; expect(t[1]).toBeCloseTo((t[3] as number) - (t[4] as number), 2); expect(col("Buckets", 1)).toContain("Want your own notes or math? Add a tab. Perch leaves it alone.");
    expect(col("Buckets", 1).some((x) => /^3 purchases \(\$106\) not in a bucket yet\.$/.test(x)), "Walmart, 7-Eleven and the odd one").toBe(true);
  });
  test("bank text is only ever text: no formula, no date", () => {
    G.start(); const r = G.find("Purchases", "IMPORTXML", 2), c = G.book.tab("Purchases").at(r, 2); expect(c.f).toBeUndefined(); expect(c.v).toBe('\u200b=IMPORTXML("http://x","//a")'); expect(c.format).toBe("@"); expect(line("Purchases", "Jan 2")!.slice(0, 4)).toEqual(["Jan 2", "Landlord", 1400, "Rent"]);
    for (const s of G.book.sheets) s.cells.forEach((row) => row?.forEach((x) => { if (x?.f) expect(x.f).toMatch(/^=SPARKLINE\(\{[\d.,]+\},\{"charttype","bar";"max",[\d.]+;"color1","#[0-9A-F]{6}";"color2","#[0-9A-F]{6}"\}\)$/); }));
  });
  test("the graphs: what's left in each bucket, and day by day; month by month once there are two", () => {
    G.start(); const g = G.book.tab("Graphs"); expect(g.charts.map((c) => [c.type, c.stacked, c.opt.title, c.headers])).toEqual([["BAR", true, "What's left in each bucket", 1], ["LINE", false, "Left to spend, day by day", 1]]);
    const d = G.book.tab("For the graphs"), at0 = (r: number, c: number) => d.cells[r]?.[c]?.v; expect([at0(1, 1), at0(1, 2), at0(1, 3), at0(1, 4)]).toEqual(["Bucket", "Left", "Spent", "Over"]); expect(at0(2, 1)).toBe("Groceries");
    const [r, c, nr, nc] = g.charts[1].ranges[0]; expect([r, c, nr, nc]).toEqual([1, 6, 32, 3]); expect(at0(8, 7)).toBeTypeOf("number"); expect(at0(9, 7), "tomorrow is blank, so the line stops today").toBe(""); expect(at0(32, 8)).toBe(0);
    expect(g.charts[0].at[0] + Math.ceil(g.charts[0].opt.height / 21)).toBeLessThan(g.charts[1].at[0]);
    now = at("2027-02-09T14:00:00Z"); D.bank(900, now - 1000); D.d.kit(pack()); expect(G.refresh()).toBe(true); expect(g.charts.map((x) => x.type)).toEqual(["BAR", "LINE", "COLUMN"]); expect([at0(1, 10), at0(2, 10), at0(3, 10)]).toEqual(["Month", "January", "February"]);
  });
  test("nothing new: nothing drawn; a new purchase: drawn, and the graphs aren't made again", () => {
    G.start(); const b = G.book.tab("Buckets"), g = G.book.tab("Graphs"), w = b.writes, first = g.charts[0]; now += 3600e3; expect(G.refresh()).toBe(true); expect(b.writes).toBe(w);
    D.buy(tx("w2", -50, "2027-01-07", "WinCo")); now += 3600e3; G.refresh(); expect(line("Buckets", "Groceries")!.slice(0, 5)).toEqual(["Groceries", 354.6, "ƒ", 600, 245.4]); expect(col("Buckets", 1)).toContain("Updated Thursday, Jan 7, 7:12 AM."); expect(g.charts[0]).toBe(first);
  });
  test("the next morning, with no phone open", () => {
    G.start(); now = at("2027-01-09T12:40:00Z"); D.bank(3500, now - 1e6); D.buy(tx("pay", 2300, "2027-01-08", "", { name: "PAYROLL", hint: "INCOME_WAGES" }), tx("w3", -30, "2027-01-08", "WinCo")); G.refresh();
    expect(col("Buckets", 1)[3]).toBe("Updated Saturday, Jan 9, 4:40 AM."); expect(line("Buckets", "Groceries")![4]).toBe(225.4); expect(col("Buckets", 1)[2]).toMatch(/^The bank has \$[\d,]+ to last until payday, Friday, Jan 22, after bills\.$/);
  });
  test("a bank that's gone quiet is said, not hidden", () => { now = at("2027-01-12T14:00:00Z"); G.start(); expect(col("Buckets", 1).find((x) => x.startsWith("Updated"))).toBe("Updated Tuesday, Jan 12, 6:00 AM. The bank last checked in Thursday, Jan 7, 4:12 AM, so this may be behind."); });
  test("before he starts a month, and before it begins", () => {
    rows = budget(null, []); n = 9; D.d.kit(pack()); G.start(); expect(col("Buckets", 1)[1]).toMatch(/^Nothing here yet/); expect(G.book.sheets.map((s) => s.name)).toEqual(["Buckets"]);
    rows = budget("2027-02", ["2027-02"]); rows.forEach((r) => { r.updated_at = "2027-01-02T00:00:00Z"; }); D.d.kit(JSON.stringify(kitOf(rows, fromRows(rows, { accounts: [{ account_id: "joint", subtype: "checking", name: "Joint" }] as never, items: [] }), BUYS, "2027-01-07"))); G.refresh();
    expect(col("Buckets", 1).slice(0, 3)).toEqual(["February 2027", "The plan", "February hasn't started yet. $4,600 coming in, $2,605 planned."]); expect(G.book.tab("Graphs").charts.map((c) => c.type)).toEqual(["BAR"]);
  });
  test("her own tab is hers; a tab she renames is still found; one name taken gets another", () => {
    G.book.api.insertSheet("Bills", 0); G.book.tab("Bills").at(1, 1).v = "mine"; G.start(); expect(G.book.sheets.map((s) => s.name)).toContain("Bills 2"); expect(G.book.tab("Bills").at(1, 1).v).toBe("mine");
    G.book.tab("Buckets").name = "Our money"; D.buy(tx("w2", -50, "2027-01-07", "WinCo")); G.refresh(); expect(G.book.sheets.filter((s) => /Buckets|Our money/.test(s.name))).toHaveLength(1); expect(line("Our money", "Groceries")![4]).toBe(245.4);
  });
  test("fewer lines than before: nothing left over underneath; purchases turned off: that tab goes, her own stays", () => {
    G.start(); G.book.api.insertSheet("Abby", 0); const was = col("Buckets", 1).length; rows = rows.filter((r) => !["env:gifts", "env:car", "env:fuel"].includes(r.id)); rows.push(row({ id: "x", kind: "mark", month: "2020-01" })); n = 9; const k = JSON.parse(pack()); k.rev = "2028"; D.d.kit(JSON.stringify(k)); G.refresh();
    expect(col("Buckets", 1).length).toBeLessThan(was); expect(col("Buckets", 1).filter((x) => x.startsWith("Want your own"))).toHaveLength(1); D.d.options({ purchases: false }); G.refresh(); expect(G.book.sheets.map((s) => s.name)).toEqual(["Abby", "Buckets", "Graphs", "Bills", "For the graphs"]);
  });
  test("turned off in Perch: it stops asking", () => { G.start(); D.d.off(); expect(G.refresh()).toBe(false); expect(G.triggers).toEqual([]); });
  test("a wrong key, or an older one, opens nothing", () => { expect(D.d.board("sk_nope", {}, now).status).toBe(401); const old = key; expect(D.d.on()).toBe(old); const next = D.d.on(true); expect(next).not.toBe(old); expect(D.d.board(old, {}, now).status).toBe(401); expect(D.d.board(next, {}, now).status).toBe(200); expect(D.d.board("", {}, now).status).toBe(401); D.d.off(); expect(D.d.board("", {}, now).status).toBe(401); });
  test("Perch can't be reached: it says so when he runs it, and the sheet keeps what it has", () => { down = true; expect(() => G.start()).toThrow(/copy the script again/); down = false; G.start(); down = true; const was = col("Buckets", 1); expect(G.refresh()).toBe(false); expect(col("Buckets", 1)).toEqual(was); });
});

describe("her questions", () => {
  const ask = (words: string, q: string, tab = "Buckets", c = 6) => { const r = G.find(tab, words, tab === "Buckets" ? 1 : 2); G.type(tab, r, c, q); return r; };
  test("typed in the blue column: it goes to him right away, about that bucket", () => {
    G.start(); const r = ask("Dining Out", "  Why is this over?  "); expect(G.book.tab("Buckets").at(r, 7).v).toBe("Sent to Anthony."); expect(fresh.map((a) => [a.k, a.label, a.q])).toEqual([["b:dining", "Dining Out", "Why is this over?"]]);
    now += 60e3; G.refresh(); expect(line("Buckets", "Dining Out")!.slice(5)).toEqual(["Why is this over?", "Anthony has it."]); expect(fresh, "asked once, not every hour").toHaveLength(1);
  });
  test("his answer lands next to it; asking again on that line is a new question", () => {
    G.start(); ask("Dining Out", "Why is this over?"); D.d.answer(fresh[0].id, "Date night, and pizza for the crew.", now); G.refresh(); expect(line("Buckets", "Dining Out")!.slice(5)).toEqual(["Why is this over?", "Date night, and pizza for the crew."]);
    now += 60e3; ask("Dining Out", "Can we cut back?"); expect(fresh.map((a) => a.q)).toEqual(["Why is this over?", "Can we cut back?"]); expect(D.d.asks()).toHaveLength(1); G.refresh(); expect(line("Buckets", "Dining Out")![6]).toBe("Anthony has it.");
  });
  test("still wording it: one question, not three", () => { G.start(); ask("Fuel", "How"); ask("Fuel", "How much do"); ask("Fuel", "How much do we drive?"); expect(fresh).toHaveLength(1); expect(D.d.asks().map((a) => a.q)).toEqual(["How much do we drive?"]); });
  test("taken back: emptied, and it's gone from his phone", () => { G.start(); const r = ask("Fuel", "Never mind?"); G.type("Buckets", r, 6, ""); expect(D.d.asks()).toEqual([]); expect(G.book.tab("Buckets").at(r, 7).v).toBe(""); });
  test("no signal: it says so, and the hourly look sends it", () => { G.start(); down = true; const r = ask("Fuel", "Is this gas or the truck?"); expect(G.book.tab("Buckets").at(r, 7).v).toBe("Not sent yet. It goes with the next update."); down = false; now += 3600e3; G.refresh(); expect(fresh.map((a) => a.q)).toEqual(["Is this gas or the truck?"]); expect(line("Buckets", "Fuel")![5]).toBe("Is this gas or the truck?"); });
  test("about one purchase, one bill, or anything", () => {
    G.start(); ask("Walmart", "What was this?", "Purchases", 5); const s = G.book.tab("Bills"), r = G.find("Bills", "Internet", 2); G.type("Bills", r, 5, "Can we switch?"); ask("Something else?", "Can we do a date night Friday?");
    expect(fresh.map((a) => [a.k, a.label])).toEqual([["t:wm", "Walmart, Jan 6, $84.20"], ["i:net|2027-01-28", "Internet, Jan 28"], ["any", "Something else"]]); void s;
  });
  test("a question about something no longer listed stays, at the bottom", () => {
    G.start(); ask("Walmart", "What was this?", "Purchases", 5); now = at("2027-02-09T14:00:00Z"); D.bank(900, now - 1000); D.d.kit(pack("2027-02-09")); G.refresh(); expect(line("Buckets", "Walmart, Jan 6, $84.20")!.slice(5)).toEqual(["What was this?", "Anthony has it."]);
    D.d.answer(D.d.asks()[0].id, "Diapers.", now); now += 22 * 864e5; D.bank(900, now - 1000); G.refresh(); expect(line("Buckets", "Walmart, Jan 6, $84.20"), "answered three weeks ago: tidied").toBeNull(); expect(fresh, "and it isn't asked again").toHaveLength(1); G.refresh(); expect(fresh).toHaveLength(1);
  });
  test("what she types is only ever text, and typing anywhere else sends nothing", () => { G.start(); ask("Fuel", '=HYPERLINK("http://x")'); G.refresh(); const r = G.find("Buckets", "Fuel"), c = G.book.tab("Buckets").at(r, 6); expect(c.f).toBeUndefined(); expect(c.v).toBe('\u200b=HYPERLINK("http://x")'); G.refresh(); expect(fresh).toHaveLength(1); const calls = G.calls.length; G.type("Buckets", r, 2, "5"); expect(G.calls.length).toBe(calls); });
  test("a flood is held to sixty a day", () => { const said = Array.from({ length: 150 }, (_, i) => [`b:x${i}`, "X", "q" + i]); expect(D.d.board(key, { said, now: true }, now).fresh).toHaveLength(60); expect(D.d.board(key, { said: [["zzz", "", "no"], "junk", [1, 2, 3], null] }, now).fresh).toEqual([]); });
  test("the buzz: who, about what, and never at night", () => {
    const a = { id: "q1", k: "b:dining", label: "Dining Out", q: "Why is this over?", at: 0 }; expect(askBuzzes([a], at("2027-01-07T18:00:00Z"))).toEqual([{ id: "ask:q1", at: at("2027-01-07T18:00:00Z"), title: "Abby asks", body: "Dining Out: Why is this over?", tag: "ask-q1", url: "/?open=asks" }]);
    expect(askBuzzes([{ ...a, k: "any" }], now)[0].body).toBe("Why is this over?");
    for (const [asked, buzz] of [["2027-01-08T05:30:00Z", "2027-01-08T15:00:00Z"], ["2027-01-08T10:00:00Z", "2027-01-08T15:00:00Z"], ["2027-01-08T14:45:00Z", "2027-01-08T14:45:00Z"], ["2027-07-08T04:10:00Z", "2027-07-08T14:00:00Z"]]) expect(new Date(askBuzzAt(at(asked))).toISOString(), asked).toBe(new Date(buzz).toISOString());
  });
});

describe("the kit", () => {
  test("a Mac that slept for a week can't put old numbers over new ones; nonsense is turned away", () => {
    const k = (rev: string, name: string) => JSON.stringify({ ...JSON.parse(pack()), rev, name }); expect(D.d.kit(k("2027-01-05", "a"))).toEqual({ ok: true, kept: true }); expect(D.d.kit(k("2027-01-04", "b"))).toEqual({ ok: true, kept: false }); expect(D.d.kit(k("2027-01-05", "c"))).toEqual({ ok: true, kept: true });
    for (const bad of ["", "{}", "[]", "null", '{"v":2}', "not json"]) expect(D.d.kit(bad)).toEqual({ ok: false });
  });
  test("the phone hears how it's going", () => { expect(D.d.info()).toMatchObject({ on: true, at: 0, kit: true, purchases: true, asks: [] }); G.start(); expect(D.d.info().at).toBe(now); D.d.board(key, { have: "", err: "TypeError: x" }, now); expect(D.d.info().err).toBe("TypeError: x"); });
});
void vi;
