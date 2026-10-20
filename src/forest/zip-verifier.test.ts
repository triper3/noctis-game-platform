import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { createForestZipVerifier } from "./zip-verifier.ts";
import { PART_LIMIT } from "./download-manifest.ts";

test("the whole archive is checked across multiple bounded writes", () => {
  const parts = [new Uint8Array(PART_LIMIT).fill(29), new Uint8Array([1, 2, 3])];
  const hash = createHash("sha256"); parts.forEach(part => hash.update(part));
  const expected = hash.digest("hex");
  const verifier = createForestZipVerifier(PART_LIMIT + 3, expected);
  parts.forEach(part => verifier.update(part.buffer));
  assert.equal(verifier.finish(), expected);
  assert.throws(() => verifier.finish());
  assert.throws(() => verifier.update(new ArrayBuffer(1)));
});
test("an incorrect whole SHA, a short file and excessive writes cannot be committed", () => {
  const verifier = createForestZipVerifier(4, "0".repeat(64));
  verifier.update(new Uint8Array([1, 2, 3, 4]).buffer);
  assert.throws(() => verifier.finish(), /SHA256/);
  assert.throws(() => createForestZipVerifier(4, "0".repeat(64)).finish(), /大小/);
  assert.throws(() => createForestZipVerifier(4, "0".repeat(64)).update(new ArrayBuffer(5)), /大小/);
  assert.throws(() => createForestZipVerifier(PART_LIMIT + 1, "0".repeat(64)).update(new ArrayBuffer(PART_LIMIT + 1)), /大小/);
});
