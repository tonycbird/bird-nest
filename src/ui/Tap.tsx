/* The tick you can feel (Dec 26). An iPhone gives web apps no way to ask for one, but its own switch makes a small tap when
   it's touched. So on iPhone an invisible switch lies over the check: his finger flips it, the phone ticks, and the check
   does its job. (Since iOS 26.5 only a real touch works, which this is.) Everywhere else there's nothing here at all. */
const can = (() => { try { return /iPhone|iPad/.test(navigator.userAgent) && "switch" in HTMLInputElement.prototype; } catch { return false; } })();
export function Tap({ onTap, className = "" }: { onTap: () => void; className?: string }) {
  if (!can) return null;
  return <input type="checkbox" {...{ switch: "" }} className={"hx " + className} tabIndex={-1} aria-hidden="true" onClick={(e) => { e.stopPropagation(); onTap(); }} />;
}
