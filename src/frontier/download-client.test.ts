import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { downloadFrontierArchive, frontierManifestUrl, readFrontierManifest } from "./download-client.ts";
import type { SaveWriter, TransferProgress } from "./download-client.ts";
import { FRONTIER_FILE_NAME, FRONTIER_VERSION, PART_LIMIT, frontierPartPath } from "./download-manifest.ts";
import type { FrontierDownloadManifest } from "./download-manifest.ts";

// Independent Node crypto reference; three valid 20 MiB transport boundaries.
const blocks = [new Uint8Array(PART_LIMIT).fill(37), new Uint8Array(PART_LIMIT).fill(99), new TextEncoder().encode("A complete original strategy game package fixture.")];
const whole = createHash("sha256"); blocks.forEach(block => whole.update(block));
const valid: FrontierDownloadManifest = { schema: 1, status: "ready", version: FRONTIER_VERSION, fileName: FRONTIER_FILE_NAME, totalBytes: blocks.reduce((sum, block) => sum + block.byteLength, 0), sha256: whole.digest("hex"), parts: blocks.map((block, ordinal) => ({ index: ordinal + 1, path: frontierPartPath(ordinal + 1), bytes: block.byteLength, sha256: createHash("sha256").update(block).digest("hex"), volume: "f" })) };
const bytes = (index: number) => blocks[index - 1].buffer.slice(blocks[index - 1].byteOffset, blocks[index - 1].byteOffset + blocks[index - 1].byteLength) as ArrayBuffer;
function sink() {
  const state = { writes: [] as number[], close: 0, abort: 0 };
  const writer: SaveWriter = { async write(data) { state.writes.push(data.byteLength); }, async close() { state.close++; }, async abort() { state.abort++; } };
  return { state, writer };
}
test("incremental whole ZIP SHA matches independent Node crypto before closing the writer", async () => {
  const { state, writer } = sink(); const phases: TransferProgress[] = [];
  const result = await downloadFrontierArchive(valid, { signal: new AbortController().signal, onProgress: value => phases.push(value), openWriter: async () => writer, readPart: async part => bytes(part.index) });
  assert.deepEqual(state.writes, blocks.map(block => block.byteLength));
  assert.equal(state.close, 1); assert.equal(state.abort, 0);
  assert.equal(result.sha256, valid.sha256); assert.equal(result.bytes, valid.totalBytes); assert.equal(result.blob, undefined);
  assert.equal(phases.at(-1)?.phase, "done");
});
test("valid individual parts with a wrong whole ZIP digest abort instead of committing", async () => {
  const { state, writer } = sink();
  await assert.rejects(downloadFrontierArchive({ ...valid, sha256: "0".repeat(64) }, { signal: new AbortController().signal, onProgress() {}, openWriter: async () => writer, readPart: async part => bytes(part.index) }), /完整 ZIP/);
  assert.equal(state.writes.length, 3); assert.equal(state.close, 0); assert.equal(state.abort, 1);
});
test("a corrupted or truncated part never reaches the writer", async () => {
  for (const truncated of [false, true]) {
    const { state, writer } = sink();
    await assert.rejects(downloadFrontierArchive(valid, { signal: new AbortController().signal, onProgress() {}, openWriter: async () => writer, readPart: async () => {
      if (truncated) return new ArrayBuffer(7);
      const corrupted = new Uint8Array(bytes(1)); corrupted[0] ^= 1; return corrupted.buffer;
    } }), truncated ? /大小/ : /SHA256/);
    assert.equal(state.writes.length, 0); assert.equal(state.close, 0); assert.equal(state.abort, 1);
  }
});
test("cancellation after a partial write aborts the temporary file and stops later reads", async () => {
  const abort = new AbortController(); const { state, writer } = sink(); let reads = 0;
  const originalWrite = writer.write;
  writer.write = async data => { await originalWrite(data); abort.abort(); };
  await assert.rejects(downloadFrontierArchive(valid, { signal: abort.signal, onProgress() {}, openWriter: async () => writer, readPart: async part => { reads++; return bytes(part.index); } }), { name: "AbortError" });
  assert.equal(reads, 1); assert.equal(state.writes.length, 1); assert.equal(state.close, 0); assert.equal(state.abort, 1);
});
test("sink failure is preserved and the partial file is aborted", async () => {
  const { state, writer } = sink(); writer.write = async () => { throw new Error("disk full"); };
  await assert.rejects(downloadFrontierArchive(valid, { signal: new AbortController().signal, onProgress() {}, openWriter: async () => writer, readPart: async part => bytes(part.index) }), /disk full/);
  assert.equal(state.close, 0); assert.equal(state.abort, 1);
});
test("the bounded Blob fallback applies the same whole ZIP check", async () => {
  const result = await downloadFrontierArchive(valid, { signal: new AbortController().signal, onProgress() {}, readPart: async part => bytes(part.index) });
  assert.equal(result.blob?.size, valid.totalBytes);
  assert.equal(createHash("sha256").update(new Uint8Array(await result.blob!.arrayBuffer())).digest("hex"), valid.sha256);
});
test("an already cancelled download opens no picker and reads no data", async () => {
  const abort = new AbortController(); abort.abort(); let calls = 0;
  await assert.rejects(downloadFrontierArchive(valid, { signal: abort.signal, onProgress() {}, openWriter: async () => { calls++; return sink().writer; }, readPart: async () => { calls++; return bytes(1); } }), { name: "AbortError" });
  assert.equal(calls, 0);
});
test("manifest URLs remain same-origin and oversized/error/invalid responses are rejected", async () => {
  assert.equal(frontierManifestUrl("/", "https://games.soldavia-demo.com/#/games/frontier-era").origin, "https://games.soldavia-demo.com");
  assert.throws(() => frontierManifestUrl("https://evil.example/", "https://games.soldavia-demo.com"));
  const original = globalThis.fetch;
  try {
    for (const response of [new Response("error", { status: 404 }), new Response("{}", { headers: { "content-length": "999999" } }), new Response("{ broken json"), new Response(JSON.stringify({ ...valid, version: "0.2.0" }))]) {
      globalThis.fetch = async () => response;
      await assert.rejects(readFrontierManifest("/", "https://games.soldavia-demo.com", new AbortController().signal));
    }
    globalThis.fetch = async () => new Response(JSON.stringify(valid));
    assert.deepEqual(await readFrontierManifest("/", "https://games.soldavia-demo.com", new AbortController().signal), valid);
  } finally { globalThis.fetch = original; }
});
