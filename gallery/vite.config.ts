import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const root = fileURLToPath(new URL(".", import.meta.url));

// The gallery is a static page built FROM the kit's source (not from dist/), so a visual test needs no `npm run build`.
// It is never published: dist/ is built by the root vite.config.ts, which does not know this folder.
// Object form on purpose (see CLAUDE.md non-negotiable 3).
export default defineConfig({
  root,
  plugins: [react()],
  build: { outDir: fileURLToPath(new URL("../.gallery-dist", import.meta.url)), emptyOutDir: true },
  preview: { port: 4173, strictPort: true, host: "127.0.0.1" },
});
