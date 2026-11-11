import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";
import { pilotPlugin } from "./pilot-inventory-plugin.mjs";
import { labFor } from "./src/core/labname.ts";

// Goal 19: the page port of this lab (DF_LAB_NAME, default worker1: 4400), from lab/labs.json, as in vite.config.ts.
const lab = labFor(JSON.parse(readFileSync(new URL("../lab/labs.json", import.meta.url), "utf8")), process.env);

// `npm run pilot`: sample mode on a person's inventory. Loopback only, and no /api proxy at all: there is no bridge,
// so there is no AWS call and no AI reader. Start it with DF_PILOT_INVENTORY=<path to the file outside Git>.
export default defineConfig({
  plugins: [tailwindcss(), pilotPlugin()],
  server: { host: "127.0.0.1", port: lab.page, strictPort: true },
  preview: { host: "127.0.0.1", port: lab.page, strictPort: true },
});
