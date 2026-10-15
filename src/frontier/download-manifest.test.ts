import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { FRONTIER_DOWNLOAD_VOLUMES, FRONTIER_FILE_NAME, FRONTIER_MANIFEST_PATH, FRONTIER_PART_COUNT, FRONTIER_VERSION, PART_LIMIT, frontierPartPath, isFrontierPart, validateFrontierManifest } from "./download-manifest.ts";

const source = () => JSON.parse(readFileSync(new URL(`../../public/${FRONTIER_MANIFEST_PATH}`, import.meta.url), "utf8"));
test("frontier release preserves the tested preview version and real ZIP identity", () => {
  const manifest = validateFrontierManifest(source());
  assert.equal(FRONTIER_VERSION, "0.2.0-preview.1");
  assert.equal(manifest.fileName, "FrontierEra-0.2.0-preview.1-Windows.zip");
  assert.equal(manifest.fileName, FRONTIER_FILE_NAME);
  assert.equal(manifest.totalBytes, 56694332);
  assert.equal(manifest.sha256, "15a4d2b222a987a1313f96a51fc9cea14f9fef74d363cd7ad25b5f03bcd99391");
  assert.equal(manifest.parts.length, FRONTIER_PART_COUNT);
  assert.deepEqual(manifest.parts.map(part => part.bytes), [PART_LIMIT, PART_LIMIT, 14751292]);
  assert.ok(manifest.parts.every(isFrontierPart));
  assert.deepEqual(FRONTIER_DOWNLOAD_VOLUMES, [{ id: "f", origin: "https://noctis-frontier-download-f.xiaoandy16.chatgpt.site", bridgePath: "/download-bridge.html" }]);
});
test("frontier paths, volume, numbering and release version cannot be replaced", () => {
  for (const version of ["0.2.0", "0.1.0", "0.2.0-preview.2", "0.2.0-preview.1\n", "https://evil.example"])
    assert.throws(() => validateFrontierManifest({ ...source(), version }));
  for (const path of ["../secret", frontierPartPath(1) + "?url=evil", frontierPartPath(1).replaceAll("/", "\\"), "/" + frontierPartPath(1), "https://evil.example/" + frontierPartPath(1), frontierPartPath(1).replace("frontier-era", "forest-letters"), frontierPartPath(2)]) {
    const data = source(); data.parts[0].path = path; assert.throws(() => validateFrontierManifest(data));
  }
  for (const volume of ["a", "b", "c", "d", "e", "https://evil.example", undefined, "F"]) {
    const data = source(); data.parts[0].volume = volume; assert.throws(() => validateFrontierManifest(data));
  }
  for (const index of [0, 2, "1", 1.5, null]) { const data = source(); data.parts[0].index = index; assert.throws(() => validateFrontierManifest(data)); }
  const swapped = source(); swapped.parts.reverse(); assert.throws(() => validateFrontierManifest(swapped));
  const missing = source(); missing.parts.pop(); assert.throws(() => validateFrontierManifest(missing));
});
test("frontier manifest rejects malformed schemas, byte counts and SHA values", () => {
  for (const input of [null, undefined, [], false, 1, "ready"]) assert.throws(() => validateFrontierManifest(input));
  for (const patch of [{ status: "preparing" }, { schema: 2 }, { fileName: "another-game.zip" }, { totalBytes: -1 }, { totalBytes: 12 * PART_LIMIT + 1 }, { totalBytes: "56694332" }, { totalBytes: 56694331.5 }]) assert.throws(() => validateFrontierManifest({ ...source(), ...patch }));
  for (const bytes of [0, -1, PART_LIMIT + 1, "20971520", Infinity, .5]) { const data = source(); data.parts[0].bytes = bytes; assert.throws(() => validateFrontierManifest(data)); }
  for (const sha256 of [undefined, null, "a".repeat(63), "a".repeat(65), "g".repeat(64), "a".repeat(64) + "\n"]) {
    assert.throws(() => validateFrontierManifest({ ...source(), sha256 }));
    const data = source(); data.parts[0].sha256 = sha256; assert.throws(() => validateFrontierManifest(data));
  }
});
test("real screenshot originals retain recorded hashes and the cover is a declared crop", async () => {
  const { createHash } = await import("node:crypto");
  const directory = new URL("../../public/images/frontier/", import.meta.url);
  const record = JSON.parse(readFileSync(new URL("capture-sources.json", directory), "utf8"));
  for (const capture of record.captures) {
    const bytes = readFileSync(new URL(capture.file, directory));
    assert.equal(createHash("sha256").update(bytes).digest("hex"), capture.sha256);
    if (capture.file.endsWith(".png")) assert.equal(capture.sha256, capture.source_sha256);
  }
  assert.deepEqual(record.captures.find((capture: { file: string }) => capture.file === "settlement-cover.webp").crop, [410, 72, 1510, 733]);
});
