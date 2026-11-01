import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowUpRight, BookOpen, Check, Compass, Download, Feather, Heart, Leaf, Mail, Map, Monitor, Music2, PackageOpen, Pause, TreePine, Waves, X } from "lucide-react";
import "./forest.css";
import { DOWNLOAD_ROOT, FOREST_MANIFEST_PATH, MANIFEST_LIMIT, MEMORY_LIMIT, validateForestManifest } from "./download-manifest.ts";
import type { ForestDownloadManifest } from "./download-manifest.ts";
import { createForestDownloadBridge } from "./download-bridge.ts";
import { createForestZipVerifier } from "./zip-verifier.ts";
import {DELIVERY_CONFIG_PATH, readDeliveryPart, validateDeliveryChannel} from './delivery-channel.ts';
import type {ForestDeliveryChannel} from './delivery-channel.ts';
import { FOREST_LAUNCH_URI, isLocalLauncherReview, isWindowsDesktopClient, launcherAssetUrl, prepareLauncher, readAndVerifyLauncher } from "./launcher-client.ts";
import type { LauncherManifest } from "./launcher-client.ts";
export { validateForestManifest } from "./download-manifest.ts";
export type { ForestDownloadPart, ForestDownloadManifest } from "./download-manifest.ts";
const BASE = import.meta.env.BASE_URL;

type SaveWriter = { write(data: ArrayBuffer): Promise<void>; close(): Promise<void>; abort(reason?: unknown): Promise<void> };
type SaveHandle = { createWritable(): Promise<SaveWriter> };
type PickerWindow = Window & { showSaveFilePicker?: (options: { suggestedName: string; id: string; types: { description: string; accept: Record<string, string[]> }[] }) => Promise<SaveHandle> };
type TransferState = { phase: "idle" | "choosing" | "downloading" | "verifying" | "done" | "cancelled" | "error"; completed: number; total: number; part: number; message: string };
type InstallerState = { phase: "idle" | "downloading" | "done" | "cancelled" | "error"; message: string };
const INITIAL: TransferState = { phase: "idle", completed: 0, total: 0, part: 0, message: "" };
const busyPhase = (phase: TransferState["phase"]) => ["choosing", "downloading", "verifying"].includes(phase);
const sizeLabel = (bytes: number) => `${(bytes / 1024 ** 2).toFixed(bytes < 10 * 1024 ** 2 ? 1 : 0)} MB`;
const launcherSizeLabel = (bytes: number) => bytes < 1024 ** 2 ? `${Math.ceil(bytes / 1024)} KB` : sizeLabel(bytes);
const hex = (buffer: ArrayBuffer) => Array.from(new Uint8Array(buffer), (n) => n.toString(16).padStart(2, "0")).join("");

function scrollToForestSection(event: { preventDefault(): void }, id: string) {
  // The platform uses hash routing; plain fragment anchors would leave this page.
  event.preventDefault();
  const section = document.getElementById(id);
  section?.scrollIntoView({ block: "start", behavior: "auto" });
  section?.focus({ preventScroll: true });
}

function trustedUrl(path: string): URL {
  const base = new URL(BASE, window.location.href);
  const url = new URL(path, base);
  if (url.origin !== window.location.origin || !url.pathname.startsWith(new URL(DOWNLOAD_ROOT, base).pathname)) throw new Error("下载来源不正确。");
  return url;
}

/** Bound response allocation before reading; an oversized server response never becomes an unbounded ArrayBuffer. */
async function readBounded(response: Response, maximum: number, signal: AbortSignal, exact = false): Promise<ArrayBuffer> {
  if (!response.ok) throw new Error(`下载服务暂时不可用（${response.status}）。`);
  const declared = response.headers.get("content-length");
  if (declared && (!/^\d+$/.test(declared) || Number(declared) > maximum)) throw new Error("服务器返回了超出清单的文件大小。");
  if (!response.body) throw new Error("此浏览器无法读取下载流，请使用近期版本的 Edge 或 Chrome。");
  const reader = response.body.getReader();
  const bytes = new Uint8Array(maximum);
  let length = 0;
  try {
    for (;;) {
      if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
      const result = await reader.read();
      if (result.done) break;
      if (length + result.value.byteLength > maximum) { await reader.cancel(); throw new Error("服务器返回的片段超过清单大小。"); }
      bytes.set(result.value, length); length += result.value.byteLength;
    }
  } finally { reader.releaseLock(); }
  if (exact && length !== maximum) throw new Error("片段大小校验失败，未完成的文件不会作为游戏包保存。");
  return length === maximum ? bytes.buffer : bytes.buffer.slice(0, length);
}

const places = [
  { name: "林间邮屋", detail: "一把门廊椅，一只等你拆信的信箱。", icon: Mail },
  { name: "橡树草地", detail: "树影、林鹿，以及伙伴们相聚的晚饭。", icon: TreePine },
  { name: "浅溪与石桥", detail: "沿着流水，听檐下风铃和新来的鸟。", icon: Waves },
  { name: "静水湖湾", detail: "从清浅湖岸走向深水，或驾驶快艇看看远处。", icon: Waves },
  { name: "白桦叶庭", detail: "留住叶片的形状，陪莫梨翻一页图册。", icon: Leaf },
  { name: "旅人营地", detail: "阿岚扎起帐篷，给过路的人留一杯茶。", icon: Compass },
  { name: "雨后的蕨谷", detail: "湿叶、水声与撑起小伞的蘑菇。", icon: Leaf },
  { name: "望风台", detail: "山脊和树冠铺向远处，可以暂时没有目的地。", icon: Map },
];
const companions = [
  { name: "阿岚", role: "旅行家", words: "走过很远的地方，今天想学着少走一点。" },
  { name: "周叔", role: "渔夫", words: "钓不钓鱼都可以。他更擅长陪人看水。" },
  { name: "莫梨", role: "草木记录者", words: "每一片没有画好的叶子，也值得被留下。" },
  { name: "林恩", role: "邮屋照看者", words: "信不会催你拆开，门廊的椅子一直留着。" },
];

const screenshots = [
  { name: "方向、道路与地点标记", file: "v0.7-map.png", version: "0.7", width: 1600, height: 900 },
  { name: "山口内的常春溪谷 · 历史画面", file: "v0.6-valley.png", version: "0.6", width: 1920, height: 1080 },
  { name: "水巷与居民小屋 · 历史画面", file: "v0.6-village.png", version: "0.6", width: 1920, height: 1080 },
];

function ForestScreenshot({ name, file, version, width, height, index }: { name: string; file: string; version: string; width: number; height: number; index: number }) {
  const [unavailable, setUnavailable] = useState(false);
  const source = `${BASE}images/forest/${file}`;
  return (
    <figure className="forest-screenshot">
      {unavailable ? <div className="forest-screenshot-pending"><Monitor size={24} /><span>实机截图正在准备</span></div> :
        <a className="forest-screenshot-image" href={source} target="_blank" rel="noopener noreferrer" aria-label={`查看${name}的 UE5.8 实机截图原图`}>
          <img src={source} width={width} height={height} loading="lazy" decoding="async" alt={`林间来信 v${version} UE5.8 实机画面：${name}`} onError={() => setUnavailable(true)} />
          <span className="forest-screenshot-open"><ArrowUpRight size={17} /> 查看原图</span>
        </a>}
      <figcaption><span>{String(index + 1).padStart(2, "0")}</span><strong>{name}</strong><small>UE5.8 实机截图 · v{version}</small></figcaption>
    </figure>
  );
}

export default function ForestLanding() {
  const [launcher, setLauncher] = useState<LauncherManifest | null>(null);
  const [launcherState, setLauncherState] = useState<"checking" | "ready" | "preparing">("checking");
  const [installer, setInstaller] = useState<InstallerState>({ phase: "idle", message: "" });
  const [launchMessage, setLaunchMessage] = useState("");
  const [manifest, setManifest] = useState<ForestDownloadManifest | null>(null);
  const [manifestState, setManifestState] = useState<"checking" | "ready" | "preparing">("checking");
  const [transfer, setTransfer] = useState<TransferState>(INITIAL);
  const controller = useRef<AbortController | null>(null);
  const [delivery,setDelivery] = useState<ForestDeliveryChannel|null>(null);
  const installerController = useRef<AbortController | null>(null);
  const alive = useRef(true);
  const objectUrls = useRef(new Set<string>());
  const supportsStreamingSave = typeof window !== "undefined" && typeof (window as PickerWindow).showSaveFilePicker === "function";
  const busy = busyPhase(transfer.phase);
  const installerBusy = installer.phase === "downloading";
  const review = isLocalLauncherReview(import.meta.env.VITE_LOCAL_REVIEW, window.location.hostname);
  const browserMobile = (navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData?.mobile ?? false;
  const windowsClient = isWindowsDesktopClient(navigator.userAgent, browserMobile);

  useEffect(() => {
    alive.current = true;
    const abort = new AbortController();
    async function loadManifest() {
      try {
        const response = await fetch(trustedUrl(FOREST_MANIFEST_PATH), { signal: abort.signal, cache: "no-store", credentials: "same-origin", redirect: "error" });
        const bytes = await readBounded(response, MANIFEST_LIMIT, abort.signal);
        const checked = validateForestManifest(JSON.parse(new TextDecoder().decode(bytes)));
        let channel:ForestDeliveryChannel|null=null;
        const channelResponse=await fetch(trustedUrl(DELIVERY_CONFIG_PATH),{signal:abort.signal,cache:'no-store',credentials:'same-origin',redirect:'error'});
        if(channelResponse.status!==404){const channelBytes=await readBounded(channelResponse,8192,abort.signal);channel=validateDeliveryChannel(JSON.parse(new TextDecoder().decode(channelBytes)),checked);}
        if(alive.current)setDelivery(channel);
        if (alive.current) { setManifest(checked); setManifestState("ready"); }
      } catch { if (alive.current && !abort.signal.aborted) { setManifest(null); setManifestState("preparing"); } }
    }
    async function loadLauncher() {
      if (!windowsClient) { setLauncherState("preparing"); return; }
      try {
        const checked = await prepareLauncher(BASE, window.location.href, abort.signal);
        if (alive.current && !abort.signal.aborted) { setLauncher(checked); setLauncherState("ready"); }
      } catch { if (alive.current && !abort.signal.aborted) { setLauncher(null); setLauncherState("preparing"); } }
    }
    void loadManifest();
    void loadLauncher();
    return () => { alive.current = false; abort.abort(); controller.current?.abort(); installerController.current?.abort(); for (const url of objectUrls.current) URL.revokeObjectURL(url); objectUrls.current.clear(); };
  }, [windowsClient]);

  async function downloadLauncher() {
    if (!launcher || !windowsClient || installerController.current) return;
    if (!crypto?.subtle) { setInstaller({ phase: "error", message: "请使用 HTTPS 页面及支持文件校验的近期版本 Edge 或 Chrome。" }); return; }
    const abort = new AbortController(); installerController.current = abort;
    setInstaller({ phase: "downloading", message: "正在核对最新启动器并准备下载，可随时取消。" });
    try {
      const latest = await prepareLauncher(BASE, window.location.href, abort.signal);
      if (alive.current && !abort.signal.aborted) { setLauncher(latest); setLauncherState("ready"); }
      const response = await fetch(launcherAssetUrl(BASE, window.location.href, "installer"), { signal: abort.signal, cache: "no-store", credentials: "same-origin", redirect: "error" });
      const bytes = await readAndVerifyLauncher(response, latest, abort.signal, crypto.subtle);
      if (abort.signal.aborted) throw new DOMException("Cancelled", "AbortError");
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" })); objectUrls.current.add(url);
      const link = document.createElement("a"); link.href = url; link.download = latest.fileName; link.hidden = true; document.body.append(link); link.click(); link.remove();
      window.setTimeout(() => { URL.revokeObjectURL(url); objectUrls.current.delete(url); }, 60_000);
      if (alive.current) setInstaller({ phase: "done", message: "启动器文件已校验，浏览器已开始保存。运行后选择“安装/升级启动器”，再按窗口提示下载并更新游戏。之后可从本机入口游玩和检查更新。" });
    } catch (error) {
      const cancelled = abort.signal.aborted || (error instanceof DOMException && error.name === "AbortError");
      if (alive.current) setInstaller({ phase: cancelled ? "cancelled" : "error", message: cancelled ? "已取消启动器下载，可以重新开始。" : error instanceof Error ? error.message : "启动器下载未完成，请稍后重试。" });
    } finally { if (installerController.current === abort) installerController.current = null; }
  }

  async function download(useMemory = false) {
    if (!manifest || controller.current) return;
    if (!crypto?.subtle) { setTransfer({ ...INITIAL, phase: "error", message: "此页面需要 HTTPS 和支持文件校验的浏览器。" }); return; }
    const abort = new AbortController(); controller.current = abort;
    const bridge = createForestDownloadBridge(abort.signal);
    let writer: SaveWriter | null = null;
    const blocks: ArrayBuffer[] = [];
    const update = (next: TransferState) => { if (alive.current) setTransfer(next); };
    try {
      const picker = (window as PickerWindow).showSaveFilePicker;
      if (!useMemory && picker) {
        update({ ...INITIAL, phase: "choosing", total: manifest.totalBytes, message: "选择 ZIP 的保存位置。" });
        // Keep this native picker in the original click gesture, before network awaits.
        const handle = await picker.call(window, { suggestedName: manifest.fileName, id: "forest-letters", types: [{ description: "林间来信 Windows 游戏包", accept: { "application/zip": [".zip"] } }] });
        if (abort.signal.aborted) throw new DOMException("Cancelled", "AbortError");
        writer = await handle.createWritable();
      } else if (manifest.totalBytes > MEMORY_LIMIT) throw new Error("此包较大。请使用近期版本的 Edge 或 Chrome，在保存位置选择器中直接写入磁盘。");
      let completed = 0;
      const whole = createForestZipVerifier(manifest.totalBytes, manifest.sha256);
      for (const part of manifest.parts) {
        if (abort.signal.aborted) throw new DOMException("Cancelled", "AbortError");
        update({ phase: "downloading", completed, total: manifest.totalBytes, part: part.index, message: `正在下载 ${part.index} / ${manifest.parts.length}，可随时取消。` });
        const bytes = delivery ? await readDeliveryPart(delivery,manifest,part,abort.signal) : part.volume ? await bridge.readPart(part) : await readBounded(await fetch(trustedUrl(part.path), { signal: abort.signal, cache: "no-store", credentials: "same-origin", redirect: "error" }), part.bytes, abort.signal, true);
        update({ phase: "verifying", completed, total: manifest.totalBytes, part: part.index, message: `正在校验第 ${part.index} 个片段。` });
        const digest = hex(await crypto.subtle.digest("SHA-256", bytes));
        if (abort.signal.aborted) throw new DOMException("Cancelled", "AbortError");
        if (digest !== part.sha256) throw new Error(`第 ${part.index} 个片段的 SHA256 不一致，请稍后重新下载。`);
        whole.update(bytes);
        if (writer) await writer.write(bytes); else blocks.push(bytes);
        completed += bytes.byteLength;
      }
      if (completed !== manifest.totalBytes || abort.signal.aborted) throw new DOMException("Cancelled", "AbortError");
      whole.finish();
      if (writer) {
        await writer.close(); writer = null;
        update({ phase: "done", completed, total: manifest.totalBytes, part: manifest.parts.length, message: "全部片段与完整 ZIP 的大小和 SHA256 已核对，ZIP 已完成保存。建议解压到 E 盘后运行包内“开始林间来信.cmd”。" });
      } else {
        update({ phase: "verifying", completed, total: manifest.totalBytes, part: manifest.parts.length, message: "片段已核对，正在核对合成 ZIP。" });
        const blob = new Blob(blocks, { type: "application/zip" });
        const digest = hex(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()));
        if (abort.signal.aborted) throw new DOMException("Cancelled", "AbortError");
        if (digest !== manifest.sha256) throw new Error("合成 ZIP 的 SHA256 不一致，下载已停止。");
        const url = URL.createObjectURL(blob); objectUrls.current.add(url);
        const link = document.createElement("a"); link.href = url; link.download = manifest.fileName; link.hidden = true; document.body.append(link); link.click(); link.remove();
        window.setTimeout(() => { URL.revokeObjectURL(url); objectUrls.current.delete(url); }, 60_000);
        update({ phase: "done", completed, total: manifest.totalBytes, part: manifest.parts.length, message: "全部片段与合成 ZIP 已核对，浏览器已开始保存。建议解压到 E 盘后运行包内“开始林间来信.cmd”。" });
      }
    } catch (error) {
      if (writer) { try { await writer.abort(error); } catch { /* Browser owns the temporary write; preserve the original failure. */ } }
      const cancelled = abort.signal.aborted || (error instanceof DOMException && error.name === "AbortError");
      update({ ...INITIAL, phase: cancelled ? "cancelled" : "error", total: manifest.totalBytes, message: cancelled ? "已取消。未完成的片段没有作为游戏包保存，可以重新开始。" : error instanceof Error ? error.message : "没有完成下载，请稍后重试。" });
    } finally { bridge.close(); blocks.length = 0; if (controller.current === abort) controller.current = null; }
  }

  return (
    <main className="forest-landing">
      {review && <aside className="forest-review-banner" aria-label="本地候选预览"><strong>本地候选预览 · 尚未发布</strong><span>启动器入口正在本机验收。需要预览确认后，才会推送和发布。</span></aside>}
      <section className="forest-hero" aria-labelledby="forest-title">
        <img className="forest-cover" src={`${BASE}images/covers/forest-letters.webp`} alt="林间阳光透过树冠，森林小屋与宁静小径相伴" />
        <div className="forest-hero-shade" />
        <nav className="forest-topbar"><a href="#/" className="forest-back"><ArrowLeft size={17} /> 返回夜航</a><span>NOCTIS / FOREST LETTERS</span><a href="#/games/forest-letters" onClick={(event) => scrollToForestSection(event, "forest-download")}>Windows v0.7 <ArrowUpRight size={16} /></a></nav>
        <div className="forest-hero-copy"><p className="forest-kicker"><Leaf size={16} /> 一封来信，一片慢慢改变的森林</p><h1 id="forest-title">林间来信</h1><p className="forest-subtitle">把脚步放慢一点。</p><p className="forest-intro">沿树影走进森林，和陌生的邻居共享一壶茶。<br />信会到来，风景会改变。没有必须赶赴的约定。</p><div className="forest-hero-actions"><a className="forest-primary" href="#/games/forest-letters" onClick={(event) => scrollToForestSection(event, windowsClient ? "forest-download" : "forest-screenshots")}><Monitor size={18} />{windowsClient ? "在 Windows 游玩" : "看看实机画面"}</a><a className="forest-secondary" href="#/games/forest-letters" onClick={(event) => scrollToForestSection(event, "forest-world")}><Compass size={18} /> 看看这片森林</a></div><p className="forest-art-note">封面是森林主题插画。实际游玩为 UE5.8 第一人称三维场景。</p></div>
        <div className="forest-stats"><span><strong>四季</strong> 森林与田野</span><span><strong>4</strong> 位伙伴</span><span><strong>6</strong> 位山谷新邻居</span><span><strong>3</strong> 段温柔故事</span></div>
      </section>
      <section className="forest-section forest-screenshots" id="forest-screenshots" tabIndex={-1} aria-labelledby="forest-screenshots-title">
        <div className="forest-section-heading"><p className="forest-kicker">MAP & IN-GAME CAPTURES / UE5.8 实机截图</p><h2 id="forest-screenshots-title">在地图上，找到下一处风景。</h2><p>地图截图来自v0.7 Windows 成品；两张v0.6历史环境画面保留版本标注。均为自动测试的实际游戏画面，使用独立测试视角与时间设置，原图未经修饰。打开图片可以查看完整截图。</p></div>
        <div className="forest-screenshot-grid">{screenshots.map((shot, index) => <ForestScreenshot key={shot.file} {...shot} index={index} />)}</div>
      </section>
      <section className="forest-section forest-world" id="forest-world" tabIndex={-1}><div className="forest-section-heading"><p className="forest-kicker">A PLACE TO TAKE YOUR TIME</p><h2>走到哪里，都能停一会儿。</h2><p>从森林核心沿河岸走向麦田、牧场和水车。湖湾、溪流、营地与林间邮屋连成一段步行旅程。</p></div><div className="forest-place-grid">{places.map(({ name, detail, icon: Icon }, index) => <article className="forest-place" key={name}><div className="forest-place-top"><Icon size={26} /><span>0{index + 1}</span></div><h3>{name}</h3><p>{detail}</p></article>)}</div></section>
      <section className="forest-section forest-update" aria-labelledby="forest-update-title"><div className="forest-section-heading"><p className="forest-kicker">V0.7 / FIND YOUR WAY</p><h2 id="forest-update-title">沿着地图，走进新的桃源。</h2><p>方向箭头跟随脚步，道路连接熟悉的地点。穿过山洞，走向低丘、草地与溪湾相连的异空间。</p></div><div className="forest-place-grid"><article className="forest-place"><div className="forest-place-top"><TreePine size={26} /><span>01</span></div><h3>在地图上，看清下一段路</h3><p>方向箭头、道路和地点标记帮助辨认位置；选择地点后可查看目标方向和直线距离。探索过的桃源会留在地图上。</p></article><article className="forest-place"><div className="forest-place-top"><Heart size={26} /><span>02</span></div><h3>丘陵与草地，延伸到远处</h3><p>开放低丘间加入扫描草簇、树木、岩石、蕨类与野花，溪流弯曲变化，岸边分出浅滩和湿地。原有村落与六位居民继续保留。</p></article><article className="forest-place"><div className="forest-place-top"><Waves size={26} /><span>03</span></div><h3>听见脚下，也听见流水</h3><p>草地、浅溪、湖岸和游泳按地表、水深、速度与动作选择不同录音片段。天气逐渐过渡，水面涟漪随接触情境变化。</p></article><article className="forest-place"><div className="forest-place-top"><Monitor size={26} /><span>04</span></div><h3>按设备选择画质</h3><p>均衡档调整光照、反射和阴影预算；兼容设备使用DLSS超分辨率。不含插帧，写实外观与全场景稳定60帧仍在完善。</p></article></div></section>
      <section className="forest-letter-section"><div className="forest-letter"><p className="forest-letter-date">林间邮屋 · 第一封来信</p><h2>给新来的邻居</h2><p>门廊的椅子给你留着。</p><p>这里没有必须做完的清单。若想认识邻居，沿橡树小径去看看；若不想说话，先听一会儿风也好。</p><p>空白纸和铅笔在桌上。愿意的话，留一句今天的心情给这片森林。</p><p className="forest-letter-sign">—— 林恩</p></div><div className="forest-letter-copy"><p className="forest-kicker">LETTERS CHANGE THE WORLD</p><h2>变化会留下来。<br />来信不会过期。</h2><p>旅人的帐篷搭起来了，野鸭来到湖湾，雨后的蕨谷长出蘑菇。鸟儿落上栖架，橡树草地的暖灯亮起。</p><ul><li><Pause size={18} /> 来信按实际游玩时间到达，菜单和后台暂停计时。</li><li><Mail size={18} /> 六封主信永久保留，离线不会挤来一大堆通知。</li><li><Heart size={18} /> 修好栏绳、挂一串风铃，或只是陪朋友坐坐。</li></ul></div></section>
      <section className="forest-section"><div className="forest-section-heading"><p className="forest-kicker">NEIGHBOURS, NOT QUEST MARKERS</p><h2>森林里，有人等你认识。</h2><p>他们有自己的停留，也会为你留一小段安静的时光。</p></div><div className="forest-friend-grid">{companions.map((friend) => <article className="forest-friend" key={friend.name}><span className="forest-friend-initial">{friend.name.slice(0, 1)}</span><p>{friend.role}</p><h3>{friend.name}</h3><blockquote>{friend.words}</blockquote></article>)}</div><div className="forest-animal-strip"><Feather size={23} /><div><h3>林鹿、赤狐、野兔、松鼠、绿头鸭与鸣禽</h3><p>轻声招呼，慢慢观察，把一次相遇留进图册。没有捕获、投喂或战斗任务。</p></div><BookOpen size={24} /></div></section>
      <section className="forest-download-section" id="forest-download" tabIndex={-1} aria-labelledby="forest-download-title">
        <div className="forest-download-copy">
          <p className="forest-kicker"><Monitor size={16} /> WINDOWS · UNREAL ENGINE 5.8</p>
          <h2 id="forest-download-title">从网页，走进森林。</h2>
          <p>安装一次免费的夜航启动器，之后从本机入口打开《林间来信》，点击“检查更新”就能获取新版本。启动器会在本机准备并打开游戏，不需要安装 Unreal 编辑器。</p>
          <p>游戏在自己的 Windows 电脑运行，采用第一人称鼠标和键盘。浏览器首次可能询问是否打开启动器；确认后请查看本机窗口。手机可阅读介绍，无法运行 Windows 游戏。</p>
          <p>v0.7升级地图，加入方向箭头、道路与地点标记；桃源换成开放丘陵、扫描草簇与弯曲水岸，交互声按地表、水域和动作选择实录片段。保留六位居民、屋门灯火、日常动作、伙伴对白、来信与四季，以及DLSS均衡档。草密度、远景纹理、建筑与衣装仍待打磨，完整照片级画质与全场景稳定60帧尚未达标。首次加载可能需要等待。</p><p>来信与旅程保存在本机，尚无跨设备云存档。操作：WASD 行走，鼠标环顾，空格跳跃，E 交谈 / 坐下 / 上下船，F 手电，M 地图，J 来信，Esc 菜单。地图中的方向箭头随角色朝向变化，可查看道路、地点、目标方向和直线距离；具体缩放与选择操作见地图面板。快艇使用 W/S 油门与 A/D 转向，停稳靠岸后按 E 下船。</p>
          <p className="forest-download-note">下载和使用前请阅读<a href={`${BASE}downloads/forest-letters/releases/v0.7.0/notices.html`} target="_blank" rel="noreferrer">来源与使用条款</a>，引擎署名与素材许可随发行保留。</p>
          <div className="forest-feature-pills"><span><TreePine size={15} /> 具体三维森林</span><span><Music2 size={15} /> 伙伴语音与自然声</span><span><PackageOpen size={15} /> 程序内检查更新</span></div>
        </div>
        <div className="forest-download-card forest-launcher-card">
          {windowsClient ? <>
            {launcherState === "ready" && launcher ? <>
              <span className="forest-release"><Check size={15} />{review ? "候选启动器入口已准备" : "启动器入口已准备"}</span>
              <h3>下一步，听见林间的风。<small>游戏 v{manifest?.version ?? "0.7.0"}</small></h3>
              <p className="forest-launcher-size">免费 Windows 启动器 v{launcher.version} · {launcherSizeLabel(launcher.bytes)}</p>
              <ol className="forest-launcher-steps"><li><span>01</span>安装启动器</li><li><span>02</span>下载并更新游戏</li><li><span>03</span>从本机开始游玩</li></ol>
              <div className="forest-launcher-actions">
                <button className="forest-primary" type="button" disabled={installerBusy} onClick={() => void downloadLauncher()}><Download size={18} />{installerBusy ? "正在获取启动器…" : "下载启动器"}</button>
                <a className="forest-secondary" href={FOREST_LAUNCH_URI} onClick={() => setLaunchMessage("已向浏览器发出打开本机游戏的请求。若出现确认，请选择打开；是否启动请查看启动器窗口。")}><ArrowUpRight size={18} /> 已安装，启动游戏</a>
              </div>
              <p className="forest-download-note">首次运行时选择“安装/升级启动器”和安装位置；小安装包只准备启动器与本机入口，随后自动检查游戏更新，再点击“下载并更新游戏”。旧版启动器请先检查并升级启动器，也可以重新下载本页的安装包。之后可在程序内检查并安装更新，无需每次回到浏览器下载。</p>
              <p className="forest-download-note">完整游戏包{manifest ? `约 ${sizeLabel(manifest.totalBytes)}` : "大小以准备完成后的下载清单为准"}。启动器按已安装版本选择可用更新，校验文件并在网络中断后续传；下载量以启动器显示为准。合法0.6存档只在新版本尚无存档时复制，旧档保留。</p>
              <p className="forest-download-note">请在完成安装后点击启动。网页无法判断是否已安装或启动成功，请以本机启动器窗口为准。</p>
              {launchMessage && <p className="forest-launch-request" role="status">{launchMessage}</p>}
              {installer.phase !== "idle" && <div className={`forest-transfer is-${installer.phase}`} role="status" aria-live="polite"><p>{installer.message}</p>{installerBusy && <button type="button" onClick={() => installerController.current?.abort()}><X size={15} />取消启动器下载</button>}</div>}
              <details className="forest-launcher-help"><summary>没有弹出启动器？</summary><p>请先安装本页的新版启动器，再使用本机入口或本页“已安装，启动游戏”。如果浏览器弹出打开应用确认，请选择打开。后续更新在启动器中完成。</p></details>
              <details><summary>查看启动器文件校验值</summary><code className="forest-hash">{launcher.sha256}</code></details>
            </> : <>
              <span className="forest-release forest-preparing"><Leaf size={15} />{launcherState === "checking" ? "正在核对启动器文件" : "启动器入口准备中"}</span>
              <h3>让出发更轻松一点。</h3>
              <p>安装文件与清单准备好后，这里会出现真实的下载安装入口。</p>
              <p className="forest-download-note">{review ? "这是尚未发布的本地候选页面，启动器还在验收。" : "现在也可以使用下方完整游戏包游玩。"}</p>
            </>}
            <details className="forest-backup-download"><summary>备用方式：下载完整游戏包</summary>
              <div className="forest-backup-content">
                {manifestState === "ready" && manifest ? <>
                  <h3>Windows 完整游戏包<small>v{manifest.version}</small></h3><p>{sizeLabel(manifest.totalBytes)} · ZIP</p>
                  <p>建议完整解压到 E 盘，双击包内 <code>开始林间来信.cmd</code>。此入口把存档保存在随游戏的 <code>UserData</code> 文件夹；直接运行 <code>ForestLetters.exe</code> 时，存档默认保存在本机用户目录。</p>
                  <button className="forest-primary" type="button" disabled={busy} onClick={() => void download()}><Download size={18} />{busy ? "正在准备你的森林…" : "下载并保存完整游戏"}</button>
                  {supportsStreamingSave && manifest.totalBytes <= MEMORY_LIMIT && <button className="forest-plain-button" type="button" disabled={busy} onClick={() => void download(true)}>使用浏览器普通下载</button>}
                  <details><summary>完整游戏包校验与下载说明</summary><p className="forest-download-note">{manifest.parts.length} 个传输片段逐个核对大小与 SHA256 后合成。支持的 Edge / Chrome 可选择位置并写入磁盘；普通下载使用浏览器内存。</p><code className="forest-hash">{manifest.sha256}</code></details>
                </> : <p>{manifestState === "checking" ? "正在核对完整游戏包。" : "完整游戏包暂时不可用，请稍后重试。"}</p>}
                {transfer.phase !== "idle" && <div className={`forest-transfer is-${transfer.phase}`} role="status" aria-live="polite"><p>{transfer.message}</p>{busy && <><progress max={transfer.total || 1} value={transfer.completed} aria-label="已校验的游戏包下载进度" /><div><span>{sizeLabel(transfer.completed)} / {sizeLabel(transfer.total)}</span><button type="button" onClick={() => controller.current?.abort()}><X size={15} /> 取消</button></div></>}</div>}
              </div>
            </details>
          </> : <div className="forest-mobile-introduction"><Leaf size={26} /><h3>先把森林留在心里。</h3><p>这里可以浏览森林介绍和真实游戏截图。请在 Windows 电脑打开此页面，再下载启动器游玩。</p><a className="forest-secondary" href="#/games/forest-letters" onClick={(event) => scrollToForestSection(event, "forest-world")}><Compass size={17} />继续看看这片森林</a></div>}
        </div>
      </section>
      <footer className="forest-footer"><span>林间来信 / FOREST LETTERS</span><p>你可以只是路过。门廊的椅子会一直留着。</p><a href="#/">回到夜航 <ArrowUpRight size={15} /></a></footer>
    </main>
  );
}
