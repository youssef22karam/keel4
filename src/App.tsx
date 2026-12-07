import { useEffect } from "react";
// @ts-ignore - raw markup of the shipyard shell
import shell from "./keel/body.html?raw";
// @ts-ignore - plain JS engine
import { boot } from "./keel/app.js";
declare global { interface Window { keelReady?: boolean; keelWatchdog?: ReturnType<typeof setTimeout>; keelBooted?: boolean; } }
/** KEEL — the procedural shipyard. The engine is a plain three.js module that binds to this markup. */
export default function App() {
  useEffect(() => {
    if (window.keelBooted) return;
    window.keelBooted = true;
    window.keelReady = false;
    const byId = (id: string) => document.getElementById(id);
    window.keelWatchdog = setTimeout(() => {
      if (window.keelReady) return;
      const title = byId("loading-title"), detail = byId("loading-detail"), line = byId("loading-line"), retry = byId("retry-button");
      if (title) title.textContent = "THE ENGINE NEEDS WEBGL";
      if (detail) detail.textContent = "Enable WebGL 2 / hardware acceleration, then reload the shipyard.";
      if (line) line.hidden = true;
      if (retry) retry.hidden = false;
    }, 25000);
    byId("retry-button")?.addEventListener("click", () => location.reload());
    boot();
  }, []);
  return <div style={{ display: "contents" }} dangerouslySetInnerHTML={{ __html: shell }} />;
}
