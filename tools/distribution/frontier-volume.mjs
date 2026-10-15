import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { copyFile, lstat, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { FRONTIER_BRIDGE_PROTOCOL, FRONTIER_DOWNLOAD_VOLUMES, FRONTIER_MANIFEST_PATH, FRONTIER_VERSION, validateFrontierManifest } from "../../src/frontier/download-manifest.ts";

// Reuses the previously verified Forest child bridge byte-for-byte except its
// pinned release configuration and independent Frontier protocol literal.
const here = dirname(fileURLToPath(import.meta.url));
const platform = resolve(here, "../..");
const SITE_ID = "appgprj_6ad064f9d7e8819189f8514b2d5a9c21";
const VOLUME = FRONTIER_DOWNLOAD_VOLUMES[0];
const PARENTS = ["https://games.soldavia-demo.com", "https://noctis-games.xiaoandy16.chatgpt.site", "http://127.0.0.1:4177", "http://localhost:4177"];
const EXPANDED_LIMIT = 256 * 1024 ** 2;
function option(name, fallback) { return process.argv.find(value => value.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback; }
async function json(path) { return JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/, "")); }
async function regular(path) { const info = await lstat(path); assert(info.isFile() && !info.isSymbolicLink(), `Require a regular file: ${path}`); return info; }
async function digest(path) { const hash = createHash("sha256"); for await (const chunk of createReadStream(path)) hash.update(chunk); return hash.digest("hex"); }
async function writePinned(path, data) {
  const bytes = Buffer.from(data);
  await mkdir(dirname(path), { recursive: true });
  try { await writeFile(path, bytes, { flag: "wx" }); }
  catch (error) { if (error.code !== "EEXIST") throw error; assert.deepEqual(await readFile(path), bytes, `Refuse changing an existing public file: ${path}`); }
}
function within(root, path) {
  const suffix = relative(root, path);
  assert(suffix && !isAbsolute(suffix) && suffix !== ".." && !suffix.startsWith("..\\") && !suffix.startsWith("../"), `Path leaves declared root: ${path}`);
  return path;
}
async function exactFiles(root, prefix = "") {
  const files = [];
  for (const entry of await readdir(root, { withFileTypes: true })) {
    assert(!entry.isSymbolicLink(), "No symlinks in public volume");
    if (entry.isDirectory()) files.push(...await exactFiles(join(root, entry.name), prefix + entry.name + "/"));
    else { assert(entry.isFile()); files.push(prefix + entry.name); }
  }
  return files.sort();
}
function rootOption() {
  const requested = option("output");
  assert(requested && isAbsolute(requested), "Require an absolute --output=<opened dedicated volume-f project>");
  return resolve(requested);
}
async function checkHosting(root) {
  const path = join(root, ".openai/hosting.json");
  const existing = await json(path); // Never invent or replace a Site identity.
  assert.equal(existing.project_id, SITE_ID);
  assert.equal(existing.static?.directory, "dist");
  assert(existing.static.not_found_handling === undefined || existing.static.not_found_handling === "none");
  if (existing.static.not_found_handling === undefined) {
    await writeFile(path, JSON.stringify({ ...existing, static: { ...existing.static, not_found_handling: "none" } }, null, 2) + "\n");
  }
}
function bridgeSource(template, metadata) {
  assert.equal(template.split("__FOREST_VOLUME_CONFIG__").length, 2);
  assert.equal(template.split('const PROTOCOL = "noctis-forest-download-v1";').length, 2);
  return template.replace("__FOREST_VOLUME_CONFIG__", JSON.stringify(metadata)).replace('const PROTOCOL = "noctis-forest-download-v1";', `const PROTOCOL = "${FRONTIER_BRIDGE_PROTOCOL}";`);
}
async function build() {
  const root = rootOption();
  const partsRoot = option("parts-root");
  assert(partsRoot && isAbsolute(partsRoot), "Require --parts-root=<native hosting directory>");
  await checkHosting(root);
  const manifestPath = resolve(option("manifest", join(platform, "public", FRONTIER_MANIFEST_PATH)));
  const manifest = validateFrontierManifest(await json(manifestPath));
  assert.equal(manifest.parts.length, 3); assert.equal(manifest.totalBytes, 56694332);
  assert.equal(manifest.sha256, "15a4d2b222a987a1313f96a51fc9cea14f9fef74d363cd7ad25b5f03bcd99391");
  const whole = createHash("sha256");
  for (const part of manifest.parts) {
    const source = within(resolve(partsRoot), resolve(partsRoot, part.path));
    assert.equal((await regular(source)).size, part.bytes);
    assert.equal(await digest(source), part.sha256);
    for await (const chunk of createReadStream(source)) whole.update(chunk);
    const destination = within(root, resolve(root, "dist", part.path));
    await mkdir(dirname(destination), { recursive: true });
    try { await regular(destination); assert.equal(await digest(destination), part.sha256); }
    catch (error) { if (error.code !== "ENOENT") throw error; await copyFile(source, destination); }
  }
  assert.equal(whole.digest("hex"), manifest.sha256, "Native fragments reassemble to the exact release ZIP");
  const metadata = { schema: 1, protocol: FRONTIER_BRIDGE_PROTOCOL, version: FRONTIER_VERSION, volume: VOLUME.id, expectedOrigin: VOLUME.origin, allowedParentOrigins: PARENTS, fileName: manifest.fileName, totalBytes: manifest.totalBytes, sha256: manifest.sha256, volumeBytes: manifest.totalBytes, parts: manifest.parts.map(({ volume, ...part }) => part) };
  const template = await readFile(join(here, "bridge-template.js"), "utf8");
  await writePinned(join(root, "release-manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  await writePinned(join(root, "source/bridge-template.js"), template);
  await writePinned(join(root, "dist/release-volume.json"), JSON.stringify(metadata, null, 2) + "\n");
  await writePinned(join(root, "dist/download-bridge.js"), bridgeSource(template, metadata));
  await writePinned(join(root, "dist/download-bridge.html"), '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="robots" content="noindex"><title>边境纪元下载连接</title><script src="./download-bridge.js" defer></script></html>\n');
  await writePinned(join(root, "dist/index.html"), '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="robots" content="noindex"><title>边境纪元 · 资源卷 F</title><p>本页仅提供固定游戏资源。请通过<a href="https://games.soldavia-demo.com/#/games/frontier-era">夜航游戏页面</a>下载。</p></html>\n');
  await audit(root);
}
async function audit(root = rootOption()) {
  const manifest = validateFrontierManifest(await json(join(root, "release-manifest.json")));
  const metadata = await json(join(root, "dist/release-volume.json"));
  const hosting = await json(join(root, ".openai/hosting.json"));
  assert.equal(hosting.project_id, SITE_ID); assert.equal(hosting.static.directory, "dist"); assert.equal(hosting.static.not_found_handling, "none");
  assert.equal(metadata.protocol, FRONTIER_BRIDGE_PROTOCOL); assert.equal(metadata.expectedOrigin, VOLUME.origin); assert.equal(metadata.volume, "f");
  assert.equal(metadata.version, FRONTIER_VERSION); assert.equal(metadata.totalBytes, manifest.totalBytes); assert.equal(metadata.sha256, manifest.sha256);
  assert.deepEqual(metadata.allowedParentOrigins, PARENTS);
  assert.deepEqual(metadata.parts, manifest.parts.map(({ volume, ...part }) => part));
  const expected = ["download-bridge.html", "download-bridge.js", "index.html", "release-volume.json", ...manifest.parts.map(part => part.path)].sort();
  const files = await exactFiles(join(root, "dist"));
  assert.deepEqual(files, expected, "Public files must exactly match the binary/infrastructure allowlist");
  let expanded = 0; const records = []; const whole = createHash("sha256");
  for (const path of files) expanded += (await regular(join(root, "dist", path))).size;
  assert(expanded < EXPANDED_LIMIT);
  for (const part of manifest.parts) {
    const path = join(root, "dist", part.path);
    assert.equal((await regular(path)).size, part.bytes); assert.equal(await digest(path), part.sha256);
    for await (const chunk of createReadStream(path)) whole.update(chunk);
    records.push({ ...part, localSizeShaPass: true });
  }
  assert.equal(whole.digest("hex"), manifest.sha256);
  const script = await readFile(join(root, "dist/download-bridge.js"), "utf8");
  const template = await readFile(join(root, "source/bridge-template.js"), "utf8");
  assert.equal(script, bridgeSource(template, metadata));
  new vm.Script(script);
  const report = { schema: 1, status: "pass", checkedAt: new Date().toISOString(), projectId: SITE_ID, expectedOrigin: VOLUME.origin, version: FRONTIER_VERSION, volume: "f", parts: records, publicFiles: files, expandedBytes: expanded, wholeZipBytes: manifest.totalBytes, wholeZipSha256: manifest.sha256, networkPerformed: false, browserEmbedVerified: false };
  await writeFile(join(root, "artifact-check.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify(report));
  return report;
}
const mode = option("mode", "build");
assert(mode === "build" || mode === "audit");
await (mode === "build" ? build() : audit());
