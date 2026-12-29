/* Two-way sync (Dec 26): the rules one at a time, then two pretend devices and a pretend cloud doing hundreds of random
   things, online and off, which must always end up holding the same rows with nothing he did last being lost. */
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { NestDB, type Block } from "../src/lib/db";
import { applyRows, double, DOWN, join, same, stampOf, type CloudRow, type Pending } from "../src/lib/twoway";

const DAY = "2026-12-29";
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {}; // SEED=7 ROUNDS=200 for a longer run
const iso = (n: number) => new Date(Date.UTC(2026, 11, 29, 12) + n * 1000).toISOString();
const B = (id: string, x: Partial<Block> = {}): Block => ({ id, day: DAY, start: "08:00", end: "16:30", kind: "life", icon: "work", title: "Work", status: "open", done_at: null, created_at: iso(0), updated_at: iso(0), deleted_at: null, source_type: "week", source_id: DAY + "|work", ...x });

describe("the same block laid out twice", () => {
  const a = B("a", { by: "phone", created_at: iso(0), updated_at: iso(0) }), b = B("b", { by: "mac", created_at: iso(9), updated_at: iso(9) });
  const both = (x: Block, y: Block) => [double(x, y)?.id ?? null, double(y, x)?.id ?? null];
  it("untouched: the older one stays, whichever device asks", () => expect(both(a, b)).toEqual(["b", "b"]));
  it("the one he did something with stays", () => {
    expect(both(a, { ...b, status: "done", updated_at: iso(50) })).toEqual(["a", "a"]);
    expect(both({ ...a, updated_at: iso(60) }, { ...b, status: "skipped", updated_at: iso(50) })).toEqual(["a", "a"]); // moved by Perch loses to skipped by him
  });
  it("taken off on one: the other's copy goes too, unless it was put back later", () => {
    const gone = { ...a, deleted_at: iso(30), updated_at: iso(30) };
    expect(both(gone, b)).toEqual(["b", "b"]);
    expect(both(gone, { ...b, created_at: iso(40), updated_at: iso(40) })).toEqual([null, null]);
    expect(both(gone, { ...b, status: "done", updated_at: iso(20) })).toEqual([null, null]);
  });
  it("two on purpose, or different things, both stay", () => {
    expect(both(a, { ...b, by: "phone" })).toEqual([null, null]);
    expect(both(a, { ...b, source_id: DAY + "|home" })).toEqual([null, null]);
    expect(both({ ...a, source_type: null, source_id: null }, { ...b, source_type: null, source_id: null })).toEqual([null, null]);
    expect(both({ ...a, source_type: "task", source_id: "t1", by: undefined }, { ...b, source_type: "task", source_id: "t1" })).toEqual([null, null]);
  });
});

describe("rows that hold many things", () => {
  it("rings: both sides, newer wins the same ring", () => {
    const phone = { key: "days", value: { "2026-12-28": { open: true, close: true }, [DAY]: { open: true } }, updated_at: iso(10) };
    const mac = { key: "days", value: { "2026-12-27": { close: true }, [DAY]: { one: true, open: false } }, updated_at: iso(5) };
    expect(join("settings", "days", mac, phone)!.value).toEqual({ "2026-12-27": { close: true }, "2026-12-28": { open: true, close: true }, [DAY]: { one: true, open: true } });
  });
  it("Body logs: sessions from both", () => {
    const a = { key: "logs/2026-12", value: { sessions: { "2026-12-01": { n: 1 } }, _u: 5 }, _u: 5 }, b = { key: "logs/2026-12", value: { sessions: { "2026-12-02": { n: 2 } }, _u: 9 }, _u: 9 };
    expect(join("fit", "logs/2026-12", a, b)!.value).toEqual({ sessions: { "2026-12-01": { n: 1 }, "2026-12-02": { n: 2 } }, _u: 9 });
  });
  it("prayers: one added on each is two", () => {
    const row = (at: number, ...ids: string[]) => ({ key: "prayers", value: { items: ids.map((id) => ({ id, text: id + at })) }, updated_at: iso(at) });
    expect((join("settings", "prayers", row(1, "a", "b"), row(5, "a", "c"))!.value as { items: { text: string }[] }).items.map((x) => x.text)).toEqual(["a5", "c5", "b1"]);
  });
  it("anything else is one thing", () => { expect(join("settings", "week", {}, {})).toBeNull(); expect(join("tasks", "days", {}, {})).toBeNull(); });
});

/* ---------- two devices, one cloud ---------- */
let clock = 0; const tick = (n = 1) => (clock += n);
const now = () => Date.UTC(2026, 11, 29, 12) + clock * 1000, nowS = () => new Date(now()).toISOString();
class Cloud { rows = new Map<string, CloudRow>(); }
class Device implements Pending {
  db: NestDB; dirty = new Set<string>(); gone = new Map<string, number>(); seen = new Map<string, string>(); cursor = ""; quietly = false; online = true;
  constructor(public name: string, public cloud: Cloud) {
    this.db = new NestDB("tw-" + name);
    for (const t of DOWN) {
      const mark = (pk: unknown) => { if (!this.quietly) this.dirty.add(t + "|" + String(pk)); };
      this.db.table(t).hook("creating", (pk, o) => mark(pk ?? (o as Record<string, unknown>)[this.db.table(t).schema.primKey.keyPath as string]));
      this.db.table(t).hook("updating", (_m, pk) => mark(pk)); this.db.table(t).hook("deleting", (pk) => { if (!this.quietly) this.gone.set(t + "|" + String(pk), now()); mark(pk); });
    }
  }
  has(t: string, id: string) { return this.dirty.has(t + "|" + id); }
  goneAt(t: string, id: string) { return this.gone.get(t + "|" + id) ?? Infinity; }
  add(t: string, id: string) { this.dirty.add(t + "|" + id); }
  drop(t: string, id: string) { this.dirty.delete(t + "|" + id); }
  async pull() {
    const first = !this.cursor;
    const page = [...this.cloud.rows.values()].filter((r) => !this.cursor || r.updated_at >= this.cursor).sort((a, b) => a.updated_at.localeCompare(b.updated_at));
    const news = page.filter((r) => this.seen.get(r.tbl + "|" + r.id) !== r.updated_at);
    const res = await applyRows(this.db, JSON.parse(JSON.stringify(news)) as CloudRow[], this, async (_t, f) => { this.quietly = true; try { await f(); } finally { this.quietly = false; } }, first);
    for (const r of news) this.seen.set(r.tbl + "|" + r.id, r.updated_at);
    this.cursor = page.length ? page[page.length - 1].updated_at : this.cursor || nowS();
    return res;
  }
  async push() {
    for (const k of [...this.dirty]) {
      const [t, id] = [k.slice(0, k.indexOf("|")), k.slice(k.indexOf("|") + 1)];
      const row = (await this.db.table(t).get(id)) as Record<string, unknown> | undefined;
      tick();
      const r: CloudRow = { tbl: t, id, data: row ? JSON.parse(JSON.stringify(row)) : {}, updated_at: nowS(), deleted_at: row ? ((row.deleted_at as string) ?? null) : new Date(this.gone.get(k) ?? now()).toISOString() };
      this.cloud.rows.set(t + "|" + id, r); this.seen.set(t + "|" + id, r.updated_at); this.dirty.delete(k);
    }
  }
  async sync() { if (!this.online) return; await this.pull(); await this.push(); }
  async all() { const out: Record<string, unknown[]> = {}; for (const t of DOWN) out[t] = (await this.db.table(t).toArray()).sort((a, b) => JSON.stringify(a) < JSON.stringify(b) ? -1 : 1); return out; }
}
let cloud: Cloud, phone: Device, mac: Device;
beforeEach(async () => { clock = 0; cloud = new Cloud(); phone = new Device("phone", cloud); mac = new Device("mac", cloud); for (const d of [phone, mac]) { await d.db.delete(); await d.db.open(); } });
const settle = async () => { for (let i = 0; i < 4; i++) { phone.online = mac.online = true; tick(5); await phone.sync(); await mac.sync(); } };
const task = (id: string, x: Record<string, unknown> = {}) => ({ id, title: id, status: "open", _u: now(), ...x });
const lay = async (d: Device, key = "work") => {
  const have = (await d.db.blocks.where("day").equals(DAY).toArray()).some((b) => b.source_id === DAY + "|" + key);
  if (have) return; // what he took off stays off
  tick(); const id = `${d.name}-${key}-${clock}`;
  await d.db.blocks.add(B(id, { by: d.name, source_id: DAY + "|" + key, title: key, created_at: nowS(), updated_at: nowS() }));
  await d.db.steps.add({ id: id + "-s", block_id: id, n: 1, label: "x", value: null, done_at: null, created_at: nowS(), updated_at: nowS(), deleted_at: null } as never);
};

describe("two devices", () => {
  it("added on one, there on the other; edited and deleted too", async () => {
    await phone.db.tasks.put(task("a") as never); await settle();
    expect((await mac.db.tasks.get("a"))?.title).toBe("a");
    tick(); await mac.db.tasks.put(task("a", { title: "better" }) as never); await settle();
    expect((await phone.db.tasks.get("a"))?.title).toBe("better");
    tick(); await phone.db.tasks.delete("a"); await settle();
    expect(await mac.db.tasks.get("a")).toBeUndefined();
  });
  it("a Mac left alone for a week can't put old things over new ones", async () => {
    await phone.db.tasks.put(task("a") as never); await settle(); mac.online = false;
    for (let i = 0; i < 5; i++) { tick(1000); await phone.db.tasks.put(task("a", { title: "v" + i }) as never); await phone.sync(); }
    await lay(phone); await phone.db.blocks.toCollection().modify({ status: "done", updated_at: iso(++clock) }); await phone.sync();
    await lay(mac); // it opened with no signal and laid out the day itself
    await settle();
    expect((await mac.db.tasks.get("a"))?.title).toBe("v4"); expect((await phone.db.tasks.get("a"))?.title).toBe("v4");
    for (const d of [phone, mac]) { const b = (await d.db.blocks.toArray()).filter((x) => !x.deleted_at); expect(b.map((x) => [x.by, x.status])).toEqual([["phone", "done"]]); expect(await d.db.steps.count()).toBe(1); }
  });
  it("both edited it with no signal: the later edit wins, even when it's sent first", async () => {
    await phone.db.tasks.put(task("a") as never); await settle(); phone.online = mac.online = false;
    tick(10); await mac.db.tasks.put(task("a", { title: "mac 1" }) as never);
    tick(10); await phone.db.tasks.put(task("a", { title: "phone 2" }) as never);
    tick(10); phone.online = true; await phone.sync(); tick(10); mac.online = true; await mac.sync(); await settle();
    expect((await mac.db.tasks.get("a"))?.title).toBe("phone 2"); expect((await phone.db.tasks.get("a"))?.title).toBe("phone 2");
  });
  it("deleted here, changed later there: the change stands", async () => {
    await phone.db.tasks.put(task("a") as never); await settle(); mac.online = false;
    tick(10); await phone.db.tasks.delete("a"); await phone.sync(); tick(10); await mac.db.tasks.put(task("a", { title: "still need this" }) as never); await settle();
    expect((await phone.db.tasks.get("a"))?.title).toBe("still need this");
  });
  it("rings from both days out are all kept", async () => {
    const put = (d: Device, value: unknown) => d.db.settings.put({ key: "days", value, updated_at: nowS() });
    await put(phone, { [DAY]: { open: true } }); await settle(); phone.online = mac.online = false;
    tick(); await put(phone, { [DAY]: { open: true, close: true } }); tick(); await put(mac, { [DAY]: { open: true, one: true } }); await settle();
    for (const d of [phone, mac]) expect((await d.db.settings.get("days"))?.value).toEqual({ [DAY]: { open: true, one: true, close: true } });
  });
  it("this device's own settings stay its own", async () => {
    await phone.db.settings.put({ key: "last_backup", value: "x", updated_at: nowS() }); await settle();
    expect(await mac.db.settings.get("last_backup")).toBeUndefined();
  });
  it("hundreds of random things, on and off line: both end the same, his last edit of each task stands, no doubled block", async () => {
    let seed = +(env.SEED ?? 0) || 11; const r = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646, pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
    for (let round = 0; round < (+(env.ROUNDS ?? 0) || 25); round++) {
      const lastEdit = new Map<string, { at: number; v: string | null }>();
      for (let i = 0; i < 40; i++) {
        const d = pick([phone, mac]), op = r(); tick(1 + Math.floor(r() * 30));
        const id = `r${round}t${Math.floor(r() * 6)}`;
        if (op < 0.35) { const title = `${d.name}${i}`; await d.db.tasks.put(task(id, { title }) as never); lastEdit.set(id, { at: now(), v: title }); }
        else if (op < 0.42) { if (await d.db.tasks.get(id)) { await d.db.tasks.delete(id); lastEdit.delete(id); lastEdit.set(id, { at: now(), v: null }); } }
        else if (op < 0.55) await lay(d, `r${round}k${Math.floor(r() * 3)}`);
        else if (op < 0.65) { const b = pick(await d.db.blocks.toArray()); if (b) await d.db.blocks.update(b.id, pick([{ status: "done", updated_at: nowS() }, { deleted_at: nowS(), updated_at: nowS() }, { start: "09:00", updated_at: nowS() }]) as never); }
        else if (op < 0.75) await d.db.settings.put({ key: `fact:r${round}${Math.floor(r() * 3)}`, value: { id: "x", n: i }, updated_at: nowS() });
        else if (op < 0.85) d.online = !d.online;
        else await d.sync();
      }
      await settle();
      const [a, b] = [await phone.all(), await mac.all()];
      for (const t of DOWN) expect(same(a[t], b[t]), `round ${round}: ${t}\n${JSON.stringify(a[t])}\n${JSON.stringify(b[t])}`).toBe(true);
      expect(phone.dirty.size + mac.dirty.size).toBe(0);
      for (const [id, e] of lastEdit) if (e.v !== null) expect((await phone.db.tasks.get(id))?.title, `round ${round} ${id}`).toBe(e.v);
      const live = (a.blocks as Block[]).filter((x) => !x.deleted_at), keys = live.map((x) => x.source_id);
      expect(new Set(keys).size, JSON.stringify(live)).toBe(keys.length);
      for (const s of a.steps as { block_id: string }[]) expect((a.blocks as Block[]).some((x) => x.id === s.block_id)).toBe(true);
    }
  }, 60_000);
  it("quiet when nothing changes: no row goes back and forth", async () => {
    await phone.db.tasks.put(task("a") as never); await lay(phone); await lay(mac); await settle();
    const before = [...cloud.rows.values()].map((r) => r.updated_at).join();
    for (let i = 0; i < 6; i++) { tick(60); await phone.sync(); await mac.sync(); }
    expect([...cloud.rows.values()].map((r) => r.updated_at).join()).toBe(before);
  });
  it("stamps", () => { expect(stampOf("tasks", { _u: 5, updatedAt: 9 })).toBe(9); expect(stampOf("fit", { value: { _u: 7 }, updated_at: iso(0) })).toBe(7); expect(stampOf("blocks", null)).toBe(0); });
});
