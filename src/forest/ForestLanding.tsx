import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowUpRight, BookOpen, Check, Compass, Download, Feather, Heart, Leaf, Mail, Map, Monitor, Music2, PackageOpen, Pause, TreePine, Waves, X } from "lucide-react";
import "./forest.css";
import { DOWNLOAD_ROOT, MANIFEST_LIMIT, MEMORY_LIMIT, validateForestManifest } from "./download-manifest.ts";
import type { ForestDownloadManifest } from "./download-manifest.ts";
import { createForestDownloadBridge } from "./download-bridge.ts";
export { validateForestManifest } from "./download-manifest.ts";
export type { ForestDownloadPart, ForestDownloadManifest } from "./download-manifest.ts";
const BASE = import.meta.env.BASE_URL;

type SaveWriter = { write(data: ArrayBuffer): Promise<void>; close(): Promise<void>; abort(reason?: unknown): Promise<void> };
type SaveHandle = { createWritable(): Promise<SaveWriter> };
type PickerWindow = Window & { showSaveFilePicker?: (options: { suggestedName: string; id: string; types: { description: string; accept: Record<string, string[]> }[] }) => Promise<SaveHandle> };
type TransferState = { phase: "idle" | "choosing" | "downloading" | "verifying" | "done" | "cancelled" | "error"; completed: number; total: number; part: number; message: string };
const INITIAL: TransferState = { phase: "idle", completed: 0, total: 0, part: 0, message: "" };
const busyPhase = (phase: TransferState["phase"]) => ["choosing", "downloading", "verifying"].includes(phase);
const sizeLabel = (bytes: number) => `${(bytes / 1024 ** 2).toFixed(bytes < 10 * 1024 ** 2 ? 1 : 0)} MB`;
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
  { name: "静水湖湾", detail: "和渔夫看涟漪，遇见安静游水的野鸭。", icon: Waves },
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
  { name: "林间邮屋", file: "posthouse.png" },
  { name: "雨后湖湾", file: "lake-after-rain.png" },
  { name: "橡树草地", file: "oak-meadow.png" },
];

function ForestScreenshot({ name, file, index }: { name: string; file: string; index: number }) {
  const [unavailable, setUnavailable] = useState(false);
  const source = `${BASE}images/forest/${file}`;
  return (
    <figure className="forest-screenshot">
      {unavailable ? <div className="forest-screenshot-pending"><Monitor size={24} /><span>实机截图正在准备</span></div> :
        <a className="forest-screenshot-image" href={source} target="_blank" rel="noopener noreferrer" aria-label={`查看${name}的 UE5.8 实机截图原图`}>
          <img src={source} width={1440} height={900} loading="lazy" decoding="async" alt={`林间来信首版 UE5.8 实机画面：${name}`} onError={() => setUnavailable(true)} />
          <span className="forest-screenshot-open"><ArrowUpRight size={17} /> 查看原图</span>
        </a>}
      <figcaption><span>{String(index + 1).padStart(2, "0")}</span><strong>{name}</strong><small>UE5.8 实机截图 · 首版</small></figcaption>
    </figure>
  );
}

export default function ForestLanding() {
  const [manifest, setManifest] = useState<ForestDownloadManifest | null>(null);
  const [manifestState, setManifestState] = useState<"checking" | "ready" | "preparing">("checking");
  const [transfer, setTransfer] = useState<TransferState>(INITIAL);
  const controller = useRef<AbortController | null>(null);
  const alive = useRef(true);
  const objectUrls = useRef(new Set<string>());
  const supportsStreamingSave = typeof window !== "undefined" && typeof (window as PickerWindow).showSaveFilePicker === "function";
  const busy = busyPhase(transfer.phase);

  useEffect(() => {
    alive.current = true;
    const abort = new AbortController();
    async function loadManifest() {
      try {
        const response = await fetch(trustedUrl(`${DOWNLOAD_ROOT}manifest.json`), { signal: abort.signal, cache: "no-store", credentials: "same-origin", redirect: "error" });
        const bytes = await readBounded(response, MANIFEST_LIMIT, abort.signal);
        const checked = validateForestManifest(JSON.parse(new TextDecoder().decode(bytes)));
        if (alive.current) { setManifest(checked); setManifestState("ready"); }
      } catch { if (alive.current && !abort.signal.aborted) { setManifest(null); setManifestState("preparing"); } }
    }
    void loadManifest();
    return () => { alive.current = false; abort.abort(); controller.current?.abort(); for (const url of objectUrls.current) URL.revokeObjectURL(url); objectUrls.current.clear(); };
  }, []);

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
      for (const part of manifest.parts) {
        if (abort.signal.aborted) throw new DOMException("Cancelled", "AbortError");
        update({ phase: "downloading", completed, total: manifest.totalBytes, part: part.index, message: `正在下载 ${part.index} / ${manifest.parts.length}，可随时取消。` });
        const bytes = part.volume ? await bridge.readPart(part) : await readBounded(await fetch(trustedUrl(part.path), { signal: abort.signal, cache: "no-store", credentials: "same-origin", redirect: "error" }), part.bytes, abort.signal, true);
        update({ phase: "verifying", completed, total: manifest.totalBytes, part: part.index, message: `正在校验第 ${part.index} 个片段。` });
        const digest = hex(await crypto.subtle.digest("SHA-256", bytes));
        if (abort.signal.aborted) throw new DOMException("Cancelled", "AbortError");
        if (digest !== part.sha256) throw new Error(`第 ${part.index} 个片段的 SHA256 不一致，请稍后重新下载。`);
        if (writer) await writer.write(bytes); else blocks.push(bytes);
        completed += bytes.byteLength;
      }
      if (completed !== manifest.totalBytes || abort.signal.aborted) throw new DOMException("Cancelled", "AbortError");
      if (writer) {
        await writer.close(); writer = null;
        update({ phase: "done", completed, total: manifest.totalBytes, part: manifest.parts.length, message: "全部片段大小与 SHA256 已核对，ZIP 已完成保存。建议解压到 E 盘后运行包内“开始林间来信.cmd”。" });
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
      <section className="forest-hero" aria-labelledby="forest-title">
        <img className="forest-cover" src={`${BASE}images/covers/forest-letters.webp`} alt="林间阳光透过树冠，森林小屋与宁静小径相伴" />
        <div className="forest-hero-shade" />
        <nav className="forest-topbar"><a href="#/" className="forest-back"><ArrowLeft size={17} /> 返回夜航</a><span>NOCTIS / FOREST LETTERS</span><a href="#/games/forest-letters" onClick={(event) => scrollToForestSection(event, "forest-download")}>Windows 首版 <ArrowUpRight size={16} /></a></nav>
        <div className="forest-hero-copy"><p className="forest-kicker"><Leaf size={16} /> 一封来信，一片慢慢改变的森林</p><h1 id="forest-title">林间来信</h1><p className="forest-subtitle">把脚步放慢一点。</p><p className="forest-intro">沿树影走进森林，和陌生的邻居共享一壶茶。<br />信会到来，风景会改变。没有必须赶赴的约定。</p><div className="forest-hero-actions"><a className="forest-primary" href="#/games/forest-letters" onClick={(event) => scrollToForestSection(event, "forest-download")}><Download size={18} /> Windows 游戏包</a><a className="forest-secondary" href="#/games/forest-letters" onClick={(event) => scrollToForestSection(event, "forest-world")}><Compass size={18} /> 看看这片森林</a></div><p className="forest-art-note">封面是森林主题插画。实际游玩为 UE5.8 第一人称三维场景。</p></div>
        <div className="forest-stats"><span><strong>8</strong> 林间区域</span><span><strong>4</strong> 位伙伴</span><span><strong>6</strong> 类小居民</span><span><strong>3</strong> 段温柔故事</span></div>
      </section>
      <section className="forest-section forest-screenshots" aria-labelledby="forest-screenshots-title">
        <div className="forest-section-heading"><p className="forest-kicker">IN-GAME CAPTURES / UE5.8 实机截图 · 首版</p><h2 id="forest-screenshots-title">看看森林真实的样子。</h2><p>来自首版验收的游戏原图。打开图片可以查看完整画面。</p></div>
        <div className="forest-screenshot-grid">{screenshots.map((shot, index) => <ForestScreenshot key={shot.file} {...shot} index={index} />)}</div>
      </section>
      <section className="forest-section forest-world" id="forest-world" tabIndex={-1}><div className="forest-section-heading"><p className="forest-kicker">A PLACE TO TAKE YOUR TIME</p><h2>走到哪里，都能停一会儿。</h2><p>约 600 × 600 米的森林，把湖湾、溪流、营地和林间邮屋连成一段步行旅程。所有区域都可以自由到访。</p></div><div className="forest-place-grid">{places.map(({ name, detail, icon: Icon }, index) => <article className="forest-place" key={name}><div className="forest-place-top"><Icon size={26} /><span>0{index + 1}</span></div><h3>{name}</h3><p>{detail}</p></article>)}</div></section>
      <section className="forest-letter-section"><div className="forest-letter"><p className="forest-letter-date">林间邮屋 · 第一封来信</p><h2>给新来的邻居</h2><p>门廊的椅子给你留着。</p><p>这里没有必须做完的清单。若想认识邻居，沿橡树小径去看看；若不想说话，先听一会儿风也好。</p><p>空白纸和铅笔在桌上。愿意的话，留一句今天的心情给这片森林。</p><p className="forest-letter-sign">—— 林恩</p></div><div className="forest-letter-copy"><p className="forest-kicker">LETTERS CHANGE THE WORLD</p><h2>变化会留下来。<br />来信不会过期。</h2><p>旅人的帐篷搭起来了，野鸭来到湖湾，雨后的蕨谷长出蘑菇。鸟儿落上栖架，橡树草地的暖灯亮起。</p><ul><li><Pause size={18} /> 来信按实际游玩时间到达，菜单和后台暂停计时。</li><li><Mail size={18} /> 六封主信永久保留，离线不会挤来一大堆通知。</li><li><Heart size={18} /> 修好栏绳、挂一串风铃，或只是陪朋友坐坐。</li></ul></div></section>
      <section className="forest-section"><div className="forest-section-heading"><p className="forest-kicker">NEIGHBOURS, NOT QUEST MARKERS</p><h2>森林里，有人等你认识。</h2><p>他们有自己的停留，也会为你留一小段安静的时光。</p></div><div className="forest-friend-grid">{companions.map((friend) => <article className="forest-friend" key={friend.name}><span className="forest-friend-initial">{friend.name.slice(0, 1)}</span><p>{friend.role}</p><h3>{friend.name}</h3><blockquote>{friend.words}</blockquote></article>)}</div><div className="forest-animal-strip"><Feather size={23} /><div><h3>林鹿、赤狐、野兔、松鼠、绿头鸭与鸣禽</h3><p>轻声招呼，慢慢观察，把一次相遇留进图册。没有捕获、投喂或战斗任务。</p></div><BookOpen size={24} /></div></section>
      <section className="forest-download-section" id="forest-download" tabIndex={-1} aria-labelledby="forest-download-title"><div className="forest-download-copy"><p className="forest-kicker"><Monitor size={16} /> WINDOWS · UNREAL ENGINE 5.8</p><h2 id="forest-download-title">把森林带到自己的电脑。</h2><p>这是 Windows 64 位独立游戏。建议将 ZIP 完整解压到 E 盘，再双击包内 <code>开始林间来信.cmd</code>；此入口会把来信与旅程保存到随游戏的 <code>UserData</code> 文件夹。不需要安装 Unreal 编辑器或启动个人服务器。</p><p>游玩采用第一人称鼠标和键盘；手机浏览器可以阅读介绍，无法运行 Windows 游戏。也可直接运行 <code>ForestLetters.exe</code>，这时存档默认保存在本机用户目录。尚无跨设备云存档。</p><div className="forest-feature-pills"><span><TreePine size={15} /> 具体三维森林</span><span><Music2 size={15} /> 原创舒缓音景</span><span><PackageOpen size={15} /> 具体道具与挎包</span></div></div><div className="forest-download-card">
        {manifestState === "ready" && manifest ? <><span className="forest-release"><Check size={15} /> 正式下载清单已核对</span><h3>Windows 首版 <small>v{manifest.version}</small></h3><p>{sizeLabel(manifest.totalBytes)} · ZIP · {manifest.parts.length} 个已编号片段</p><button className="forest-primary" type="button" disabled={busy} onClick={() => void download()}><Download size={18} />{busy ? "正在准备你的森林…" : "下载并保存完整游戏"}</button>{supportsStreamingSave && manifest.totalBytes <= MEMORY_LIMIT && <button className="forest-plain-button" type="button" disabled={busy} onClick={() => void download(true)}>使用浏览器普通下载</button>}<p className="forest-download-note">每个片段核对大小与 SHA256 后才合成。支持的 Edge / Chrome 可选择位置并逐片写入磁盘；普通下载会使用浏览器内存。</p><details><summary>查看打包文件 SHA256</summary><code className="forest-hash">{manifest.sha256}</code></details></> : <><span className="forest-release forest-preparing"><Leaf size={15} />{manifestState === "checking" ? "正在核对正式包" : "Windows 首版制作中"}</span><h3>先让森林长好。</h3><p>正式清单与完整游戏包准备好后，这里才会出现真实下载入口。</p><p className="forest-download-note">当前介绍不代表游戏已经在线运行。不会提供空链接或把封面插画当作实机画面。</p></>}
        {transfer.phase !== "idle" && <div className={`forest-transfer is-${transfer.phase}`} role="status" aria-live="polite"><p>{transfer.message}</p>{busy && <><progress max={transfer.total || 1} value={transfer.completed} aria-label="已校验的游戏包下载进度" /><div><span>{sizeLabel(transfer.completed)} / {sizeLabel(transfer.total)}</span><button type="button" onClick={() => controller.current?.abort()}><X size={15} /> 取消</button></div></>}</div>}
      </div></section>
      <footer className="forest-footer"><span>林间来信 / FOREST LETTERS</span><p>你可以只是路过。门廊的椅子会一直留着。</p><a href="#/">回到夜航 <ArrowUpRight size={15} /></a></footer>
    </main>
  );
}
