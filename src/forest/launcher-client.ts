/** Fixed native entry and bounded same-origin installer delivery. No installation probe. */
export const FOREST_LAUNCH_URI = "noctis-games://launch/forest-letters?version=0.6.0";
export const LAUNCHER_VERSION = "0.7.0";
export const LAUNCHER_MANIFEST_PATH = "downloads/noctis/releases/v0.7.0/launcher-manifest.json";
export const LAUNCHER_FILE_PATH = "downloads/noctis/releases/v0.7.0/NoctisLauncherSetup.exe";
export const LAUNCHER_FILE_NAME = "NoctisLauncherSetup.exe";
export const LAUNCHER_LIMIT = 64 * 1024 * 1024;
export const LAUNCHER_MANIFEST_LIMIT = 16 * 1024;
export const LOCAL_REVIEW_FLAG = "launcher-20261005";

export type LauncherManifest = {
  schemaVersion: 1;
  status: "ready";
  version: string;
  fileName: typeof LAUNCHER_FILE_NAME;
  path: typeof LAUNCHER_FILE_PATH;
  bytes: number;
  sha256: string;
};

export function isLocalLauncherReview(flag: unknown, hostname: string): boolean {
  return flag === LOCAL_REVIEW_FLAG && ["localhost", "127.0.0.1"].includes(hostname);
}

export function isWindowsDesktopClient(userAgent: string, mobile = false): boolean {
  return !mobile && /\bWindows NT\b/i.test(userAgent) && !/Android|iPhone|iPad|iPod|Mobile/i.test(userAgent);
}

export function validateLauncherManifest(value: unknown): LauncherManifest {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("启动器清单尚未准备好。");
  const manifest = value as Record<string, unknown>;
  if (manifest.schemaVersion !== 1 || manifest.status !== "ready" ||
      manifest.fileName !== LAUNCHER_FILE_NAME || manifest.path !== LAUNCHER_FILE_PATH ||
      typeof manifest.version !== "string" || manifest.version !== LAUNCHER_VERSION ||
      typeof manifest.bytes !== "number" || !Number.isSafeInteger(manifest.bytes) || manifest.bytes < 2 || manifest.bytes > LAUNCHER_LIMIT ||
      typeof manifest.sha256 !== "string" || manifest.sha256.length !== 64 || !/^[a-f\d]{64}$/i.test(manifest.sha256)) {
    throw new Error("启动器清单尚未准备好。");
  }
  return {
    schemaVersion: 1, status: "ready", version: manifest.version,
    fileName: LAUNCHER_FILE_NAME, path: LAUNCHER_FILE_PATH,
    bytes: manifest.bytes, sha256: manifest.sha256.toLowerCase(),
  };
}

export function launcherAssetUrl(base: string, pageHref: string, kind: "manifest" | "installer"): URL {
  const page = new URL(pageHref);
  const url = new URL(kind === "manifest" ? LAUNCHER_MANIFEST_PATH : LAUNCHER_FILE_PATH, new URL(base, page));
  if (url.origin !== page.origin || !["http:", "https:"].includes(url.protocol)) throw new Error("启动器下载来源不正确。");
  return url;
}

export function verifyLauncherHead(response: Response, manifest: LauncherManifest): void {
  const declared = response.headers.get("content-length");
  if (response.status !== 200 || response.redirected || /(?:text\/html|application\/json)/i.test(response.headers.get("content-type") || "") ||
      (declared !== null && (!/^\d+$/.test(declared) || Number(declared) !== manifest.bytes))) {
    throw new Error("启动器文件尚未准备好。");
  }
}

type LauncherFetch = (url: URL, init: RequestInit) => Promise<Response>;

/** Read the current server contract for each preparation, including every download click. */
export async function prepareLauncher(base: string, pageHref: string, signal: AbortSignal, fetcher: LauncherFetch = fetch): Promise<LauncherManifest> {
  if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
  const options: RequestInit = { signal, cache: "no-store", credentials: "same-origin", redirect: "error" };
  const response = await fetcher(launcherAssetUrl(base, pageHref, "manifest"), options);
  if (response.status !== 200 || response.redirected || !response.body || /text\/html/i.test(response.headers.get("content-type") || "")) {
    throw new Error("启动器清单尚未准备好，请稍后重试。");
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
      const next = await reader.read();
      if (next.done) break;
      length += next.value.byteLength;
      if (length > LAUNCHER_MANIFEST_LIMIT) throw new Error("启动器清单过大，下载已停止。");
      chunks.push(next.value);
    }
  } catch (error) {
    try { await reader.cancel(error); } catch { /* Preserve the original preparation error. */ }
    throw error;
  } finally { reader.releaseLock(); }
  if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  let value: unknown;
  try { value = JSON.parse(new TextDecoder().decode(bytes)); }
  catch { throw new Error("启动器清单尚未准备好，请稍后重试。"); }
  const checked = validateLauncherManifest(value);
  const file = await fetcher(launcherAssetUrl(base, pageHref, "installer"), { ...options, method: "HEAD" });
  if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
  verifyLauncherHead(file, checked);
  return checked;
}

export async function readAndVerifyLauncher(response: Response, manifest: LauncherManifest, signal: AbortSignal, subtle: SubtleCrypto): Promise<ArrayBuffer> {
  const checked = validateLauncherManifest(manifest);
  verifyLauncherHead(response, checked);
  if (!response.body) throw new Error("此浏览器无法读取下载文件，请使用近期版本的 Edge 或 Chrome。");
  const reader = response.body.getReader();
  const bytes = new Uint8Array(checked.bytes);
  let offset = 0;
  try {
    for (;;) {
      if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
      const next = await reader.read();
      if (next.done) break;
      if (offset + next.value.byteLength > bytes.length) throw new Error("启动器文件大小与清单不符，请稍后重试。");
      bytes.set(next.value, offset); offset += next.value.byteLength;
    }
  } catch (error) {
    try { await reader.cancel(error); } catch { /* Preserve the original read error. */ }
    throw error;
  } finally { reader.releaseLock(); }
  if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
  if (offset !== checked.bytes) throw new Error("启动器文件没有完整下载，请重新下载。");
  if (bytes[0] !== 0x4d || bytes[1] !== 0x5a) throw new Error("服务器未返回 Windows 安装文件，下载已停止。");
  const hash = Array.from(new Uint8Array(await subtle.digest("SHA-256", bytes)), byte => byte.toString(16).padStart(2, "0")).join("");
  if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
  if (hash !== checked.sha256) throw new Error("启动器文件校验失败，下载已停止。请稍后重试。");
  return bytes.buffer;
}
