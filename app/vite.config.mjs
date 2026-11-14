import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";
import { labFor } from "./src/core/labname.ts";

// Goal 19: the ports of this lab (DF_LAB_NAME, default worker1: page 4400, bridge 4401), from lab/labs.json.
const lab = labFor(JSON.parse(readFileSync(new URL("../lab/labs.json", import.meta.url), "utf8")), process.env);

// M5 slice 8: this old page is a test harness only (README.md, Issue #271). The console is the page; a plain `npx vite` here
// stops with one line. lab/e2e.sh and ./ci.sh set DF_OLD_PAGE=1. Pilot mode moved to the console (Goal 41): `npm run pilot` in console/.
if (process.env.DF_OLD_PAGE !== "1") throw new Error("app/ is the old page, kept as a test harness only. Start the console: npm run dev (sample data) or npm run lab.");

// The page is for the owner's Mac only: bind to loopback, never to the network.
export default defineConfig({
  plugins: [tailwindcss()],
  // /api goes to the local bridge (also loopback only). Without the bridge the page runs on sample data.
  server: { host: "127.0.0.1", port: lab.page, strictPort: true, proxy: {
    "/api": {
      target: `http://127.0.0.1:${lab.bridge}`,
      // The page asks /api/health once at start to learn whether a bridge runs. With no bridge that answer is "no", not an error in the browser console (Issue #213).
      configure: (proxy) => proxy.on("error", (_err, req, res) => {
        if (!("writeHead" in res) || res.headersSent) return;
        const probe = req.url?.split("?")[0] === "/api/health";
        res.writeHead(probe ? 200 : 502, { "content-type": "application/json" });
        res.end(probe ? '{"ok":false}' : '{"error":"The lab bridge does not answer. Is it running?"}');
      }),
    },
  } },
  preview: { host: "127.0.0.1", port: lab.page, strictPort: true },
});
