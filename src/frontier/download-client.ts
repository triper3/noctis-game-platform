import { sha256 } from "@noble/hashes/sha2.js";
import { createPinnedDownloadBridge } from "../forest/download-bridge.ts";
import { FRONTIER_BRIDGE_PROTOCOL, FRONTIER_DOWNLOAD_ROOT, FRONTIER_DOWNLOAD_VOLUMES, FRONTIER_MANIFEST_PATH, MANIFEST_LIMIT, MEMORY_LIMIT, isFrontierPart, validateFrontierManifest } from "./download-manifest.ts";
import type { FrontierDownloadManifest, FrontierDownloadPart } from "./download-manifest.ts";

export type SaveWriter = { write(data: ArrayBuffer): Promise<void>; close(): Promise<void>; abort(reason?: unknown): Promise<void> };
export type TransferProgress = { phase: "choosing" | "downloading" | "verifying" | "done"; completed: number; total: number; part: number; message: string };
type DownloadOptions = {
  signal: AbortSignal;
  onProgress: (progress: TransferProgress) => void;
  openWriter?: () => Promise<SaveWriter>;
  // Injection is limited to the byte reader for deterministic tests, not a
  // configurable origin or a way to relax manifest/path/hash checks.
  readPart?: (part: FrontierDownloadPart) => Promise<ArrayBuffer>;
};
const cancelled = () => new DOMException("Cancelled", "AbortError");
const hex = (bytes: Uint8Array) => Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
export const FRONTIER_DOWNLOAD_REFERENCES = {
  bridge: "https://developer.mozilla.org/en-US/docs/Web/API/Window/postMessage",
  save: "https://github.com/eligrey/FileSaver.js", // MIT design reference only, no copied code.
  digest: "https://github.com/paulmillr/noble-hashes", // MIT package, pinned 2.4.0.
};

export function frontierManifestUrl(base: string, href: string): URL {
  const page = new URL(href);
  const root = new URL(base, page);
  const url = new URL(FRONTIER_MANIFEST_PATH, root);
  if (url.origin !== page.origin || !url.pathname.startsWith(new URL(FRONTIER_DOWNLOAD_ROOT, root).pathname)) throw new Error("下载清单来源不正确。");
  return url;
}

export async function readFrontierManifest(base: string, href: string, signal: AbortSignal): Promise<FrontierDownloadManifest> {
  const response = await fetch(frontierManifestUrl(base, href), { signal, cache: "no-store", credentials: "same-origin", redirect: "error" });
  if (!response.ok || response.status !== 200 || !response.body) throw new Error("下载包还在准备中，请稍后重试。");
  const declared = response.headers.get("content-length");
  if (declared && (!/^\d+$/.test(declared) || Number(declared) > MANIFEST_LIMIT)) throw new Error("下载清单超过允许大小。");
  const reader = response.body.getReader();
  const output = new Uint8Array(MANIFEST_LIMIT);
  let count = 0;
  let finished = false;
  try {
    for (;;) {
      if (signal.aborted) throw cancelled();
      const { done, value } = await reader.read();
      if (done) break;
      if (count + value.byteLength > MANIFEST_LIMIT) throw new Error("下载清单超过允许大小。");
      output.set(value, count); count += value.byteLength;
    }
    const checked = validateFrontierManifest(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(output.subarray(0, count))));
    finished = true;
    return checked;
  } finally {
    if (!finished) await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

/** Parts are checked natively; the whole ZIP is also hashed incrementally.
 * The writer is closed only after the expected full byte count and hash match.
 * Partial writes are aborted on every error/cancellation, without replacing a
 * completed file. Blob fallback is bounded and receives the identical checks.
 */
export async function downloadFrontierArchive(input: FrontierDownloadManifest, options: DownloadOptions): Promise<{ bytes: number; sha256: string; blob?: Blob }> {
  const manifest = validateFrontierManifest(input);
  const { signal, onProgress } = options;
  if (signal.aborted) throw cancelled();
  if (!globalThis.crypto?.subtle) throw new Error("请使用 HTTPS 页面及近期版本的 Edge 或 Chrome。");
  if (!options.openWriter && manifest.totalBytes > MEMORY_LIMIT) throw new Error("游戏包超过普通浏览器下载的内存上限。");
  const bridge = options.readPart ? null : createPinnedDownloadBridge(signal, { protocol: FRONTIER_BRIDGE_PROTOCOL, title: "边境纪元下载连接", volumes: FRONTIER_DOWNLOAD_VOLUMES, accepts: isFrontierPart });
  let writer: SaveWriter | null = null;
  const blocks: ArrayBuffer[] = [];
  const whole = sha256.create();
  let completed = 0;
  try {
    if (options.openWriter) {
      onProgress({ phase: "choosing", completed, total: manifest.totalBytes, part: 0, message: "选择游戏 ZIP 的保存位置。" });
      // Called before any network await, preserving the click gesture for the picker.
      writer = await options.openWriter();
      if (signal.aborted) throw cancelled();
    }
    for (const part of manifest.parts) {
      if (signal.aborted) throw cancelled();
      onProgress({ phase: "downloading", completed, total: manifest.totalBytes, part: part.index, message: `正在下载 ${part.index} / ${manifest.parts.length}，可随时取消。` });
      const bytes = options.readPart ? await options.readPart(part) : await bridge!.readPart(part);
      if (signal.aborted) throw cancelled();
      if (!(bytes instanceof ArrayBuffer) || bytes.byteLength !== part.bytes) throw new Error(`第 ${part.index} 个片段大小不正确。`);
      onProgress({ phase: "verifying", completed, total: manifest.totalBytes, part: part.index, message: `正在校验第 ${part.index} 个片段。` });
      const digest = hex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)));
      if (signal.aborted) throw cancelled();
      if (digest !== part.sha256) throw new Error(`第 ${part.index} 个片段的 SHA256 不一致，请重新下载。`);
      // Bound each synchronous incremental update to keep cancel/UI responsive.
      const data = new Uint8Array(bytes);
      for (let offset = 0; offset < data.byteLength; offset += 1024 * 1024) {
        whole.update(data.subarray(offset, offset + 1024 * 1024));
        if (signal.aborted) throw cancelled();
        await new Promise<void>(resolve => setTimeout(resolve, 0));
      }
      if (writer) await writer.write(bytes); else blocks.push(bytes);
      completed += bytes.byteLength;
    }
    onProgress({ phase: "verifying", completed, total: manifest.totalBytes, part: manifest.parts.length, message: "正在核对完整 ZIP 的 SHA256。" });
    const digest = hex(whole.digest());
    if (signal.aborted) throw cancelled();
    if (completed !== manifest.totalBytes || digest !== manifest.sha256) throw new Error("完整 ZIP 的大小或 SHA256 不一致，未完成的文件不会作为游戏包保存。");
    let blob: Blob | undefined;
    if (writer) { await writer.close(); writer = null; }
    else blob = new Blob(blocks, { type: "application/zip" });
    onProgress({ phase: "done", completed, total: manifest.totalBytes, part: manifest.parts.length, message: writer === null && options.openWriter ? "完整 ZIP 已校验并保存。完整解压后运行“开始边境纪元.cmd”。" : "完整 ZIP 已校验，浏览器将开始保存。完整解压后运行“开始边境纪元.cmd”。" });
    return { bytes: completed, sha256: digest, ...(blob ? { blob } : {}) };
  } catch (error) {
    if (writer) { try { await writer.abort(error); } catch { /* Preserve original failure. */ } }
    throw error;
  } finally { bridge?.close(); whole.destroy(); blocks.length = 0; }
}
