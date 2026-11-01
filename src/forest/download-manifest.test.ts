import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { DOWNLOAD_ROOT, DOWNLOAD_VOLUMES, FOREST_MANIFEST_PATH, forestPartPath, MANIFEST_LIMIT, MEMORY_LIMIT, PART_LIMIT, validateForestManifest } from "./download-manifest.ts";
import type { ForestDownloadManifest } from "./download-manifest.ts";

const HASH = "aB".repeat(32);

const historicalPins = {
  "0.5.0": "9834768386ea97ad28ca2c4b06f3992cb3ae12f93600bfa29ce0fb95075af542",
  "0.1.0": "e365e4eaf21478d64106da3371b3312f295d6b4a5520c0efcaa1482410f79846",
  "0.2.0": "d38aef2ca1fc50c8f515ccdbc0ad5aa1c22ee17608633231182dd0f412b66a39",
  "0.3.0": "3ede381edacc8d96d6cd254b0576510ece4572e876a748b431cab41250375919",
  "0.4.0": "ade5f43faa41f20e23dac6570c2def2ca8b6e1a8364c21968ff49191504edea0",
} as const;
function historicalRelease(version: keyof typeof historicalPins): ForestDownloadManifest {
  const path = version === "0.1.0" ? `${DOWNLOAD_ROOT}manifest.json` : `${DOWNLOAD_ROOT}releases/v${version}/manifest.json`;
  const original = JSON.parse(readFileSync(new URL(`../../public/${path}`, import.meta.url), "utf8"));
  assert.equal(createHash("sha256").update(JSON.stringify(original)).digest("hex"), historicalPins[version], `immutable historical metadata ${version}`);
  return validateForestManifest(original);
}
test("historical0.1 metadata retains its complete pinned archive identity after payload retirement", () => {
  const checked = historicalRelease("0.1.0");
  assert.equal(checked.totalBytes, 520978681);
  assert.equal(checked.sha256, "9170979bffdfa26e2b129230e550968ae44ee555b284d339e2a3a957521f859b");
  assert.equal(checked.parts.length, 25);
});
test("the current delivery channel ships no retired game payloads while retaining immutable metadata", () => {
  const publicRoot = new URL("../../public/", import.meta.url);
  for (const version of Object.keys(historicalPins) as (keyof typeof historicalPins)[]) {
    for (const part of historicalRelease(version).parts) assert.equal(existsSync(new URL(part.path, publicRoot)), false, `retired binary must not return to source: ${part.path}`);
  }
  assert.equal(existsSync(new URL("downloads/forest-letters/releases/v0.4.0/delta-from-v0.3.0/ForestLetters-Delta-v0.3.0-to-v0.4.0.zip.part099", publicRoot)), false);
  const channel = JSON.parse(readFileSync(new URL(`${DOWNLOAD_ROOT}delivery-channel.json`, publicRoot), "utf8"));
  const current = validateForestManifest(JSON.parse(readFileSync(new URL(FOREST_MANIFEST_PATH, publicRoot), "utf8")));
  assert.equal(channel.enabled, true); assert.equal(channel.version, current.version);
  assert.equal(channel.sha256, current.sha256); assert.equal(channel.totalBytes, current.totalBytes);
  assert.equal(channel.repository, "triper3/forest-letters-downloads");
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
  assert.deepEqual(DOWNLOAD_VOLUMES.filter(volume => ["a", "b"].includes(volume.id)).map((volume) => volume.origin), ["https://noctis-forest-download-a.xiaoandy16.chatgpt.site", "https://noctis-forest-download-b.xiaoandy16.chatgpt.site"]);
  assert.ok(DOWNLOAD_VOLUMES.every((volume) => volume.bridgePath === "/download-bridge.html"));
});

test("0.2 artifacts have an independent immutable release path, without replacing legacy 0.1", () => {
  assert.equal(FOREST_MANIFEST_PATH, "downloads/forest-letters/releases/v0.7.0/manifest.json");
  assert.equal(forestPartPath("0.1.0", 13), "downloads/forest-letters/ForestLetters-Windows-v0.1.0.zip.part013");
  assert.equal(forestPartPath("0.2.0", 13), "downloads/forest-letters/releases/v0.2.0/ForestLetters-Windows-v0.2.0.zip.part013");
  const current = manifest([1]);
  current.version = "0.2.0"; current.fileName = "ForestLetters-Windows-v0.2.0.zip";
  assert.throws(() => validateForestManifest(current));
  current.parts[0].path = forestPartPath(current.version, 1);
  assert.equal(validateForestManifest(current).version, "0.2.0");
});

test("historical0.2 retains its complete pinned ZIP contract after binary retirement", () => {
  const release = historicalRelease("0.2.0");
  assert.equal(release.version, "0.2.0");
  assert.equal(release.fileName, "ForestLetters-Windows-v0.2.0.zip");
  assert.equal(release.totalBytes, 767505477);
  assert.equal(release.sha256, "96b40890911ef2d8f014d2291d3b8cca1ff65c340345a82c3fb8918901af9ecf");
  assert.equal(release.parts.length, 37);
  assert.deepEqual(release.parts.map(part => part.volume), [...Array(12).fill("c"), ...Array(12).fill("d"), ...Array(12).fill("e"), undefined]);
  assert.ok(release.parts.slice(0, 36).every(part => part.bytes === PART_LIMIT));
  const last = release.parts[36];
  assert.equal(last.bytes, 12530757);
});

test("0.2 remote volumes and the primary last part cannot be reassigned by a manifest", () => {
  const publicRoot = new URL("../../public/", import.meta.url);
  const release = validateForestManifest(JSON.parse(readFileSync(new URL("downloads/forest-letters/releases/v0.2.0/manifest.json", publicRoot), "utf8")));
  const origins = DOWNLOAD_VOLUMES.filter(volume => ["c", "d", "e"].includes(volume.id)).map(volume => volume.origin);
  assert.deepEqual(origins, ["https://noctis-forest-download-c.xiaoandy16.chatgpt.site", "https://noctis-forest-download-d.xiaoandy16.chatgpt.site", "https://noctis-forest-download-e.xiaoandy16.chatgpt.site"]);
  for (const [index, volume] of [[0, "a"], [12, "c"], [24, "d"], [36, "e"], [0, undefined], [0, "https://evil.example"]] as const) {
    const invalid = structuredClone(release);
    if (volume === undefined) delete invalid.parts[index].volume; else invalid.parts[index].volume = volume;
    assert.throws(() => validateForestManifest(invalid));
  }
  const fewer = structuredClone(release); fewer.parts.pop(); fewer.totalBytes -= 12530757;
  assert.throws(() => validateForestManifest(fewer));
});


test("historical0.3 pins archive and route metadata after retiring the old payload", () => {
  const release = historicalRelease("0.3.0");
  assert.equal(release.version, "0.3.0");
  assert.equal(release.totalBytes, 2138423307);
  assert.equal(release.sha256, "757e4a29c08863f3636ece6a601991a252778601761241a6e8cbf413d019431b");
  assert.equal(release.parts.length, 102);
  assert.deepEqual(release.parts.map(part => part.volume), [..."ghijklmn"].flatMap(id => Array(12).fill(id)).concat(Array(5).fill("o"), [undefined]));
  for (const index of [0, 12, 96, 101]) {
    const wrong = structuredClone(release); wrong.parts[index].volume = "c";
    assert.throws(() => validateForestManifest(wrong));
  }
});

test("historical0.4 preserves exact archive and origin metadata while its payload is retired", () => {
  const publicRoot = new URL("../../public/", import.meta.url);
  const release = historicalRelease("0.4.0");
  assert.equal(release.version, "0.4.0"); assert.equal(release.totalBytes, 2139911630);
  assert.equal(release.sha256, "59a0b07ee459e2074618e1056f1d777780b3040b7089d290a42f9f8ba9b27099");
  assert.equal(release.parts.length, 103);
  assert.deepEqual(release.parts.map(part => part.volume), [..."pqrstuvw"].flatMap(id => Array(12).fill(id)).concat(Array(6).fill("x"), [undefined]));
  const last = release.parts.at(-1)!; assert.equal(last.bytes, 816590);
  for (const index of [0, 12, 96, 102]) {
    const wrong = structuredClone(release); wrong.parts[index].volume = "g";
    assert.throws(() => validateForestManifest(wrong));
  }
  assert.deepEqual(DOWNLOAD_VOLUMES.filter(volume => [..."pqrstuvwx"].includes(volume.id)).map(volume => volume.origin),
    [..."pqrstuvwx"].map(id => `https://noctis-forest-download-${id}.xiaoandy16.chatgpt.site`));
  for (const version of ["0.1.0", "0.2.0", "0.3.0"]) {
    const path = version === "0.1.0" ? `${DOWNLOAD_ROOT}manifest.json` : `${DOWNLOAD_ROOT}releases/v${version}/manifest.json`;
    assert.equal(validateForestManifest(JSON.parse(readFileSync(new URL(path, publicRoot), "utf8"))).version, version);
  }
});

test("0.5 pins all 103 parts to independent Y-AG sources and retains the exact package identity", () => {
  const release = historicalRelease("0.5.0");
  assert.equal(release.version, "0.5.0");
  assert.equal(release.totalBytes, 2146853242);
  assert.equal(release.sha256, "495dd9d4b85b39b6a3ee965ab75fe4441e1f059857eda5690df1577ac5871b60");
  const ids = ["y", "z", "aa", "ab", "ac", "ad", "ae", "af", "ag"];
  assert.equal(release.parts.length, 103);
  assert.deepEqual(release.parts.map(part => part.volume), ids.slice(0, 8).flatMap(id => Array(12).fill(id)).concat(Array(7).fill("ag")));
  assert.deepEqual(DOWNLOAD_VOLUMES.filter(volume => ids.includes(volume.id)).map(volume => volume.origin),
    ids.map(id => `https://noctis-forest-download-${id}.xiaoandy16.chatgpt.site`));
  const last = release.parts.at(-1)!;
  assert.equal(last.bytes, 7758202);
  assert.equal(last.sha256, "adde88d30fdebcb172623e011f4997dd185626b41d5bc4e0ffd2c3999923b338");
  for (const index of [0, 12, 24, 96, 102]) {
    const invalid = structuredClone(release); invalid.parts[index].volume = "x";
    assert.throws(() => validateForestManifest(invalid));
    delete invalid.parts[index].volume;
    assert.throws(() => validateForestManifest(invalid));
  }
});

test("historical0.6 retains its actual158-part GitHub metadata after the07 channel selection", () => {
  const publicRoot = new URL("../../public/", import.meta.url);
  const release = validateForestManifest(JSON.parse(readFileSync(new URL("downloads/forest-letters/releases/v0.6.0/manifest.json", publicRoot), "utf8")));
  assert.equal(release.version, "0.6.0");
  assert.equal(release.totalBytes, 3306215058);
  assert.equal(release.sha256, "7b53a0c8e22f0b2b62928b01e1c44563d3c8ea3acb509ab8bb71c9a7ce0bad3d");
  assert.equal(release.parts.length, 158);
  for (const part of release.parts) {
    assert.equal(part.volume, undefined);
    assert.equal(existsSync(new URL(part.path, publicRoot)), false);
  }
  const inventory = readFileSync(new URL("downloads/forest-letters/releases/v0.6.0/game-files.json", publicRoot));
  assert.equal(createHash("sha256").update(inventory).digest("hex"), "cefc5fc0a7b577d4ecb5bae4177005c16fc51c20582c703bd9864843473087f1");
  assert.equal(JSON.parse(inventory.toString("utf8")).files.length, 79);
});
