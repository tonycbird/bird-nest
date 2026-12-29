/* One-press dump (Dec 13, ROADMAP N3). The iPhone's Action button runs a Shortcut: Dictate Text, then
   send it to Perch's helper with his capture key. The helper keeps it and the Shortcut shows "Got 5 things…".
   Here, each time Perch opens (or comes back to the front), it takes what's waiting into the brain dump,
   which opens and sorts by itself, ready to put away. */
import { CLOUD, supabase } from "./supabase";
import { sendToDump, sortWhenOpened } from "../head/ui/dump";
import { appNav, nav, openOverlay } from "../head/useHead";

export interface PhoneDump { id: string; at: number; text: string; n?: number }
type Reply = { ok: boolean; status: number; data: Record<string, unknown> | null };

async function call(op: "key" | "take" | "status"): Promise<Reply> {
  let token: string | undefined;
  try { token = CLOUD ? (await supabase.auth.getSession()).data.session?.access_token : undefined; } catch { token = undefined; }
  if (!token) return { ok: false, status: 401, data: null };
  try {
    const r = await fetch(`/api/dump/${op}`, { method: "POST", headers: { authorization: `Bearer ${token}` } });
    return { ok: r.ok, status: r.status, data: (await r.json().catch(() => null)) as Record<string, unknown> | null };
  } catch {
    return { ok: false, status: 0, data: null };
  }
}

export const dumpStatus = () => call("status");
/** A fresh key (the old one stops working). Shown once. */
export async function newDumpKey(): Promise<string | null> {
  const r = await call("key");
  return r.ok && typeof r.data?.key === "string" ? (r.data.key as string) : null;
}

/** What he said, oldest first, joined the way the dump reads best (a blank line between dumps). */
export function joinDumps(ds: PhoneDump[]): string {
  return [...ds].sort((a, b) => a.at - b.at).map((d) => d.text.trim()).filter(Boolean).join("\n\n");
}

let taking = false;
/** Take what's waiting into the dump. Opens it, sorting, when he's on Today with nothing else open. */
export async function takeDumps(): Promise<number> {
  if (taking || !CLOUD) return 0;
  taking = true;
  try {
    const r = await call("take");
    const ds = (r.ok && Array.isArray(r.data?.dumps) ? r.data!.dumps : []) as PhoneDump[];
    const text = joinDumps(ds);
    if (!text) return 0;
    sendToDump(text);
    if (!nav.get().overlay && appNav.get().tab === "today") { sortWhenOpened(); openOverlay("dump"); }
    return ds.length;
  } finally { taking = false; }
}

export function startOnePress() {
  void takeDumps();
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void takeDumps(); });
}

/** The Shortcut, step by step, for the Settings card. */
export const SHORTCUT_URL = "https://bird-nest.tonyc-bird.workers.dev/api/dump";
