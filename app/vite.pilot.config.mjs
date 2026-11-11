import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";
import { pilotPlugin } from "./pilot-inventory-plugin.mjs";

// `npm run pilot`: sample mode on a person's inventory. Loopback only, and no /api proxy at all: there is no bridge,
// so there is no AWS call and no AI reader. Start it with DF_PILOT_INVENTORY=<path to the file outside Git>.
export default defineConfig({
  plugins: [tailwindcss(), pilotPlugin()],
  server: { host: "127.0.0.1", port: 4400, strictPort: true },
  preview: { host: "127.0.0.1", port: 4400, strictPort: true },
});
