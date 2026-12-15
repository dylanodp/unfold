import { fileURLToPath } from "node:url";

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const appSource = fileURLToPath(new URL("../../packages/app/src/", import.meta.url));

// The desktop window's page: the shared app from packages/app with the desktop platform.
// This folder is not an npm workspace (so the web deploy never installs Electron); the shared
// package and its dependencies resolve from the repository root, which must be installed first.
export default defineConfig({
  base: "/",
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [
      { find: /^@unfold\/app$/, replacement: `${appSource}index.ts` },
      { find: /^@unfold\/app\/index\.css$/, replacement: `${appSource}index.css` },
      { find: /^@unfold\/app\/(platform|store|types|errors|paths)$/, replacement: `${appSource}lib/$1.ts` },
    ],
  },
  server: { port: 5174, strictPort: true, fs: { allow: ["../.."] } },
  build: { outDir: "dist-renderer", emptyOutDir: true },
});
