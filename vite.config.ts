import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const backend = "http://localhost:3001";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    open: true,
    proxy: {
      "/api": backend,
      "/media": backend,
      "/proxy": backend,
      "/exports": backend,
    },
  },
});
