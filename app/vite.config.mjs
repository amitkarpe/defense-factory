import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";

// The page is for the owner's Mac only: bind to loopback, never to the network.
export default defineConfig({
  plugins: [tailwindcss()],
  // /api goes to the local bridge (also loopback only). Without the bridge the page runs on sample data.
  server: { host: "127.0.0.1", port: 4400, strictPort: true, proxy: { "/api": "http://127.0.0.1:4401" } },
  preview: { host: "127.0.0.1", port: 4400, strictPort: true },
});
