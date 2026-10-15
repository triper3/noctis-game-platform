import { MANIFEST_LIMIT, MEMORY_LIMIT, PART_LIMIT, SHA_PATTERN } from "../forest/download-manifest.ts";
export { MANIFEST_LIMIT, MEMORY_LIMIT, PART_LIMIT };
export const FRONTIER_VERSION = "0.2.0-preview.1";
export const FRONTIER_FILE_NAME = `FrontierEra-${FRONTIER_VERSION}-Windows.zip`;
export const FRONTIER_DOWNLOAD_ROOT = `downloads/frontier-era/releases/v${FRONTIER_VERSION}/`;
export const FRONTIER_MANIFEST_PATH = `${FRONTIER_DOWNLOAD_ROOT}manifest.json`;
export const FRONTIER_BRIDGE_PROTOCOL = "noctis-frontier-download-v1";
export const FRONTIER_PART_COUNT = 3;
// Origin is compiled, never accepted from JSON. Root verifies this new Site
// identity and the real release part count before publishing the parent page.
export const FRONTIER_DOWNLOAD_VOLUMES = [
  { id: "f", origin: "https://noctis-frontier-download-f.xiaoandy16.chatgpt.site", bridgePath: "/download-bridge.html" },
] as const;
export type FrontierDownloadPart = { index: number; path: string; bytes: number; sha256: string; volume: "f" };
export type FrontierDownloadManifest = { schema: 1; status: "ready"; version: typeof FRONTIER_VERSION; fileName: typeof FRONTIER_FILE_NAME; totalBytes: number; sha256: string; parts: FrontierDownloadPart[] };

export function frontierPartPath(index: number): string {
  return `${FRONTIER_DOWNLOAD_ROOT}${FRONTIER_FILE_NAME}.part${String(index).padStart(3, "0")}`;
}

export function isFrontierPart(part: { index: number; path: string; bytes: number; volume?: string }): boolean {
  return Number.isSafeInteger(part.index) && part.index >= 1 && part.index <= FRONTIER_PART_COUNT && part.volume === "f" && part.path === frontierPartPath(part.index) && Number.isSafeInteger(part.bytes) && part.bytes >= 1 && part.bytes <= PART_LIMIT;
}

/** This version, name, root and fixed volume cannot be reassigned by a manifest. */
export function validateFrontierManifest(input: unknown): FrontierDownloadManifest {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("下载清单格式不正确。");
  const value = input as Record<string, unknown>;
  if (value.schema !== 1 || value.status !== "ready") throw new Error("正式下载包还在准备中。");
  if (value.version !== FRONTIER_VERSION || value.fileName !== FRONTIER_FILE_NAME) throw new Error("边境纪元下载版本或文件名不正确。");
  if (!Number.isSafeInteger(value.totalBytes) || (value.totalBytes as number) <= 0 || (value.totalBytes as number) > 12 * PART_LIMIT) throw new Error("下载大小超出本发行卷范围。");
  if (typeof value.sha256 !== "string" || value.sha256.length !== 64 || !SHA_PATTERN.test(value.sha256)) throw new Error("下载校验信息缺失。");
  if (!Array.isArray(value.parts) || value.parts.length !== FRONTIER_PART_COUNT || value.parts.length !== Math.ceil((value.totalBytes as number) / PART_LIMIT)) throw new Error("下载片段数量与正式包不一致。");
  let sum = 0;
  const parts: FrontierDownloadPart[] = value.parts.map((entry: unknown, ordinal: number) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) throw new Error("下载片段格式不正确。");
    const part = entry as Record<string, unknown>;
    const index = ordinal + 1;
    const bytes = Math.min(PART_LIMIT, (value.totalBytes as number) - ordinal * PART_LIMIT);
    if (part.index !== index || part.path !== frontierPartPath(index) || part.volume !== "f" || part.bytes !== bytes) throw new Error("下载片段路径、顺序、文件卷或大小不正确。");
    if (typeof part.sha256 !== "string" || part.sha256.length !== 64 || !SHA_PATTERN.test(part.sha256)) throw new Error("下载片段校验信息缺失。");
    sum += bytes;
    return { index, path: frontierPartPath(index), bytes, sha256: part.sha256.toLowerCase(), volume: "f" };
  });
  if (sum !== value.totalBytes) throw new Error("下载片段总大小与正式包不一致。");
  return { schema: 1, status: "ready", version: FRONTIER_VERSION, fileName: FRONTIER_FILE_NAME, totalBytes: sum, sha256: value.sha256.toLowerCase(), parts };
}
