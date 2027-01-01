import { Component, StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";
import "./styles/tokens.css";
import "./styles/app.css";
import "./styles/head.css";
import "./styles/soft.css";
import App from "./App";
import { installRiverBridge } from "./head/river-bridge";
import { installBody } from "./body/install";
import { installSync } from "./lib/sync";
import { installTheme } from "./lib/theme";
import { installTesting } from "./lib/testing";
import { installSheetSwipe } from "./lib/sheet-swipe";
import { installUpdates } from "./lib/update";
import { installKeyboard } from "./lib/keyboard";
import { letGoOnLeave } from "./lib/leave";
import { installFlow } from "./lib/flow";
import { installSaves } from "./lib/saves";

/** If a screen throws, show the error and the way out instead of an empty page. */
class Rescue extends Component<{ children: ReactNode }, { err: string | null }> {
  state = { err: null as string | null };
  static getDerivedStateFromError(e: unknown) { return { err: e instanceof Error ? `${e.message}\n${(e.stack || "").split("\n").slice(0, 4).join("\n")}` : String(e) }; }
  componentDidCatch(e: unknown) {
    const w = window as unknown as { __nestErrors?: string[]; __nestRescue?: (why: string) => void };
    w.__nestErrors?.push(this.state.err || String(e));
    w.__nestRescue?.("A screen crashed.");
  }
  render() { return this.state.err ? <div className="app" /> : this.props.children; }
}

letGoOnLeave(); // before the first save
// Register updates before anything else, so even a screen that crashes still gets the next fix.
try { installUpdates(); } catch (e) { console.error(e); }

try { installTesting(); } catch (e) { console.error(e); }
try { installSaves(); } catch (e) { console.error(e); } // a save that fails says so
try { installTheme(); } catch (e) { console.error(e); }
try { installFlow(); } catch (e) { console.error(e); } // what leaves eases out (Dec 28)
try { installSheetSwipe(); } catch (e) { console.error(e); }
try { installKeyboard(); } catch (e) { console.error(e); } // the iPhone keyboard never covers what he is typing (Dec 12)
try { installRiverBridge(); } catch (e) { console.error(e); }
try { installBody(); } catch (e) { console.error(e); }
try { installSync(); } catch (e) { console.error(e); }

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Rescue><App /></Rescue>
  </StrictMode>,
);
