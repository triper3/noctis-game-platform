import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Backpack,
  BookOpen,
  Check,
  ChevronRight,
  Compass,
  DoorOpen,
  Eye,
  Gem,
  HelpCircle,
  KeyRound,
  LockKeyhole,
  Map,
  Music2,
  RotateCcw,
  Settings2,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { TEMPLE_LEVELS } from "./levels";
import {
  dispatchTempleAction,
  getCompletedCount,
  getInventory,
  getLevelState,
  getUnlockedLevel,
  isAdventureComplete,
  loadTempleSave,
  saveTempleSave,
  getSceneInteractionStatus,
  getSceneProgress,
} from "./model";
import type { TempleAction } from "./model";
import { useTempleMusic } from "./useTempleMusic";
import { MUSIC_CREDITS } from "./music-tracks";
import { TempleScene } from "./three/TempleScene";
import type { TempleSceneHandle } from "./three/TempleScene";
import type { VfxQuality } from "./three/vfx";
import "./temple.css";
import "./temple3d.css";
import "./first-person-ui.css";

const asset = (path: string) =>
  `${import.meta.env.BASE_URL}${path.replace(/^\//, "")}`;
type Overlay =
  | { kind: "object"; id: string }
  | { kind: "mechanism" }
  | { kind: "journal" }
  | { kind: "inventory" }
  | { kind: "map" }
  | { kind: "pause" }
  | { kind: "audio" }
  | null;

function TempleDialog({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLButtonElement>("button")?.focus();
    return () => {
      dialog.close();
      previous?.focus();
    };
  }, []);
  return (
    <dialog
      className="temple-dialog"
      ref={ref}
      aria-label={title}
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="temple-dialog-heading">
        <div>
          <span className="temple-eyebrow">ARCHIVE OF THE ANCIENTS</span>
          <h2>{title}</h2>
        </div>
        <button className="temple-icon" aria-label="关闭" onClick={onClose}>
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}

export default function TempleGame() {
  const [loaded] = useState(() => loadTempleSave());
  const [save, setSave] = useState(loaded.save);
  const saveRef = useRef(loaded.save);
  const [started, setStarted] = useState(false);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [message, setMessage] = useState("观察神庙，寻找被遗忘的线索。");
  const [saveError, setSaveError] = useState(loaded.warning || "");
  const [showMarkers, setShowMarkers] = useState(true);
  const [transition, setTransition] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [showEnding, setShowEnding] = useState(false);
  const [quality, setQuality] = useState<VfxQuality>(() => {
    try { const q = JSON.parse(localStorage.getItem('noctis.temple.visual.v1') || '{}').quality; if (['low','medium','high'].includes(q)) return q; } catch { /* Default is independent of progress. */ }
    return window.innerWidth < 760 ? 'medium' : 'high';
  });
  const [reducedMotion, setReducedMotion] = useState(() => {
    try { const value = JSON.parse(localStorage.getItem('noctis.temple.visual.v1') || '{}').reducedMotion; if (typeof value === 'boolean') return value; } catch { /* Keep the system preference. */ }
    return matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  const scene3DRef = useRef<TempleSceneHandle>(null);
  const sceneRef = useRef<HTMLElement>(null);
  const transitionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const level = TEMPLE_LEVELS[save.currentLevel - 1];
  const room = getLevelState(save);
  const inventory = getInventory(save);
  const completed = getCompletedCount(save);
  const complete = isAdventureComplete(save);
  const selectedObject =
    overlay?.kind === "object"
      ? level.hotspots.find((h) => h.id === overlay.id)
      : undefined;
  const mechanism = level.mechanism;
  const inspected = level.hotspots.filter((h) => room.inspected.includes(h.id));
  const sceneProgress = getSceneProgress(save);
  const music = useTempleMusic(level.id, started, overlay?.kind === "pause");
  const musicAudible = music.state.status === "playing" && !music.state.muted && music.state.volume > 0;

  useEffect(() => {
    document.title = "星渊回响 · 古庙之门 | NOCTIS";
    return () => {
      document.title = "NOCTIS 夜航 · 游戏空间";
      if (transitionTimer.current) clearTimeout(transitionTimer.current);
    };
  }, []);
  useEffect(() => { try { localStorage.setItem('noctis.temple.visual.v1', JSON.stringify({quality,reducedMotion})); } catch { /* Does not block gameplay. */ } }, [quality,reducedMotion]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape' && started && !overlay) { cancelTransition(); setOverlay({kind:'pause'}); } };
    window.addEventListener('keydown',key); return () => window.removeEventListener('keydown',key);
  }, [started,overlay]);
  useEffect(() => {
    if (started) sceneRef.current?.focus({ preventScroll: true });
  }, [started, save.currentLevel]);

  function act(action: TempleAction) {
    if (action.type === "resetLevel" || action.type === "resetAll") {
      cancelTransition();
    }
    const result = dispatchTempleAction(saveRef.current, action);
    const target = action.type === 'collect' || action.type === 'inspect' ? action.hotspotId : action.type === 'interact' ? level.sceneInteractions.find(s=>s.id===action.interactionId)?.hotspotId : action.type === 'openDoor' ? '@exit' : '@mechanism';
    if (['collect','inspect','operate','interact','solve','openDoor'].includes(action.type)) scene3DRef.current?.emit(!result.ok ? 'failure' : action.type==='collect' ? 'pickup' : action.type==='solve' ? 'success' : action.type==='openDoor' ? 'door' : action.type==='inspect' ? 'inspect' : 'activate',target);
    setMessage(result.message);
    if (result.changed) {
      saveRef.current = result.save;
      setSave(result.save);
      const persisted = saveTempleSave(result.save);
      setSaveError(
        persisted.ok ? "" : persisted.message || "本次进度暂时无法保存。",
      );
    }
    if (action.type === 'resetLevel' || action.type === 'resetAll') scene3DRef.current?.reset();
    return result;
  }
  function inspect(id: string) {
    act({ type: "inspect", hotspotId: id });
    setOverlay({ kind: "object", id });
  }
  function closeOverlay() {
    if (overlay?.kind === "pause") void music.startMusic();
    setOverlay(null);
  }
  function cancelTransition() {
    if (transitionTimer.current !== null) {
      clearTimeout(transitionTimer.current);
      transitionTimer.current = null;
    }
    setTransition(false);
  }
  function enter(id: number) {
    cancelTransition();
    setOverlay(null);
    setTransition(true);
    transitionTimer.current = setTimeout(
      () => {
        transitionTimer.current = null;
        act({ type: "enterLevel", levelId: id });
        setTransition(false);
      },
      reducedMotion ? 0 : 1400,
    );
  }
  function begin() {
    void music.startMusic();
    setStarted(true);
    setShowEnding(complete && level.id === 10 && room.cleared);
    setMessage(level.story);
  }
  function openDoor() {
    const result = act({ type: "openDoor" });
    if (result.ok && level.id < 10) enter(level.id + 1);
    if (result.ok && level.id === 10) setShowEnding(true);
  }
  const controlValue = (index: number) => {
    const value = room.mechanism[index];
    const options = mechanism.controls[index]?.options || mechanism.options;
    return options.find((o) => o.value === value)?.label || value || "—";
  };

  return (
    <div className={`temple-app ${transition ? "is-transitioning" : ""} ${reducedMotion ? "is-reduced-motion" : ""}`}>
      <header className="temple-header">
        <a
          href={import.meta.env.BASE_URL}
          className="temple-brand"
          aria-label="返回游戏平台"
        >
          <span className="temple-brand-icon">
            <OrbitMark />
          </span>
          <span>
            NOCTIS <small>夜航</small>
          </span>
        </a>
        <div className="temple-header-center">
          <span>星渊回响</span>
          <i />
          古庙之门
        </div>
        <div className="temple-header-actions">
          {started && <>
            <button className="temple-icon" aria-label="打开随身背包" title="随身背包" onClick={() => setOverlay({kind:'inventory'})}><Backpack size={18}/></button>
            <button className="temple-icon" aria-label="打开探索手记" title="探索手记" onClick={() => setOverlay({kind:'journal'})}><BookOpen size={18}/></button>
          </>}
          <button className="temple-icon temple-music-icon" aria-label="音乐设置" onClick={() => setOverlay({ kind: "audio" })}>
            {musicAudible ? <Volume2 size={18} /> : <VolumeX size={18} />}
          </button>
        {started ? (
          <button
            className="temple-icon"
            aria-label="打开暂停菜单"
            onClick={() => {
              cancelTransition();
              setConfirmReset(false);
              setOverlay({ kind: "pause" });
            }}
          >
            <Settings2 size={19} />
          </button>
        ) : (
          <a href={import.meta.env.BASE_URL} className="temple-back">
            <ArrowLeft size={15} />
            返回大厅
          </a>
        )}
        </div>
      </header>
      {!started ? (
        <main className="temple-title-screen">
          <img
            className="temple-title-art"
            src={asset("images/covers/stellar-echo.webp")}
            alt="异世界的古老神庙，在星光下等待探访"
          />
          <div className="temple-title-shade" />
          <div className="temple-title-copy">
            <span className="temple-eyebrow">
              A JOURNEY THROUGH TEN FORGOTTEN GATES
            </span>
            <h1>
              星渊回响<span>古庙之门</span>
            </h1>
            <p>
              星光落入尘封千年的殿堂。
              <br />
              寻找遗物，读懂机关，走向神庙最深处。
            </p>
            <button className="temple-button temple-primary" onClick={begin}>
              {completed || room.inspected.length ? "继续探索" : "踏入神庙"}
              <ArrowRight size={19} />
            </button>
            <span className="temple-title-progress">
              {completed
                ? `已穿过 ${completed} / 10 道门 · 从第 ${save.currentLevel} 关继续`
                : "第一人称探索 · 十座古庙 · 多阶段机关"}
            </span>
          </div>
          <div className="temple-title-bottom">
            <span>
              <Compass size={17} />
              第一人称探索
            </span>
            <span>
              <KeyRound size={17} />
              寻找与解谜
            </span>
            <span>
              <DoorOpen size={17} />
              层层深入
            </span>
            <span className="temple-title-number">01 — 10</span>
          </div>
        </main>
      ) : (
        <main className="temple-play">
          <div className="temple-chapter-line">
            <div>
              <span className="temple-eyebrow">
                CHAPTER {String(level.id).padStart(2, "0")} / 10
              </span>
              <h1>{level.title}</h1>
            </div>
            <button
              className="temple-map-button"
              aria-label="神庙地图"
              onClick={() => {
                cancelTransition();
                setOverlay({ kind: "map" });
              }}
            >
              <Map size={16} />
              <span>神庙地图</span>
              <b>{completed} / 10</b>
            </button>
          </div>
          <div className="temple-layout">
            <div className="temple-scene-column">
              <section
                className="temple-scene"
                ref={sceneRef}
                tabIndex={-1}
                aria-label={`第${level.id}关探索场景：${level.title}`}
              >
                <TempleScene ref={scene3DRef} level={level} room={room} paused={overlay?.kind === 'pause'} inputEnabled={!overlay && !transition && !showEnding} quality={quality} reducedMotion={reducedMotion} markers={showMarkers} onFeedback={setMessage} onInteract={id => { if(id==='@exit')openDoor();else if(id==='@mechanism')setOverlay({kind:'mechanism'});else inspect(id); }} />
                <div className="temple-scene-vignette" />
                <div className="temple-scene-caption">
                  <span>{level.subtitle}</span>
                  <button
                    onClick={() => setShowMarkers((v) => !v)}
                    className="temple-marker-switch"
                    aria-pressed={showMarkers}
                  >
                    <Eye size={15} />
                    {showMarkers ? "标记已显示" : "显示探索点"}
                  </button>
                </div>
                <div className="temple-world-actions"><button className={room.solved?'solved':''} onClick={() => scene3DRef.current?.goTo('@mechanism')}><Sparkles size={16}/>{room.solved?'机关已解开':'靠近机关'}</button><button onClick={() => scene3DRef.current?.goTo('@exit')}><DoorOpen size={16}/>{room.solved?'走向通路':'靠近封印之门'}</button></div>
              </section>
              <div className="temple-explore-list" aria-label="本关探索点">
                {level.hotspots.map((h, index) => (
                  <button key={h.id} aria-label={`探索：${h.label}`} onClick={() => scene3DRef.current?.goTo(h.id)}>
                    <span>{String(index + 1).padStart(2, "0")}</span>
                    {h.label}
                    {room.inspected.includes(h.id) && <Check size={12} />}
                  </button>
                ))}
              </div>
              <div className="temple-message" role="status">
                <span>
                  <Compass size={18} />
                </span>
                <p>{message}</p>
              </div>
            </div>
            <aside className="temple-sidebar">
              <div className="temple-traveler"><img src={asset('images/temple/items/traveler-portrait.png')} alt="旅人，身着蓝色披风与兜帽，携带探索背包"/><div><span>星渊旅人</span><b>寻找失落的回响</b><small>第 {level.id} 殿 · {sceneProgress.completed}/{sceneProgress.total} 装置已响应</small></div></div>
              <div className="temple-objective">
                <span className="temple-eyebrow">YOUR NEXT STEP</span>
                <h2>本关目标</h2>
                <p>{level.objective}</p>
                <div className="temple-objective-progress">
                  <span>
                    {room.solved ? (
                      <Check size={14} />
                    ) : (
                      <LockKeyhole size={14} />
                    )}
                    {room.solved ? "门的封印已解除" : "封印尚未解除"}
                  </span>
                  <b>
                    {room.inspected.length} / {level.hotspots.length} 探索点
                  </b>
                </div>
                <div className="temple-step-track">{level.sceneInteractions.map((step,index) => <button key={step.id} className={room.sceneSteps.includes(step.id)?'done':''} onClick={()=>scene3DRef.current?.goTo(step.hotspotId)}><span>{room.sceneSteps.includes(step.id)?<Check size={12}/>:index+1}</span><b>{step.label}</b></button>)}</div>
              </div>
              <div className="temple-inventory">
                <div className="temple-panel-heading">
                  <h2>
                    <img className="temple-bag-icon" src={asset('images/temple/items/backpack.png')} alt="探索背包" />
                    随身遗物
                  </h2>
                  <span>{inventory.length}</span>
                </div>
                {inventory.length ? (
                  <div className="temple-items">
                    {inventory.map((item) => (
                      <div key={item.id} className="temple-item">
                        <img className="temple-key-inventory" src={asset(`images/temple/items/${item.id}.png`)} alt={item.name} />
                        <span>{item.name}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="temple-empty-bag">
                    <img src={asset('images/temple/items/backpack.png')} alt="空的探索背包" />
                    <span>背包还是空的</span>
                    <small>走近场景中的物件，收取遗物。</small>
                  </div>
                )}
              </div>
              <button
                className="temple-journal-button"
                onClick={() => setOverlay({ kind: "journal" })}
              >
                <BookOpen size={19} />
                <span>
                  探索手记<small>{inspected.length} 条本关记录</small>
                </span>
                <ChevronRight size={17} />
              </button>
              <div className="temple-hint">
                <div>
                  <HelpCircle size={17} />
                  <h2>需要一点指引？</h2>
                </div>
                <p>
                  {room.hintsUsed
                    ? level.hints[
                        Math.min(room.hintsUsed, level.hints.length) - 1
                      ]
                    : "线索藏在你身边。先观察碑文、陈设和遗留的物品。"}
                </p>
                <button onClick={() => act({ type: "hint" })}>
                  {room.hintsUsed ? "再给一点提示" : "获取一条提示"}
                  <ArrowRight size={14} />
                </button>
              </div>
              <p className="temple-save-label">
                {saveError ? "进度暂未保存" : "进度自动保存在此浏览器"}
              </p>
              <div className="temple-music-strip">
                <Music2 size={15} />
                <span>{musicAudible ? "神庙的声音" : "音乐已静默"}<small>{music.state.title}</small></span>
                <button aria-label={musicAudible ? "静音背景音乐" : "开启背景音乐"} onClick={music.toggleMusic}>
                  {musicAudible ? <Volume2 size={16} /> : <VolumeX size={16} />}
                </button>
              </div>
              {music.state.error && <p className="temple-audio-note" role="status">{music.state.error}</p>}
            </aside>
          </div>
          <div className="temple-depth">
            <span>外庭</span>
            <div>
              {TEMPLE_LEVELS.map((l) => (
                <i
                  key={l.id}
                  className={`${l.id === level.id ? "current" : ""} ${l.id <= completed ? "passed" : ""}`}
                  title={l.title}
                />
              ))}
            </div>
            <span>星渊之心</span>
          </div>
        </main>
      )}
      {saveError && (
        <div className="temple-save-warning" role="alert">
          {saveError}
        </div>
      )}
      {overlay && (
        <TempleDialog
          title={
            overlay.kind === "object"
              ? selectedObject?.label || "观察"
              : overlay.kind === "mechanism"
                ? mechanism.title
                : overlay.kind === "map"
                  ? "神庙地图"
                  : overlay.kind === "journal"
                    ? "探索手记"
                    : overlay.kind === "inventory"
                      ? "随身背包"
                    : overlay.kind === "audio"
                      ? "神庙的声音"
                    : "旅途稍歇"
          }
          onClose={closeOverlay}
        >
          {overlay.kind === "object" && selectedObject && (
            <div className="temple-object-detail">
              <div className="temple-object-emblem">
                {selectedObject.item ? (
                  <img className="temple-key-art" src={asset(`images/temple/items/${selectedObject.item.id}.png`)} alt={selectedObject.item.name} />
                ) : (
                  <BookOpen size={40} strokeWidth={1} />
                )}
              </div>
              <p>{selectedObject.description}</p>
              {selectedObject.item && (
                <button
                  className="temple-button temple-primary"
                  disabled={room.collected.includes(selectedObject.item.id)}
                  onClick={() =>
                    act({ type: "collect", hotspotId: selectedObject.id })
                  }
                >
                  {room.collected.includes(selectedObject.item.id) ? (
                    <>
                      <Check size={17} />
                      已收入背包
                    </>
                  ) : (
                    <>
                      <Gem size={17} />
                      收集{selectedObject.item.name}
                    </>
                  )}
                </button>
              )}
              <div className="temple-physical-interactions">{level.sceneInteractions.filter(step=>step.hotspotId===selectedObject.id).map(step=>{
                const status=getSceneInteractionStatus(save,step.id);
                return <article key={step.id} className={status.completed?'completed':''}><span className="temple-eyebrow">场景装置</span><h3>{step.label}</h3><p>{step.description}</p><button className="temple-button temple-primary" disabled={status.completed} onClick={()=>act({type:'interact',interactionId:step.id})}>{status.completed?<Check size={16}/>:<Sparkles size={16}/>} {status.completed?'装置已响应':step.label}</button><small>{status.message}</small></article>;
              })}</div>
              <p className="temple-modal-feedback" role="status">
                {message}
              </p>
            </div>
          )}
          {overlay.kind === "mechanism" && (
            <div className="temple-puzzle">
              <div className={`temple-machine-visual ${room.solved?'activated':''}`} aria-hidden="true"><div className="machine-orbit"/><div className="machine-orbit inner"/><div className="machine-core"><Sparkles size={42}/></div>{room.mechanism.map((value,index)=><span key={index} className="machine-token" style={{'--angle':`${index*360/Math.max(room.mechanism.length,1)}deg`} as CSSProperties}>{glyphFor(value)}</span>)}</div>
              <p className="temple-puzzle-description">
                {mechanism.description}
              </p>
              {mechanism.kind === "key" ? (
                <div className="temple-keylock">
                  <img className="temple-lock-item" src={asset('images/temple/items/gate-key.png')} alt="门廊石钥" />
                  <span>遗物与锁孔之间，藏着第一道答案。</span>
                </div>
              ) : mechanism.kind === "sequence" ? (
                <>
                  <div className="temple-sequence" aria-label="已输入的顺序">
                    {Array.from({ length: mechanism.length || 4 }, (_, i) => (
                      <span
                        key={i}
                        className={room.mechanism[i] ? "filled" : ""}
                      >
                        {mechanism.options.find(
                          (o) => o.value === room.mechanism[i],
                        )?.label || <small>{i + 1}</small>}
                      </span>
                    ))}
                  </div>
                  <div className="temple-symbol-buttons">
                    {mechanism.controls.map((c) => (
                      <button
                        key={c.id}
                        onClick={() =>
                          act({ type: "operate", controlId: c.id })
                        }
                        disabled={room.solved}
                      >
                        <b className="temple-rune-glyph" aria-hidden="true">{glyphFor(c.id)}</b>
                        {c.label}
                      </button>
                    ))}
                  </div>
                </>
              ) : mechanism.kind === "toggle" ? (
                <div className="temple-light-grid">
                  {mechanism.controls.map((c) => (
                    <button
                      key={c.id}
                      className={room.mechanism.includes(c.id) ? "lit" : ""}
                      aria-label={c.label}
                      aria-pressed={room.mechanism.includes(c.id)}
                      onClick={() => act({ type: "operate", controlId: c.id })}
                      disabled={room.solved}
                    >
                      <b className="temple-rune-glyph" aria-hidden="true">{glyphFor(c.id)}</b>
                      <span>{c.label}</span>
                      <small>
                        {room.mechanism.includes(c.id) ? "亮" : "暗"}
                      </small>
                    </button>
                  ))}
                </div>
              ) : mechanism.kind === "selection" ? (
                <div className="temple-weight-grid">
                  {mechanism.controls.map((c) => (
                    <button
                      key={c.id}
                      className={
                        room.mechanism.includes(c.id) ? "selected" : ""
                      }
                      aria-pressed={room.mechanism.includes(c.id)}
                      onClick={() => act({ type: "operate", controlId: c.id })}
                      disabled={room.solved}
                    >
                      <img className="temple-lock-item" src={asset(`images/temple/items/${c.id}.png`)} alt="" />
                      <span>{c.label}</span>
                      <small>
                        {room.mechanism.includes(c.id) ? "已放入" : "放入天平"}
                      </small>
                    </button>
                  ))}
                </div>
              ) : (
                <div
                  className={`temple-dials ${mechanism.kind === "arrangement" ? "temple-fragments" : ""}`}
                >
                  {mechanism.controls.map((c, i) => (
                    <button
                      key={c.id}
                      onClick={() => act({ type: "operate", controlId: c.id })}
                      disabled={room.solved}
                    >
                      <span className="temple-dial-label">{c.label}</span>
                      <span className="temple-dial-disc">
                        <span aria-hidden="true">{glyphFor(room.mechanism[i])}</span>
                        <b>{controlValue(i)}</b>
                      </span>
                      <small>
                        <RotateCcw size={12} />
                        点击转动
                      </small>
                    </button>
                  ))}
                </div>
              )}
              <div className="temple-puzzle-footer">
                <button
                  className="temple-button temple-secondary"
                  onClick={() => act({ type: "clearMechanism" })}
                  disabled={room.solved}
                >
                  <RotateCcw size={15} />
                  重置机关
                </button>
                <button
                  className="temple-button temple-primary"
                  onClick={() => {
                    if (act({ type: "solve" }).ok) {
                      setOverlay(null);
                      sceneRef.current?.scrollIntoView({ block: "center", behavior: reducedMotion ? "instant" : "smooth" });
                    }
                  }}
                  disabled={room.solved}
                >
                  {room.solved ? (
                    <>
                      <Check size={16} />
                      封印已解除
                    </>
                  ) : (
                    <>
                      <Sparkles size={16} />
                      {mechanism.kind === "key" ? "使用遗物开锁" : "启动机关"}
                    </>
                  )}
                </button>
              </div>
              <p
                className={`temple-modal-feedback ${room.solved ? "success" : ""}`}
                role="status"
              >
                {message}
              </p>
              {room.solved && (
                <button
                  className="temple-button temple-door-cta"
                  onClick={() => {
                    setOverlay(null);
                    openDoor();
                  }}
                >
                  <DoorOpen size={18} />
                  {level.id === 10 ? "唤醒星渊之心" : "穿过下一道门"}
                  <ArrowRight size={16} />
                </button>
              )}
            </div>
          )}
          {overlay.kind === "inventory" && <div className="temple-inventory-modal">
            <div className="temple-backpack-intro"><img src={asset('images/temple/items/backpack.png')} alt="旅人的皮革探索背包"/><p>旅途中发现的遗物都收在这里。<br/>已收集 {inventory.length} 件遗物。</p></div>
            {inventory.length ? <div className="temple-items">{inventory.map(item => <article className="temple-item-detail" key={item.id}><img src={asset(`images/temple/items/${item.id}.png`)} alt={item.name}/><div><h3>{item.name}</h3><p>{item.description}</p></div></article>)}</div> : <p>走近神庙里的物件，观察并收取遗物。</p>}
          </div>}
          {overlay.kind === "journal" && (
            <div className="temple-journal">
              <p className="temple-dialog-intro">{level.story}</p>
              {inspected.length ? (
                inspected.map((h) => (
                  <article key={h.id}>
                    <span>已观察</span>
                    <h3>{h.label}</h3>
                    <p>{h.description}</p>
                  </article>
                ))
              ) : (
                <p>
                  手记尚未写下这一殿的故事。探索场景后，发现的线索会自动记录在这里。
                </p>
              )}
            </div>
          )}
          {overlay.kind === "map" && (
            <div className="temple-map">
              <p className="temple-dialog-intro">
                从苔痕外庭走到星渊之心。解开上一道门，才能进入下一殿。
              </p>
              {TEMPLE_LEVELS.map((l) => (
                <button
                  key={l.id}
                  className={l.id === level.id ? "active" : ""}
                  disabled={l.id > getUnlockedLevel(save)}
                  onClick={() => enter(l.id)}
                >
                  <span>{String(l.id).padStart(2, "0")}</span>
                  <div>
                    <b>{l.title}</b>
                    <small>{l.subtitle}</small>
                  </div>
                  {l.id <= completed ? (
                    <Check size={17} />
                  ) : l.id > getUnlockedLevel(save) ? (
                    <LockKeyhole size={17} />
                  ) : (
                    <ArrowRight size={17} />
                  )}
                </button>
              ))}
            </div>
          )}
          {overlay.kind === "pause" && (
            <div className="temple-pause">
              <div className="temple-visual-settings"><label>场景与特效品质<select value={quality} aria-label="场景与特效品质" onChange={e=>setQuality(e.target.value as VfxQuality)}><option value="low">流畅</option><option value="medium">均衡</option><option value="high">华丽</option></select></label><label className="temple-motion-option"><input type="checkbox" checked={reducedMotion} onChange={e=>setReducedMotion(e.target.checked)}/>减弱动态效果</label><small>第一人称：WASD行走，拖动场景或锁定鼠标环顾，E探索准星指向的物件。Esc释放鼠标，暂停菜单可暂歇旅程。触屏：左侧方向按钮行走，滑动场景环顾。下方探索点可引导你步行靠近物件。</small></div>
              <p>你的旅程已走过 {completed} 道门。进度会保存在当前浏览器。</p>
              <button
                className="temple-button temple-primary"
                onClick={closeOverlay}
              >
                继续探索
                <ArrowRight size={16} />
              </button>
              <button
                className="temple-button temple-secondary"
                onClick={() => {
                  act({ type: "resetLevel" });
                  closeOverlay();
                }}
              >
                重新探索本关
              </button>
              <button
                className="temple-button temple-secondary"
                onClick={() => {
                  setOverlay(null);
                  setStarted(false);
                }}
              >
                返回游戏标题
              </button>
              <a
                className="temple-button temple-secondary"
                href={import.meta.env.BASE_URL}
              >
                返回游戏大厅
              </a>
              {confirmReset ? (
                <div className="temple-reset-confirm">
                  <p>重新开始会清空本游戏的十关进度。</p>
                  <button
                    className="temple-button temple-danger"
                    onClick={() => {
                      act({ type: "resetAll" });
                      setConfirmReset(false);
                      setOverlay(null);
                      setStarted(false);
                    }}
                  >
                    确认重新开始
                  </button>
                  <button
                    className="temple-button temple-secondary"
                    onClick={() => setConfirmReset(false)}
                  >
                    保留进度
                  </button>
                </div>
              ) : (
                <button
                  className="temple-reset-link"
                  onClick={() => setConfirmReset(true)}
                >
                  清空进度，重新开始
                </button>
              )}
            </div>
          )}
          {overlay.kind === "audio" && (
            <div className="temple-audio-settings">
              <div className="temple-audio-now">
                <Music2 size={26} strokeWidth={1} />
                <div><span>当前场景配乐</span><h3>{music.state.title}</h3></div>
              </div>
              <p className="temple-audio-description">外庭的低语、地下水廊的回声，逐渐走向星渊。音乐会随探索阶段轻柔过渡。</p>
              <button className="temple-button temple-primary" onClick={music.toggleMusic}>
                {musicAudible ? <VolumeX size={16} /> : <Volume2 size={16} />}
                {musicAudible ? "静音背景音乐" : music.state.status === "error" || music.state.status === "blocked" ? "重试播放音乐" : "开启背景音乐"}
              </button>
              <label className="temple-audio-volume"><span>背景音乐音量 <b>{music.state.volume}%</b></span>
                <input type="range" min="0" max="100" step="1" value={music.state.volume} aria-label="背景音乐音量" onChange={e => music.setVolume(Number(e.target.value))} />
              </label>
              <p className="temple-audio-note" role="status">{music.state.error || music.warning || (music.state.status === "loading" ? "正在加载这段音乐…" : music.state.muted || music.state.volume === 0 ? "当前静音。声音偏好保存在此浏览器。" : musicAudible ? "正在播放。离开页面或暂停游戏时，音乐也会暂停。" : "点击开启音乐即可播放。")}</p>
              <details className="temple-music-credits"><summary>音乐鸣谢与授权</summary>
                {MUSIC_CREDITS.map(credit => <article key={credit.id}><span>{credit.phase}</span><a href={credit.source} target="_blank" rel="noreferrer">{credit.title}</a><p>{credit.author} · <a href={credit.licenseUrl} target="_blank" rel="noreferrer">{credit.license}</a></p></article>)}
                <p>三首作品均已重新编码并调整响度。感谢创作者允许分享这些声音。</p>
                <a href={asset("audio/temple/ATTRIBUTION.txt")} target="_blank" rel="noreferrer">查看完整来源与处理说明</a>
              </details>
            </div>
          )}
        </TempleDialog>
      )}
      {started && showEnding && complete && !overlay && (
        <TempleDialog
          title="星渊重新响起"
          onClose={() => {
            setShowEnding(false);
            setOverlay({ kind: "map" });
          }}
        >
          <div className="temple-ending">
            <div className="temple-ending-star">
              <Sparkles size={65} strokeWidth={1} />
            </div>
            <span className="temple-eyebrow">ALL TEN GATES ARE OPEN</span>
            <h2>你听见了，古庙的回响。</h2>
            <p>
              十道沉默的门终于敞开。星光穿过每一座殿堂，
              <br />
              那些遗落的故事，再一次被世界记起。
            </p>
            <div className="temple-ending-stat">
              <span>
                <b>10</b>道门已开启
              </span>
              <span>
                <b>10</b>段探索已完成
              </span>
            </div>
            <button
              className="temple-button temple-primary"
              onClick={() => {
                setShowEnding(false);
                setOverlay({ kind: "map" });
              }}
            >
              重访神庙
              <Map size={17} />
            </button>
            <a href={import.meta.env.BASE_URL} className="temple-back">
              返回 NOCTIS 游戏大厅
              <ArrowRight size={14} />
            </a>
          </div>
        </TempleDialog>
      )}
    </div>
  );
}

function glyphFor(value: string) {
  const glyphs: Record<string,string> = {dawn:'◇',feather:'≋',star:'✦',moon:'☾',sun:'☼',river:'≈',mountain:'△',north:'↑',east:'→',south:'↓',west:'←',empty:'○',tree:'♧',rain:'⋮',door:'Π',silence:'◌',stone:'⬡'};
  return glyphs[value] || (/star/.test(value)?'✦':/moon/.test(value)?'☾':/water|rain|river/.test(value)?'≈':/tree|root/.test(value)?'♧':/door|gate|key/.test(value)?'Π':/light|core/.test(value)?'◈':'⬡');
}

function OrbitMark() {
  return (
    <>
      <span />
      <i />
      <b />
    </>
  );
}
