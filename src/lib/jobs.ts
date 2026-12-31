/* Job cards (Dec 26): his Tuesdays. Start the clock at a job, snap a before and after, note what he bought, and at the end
   the total is ready to text. Each job is its own saved row ("job:<id>"). His hours are billed to the nearest quarter hour,
   and he can nudge it. Money is kept in cents. */
import { itemStore, newId, type Item } from "./items";
import { setSetting } from "./settings";
import { db } from "./db";
import { today as todayKey } from "./time";
import { minsSaid } from "./when";
import { joy } from "./joy";

export interface JobPart { id: string; name: string; cents: number }
export interface Job extends Item {
  client: string; what: string; phone?: string; address?: string; notes?: string;
  rate: number;                                  // cents an hour
  flat?: number | null;                          // a price for the whole job instead of hours (cents)
  clock: { from: number; to: number | null }[];  // the last one open = running
  nudge?: number;                                // minutes he added or took off
  parts: JobPart[]; photos?: string[];
  day: string; made: number; doneAt?: number | null; sentAt?: number | null; paidAt?: number | null;
  quote?: Quote | null;                          // what he told them it'd be (Dec 29)
  no?: number;                                   // the invoice's number, given when it's finished
  split?: import("./job-money").JobSplit;        // where the money goes, once paid
  later?: string;                                // don't ask about it before this day
  on?: string;                                   // the day he put it on
}
export interface Quote { hours: number; materials: number; day: string; sentAt?: number | null; yesAt?: number | null }
export const jobStore = itemStore<Job>("job");
export const useJobs = () => jobStore.use();
export const RATE = 5000; // his rate, until he changes it
export async function myRate(): Promise<number> { return ((await db.settings.get("jobrate"))?.value as number | undefined) ?? RATE; }

/* ---------- sums (pure) ---------- */
export const running = (j: Job) => !!j.clock.length && j.clock[j.clock.length - 1].to == null;
export const spent = (j: Job, now: number) => j.clock.reduce((n, c) => n + Math.max(0, (c.to ?? now) - c.from), 0);
/** Minutes he'll charge for: the nearest quarter hour (never less than one once he's started), plus his nudge. */
export function billed(j: Job, now: number): number {
  const ms = spent(j, now); if (!ms && !j.nudge) return 0;
  return Math.max(0, Math.max(ms ? 15 : 0, Math.round(ms / 60_000 / 15) * 15) + (j.nudge ?? 0));
}
export const labor = (j: Job, now: number) => (j.flat != null ? j.flat : Math.round((billed(j, now) / 60) * j.rate));
export const partsSum = (j: Job) => j.parts.reduce((n, p) => n + p.cents, 0);
export const total = (j: Job, now: number) => labor(j, now) + partsSum(j);
export const usd = (c: number) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
export const hoursOf = (min: number) => min < 60 ? `${min} minutes` : `${+(min / 60).toFixed(2)} ${min === 60 ? "hour" : "hours"}`;
/** "1:04:09" while it runs. */
export function clockFace(ms: number): string { const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return `${h}:${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; }
export const nameOfJob = (j: Pick<Job, "client" | "what">) => [j.client, j.what].filter(Boolean).join(" · ") || "New job";
export const stage = (j: Job): "quote" | "open" | "owed" | "paid" => (j.paidAt ? "paid" : j.doneAt ? "owed" : j.quote && !j.quote.yesAt && !j.clock.length ? "quote" : "open");
export const BIZ = "Salt and Light Constructs";
/** What he quoted: hours at his rate (or one price), and materials. */
export const quoted = (j: Job) => (j.quote ? (j.flat != null ? j.flat : Math.round(j.quote.hours * j.rate)) + j.quote.materials : 0);
export function quoteText(j: Job): string {
  const q = j.quote; if (!q) return "";
  const first = j.client.trim().split(/\s+/)[0], work = j.flat != null ? j.flat : Math.round(q.hours * j.rate), about = j.flat == null ? "about " : "";
  return [`Hi${first ? ` ${first}` : ""}, here's a quote${j.what ? ` for the ${j.what.replace(/^the\s+/i, "").replace(/^./, (c) => c.toLowerCase())}` : ""}.`,
    j.flat != null ? `Work: ${usd(work)}` : `Work: about ${hoursOf(q.hours * 60)} at ${usd(j.rate)} an hour = ${usd(work)}`, ...(q.materials ? [`Materials: about ${usd(q.materials)}`] : []), `Total: ${q.materials || about ? "about " : ""}${usd(work + q.materials)}`, "Want me to put you on the calendar?", "Anthony", BIZ].join("\n");
}
export const nextNo = (all: Pick<Job, "no">[]) => Math.max(1000, ...all.map((j) => j.no ?? 0)) + 1;
export const owed = (all: Job[]) => all.filter((j) => stage(j) === "owed").sort((a, b) => (a.doneAt ?? 0) - (b.doneAt ?? 0));

/** The text to the customer. Plain, friendly, every number adds up. */
export function invoiceText(j: Job, now: number, pay = ""): string {
  const first = j.client.trim().split(/\s+/)[0], p = partsSum(j), l = labor(j, now), min = billed(j, now);
  const lines = [`Hi${first ? ` ${first}` : ""}, ${j.what ? `the ${j.what.replace(/^the\s+/i, "").replace(/^./, (c) => c.toLowerCase())} is done` : "all done"}.`];
  if (j.flat != null) lines.push(`Work: ${usd(l)}`); else if (min) lines.push(`Labor: ${hoursOf(min)} at ${usd(j.rate)} an hour = ${usd(l)}`);
  if (p) lines.push(`Materials: ${usd(p)} (${j.parts.map((x) => x.name.replace(/^./, (c) => c.toLowerCase())).join(", ")})`);
  lines.push(`Total: ${usd(l + p)}`, ...(pay.trim() ? [pay.trim()] : []), "Thank you! Anthony");
  if (j.no) { const d = new Date(j.doneAt ?? now); lines.unshift(BIZ, `Invoice ${j.no} · ${d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}`, ""); }
  return lines.join("\n");
}
/** "deck screws 38", "38.50 deck screws", "$12 caulk": what it was and what it cost. */
export function partOf(t: string): { name: string; cents: number } | null {
  const m = /^(?:(.+?)[\s,:]+)?\$?(\d{1,5}(?:\.\d{1,2})?)(?:\s*(?:dollars|bucks))?(?:\s+(?:of |for |on )?(.+))?$/i.exec(t.replace(/,(?=\d{3})/g, "").trim());
  if (!m) return null;
  const name = (m[1] ?? m[3] ?? "").replace(/^(?:for|of|on|some)\s+/i, "").replace(/\s+(?:for|was|were|cost)$/i, "").trim(), cents = Math.round(+m[2] * 100);
  return cents > 0 ? { name: name ? name.charAt(0).toUpperCase() + name.slice(1) : "Materials", cents } : null;
}

/* ---------- doing it ---------- */
export type JobUndo = () => Promise<void>;
export async function newJob(x: Partial<Job> = {}): Promise<{ job: Job; undo: JobUndo }> {
  const job: Job = { id: newId(), client: "", what: "", rate: await myRate(), clock: [], parts: [], day: todayKey(), made: Date.now(), ...x };
  return { job, undo: await jobStore.save(job) };
}
export async function patchJob(id: string, x: Partial<Job>): Promise<JobUndo> { const j = await jobStore.get(id); return j ? jobStore.save({ ...j, ...x }) : async () => undefined; }
/** One clock at a time: starting one stops the other where it was. */
export async function startClock(id: string): Promise<JobUndo> {
  const back: JobUndo[] = [], now = Date.now();
  for (const o of await jobStore.all()) if (o.id !== id && running(o)) back.push(await stopClock(o.id));
  const j = await jobStore.get(id);
  if (j && !running(j)) back.push(await jobStore.save({ ...j, clock: [...j.clock, { from: now, to: null }], doneAt: null }));
  return async () => { for (const u of back.reverse()) await u(); };
}
export async function stopClock(id: string): Promise<JobUndo> {
  const j = await jobStore.get(id);
  return j && running(j) ? jobStore.save({ ...j, clock: j.clock.map((c, i) => (i === j.clock.length - 1 ? { ...c, to: Date.now() } : c)) }) : async () => undefined;
}
export async function finishJob(id: string): Promise<JobUndo> {
  const was = await jobStore.get(id); if (!was) return async () => undefined;
  await stopClock(id); await patchJob(id, { doneAt: Date.now(), no: was.no ?? nextNo(await jobStore.all()) }); joy("done");
  return async () => { await jobStore.save(was); };
}
export async function addPart(id: string, p: { name: string; cents: number }): Promise<JobUndo> { const j = await jobStore.get(id); return j ? jobStore.save({ ...j, parts: [...j.parts, { id: newId(), ...p }] }) : async () => undefined; }
/** "They said yes": the quote becomes the job. */
export async function saidYes(id: string): Promise<JobUndo> { const j = await jobStore.get(id); if (!j?.quote) return async () => undefined; const u = await jobStore.save({ ...j, quote: { ...j.quote, yesAt: Date.now() }, day: todayKey(), later: "" }); joy("done"); return u; }
export const setRate = (cents: number) => setSetting("jobrate", cents);

/* ---------- words ---------- */
export type JobSaid =
  | { do: "start"; name: string; what?: string } | { do: "pause" } | { do: "resume" } | { do: "finish"; id: string } | { do: "paid"; id: string }
  | { do: "quote"; client: string; what: string; hours: number | null; materials: number; price: number | null } | { do: "yes"; id: string } | { do: "no"; id: string }
  | { do: "made"; span: "month" | "lastmonth" | "year" } | { do: "pot"; pot: "tax" | "savings" | "hunting" } | { do: "spend"; pot: "tax" | "savings" | "hunting"; cents: number; what: string; add?: boolean } | { do: "goal"; cents: number; name: string } | { do: "hold"; cents: number } | { do: "split" }
  | { do: "hours"; id: string; mins: number } // "add 3 hours to the Smith job" (Dec 29)
  | { do: "part"; id: string | null; name: string; cents: number } | { do: "owed" } | { do: "open"; id: string | null };
type Named = Pick<Job, "id" | "client" | "what" | "clock" | "doneAt" | "paidAt" | "made"> & Partial<Pick<Job, "quote">>;
const cash = (s: string) => Math.round(+s.replace(/[$,]/g, "") * 100);
/** "Quote the Smith job: 6 hours and $80 in materials", "quote Dave for a fence repair, 4 hours", "bid the Jones deck at $900". */
export function quoteSaid(t: string): Extract<JobSaid, { do: "quote" }> | null {
  const m = /^(?:(?:make|write|write up|do|new|start|send|give)\s+)?(?:(?:a|an|the)\s+)?(?:quote|bid|estimate)\s+(?:for\s+|to\s+|on\s+)?(.+)$/i.exec(t); if (!m) return null;
  let r = m[1], hours: number | null = null, materials = 0, price: number | null = null;
  const take = (re: RegExp) => { const x = re.exec(r); if (x) r = r.replace(x[0], " , "); return x; };
  const mat = take(/(?:(?:and|with|plus|,)\s+)?(?:about |around )?(?:\$\s?(\d[\d,]*(?:\.\d{1,2})?)|(\d[\d,]*(?:\.\d{1,2})?)(?: dollars| bucks)?)\s+(?:in|of|for|worth of)?\s*(?:materials?|parts|supplies|lumber)\b/i) ?? take(/(?:(?:and|with|plus|,)\s+)?(?:materials?|parts|supplies)(?: are| is|:)?(?: about| around)?\s+\$?(\d[\d,]*(?:\.\d{1,2})?)(?: dollars| bucks)?/i);
  if (mat) materials = cash(mat[1] ?? mat[2]);
  const h = take(/(?:(?:and|with|at|for|,)\s+)?(?:about |around )?(\d+(?:\.\d+)?|an?|one|two|three|four|five|six|seven|eight|half an?)(\s+and a half)?\s*(?:hours?|hrs?|h)\b(?: of (?:work|labor))?/i);
  if (h) { const W: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8 }, w = h[1].toLowerCase(); hours = (/^half/.test(w) ? 0.5 : W[w] ?? +w) + (h[2] ? 0.5 : 0); }
  const p = take(/(?:(?:at|for|,|is)\s+)?\$\s?(\d[\d,]*(?:\.\d{1,2})?)(?:\s+(?:flat|total|all in))?/i) ?? take(/\s(?:at|for)\s+(\d{2,5})(?: dollars| bucks)?\s*(?:flat|total|all in)?(?=\s*(?:,|$))/i); if (p) price = cash(p[1]);
  if (hours == null && price == null) return null; // "quote for the bathroom due Thursday" is a task
  r = r.replace(/\s*(?:,\s*)+(?:and\s*)?/g, ", ").replace(/^[,\s]+|[,\s:]+$/g, "").replace(/:\s*,?/g, ", ").replace(/\s+(?:and|with|at|for),?$/i, "").trim();
  const by = /^(.+?)\s*(?:,|\bfor\b|\bto\b)\s*(.+)$/i.exec(r), jobbed = /^(?:the |a |my )?(.+?)(?:'s)?\s+job$/i.exec(r), poss = /^(?:the |my )?(.+?)'s\s+(.+)$/i.exec(r), two = /^(?:the |my )?([A-Z][\w'-]+)\s+([a-z].+)$/.exec(r);
  let [client, what] = by ? [by[1], by[2]] : jobbed ? [jobbed[1], ""] : poss ? [poss[1], poss[2]] : two ? [two[1], two[2]] : [r, ""];
  client = client.replace(/^(?:the|a|my)\s+/i, "").replace(/\s+job$/i, "").replace(/'s$/i, "").trim(); what = what.replace(/^(?:the|an?|to|for|his|her|their)\s+/i, "").replace(/\s+job$/i, "").trim();
  if (!client || client.split(" ").length > 4 || what.split(" ").length > 8) return null;
  const up = (x: string) => x.charAt(0).toUpperCase() + x.slice(1); return { do: "quote", client: up(client), what: up(what), hours, materials, price };
}
const POT = "(?:the |my |our )?(hunting|bow|archery|tax(?:es)?|savings?)(?: (?:pot|fund|jar|money|account|kit(?: fund)?))?", potOf = (s: string) => (/hunt|bow|arch/i.test(s) ? "hunting" as const : /tax/i.test(s) ? "tax" as const : "savings" as const);
/** The pots and what he's made. Only asks and plain statements that name a pot. */
export function potSaid(t: string, q: boolean): JobSaid | null {
  const s = t.toLowerCase();
  if (/^(?:that|the) (?:job )?split works$/.test(s)) return { do: "split" };
  let m = /^(?:how much|what) (?:have|did) i (?:made|make|earn(?:ed)?|bring in|brought in)(?: (?:on|from|doing|in))?(?: (?:the |my )?(?:jobs?|handyman(?: (?:work|jobs?))?|side (?:jobs?|work)))?(?: (this month|so far|this year|last month|in all))?$/.exec(s); if (m) return { do: "made", span: /last/.test(m[1] ?? "") ? "lastmonth" : /year|all/.test(m[1] ?? "") ? "year" : "month" };
  m = new RegExp(`^(?:how much (?:is |do (?:i|we) have |have (?:i|we) (?:got |saved )?|money is )?(?:in|for)|what'?s in) ${POT}(?: (?:right now|now|so far))?$`).exec(s); if (m && (/pot|fund|jar|hunting|bow|archery|tax/.test(s)) && (/pot|fund|jar|money|kit|hunting|tax/.test(m[0]))) { const p = potOf(m[1]); if (p !== "savings" || /pot|fund|jar/.test(s)) return { do: "pot", pot: p }; }
  if (/^how much (?:should|do) i (?:need to )?(?:set aside|hold(?: back)?|save|put away) for taxes$/.test(s)) return { do: "pot", pot: "tax" };
  m = /^how much (?:should|do) i (?:need to )?(?:set aside|hold(?: back)?|save|put away) (?:for taxes )?(?:from|on|out of) \$?(\d[\d,]*(?:\.\d{1,2})?)(?: for taxes)?$/.exec(s); if (m) return { do: "hold", cents: cash(m[1]) };
  if (q) return null;
  m = /^(?:i )?(?:spent|took|used|pulled) \$?(\d[\d,]*(?:\.\d{1,2})?)(?: (?:dollars|bucks))? (?:(?:on|for) (.+?) )?(?:from|out of) (?:the |my |our )?(hunting|bow|archery|tax|savings) (?:pot|fund|jar|money|kit fund)(?: (?:on|for) (.+))?$/i.exec(t); if (m) return { do: "spend", pot: potOf(m[3]), cents: cash(m[1]), what: (m[2] ?? m[4] ?? "").replace(/^(?:a|an|the|some)\s+/i, "") };
  m = /^(?:add|put|move|moved) \$?(\d[\d,]*(?:\.\d{1,2})?)(?: (?:dollars|bucks))? (?:in|into|to|in to) (?:the |my |our )?(hunting|bow|archery|tax|savings) (?:pot|fund|jar|kit fund)$/i.exec(t); if (m) return { do: "spend", pot: potOf(m[2]), cents: cash(m[1]), what: "", add: true };
  m = /^(?:my |the )?hunting (?:pot )?goal(?: is|:)? \$?(\d[\d,]*)(?: (?:dollars|bucks))?(?: for (?:a |an |the |my )?(.+))?$/i.exec(t); if (m) return { do: "goal", cents: cash(m[1]), name: m[2] ?? "" };
  return null;
}
const key = (s: string) => s.toLowerCase().replace(/'s\b/g, "").replace(/s'(?=\s|$)/g, "s").replace(/\b(?:the|a|my|job|jobs|house|place)\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
/** The job he means: the customer's name, or what it is. Newest first. */
export function jobNamed<T extends Named>(said: string, jobs: T[]): T | null {
  const s = key(said).split(" ").filter(Boolean); if (!s.length) return null;
  const hit = [...jobs].sort((a, b) => b.made - a.made).filter((j) => { const w = key(`${j.client} ${j.what}`).split(" "); return s.every((x) => w.some((y) => y === x || (x.length > 3 && y.startsWith(x)) || (y.length > 3 && x.startsWith(y)))); });
  return hit[0] ?? null;
}
export function jobSaid(said: string, jobs: Named[], q: boolean): JobSaid | null {
  const t = said.replace(/[‘’]/g, "'").replace(/[.!?]+$/, "").trim(), s = t.toLowerCase();
  const live = jobs.find((j) => running(j as Job)) ?? null, open = jobs.filter((j) => !j.doneAt), due = jobs.filter((j) => j.doneAt && !j.paidAt);
  if (/^who (?:still )?(?:hasn'?t|has not|owes)(?: (?:paid|me))?(?: (?:me|money|yet))*$/.test(s) && /paid|money/.test(s) || /^(?:unpaid jobs|what am i owed|how much am i owed|who owes me money)$/.test(s)) return { do: "owed" };
  if (/^(?:(?:open|show)(?: me)? )?(?:my )?jobs$/.test(s)) return { do: "open", id: null };
  if (!q || /^(?:can you |could you )?(?:make|write|do|send)\b/i.test(t)) { const qt = quoteSaid(t.replace(/^(?:can|could) you /i, "").replace(/\?$/, "")); if (qt) return qt; }
  const pt = potSaid(t.replace(/\?$/, ""), q); if (pt) return pt;
  const asks = jobs.filter((j) => stage(j as Job) === "quote"), yn = q || !asks.length ? null : /^(.+?)\s+(?:just |finally )?(?:(said yes|said ok(?:ay)?|(?:wants?|wanted) (?:me )?to do it|accepted|approved(?: it| the quote)?|is (?:in|good to go)|took the (?:quote|bid)|gave (?:me )?the (?:go-?ahead|ok(?:ay)?))|(said no|passed|turned (?:me|it) down|declined|went with someone else|doesn'?t want (?:it|to)))(?: (?:to|on) (?:the |my )?(?:quote|bid|job|it))?$/i.exec(t);
  if (yn) { const j = jobNamed(/^they$/i.test(yn[1]) && asks.length === 1 ? asks[0].client || asks[0].what : yn[1], asks); if (j) return yn[2] ? { do: "yes", id: j.id } : { do: "no", id: j.id }; }
  let m = /^(?:start|begin|clock in (?:on|at|for)|start (?:the |my )?clock (?:on|for|at)|i'?m starting(?: on)?|starting(?: on)?)\s+(?:the |a |my )?(.+?)(\s+jobs?)?$/i.exec(t);
  // "start the Smith job, deck repair" (Dec 28: it became a task). An errand after the comma is still a list.
  const w = /^(?:start|begin|clock in (?:on|at|for))\s+(?:the |a |my )?([^,:]+?)\s+job\s*(?:[,:–-]|\bto do\b)\s*(?:it'?s |to do |the )?([^,]{3,48})$/i.exec(t);
  if (w && !q && w[2].split(/\s+/).length <= 6 && !/^(?:and|then|call|text|email|buy|get|grab|pick|pay|order|send|remind|tell|ask|drop|return|finish|schedule|start)\b|\b(?:and|then) (?:call|text|email|buy|get|grab|pick|pay|order|send)\b/i.test(w[2])) return { do: "start", name: w[1], what: w[2].trim() };
  if (m && (m[2] || /clock/i.test(t)) && !/\b(?:timer|new)\b/i.test(m[1])) return { do: "start", name: m[1] };
  if (/^(?:start|new) (?:a )?(?:new )?job$/.test(s)) return { do: "start", name: "" };
  if (live && /^(?:pause|stop|break|lunch|clock out|(?:pause|stop) (?:the )?(?:clock|job)|(?:i.?m )?(?:taking|on) (?:a |my )?(?:lunch )?(?:break|lunch)|lunch break|break time)$/.test(s)) return { do: "pause" };
  if (open.length && /^(?:resume|back (?:to work|on the clock|at it)|clock (?:back )?in|(?:re)?start (?:the )?clock(?: again)?|resume (?:the )?(?:clock|job))$/.test(s)) return { do: "resume" };
  // "Track 3 hours at the Smith job", "I worked two and a half hours on the Harper fence"
  const hr = q ? null : /^(?:(?:please )?(?:add|log|track|put|count)|(?:i|we) (?:just )?(?:worked|spent|did|put in|was there(?: for)?))\s+(?:about |another |an extra )?(half an?|an?|one|two|three|four|five|six|seven|eight|\d+(?:\.\d+)?)(\s+and a half)?\s*(hours?|hrs?|minutes?|mins?)(\s+and a half)?\s+(?:of (?:work|labor) )?(?:to|on|at|for|in on|over at)\s+(?:the |my )?(.+?)(?:\s+job)?(?:\s+today)?$/i.exec(t);
  const hj = hr ? jobNamed(hr[5], open) : null;
  const tk = q || hr ? null : /^(?:the |my )?(.+?)(?:\s+job)?\s+took\s+(?:me |us )?(?:about |around )?(.+?)(?:\s+today)?$/i.exec(t) ?? /^(?:i|we) (?:just )?(?:worked|was|were)\s+(?:on|at|over at)\s+(?:the |my )?(.+?)(?:\s+job)?\s+(?:for\s+)?(?:about |around )?((?:half an?|an?|one|two|three|four|five|six|seven|eight|\d+(?:\.\d+)?)\s*(?:and a half\s+)?(?:hours?|hrs?|minutes?|mins?).*?)(?:\s+today)?$/i.exec(t);
  const tj = tk ? jobNamed(tk[1], open) : null, tm = tk && tj ? minsSaid(tk[2]) : 0;
  if (tj && tm) return { do: "hours", id: tj.id, mins: tm };
  if (hr && hj) { const W: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8 }, w = hr[1].toLowerCase(), n = (/^half/.test(w) ? 0.5 : W[w] ?? +w) + (hr[2] || hr[4] ? 0.5 : 0); return { do: "hours", id: hj.id, mins: Math.round(n * (/^h/i.test(hr[3]) ? 60 : 1)) }; }
  m = /^(?:finish(?:ed)?|done with|wrap(?:ped)? up|close(?:d)? out|i'?m done with|completed?)\s+(.+?)(?:\s+job)?$/i.exec(t);
  if (m) { const j = jobNamed(m[1], open); if (j && (/\bjob\b/i.test(t) || key(m[1]) === key(j.client))) return { do: "finish", id: j.id }; }
  m = q ? null : /^(.+?)\s+(?:just |finally )?(?:paid(?: me| up)?|has paid(?: me)?)(?:\s+(?:for|in|with|today|cash|\$?\d).*)?$/i.exec(t);
  if (m && !/^i$/i.test(m[1])) { const j = jobNamed(m[1], due); if (j) return { do: "paid", id: j.id }; }
  if (!q) {
    const to = /^(.*?)\s+(?:to|for|on)\s+(?:the |my )?(.+?)\s+job$/i.exec(t), target = to ? jobNamed(to[2], open) : live;
    if (target && (to || /^(?:i )?(?:spent|bought|materials?)\b|^(?:add )?\$\d/i.test(t)) && !/\b(?:is|are|was|quote|bid|estimate|owes?)\b/i.test(t)) {
      const p = partOf((to ? to[1] : t).replace(/^(?:add|spent|bought|i (?:spent|bought)|materials?:?|put)\s+/i, "").replace(/\s+(?:for|at) (?=\$?\d)/i, " "));
      if (p) return { do: "part", id: target.id, ...p };
    }
  }
  m = /^(?:(?:open|show|see)(?: me)? )?(?:the )?(.+?) job$/i.exec(t);
  if (m) { const j = jobNamed(m[1], jobs); if (j) return { do: "open", id: j.id }; }
  return null;
}
