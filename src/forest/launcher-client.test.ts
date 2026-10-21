import assert from "node:assert/strict";
import { createHash, webcrypto } from "node:crypto";
import { test } from "node:test";
import { FOREST_LAUNCH_URI, LAUNCHER_FILE_NAME, LAUNCHER_FILE_PATH, LAUNCHER_LIMIT, LAUNCHER_MANIFEST_LIMIT, LOCAL_REVIEW_FLAG, isLocalLauncherReview, isWindowsDesktopClient, launcherAssetUrl, prepareLauncher, readAndVerifyLauncher, validateLauncherManifest, verifyLauncherHead } from "./launcher-client.ts";
import type { LauncherManifest } from "./launcher-client.ts";

const HASH = "AB".repeat(32);
const baseManifest = (): LauncherManifest => ({ schemaVersion: 1, status: "ready", version: "0.5.0", fileName: LAUNCHER_FILE_NAME, path: LAUNCHER_FILE_PATH, bytes: 128, sha256: HASH });
const subtle = webcrypto.subtle as unknown as SubtleCrypto;
const nativeFixture = () => { const bytes = new Uint8Array(128); bytes[0] = 0x4d; bytes[1] = 0x5a; return bytes; };
const declaredFixture = (bytes: Uint8Array): LauncherManifest => ({ ...baseManifest(), bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") });

test("launcher manifest normalizes hash and returns an independent fixed-path value", () => {
  const source = baseManifest();
  const result = validateLauncherManifest(source);
  assert.equal(result.sha256, HASH.toLowerCase());
  assert.equal(source.sha256, HASH);
  assert.notEqual(result, source);
  assert.equal(result.path, LAUNCHER_FILE_PATH);
});

test("only a ready schema one launcher with complete version/hash fields is accepted", () => {
  for (const value of [null, undefined, true, [], "ready"]) assert.throws(() => validateLauncherManifest(value));
  for (const patch of [{ schemaVersion: 2 }, { schemaVersion: "1" }, { status: "review" }, { status: "preparing" }, { version: "0.1.0" }, { version: "0.4.0" }, { version: "0.1" }, { version: "v0.1.0" }, { version: "0.1.0\n" }, { sha256: undefined }, { sha256: "0".repeat(63) }, { sha256: HASH + "\n" }, { sha256: "g".repeat(64) }]) {
    assert.throws(() => validateLauncherManifest({ ...baseManifest(), ...patch }));
  }
});

test("installer manifest cannot choose an external origin, traversal, alternate executable or command", () => {
  for (const path of [`https://evil.example/${LAUNCHER_FILE_PATH}`, `/${LAUNCHER_FILE_PATH}`, `../${LAUNCHER_FILE_PATH}`, "downloads/noctis/../../evil.exe", "downloads/noctis/%2e%2e/evil.exe", LAUNCHER_FILE_PATH.replaceAll("/", "\\"), LAUNCHER_FILE_PATH + "?command=evil", LAUNCHER_FILE_PATH + "#other", "noctis-games://launch/forest-letters?path=C:/evil.exe"]) {
    assert.throws(() => validateLauncherManifest({ ...baseManifest(), path }));
  }
  assert.throws(() => validateLauncherManifest({ ...baseManifest(), fileName: "OtherSetup.exe" }));
  assert.equal(FOREST_LAUNCH_URI, "noctis-games://launch/forest-letters?version=0.5.0");
  assert.throws(() => validateLauncherManifest({ ...baseManifest(), path: "downloads/noctis/NoctisLauncherSetup.exe" }));
});

test("installer allocation is limited to the exact declared small-file size", () => {
  assert.equal(validateLauncherManifest({ ...baseManifest(), bytes: 2 }).bytes, 2);
  assert.equal(validateLauncherManifest({ ...baseManifest(), bytes: LAUNCHER_LIMIT }).bytes, LAUNCHER_LIMIT);
  for (const bytes of [0, 1, -1, 1.5, NaN, Infinity, LAUNCHER_LIMIT + 1, "128"]) assert.throws(() => validateLauncherManifest({ ...baseManifest(), bytes }));
});

test("review flag stays off on public hosts and lookalike localhost domains", () => {
  assert.equal(isLocalLauncherReview(LOCAL_REVIEW_FLAG, "localhost"), true);
  assert.equal(isLocalLauncherReview(LOCAL_REVIEW_FLAG, "127.0.0.1"), true);
  for (const hostname of ["games.soldavia-demo.com", "localhost.evil.example", "127.0.0.1.evil.example", "0.0.0.0", "192.168.1.2"]) assert.equal(isLocalLauncherReview(LOCAL_REVIEW_FLAG, hostname), false);
  assert.equal(isLocalLauncherReview(undefined, "localhost"), false);
  assert.equal(isLocalLauncherReview("true", "localhost"), false);
});

test("only Windows desktop visitors see installation and launch controls", () => {
  assert.equal(isWindowsDesktopClient("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Edg/140"), true);
  assert.equal(isWindowsDesktopClient("Mozilla/5.0 (Windows NT 10.0; Win64; x64)", true), false);
  for (const agent of ["Mozilla/5.0 (Linux; Android 14) Mobile", "Mozilla/5.0 (iPhone; CPU iPhone OS)", "Mozilla/5.0 (Macintosh; Intel Mac OS X)", "Windows NT 10.0 Mobile", ""]) assert.equal(isWindowsDesktopClient(agent), false);
});

test("installer and manifest URLs stay same origin and never inherit launch arguments", () => {
  const page = "http://127.0.0.1:4178/#/games/forest-letters?path=evil";
  assert.equal(launcherAssetUrl("./", page, "installer").href, `http://127.0.0.1:4178/${LAUNCHER_FILE_PATH}`);
  assert.equal(launcherAssetUrl("./", page, "manifest").href, "http://127.0.0.1:4178/downloads/noctis/releases/v0.5.0/launcher-manifest.json");
  assert.throws(() => launcherAssetUrl("https://evil.example/", page, "installer"));
  assert.throws(() => launcherAssetUrl("./", "file:///E:/preview/index.html", "installer"));
});

test("HEAD rejects missing files, SPA HTML and wrong server-declared sizes", () => {
  const manifest = baseManifest();
  verifyLauncherHead(new Response(null, { headers: { "content-length": "128", "content-type": "application/octet-stream" } }), manifest);
  verifyLauncherHead(new Response(null), manifest); // Size is still checked against actual stream on download.
  for (const response of [new Response(null, { status: 404 }), new Response(null, { status: 204 }), new Response(null, { headers: { "content-type": "text/html" } }), new Response(null, { headers: { "content-type": "application/json" } }), new Response(null, { headers: { "content-length": "129" } }), new Response(null, { headers: { "content-length": "127" } }), new Response(null, { headers: { "content-length": "-1" } })]) assert.throws(() => verifyLauncherHead(response, manifest));
});

test("bounded actual binary bytes pass only after exact length, Windows signature and real WebCrypto SHA", async () => {
  const bytes = nativeFixture();
  const checked = await readAndVerifyLauncher(new Response(bytes), declaredFixture(bytes), new AbortController().signal, subtle);
  assert.deepEqual(new Uint8Array(checked), bytes);
});

test("corrupt bytes, a short read and a matching-hash non-executable never become downloads", async () => {
  const bytes = nativeFixture();
  const corrupt = bytes.slice(); corrupt[100] = 1;
  await assert.rejects(readAndVerifyLauncher(new Response(corrupt), declaredFixture(bytes), new AbortController().signal, subtle), /校验失败/);
  await assert.rejects(readAndVerifyLauncher(new Response(bytes.slice(0, 100)), declaredFixture(bytes), new AbortController().signal, subtle), /没有完整下载/);
  const html = new TextEncoder().encode("<html>Missing</html>");
  await assert.rejects(readAndVerifyLauncher(new Response(html), declaredFixture(html), new AbortController().signal, subtle), /未返回 Windows/);
});

test("an oversized streamed response is cancelled before unbounded accumulation", async () => {
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(new Uint8Array(129)); }, cancel() { cancelled = true; } });
  await assert.rejects(readAndVerifyLauncher(new Response(stream), baseManifest(), new AbortController().signal, subtle), /大小与清单不符/);
  assert.equal(cancelled, true);
  await assert.rejects(readAndVerifyLauncher(new Response(nativeFixture()), { ...baseManifest(), bytes: LAUNCHER_LIMIT + 1 }, new AbortController().signal, subtle), /清单尚未准备好/);
});

test("cancellation before reading and after hashing never returns an executable buffer", async () => {
  const bytes = nativeFixture();
  const before = new AbortController(); before.abort();
  await assert.rejects(readAndVerifyLauncher(new Response(bytes), declaredFixture(bytes), before.signal, subtle), error => error instanceof DOMException && error.name === "AbortError");
  const during = new AbortController();
  const digest = { digest: async (...args: Parameters<SubtleCrypto["digest"]>) => { const hash = await subtle.digest(...args); during.abort(); return hash; } } as SubtleCrypto;
  await assert.rejects(readAndVerifyLauncher(new Response(bytes), declaredFixture(bytes), during.signal, digest), error => error instanceof DOMException && error.name === "AbortError");
});

test("a download preparation rereads a changed same-version manifest instead of reusing the mounted snapshot", async () => {
  const oldBytes = nativeFixture();
  const nextBytes = new Uint8Array(130); nextBytes.set(oldBytes); nextBytes[129] = 1;
  let current = declaredFixture(oldBytes);
  const abort = new AbortController();
  const calls: { url: string; method: string }[] = [];
  const fetcher = async (url: URL, init: RequestInit) => {
    assert.equal(init.cache, "no-store"); assert.equal(init.credentials, "same-origin"); assert.equal(init.redirect, "error"); assert.equal(init.signal, abort.signal);
    calls.push({ url: url.href, method: init.method ?? "GET" });
    if (url.pathname.endsWith("launcher-manifest.json")) return new Response(JSON.stringify(current), { headers: { "content-type": "application/json" } });
    assert.equal(init.method, "HEAD");
    return new Response(null, { headers: { "content-length": String(current.bytes), "content-type": "application/octet-stream" } });
  };
  const mounted = await prepareLauncher("./", "http://127.0.0.1:4178/#/games/forest-letters", abort.signal, fetcher);
  current = declaredFixture(nextBytes); // Installer replaced while this page stays open, with version unchanged.
  assert.equal(mounted.version, current.version);
  assert.throws(() => verifyLauncherHead(new Response(null, { headers: { "content-length": String(current.bytes) } }), mounted), /文件尚未准备好/);
  const clicked = await prepareLauncher("./", "http://127.0.0.1:4178/#/games/forest-letters", abort.signal, fetcher);
  assert.equal(mounted.bytes, 128); assert.equal(clicked.bytes, 130); assert.notEqual(clicked.sha256, mounted.sha256);
  assert.deepEqual(calls.map(call => call.method), ["GET", "HEAD", "GET", "HEAD"]);
  assert.ok(calls.every(call => call.url.startsWith("http://127.0.0.1:4178/downloads/noctis/")));
  const checked = await readAndVerifyLauncher(new Response(nextBytes), clicked, abort.signal, subtle);
  assert.deepEqual(new Uint8Array(checked), nextBytes);
});

test("failed preparation is not cached and a retry fetches current manifest and HEAD again", async () => {
  const bytes = nativeFixture(); const current = declaredFixture(bytes);
  let stage = 0; const calls: string[] = [];
  const fetcher = async (url: URL, init: RequestInit) => {
    calls.push(init.method ?? "GET");
    if (url.pathname.endsWith("launcher-manifest.json")) return new Response(JSON.stringify(stage === 0 ? { ...current, status: "preparing" } : current));
    return new Response(null, { headers: { "content-length": String(stage === 1 ? current.bytes + 1 : current.bytes) } });
  };
  const signal = new AbortController().signal;
  await assert.rejects(prepareLauncher("./", "http://127.0.0.1:4178/", signal, fetcher), /清单尚未准备好/);
  stage = 1;
  await assert.rejects(prepareLauncher("./", "http://127.0.0.1:4178/", signal, fetcher), /文件尚未准备好/);
  stage = 2;
  assert.equal((await prepareLauncher("./", "http://127.0.0.1:4178/", signal, fetcher)).sha256, current.sha256);
  assert.deepEqual(calls, ["GET", "GET", "HEAD", "GET", "HEAD"]);
});

test("fresh preparation rejects HTML, malformed JSON and oversized streamed manifests before HEAD", async () => {
  const signal = new AbortController().signal;
  for (const response of [new Response("<html>Missing</html>", { headers: { "content-type": "text/html" } }), new Response("invalid JSON"), new Response("{}", { status: 404 })]) {
    let calls = 0;
    await assert.rejects(prepareLauncher("./", "http://127.0.0.1:4178/", signal, async () => { calls++; return response; }), /清单尚未准备好/);
    assert.equal(calls, 1);
  }
  let cancelled = false; let calls = 0;
  const stream = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(new Uint8Array(LAUNCHER_MANIFEST_LIMIT + 1)); }, cancel() { cancelled = true; } });
  await assert.rejects(prepareLauncher("./", "http://127.0.0.1:4178/", signal, async () => { calls++; return new Response(stream); }), /清单过大/);
  assert.equal(cancelled, true); assert.equal(calls, 1);
});

test("cancelling a fresh preparation stops before HEAD and does not leak stale readiness", async () => {
  const abort = new AbortController(); let calls = 0;
  const fetcher = async () => { calls++; abort.abort(); return new Response(JSON.stringify(declaredFixture(nativeFixture()))); };
  await assert.rejects(prepareLauncher("./", "http://127.0.0.1:4178/", abort.signal, fetcher), error => error instanceof DOMException && error.name === "AbortError");
  assert.equal(calls, 1);
  await assert.rejects(prepareLauncher("./", "http://127.0.0.1:4178/", abort.signal, fetcher), error => error instanceof DOMException && error.name === "AbortError");
  assert.equal(calls, 1);
});
