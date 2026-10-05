import { defineConfig } from "vite";
import type { Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

export default defineConfig(({ command }) => ({
  // Source history retains every verified release fragment. Public builds
  // contain the manifest; the two distribution Sites serve the large files.
  publicDir: command === "build" ? false : "public",
  plugins: [react(), ...(command === "build" ? [{
    name: "copy-public-without-distribution-volumes",
    generateBundle() {
      const visit = (directory: string, prefix = "") => {
        for (const entry of readdirSync(directory, { withFileTypes: true })) {
          const name = prefix + entry.name;
          const file = resolve(directory, entry.name);
          if (entry.isDirectory()) visit(file, name + "/");
          else if (entry.isFile() && (!/^downloads\/forest-letters\/ForestLetters-Windows-v\d+\.\d+\.\d+\.zip\.part\d{3}$/.test(name) || name === "downloads/forest-letters/ForestLetters-Windows-v0.1.0.zip.part013")) {
            this.emitFile({ type: "asset", fileName: name, source: readFileSync(file) });
          }
        }
      };
      visit(resolve("public"));
    },
  } satisfies Plugin] : [])],
  base: "./",
  server: { port: 4173, strictPort: true },
  preview: { port: 4173, strictPort: true },
}));
