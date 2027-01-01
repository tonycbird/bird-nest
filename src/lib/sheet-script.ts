/* The script he pastes into the Google Sheet, once (sheet/perch-sheet.js), with this Perch's address and the sheet's own key in it.
   The notes that only help check it stay behind. */
import code from "../../sheet/perch-sheet.js?raw";
export const sheetScript = (key: string, origin: string): string => {
  if (!/^sk_[A-Za-z0-9_-]{40,60}$/.test(key) || !/^https?:\/\/[A-Za-z0-9.:-]+$/.test(origin)) throw new Error("not a key or an address");
  return code.split("\n").filter((l) => !/^\s*\/\*\* @(?:param|type|returns)\b.*\*\/\s*$/.test(l)).join("\n").replace("__PERCH__", origin).replace("__KEY__", key);
};
