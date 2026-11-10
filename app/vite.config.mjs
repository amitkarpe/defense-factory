import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";

// The page is for the owner's Mac only: bind to loopback, never to the network.
export default defineConfig({
  plugins: [tailwindcss()],
  server: { host: "127.0.0.1", port: 4400, strictPort: true },
  preview: { host: "127.0.0.1", port: 4400, strictPort: true },
});
