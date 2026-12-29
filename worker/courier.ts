/* The courier (Dec 9: "make this my own little secretary").
   Nest's brief and meeting alerts are queued in Supabase: Claude's runs and the calendar copy put them there.
   Claude's runs can reach Supabase but not this helper, so the helper looks in Supabase every 5 minutes
   with its own secret and hands what's waiting to each linked phone's Notifier, which sends it at its time.
   The secret is made here and never shown anywhere; Supabase keeps only its hash, linked once by the
   signed-in phone. Nothing to copy or paste. */
import { DurableObject } from "cloudflare:workers";
import { b64uEncode } from "./webpush";
import { calendarRows, calDays } from "./ical";

export interface CourierEnv { SUPABASE_URL?: string; SUPABASE_KEY?: string }
export interface Owner {
  secret: string; devices: string[]; linkedAt: number; lastTake?: number; lastErr?: string; handed?: number;
  /** Live calendar (0010): his calendar's private iCal address (never sent back to a phone), whose calendar it is, last read. */
  ics?: string; icsCal?: string; icsAt?: number; icsErr?: string; icsN?: number;
  /** One-press dump (N3): the hash of his capture key, and what he said waiting for the phone. */
  dumpKey?: string; dumps?: Dump[];
}
export interface Dump { id: string; at: number; text: string; n?: number }
const MAX_DUMPS = 20;
type Owners = Record<string, Owner>;
const MAX_DEVICES = 6;

export async function sha256hex(s: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  return Array.from(h, (b) => b.toString(16).padStart(2, "0")).join("");
}
const freshSecret = () => b64uEncode(crypto.getRandomValues(new Uint8Array(32)));

/** One for the whole helper: which accounts are linked, their secret, and their phones. */
export class Courier extends DurableObject {
  private async all(): Promise<Owners> { return (await this.ctx.storage.get<Owners>("owners")) ?? {}; }

  /** A phone (signed in as `uid`) asks for buzzes. Returns the account's secret (made the first time). */
  async link(uid: string, device: string): Promise<string> {
    const all = await this.all();
    for (const [u, o] of Object.entries(all)) if (u !== uid) o.devices = o.devices.filter((d) => d !== device); // a phone belongs to one account
    const o = all[uid] ?? { secret: freshSecret(), devices: [], linkedAt: 0 };
    o.devices = [device, ...o.devices.filter((d) => d !== device)].slice(0, MAX_DEVICES);
    o.linkedAt = Date.now();
    all[uid] = o;
    await this.ctx.storage.put("owners", all);
    return o.secret;
  }
  async unlink(device: string): Promise<void> {
    const all = await this.all();
    for (const o of Object.values(all)) o.devices = o.devices.filter((d) => d !== device);
    await this.ctx.storage.put("owners", all);
  }
  async linked(device: string): Promise<boolean> {
    return Object.values(await this.all()).some((o) => o.devices.includes(device));
  }
  async owners(): Promise<Owners> { return this.all(); }
  /** The account's secret, made the first time (the live calendar can be set up before Buzz is). */
  async ensure(uid: string): Promise<string> {
    const all = await this.all();
    const o = all[uid] ?? { secret: freshSecret(), devices: [], linkedAt: Date.now() };
    all[uid] = o;
    await this.ctx.storage.put("owners", all);
    return o.secret;
  }
  /** A new capture key for the Action button (the old one stops working). Only its hash is kept. */
  async newDumpKey(uid: string): Promise<string> {
    const all = await this.all();
    const o = all[uid] ?? { secret: freshSecret(), devices: [], linkedAt: Date.now() };
    const key = "pk_" + freshSecret();
    o.dumpKey = await sha256hex(key);
    all[uid] = o;
    await this.ctx.storage.put("owners", all);
    return key;
  }
  async whoseDumpKey(key: string): Promise<string | null> {
    if (!/^pk_[A-Za-z0-9_-]{40,60}$/.test(key)) return null;
    const h = await sha256hex(key);
    for (const [uid, o] of Object.entries(await this.all())) if (o.dumpKey && o.dumpKey === h) return uid;
    return null;
  }
  async addDump(uid: string, d: Dump): Promise<void> {
    const all = await this.all();
    const o = all[uid];
    if (!o) return;
    o.dumps = [...(o.dumps ?? []), d].slice(-MAX_DUMPS);
    await this.ctx.storage.put("owners", all);
  }
  /** The phone takes what's waiting (once). */
  async takeDumps(uid: string): Promise<Dump[]> {
    const all = await this.all();
    const o = all[uid];
    if (!o?.dumps?.length) return [];
    const out = o.dumps;
    o.dumps = [];
    await this.ctx.storage.put("owners", all);
    return out;
  }
  async setIcs(uid: string, url: string | null, cal?: string): Promise<void> {
    const all = await this.all();
    const o = all[uid];
    if (!o) return;
    if (url) Object.assign(o, { ics: url, icsCal: cal, icsAt: 0, icsErr: "", icsN: 0 });
    else { delete o.ics; delete o.icsCal; delete o.icsAt; delete o.icsErr; delete o.icsN; }
    await this.ctx.storage.put("owners", all);
  }
  async note(uid: string, patch: Partial<Owner>): Promise<void> {
    const all = await this.all();
    if (!all[uid]) return;
    all[uid] = { ...all[uid], ...patch };
    await this.ctx.storage.put("owners", all);
  }
}

export interface Handoff { deliver(items: unknown[]): Promise<boolean> }

/** Every 5 minutes: take what's waiting in Supabase for each linked account, hand it to their phones. */
export async function courierCron(env: CourierEnv, courier: Courier | DurableObjectStub<Courier>, phone: (device: string) => Handoff): Promise<number> {
  if (!env.SUPABASE_URL || !env.SUPABASE_KEY) return 0;
  let handed = 0;
  const owners = await courier.owners();
  for (const [uid, o] of Object.entries(owners)) {
    if (!o.devices.length) continue;
    let items: unknown[] = [];
    try {
      const r = await fetch(env.SUPABASE_URL.replace(/\/$/, "") + "/rest/v1/rpc/nest_courier", {
        method: "POST",
        headers: { apikey: env.SUPABASE_KEY, "content-type": "application/json" },
        body: JSON.stringify({ secret: o.secret, action: "take" }),
      });
      const b = (await r.json().catch(() => null)) as { ok?: boolean; items?: unknown[]; error?: string } | null;
      if (!r.ok || !b?.ok) { await courier.note(uid, { lastErr: String(b?.error ?? r.status).slice(0, 80) }); continue; }
      items = Array.isArray(b.items) ? b.items : [];
    } catch (e) {
      await courier.note(uid, { lastErr: "error " + String((e as Error)?.message ?? e).slice(0, 70) });
      continue;
    }
    if (items.length) {
      for (const d of o.devices) { try { if (await phone(d).deliver(items)) handed += items.length; } catch { /* that phone's helper is busy: the rest still get it */ } }
    }
    await courier.note(uid, { lastTake: Date.now(), lastErr: "", handed: (o.handed ?? 0) + items.length });
  }
  return handed;
}

/** Tell Supabase the hash of this account's secret, under the phone's own sign-in. */
export async function linkInSupabase(env: CourierEnv, userToken: string, secret: string): Promise<boolean> {
  if (!env.SUPABASE_URL || !env.SUPABASE_KEY) return false;
  const r = await fetch(env.SUPABASE_URL.replace(/\/$/, "") + "/rest/v1/rpc/nest_link_courier", {
    method: "POST",
    headers: { apikey: env.SUPABASE_KEY, authorization: "Bearer " + userToken, "content-type": "application/json" },
    body: JSON.stringify({ hash: await sha256hex(secret) }),
  }).catch(() => null);
  return !!r && r.ok && (await r.json().catch(() => false)) === true;
}

/* ---------- Live calendar (0010) ---------- */
const CAL_EVERY = 14 * 60_000;
const CAL_TZ = "America/Los_Angeles";
/** Read one account's calendar feed and hand the next five weeks to Supabase. Returns how many went in, or why not. */
export async function syncCalendar(env: CourierEnv, courier: Courier | DurableObjectStub<Courier>, uid: string, o: Owner, now = Date.now()): Promise<{ n: number; err: string }> {
  let n = 0, err = "";
  try {
    if (!o.ics || !o.icsCal) return { n: 0, err: "not set up" };
    if (!env.SUPABASE_URL || !env.SUPABASE_KEY) return { n: 0, err: "no supabase" };
    const r = await fetch(o.ics, { headers: { accept: "text/calendar" }, signal: AbortSignal.timeout(15_000) });
    if (!r.ok) err = r.status === 404 || r.status === 403 ? "Google says the address is gone (reset?)" : "Google said " + r.status;
    const text = err ? "" : await r.text();
    if (!err && (text.length > 8_000_000 || !text.includes("BEGIN:VCALENDAR"))) err = "not a calendar";
    if (!err) {
      const { from, to } = calDays(now);
      const { rows } = calendarRows(text, o.icsCal, from, to, CAL_TZ);
      const s = await fetch(env.SUPABASE_URL.replace(/\/$/, "") + "/rest/v1/rpc/nest_courier", {
        method: "POST",
        headers: { apikey: env.SUPABASE_KEY, "content-type": "application/json" },
        body: JSON.stringify({ secret: o.secret, action: "calendar", args: { calendar: o.icsCal, from, to, events: rows.filter((r) => !/·\s*held$/i.test(String((r as { title?: string }).title ?? "").trim())).slice(0, 800) } }),
      });
      const b = (await s.json().catch(() => null)) as { ok?: boolean; cached?: number; error?: string; message?: string } | null;
      if (!s.ok || !b?.ok) err = "supabase: " + String(b?.error ?? b?.message ?? s.status).slice(0, 60);
      else n = b.cached ?? rows.length;
    }
  } catch (e) { err = "error " + String((e as Error)?.message ?? e).slice(0, 60); }
  await courier.note(uid, { icsAt: now, icsErr: err, icsN: n });
  return { n, err };
}

/** Every 5 minutes the helper wakes; each linked calendar is read about every 15. */
export async function calCron(env: CourierEnv, courier: Courier | DurableObjectStub<Courier>, now = Date.now()): Promise<number> {
  let read = 0;
  const owners = await courier.owners();
  for (const [uid, o] of Object.entries(owners)) {
    if (!o.ics || (o.icsAt && now - o.icsAt < CAL_EVERY)) continue;
    await syncCalendar(env, courier, uid, o, now);
    read++;
  }
  return read;
}
