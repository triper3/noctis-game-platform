/* Forest Letters public release bridge. Configuration is pinned during build. */
(() => {
  "use strict";
  const RELEASE = __FOREST_VOLUME_CONFIG__;
  const PROTOCOL = "noctis-forest-download-v1";
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const NONCE = /^(?:[0-9a-f]{32}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
  const ALLOWED_PARENTS = new Set(RELEASE.allowedParentOrigins);
  const PARTS = new Map(RELEASE.parts.map((part) => [part.path, Object.freeze(part)]));
  const MAX_BYTES = 20 * 1024 * 1024;
  const FETCH_TIMEOUT_MS = 180000;
  let session = null;
  let active = null;
  const usedRequests = new Set();

  function send(message, transfer = []) {
    if (!session) return;
    window.parent.postMessage({ protocol: PROTOCOL, volume: RELEASE.volume, nonce: session.nonce, ...message }, session.origin, transfer);
  }

  function sendError(requestId, message) {
    send({ type: "error", requestId, message: String(message).slice(0, 240) });
  }

  async function readPart(response, bytes, task) {
    if (!response.ok || response.status !== 200) throw new Error("文件服务返回错误，请稍后重试。");
    const length = response.headers.get("content-length");
    if (length !== null && (!/^\d+$/.test(length) || Number(length) !== bytes)) throw new Error("文件长度与发行清单不一致。");
    if (!response.body) throw new Error("浏览器没有提供文件数据流。");
    const reader = response.body.getReader();
    const output = new Uint8Array(bytes);
    let received = 0;
    let completed = false;
    try {
      while (true) {
        if (task.controller.signal.aborted) throw new Error("下载已取消。");
        const { done, value } = await reader.read();
        if (done) break;
        if (!(value instanceof Uint8Array) || received + value.byteLength > bytes) throw new Error("文件数据超过发行清单限制。");
        output.set(value, received);
        received += value.byteLength;
      }
      if (received !== bytes) throw new Error("文件数据不完整，请重新下载。");
      completed = true;
      return output;
    } finally {
      if (!completed || task.controller.signal.aborted) await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  }

  async function fetchPart(message, part) {
    const task = { requestId: message.requestId, controller: new AbortController(), cancelled: false, timedOut: false };
    active = task;
    const timer = setTimeout(() => { task.timedOut = true; task.controller.abort(); }, FETCH_TIMEOUT_MS);
    try {
      if (!globalThis.crypto?.subtle) throw new Error("当前浏览器不支持安全文件校验。");
      const url = new URL(part.path, window.location.href);
      if (url.origin !== window.location.origin || url.pathname !== "/" + part.path || url.search || url.hash) throw new Error("文件路径不属于本发行卷。");
      const response = await fetch(url.href, { credentials: "omit", redirect: "error", mode: "same-origin", signal: task.controller.signal });
      if (response.url && response.url !== url.href) throw new Error("文件服务改变了发行路径。");
      const data = await readPart(response, part.bytes, task);
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", data)), (byte) => byte.toString(16).padStart(2, "0")).join("");
      if (hash !== part.sha256) throw new Error("文件校验失败，请稍后重试。");
      if (task.controller.signal.aborted || active !== task) return;
      send({ type: "part", requestId: message.requestId, path: part.path, bytes: part.bytes, buffer: data.buffer }, [data.buffer]);
    } catch (error) {
      if (!task.cancelled && active === task) {
        const safeMessage = task.timedOut ? "文件请求超时，请重新下载。" : error instanceof Error && !/fetch|network|abort/i.test(error.message) ? error.message : "文件请求失败，请检查网络后重试。";
        sendError(message.requestId, safeMessage);
      }
    } finally {
      clearTimeout(timer);
      if (active === task) active = null;
    }
  }

  window.addEventListener("message", (event) => {
    if (window.parent === window || event.source !== window.parent || !ALLOWED_PARENTS.has(event.origin)) return;
    const message = event.data;
    if (!message || typeof message !== "object" || Array.isArray(message) || message.protocol !== PROTOCOL || message.volume !== RELEASE.volume || typeof message.nonce !== "string" || !NONCE.test(message.nonce) || typeof message.requestId !== "string" || !UUID.test(message.requestId)) return;
    if (message.type === "hello") {
      if (!session) session = Object.freeze({ origin: event.origin, nonce: message.nonce });
      if (session.origin === event.origin && session.nonce === message.nonce) send({ type: "ready", requestId: message.requestId });
      return;
    }
    if (!session || session.origin !== event.origin || session.nonce !== message.nonce) return;
    if (message.type === "cancel") {
      if (active && active.requestId === message.requestId) { active.cancelled = true; active.controller.abort(); }
      return;
    }
    if (message.type !== "fetch") return;
    const part = typeof message.path === "string" ? PARTS.get(message.path) : null;
    if (!part || !Number.isSafeInteger(message.bytes) || message.bytes !== part.bytes || part.bytes > MAX_BYTES) { sendError(message.requestId, "请求不属于本发行卷的固定文件清单。"); return; }
    if (active) { sendError(message.requestId, "本发行卷正在下载一个文件，请稍后重试。"); return; }
    if (usedRequests.has(message.requestId)) { sendError(message.requestId, "下载请求编号已使用，请重新发起请求。"); return; }
    usedRequests.add(message.requestId);
    if (usedRequests.size > 64) usedRequests.delete(usedRequests.values().next().value);
    void fetchPart(message, part);
  });

  window.addEventListener("pagehide", () => { if (active) { active.cancelled = true; active.controller.abort(); } });
})();
