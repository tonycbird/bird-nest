/* Brain dump, read by AI first (Dec 11). He asked for a dump that never gets it wrong: "receive my dialog and
   separate it into tasks". The helper (worker/sort.ts) asks Cloudflare's AI to split the dump; this file checks the
   answer against his own words and turns it into the same plan the phone's sorter makes (days, times, areas,
   projects, already-on-the-list), so the review screen works the same either way.
   The phone's own sorter (head/dump-sort.ts) is always ready underneath: offline, signed out, slow (12 seconds),
   over the daily cap, or an answer that doesn't hold up, and the phone sorts it itself. */
import * as C from "../head/core/clearhead.js";
import { planDump, type DumpItem, type DumpPlan, type DumpProject } from "../head/dump-sort";
import type { HeadData, HeadSettings } from "../head/types";
import { CLOUD, supabase } from "./supabase";
import { fixDictation } from "./dictation";

export interface AiItem { title: string; when: string; where: string; kind: "task" | "shop" | "thought" | "someday" }
export interface AiSort { when: string; where: string; items: AiItem[] }
export type SortedBy = "ai" | "phone";

const WAIT_MS = 12_000;
const KINDS = new Set(["task", "shop", "thought", "someday"]);

/** Ask the helper. Null when offline, signed out, slow, capped, or anything else goes wrong. */
export async function askAi(text: string, data: HeadData): Promise<AiSort | null> {
  if (!CLOUD || (typeof navigator !== "undefined" && navigator.onLine === false)) return null;
  if (text.trim().split(/\s+/).length < 4) return null;
  let token: string | undefined;
  try { token = (await supabase.auth.getSession()).data.session?.access_token; } catch { token = undefined; }
  if (!token) return null;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), WAIT_MS);
  try {
    const today = C.today();
    const weekday = new Date(today + "T12:00:00").toLocaleDateString("en-US", { weekday: "long" });
    const areas = C.areaList(data).filter((a) => !a.archived && !a.listMode).map((a) => a.name);
    const projects = [...data.projects.values()].filter((p) => p.status !== "done" && p.status !== "archived").map((p) => p.name);
    const r = await fetch("/api/sort", {
      method: "POST", signal: ctl.signal,
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ text, today, weekday, areas, projects }),
    });
    if (!r.ok) return null;
    const j = (await r.json()) as { ok?: boolean; when?: unknown; where?: unknown; items?: unknown };
    if (!j?.ok || !Array.isArray(j.items)) return null;
    const s = (v: unknown) => (typeof v === "string" ? v.trim() : "");
    const items = j.items.filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
      .map((x) => ({ title: s(x.title), when: s(x.when), where: s(x.where), kind: (KINDS.has(String(x.kind)) ? x.kind : "task") as AiItem["kind"] }))
      .filter((x) => x.title);
    return { when: s(j.when), where: s(j.where), items };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/* ---------- does the answer hold up? ---------- */

const STOPW = new Set(("the a an and or to of for in on at with from by is are was were be been it its this that these those my our your his her their " +
  "all some any up out off over into about then also just so very really there here what when").split(" "));
/* Words a cleaned-up title may bring that he didn't say ("make sure the trash is emptied" → "Empty the trash"). */
const FREE = new Set(("make sure clean do get go call text email buy pick check fix take put set empty stock restock order send pay start finish need " +
  "wash sweep mop vacuum lock unlock fill refill charge turn grab bring drop").split(" "));
const stem = (w: string) => w.toLowerCase().replace(/[^a-z0-9]/g, "").replace(/(?:ing|ed|es|s)$/, "");
const words = (s: string) => s.split(/\s+/).map(stem).filter((w) => w.length >= 3 && !STOPW.has(w));

/** Keep what's in his words; null when the answer as a whole doesn't hold up (then the phone sorts it). */
export function checkAi(text: string, ai: AiSort, local: DumpItem[]): AiSort | null {
  // His words as said and as dictation meant them ("Wright first Corinthians 1013" = "Write 1 Corinthians 10:13", Dec 14),
  // so a right answer isn't thrown away for spelling what he meant.
  const said = new Set([text, fixDictation(text)].flatMap((t) => words(t.replace(/[^A-Za-z0-9' ]+/g, " "))));
  const ours = (s: string) => { const w = words(s).filter((x) => !FREE.has(x)); return !w.length || w.filter((x) => said.has(x)).length / w.length >= 0.5; };
  const whenOk = (s: string) => words(s).every((x) => said.has(x) || /^\d/.test(x));
  const items: AiItem[] = [];
  let bad = 0;
  const seen = new Set<string>();
  for (const it of ai.items.slice(0, 60)) {
    if (!ours(it.title)) { bad++; continue; }
    const k = it.title.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    items.push({ ...it, when: whenOk(it.when) ? it.when : "" });
  }
  if (!items.length || bad > Math.max(1, ai.items.length * 0.3)) return null;
  // Did it leave things out? What the phone's sorter found should mostly be there too.
  const mine = new Set(local.filter((i) => i.dest !== "thought").flatMap((i) => words(i.title)).filter((w) => !FREE.has(w)));
  const theirs = new Set(items.flatMap((i) => words(i.title)));
  if (mine.size >= 4 && [...mine].filter((w) => theirs.has(w)).length / mine.size < 0.5) return null;
  return { when: whenOk(ai.when) ? ai.when : "", where: ai.where, items };
}

/* ---------- the answer → the same plan the phone makes ---------- */

let n = 0;
const nid = () => `a${Date.now().toString(36)}${(n++).toString(36)}`;
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const NOT_A_PROJECT = /^(?:today|tonight|tomorrow|work|home|house|church|errands?|personal|misc|stuff|groceries|shopping)$/i;
const blank = (title: string): DumpItem => ({ id: nid(), title, dest: "later", keep: true, when: null, due: null, time: null, tod: null, est: null, contexts: [], areaId: null, projectId: null, notes: null, newProject: null });

export function planFromAi(ai: AiSort, data: HeadData, s: HeadSettings): DumpPlan {
  const today = C.today();
  const areas = C.areaList(data).filter((a) => !a.archived);
  const open = [...data.projects.values()].filter((p) => p.status !== "done" && p.status !== "archived");
  const place = (where: string): { areaId: string | null; projectId: string | null } | null => {
    const w = norm(where);
    if (!w) return null;
    const p = open.find((x) => norm(x.name) === w) ?? open.find((x) => norm(x.name).length > 3 && (norm(x.name).includes(w) || w.includes(norm(x.name))));
    if (p) return { projectId: p.id, areaId: p.areaId ?? null };
    const a = areas.find((x) => norm(x.name) === w) ?? areas.find((x) => norm(x.name).split(" ").some((y) => y.length >= 4 && w.split(" ").includes(y)));
    return a ? { projectId: null, areaId: a.id } : null;
  };
  const all = place(ai.where);
  // A job he named that isn't on the list yet, with two or more things for it: offer it as a new project.
  const projects: DumpProject[] = [];
  const newKey = new Map<string, string>();
  const named = new Map<string, number>();
  for (const it of ai.items) if (it.where && !place(it.where)) named.set(norm(it.where), (named.get(norm(it.where)) ?? 0) + 1);
  for (const it of ai.items) {
    const w = norm(it.where);
    if (!w || newKey.has(w) || (named.get(w) ?? 0) < 2 || NOT_A_PROJECT.test(w)) continue;
    const key = "ai" + projects.length;
    newKey.set(w, key);
    projects.push({ key, name: cap(it.where), areaId: all?.areaId ?? null, outcome: null, deadline: null, on: true });
  }

  const head = ai.when ? ai.when.replace(/[:\n]/g, " ").trim() + ":\n" : "";
  const items: DumpItem[] = [];
  for (const it of ai.items) {
    // One line per thing, so the phone's sorter only reads its day, time, place and words, and never splits it again.
    const title = it.title.replace(/\s[-–—]\s/g, ", ").replace(/[:;]/g, ",").replace(/\.\s+/g, " ").replace(/[.\s]+$/, "").trim();
    let line = title;
    if (it.kind === "shop" && !/^(?:buy|get|grab|pick up|order)\b/i.test(line)) line = "buy " + line;
    if (it.kind === "someday") line = "someday " + line;
    if (it.when) line += " " + it.when;
    const got = it.kind === "thought" ? [] : planDump(head + line, data, s).items;
    let x: DumpItem = got.length === 1 ? got[0] : got.length > 1 ? { ...got[0], title: cap(title), notes: null } : { ...blank(cap(title)), ...(head ? { dest: "today" as const, when: today } : {}) };
    if (it.kind === "thought") x = { ...blank(cap(title)), dest: "thought" };
    else if (it.kind === "shop") x = { ...x, dest: "shop", title: cap(title.replace(/^(?:buy|get|grab|pick up|order)\s+/i, "")), when: null, due: null, time: null, projectId: null, newProject: null };
    else if (it.kind === "someday") x = { ...x, dest: "someday", when: null, due: null };
    else if (x.dest === "shop" || x.dest === "thought" || x.dest === "someday") {
      // He said it as a thing to do: keep it one, with his words.
      x = { ...x, title: cap(title), dest: x.when && x.when <= today ? "today" : x.when || x.due ? "date" : "later" };
    }
    if (it.kind === "task" || it.kind === "someday") {
      const own = place(it.where);
      const key = newKey.get(norm(it.where));
      if (own) x = { ...x, ...own, newProject: null };
      else if (key) x = { ...x, projectId: null, newProject: key };
      else if (all && !x.projectId) x = { ...x, ...all, projectId: all.projectId ?? null };
    }
    if (items.some((y) => y.dest === x.dest && y.title.toLowerCase() === x.title.toLowerCase())) continue;
    items.push({ ...x, id: nid() });
  }
  return { items, projects };
}

/** AI first, the phone's own sorter underneath. */
export async function smartPlan(text: string, data: HeadData, s: HeadSettings, ask: typeof askAi = askAi): Promise<{ plan: DumpPlan; by: SortedBy }> {
  const local = planDump(text, data, s);
  // What he wants remembered is the phone's to keep, word for word: the AI never sees it (Dec 26).
  const facts = local.items.filter((i) => i.dest === "fact");
  let left = fixDictation(text);
  for (const f of facts) left = left.replace(f.src ?? "\u0000", " ");
  if (facts.length && !left.replace(/[^a-z]+/gi, "").length) return { plan: local, by: "phone" };
  const ai = await ask(left, data).catch(() => null);
  const ok = ai ? checkAi(text, ai, local.items.filter((i) => i.dest !== "fact")) : null;
  if (!ok) return { plan: local, by: "phone" };
  const plan = planFromAi(ok, data, s);
  if (!plan.items.length) return { plan: local, by: "phone" };
  const said = facts.map((f) => new Set(words(f.title)));
  const items = plan.items.filter((i) => { const w = words(i.title); return !w.length || !said.some((x) => w.filter((y) => x.has(y)).length >= w.length * 0.8); });
  return { plan: { ...plan, items: [...items, ...facts] }, by: "ai" };
}
