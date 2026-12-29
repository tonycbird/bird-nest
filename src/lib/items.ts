/* Small lists he keeps (facts, checklists, study plans, dates to remember). Each thing is its own settings row,
   "fact:<id>" and so on, so it syncs and backs up like everything else, and a change to one never overwrites another. */
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "./db";
import { setSetting } from "./settings";

export interface Item { id: string }
export const newId = () => (crypto.randomUUID ? crypto.randomUUID().slice(0, 13) : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`);

export function itemStore<T extends Item>(kind: string) {
  const pre = kind + ":";
  const all = async (): Promise<T[]> => (await db.settings.where("key").startsWith(pre).toArray()).map((r) => r.value as T).filter((v) => !!v && typeof v === "object" && !!v.id);
  const get = async (id: string): Promise<T | null> => ((await db.settings.get(pre + id))?.value as T | undefined) ?? null;
  const put = (x: T): Promise<void> => setSetting(pre + x.id, x);
  const drop = async (id: string): Promise<void> => { await db.settings.delete(pre + id); };
  return {
    all, get,
    use: (): T[] => useLiveQuery(all, [], [] as T[]),
    /** Save it; the undo puts back exactly what was there (or takes it off again). */
    async save(x: T): Promise<() => Promise<void>> {
      const was = await get(x.id);
      await put(x);
      return async () => { if (was) await put(was); else await drop(x.id); };
    },
    async remove(id: string): Promise<() => Promise<void>> {
      const was = await get(id);
      await drop(id);
      return async () => { if (was) await put(was); };
    },
  };
}
