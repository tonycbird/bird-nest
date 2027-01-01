import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { bucketSaid } from "../src/lib/bucket-words";
import { understand } from "../src/lib/talk-words";
import { db, type BudgetRow } from "../src/lib/db";
import { doBucket } from "../src/lib/budget";
vi.mock("../src/lib/time", async (orig) => ({ ...(await orig<typeof import("../src/lib/time")>()), today: () => "2027-01-14" }));

const N = ["Groceries", "Dining Out", "Fuel", "Coffee", "Car Repairs", "Household", "Entertainment"];
const say = (s: string, names = N) => { const a = bucketSaid(s, names); return !a ? null : a.do === "move" ? `${a.amount ?? "what it needs"}: ${a.from} > ${a.to}` : a.do === "by" ? `${a.name} ${a.amount > 0 ? "+" : ""}${a.amount}` : a.do === "add" ? `+${a.name}${a.amount != null ? " " + a.amount : ""}` : `${a.name} = ${a.amount}`; };

describe("buckets by voice", () => {
  it("moving money between two he has", () => {
    for (const s of ["Move $40 from dining to groceries", "move 40 dollars from eating out to groceries please", "can you take 40 out of dining out and put it in groceries?", "take 40 from the dining bucket for groceries", "Put $40 in groceries from dining out", "cover groceries with $40 from dining", "shift 40 bucks from restaurants into the grocery budget", "Let's move $40.00 from Dining Out to Groceries."]) expect(say(s), s).toBe("40: Dining Out > Groceries");
    expect(say("move $1,200 from groceries to car repairs")).toBe("1200: Groceries > Car Repairs"); expect(say("move 12.50 from coffee to gas")).toBe("12.5: Coffee > Fuel");
    for (const [w, n] of [["forty dollars", 40], ["twenty-five bucks", 25], ["a hundred", 100], ["two hundred and fifty dollars", 250], ["a thousand dollars", 1000], ["ten", 10], ["fifteen dollars", 15]] as const) expect(say(`move ${w} from dining to groceries`), w).toBe(`${n}: Dining Out > Groceries`);
  });
  it("a new one", () => {
    expect(say("Add a bucket for the dog, 45 a month")).toBe("+Dog 45"); expect(say("add a bucket called date nights with $60")).toBe("+Date nights 60"); expect(say("make a new bucket named camping")).toBe("+Camping"); expect(say("create a budget bucket for Seth's birthday $30 this month")).toBe("+Seth's birthday 30"); expect(say("add an envelope for vet bills, $20")).toBe("+Vet bills 20"); expect(say("new bucket")).toBe("+"); expect(say("add a bucket")).toBe("+"); expect(say("new bucket called Camping")).toBe("+Camping"); expect(say("make a camping bucket with $50")).toBe("+Camping 50"); expect(say("add bucket for dog")).toBe("+Dog");
  });
  it("what one gets", () => {
    for (const s of ["set groceries to $650", "make the grocery budget 650 this month", "change the grocery bucket to 650", "raise groceries to 650 dollars", "bump groceries up to $650 a month", "set groceries to $650 for January"]) expect(say(s), s).toBe("Groceries = 650");
  });
  it("a bit more, a bit less, or whatever it's over by", () => {
    for (const s of ["add $50 to groceries", "put 50 dollars in the grocery bucket", "give groceries $50 more", "add 50 bucks to the grocery budget"]) expect(say(s), s).toBe("Groceries +50");
    expect(say("take $20 out of dining")).toBe("Dining Out -20"); expect(say("take $20 off dining out")).toBe("Dining Out -20"); expect(say("cover dining from groceries")).toBe("what it needs: Groceries > Dining Out"); expect(say("cover eating out with household money")).toBe("what it needs: Household > Dining Out");
    expect(say("add 50 to groceries")).toBeNull(); expect(say("add milk to groceries")).toBeNull(); expect(say("take $40 out of savings", [...N, "Savings"])).toBeNull(); expect(say("take $40 out of the savings bucket", [...N, "Savings"])).toBe("Savings -40"); expect(say("cover the grill with the tarp")).toBeNull();
  });
  it("a bucket that could be on his day needs the money said", () => {
    const more = [...N, "Gym", "Date nights", "Heat", "Kids"]; for (const s of ["move gym to 630", "change gym to 630", "set the heat to 68", "move the gym to 17", "make coffee 15", "bump gym to 1030", "drop the kids at 830", "change date nights to 60"]) expect(say(s, more), s).toBeNull();
    expect(say("set the gym to $30", more)).toBe("Gym = 30"); expect(say("change date nights to 60 dollars", more)).toBe("Date nights = 60"); expect(say("move the gym bucket to 45", more)).toBe("Gym = 45"); expect(say("change fuel to 160")).toBe("Fuel = 160");
  });
  it("everything else stays what it was", () => {
    for (const s of ["move the meeting to 4", "move coffee with Marty to 3", "set coffee to 9", "set an alarm for 6", "take 40 from the ATM for groceries", "move 2 boxes from the shed to the garage", "buy a bucket", "get a mop bucket from Home Depot", "add groceries to the list", "add bucket truck rental to the Smith job", "add a bucket truck to the list", "start a bucket list", "make a bucket list for summer", "add a bucket of paint to the list", "add a mop bucket", "add an envelope for Mom's card", "I need a bucket and a mop", "we need a bucket for the leak in the kitchen", "I need a bucket for the leak", "add a bucket for the leak over the stage", "put a bucket under the sink", "get a bucket for the mop", "we need a new mop bucket", "make coffee at 6", "put gas in the truck", "make dinner 6", "change the fuel filter", "I paid $40 on the Visa", "set up the household tent at 10", "move dining to groceries", "put $40 in savings from the Smith job", "give Dave 40 dollars", "add coffee at 9 tomorrow", "drop the truck off at 8"]) expect(say(s), s).toBeNull();
    expect(bucketSaid("add a bucket for the dog", [])).toBeNull();
  });
  it("in a dump, or two things at once: only when the money is said", () => {
    const part = (s: string) => bucketSaid(s, N, true); expect(part("move 40 from dining to groceries")).toMatchObject({ do: "move" }); expect(part("add a bucket for the dog, $45")).toMatchObject({ do: "add", name: "Dog", amount: 45 }); expect(part("set groceries to $650")).toMatchObject({ do: "set" }); expect(part("cover dining from groceries")).toMatchObject({ do: "move", amount: null });
    for (const s of ["add a bucket for the dog", "make groceries 650", "new bucket", "change fuel to 160"]) expect(part(s), s).toBeNull();
  });
  it("Talk hears it, before it hears a plan or a task", () => {
    const ctx = { today: "2027-01-14", envelopes: N }; expect(understand("Move $40 from dining to groceries", ctx)).toMatchObject({ k: "bucket", act: { do: "move", from: "Dining Out" } }); expect(understand("add a bucket for the dog, 45 a month", ctx)).toMatchObject({ k: "bucket", act: { do: "add", name: "Dog", amount: 45 } });
    expect(understand("move the meeting to 4", ctx).k).not.toBe("bucket"); expect(understand("Buy a bucket and a mop", ctx).k).not.toBe("bucket"); expect(understand("how much is left in the grocery bucket?", ctx)).toMatchObject({ k: "money", q: { q: "env", name: "Groceries" } });
  });
});

describe("in a dump", () => {
  it("the bucket line is Perch's to do; a bucket for the leak isn't", async () => {
    const { planDump } = await import("../src/head/dump-sort"), { doerOf } = await import("../src/lib/dump-do");
    const data = { tasks: new Map(), projects: new Map(), areas: new Map() } as never, S = { features: {} } as never, doer = doerOf({ today: "2027-01-14", nowMin: 720, envelopes: N } as never, [], () => false);
    const rows = (s: string) => planDump(s, data, S, { nowMin: 720, doer }).items.map((x) => `${x.dest === "do" ? "PERCH" : "his"}: ${x.title}${x.dest === "do" ? ` [${x.hint}]` : ""}`);
    expect(rows("Call Dave tomorrow. Move $40 from dining to groceries. Order the filters.")).toEqual(["his: Call Dave", "PERCH: Move $40 from dining to groceries [Moves $40 from Dining Out to Groceries]", "his: Order the filters"]);
    expect(rows("We need a bucket for the leak over the stage. Call the roofer. Get a mop bucket.").every((x) => x.startsWith("his: "))).toBe(true);
  });
});

describe("and does it", () => {
  const row = (r: Partial<BudgetRow> & Pick<BudgetRow, "id" | "kind">): BudgetRow => ({ updated_at: "2027-01-01T00:00:00Z", ...r }), plan = async () => (await db.budget.get("plan:2027-01"))!.amounts!;
  beforeEach(async () => {
    await Promise.all([db.budget.clear(), db.txns.clear(), db.bank.clear()]); await db.bank.put({ key: "status", data: { accounts: [{ account_id: "j", item_id: "i", name: "Joint Checking", subtype: "checking", current: 900, available: 900, updated: Date.now() }], items: [] }, updated_at: "x" });
    await db.budget.bulkPut([row({ id: "env:g", kind: "envelope", key: "g", name: "Groceries", group: "food", order: 0 }), row({ id: "env:d", kind: "envelope", key: "d", name: "Dining Out", group: "food", order: 1 }), row({ id: "plan:2027-01", kind: "plan", month: "2027-01", amounts: { g: 500, d: 100 } }), row({ id: "prefs", kind: "prefs", start: "2027-01" }), row({ id: "sort:a", kind: "sort", txn: "a", categoryId: "g" }), row({ id: "sort:b", kind: "sort", txn: "b", categoryId: "d" })]);
    await db.txns.bulkPut([["a", -530], ["b", -30]].map(([id, amount]) => ({ id: id as string, item_id: "i", account_id: "j", date: "2027-01-05", month: "2027-01", amount: amount as number, name: "", merchant: "X" + id, pending: false, hint: "", updated_at: "x" })));
  });
  it("move, with what's left after, and undo", async () => {
    const r = await doBucket({ do: "move", from: "Dining Out", to: "Groceries", amount: 40 }); expect(r.text).toBe("$40 moved from Dining Out to Groceries. Groceries has $10 left."); expect(await plan()).toEqual({ g: 540, d: 60 }); await r.undo!(); expect(await plan()).toEqual({ g: 500, d: 100 });
    expect((await doBucket({ do: "move", from: "Dining Out", to: "Groceries", amount: 20 })).text).toBe("$20 moved from Dining Out to Groceries. Groceries is still $10 over.");
  });
  it("never more than it has", async () => { expect(await doBucket({ do: "move", from: "Dining Out", to: "Groceries", amount: 90 })).toEqual({ text: "Dining Out only has $70 to give." }); expect((await doBucket({ do: "move", from: "Groceries", to: "Dining Out", amount: 5 })).text).toBe("Groceries has nothing to give."); expect(await plan()).toEqual({ g: 500, d: 100 }); });
  it("cover it: just what it's over by", async () => {
    const r = await doBucket({ do: "move", from: "Dining Out", to: "Groceries", amount: null }); expect(r.text).toBe("$30 moved from Dining Out to Groceries. Groceries has $0 left."); expect(await plan()).toEqual({ g: 530, d: 70 });
    expect((await doBucket({ do: "move", from: "Dining Out", to: "Groceries", amount: null })).text).toBe("Groceries isn't over."); await r.undo!(); expect(await plan()).toEqual({ g: 500, d: 100 });
  });
  it("a bit more, a bit less", async () => {
    await db.budget.put(row({ id: "bill:pay", kind: "bill", type: "income", name: "Pay", amount: 700, cadence: "monthly", dueDay: 15 }));
    const r = await doBucket({ do: "by", name: "Groceries", amount: 50 }); expect(r.text).toBe("Groceries gets $550 in January. It has $20 left."); expect(await plan()).toEqual({ g: 550, d: 100 }); await r.undo!();
    expect((await doBucket({ do: "by", name: "Dining Out", amount: -20 })).text).toBe("Dining Out gets $80 in January. It has $50 left."); expect((await doBucket({ do: "by", name: "Dining Out", amount: -60 })).text).toBe("Dining Out only has $50 to give."); expect((await doBucket({ do: "by", name: "Groceries", amount: 10 })).text).toBe("Groceries gets $510 in January. It's still $20 over.");
  });
  it("add and set", async () => {
    const a = await doBucket({ do: "add", name: "Dog", amount: 45 }); expect(a.text).toBe("Added Dog, with $45 for January."); expect(await plan()).toEqual({ g: 500, d: 100, dog: 45 }); await a.undo!(); expect((await db.budget.get("env:dog"))?.deleted_at).toBeTruthy(); expect(await plan()).toEqual({ g: 500, d: 100 });
    expect((await doBucket({ do: "add", name: "groceries", amount: null })).text).toBe("You already have Groceries."); expect((await doBucket({ do: "add", name: "", amount: null })).text).toMatch(/^What's it for\?/);
    await db.budget.put(row({ id: "env:camp", kind: "envelope", key: "camp", name: "Camping", group: "fun", order: 0, archived: true })); const c = await doBucket({ do: "add", name: "camping", amount: 20 }); expect(c.text).toBe("Camping is back, with $20 for January."); expect(await db.budget.get("env:camp")).toMatchObject({ archived: false, group: "fun" }); await c.undo!(); expect((await db.budget.get("env:camp"))?.archived).toBe(true);
    const s = await doBucket({ do: "set", name: "Groceries", amount: 650 }); expect(s.text).toBe("Groceries gets $650 in January. It has $120 left. January is $750 over what's coming in."); expect((await db.budget.get("plan:2027-01"))?.mine).toEqual({ g: 650 }); await s.undo!(); expect(await plan()).toEqual({ g: 500, d: 100 });
  });
});
