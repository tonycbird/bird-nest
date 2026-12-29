import { describe, it, expect } from "vitest";
import { dumpReply, dumpText } from "../worker/dump";
import { joinDumps } from "../src/lib/onepress";

describe("one-press dump: what the Shortcut sends", () => {
  it("reads a form, JSON, multipart or plain text", () => {
    expect(dumpText("text=Call+Chris+about+the+leak%0Aempty+the+baptismal", "application/x-www-form-urlencoded")).toBe("Call Chris about the leak\nempty the baptismal");
    expect(dumpText(JSON.stringify({ text: "  order filters  " }), "application/json; charset=utf-8")).toBe("order filters");
    expect(dumpText("--b\r\nContent-Disposition: form-data; name=\"text\"\r\n\r\nsalt the walks\r\n--b--", "multipart/form-data; boundary=b")).toBe("salt the walks");
    expect(dumpText("fix the gym door", "text/plain")).toBe("fix the gym door");
    expect(dumpText("{bad", "application/json")).toBe("");
    expect(dumpText("x".repeat(6000), "text/plain").length).toBe(5000);
  });
  it("answers in one short line that names the first things", () => {
    expect(dumpReply(["Call Chris about the leak", "Empty the baptismal", "Order filters", "Salt the walks"])).toBe("Got 4 things: Call Chris about the leak, Empty the baptismal, and 2 more. Open Perch to put them away.");
    expect(dumpReply(["Fix the gym door."])).toBe("Got 1 thing: Fix the gym door. Open Perch to put it away.");
    expect(dumpReply(null)).toBe("Got it. It's waiting in Perch.");
    expect(dumpReply([])).toBe("Got it. It's waiting in Perch.");
  });
  it("several dumps join oldest first, a blank line apart", () => {
    expect(joinDumps([{ id: "b", at: 2, text: "second " }, { id: "a", at: 1, text: " first" }, { id: "c", at: 3, text: "  " }])).toBe("first\n\nsecond");
  });
});
