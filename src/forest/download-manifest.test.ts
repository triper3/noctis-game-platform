import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createReadStream, readFileSync } from "node:fs";
import { test } from "node:test";
import { DOWNLOAD_ROOT, DOWNLOAD_VOLUMES, MANIFEST_LIMIT, MEMORY_LIMIT, PART_LIMIT, validateForestManifest } from "./download-manifest.ts";
import type { ForestDownloadManifest } from "./download-manifest.ts";

const HASH = "aB".repeat(32);

test("the shipped ready release contains every real fragment and the complete ZIP hash", async () => {
  const publicRoot = new URL("../../public/", import.meta.url);
  const checked = validateForestManifest(JSON.parse(readFileSync(new URL(`${DOWNLOAD_ROOT}manifest.json`, publicRoot), "utf8")));
  const whole = createHash("sha256");
  let total = 0;
  for (const part of checked.parts) {
    const hash = createHash("sha256");
    let size = 0;
    for await (const chunk of createReadStream(new URL(part.path, publicRoot))) {
      size += chunk.length;
      hash.update(chunk);
      whole.update(chunk);
    }
    assert.equal(size, part.bytes, `real size ${part.index}`);
    assert.equal(hash.digest("hex"), part.sha256, `real bytes ${part.index}`);
    total += size;
  }
  assert.equal(total, checked.totalBytes);
  assert.equal(whole.digest("hex"), checked.sha256);
});
function manifest(sizes: number[] = [PART_LIMIT, 3]): ForestDownloadManifest {
  const fileName = "ForestLetters-Windows-v0.1.0.zip";
  return {
    schema: 1, status: "ready", version: "0.1.0", fileName,
    totalBytes: sizes.reduce((sum, bytes) => sum + bytes, 0), sha256: HASH,
    parts: sizes.map((bytes, ordinal) => ({ index: ordinal + 1, path: `${DOWNLOAD_ROOT}${fileName}.part${String(ordinal + 1).padStart(3, "0")}`, bytes, sha256: HASH })),
  };
}

test("valid numbered release is normalized without mutating the manifest", () => {
  const source = manifest();
  const before = structuredClone(source);
  const checked = validateForestManifest(source);
  assert.equal(checked.parts[0].bytes, 20 * 1024 * 1024);
  assert.equal(checked.parts[1].bytes, 3);
  assert.equal(checked.sha256, HASH.toLowerCase());
  assert.ok(checked.parts.every((part) => part.sha256 === HASH.toLowerCase()));
  assert.deepEqual(source, before);
  assert.notEqual(checked, source);
  assert.notEqual(checked.parts, source.parts);
  assert.notEqual(checked.parts[0], source.parts[0]);
});

test("single byte, exact 20 MiB parts, exact 4 GiB total and 999 parts are supported boundaries", () => {
  assert.equal(validateForestManifest(manifest([1])).totalBytes, 1);
  assert.equal(validateForestManifest(manifest([PART_LIMIT])).parts[0].bytes, PART_LIMIT);
  const archiveLimit = 4 * 1024 ** 3;
  const sizes = Array.from({ length: Math.floor(archiveLimit / PART_LIMIT) }, () => PART_LIMIT);
  sizes.push(archiveLimit % PART_LIMIT);
  assert.equal(validateForestManifest(manifest(sizes)).totalBytes, archiveLimit);
  const many = validateForestManifest(manifest(Array.from({ length: 999 }, () => 1)));
  assert.equal(many.parts.at(-1)?.path.endsWith(".part999"), true);
  assert.equal(MEMORY_LIMIT, 512 * 1024 * 1024);
  assert.equal(MANIFEST_LIMIT, 256 * 1024);
});

test("only a ready schema one release with a matching semantic version filename is accepted", () => {
  for (const value of [null, undefined, "ready", [], 1, false]) assert.throws(() => validateForestManifest(value));
  for (const patch of [{ schema: 2 }, { schema: "1" }, { status: "preparing" }, { status: true }, { version: "1" }, { version: "1.2" }, { version: "v0.1.0" }, { version: "0.1.0-beta" }, { version: "0.1.0\n" }, { fileName: "other-game.zip" }, { fileName: "ForestLetters-Windows-v0.2.0.zip" }]) {
    assert.throws(() => validateForestManifest({ ...manifest(), ...patch }));
  }
});

test("paths reject traversal, external origins, schemes, encoded ambiguity and unlisted assets", () => {
  const expected = manifest().parts[0].path;
  for (const path of [
    `../${expected}`, `downloads/forest-letters/../../secret.zip.part001`, `downloads/forest-letters/%2e%2e/secret.zip.part001`,
    `/${expected}`, `https://evil.example/${expected}`, `https://games.soldavia-demo.com/${expected}`, `//evil.example/${expected}`,
    `file:///E:/${expected}`, `data:application/zip;base64,AA==`, `javascript:alert(1)`, expected.replaceAll("/", "\\"),
    expected.replace("forest-letters/", "forest-letters%2f"), `${expected}?redirect=evil`, `${expected}#fragment`, `${expected}\0`,
    `${expected}.exe`, expected.replace(".part001", ".part002"), expected.replace(".part001", ".part1"),
    expected.replace("ForestLetters", "AnotherGame"), expected.replace("downloads", "Downloads"),
  ]) {
    const source = manifest();source.parts[0].path = path;
    assert.throws(() => validateForestManifest(source), Error, path);
  }
});

test("part numbering must be contiguous, exact, unique and in array order", () => {
  const reversed = manifest();reversed.parts.reverse();assert.throws(() => validateForestManifest(reversed));
  const duplicate = manifest();duplicate.parts[1] = { ...duplicate.parts[0] };assert.throws(() => validateForestManifest(duplicate));
  const omitted = manifest();omitted.parts.shift();assert.throws(() => validateForestManifest(omitted));
  for (const index of [0, 2, -1, 1.1, NaN, "1", null]) {
    const source = manifest();Reflect.set(source.parts[0], "index", index);assert.throws(() => validateForestManifest(source));
  }
  for (const parts of [[], null, {}, "part001", Array.from({ length: 1000 }, () => ({}))]) assert.throws(() => validateForestManifest({ ...manifest(), parts }));
  for (const entry of [null, [], "part001", 1]) assert.throws(() => validateForestManifest({ ...manifest([1]), parts: [entry] }));
});

test("byte counts reject unbounded allocation, fractions and totals inconsistent with parts", () => {
  for (const bytes of [0, -1, .5, PART_LIMIT + 1, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, "20", null]) {
    const source = manifest();Reflect.set(source.parts[0], "bytes", bytes);assert.throws(() => validateForestManifest(source));
  }
  for (const totalBytes of [0, -1, .5, 4 * 1024 ** 3 + 1, NaN, Infinity, "20", undefined, 1]) assert.throws(() => validateForestManifest({ ...manifest(), totalBytes }));
  const excessive = manifest(Array.from({ length: 205 }, () => PART_LIMIT));assert.throws(() => validateForestManifest(excessive));
});

test("all parts and the combined archive require a complete hexadecimal SHA256", () => {
  for (const sha256 of [undefined, null, 123, "", "a".repeat(63), "a".repeat(65), "g".repeat(64), `${"a".repeat(64)}\n`, ` ${"a".repeat(64)}`]) {
    assert.throws(() => validateForestManifest({ ...manifest(), sha256 }));
    const source = manifest();Reflect.set(source.parts[0], "sha256", sha256);assert.throws(() => validateForestManifest(source));
  }
});

test("distribution volumes are fixed to the published release and cannot introduce arbitrary origins", () => {
  const release = manifest(Array.from({ length: 25 }, () => 1));
  release.parts.forEach((part) => { if (part.index !== 13) part.volume = part.index <= 12 ? "a" : "b"; });
  assert.deepEqual(validateForestManifest(release).parts.map((part) => part.volume), [...Array(12).fill("a"), undefined, ...Array(12).fill("b")]);
  for (const volume of ["c", "https://evil.example", "a/../b", null, 1, ""]) {
    const invalid = structuredClone(release);Reflect.set(invalid.parts[0], "volume", volume);
    assert.throws(() => validateForestManifest(invalid));
  }
  const wrongVolume = structuredClone(release);wrongVolume.parts[13].volume = "a";assert.throws(() => validateForestManifest(wrongVolume));
  const wrongLocal = structuredClone(release);wrongLocal.parts[12].volume = "a";assert.throws(() => validateForestManifest(wrongLocal));
  const mixed = structuredClone(release);delete mixed.parts[0].volume;assert.throws(() => validateForestManifest(mixed));
  const otherVersion = structuredClone(release);otherVersion.version = "0.2.0";otherVersion.fileName = "ForestLetters-Windows-v0.2.0.zip";
  otherVersion.parts.forEach((part) => { part.path = part.path.replace("v0.1.0", "v0.2.0"); });
  assert.throws(() => validateForestManifest(otherVersion));
  const tooFew = manifest([1]);tooFew.parts[0].volume = "a";assert.throws(() => validateForestManifest(tooFew));
  assert.deepEqual(DOWNLOAD_VOLUMES.map((volume) => volume.origin), ["https://noctis-forest-download-a.xiaoandy16.chatgpt.site", "https://noctis-forest-download-b.xiaoandy16.chatgpt.site"]);
  assert.ok(DOWNLOAD_VOLUMES.every((volume) => volume.bridgePath === "/download-bridge.html"));
});
