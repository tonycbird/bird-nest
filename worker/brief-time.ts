/** The day brief takes the morning buzz's place, and its time (Dec 30: "I begin my day around 6am now").
    The phone plans that buzz for when his day starts, so a brief written at 5 waits for 6. No plan: it goes when it was written for. */
export function briefAt<T extends { id: string; at: number }>(items: T[], planned: { id: string; at: number }[]): T[] {
  return items.map((i) => {
    const m = i.id.startsWith("brief:") ? planned.find((p) => p.id === "morning:" + i.id.slice(6)) : undefined;
    return m && m.at > i.at ? { ...i, at: m.at } : i;
  });
}
