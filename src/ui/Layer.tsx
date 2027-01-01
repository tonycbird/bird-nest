import { Children, cloneElement, isValidElement, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/** Sheets and full-screen views render at the top of the page, never inside the scrolling area,
    so the tab bar can't sit on top of them (iPhone draws a scrolling area as its own layer).
    What opens later goes on top: a sheet opened from the Morning, Close the day or Plan your week sits over that page
    (Dec 31: "2 invites to answer" opened behind it, and looked like it did nothing). */
export function Layer({ children }: { children: ReactNode }) {
  const [over] = useState(() => !!document.querySelector(".flow:not(.leaving)"));
  return createPortal(!over ? children : Children.map(children, (c) => (isValidElement<{ className?: string }>(c) && typeof c.type === "string" ? cloneElement(c, { className: `${c.props.className ?? ""} on-flow`.trim() }) : c)), document.body);
}
