import { useLiveQuery } from "dexie-react-hooks";
import { db, nowISO } from "./db";

export async function setSetting(key: string, value: unknown): Promise<void> {
  await db.settings.put({ key, value, updated_at: nowISO() });
}
export function useSetting<T>(key: string, fallback: T): T {
  return useLiveQuery(async () => ((await db.settings.get(key))?.value as T | undefined) ?? fallback, [key], fallback);
}

/** Save one and hand back an undo that leaves no trace: the old value, or no row at all if there wasn't one. */
export async function setWithUndo(key: string, value: unknown): Promise<() => Promise<void>> {
  const was = await db.settings.get(key); await setSetting(key, value);
  return async () => { if (was) await setSetting(key, was.value); else await db.settings.delete(key); };
}
