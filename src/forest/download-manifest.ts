export type ForestDownloadPart = { index: number; path: string; bytes: number; sha256: string; volume?: "a" | "b" };
export type ForestDownloadManifest = { schema: 1; status: "ready"; version: string; fileName: string; totalBytes: number; sha256: string; parts: ForestDownloadPart[] };

export const PART_LIMIT = 20 * 1024 * 1024;
export const MEMORY_LIMIT = 512 * 1024 * 1024;
export const MANIFEST_LIMIT = 256 * 1024;
export const SHA_PATTERN = /^[a-f0-9]{64}$/i;
export const DOWNLOAD_ROOT = "downloads/forest-letters/";
// These are the two public distribution volumes for the private-source game.
// A manifest cannot supply its own origin or bridge URL.
export const DOWNLOAD_VOLUMES = [
  { id: "a", origin: "https://noctis-forest-download-a.xiaoandy16.chatgpt.site", bridgePath: "/download-bridge.html" },
  { id: "b", origin: "https://noctis-forest-download-b.xiaoandy16.chatgpt.site", bridgePath: "/download-bridge.html" },
] as const;

/** Reject arbitrary URLs, traversal, reordered/missing parts and unreasonable allocation sizes. */
export function validateForestManifest(input: unknown): ForestDownloadManifest {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("下载清单格式不正确。");
  const value = input as Record<string, unknown>;
  if (value.schema !== 1 || value.status !== "ready") throw new Error("正式下载包还在准备中。");
  if (typeof value.version !== "string" || !/^\d+\.\d+\.\d+$/.test(value.version)) throw new Error("下载版本不正确。");
  if (typeof value.fileName !== "string" || value.fileName !== `ForestLetters-Windows-v${value.version}.zip`) throw new Error("下载文件名不正确。");
  if (!Number.isSafeInteger(value.totalBytes) || (value.totalBytes as number) <= 0 || (value.totalBytes as number) > 4 * 1024 ** 3) throw new Error("下载大小不正确。");
  if (typeof value.sha256 !== "string" || !SHA_PATTERN.test(value.sha256)) throw new Error("下载校验信息缺失。");
  if (!Array.isArray(value.parts) || value.parts.length < 1 || value.parts.length > 999) throw new Error("下载片段清单不正确。");
  let sum = 0;
  const entries = value.parts;
  const usesVolumes = entries.some((entry) => entry && typeof entry === "object" && (entry as Record<string, unknown>).volume !== undefined);
  const parts: ForestDownloadPart[] = entries.map((entry: unknown, ordinal: number) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) throw new Error("下载片段格式不正确。");
    const part = entry as Record<string, unknown>;
    const index = ordinal + 1;
    const expected = `${DOWNLOAD_ROOT}${value.fileName}.part${String(index).padStart(3, "0")}`;
    if (part.index !== index || part.path !== expected) throw new Error("下载片段顺序或路径不正确。");
    const expectedVolume = index <= 12 ? "a" : index === 13 ? undefined : "b";
    if (usesVolumes && part.volume !== expectedVolume) throw new Error("下载文件卷不正确。");
    if (usesVolumes && (value.version !== "0.1.0" || entries.length !== 25)) throw new Error("下载文件卷版本不正确。");
    if (!Number.isSafeInteger(part.bytes) || (part.bytes as number) <= 0 || (part.bytes as number) > PART_LIMIT) throw new Error("单个下载片段超过允许大小。");
    if (typeof part.sha256 !== "string" || !SHA_PATTERN.test(part.sha256)) throw new Error("下载片段校验信息缺失。");
    sum += part.bytes as number;
    return { index, path: expected, bytes: part.bytes as number, sha256: part.sha256.toLowerCase(), ...(part.volume === undefined ? {} : { volume: part.volume as "a" | "b" }) };
  });
  if (sum !== value.totalBytes) throw new Error("下载片段总大小与正式包不一致。");
  return { schema: 1, status: "ready", version: value.version, fileName: value.fileName, totalBytes: sum, sha256: value.sha256.toLowerCase(), parts };
}
