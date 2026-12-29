/* What Perch knows in the everyday-phrases test: made-up facts, dates, lists and bills. Tuesday Dec 29 2026. */
import type { KeptDate } from "../src/lib/dates";
import type { Job } from "../src/lib/jobs";
const FACTS = ["The PF furnace filter is 20x25x4", "The CdA furnace filter is 16x25x1", "The gym door code is 4471", "Seth's extension is 214", "The kitchen shutoff is behind the dishwasher", "Breaker 14 runs the stage lights"];
const job = (id: string, client: string, what: string, x: Partial<Job>): Job => ({ id, client, what, rate: 5000, clock: [], parts: [], day: "2026-12-29", made: 1, ...x });
const date = (id: string, who: string, what: string, md: string): KeptDate => ({ id, who, what, md, year: null, made: 1 });
export const CTX = {
  today: "2026-12-29", bills: ["Power", "Chase Card"], envelopes: ["Groceries", "Dining Out", "Fuel", "Coffee Shops", "Household Supplies", "Entertainment", "Baby & Kids", "Mortgage / Rent"],
  facts: FACTS.map((text, i) => ({ id: "f" + i, text, at: 1, added: "2026-12-01" })) as never,
  lists: [{ name: "Sunday open" }, { name: "Smoker cleaning" }], dates: [date("d1", "Dad", "birthday", "03-03"), date("d2", "", "anniversary", "06-14")],
  debts: [{ id: "v", name: "Visa", kind: "card" as const }],
  jobs: [job("j1", "Smith", "Deck repair", { clock: [{ from: 0, to: null }] }), job("j2", "Jones", "Fence", { doneAt: 5, made: 2 })],
};
