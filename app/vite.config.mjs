import { defineConfig } from "vite";
import react from '@vitejs/plugin-react';
// Option C has no bridge, lab connection or AWS route.
export default defineConfig({
  plugins: [react()],
  server: {host:'127.0.0.1',allowedHosts:['.localhost']},
  preview: {host:'127.0.0.1'},
});
