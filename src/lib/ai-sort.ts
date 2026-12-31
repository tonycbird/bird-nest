/* Brain dump, a second look (Dec 11; turned around Dec 29). The phone sorts the dump itself, at once, offline: that's what he
   sees. Then the helper (worker/sort.ts) asks Cloudflare's AI to split the same words, and only where the two disagree in a
   way that matters does its answer count: a row the phone cut in half or ran together, or one that reads like half a thought.
   Days, times and places are always the phone's (lib/hear.ts): the AI once let a 6:30 AM meeting land at night.
   Whatever he has touched stays as he left it. Offline, signed out, slow, over the daily cap: nothing changes. */
import * as C from "../head/core/clearhead.js";
import { haveIt, planDump, unsure, type DumpItem, type DumpPlan, type DumpProject } from "../head/dump-sort";
import type { HeadData, HeadSettings } from "../head/types";
import { CLOUD, supabase } from "./supabase";
import { fixDictation } from "./dictation";
import { hearAll } from "./hear";
import { minutes, nowHHMM } from "./time";

export interface AiItem { title: string; when: string; where: string; kind: "task" | "shop" | "thought" | "someday" }
export interface AiSort { when: string; where: string; items: AiItem[] }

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
  // …and as Perch heard it ("half past six in the morning" = "6:30 AM", Dec 29).
  const said = new Set([text, fixDictation(text), hearAll(fixDictation(text), C.today())].flatMap((t) => words(t.replace(/[^A-Za-z0-9' ]+/g, " "))));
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

/* ---------- where the second look counts ---------- */

/** Take these rows off, put these in their place. */
export interface Fix { out: string[]; in: DumpItem[] }
const share = (a: string[], b: Set<string>) => (a.length ? a.filter((w) => b.has(w)).length / a.length : 0);

/** The AI's rows against the phone's: only what the phone cut wrong. */
export function fixesFrom(theirs: DumpItem[], mine: DumpItem[]): Fix[] {
  const groups = new Map<number, DumpItem[]>();
  for (const it of mine) if (it.from != null) groups.set(it.from, [...(groups.get(it.from) ?? []), it]);
  const said = new Map([...groups].map(([g, rows]) => [g, new Set(words(rows[0].said ?? ""))] as const));
  const titles = (rows: DumpItem[]) => rows.flatMap((r) => words(r.title));
  // Each of its rows belongs to the words it was made from.
  const got = new Map<number, DumpItem[]>(), across: { it: DumpItem; gs: number[] }[] = [];
  for (const it of theirs) {
    const w = words(it.title); if (!w.length) continue;
    let best = -1, top = 0;
    for (const [g, sw] of said) { const x = share(w, sw); if (x > top) { top = x; best = g; } }
    const gs = [...groups].filter(([g]) => share(titles(groups.get(g)!), new Set(w)) >= 0.6 && titles(groups.get(g)!).length > 0).map(([g]) => g).sort((a, b) => a - b);
    if (gs.length === 2 && gs[1] === gs[0] + 1) across.push({ it, gs });
    else if (top >= 0.6) got.set(best, [...(got.get(best) ?? []), it]);
  }
  // The phone's day, time, place and home stay; only the words and the cuts are the AI's.
  const adopt = (a: DumpItem, rows: DumpItem[], one: boolean): DumpItem => {
    const r = rows.find((x) => x.when || x.due) ?? rows[0], keep = one || (!a.when && !a.due);
    return { ...a, id: nid(), from: rows[0].from, said: rows[0].said, projectId: a.projectId ?? rows[0].projectId, areaId: a.areaId ?? rows[0].areaId, newProject: rows[0].newProject, notes: a.notes ?? (one ? rows[0].notes : null),
      ...(one && (r.when || r.due || r.time) ? { when: r.when, due: r.due, time: r.time, tod: r.tod, place: r.place, who: r.who, end: r.end, guess: r.guess, est: r.est, repeat: r.repeat, dest: r.dest === "shop" ? a.dest : r.dest } : {}),
      ...(!one && keep && r.when && a.dest !== "shop" && a.dest !== "someday" ? { when: r.when, dest: r.dest === "today" ? "today" as const : "date" as const } : {}) };
  };
  const fixes: Fix[] = [], used = new Set<number>();
  // One thing the phone cut in two.
  for (const { it, gs } of across) {
    const rows = gs.flatMap((g) => groups.get(g)!);
    if (gs.some((g) => used.has(g)) || !rows.some(unsure) || unsure(it)) continue;
    gs.forEach((g) => used.add(g)); fixes.push({ out: rows.map((r) => r.id), in: [adopt(it, rows, true)] });
  }
  for (const [g, rows] of groups) {
    const a = (got.get(g) ?? []).filter((x) => !mine.some((m) => m.from !== g && m.title.toLowerCase() === x.title.toLowerCase()));
    if (used.has(g) || !a.length || a.some(unsure) || rows.some((r) => MINE.has(r.dest) || r.dest === "event" && a.length === 1)) continue;
    const covers = share(titles(rows), new Set(titles(a)));
    // Two or more things the phone ran together: each its own words.
    const apart = a.length > rows.length && a.every((x, i) => words(x.title).length >= 2 && a.every((y, k) => i === k || share(words(x.title), new Set(words(y.title))) <= 0.5));
    if (!((apart && covers >= 0.6) || (rows.some(unsure) && covers >= 0.4))) continue;
    if (a.length === rows.length && a.every((x, i) => x.title.toLowerCase() === rows[i].title.toLowerCase())) continue;
    fixes.push({ out: rows.map((r) => r.id), in: a.map((x) => adopt(x, rows, a.length === 1)) });
  }
  return fixes;
}

/** Facts, prayers and what Perch does by itself: the phone's to read. */
const MINE = new Set(["fact", "pray", "do"]);
/** Ask, check, and say what to change. An empty list means the phone had it right (or nobody answered). */
export async function secondLook(text: string, plan: DumpPlan, data: HeadData, s: HeadSettings, ask: typeof askAi = askAi): Promise<Fix[]> {
  // What he wants remembered is the phone's to keep, word for word: the AI never sees it (Dec 26).
  const facts = plan.items.filter((i) => MINE.has(i.dest));
  let left = hearAll(fixDictation(text), C.today());
  for (const f of facts) left = left.replace(f.src ?? f.said ?? "\u0000", " ");
  if (!left.replace(/[^a-z]+/gi, "").length) return [];
  const ai = await ask(left, data).catch(() => null), ok = ai ? checkAi(text, ai, plan.items.filter((i) => !MINE.has(i.dest))) : null;
  const fixes = ok ? fixesFrom(planFromAi(ok, data, s).items, plan.items) : [];
  // The new rows are checked against what he has, like the phone's own.
  for (const f of fixes) { f.in = f.in.map((x) => ({ ...x, keep: true, dupOf: null, adds: false, have: undefined })); haveIt(f.in, data, minutes(nowHHMM())); }
  return fixes;
}
