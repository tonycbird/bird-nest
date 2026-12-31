/* A thing goes into a project when he names it (Dec 30). With "Truck bed build", "Gym door" and "Smith bathroom remodel" on his list,
   "wash the truck", "lock the door" and "clean the bathrooms" went into them, and the rest of the sentence went along. */
import "fake-indexeddb/auto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { planDump } from "../src/head/dump-sort";
import type { HeadData, HeadSettings } from "../src/head/types";
beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-29T20:00:00Z") }); });
afterAll(() => { vi.useRealTimers(); });

const areas = new Map([["a1", "Handyman Business"], ["a2", "Day Job"], ["a3", "Theology Degree"], ["a4", "Personal Projects"], ["a5", "Family & Home"], ["a6", "Church"]].map(([id, name]) => [id, { id, name }]));
const LIST: [string, string, string?][] = [["Shed build", "a4"], ["Backyard redo", "a5"], ["Jon Wolfe kitchen", "a1", "Jon Wolfe"], ["Truck bed build", "a4"], ["Battery lamps", "a4"], ["Handyman ads", "a1"], ["Land search", "a5"], ["Smith bathroom remodel", "a1"], ["Kids ministry", "a6"], ["Garage butcher shop", "a4"], ["California trip", "a5"], ["Gym door", "a2"]];
const projects = new Map(LIST.map(([name, areaId, client], n) => [`p${n}`, { id: `p${n}`, name, status: "active", areaId, ...(client ? { client: { name: client } } : {}) }]));
const data = { tasks: new Map(), projects, areas } as unknown as HeadData, S = { features: {} } as unknown as HeadSettings;
const read = (t: string) => planDump(t, data, S, { nowMin: 720 }).items.filter((x) => x.dest !== "shop").map((x) => `${x.title}${x.projectId ? ` {${(projects.get(x.projectId) as { name: string }).name}}` : ""}`);

describe("his projects, by name", () => {
  it("named: it goes there", () => {
    for (const [said, want] of [
      ["work on the shed", "Shed build"], ["get 2 by 4s for the shed", "Shed build"], ["finish the drywall mud in the shed", "Shed build"], ["order the metal for the shed roof", "Shed build"], ["rototill the backyard", "Backyard redo"],
      ["finish the trim at Jon Wolfe's", "Jon Wolfe kitchen"], ["send Wolfe the invoice", "Jon Wolfe kitchen"], ["call Jon about the tile", "Jon Wolfe kitchen"], ["deposit the check from the Smiths", "Smith bathroom remodel"], ["put the lumber on the Smith job", "Smith bathroom remodel"],
      ["measure the truck bed", "Truck bed build"], ["solder the battery lamps", "Battery lamps"], ["call about the land", "Land search"], ["write the kids ministry schedule", "Kids ministry"], ["price a grinder for the butcher shop", "Garage butcher shop"],
      ["book the flights for California", "California trip"], ["fix the gym door", "Gym door"], ["paint the door in the gym", "Gym door"],
    ]) expect(read(said)[0], said).toMatch(new RegExp(`\\{${want}\\}$`));
  });
  it("only a word in common: it stays his", () => {
    for (const said of ["wash the truck", "change the oil in the truck", "take my vitamins", "lock up the shop", "clean the garage", "clean the bathrooms", "fix the door on the women's bathroom", "get the kids ready", "mop the kitchen", "mop the gym", "cancel the gym membership",
      "get the baby to bed", "put the patio furniture in the shed", "find the extension cords in the shed", "sweep out the shed", "mow the backyard", "change the smoke detector batteries", "pick my parents up when their flight lands", "take a trip to the dump", "print the coloring pages for the kids church lesson"])
      expect(read(said).join(" | "), said).not.toMatch(/\{/);
  });
  it("the rest of the breath doesn't go along, except what's plainly the same job", () => {
    expect(read("deposit the check from the Smiths and call the vet and mow the lawn")).toEqual(["Deposit the check from the Smiths {Smith bathroom remodel}", "Call the vet", "Mow the lawn"]);
    expect(read("finish the trim at Jon Wolfe's and touch up the paint and send him the final invoice and call Abby")).toEqual(["Finish the trim at Jon Wolfe's {Jon Wolfe kitchen}", "Touch up the paint {Jon Wolfe kitchen}", "Send Jon Wolfe the final invoice {Jon Wolfe kitchen}", "Call Abby"]);
    expect(read("finish the invoice for the Smiths and start the estimate for the Garcias")).toEqual(["Finish the invoice for the Smiths {Smith bathroom remodel}", "Start the estimate for the Garcias"]);
  });
  it("said as what's next is about, in the middle of a breath", () => {
    expect(read("call Dave and for the backyard project rent the sod cutter and text Abby")).toEqual(["Call Dave", "Rent the sod cutter {Backyard redo}", "Text Abby"]);
    expect(read("text Marty and on the shed I need to do the trim and the door and then pick up the mail")).toEqual(["Text Marty", "Do the trim and the door {Shed build}", "Pick up the mail"]);
    expect(read("for the bathroom project order the vanity and call the plumber")).toEqual(["Order the vanity {Smith bathroom remodel}", "Call the plumber {Smith bathroom remodel}"]);
    const its = planDump("call Dave and for the Miller project order the trim and text Abby", data, S, { nowMin: 720 }).items; expect(its.map((x) => [x.title, x.notes])).toEqual([["Call Dave", null], ["Order the trim", "For the Miller project."], ["Text Abby", null]]);
  });
  it("what happened isn't a heading: “the Smiths called…”", () => {
    expect(read("the Smiths called they want a quote on a pergola so go measure it Thursday after work")).toEqual(["The Smiths want a quote on a pergola {Smith bathroom remodel}", "Measure it after work {Smith bathroom remodel}"]);
  });
  it("a capital at the start of a project's name isn't a person", () => {
    expect(read("fix the thermostat in the kids wing and go to the gym")).toEqual(["Fix the thermostat in the kids wing", "Go to the gym"]);
    expect(read("call smith about the vanity")[0]).toBe("Call Smith about the vanity {Smith bathroom remodel}");
  });
  it("typed as a list under its name, everything under it is his project's", () => {
    expect(read("Backyard:\n- rototill the left side\n- call the sprinkler guy\n- buy boards\n\nCall Abby")).toEqual(["Rototill the left side {Backyard redo}", "Call the sprinkler guy {Backyard redo}", "Buy boards {Backyard redo}", "Call Abby"]);
    expect(read("- call Dave\n- mow the lawn\n- Backyard: rent the sod cutter")).toEqual(["Call Dave", "Mow the lawn", "Rent the sod cutter {Backyard redo}"]);
  });
});
