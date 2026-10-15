import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { ArrowLeft, ArrowUpRight, Check, ChevronRight, Compass, Download, Flag, Hammer, Layers3, Map, Monitor, PackageOpen, Shield, Sprout, Swords, X } from "lucide-react";
import { isWindowsDesktopClient } from "../forest/launcher-client.ts";
import { downloadFrontierArchive, readFrontierManifest } from "./download-client.ts";
import type { SaveWriter, TransferProgress } from "./download-client.ts";
import { FRONTIER_VERSION } from "./download-manifest.ts";
import type { FrontierDownloadManifest } from "./download-manifest.ts";
import "./frontier.css";

const BASE = import.meta.env.BASE_URL;
const PAGE = "#/games/frontier-era";
type PickerWindow = Window & { showSaveFilePicker?: (options: { suggestedName: string; id: string; types: { description: string; accept: Record<string, string[]> }[] }) => Promise<{ createWritable(): Promise<SaveWriter> }> };
type TransferState = TransferProgress | { phase: "idle" | "error" | "cancelled"; completed: number; total: number; part: number; message: string };
const IDLE: TransferState = { phase: "idle", completed: 0, total: 0, part: 0, message: "" };
const size = (bytes: number) => `${(bytes / 1024 ** 2).toFixed(1)} MB`;
function scroll(event: { preventDefault(): void }, id: string) {
  event.preventDefault();
  const section = document.getElementById(id);
  section?.scrollIntoView({ block: "start", behavior: "auto" });
  section?.focus({ preventScroll: true });
}
const captures = [
  { file: "settlement.png", title: "营地旁，第一座住宅落成", detail: "Windows 成品 · 正常施工流程" },
  { file: "construction.png", title: "从地基到田垄，聚落逐步成形", detail: "Windows 成品 · 真实农田施工阶段" },
  { file: "management.png", title: "把生产节奏，交回你的手中", detail: "Windows 成品 · 生产调度面板" },
  { file: "creator.png", title: "下一片大陆，由你绘制", detail: "地图与规则创作台 · 独立草稿测试" },
];
const factions = [
  { name: "金穗联盟", role: "开垦与收获", detail: "将连片荒地变为耕地，让一座营地拥有自己的粮仓。", color: "#dcb95e", icon: Sprout },
  { name: "逐风行营", role: "迁徙与扎营", detail: "收起核心营地，交给牧民携带，在新的边境重新展开。", color: "#77bcd0", icon: Compass },
  { name: "赤岩工社", role: "高地与开采", detail: "利用岩丘建设，在不平坦的世界里寻找经营空间。", color: "#d38b72", icon: Hammer },
  { name: "紫帆商团", role: "交换与合作", detail: "直接发起资源交换，以契约连接相遇的邻居。", color: "#b9a0d0", icon: Flag },
];

function Capture({ file, title, detail }: (typeof captures)[number]) {
  const [failed, setFailed] = useState(false);
  const source = `${BASE}images/frontier/${file}`;
  return <figure className="frontier-capture">
    {failed ? <div className="frontier-image-unavailable"><Monitor size={24} /><span>这张实机截图暂时未加载，请刷新重试。</span></div> :
      <a href={source} target="_blank" rel="noopener noreferrer" aria-label={`查看边境纪元实机截图原图：${title}`}><img src={source} alt={`边境纪元 ${FRONTIER_VERSION} Godot 实机画面：${title}`} width={1566} height={881} loading="lazy" decoding="async" onError={() => setFailed(true)} /><span><ArrowUpRight size={15} /> 查看原图</span></a>}
    <figcaption><h3>{title}</h3><p>{detail}</p></figcaption>
  </figure>;
}

export default function FrontierLanding() {
  const [manifest, setManifest] = useState<FrontierDownloadManifest | null>(null);
  const [manifestState, setManifestState] = useState<"checking" | "ready" | "preparing">("checking");
  const [retry, setRetry] = useState(0);
  const [transfer, setTransfer] = useState<TransferState>(IDLE);
  const controller = useRef<AbortController | null>(null);
  const alive = useRef(true);
  const urls = useRef(new Set<string>());
  const mobile = (navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData?.mobile ?? false;
  const windows = isWindowsDesktopClient(navigator.userAgent, mobile);
  const busy = ["choosing", "downloading", "verifying"].includes(transfer.phase);
  const picker = (window as PickerWindow).showSaveFilePicker;

  useEffect(() => {
    alive.current = true;
    const abort = new AbortController();
    setManifestState("checking");
    void readFrontierManifest(BASE, window.location.href, abort.signal).then(checked => {
      if (!abort.signal.aborted) { setManifest(checked); setManifestState("ready"); }
    }).catch(() => {
      if (!abort.signal.aborted) { setManifest(null); setManifestState("preparing"); }
    });
    return () => { alive.current = false; abort.abort(); controller.current?.abort(); for (const url of urls.current) URL.revokeObjectURL(url); urls.current.clear(); };
  }, [retry]);

  async function download(useMemory = false) {
    if (!manifest || !windows || controller.current) return;
    const abort = new AbortController();
    controller.current = abort;
    const update = (next: TransferProgress) => { if (alive.current) setTransfer(next); };
    try {
      const result = await downloadFrontierArchive(manifest, {
        signal: abort.signal, onProgress: update,
        ...(!useMemory && picker ? { openWriter: async () => {
          const handle = await picker.call(window, { suggestedName: manifest.fileName, id: "frontier-era", types: [{ description: "边境纪元 Windows 游戏包", accept: { "application/zip": [".zip"] } }] });
          return handle.createWritable();
        } } : {}),
      });
      if (result.blob) {
        if (abort.signal.aborted) throw new DOMException("Cancelled", "AbortError");
        const url = URL.createObjectURL(result.blob); urls.current.add(url);
        const link = document.createElement("a"); link.href = url; link.download = manifest.fileName; link.hidden = true;
        document.body.append(link); link.click(); link.remove();
        window.setTimeout(() => { URL.revokeObjectURL(url); urls.current.delete(url); }, 60_000);
      }
    } catch (error) {
      const cancelled = abort.signal.aborted || (error instanceof DOMException && error.name === "AbortError");
      if (alive.current) setTransfer({ ...IDLE, total: manifest.totalBytes, phase: cancelled ? "cancelled" : "error", message: cancelled ? "已取消下载。未完成的文件不会作为游戏包保存，可随时重新开始。" : error instanceof Error ? error.message : "下载没有完成，请稍后重试。" });
    } finally { if (controller.current === abort) controller.current = null; }
  }

  return <main className="frontier-landing">
    <section className="frontier-hero" aria-labelledby="frontier-title">
      <nav className="frontier-topbar"><a href="#/"><ArrowLeft size={17} /> 返回夜航</a><span>NOCTIS / FRONTIER ERA</span><a href={PAGE} onClick={event => scroll(event, "frontier-download")}>Windows 预览版 <ArrowUpRight size={15} /></a></nav>
      <div className="frontier-hero-layout"><div className="frontier-hero-copy"><p className="frontier-kicker"><Flag size={15} /> 一座营地，一段新的文明</p><h1 id="frontier-title">边境纪元</h1><p className="frontier-subtitle">在世界的边缘，<br />建起属于你的日常。</p><p className="frontier-intro">沿着河湾探索，种下第一片粮田。<br />从拓荒走向城邦，让聚落在你的选择中成形。</p><div className="frontier-actions"><a className="frontier-primary" href={PAGE} onClick={event => scroll(event, windows ? "frontier-download" : "frontier-captures")}><Download size={18} />{windows ? "下载 Windows 预览版" : "看看实机画面"}</a><a className="frontier-secondary" href={PAGE} onClick={event => scroll(event, "frontier-world")}><Compass size={18} /> 认识这片边境</a></div><p className="frontier-version">免费单人策略 · {FRONTIER_VERSION} · 精修聚落预览版</p></div><div className="frontier-hero-image"><img src={`${BASE}images/frontier/settlement-cover.webp`} width={1100} height={661} alt="Godot 实机截图裁剪：黄色营地、初建住宅、河湾与聚落居民" /><span><Monitor size={14} /> Godot 实机画面裁剪</span><div className="frontier-image-coordinate">THE FIRST SETTLEMENT<br /><b>08 / 08</b></div></div></div>
      <div className="frontier-stats"><span><b>4</b> 选择阵营</span><span><b>3</b> AI 邻居</span><span><b>12</b> 聚落建筑</span><span><b>3</b> 文明纪元</span></div>
    </section>

    <section className="frontier-section" id="frontier-world" tabIndex={-1} aria-labelledby="frontier-world-title"><div className="frontier-section-heading"><p className="frontier-kicker">A WORLD YOU CAN SHAPE</p><h2 id="frontier-world-title">经营一处边境，<br />也选择一种生活。</h2><p>在同一片手工绘制的大陆上，四个阵营有各自的能力。采集、建设与研究积累为真实的聚落成长；邻居同样会发展，也会争夺资源和领土。</p></div><div className="frontier-factions">{factions.map(({ name, role, detail, color, icon: Icon }, index) => <article key={name} style={{ "--faction-color": color } as CSSProperties}><div><span>0{index + 1}</span><Icon size={25} /></div><p>{role}</p><h3>{name}</h3><small>{detail}</small></article>)}</div></section>

    <section className="frontier-cycle"><div className="frontier-section-heading"><p className="frontier-kicker">EXPLORE / BUILD / GROW</p><h2>让一座营地慢慢长大。</h2><p>明快的三维地形，真实的施工与作物阶段，还有留给你接管的生产节奏。</p></div><div className="frontier-cycle-grid"><article><Compass size={28} /><h3>越过未知</h3><p>斥候揭开战争迷雾，寻找资源、河道与可达坡路。未知区域不会显示敌方位置。</p></article><article><Hammer size={28} /><h3>一砖一垄</h3><p>从地基、框架到完工，住宅与农田逐步出现；作物经历播种、生长与收获。</p></article><article><Layers3 size={28} /><h3>调度与进步</h3><p>管理面板查看库存与收支，调整生产优先级。研究九项科技，迈向下个纪元。</p></article><article><Swords size={28} /><h3>争取自己的未来</h3><p>探索、交换、停战或交锋。守护奇观，或持续控制足够陆地，赢得这场开拓。</p></article></div></section>

    <section className="frontier-section" id="frontier-captures" tabIndex={-1} aria-labelledby="frontier-captures-title"><div className="frontier-section-heading"><p className="frontier-kicker">IN-GAME CAPTURES / GODOT 4.7</p><h2 id="frontier-captures-title">这是当前版本真实的样子。</h2><p>来自 Windows 成品与独立创作台的自动测试实机截图。原图保留实际界面；封面仅作裁剪，没有重绘场景。</p></div><div className="frontier-captures">{captures.map(capture => <Capture key={capture.file} {...capture} />)}</div></section>

    <section className="frontier-creator"><div><p className="frontier-kicker"><Map size={16} /> YOUR MAP / YOUR RULES</p><h2>下一片大陆，<br />由你绘制。</h2><p>抬高山地，画出海岸、森林和道路，安排资源与出生点。再调整成本、施工时长、作物周期和科技效果，把自己的设想带进一场草稿试玩。</p><ul><li><Check size={15} /> 地形画笔与撤销重做</li><li><Check size={15} /> 地图规则检查与 JSON 导入导出</li><li><Check size={15} /> 草稿试玩与普通存档隔离</li></ul><p className="frontier-note">创作台随 Windows 游戏附带，无需 Godot 编辑器。它编辑本游戏的数据与规则，不是通用引擎编辑器。</p></div><a href={`${BASE}images/frontier/creator.png`} target="_blank" rel="noopener noreferrer" aria-label="查看地图与规则创作台实机原图"><img src={`${BASE}images/frontier/creator.png`} width={1566} height={881} alt="边境创作台的地形画笔、海岸地图与规则检查面板" loading="lazy" /><span>打开地图与规则创作台.cmd <ArrowUpRight size={15} /></span></a></section>

    <section className="frontier-download-section" id="frontier-download" tabIndex={-1} aria-labelledby="frontier-download-title"><div className="frontier-download-copy"><p className="frontier-kicker">YOUR FRONTIER STARTS HERE</p><h2 id="frontier-download-title">带上你的第一座营地。</h2><p>免费下载 Windows 独立成品，完整解压后即可开始。游戏在你的电脑上运行，官网负责提供介绍和下载。</p><ol><li><span>01</span><div><strong>完整解压 ZIP</strong><p>建议放到 E 盘。保留整个游戏文件夹，别只移动一个入口。</p></div></li><li><span>02</span><div><strong>运行「开始边境纪元.cmd」</strong><p>选择阵营与难度。也可用「预览精修聚落.cmd」直接接管首个营地。</p></div></li><li><span>03</span><div><strong>按 H 看引导，按 M 管理聚落</strong><p>左键选择，右键行动；WASD平移，Q/E转向，滚轮缩放。</p></div></li></ol><div className="frontier-download-pills"><span><Monitor size={14} /> Windows 64位</span><span><Shield size={14} /> 大小与 SHA256 校验</span><span><PackageOpen size={14} /> 无需安装引擎</span></div></div>
      <div className="frontier-download-card">{windows ? <><p className="frontier-release"><span className={manifestState === "ready" ? "is-ready" : ""} />{manifestState === "ready" ? "Windows 预览版可下载" : manifestState === "checking" ? "正在读取下载信息…" : "下载包正在准备"}</p><h3>边境纪元</h3><p className="frontier-package-version">{FRONTIER_VERSION} · 精修聚落预览版</p><p>单人文明拓荒策略。包含普通游戏、聚落样片入口和地图与规则创作台。</p><button className="frontier-primary" disabled={!manifest || busy} onClick={() => void download()}><Download size={18} />{busy ? "正在下载与校验…" : manifest ? `下载 Windows ZIP · ${size(manifest.totalBytes)}` : "下载暂未就绪"}</button>{manifestState === "preparing" && <button className="frontier-link-button" onClick={() => setRetry(value => value + 1)}>重新检查下载</button>}{manifest && picker && !busy && <button className="frontier-link-button" onClick={() => void download(true)}>使用普通浏览器下载</button>}<p className="frontier-note">支持的 Edge / Chrome 可选择保存位置。每个片段和完整 ZIP 校验成功后才完成保存。</p>{transfer.phase !== "idle" && <div className={`frontier-transfer is-${transfer.phase}`} role="status" aria-live="polite"><p>{transfer.message}</p><progress value={transfer.completed} max={transfer.total || 1} aria-label="边境纪元下载进度" /><div><span>{size(transfer.completed)} / {size(transfer.total)}{transfer.total > 0 && ` · ${Math.floor(transfer.completed / transfer.total * 100)}%`}</span>{busy && <button onClick={() => controller.current?.abort()}><X size={14} /> 取消</button>}</div></div>}{manifest && <details><summary>文件信息与校验值</summary><p>{manifest.fileName}<br />{manifest.parts.length} 个传输片段 · {manifest.totalBytes.toLocaleString()} 字节</p><code>{manifest.sha256}</code></details>}</> : <div className="frontier-mobile-intro"><Monitor size={30} /><h3>这段旅程在 Windows 上展开。</h3><p>手机和其他系统可以浏览介绍与实机图片。游玩请在 Windows 电脑打开同一页面，下载完整游戏包。</p><a className="frontier-secondary" href={PAGE} onClick={event => scroll(event, "frontier-captures")}>继续看看实机画面 <ChevronRight size={17} /></a></div>}</div>
    </section>

    <section className="frontier-section frontier-faq" aria-labelledby="frontier-faq-title"><div className="frontier-section-heading"><p className="frontier-kicker">BEFORE YOU SET OUT</p><h2 id="frontier-faq-title">出发前，了解这个版本。</h2></div><div><details><summary>这是完整游戏，还是预览版？</summary><p>这是可游玩的 {FRONTIER_VERSION} 预览发行：四阵营、三个AI、十二建筑、九科技、三纪元与创作台已接入。当前重点精修建造者、住宅、农田、树木和岸岩；其他单位与建筑仍是原型，后续继续制作。</p></details><details><summary>可以在网页或手机里直接运行吗？</summary><p>当前提供 Windows 64位独立游戏下载，网页不运行或串流三维游戏。不需要安装 Godot 或 Blender；显卡需支持 Vulkan，实际体验随硬件与地图规模变化。</p></details><details><summary>进度与草稿保存在哪里？</summary><p>普通进度在游戏目录 UserData/v2/saves，草稿在 UserData/Creator。手动保存可导出命令回放。它们保存在自己的电脑，不是账号云存档；旧0.1存档保留，不能直接作为本版进度读取。</p></details><details><summary>运行与画面还有哪些限制？</summary><p>已进行真实成品输入测试、百单位压力和普通探索测试。揭开新地形时仍可能出现短暂长帧；未完成30分钟稳定性、净机和全部硬件验证，不承诺稳定60FPS。本版没有多人或移动羊群。</p></details></div></section>
    <footer className="frontier-footer"><a href="#/"><ArrowLeft size={15} /> 返回夜航游戏平台</a><p>FRONTIER ERA · 一处可以慢慢长大的边境</p><a href={`${BASE}images/frontier/ATTRIBUTION.txt`} target="_blank" rel="noopener noreferrer">截图与素材来源 <ArrowUpRight size={13} /></a></footer>
  </main>;
}
