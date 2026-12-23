import { defineConfig } from "vite";
import { crx } from "@crxjs/vite-plugin";
import manifest from "./manifest.config.ts";

export default defineConfig({
  plugins: [crx({ manifest })],
  build: { target: "es2022", emptyOutDir: true },
  server: { port: 5173, strictPort: true, hmr: { port: 5173 } },
});
