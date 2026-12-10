/* Scheduling first (Dec 9, his words): "Lets streamline all focus onto scheduling, then when this is at a healthy
   level we will introduce budget / financials then grocery." Money and groceries are set aside: hidden from the app
   and from Claude's runs, nothing deleted. Settings → Coming later brings either one back when he's ready.
   Kept on this phone (like the buzz settings), so it's there before anything else loads. */
import { useSyncExternalStore } from "react";
import { db } from "./db";
import * as H from "../head/store";
import { CLOUD, supabase } from "./supabase";
import { toast } from "./toast";

export interface Focus { money: boolean; grocery: boolean } // true = shown
export const FOCUS_DEFAULTS: Focus = { money: false, grocery: false };
const LS = "nest:focus";

function load(): Focus {
  try { return { ...FOCUS_DEFAULTS, ...(JSON.parse(localStorage.getItem(LS) || "null") as Partial<Focus> | null) }; }
  catch { return { ...FOCUS_DEFAULTS }; } // no storage (tests): set aside
}
let cur = load();
const subs = new Set<() => void>();
export const focusNow = () => cur;
export const moneyOn = () => cur.money;
export const groceryOn = () => cur.grocery;
export function setFocus(p: Partial<Focus>): void {
  cur = { ...cur, ...p };
  try { localStorage.setItem(LS, JSON.stringify(cur)); } catch { /* storage blocked */ }
  subs.forEach((f) => f());
}
export const useFocus = () => useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb); }; }, () => cur, () => cur);

/** Bill reminders already on the River (today on) come off while Money waits. Only ones he hasn't started. */
export async function hideBillBlocks(today: string): Promise<number> {
  if (cur.money) return 0;
  const t = new Date().toISOString();
  let n = 0;
  for (const b of await db.blocks.where("day").aboveOrEqual(today).toArray()) {
    if (b.source_type !== "bill" || b.deleted_at || b.status !== "open") continue;
    await db.blocks.update(b.id, { deleted_at: t, updated_at: t });
    n++;
  }
  return n;
}

const DONE = "nest:claude-groceries-cleared";
const norm = (s: string) => s.toLowerCase().split(" · ")[0].replace(/\s+/g, " ").trim();
/** Once (Dec 9, his OK): the grocery items Claude's evening run added go to Head's trash (Undo, or restore from
    Trash). Matched against Claude's own grocery suggestions, so his own items stay. Tries again on the next open
    if it can't see Claude's suggestions yet (offline, not signed in). */
export async function clearClaudeGroceries(): Promise<number> {
  try { if (localStorage.getItem(DONE)) return 0; } catch { return 0; }
  const names = new Set<string>();
  const add = (payload: unknown) => {
    const items = (payload as { items?: { name?: unknown }[] } | null)?.items;
    if (Array.isArray(items)) for (const it of items) if (typeof it?.name === "string" && it.name.trim()) names.add(norm(it.name));
  };
  for (const p of await db.proposals.toArray()) if (p.kind === "grocery") add(p.payload);
  if (CLOUD) {
    if (!navigator.onLine) return 0;
    const { data: auth } = await supabase.auth.getSession();
    if (!auth.session) return 0;
    const { data, error } = await supabase.from("proposals").select("payload").eq("kind", "grocery").limit(500);
    if (error) return 0;
    for (const r of data ?? []) add((r as { payload: unknown }).payload);
  }
  const area = (await db.areas.toArray()).find((a) => a.listMode === "groceries");
  const mine = area ? (await db.tasks.where("areaId").equals(area.id).toArray()).filter((t) => t.status === "open" && t.grocery && names.has(norm(t.title))) : [];
  const undos: (() => Promise<void> | void)[] = [];
  for (const t of mine) undos.push(await H.deleteTask(t.id));
  try { localStorage.setItem(DONE, new Date().toISOString()); } catch { /* storage blocked */ }
  if (mine.length) toast(`${mine.length} grocery items Claude added are in Trash`, async () => { for (const u of undos) await u(); });
  return mine.length;
}
