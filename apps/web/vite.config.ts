import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Absolute asset paths: deep links such as /gh/owner/repo/blob/main/doc.md load the same bundle.
// The site is built to dist/ at the repository root, where Cloudflare Pages and functions/ expect it.
export default defineConfig({
  base: "/",
  plugins: [react(), tailwindcss()],
  build: { outDir: "../../dist", emptyOutDir: true },
});
