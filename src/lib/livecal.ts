/* Live calendar (Dec 13, ROADMAP N2). His calendar's private iCal address goes to Perch's helper once;
   the helper reads it every 15 minutes (Saturdays too) and hands the next 7 days to the cloud copy,
   so a meeting added in Google shows on Today within minutes. The address is never kept on the phone. */
import { CLOUD, supabase } from "./supabase";

export interface LiveCal { linked: boolean; calendar: string | null; at: number | null; err: string; n: number }
export type CalReply = { ok: boolean; status: number; data: (Partial<LiveCal> & { why?: string }) | null };

async function call(op: "status" | "link" | "unlink", body: Record<string, unknown> = {}): Promise<CalReply> {
  let token: string | undefined;
  try { token = CLOUD ? (await supabase.auth.getSession()).data.session?.access_token : undefined; } catch { token = undefined; }
  if (!token) return { ok: false, status: 401, data: { why: "SIGN_IN" } };
  try {
    const r = await fetch(`/api/cal/${op}`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
    return { ok: r.ok, status: r.status, data: (await r.json().catch(() => null)) as CalReply["data"] };
  } catch {
    return { ok: false, status: 0, data: null };
  }
}

export const liveStatus = () => call("status");
export const liveUnlink = () => call("unlink");
/** Only a Google private address (…/calendar/ical/<you>/private-…/basic.ics). The helper checks too. */
export function looksPrivate(url: string): boolean {
  return /^https:\/\/calendar\.google\.com\/calendar\/ical\/[^/\s]+\/private-[A-Za-z0-9]+\/basic\.ics$/.test(url.trim());
}
export const liveLink = (url: string) => call("link", { url: url.trim() });

/** "Read 3 min ago", in his words. */
export function readAgo(at: number | null, now = Date.now()): string {
  if (!at) return "Not read yet";
  const m = Math.max(0, Math.round((now - at) / 60_000));
  return m < 1 ? "Read just now" : m < 60 ? `Read ${m} min ago` : `Read ${Math.round(m / 60)} h ago`;
}

/** What went wrong, in plain words. */
export function whyNot(r: CalReply): string {
  const why = r.data?.why ?? "";
  if (r.status === 0) return "You're offline. Try again in a moment.";
  if (why === "SIGN_IN" || r.status === 401) return "Sign in first (Settings, Cloud).";
  if (why === "NOT_PRIVATE_ADDRESS") return "That isn't the secret address. It ends in basic.ics and has \"private\" in it.";
  if (why === "SUPABASE") return "The cloud didn't answer. Try again in a moment.";
  if (r.data?.err) return r.data.err.startsWith("Google") ? r.data.err + "." : "Linked, but the first read failed. It tries again in 15 minutes.";
  return "That didn't work. Try again in a moment.";
}
