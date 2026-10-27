import { DOWNLOAD_ROOT, DOWNLOAD_VOLUMES, PART_LIMIT, forestPartPath } from "./download-manifest.ts";
import type { ForestDownloadPart } from "./download-manifest.ts";

/** Original implementation; design references only (no copied dependency):
 * https://developer.mozilla.org/en-US/docs/Web/API/Window/postMessage
 * https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Transferable_objects
 * https://github.com/microsoft/iframe-bridge (MIT; design only, no copied code).
 * The iframe fetches its own origin. The parent never fetches a cross-origin part.
 */
export const FOREST_BRIDGE_PROTOCOL = "noctis-forest-download-v1";
const HANDSHAKE_TIMEOUT = 30_000;
const PART_TIMEOUT = 180_000;
export type PinnedDownloadVolume = { readonly id: string; readonly origin: string; readonly bridgePath: string };
export type PinnedDownloadProfile = {
  readonly protocol: string;
  readonly title: string;
  readonly volumes: readonly PinnedDownloadVolume[];
  readonly accepts: (part: ForestDownloadPart) => boolean;
};
type Volume = PinnedDownloadVolume;
type PendingPart = {
  id: string;
  part: ForestDownloadPart;
  timer: number;
  resolve: (bytes: ArrayBuffer) => void;
  reject: (reason: Error) => void;
};
type VolumeSession = { read: (part: ForestDownloadPart) => Promise<ArrayBuffer>; close: (reason: Error) => void };

const cancelled = () => new DOMException("Cancelled", "AbortError");
function token(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const value = Array.from(bytes, n => n.toString(16).padStart(2, "0")).join("");
  return `${value.slice(0, 8)}-${value.slice(8, 12)}-${value.slice(12, 16)}-${value.slice(16, 20)}-${value.slice(20)}`;
}

function volumeSession(volume: Volume, signal: AbortSignal, profile: PinnedDownloadProfile): VolumeSession {
  const origin = new URL(volume.origin);
  if (origin.protocol !== "https:" || origin.origin !== volume.origin || origin.pathname !== "/" || origin.search || origin.hash || origin.username || origin.password || volume.bridgePath !== "/download-bridge.html") throw new Error("下载站配置不正确。");
  const frame = document.createElement("iframe");
  frame.hidden = true;
  frame.tabIndex = -1;
  frame.title = profile.title;
  frame.setAttribute("aria-hidden", "true");
  frame.setAttribute("sandbox", "allow-scripts allow-same-origin");
  frame.referrerPolicy = "no-referrer";
  frame.loading = "eager";
  const nonce = token();
  const helloId = token();
  let disposed = false;
  let connected = false;
  let failure: Error | null = null;
  let pending: PendingPart | null = null;
  let resolveReady!: () => void;
  let rejectReady!: (reason: Error) => void;
  const ready = new Promise<void>((resolve, reject) => { resolveReady = resolve; rejectReady = reject; });
  const handshakeTimer = window.setTimeout(() => close(new Error("下载站连接超时，请稍后重试。")), HANDSHAKE_TIMEOUT);

  function send(type: string, requestId: string, extra: Record<string, unknown> = {}) {
    const target = frame.contentWindow;
    if (!target) throw new Error("下载连接已经关闭，请重新开始。");
    target.postMessage({ ...extra, protocol: profile.protocol, type, nonce, requestId, volume: volume.id }, volume.origin);
  }

  function close(reason: Error) {
    if (disposed) return;
    disposed = true;
    failure = reason;
    // Send cancellation while the live source window still exists; removing the
    // browsing context also stops a child which cannot process the queued cancel.
    if (pending) {
      try { send("cancel", pending.id); } catch { /* The frame may already be gone. */ }
      window.clearTimeout(pending.timer);
      pending.reject(reason);
      pending = null;
    }
    window.clearTimeout(handshakeTimer);
    window.removeEventListener("message", onMessage);
    window.removeEventListener("messageerror", onMessageError);
    signal.removeEventListener("abort", onAbort);
    frame.removeEventListener("load", onLoad);
    frame.removeEventListener("error", onFrameError);
    frame.remove();
    if (!connected) rejectReady(reason);
  }

  function onAbort() { close(cancelled()); }
  function onFrameError() { close(new Error("没有连接到下载站，请稍后重试。")); }
  function onLoad() {
    if (disposed) return;
    if (connected) { close(new Error("下载连接发生变化，请重新开始。")); return; }
    try { send("hello", helloId); } catch (error) { close(error instanceof Error ? error : new Error("没有连接到下载站。")); }
  }
  function onMessageError(event: MessageEvent) {
    if (event.origin === volume.origin && event.source === frame.contentWindow) close(new Error("下载片段传输失败，请重新开始。"));
  }
  function onMessage(event: MessageEvent) {
    if (disposed || event.origin !== volume.origin || event.source !== frame.contentWindow) return;
    const data: unknown = event.data;
    if (!data || typeof data !== "object" || Array.isArray(data)) return;
    const message = data as Record<string, unknown>;
    if (message.protocol !== profile.protocol || message.nonce !== nonce || message.volume !== volume.id) return;
    if (message.type === "ready" && message.requestId === helloId) {
      if (!connected) { connected = true; window.clearTimeout(handshakeTimer); resolveReady(); }
      return;
    }
    if (!pending || message.requestId !== pending.id) return;
    if (message.type === "error") {
      const text = typeof message.message === "string" && message.message.length > 0 && message.message.length <= 240 ? message.message : "下载站没有完成这个片段，请重新开始。";
      close(new Error(text));
      return;
    }
    if (message.type !== "part") return;
    if (message.path !== pending.part.path || message.bytes !== pending.part.bytes || !(message.buffer instanceof ArrayBuffer) || message.buffer.byteLength !== pending.part.bytes || message.buffer.byteLength > PART_LIMIT) {
      close(new Error("下载站返回的片段与清单不一致，下载已停止。"));
      return;
    }
    const request = pending;
    pending = null;
    window.clearTimeout(request.timer);
    request.resolve(message.buffer);
  }

  window.addEventListener("message", onMessage);
  window.addEventListener("messageerror", onMessageError);
  signal.addEventListener("abort", onAbort, { once: true });
  frame.addEventListener("load", onLoad);
  frame.addEventListener("error", onFrameError);
  try {
    frame.src = new URL(volume.bridgePath, volume.origin).href;
    document.body.append(frame);
  } catch (error) { close(error instanceof Error ? error : new Error("无法创建下载连接。")); }
  if (signal.aborted) close(cancelled());

  return {
    async read(part) {
      await ready;
      if (signal.aborted) throw cancelled();
      if (disposed) throw failure ?? new Error("下载连接已经关闭。");
      if (pending) throw new Error("下载片段正在传输，请等待当前片段完成。");
      return new Promise<ArrayBuffer>((resolve, reject) => {
        const id = token();
        const timer = window.setTimeout(() => close(new Error("下载片段传输超时，请稍后重试。")), PART_TIMEOUT);
        pending = { id, part, timer, resolve, reject };
        try { send("fetch", id, { path: part.path, bytes: part.bytes }); }
        catch (error) { close(error instanceof Error ? error : new Error("无法请求下载片段。")); }
      });
    },
    close,
  };
}

/** One isolated session per user download, reused across its sequential parts.
 * Calling close or aborting removes all frames, timers and message listeners.
 */
export function createPinnedDownloadBridge(signal: AbortSignal, profile: PinnedDownloadProfile) {
  const sessions = new Map<string, VolumeSession>();
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    signal.removeEventListener("abort", close);
    for (const session of sessions.values()) session.close(cancelled());
    sessions.clear();
  }
  signal.addEventListener("abort", close, { once: true });
  if (signal.aborted) close();
  return {
    async readPart(part: ForestDownloadPart): Promise<ArrayBuffer> {
      if (closed || signal.aborted) throw cancelled();
      const volume = profile.volumes.find(entry => entry.id === part.volume);
      if (!volume || !profile.accepts(part) || !Number.isSafeInteger(part.bytes) || part.bytes < 1 || part.bytes > PART_LIMIT) throw new Error("下载片段来源或大小不正确。");
      let session = sessions.get(volume.id);
      if (!session) { session = volumeSession(volume, signal, profile); sessions.set(volume.id, session); }
      return session.read(part);
    },
    close,
  };
}

/** Existing Forest protocol, fixed origins and exact path rules remain pinned. */
export function createForestDownloadBridge(signal: AbortSignal) {
  return createPinnedDownloadBridge(signal, {
    protocol: FOREST_BRIDGE_PROTOCOL,
    title: "林间来信下载连接",
    volumes: DOWNLOAD_VOLUMES,
    accepts(part) {
      const match = /^downloads\/forest-letters\/(?:releases\/v0\.[2345]\.0\/)?ForestLetters-Windows-v(\d+\.\d+\.\d+)\.zip\.part(\d{3})$/.exec(part.path);
      return part.path.startsWith(DOWNLOAD_ROOT) && !!match && Number.isSafeInteger(part.index) && part.index >= 1 && part.index <= 999 && Number(match[2]) === part.index && part.path === forestPartPath(match[1], part.index);
    },
  });
}
