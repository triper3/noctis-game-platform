// Reuses the installed Edge/Playwright release workflow. No browser/skill install.
import { createRequire } from "node:module";
import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import assert from "node:assert/strict";
const opt = (name, fallback) => process.argv.find(value => value.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const site = opt("url", "http://127.0.0.1:4177").replace(/\/$/, "");
const output = resolve(opt("output", `output/frontier-release/browser-${Date.now()}`));
const downloadMode = opt("download", "none");
assert(["none", "blob", "writer"].includes(downloadMode));
const expected = { bytes: 56694332, sha256: "15a4d2b222a987a1313f96a51fc9cea14f9fef74d363cd7ad25b5f03bcd99391", parts: 3, version: "0.2.0-preview.1", fileName: "FrontierEra-0.2.0-preview.1-Windows.zip", origin: "https://noctis-frontier-download-f.xiaoandy16.chatgpt.site" };
const { chromium } = createRequire(import.meta.url)(opt("playwright", "C:/Users/38327/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright"));
await mkdir(output, { recursive: true });
const temp = join(output, "temp"); await mkdir(temp, { recursive: true }); process.env.TEMP = temp; process.env.TMP = temp;
const report = { startedAt: new Date().toISOString(), site, downloadMode, checks: [], pageErrors: [], consoleMessages: [], partHttp: [], scope: "Actual owned Edge page and input; viewport phone simulation, not physical phones. No protocol activation, installer execution or native game launch. Blob mode checks the actual browser download temporary ZIP; writer mode explicitly uses an automated FileSystemAccess-compatible hash sink, not an OS save dialog.", managedFramesRemaining: null };
const check = (name, passed, evidence) => { report.checks.push({ name, passed, evidence }); assert(passed, name); };
let browser, page;
let sinkBytes = 0, sinkChunks = 0, sinkClosed = false, sinkAborted = false, sinkDigest;
const sinkHash = createHash("sha256");
try {
  browser = await chromium.launch({ channel: "msedge", headless: process.argv.includes("--headless"), downloadsPath: temp });
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, locale: "zh-CN", acceptDownloads: true });
  page = await context.newPage();
  page.on("pageerror", error => report.pageErrors.push(error.message));
  page.on("console", message => { if (["error", "warning"].includes(message.type())) report.consoleMessages.push({ type: message.type(), text: message.text().slice(0, 600) }); });
  page.on("response", response => { if (/FrontierEra-.*\.zip\.part\d{3}$/.test(response.url())) report.partHttp.push({ url: response.url(), status: response.status(), method: response.request().method() }); });
  if (downloadMode === "writer") {
    const binding = "__frontierWriterProof" + randomUUID().replaceAll("-", "");
    await page.exposeBinding(binding, async (source, message) => {
      assert(source.page === page && source.frame === page.mainFrame());
      if (message.type === "write") {
        assert(!sinkClosed && !sinkAborted); assert.equal(message.ordinal, sinkChunks);
        assert(typeof message.base64 === "string" && message.base64.length <= 1400000);
        const chunk = Buffer.from(message.base64, "base64"); assert.equal(chunk.length, message.bytes); assert(chunk.length > 0 && chunk.length <= 1024 * 1024);
        assert(sinkBytes + chunk.length <= expected.bytes); sinkHash.update(chunk); sinkBytes += chunk.length; sinkChunks++; return;
      }
      if (message.type === "close") { assert.equal(sinkBytes, expected.bytes); sinkDigest = sinkHash.digest("hex"); assert.equal(sinkDigest, expected.sha256); sinkClosed = true; return; }
      if (message.type === "abort") { sinkAborted = true; return; }
      throw new Error("Unknown writer operation");
    });
    await page.addInitScript(({ binding }) => {
      let ordinal = 0;
      window.__frontierPickerCalls = 0;
      Object.defineProperty(window, "showSaveFilePicker", { configurable: true, value: async () => {
        window.__frontierPickerCalls++;
        return { createWritable: async () => ({
          async write(value) {
            const view = new Uint8Array(value);
            for (let offset = 0; offset < view.length; offset += 1024 * 1024) {
              const chunk = view.subarray(offset, Math.min(view.length, offset + 1024 * 1024)); let binary = "";
              for (let i = 0; i < chunk.length; i += 32768) binary += String.fromCharCode(...chunk.subarray(i, i + 32768));
              await window[binding]({ type: "write", ordinal: ordinal++, bytes: chunk.length, base64: btoa(binary) });
            }
          }, async close() { await window[binding]({ type: "close" }); }, async abort() { await window[binding]({ type: "abort" }); },
        }) };
      } });
    }, { binding });
  }
  await page.addInitScript(() => {
    window.__frontierBridgeParts = [];
    window.addEventListener("message", event => { const value = event.data; if (value?.protocol === "noctis-frontier-download-v1" && value.type === "part") window.__frontierBridgeParts.push({ origin: event.origin, volume: value.volume, path: value.path, bytes: value.bytes, arrayBuffer: value.buffer instanceof ArrayBuffer, byteLength: value.buffer?.byteLength }); });
  });
  await page.goto(`${site}/#/games/frontier-era`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: /下载 Windows ZIP/ }).waitFor({ timeout: 60000 });
  const desktopText = await page.locator("body").innerText();
  check("desktop preview version and actual feature copy", desktopText.includes(expected.version) && desktopText.includes("金穗联盟") && desktopText.includes("预览版"));
  const matrix = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth }));
  check("1920 desktop no horizontal overflow", matrix.scroll <= matrix.width, matrix);
  for (const image of await page.locator(".frontier-capture img").all()) { await image.scrollIntoViewIfNeeded(); await image.evaluate(value => value.decode()); }
  const images = await page.locator(".frontier-capture img").evaluateAll(values => values.map(value => ({ width: value.naturalWidth, height: value.naturalHeight, src: value.currentSrc })));
  check("all four declared engine screenshots decode", images.length === 4 && images.every(value => value.width === 1566 && value.height === 881), images);
  await page.screenshot({ path: join(output, "01-frontier-desktop.png"), fullPage: true });
  await page.getByRole("link", { name: "认识这片边境", exact: true }).click();
  check("section link preserves hash routing and keyboard focus", await page.evaluate(() => location.hash === "#/games/frontier-era" && document.activeElement?.id === "frontier-world"));
  const manifest = await page.evaluate(async () => { const response = await fetch("downloads/frontier-era/releases/v0.2.0-preview.1/manifest.json", { cache: "no-store", redirect: "error" }); if (response.status !== 200) throw new Error("manifest HTTP " + response.status); return response.json(); });
  report.manifest = manifest;
  check("real immutable preview package declaration", manifest.version === expected.version && manifest.fileName === expected.fileName && manifest.totalBytes === expected.bytes && manifest.sha256 === expected.sha256 && manifest.parts.length === 3 && manifest.parts.every(part => part.volume === "f"), manifest);
  if (downloadMode !== "none") {
    await page.locator("#frontier-download").scrollIntoViewIfNeeded();
    if (downloadMode === "blob") {
      const pending = page.waitForEvent("download", { timeout: 600000 });
      const fallback = page.getByRole("button", { name: "使用普通浏览器下载", exact: true });
      if (await fallback.count()) await fallback.click(); else await page.getByRole("button", { name: /下载 Windows ZIP/ }).click();
      const download = await pending;
      const path = await download.path(); assert(path);
      const actual = createHash("sha256"); let bytes = 0;
      for await (const chunk of createReadStream(path)) { actual.update(chunk); bytes += chunk.length; }
      const digest = actual.digest("hex");
      check("actual Blob download event bytes and complete SHA", download.suggestedFilename() === expected.fileName && bytes === expected.bytes && digest === expected.sha256 && await download.failure() === null, { bytes, sha256: digest, suggestedFilename: download.suggestedFilename(), actualTemporaryPath: path, retainedZipCopy: false });
      const code = "import json,sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); bad=z.testzip(); print(json.dumps({'members':len(z.infolist()),'bad_crc':bad,'names':z.namelist()})); sys.exit(1 if bad else 0)";
      const audit = await promisify(execFile)(opt("python", "python"), ["-c", code, path], { windowsHide: true, maxBuffer: 256 * 1024 });
      const zip = JSON.parse(audit.stdout); report.downloadZip = zip;
      check("downloaded ZIP CRC and real fourteen members", zip.bad_crc === null && zip.members === 14 && zip.names.some(name => name.endsWith("FrontierEra.exe")) && zip.names.some(name => name.endsWith("开始边境纪元.cmd")) && !zip.names.some(name => name.includes("UserData/")), zip);
    } else {
      await page.getByRole("button", { name: /下载 Windows ZIP/ }).click();
      await page.waitForFunction(() => Boolean(document.querySelector(".frontier-transfer.is-done,.frontier-transfer.is-error,.frontier-transfer.is-cancelled")), {}, { timeout: 600000 });
      check("automated writer full transfer closes with exact SHA", sinkClosed && !sinkAborted && sinkBytes === expected.bytes && sinkDigest === expected.sha256, { bytes: sinkBytes, sha256: sinkDigest, chunks: sinkChunks, closed: sinkClosed, aborted: sinkAborted, nativeDialogTested: false, diskZipSaved: false });
      check("one explicitly automated picker", await page.evaluate(() => window.__frontierPickerCalls === 1));
    }
    await page.locator(".frontier-transfer.is-done").waitFor({ timeout: 30000 });
    const bridge = await page.evaluate(() => ({ parts: window.__frontierBridgeParts, managedFrames: Array.from(document.querySelectorAll("iframe")).filter(frame => frame.title === "边境纪元下载连接").length }));
    report.managedFramesRemaining = bridge.managedFrames;
    check("three actual fixed-origin child ArrayBuffers", bridge.parts.length === 3 && bridge.parts.every(part => part.origin === expected.origin && part.volume === "f" && part.arrayBuffer && part.bytes === part.byteLength), bridge);
    const urls = manifest.parts.map(part => expected.origin + "/" + part.path);
    check("three exact HTTP200 fragment GETs", urls.every(url => report.partHttp.some(response => response.url === url && response.status === 200 && response.method === "GET")) && new Set(report.partHttp.map(response => response.url)).size === 3, report.partHttp);
    check("managed download iframe cleaned up", bridge.managedFrames === 0, bridge.managedFrames);
    await page.screenshot({ path: join(output, "02-frontier-download-complete.png") });
  }
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, locale: "zh-CN", userAgent: "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36" });
  const phone = await mobile.newPage();
  phone.on("pageerror", error => report.pageErrors.push(error.message));
  await phone.goto(`${site}/#/games/frontier-era`, { waitUntil: "domcontentloaded" });
  await phone.getByRole("heading", { name: "这段旅程在 Windows 上展开。", exact: true }).waitFor({ timeout: 30000 });
  for (const width of [390, 320]) {
    await phone.setViewportSize({ width, height: 844 });
    for (const image of await phone.locator(".frontier-capture img").all()) { await image.scrollIntoViewIfNeeded(); await image.evaluate(value => value.decode()); }
    const layout = await phone.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth, loaded: Array.from(document.querySelectorAll(".frontier-capture img")).filter(image => image.naturalWidth > 0).length }));
    check(`phone ${width} no overflow, actual captures and introduction only`, layout.scroll <= layout.width && layout.loaded === 4 && await phone.getByRole("button", { name: /下载 Windows ZIP/ }).count() === 0, layout);
    await phone.screenshot({ path: join(output, `03-frontier-mobile-${width}.png`), fullPage: true });
  }
  await mobile.close();
  await page.goto(`${site}/#/games/forest-letters`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "下载启动器", exact: true }).waitFor({ timeout: 60000 });
  check("Forest fixed launcher URI preserved; never activated", await page.getByRole("link", { name: "已安装，启动游戏", exact: true }).getAttribute("href") === "noctis-games://launch/forest-letters?version=0.2.0");
  const forest = await page.evaluate(async () => {
    const load = async path => { const response = await fetch(path, { cache: "no-store", redirect: "error" }); if (response.status !== 200) throw new Error("Forest manifest HTTP " + response.status); return response.json(); };
    return { old: await load("downloads/forest-letters/manifest.json"), current: await load("downloads/forest-letters/releases/v0.2.0/manifest.json"), launcher: await load("downloads/noctis/releases/v0.2.0/launcher-manifest.json") };
  });
  check("old Forest 0.1 and 0.2 plus launcher identities unchanged", forest.old.totalBytes === 520978681 && forest.old.sha256 === "9170979bffdfa26e2b129230e550968ae44ee555b284d339e2a3a957521f859b" && forest.current.totalBytes === 767505477 && forest.current.sha256 === "96b40890911ef2d8f014d2291d3b8cca1ff65c340345a82c3fb8918901af9ecf" && forest.current.parts.length === 37 && forest.launcher.bytes === 2235392 && forest.launcher.sha256 === "cd93d18922ea57c3bc1348e6b2410e365a7ebdc81009b0668c5885ec78d5f7c3", forest);
  await page.screenshot({ path: join(output, "04-forest-smoke.png") });
  await page.goto(`${site}/#/play/stellar-echo`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: /踏入神庙|继续探索/ }).waitFor({ timeout: 120000 });
  const temple = await page.locator("canvas").evaluate(canvas => ({ width: canvas.width, height: canvas.height }));
  check("old temple title and actual canvas still load; no level inputs", temple.width > 0 && temple.height > 0, temple);
  await page.screenshot({ path: join(output, "05-temple-smoke.png") });
  check("no uncaught JS errors", report.pageErrors.length === 0, report.pageErrors);
  report.passed = true;
} catch (error) {
  report.passed = false; report.failure = { message: error.message, stack: error.stack }; process.exitCode = 1;
  if (page) await page.screenshot({ path: join(output, "failure.png") }).catch(() => {});
} finally {
  if (browser) await browser.close();
  report.ownedBrowserClosed = true; report.finishedAt = new Date().toISOString();
  await writeFile(join(output, "report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify({ passed: report.passed, checks: report.checks.length, downloadMode, output, failure: report.failure?.message, ownedBrowserClosed: true }));
}
