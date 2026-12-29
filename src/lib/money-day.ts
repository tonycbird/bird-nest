/* The live side of money in the day (the words are in money-words.ts): read only, and quiet while Money is off. */
import { useLiveQuery } from "dexie-react-hooks";
import { moneyNow, tonight } from "./budget";
import { useFocus } from "./focus";
import type { MoneyNow } from "./money-words";
export * from "./money-words";

/** The numbers, while Money is on (undefined while loading, null when there's nothing to show). */
export function useMoneyNow(day: string): MoneyNow | null | undefined {
  const on = useFocus().money;
  return useLiveQuery(async () => (on ? await moneyNow(day) : null), [day, on], undefined);
}
export function useTonight(day: string) {
  const on = useFocus().money;
  return useLiveQuery(async () => (on ? await tonight(day) : null), [day, on], undefined);
}
