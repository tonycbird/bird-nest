/* The Nest helper: a tiny Cloudflare Worker next to the app.
   The app itself is still plain files (dist/). Only /api/* reaches this code.
   Each phone gets its own Notifier (a Durable Object) that keeps its push address and a short
   list of buzzes to send, and wakes itself with an alarm at the exact second one is due.
   The push key (VAPID) is made by the helper itself the first time it's needed and kept in its own
   Durable Object (Keys). Nothing to copy or paste, and the private half never leaves Cloudflare. */
import { DurableObject } from "cloudflare:workers";
import { b64uEncode, pushHostOk, sendPush, vapidPairOk, whyNot, type PushSub, type Vapid } from "./webpush";
import { bankCron, bankFetch, sessionUser, type BankEnv } from "./bank";
import { Courier, courierCron, calCron, syncCalendar, linkInSupabase } from "./courier";
import { briefAt } from "./brief-time";
import { feedCalendar, calDays } from "./ical";
import { dumpReply, dumpText } from "./dump";
import { runSort, sortInput, SORT_CAP, type Ai } from "./sort";
import { runSay, sayInput, SAY_CAP, spent } from "./say";
export { Bank } from "./bank";
export { Courier } from "./courier";

export interface Env extends BankEnv {
  ASSETS: Fetcher;
  NOTIFIER: DurableObjectNamespace<Notifier>;
  KEYS: DurableObjectNamespace<Keys>;
  COURIER: DurableObjectNamespace<Courier>;
  /** Workers AI (a second look at a dump, and Perch's voice). Missing in local tests: the phone does without. */
  AI?: Ai;
  VAPID_SUBJECT?: string;
  PUSH_DEV?: string; // "1" only in local tests: allows a localhost push address
}

export interface Item { id: string; at: number; title: string; body?: string; tag?: string; url?: string; ttl?: number }
type Reply = Record<string, string | number | boolean | null>;
/** briefed: days that got Perch's brief, which takes the place (and the time) of that day's morning buzz (one buzz, not two). */
interface State { sub: PushSub | null; keyHash: string; items: Item[]; sent: number; lastStatus: number; lastAt: number; lastWhy?: string; briefed?: string[] }

const MAX_ITEMS = 80;
/** Too many planned: the soonest ones stay (Dec 26: it used to drop the next ones up). */
const soonest = (items: Item[]) => [...items].sort((a, b) => a.at - b.at).slice(0, MAX_ITEMS);
interface KeyPair { publicKey: string; privateKey: string }

/** The helper's own push key: made once, kept in one Durable Object, the same for every phone. */
export class Keys extends DurableObject<Env> {
  async keys(): Promise<KeyPair> {
    let k = await this.ctx.storage.get<KeyPair>("vapid");
    if (k) return k;
    // Only one key, even if two phones ask at the same moment.
    await this.ctx.blockConcurrencyWhile(async () => {
      k = await this.ctx.storage.get<KeyPair>("vapid");
      if (k) return;
      const kp = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
      const jwk = (await crypto.subtle.exportKey("jwk", kp.privateKey)) as JsonWebKey;
      const raw = new Uint8Array((await crypto.subtle.exportKey("raw", kp.publicKey)) as ArrayBuffer);
      k = { publicKey: b64uEncode(raw), privateKey: String(jwk.d) };
      await this.ctx.storage.put("vapid", k);
    });
    return k!;
  }
  /** A daily counter per name (Brain dump's AI cap; letters for the voice). False, and nothing counted, once any of them is full. */
  async tick(names: string[], maxes: number[], day: string, by = 1): Promise<boolean> {
    const had = await Promise.all(names.map((k) => this.ctx.storage.get<{ day: string; n: number }>("tick:" + k)));
    const n = had.map((c) => (c && c.day === day ? c.n : 0));
    if (n.some((x, i) => x + by > maxes[i])) return false;
    await Promise.all(names.map((k, i) => this.ctx.storage.put("tick:" + k, { day, n: n[i] + by })));
    return true;
  }
}
let cachedKeys: Vapid | null = null;
async function vapidFor(env: Env): Promise<Vapid> {
  if (!cachedKeys) {
    const k = await env.KEYS.get(env.KEYS.idFromName("vapid")).keys();
    cachedKeys = { publicKey: k.publicKey, privateKey: k.privateKey, subject: env.VAPID_SUBJECT || "https://bird-nest.tonyc-bird.workers.dev" };
  }
  return cachedKeys;
}
const LATE_MS = 90_000; // a buzz more than this late is dropped, not sent
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

async function sha256(s: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  return Array.from(h, (b) => b.toString(16).padStart(2, "0")).join("");
}
const clip = (s: unknown, n: number) => (typeof s === "string" ? s.slice(0, n) : undefined);

function cleanItems(raw: unknown, now: number, bodyMax = 160): Item[] {
  if (!Array.isArray(raw)) return [];
  const out: Item[] = [];
  for (const r of raw.slice(0, MAX_ITEMS)) {
    const x = r as Record<string, unknown>;
    const id = clip(x.id, 64), at = Number(x.at), title = clip(x.title, 60);
    if (!id || !title || !Number.isFinite(at) || at < now - 60_000 || at > now + 46 * 864e5) continue; // six weeks and a bit: a heads up still comes if he hasn't opened Perch (Dec 29)
    out.push({ id, at, title, body: clip(x.body, bodyMax), tag: clip(x.tag, 40), url: clip(x.url, 120), ttl: Math.min(Math.max(Number(x.ttl) || 120, 30), 3600) });
  }
  return out;
}

export class Notifier extends DurableObject<Env> {
  private async load(): Promise<State> {
    return (await this.ctx.storage.get<State>("s")) ?? { sub: null, keyHash: "", items: [], sent: 0, lastStatus: 0, lastAt: 0 };
  }
  private async save(s: State): Promise<void> {
    s.items.sort((a, b) => a.at - b.at);
    await this.ctx.storage.put("s", s);
    if (s.sub && s.items.length) await this.ctx.storage.setAlarm(s.items[0].at);
    else await this.ctx.storage.deleteAlarm();
  }
  private vapid(): Promise<Vapid | null> {
    return vapidFor(this.env).catch(() => null);
  }

  /** One call from the phone. `key` proves it's the phone that set this Notifier up. */
  async handle(op: string, key: string, body: Record<string, unknown>): Promise<{ status: number; body: Reply }> {
    const s = await this.load();
    const kh = await sha256(key);
    const now = Date.now();
    if (s.keyHash && s.keyHash !== kh) return { status: 403, body: { error: "not yours" } };

    if (op === "subscribe") {
      const sub = body.sub as PushSub | undefined;
      if (!sub?.endpoint || !sub.keys?.p256dh || !sub.keys?.auth || !pushHostOk(sub.endpoint, this.env.PUSH_DEV === "1")) return { status: 400, body: { error: "bad subscription" } };
      s.sub = { endpoint: sub.endpoint, keys: { p256dh: String(sub.keys.p256dh), auth: String(sub.keys.auth) } };
      s.keyHash = kh;
      await this.save(s);
      return { status: 200, body: { ok: true } };
    }
    if (!s.keyHash) return { status: 404, body: { error: "not set up" } };

    if (op === "schedule") {
      // `replace` clears everything whose id starts with it first (e.g. "shutdown:" for the week).
      const replace = clip(body.replace, 40);
      const items = cleanItems(body.items, now);
      const ids = new Set(items.map((i) => i.id));
      s.items = soonest(s.items.filter((i) => !ids.has(i.id) && !(replace && i.id.startsWith(replace)) && i.at > now - LATE_MS).concat(items));
      s.items = s.items.filter((i) => !briefedMorning(s, i));
      await this.save(s);
      return { status: 200, body: { ok: true, count: s.items.length, next: s.items[0]?.at ?? null } };
    }
    if (op === "cancel") {
      const ids = new Set(Array.isArray(body.ids) ? body.ids.map(String) : []);
      const prefix = clip(body.prefix, 40);
      s.items = s.items.filter((i) => !ids.has(i.id) && !(prefix && i.id.startsWith(prefix)));
      await this.save(s);
      return { status: 200, body: { ok: true, count: s.items.length } };
    }
    if (op === "test") {
      const v = await this.vapid();
      if (!v || !s.sub) return { status: 503, body: { error: "not ready" } };
      let ok = false, status = 0, why = "";
      try {
        const r = await sendPush(s.sub, { title: "Perch", body: "Buzzing works.", tag: "test" }, v, 60);
        ok = r.ok; status = r.status;
        if (!ok) why = await whyNot(r);
        if (status === 404 || status === 410) s.sub = null;
      } catch (e) {
        why = "error " + String((e as Error)?.message ?? e).slice(0, 80);
      }
      s.lastStatus = status; s.lastAt = now; s.lastWhy = why;
      await this.save(s);
      return { status: ok ? 200 : 502, body: { ok, status, why } };
    }
    if (op === "status") return { status: 200, body: { ok: true, subscribed: !!s.sub, count: s.items.length, next: s.items[0]?.at ?? null, sent: s.sent, lastStatus: s.lastStatus, lastWhy: s.lastWhy ?? "" } };
    if (op === "off") {
      await this.ctx.storage.deleteAlarm();
      await this.ctx.storage.deleteAll();
      return { status: 200, body: { ok: true } };
    }
    return { status: 404, body: { error: "unknown" } };
  }

  /** From the courier (not reachable from the web): Nest's brief and meeting alerts, each sent at its time.
      A brief for a day takes the place of that day's morning buzz. */
  async deliver(raw: unknown[]): Promise<boolean> {
    const s = await this.load();
    if (!s.sub || !s.keyHash) return false;
    const now = Date.now();
    // tag "cancel" calls a planned buzz off (a meeting canceled: no "Leave by" for it). Same id = moved, not doubled.
    const all = (Array.isArray(raw) ? raw : []) as Record<string, unknown>[];
    const off = new Set(all.filter((x) => x?.tag === "cancel").map((x) => String(x.id)));
    const lifted = all.filter((x) => x?.tag !== "cancel").map((r) => {
      const x = (r ?? {}) as Record<string, unknown>;
      return { ...x, at: Math.max(Number(x.at) || now, now + 1000), ttl: 3600 }; // picked up late is still worth saying
    });
    const items = briefAt(cleanItems(lifted, now, 240), s.items);
    const briefed = new Set(s.briefed ?? []);
    for (const i of items) if (i.id.startsWith("brief:")) briefed.add(i.id.slice(6));
    s.briefed = [...briefed].sort().slice(-5);
    const ids = new Set(items.map((i) => i.id));
    s.items = soonest(s.items.filter((i) => !ids.has(i.id) && !off.has(i.id)).concat(items).filter((i) => !briefedMorning(s, i)));
    await this.save(s);
    return true;
  }

  /** The alarm: send what's due, drop what's too late, set the next alarm. */
  async alarm(): Promise<void> {
    const s = await this.load();
    const v = await this.vapid();
    const now = Date.now();
    const due = s.items.filter((i) => i.at <= now + 250);
    s.items = s.items.filter((i) => i.at > now + 250);
    const sub = s.sub;
    if (sub && v) {
      for (const it of due) {
        if (now - it.at > LATE_MS) continue;
        try {
          const r = await sendPush(sub, { title: it.title, body: it.body, tag: it.tag, url: it.url }, v, it.ttl);
          s.lastStatus = r.status; s.lastAt = now;
          if (r.ok) { s.sent++; s.lastWhy = ""; } else s.lastWhy = await whyNot(r);
          if (r.status === 404 || r.status === 410) { s.sub = null; s.items = []; break; } // the phone dropped this address
        } catch (e) {
          s.lastStatus = -1; s.lastWhy = "error " + String((e as Error)?.message ?? e).slice(0, 80);
        }
      }
    }
    await this.save(s);
  }
}

/** A morning buzz for a day that already has its brief. */
const briefedMorning = (s: State, i: Item) => i.id.startsWith("morning:") && (s.briefed ?? []).includes(i.id.slice(8));

const BANK_CRON = "23 */3 * * *";
const DEVICE = /^[A-Za-z0-9_-]{16,64}$/;
const KEY = /^[A-Za-z0-9_-]{32,64}$/;

/** Brain dump → things, by Workers AI (worker/sort.ts). Signed in only; capped per day. */
async function sortFetch(req: Request, env: Env): Promise<Response> {
  if (req.method !== "POST") return json({ ok: false, why: "POST_ONLY" }, 405);
  if (!env.AI) return json({ ok: false, why: "NO_AI" }, 503);
  const uid = await sessionUser(req, env);
  if (!uid) return json({ ok: false, why: "SIGN_IN" }, 401);
  const raw = await req.text();
  if (raw.length > 20_000) return json({ ok: false, why: "TOO_BIG" }, 413);
  let body: Record<string, unknown>;
  try { body = JSON.parse(raw) as Record<string, unknown>; } catch { return json({ ok: false, why: "BAD_JSON" }, 400); }
  const input = sortInput(body);
  if (typeof input === "string") return json({ ok: false, why: input }, 400);
  const day = new Date().toISOString().slice(0, 10);
  const keys = env.KEYS.get(env.KEYS.idFromName("vapid"));
  if (!(await keys.tick(["sort:" + uid, "sort:all"], [SORT_CAP.each, SORT_CAP.all], day))) return json({ ok: false, why: "CAP" }, 429);
  try {
    const r = await runSort(env.AI, input);
    if (!r) return json({ ok: false, why: "NO_ANSWER" }, 502);
    return json({ ok: true, ...r });
  } catch (e) {
    return json({ ok: false, why: "AI_ERROR", message: String((e as Error)?.message ?? e).slice(0, 120) }, 502);
  }
}

/** Perch's voice (worker/say.ts): one line in, its sound out. Signed in only; so many letters a day. */
async function sayFetch(req: Request, env: Env): Promise<Response> {
  if (req.method !== "POST") return json({ ok: false, why: "POST_ONLY" }, 405);
  if (!env.AI) return json({ ok: false, why: "NO_AI" }, 503);
  if (!(await sessionUser(req, env))) return json({ ok: false, why: "SIGN_IN" }, 401);
  const raw = await req.text();
  if (raw.length > 4_000) return json({ ok: false, why: "TOO_BIG" }, 413);
  let body: Record<string, unknown>;
  try { body = JSON.parse(raw) as Record<string, unknown>; } catch { return json({ ok: false, why: "BAD_JSON" }, 400); }
  const input = sayInput(body);
  if (typeof input === "string") return json({ ok: false, why: input }, 400);
  const keys = env.KEYS.get(env.KEYS.idFromName("vapid"));
  if (!(await keys.tick(["say:all"], [SAY_CAP], new Date().toISOString().slice(0, 10), input.text.length))) return json({ ok: false, why: "CAP" }, 429);
  try { return (await runSay(env.AI, input)) ?? json({ ok: false, why: "NO_SOUND" }, 502); }
  catch (e) { return spent(e) ? json({ ok: false, why: "CAP" }, 429) : json({ ok: false, why: "AI_ERROR", message: String((e as Error)?.message ?? e).slice(0, 120) }, 502); }
}

/** One-press dump (N3). From the iPhone's Action button (a Shortcut): his capture key + what he said.
    Kept for the phone, counted by the AI when it can, and the Shortcut shows the reply as a notification. */
async function dumpFetch(req: Request, env: Env, what: string | undefined): Promise<Response> {
  if (req.method !== "POST") return json({ ok: false, why: "POST_ONLY" }, 405);
  const courier = env.COURIER.get(env.COURIER.idFromName("courier"));
  const plain = (t: string, status = 200) => new Response(t, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  if (!what) {
    const uid = await courier.whoseDumpKey((req.headers.get("x-perch-key") || "").trim());
    if (!uid) return plain("Perch doesn't know this key. Set it up again in Perch: Settings, One-press dump.", 401);
    const raw = await req.text();
    if (raw.length > 30_000) return plain("That was too long for one dump. Try it in two.", 413);
    const text = dumpText(raw, req.headers.get("content-type") || "");
    if (text.length < 3) return plain("Didn't catch anything. Try again.", 400);
    const keys = env.KEYS.get(env.KEYS.idFromName("vapid"));
    const day = new Date().toISOString().slice(0, 10);
    if (!(await keys.tick(["dump:" + uid], [80], day))) return plain("That's a lot for one day. Open Perch to add more.", 429);
    let sorted: Awaited<ReturnType<typeof runSort>> = null;
    if (env.AI && (await keys.tick(["sort:" + uid, "sort:all"], [SORT_CAP.each, SORT_CAP.all], day))) {
      const { from } = calDays();
      const input = sortInput({ text, today: from, weekday: new Date(from + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" }) });
      // The Shortcut is waiting: the AI gets 8 seconds, then the dump is kept anyway and counted on the phone.
      if (typeof input !== "string") sorted = await Promise.race([runSort(env.AI, input).catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), 8_000))]);
    }
    const id = crypto.randomUUID();
    await courier.addDump(uid, { id, at: Date.now(), text, n: sorted?.items.length });
    return plain(dumpReply(sorted?.items.map((i) => i.title) ?? null));
  }
  const token = /^Bearer\s+(\S+)$/.exec(req.headers.get("authorization") || "")?.[1];
  const uid = token ? await sessionUser(req, env) : null;
  if (!uid || !token) return json({ ok: false, why: "SIGN_IN" }, 401);
  if (what === "key") return json({ ok: true, key: await courier.newDumpKey(uid) });
  if (what === "status") { const o = (await courier.owners())[uid]; return json({ ok: true, set: !!o?.dumpKey, waiting: o?.dumps?.length ?? 0 }); }
  return json({ ok: true, dumps: await courier.takeDumps(uid) });
}

/** Live calendar (0010): his calendar's private address, kept by the helper. Signed in only. */
async function calFetch(req: Request, env: Env, what: string): Promise<Response> {
  if (req.method !== "POST") return json({ ok: false, why: "POST_ONLY" }, 405);
  const token = /^Bearer\s+(\S+)$/.exec(req.headers.get("authorization") || "")?.[1];
  const uid = token ? await sessionUser(req, env) : null;
  if (!uid || !token) return json({ ok: false, why: "SIGN_IN" }, 401);
  const courier = env.COURIER.get(env.COURIER.idFromName("courier"));
  if (what === "status") {
    const o = (await courier.owners())[uid];
    return json({ ok: true, linked: !!o?.ics, calendar: o?.icsCal ?? null, at: o?.icsAt ?? null, err: o?.icsErr ?? "", n: o?.icsN ?? 0 });
  }
  if (what === "unlink") { await courier.setIcs(uid, null); return json({ ok: true, linked: false }); }
  const raw = await req.text();
  if (raw.length > 2_000) return json({ ok: false, why: "TOO_BIG" }, 413);
  let body: { url?: unknown };
  try { body = JSON.parse(raw) as { url?: unknown }; } catch { return json({ ok: false, why: "BAD_JSON" }, 400); }
  const url = String(body.url ?? "").trim();
  const cal = feedCalendar(url);
  if (!cal) return json({ ok: false, why: "NOT_PRIVATE_ADDRESS" }, 400);
  const secret = await courier.ensure(uid);
  if (!(await linkInSupabase(env, token, secret))) return json({ ok: false, why: "SUPABASE" }, 502);
  await courier.setIcs(uid, url, cal);
  const o = (await courier.owners())[uid];
  const r = await syncCalendar(env, courier, uid, o);
  return json({ ok: !r.err, linked: true, calendar: cal, n: r.n, err: r.err });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(req);
    const bank = url.pathname.match(/^\/api\/bank\/([a-z]+)$/);
    if (bank) return bankFetch(req, env, bank[1]);
    if (url.pathname === "/api/sort") return sortFetch(req, env);
    if (url.pathname === "/api/say") return sayFetch(req, env);
    const dump = url.pathname.match(/^\/api\/dump(?:\/(key|take|status))?$/);
    if (dump) return dumpFetch(req, env, dump[1]);
    const cal = url.pathname.match(/^\/api\/cal\/(link|unlink|status)$/);
    if (cal) return calFetch(req, env, cal[1]);
    if (url.pathname === "/api/push/key") {
      const v = await vapidFor(env).catch(() => null);
      // pair: a check that the helper can sign with the key it hands out.
      const pair = v ? await vapidPairOk(v) : false;
      return json({ key: v?.publicKey ?? null, ready: !!v, pair });
    }
    const m = url.pathname.match(/^\/api\/push\/(subscribe|schedule|cancel|test|status|off|link|unlink)$/);
    if (!m) return json({ error: "not found" }, 404);
    if (req.method !== "POST") return json({ error: "POST only" }, 405);
    const text = await req.text();
    if (text.length > 16_000) return json({ error: "too big" }, 413);
    let body: Record<string, unknown>;
    try { body = JSON.parse(text) as Record<string, unknown>; } catch { return json({ error: "bad json" }, 400); }
    const device = String(body.device ?? ""), key = String(body.key ?? "");
    if (!DEVICE.test(device) || !KEY.test(key)) return json({ error: "bad device" }, 400);
    const stub = env.NOTIFIER.get(env.NOTIFIER.idFromName(device));
    const courier = env.COURIER.get(env.COURIER.idFromName("courier"));
    try {
      if (m[1] === "link" || m[1] === "unlink") {
        // Only the phone that set this Notifier up (its key), and for link, signed in to Nest.
        const mine = await stub.handle("status", key, {});
        if (mine.status !== 200) return json(mine.body, mine.status);
        if (m[1] === "unlink") { await courier.unlink(device); return json({ ok: true, linked: false }); }
        const token = /^Bearer\s+(\S+)$/.exec(req.headers.get("authorization") || "")?.[1];
        const uid = token ? await sessionUser(req, env) : null;
        if (!uid || !token) return json({ ok: false, error: "sign in first" }, 401);
        const secret = await courier.link(uid, device);
        if (!(await linkInSupabase(env, token, secret))) return json({ ok: false, error: "supabase said no (is 0006 in?)" }, 502);
        return json({ ok: true, linked: true });
      }
      const r = await stub.handle(m[1], key, body);
      if (m[1] === "off") await courier.unlink(device);
      if (m[1] === "status" && r.status === 200) r.body.linked = await courier.linked(device);
      return json(r.body, r.status);
    } catch (e) {
      return json({ ok: false, why: "error " + String((e as Error)?.message ?? e).slice(0, 120) }, 500);
    }
  },
  /** Every 5 minutes: hand Nest's brief and meeting alerts to the phones.
      Every 3 hours (at :23): pull new bank transactions (Plaid checks the bank a few times a day). */
  async scheduled(c: ScheduledController, env: Env): Promise<void> {
    if (c.cron === BANK_CRON) {
      try { await bankCron(env); } catch (e) { console.log("bank cron", String((e as Error)?.message ?? e)); }
      return;
    }
    try {
      await courierCron(env, env.COURIER.get(env.COURIER.idFromName("courier")), (d) => env.NOTIFIER.get(env.NOTIFIER.idFromName(d)));
    } catch (e) { console.log("courier cron", String((e as Error)?.message ?? e)); }
    try { await calCron(env, env.COURIER.get(env.COURIER.idFromName("courier"))); }
    catch (e) { console.log("calendar cron", String((e as Error)?.message ?? e)); }
  },
};
