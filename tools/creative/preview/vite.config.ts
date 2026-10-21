import { fileURLToPath } from "node:url";
import { cpSync, createReadStream, existsSync, lstatSync, realpathSync, statSync } from "node:fs";
import path from "node:path";
import { defineConfig } from "vite";
import type { Plugin } from "vite";

const projectRoot = fileURLToPath(new URL("../../../", import.meta.url));
const materialRoot = path.join(projectRoot, "output/creative-tools/material-maker");
const outputRoot = path.join(projectRoot, "output/creative-tools/preview");
const contentTypes: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".json": "application/json; charset=utf-8" };

function localMaterialExports(): Plugin {
  let building = false;
  return {
    name: "read-only-local-material-exports",
    configResolved(config) { building = config.command === "build"; },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const rawPath = (req.url ?? "").split("?")[0];
        if (!rawPath.startsWith("/creative-materials/")) return next();
        const fail = (status: number) => { res.statusCode = status; res.end("Local material asset unavailable"); };
        if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? "")) return fail(403);
        if (req.method !== "GET" && req.method !== "HEAD") return fail(405);
        let relative: string;
        try { relative = decodeURIComponent(rawPath.slice("/creative-materials/".length)); } catch { return fail(400); }
        if (!relative || /[\\%\u0000-\u001f]/.test(relative) || relative.split("/").some((part) => part === "." || part === "..")) return fail(400);
        const extension = path.extname(relative).toLowerCase();
        if (!contentTypes[extension]) return fail(403);
        try {
          const canonicalRoot = realpathSync(materialRoot);
          const canonicalFile = realpathSync(path.resolve(canonicalRoot, relative));
          if (!canonicalFile.startsWith(`${canonicalRoot}${path.sep}`)) return fail(403);
          const stat = statSync(canonicalFile);
          if (!stat.isFile() || stat.size > 64 * 1024 * 1024) return fail(403);
          res.statusCode = 200;
          res.setHeader("Content-Type", contentTypes[extension]);
          res.setHeader("Content-Length", stat.size);
          res.setHeader("X-Content-Type-Options", "nosniff");
          res.setHeader("Cache-Control", "no-store");
          if (req.method === "HEAD") return res.end();
          createReadStream(canonicalFile).on("error", () => res.destroy()).pipe(res);
        } catch { fail(404); }
      });
    },
    closeBundle() {
      if (!building) return;
      // The workbench only serves editable asset categories. Copying all of
      // public also duplicated every historical multi-gigabyte game download.
      for (const directory of ["models", "materials", "textures", "images"]) {
        const source = path.join(projectRoot, "public", directory);
        if (existsSync(source)) cpSync(source, path.join(outputRoot, directory), {
          recursive: true,
          filter: (file) => !lstatSync(file).isSymbolicLink(),
        });
      }
      if (!existsSync(materialRoot)) return;
      cpSync(materialRoot, path.join(outputRoot, "creative-materials"), {
        recursive: true,
        filter(source) {
          const stat = lstatSync(source);
          return !stat.isSymbolicLink() && (stat.isDirectory() || Boolean(contentTypes[path.extname(source).toLowerCase()]));
        },
      });
    },
  };
}

export default defineConfig(({ command }) => ({
  root: fileURLToPath(new URL("./", import.meta.url)),
  publicDir: command === "build" ? false : `${projectRoot}/public`,
  base: "./",
  plugins: [localMaterialExports()],
  build: {
    outDir: outputRoot,
    emptyOutDir: true,
    chunkSizeWarningLimit: 850,
  },
  server: { host: "127.0.0.1", port: 5193, strictPort: true },
  preview: { host: "127.0.0.1", port: 5193, strictPort: true },
}));
