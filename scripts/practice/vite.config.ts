import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
/* A practice copy of Perch he can try from a claude.ai page before a push (Dec 30): the same app, no offline helper, no sign-in, made-up things.
   Build it with scripts/practice/build.sh. Never deployed. */
const root = fileURLToPath(new URL("../..", import.meta.url));
export default defineConfig({
  root,
  base: "./",
  define: { __BUILD__: JSON.stringify("practice") },
  resolve: { alias: { "nest-jsx": root + "/src/jsx" } },
  plugins: [react({ jsxImportSource: "nest-jsx" }), { name: "no-pwa", enforce: "pre", resolveId(id) { return id === "virtual:pwa-register" ? "\0pwa" : null; }, load(id) { return id === "\0pwa" ? "export const registerSW = () => async () => {};" : null; } }],
  build: { emptyOutDir: true, copyPublicDir: false, chunkSizeWarningLimit: 9000, rollupOptions: { input: root + "/index.html", output: { entryFileNames: "a/[name].js", chunkFileNames: "a/[name].js", assetFileNames: "a/[name][extname]" } } },
});
