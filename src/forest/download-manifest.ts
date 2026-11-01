export type ForestDownloadPart = { index: number; path: string; bytes: number; sha256: string; volume?: string };
export type ForestDownloadManifest = { schema: 1; status: "ready"; version: string; fileName: string; totalBytes: number; sha256: string; parts: ForestDownloadPart[] };

export const PART_LIMIT = 20 * 1024 * 1024;
export const MEMORY_LIMIT = 512 * 1024 * 1024;
export const MANIFEST_LIMIT = 256 * 1024;
export const SHA_PATTERN = /^[a-f0-9]{64}$/i;
export const DOWNLOAD_ROOT = "downloads/forest-letters/";
export const FOREST_RELEASE_ROOT = `${DOWNLOAD_ROOT}releases/v0.7.0/`;
export const FOREST_MANIFEST_PATH = `${FOREST_RELEASE_ROOT}manifest.json`;

export function forestPartPath(version: string, index: number): string {
  const root = version === "0.1.0" ? DOWNLOAD_ROOT : `${DOWNLOAD_ROOT}releases/v${version}/`;
  return `${root}ForestLetters-Windows-v${version}.zip.part${String(index).padStart(3, "0")}`;
}
// These fixed distribution origins serve the private-source game releases.
// A manifest cannot supply its own origin or bridge URL.
export const DOWNLOAD_VOLUMES = [
  { id: "a", origin: "https://noctis-forest-download-a.xiaoandy16.chatgpt.site", bridgePath: "/download-bridge.html" },
  { id: "b", origin: "https://noctis-forest-download-b.xiaoandy16.chatgpt.site", bridgePath: "/download-bridge.html" },
  { id: "c", origin: "https://noctis-forest-download-c.xiaoandy16.chatgpt.site", bridgePath: "/download-bridge.html" },
  { id: "d", origin: "https://noctis-forest-download-d.xiaoandy16.chatgpt.site", bridgePath: "/download-bridge.html" },
  { id: "e", origin: "https://noctis-forest-download-e.xiaoandy16.chatgpt.site", bridgePath: "/download-bridge.html" },
  {"id": "g", "origin": "https://noctis-forest-download-g.xiaoandy16.chatgpt.site", "bridgePath": "/download-bridge.html"},
  {"id": "h", "origin": "https://noctis-forest-download-h.xiaoandy16.chatgpt.site", "bridgePath": "/download-bridge.html"},
  {"id": "i", "origin": "https://noctis-forest-download-i.xiaoandy16.chatgpt.site", "bridgePath": "/download-bridge.html"},
  {"id": "j", "origin": "https://noctis-forest-download-j.xiaoandy16.chatgpt.site", "bridgePath": "/download-bridge.html"},
  {"id": "k", "origin": "https://noctis-forest-download-k.xiaoandy16.chatgpt.site", "bridgePath": "/download-bridge.html"},
  {"id": "l", "origin": "https://noctis-forest-download-l.xiaoandy16.chatgpt.site", "bridgePath": "/download-bridge.html"},
  {"id": "m", "origin": "https://noctis-forest-download-m.xiaoandy16.chatgpt.site", "bridgePath": "/download-bridge.html"},
  {"id": "n", "origin": "https://noctis-forest-download-n.xiaoandy16.chatgpt.site", "bridgePath": "/download-bridge.html"},
  {"id": "o", "origin": "https://noctis-forest-download-o.xiaoandy16.chatgpt.site", "bridgePath": "/download-bridge.html"},
  { id: "p", origin: "https://noctis-forest-download-p.xiaoandy16.chatgpt.site", bridgePath: "/download-bridge.html" },
  { id: "q", origin: "https://noctis-forest-download-q.xiaoandy16.chatgpt.site", bridgePath: "/download-bridge.html" },
  { id: "r", origin: "https://noctis-forest-download-r.xiaoandy16.chatgpt.site", bridgePath: "/download-bridge.html" },
  { id: "s", origin: "https://noctis-forest-download-s.xiaoandy16.chatgpt.site", bridgePath: "/download-bridge.html" },
  { id: "t", origin: "https://noctis-forest-download-t.xiaoandy16.chatgpt.site", bridgePath: "/download-bridge.html" },
  { id: "u", origin: "https://noctis-forest-download-u.xiaoandy16.chatgpt.site", bridgePath: "/download-bridge.html" },
  { id: "v", origin: "https://noctis-forest-download-v.xiaoandy16.chatgpt.site", bridgePath: "/download-bridge.html" },
  { id: "w", origin: "https://noctis-forest-download-w.xiaoandy16.chatgpt.site", bridgePath: "/download-bridge.html" },
  { id: "x", origin: "https://noctis-forest-download-x.xiaoandy16.chatgpt.site", bridgePath: "/download-bridge.html" },
  {"id": "y", "origin": "https://noctis-forest-download-y.xiaoandy16.chatgpt.site", "bridgePath": "/download-bridge.html"},
  {"id": "z", "origin": "https://noctis-forest-download-z.xiaoandy16.chatgpt.site", "bridgePath": "/download-bridge.html"},
  {"id": "aa", "origin": "https://noctis-forest-download-aa.xiaoandy16.chatgpt.site", "bridgePath": "/download-bridge.html"},
  {"id": "ab", "origin": "https://noctis-forest-download-ab.xiaoandy16.chatgpt.site", "bridgePath": "/download-bridge.html"},
  {"id": "ac", "origin": "https://noctis-forest-download-ac.xiaoandy16.chatgpt.site", "bridgePath": "/download-bridge.html"},
  {"id": "ad", "origin": "https://noctis-forest-download-ad.xiaoandy16.chatgpt.site", "bridgePath": "/download-bridge.html"},
  {"id": "ae", "origin": "https://noctis-forest-download-ae.xiaoandy16.chatgpt.site", "bridgePath": "/download-bridge.html"},
  {"id": "af", "origin": "https://noctis-forest-download-af.xiaoandy16.chatgpt.site", "bridgePath": "/download-bridge.html"},
  {"id": "ag", "origin": "https://noctis-forest-download-ag.xiaoandy16.chatgpt.site", "bridgePath": "/download-bridge.html"},
] as const;

// Compiled release routing, independent of manifest-supplied data. New releases
// are registered only after their actual part count and Sites origins exist.
export const DOWNLOAD_RELEASE_LAYOUTS: Readonly<Record<string, {
  partCount: number;
  ranges: readonly { first: number; last: number; volume?: string }[];
}>> = {
  "0.1.0": { partCount: 25, ranges: [
    { first: 1, last: 12, volume: "a" },
    { first: 13, last: 13 },
    { first: 14, last: 25, volume: "b" },
  ] },
  "0.2.0": { partCount: 37, ranges: [
    { first: 1, last: 12, volume: "c" },
    { first: 13, last: 24, volume: "d" },
    { first: 25, last: 36, volume: "e" },
    { first: 37, last: 37 },
  ] },
  "0.3.0": {"partCount": 102, "ranges": [{"first": 1, "last": 12, "volume": "g"}, {"first": 13, "last": 24, "volume": "h"}, {"first": 25, "last": 36, "volume": "i"}, {"first": 37, "last": 48, "volume": "j"}, {"first": 49, "last": 60, "volume": "k"}, {"first": 61, "last": 72, "volume": "l"}, {"first": 73, "last": 84, "volume": "m"}, {"first": 85, "last": 96, "volume": "n"}, {"first": 97, "last": 101, "volume": "o"}, {"first": 102, "last": 102}]},
  "0.4.0": { partCount: 103, ranges: [
    { first: 1, last: 12, volume: "p" }, { first: 13, last: 24, volume: "q" },
    { first: 25, last: 36, volume: "r" }, { first: 37, last: 48, volume: "s" },
    { first: 49, last: 60, volume: "t" }, { first: 61, last: 72, volume: "u" },
    { first: 73, last: 84, volume: "v" }, { first: 85, last: 96, volume: "w" },
    { first: 97, last: 102, volume: "x" }, { first: 103, last: 103 },
  ] },
  "0.5.0": {"partCount": 103, "ranges": [{"first": 1, "last": 12, "volume": "y"}, {"first": 13, "last": 24, "volume": "z"}, {"first": 25, "last": 36, "volume": "aa"}, {"first": 37, "last": 48, "volume": "ab"}, {"first": 49, "last": 60, "volume": "ac"}, {"first": 61, "last": 72, "volume": "ad"}, {"first": 73, "last": 84, "volume": "ae"}, {"first": 85, "last": 96, "volume": "af"}, {"first": 97, "last": 103, "volume": "ag"}]},
};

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
  const layout = DOWNLOAD_RELEASE_LAYOUTS[value.version];
  if (usesVolumes && (!layout || entries.length !== layout.partCount)) throw new Error("下载文件卷版本不正确。");
  const parts: ForestDownloadPart[] = entries.map((entry: unknown, ordinal: number) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) throw new Error("下载片段格式不正确。");
    const part = entry as Record<string, unknown>;
    const index = ordinal + 1;
    const expected = forestPartPath(value.version as string, index);
    if (part.index !== index || part.path !== expected) throw new Error("下载片段顺序或路径不正确。");
    const range = layout?.ranges.find(entry => index >= entry.first && index <= entry.last);
    if (usesVolumes && (!range || part.volume !== range.volume ||
        (range.volume !== undefined && !DOWNLOAD_VOLUMES.some(volume => volume.id === range.volume)))) throw new Error("下载文件卷不正确。");
    if (!Number.isSafeInteger(part.bytes) || (part.bytes as number) <= 0 || (part.bytes as number) > PART_LIMIT) throw new Error("单个下载片段超过允许大小。");
    if (typeof part.sha256 !== "string" || !SHA_PATTERN.test(part.sha256)) throw new Error("下载片段校验信息缺失。");
    sum += part.bytes as number;
    return { index, path: expected, bytes: part.bytes as number, sha256: part.sha256.toLowerCase(), ...(part.volume === undefined ? {} : { volume: part.volume as string }) };
  });
  if (sum !== value.totalBytes) throw new Error("下载片段总大小与正式包不一致。");
  return { schema: 1, status: "ready", version: value.version, fileName: value.fileName, totalBytes: sum, sha256: value.sha256.toLowerCase(), parts };
}
