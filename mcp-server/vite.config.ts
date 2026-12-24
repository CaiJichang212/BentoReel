import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";

export default defineConfig({
  plugins: [react(), viteSingleFile()],
  root: path.resolve(__dirname, "ui"),
  base: "./",
  build: {
    outDir: path.resolve(__dirname, "dist/ui"),
    emptyOutDir: false,
    assetsInlineLimit: 100 * 1024 * 1024,
    cssCodeSplit: false,
    sourcemap: false,
    minify: "esbuild",
    rollupOptions: {
      input: path.resolve(__dirname, "ui/player.html"),
      output: {
        inlineDynamicImports: true,
      },
    },
  },
});
