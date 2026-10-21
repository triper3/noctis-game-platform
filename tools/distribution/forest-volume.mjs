import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createReadStream, constants } from "node:fs";
import { copyFile, lstat, mkdir, readFile, readdir, realpath, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { validateVolumeExtras } from "./volume-extras.mjs";
import { DOWNLOAD_RELEASE_LAYOUTS, DOWNLOAD_VOLUMES, forestPartPath, PART_LIMIT, validateForestManifest } from "../../src/forest/download-manifest.ts";

// Original NOCTIS distribution implementation. The shared bridge template is
// copied byte-for-byte from the verified 0.1 source; only pinned data changes.
const sourceDirectory = dirname(fileURLToPath(import.meta.url));
const platformRoot = resolve(sourceDirectory, "../..");
const VERSION = option("version", "0.4.0");
assert(["0.2.0", "0.3.0", "0.4.0", "0.5.0"].includes(VERSION));
const HOSTING_ROOT = `E:/UnrealProjects/ForestLetters/Builds/Hosting/v${VERSION}`;
const PARENTS = ["https://games.soldavia-demo.com", "https://noctis-games.xiaoandy16.chatgpt.site", "http://127.0.0.1:4177", "http://localhost:4177"];
const PAYLOAD_LIMIT = 240 * 1024 ** 2;
const EXPANDED_LIMIT = 256 * 1024 ** 2;

function option(name, fallback) {
  const argument = process.argv.find(value => value.startsWith(`--${name}=`));
  return argument ? argument.slice(name.length + 3) : fallback;
}
function canonicalOrigin(value) {
  const url = new URL(value);
  assert.equal(url.protocol, "https:");
  assert.equal(url.origin, value);
  assert.equal(url.pathname, "/");
  assert(!url.search && !url.hash && !url.username && !url.password);
  return value;
}
async function json(path) { return JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/, "")); }
async function regular(path) {
  const info = await lstat(path);
  assert(info.isFile() && !info.isSymbolicLink(), `Require a real regular file: ${path}`);
  return info;
}
async function sha256(path) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}
async function writePinned(path, data) {
  const bytes = Buffer.from(data);
  await mkdir(dirname(path), { recursive: true });
  try { await writeFile(path, bytes, { flag: "wx" }); }
  catch (error) {
    if (error.code !== "EEXIST") throw error;
    assert.deepEqual(await readFile(path), bytes, `Existing output differs; no overwrite: ${path}`);
  }
}
async function ensureHosting(path, projectId) {
  const desired = { static: { directory: "dist", not_found_handling: "none" }, project_id: projectId };
  try {
    const existing = await json(path);
    assert.equal(existing.project_id, projectId, "Never change an existing Site identity");
    assert.equal(existing.static?.directory, "dist");
    assert(existing.static.not_found_handling === undefined || existing.static.not_found_handling === "none", "No replacing a different configured routing policy");
    assert(Object.keys(existing).every(key => ["project_id", "static"].includes(key)));
    assert(Object.keys(existing.static).every(key => ["directory", "not_found_handling"].includes(key)));
    // The create/open helper writes the same identity with minimal static config.
    // Set an explicit non-SPA policy for these new binary resource Sites only.
    if (existing.static.not_found_handling === undefined) await writeFile(path, JSON.stringify(desired, null, 2) + "\n");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    await writePinned(path, JSON.stringify(desired, null, 2) + "\n");
  }
}
async function exactFiles(folder, prefix = "") {
  const result = [];
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    assert(!entry.isSymbolicLink(), "No symbolic links in a public volume");
    const name = prefix + entry.name;
    if (entry.isDirectory()) result.push(...await exactFiles(join(folder, entry.name), name + "/"));
    else { assert(entry.isFile(), "No special files in a public volume"); result.push(name); }
  }
  return result.sort();
}
function expectedVolumeRoot(hostingRoot, id) {
  assert.match(id, /^(?:[c-z]|[a-z]{2})$/, "0.2 uses new volumes; old A/B stay intact");
  const root = resolve(hostingRoot, `volume-${id}`);
  assert.equal(dirname(root).toLowerCase(), resolve(hostingRoot).toLowerCase());
  return root;
}

async function releaseInputs() {
  const manifestFile = resolve(option("manifest", join(platformRoot, `public/downloads/forest-letters/releases/v${VERSION}/manifest.json`)));
  const planFile = option("hosting-plan");
  assert(planFile, "--hosting-plan=<actual versioned Sites plan> is required");
  const plan = await json(resolve(planFile));
  const manifest = validateForestManifest(await json(manifestFile));
  assert.equal(manifest.version, VERSION);
  assert.equal(plan.schema, 1);
  assert.equal(plan.version, VERSION);
  assert.equal(plan.parts, manifest.parts.length);
  assert.equal(manifest.parts.length, Math.ceil(manifest.totalBytes / PART_LIMIT));
  assert(Array.isArray(plan.volumes) && plan.volumes.length > 0);
  const layout = DOWNLOAD_RELEASE_LAYOUTS[VERSION];
  assert(layout, "Register real Sites origins and exact layout in the platform first");
  assert.equal(layout.partCount, manifest.parts.length);
  assert.equal(layout.ranges.length, plan.volumes.length);
  const seen = new Set();
  const covered = new Set();
  for (const volume of plan.volumes) {
    assert.match(volume.id, /^(?:[c-z]|[a-z]{2}|platform)$/, "Do not rewrite old A/B resource volumes");
    assert(!seen.has(volume.id), "Unique volume IDs"); seen.add(volume.id);
    assert.match(volume.project_id, /^appgprj_[a-f0-9]{32}$/);
    canonicalOrigin(volume.origin);
    if (volume.id === "platform") {
      assert.equal(volume.origin, "https://games.soldavia-demo.com");
      assert.equal(volume.project_id, "appgprj_6abf9b28123c8191b75bb8e1b9c59dcd");
      assert.equal(volume.first, manifest.parts.length); assert.equal(volume.last, manifest.parts.length);
    } else assert(DOWNLOAD_VOLUMES.some(entry => entry.id === volume.id && entry.origin === volume.origin), "Exact compiled origin registration");
    assert(Number.isSafeInteger(volume.first) && Number.isSafeInteger(volume.last));
    assert(volume.first >= 1 && volume.last >= volume.first && volume.last <= manifest.parts.length);
    assert(volume.last - volume.first + 1 <= 12, "At most twelve 20 MiB parts per resource volume");
    assert(layout.ranges.some(range => range.volume === (volume.id === "platform" ? undefined : volume.id) && range.first === volume.first && range.last === volume.last));
    for (let index = volume.first; index <= volume.last; index++) {
      assert(!covered.has(index), "No overlapping volume ranges"); covered.add(index);
      const part = manifest.parts[index - 1];
      assert.equal(part.index, index);
      assert.equal(part.volume, volume.id === "platform" ? undefined : volume.id);
      assert.equal(part.path, forestPartPath(VERSION, index));
      assert.equal(part.bytes, index === manifest.parts.length ? manifest.totalBytes - (index - 1) * PART_LIMIT : PART_LIMIT);
    }
  }
  assert.equal(covered.size, manifest.parts.length, "Every actual part must have exactly one resource volume");
  return { manifest, plan, manifestFile };
}

async function auditVolume(root, sourceRoot) {
  const config = await json(join(root, "volume-config.json"));
  const manifest = validateForestManifest(await json(join(root, "release-manifest.json")));
  const metadata = await json(join(root, "dist/release-volume.json"));
  const hosting = await json(join(root, ".openai/hosting.json"));
  assert.equal(manifest.version, VERSION);
  assert.equal(metadata.version, VERSION);
  assert.equal(metadata.volume, config.volume);
  assert.equal(metadata.protocol, "noctis-forest-download-v1");
  assert.equal(metadata.expectedOrigin, config.expectedOrigin);
  assert.equal(metadata.fileName, manifest.fileName);
  assert.equal(metadata.totalBytes, manifest.totalBytes);
  assert.equal(metadata.sha256, manifest.sha256);
  assert.equal(hosting.project_id, config.projectId);
  assert.deepEqual(hosting.static, { directory: "dist", not_found_handling: "none" });
  assert.deepEqual(metadata.allowedParentOrigins, PARENTS);
  assert.deepEqual(metadata.parts, manifest.parts.filter(part => part.volume === config.volume).map(({ volume, ...part }) => part));
  const records = [];
  let volumeBytes = 0;
  for (const part of metadata.parts) {
    assert.equal(part.path, forestPartPath(VERSION, part.index));
    const output = join(root, "dist", part.path);
    assert.equal((await regular(output)).size, part.bytes);
    assert.equal(await sha256(output), part.sha256);
    if (sourceRoot) {
      const input = join(sourceRoot, part.path);
      assert.equal((await regular(input)).size, part.bytes);
      assert.equal(await sha256(input), part.sha256);
    }
    volumeBytes += part.bytes;
    records.push({ ...part, localPass: true, sourceByteHashMatch: Boolean(sourceRoot) });
  }
  assert.equal(volumeBytes, metadata.volumeBytes);
  let extras;
  try { extras = validateVolumeExtras(await json(join(root, "extra-assets.json")), VERSION, config.volume); }
  catch (error) { if (error.code !== "ENOENT") throw error; }
  let extraBytes = 0;
  if (extras) {
    assert.deepEqual(await json(join(root, "dist/release-extras.json")), extras);
    for (const file of extras.files) {
      assert(!metadata.parts.some(part => part.path === file.path), "An extra cannot replace a complete ZIP member");
      const output = join(root, "dist", file.path);
      assert.equal((await regular(output)).size, file.bytes);
      assert.equal(await sha256(output), file.sha256);
      if (sourceRoot) {
        assert.equal((await regular(join(sourceRoot, file.path))).size, file.bytes);
        assert.equal(await sha256(join(sourceRoot, file.path)), file.sha256);
      }
      extraBytes += file.bytes;
    }
  }
  assert(volumeBytes + extraBytes <= PAYLOAD_LIMIT);
  const files = await exactFiles(join(root, "dist"));
  const expected = ["download-bridge.html", "download-bridge.js", "index.html", "release-volume.json", ...metadata.parts.map(part => part.path), ...(extras ? ["release-extras.json", ...extras.files.map(file => file.path)] : [])].sort();
  assert.deepEqual(files, expected, "Exact public allowlist; no source/config/credential files");
  let expandedBytes = 0;
  for (const file of files) expandedBytes += (await regular(join(root, "dist", file))).size;
  assert(expandedBytes < EXPANDED_LIMIT, "Strictly below Sites 256 MiB expanded archive limit");
  const bridge = await readFile(join(root, "dist/download-bridge.js"), "utf8");
  const template = await readFile(join(root, "source/bridge-template.js"), "utf8");
  assert.equal(bridge, template.replace("__FOREST_VOLUME_CONFIG__", JSON.stringify(metadata)));
  new vm.Script(bridge, { filename: "download-bridge.js" });
  const html = await readFile(join(root, "dist/download-bridge.html"), "utf8");
  assert(html.includes('src="./download-bridge.js"') && !/https?:\/\//.test(html));
  const report = { status: "pass", checkedAt: new Date().toISOString(), volume: config.volume, projectId: config.projectId, expectedOrigin: config.expectedOrigin, parts: records.length, volumeBytes, extraBytes, extraFiles: extras?.files ?? [], expandedBytes, expandedLimitBytes: EXPANDED_LIMIT, publicFiles: files.length, sourceCompared: Boolean(sourceRoot), networkPerformed: false, browserEmbedVerified: false, records };
  await writeFile(join(root, "artifact-check.json"), JSON.stringify(report, null, 2) + "\n");
  return report;
}

async function build() {
  const { manifest, plan } = await releaseInputs();
  const id = option("volume");
  const volume = plan.volumes.find(entry => entry.id === id);
  assert(volume && id !== "platform", "--volume=<actual resource plan ID> is required");
  const hostingRoot = resolve(option("hosting-root", HOSTING_ROOT));
  assert.equal(hostingRoot.toLowerCase(), resolve(HOSTING_ROOT).toLowerCase(), "Use this game's independent E: release output");
  const root = expectedVolumeRoot(hostingRoot, id);
  const sourceRoot = resolve(option("source-root", join(platformRoot, "public")));
  const realSource = await realpath(sourceRoot);
  const parts = manifest.parts.filter(part => part.volume === id).map(({ volume, ...part }) => part);
  const volumeBytes = parts.reduce((sum, part) => sum + part.bytes, 0);
  assert(volumeBytes <= PAYLOAD_LIMIT);
  const config = { volume: id, projectId: volume.project_id, expectedOrigin: volume.origin, firstPart: volume.first, lastPart: volume.last, allowedParentOrigins: PARENTS };
  await writePinned(join(root, "volume-config.json"), JSON.stringify(config, null, 2) + "\n");
  await writePinned(join(root, "release-manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  await writePinned(join(root, "hosting-plan.json"), JSON.stringify(plan, null, 2) + "\n");
  await ensureHosting(join(root, ".openai/hosting.json"), volume.project_id);
  const template = await readFile(join(sourceDirectory, "bridge-template.js"));
  assert.equal(template.toString("utf8").split("__FOREST_VOLUME_CONFIG__").length, 2);
  await writePinned(join(root, "source/bridge-template.js"), template);
  for (const part of parts) {
    const input = join(sourceRoot, part.path);
    const realInput = await realpath(input);
    const inputRelative = relative(realSource, realInput);
    assert(inputRelative && !isAbsolute(inputRelative) && inputRelative !== ".." && !inputRelative.startsWith(".." + sep));
    assert.equal((await regular(input)).size, part.bytes);
    assert.equal(await sha256(input), part.sha256);
    const output = join(root, "dist", part.path);
    await mkdir(dirname(output), { recursive: true });
    try { await copyFile(input, output, constants.COPYFILE_EXCL); }
    catch (error) { if (error.code !== "EEXIST") throw error; }
    assert.equal((await regular(output)).size, part.bytes);
    assert.equal(await sha256(output), part.sha256, "No silently replacing an existing different fragment");
  }
  const extraInput = option("extra-assets");
  if (extraInput) {
    const extras = validateVolumeExtras(await json(resolve(extraInput)), VERSION, id);
    assert(volumeBytes + extras.files.reduce((sum, file) => sum + file.bytes, 0) <= PAYLOAD_LIMIT);
    await writePinned(join(root, "extra-assets.json"), JSON.stringify(extras, null, 2) + "\n");
    for (const file of extras.files) {
      const input = join(sourceRoot, file.path), realInput = await realpath(input);
      const inputRelative = relative(realSource, realInput);
      assert(inputRelative && !isAbsolute(inputRelative) && inputRelative !== ".." && !inputRelative.startsWith(".." + sep));
      assert.equal((await regular(input)).size, file.bytes); assert.equal(await sha256(input), file.sha256);
      const output = join(root, "dist", file.path); await mkdir(dirname(output), { recursive: true });
      try { await copyFile(input, output, constants.COPYFILE_EXCL); } catch (error) { if (error.code !== "EEXIST") throw error; }
      assert.equal((await regular(output)).size, file.bytes); assert.equal(await sha256(output), file.sha256);
    }
    await writePinned(join(root, "dist/release-extras.json"), JSON.stringify(extras, null, 2) + "\n");
  }
  const metadata = { schema: 1, protocol: "noctis-forest-download-v1", volume: id, version: VERSION, expectedOrigin: volume.origin, firstPart: volume.first, lastPart: volume.last, volumeBytes, fileName: manifest.fileName, totalBytes: manifest.totalBytes, sha256: manifest.sha256, allowedParentOrigins: PARENTS, parts };
  await writePinned(join(root, "dist/release-volume.json"), JSON.stringify(metadata, null, 2) + "\n");
  await writePinned(join(root, "dist/download-bridge.js"), template.toString("utf8").replace("__FOREST_VOLUME_CONFIG__", JSON.stringify(metadata)));
  await writePinned(join(root, "dist/download-bridge.html"), '<!doctype html>\n<html lang="zh-CN"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>林间来信 · 下载桥</title></head><body><script src="./download-bridge.js" defer></script><noscript>请返回游戏平台下载。</noscript></body></html>\n');
  await writePinned(join(root, "dist/index.html"), `<!doctype html>\n<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>林间来信 · v${VERSION}发行卷 ${id.toUpperCase()}</title></head><body><main><h1>林间来信 v${VERSION} · 发行卷 ${id.toUpperCase()}</h1><p>本卷提供第 ${volume.first}–${volume.last} 个下载片段。完整下载与校验由游戏平台完成。</p><a href="https://games.soldavia-demo.com/#/games/forest-letters">返回游戏平台</a></main></body></html>\n`);
  const result = await auditVolume(root, sourceRoot);
  console.log(JSON.stringify({ ...result, records: undefined }));
}

async function verifyAll() {
  const { manifest, plan } = await releaseInputs();
  const hostingRoot = resolve(option("hosting-root", HOSTING_ROOT));
  const hash = createHash("sha256");
  let totalBytes = 0;
  const records = [];
  for (const part of manifest.parts) {
    const volume = plan.volumes.find(entry => entry.id === (part.volume ?? "platform"));
    const root = volume.id === "platform" ? resolve(option("source-root", join(platformRoot, "public"))) : join(expectedVolumeRoot(hostingRoot, volume.id), "dist");
    const path = join(root, part.path);
    assert.equal((await regular(path)).size, part.bytes);
    const partHash = createHash("sha256");
    let bytes = 0;
    for await (const chunk of createReadStream(path)) { hash.update(chunk); partHash.update(chunk); bytes += chunk.length; totalBytes += chunk.length; }
    assert.equal(bytes, part.bytes);
    assert.equal(partHash.digest("hex"), part.sha256);
    records.push({ index: part.index, volume: part.volume ?? "platform", bytes, sha256: part.sha256 });
  }
  assert.equal(totalBytes, manifest.totalBytes);
  const digest = hash.digest("hex"); assert.equal(digest, manifest.sha256);
  const report = { status: "pass", checkedAt: new Date().toISOString(), version: VERSION, parts: records.length, totalBytes, sha256: digest, source: "actual sequential resource volume dist bytes plus primary same-origin final part", networkPerformed: false, browserEmbedVerified: false, records };
  await writeFile(join(hostingRoot, "all-volumes-byte-audit.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify({ ...report, records: undefined }));
}

const command = process.argv[2];
if (command === "build") await build();
else if (command === "audit") {
  const root = option("volume-root"); assert(root, "--volume-root is required");
  const result = await auditVolume(resolve(root), option("source-root"));
  console.log(JSON.stringify({ ...result, records: undefined }));
} else if (command === "verify-all") await verifyAll();
else throw new Error("Use build | audit | verify-all; every operation requires actual versioned release inputs.");
