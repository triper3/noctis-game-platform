import assert from "node:assert/strict";
import test from "node:test";
import { assetPath, resolveMapManifest } from "./paths.ts";

test("public relative paths and local material exports stay within their asset directories", () => {
  assert.equal(assetPath("public/models/temple/stone-key.glb", "model"), "/models/temple/stone-key.glb");
  assert.equal(assetPath("/creative-materials/神庙/stone_albedo.png", "image"), "/creative-materials/%E7%A5%9E%E5%BA%99/stone_albedo.png");
});

test("remote URLs, local files, traversal and double encoded paths are rejected", () => {
  for (const path of ["https://example.org/a.glb", "//example.org/a.glb", "file:///E:/a.glb", "models/../secret.glb", "models/%2e%2e/secret.glb", "models/%252e%252e/secret.glb", "/@fs/E:/a.glb", "models/a.glb?url=https://example.org", "models\\a.glb"]) {
    assert.throws(() => assetPath(path, "model"), path);
  }
});

test("manifest relative images resolve alongside the manifest and retain supported maps", () => {
  assert.deepEqual(resolveMapManifest({ maps: { albedo: "stone_albedo.png", normal: "/creative-materials/stone_normal.png", unsupported: "ignored.png" } }, "/creative-materials/temple/maps.json"), {
    albedo: "/creative-materials/temple/stone_albedo.png", normal: "/creative-materials/stone_normal.png",
  });
});

test("malformed and remote manifest entries cannot escape local asset validation", () => {
  for (const data of [[], null, {}, { albedo: 2 }, { albedo: "../private.png" }, { albedo: "https://example.org/a.png" }]) {
    assert.throws(() => resolveMapManifest(data, "/creative-materials/maps.json"));
  }
});
