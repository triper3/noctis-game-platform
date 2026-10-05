import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import {
  ArrowUpRight,
  Bookmark,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  Download,
  ExternalLink,
  Gamepad2,
  Grid2X2,
  Heart,
  Layers3,
  Menu,
  Orbit,
  Pencil,
  Plus,
  Search,
  Settings2,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  DEFAULT_GAMES,
  GENRES,
  STATUSES,
  THEMES,
  exportCatalog,
  loadCatalog,
  parseCatalog,
  readFavoritesState,
  saveCatalog,
  saveFavorites,
  validateGame,
} from "./catalog";
import type { GameSlot } from "./catalog";

type View = "discover" | "library" | "favorites" | "upcoming" | "manage";
const art = `${import.meta.env.BASE_URL}images/noctis-portal.png`;
const statusLabel = (status: GameSlot["status"]) =>
  STATUSES.find((s) => s.value === status)?.label;
const viewNames: Record<View, string> = {
  discover: "发现",
  library: "游戏库",
  favorites: "我的收藏",
  upcoming: "即将到来",
  manage: "管理槽位",
};
const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "操作未完成，请重试。";

function Modal({
  title,
  children,
  onClose,
  wide = false,
  notice,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
  notice?: string;
}) {
  const headingId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const node = dialog.current!;
    node.showModal();
    node.querySelector<HTMLInputElement>("form input")?.focus();
    document.body.style.overflow = "hidden";
    return () => {
      node.close();
      document.body.style.overflow = "";
      previous?.focus();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby={headingId}
      className={`modal ${wide ? "wide" : ""}`}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-inner">
        <div className="modal-heading">
          <h2 id={headingId}>{title}</h2>
          <button
            className="icon-button"
            aria-label="关闭弹窗"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>
        {children}
        {notice && (
          <p className="dialog-notice" role="status">
            {notice}
          </p>
        )}
      </div>
    </dialog>
  );
}

function Cover({
  game,
  className = "",
}: {
  game: GameSlot;
  className?: string;
}) {
  return (
    <img
      className={`cover ${game.cover ? "original-art" : `theme-${game.theme}`} ${className}`}
      src={game.cover || art}
      alt=""
      onError={(e) => {
        if (e.currentTarget.getAttribute("src") !== art)
          e.currentTarget.src = art;
      }}
    />
  );
}

function Editor({
  initial,
  onSave,
  onClose,
}: {
  initial: GameSlot | null;
  onSave: (game: GameSlot) => string | undefined;
  onClose: () => void;
}) {
  const [game, setGame] = useState<GameSlot>(
    initial ?? {
      id: crypto.randomUUID(),
      title: "",
      subtitle: "",
      description: "",
      genre: "探索冒险",
      status: "planned",
      theme: "violet",
      cover: "",
      launchUrl: "",
      featured: false,
    },
  );
  const [error, setError] = useState("");
  const update = (key: keyof GameSlot, value: string | boolean) =>
    setGame((current) => ({ ...current, [key]: value }));
  function submit(e: FormEvent) {
    e.preventDefault();
    const checked = validateGame(game);
    if (!checked.game) return setError(checked.error || "请检查填写内容。");
    const problem = onSave(checked.game);
    if (problem) setError(problem);
  }
  return (
    <Modal
      title={initial ? "编辑游戏槽位" : "为新游戏留个位置"}
      onClose={onClose}
      wide
    >
      <p className="modal-intro">先记下灵感，游戏准备好后再添加启动地址。</p>
      <form onSubmit={submit} className="editor-form">
        <div className="form-row">
          <label>
            游戏名称 <span>*</span>
            <input
              autoFocus
              value={game.title}
              required
              maxLength={60}
              placeholder="给新世界起个名字"
              onChange={(e) => update("title", e.target.value)}
            />
          </label>
          <label>
            副标题
            <input
              value={game.subtitle}
              maxLength={80}
              placeholder="一句话，描述它的气质"
              onChange={(e) => update("subtitle", e.target.value)}
            />
          </label>
        </div>
        <label>
          游戏简介
          <textarea
            rows={3}
            value={game.description}
            maxLength={500}
            placeholder="写下游戏的想法或开发计划…"
            onChange={(e) => update("description", e.target.value)}
          />
        </label>
        <div className="form-row">
          <label>
            游戏类型
            <select
              value={game.genre}
              onChange={(e) => update("genre", e.target.value)}
            >
              {GENRES.map((genre) => (
                <option key={genre}>{genre}</option>
              ))}
            </select>
          </label>
          <label>
            开发状态
            <select
              value={game.status}
              onChange={(e) => update("status", e.target.value)}
            >
              {STATUSES.map((status) => (
                <option key={status.value} value={status.value}>
                  {status.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          启动地址 {game.status === "ready" && <span>*</span>}
          <input
            value={game.launchUrl}
            required={game.status === "ready"}
            maxLength={2048}
            placeholder="https://… 或 games/你的游戏/index.html"
            onChange={(e) => update("launchUrl", e.target.value)}
          />
          <small>游戏可游玩时启用；支持网页游戏链接和项目内的游戏路径。</small>
        </label>
        <div className="form-row">
          <label>
            封面地址
            <input
              value={game.cover}
              maxLength={2048}
              placeholder="留空使用夜航主题封面"
              onChange={(e) => update("cover", e.target.value)}
            />
          </label>
          <label>
            主题色
            <select
              value={game.theme}
              onChange={(e) => update("theme", e.target.value)}
            >
              {THEMES.map((theme) => (
                <option key={theme.value} value={theme.value}>
                  {theme.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="check-label">
          <input
            type="checkbox"
            checked={game.featured}
            onChange={(e) => update("featured", e.target.checked)}
          />
          在首页精选中展示
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="form-footer">
          <span>保存于当前浏览器，可导出备份</span>
          <div>
            <button type="button" className="button ghost" onClick={onClose}>
              取消
            </button>
            <button className="button primary" type="submit">
              <Check size={17} />
              保存槽位
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

export default function App() {
  const [games, setGames] = useState<GameSlot[]>(DEFAULT_GAMES);
  const [loaded, setLoaded] = useState(false);
  const [favoriteState] = useState(readFavoritesState);
  const [favorites, setFavorites] = useState<string[]>(favoriteState.ids);
  const [view, setView] = useState<View>("discover");
  const [query, setQuery] = useState("");
  const [genre, setGenre] = useState("全部游戏");
  const [sort, setSort] = useState("default");
  const [activeHero, setActiveHero] = useState(0);
  const [editor, setEditor] = useState<GameSlot | null | undefined>(undefined);
  const [detail, setDetail] = useState<GameSlot | null>(null);
  const [mobileNav, setMobileNav] = useState(false);
  const [toast, setToast] = useState("");
  const [warning, setWarning] = useState("");
  const [confirmImport, setConfirmImport] = useState<GameSlot[] | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<GameSlot | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const library = useRef<HTMLElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let alive = true;
    loadCatalog()
      .then((result) => {
        if (alive) {
          setGames(result.games);
          setWarning(result.warning || "");
          setLoaded(true);
        }
      })
      .catch((error) => {
        if (alive) {
          setWarning(errorMessage(error));
          setLoaded(true);
        }
      });
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timeout = setTimeout(() => setToast(""), 4500);
    return () => clearTimeout(timeout);
  }, [toast]);
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        search.current?.focus();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);
  const featured = games.filter((g) => g.featured);
  const slides = featured.length ? featured : games.slice(0, 3);
  const hero = slides[activeHero % Math.max(slides.length, 1)];
  const readyCount = games.filter((game) => game.status === "ready").length;
  const favoriteCount = games.filter((game) =>
    favorites.includes(game.id),
  ).length;
  const filtered = games.filter(
    (game) =>
      (view !== "favorites" || favorites.includes(game.id)) &&
      (view !== "upcoming" || game.status !== "ready") &&
      (genre === "全部游戏" || game.genre === genre) &&
      `${game.title} ${game.subtitle} ${game.description}`
        .toLowerCase()
        .includes(query.toLowerCase().trim()),
  );
  if (sort === "name")
    filtered.sort((a, b) => a.title.localeCompare(b.title, "zh-CN"));
  if (sort === "ready")
    filtered.sort(
      (a, b) => Number(b.status === "ready") - Number(a.status === "ready"),
    );

  function go(next: View) {
    setView(next);
    setGenre("全部游戏");
    setQuery("");
    setMobileNav(false);
  }
  function persist(next: GameSlot[]) {
    saveCatalog(next);
    setGames(next);
    setWarning("");
  }
  function saveGame(game: GameSlot) {
    if (!loaded) return "游戏库还在加载，请稍后保存。";
    try {
      const exists = games.some((item) => item.id === game.id);
      persist(
        exists
          ? games.map((item) => (item.id === game.id ? game : item))
          : [...games, game],
      );
      setEditor(undefined);
      setToast(exists ? "槽位已更新" : "新槽位已加入游戏库");
      return undefined;
    } catch (error) {
      return errorMessage(error);
    }
  }
  function toggleFavorite(id: string) {
    try {
      const next = favorites.includes(id)
        ? favorites.filter((value) => value !== id)
        : [...favorites, id];
      saveFavorites(next);
      setFavorites(next);
    } catch (error) {
      setToast(errorMessage(error));
    }
  }
  function download() {
    try {
      const blob = new Blob([exportCatalog(games)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "noctis-games.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setToast("游戏库配置已导出");
    } catch (error) {
      setToast(errorMessage(error));
    }
  }
  async function importFile(file?: File) {
    if (!file) return;
    try {
      if (file.size > 8 * 1024 * 1024) throw new Error("配置文件请小于 8 MB。");
      setConfirmImport(parseCatalog(await file.text()));
    } catch (error) {
      setToast(errorMessage(error));
    } finally {
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  const navItems = [
    { value: "discover" as const, label: "发现", icon: Compass },
    { value: "library" as const, label: "游戏库", icon: Grid2X2 },
    { value: "favorites" as const, label: "我的收藏", icon: Bookmark },
    { value: "upcoming" as const, label: "即将到来", icon: Orbit },
  ];

  return (
    <div className="app-shell">
      <a className="skip-link" href="#game-library">
        跳转到游戏库
      </a>
      {mobileNav && (
        <button
          className="nav-scrim"
          aria-label="关闭导航"
          onClick={() => setMobileNav(false)}
        />
      )}
      <aside className={`sidebar ${mobileNav ? "open" : ""}`}>
        <button
          className="brand"
          onClick={() => go("discover")}
          aria-label="NOCTIS 夜航首页"
        >
          <span className="brand-symbol">
            N<span />
          </span>
          <span>
            NOCTIS<small>夜 航 · 游 戏 空 间</small>
          </span>
        </button>
        <div className="nav-label">探索你的世界</div>
        <nav aria-label="主导航">
          {navItems.map((item) => (
            <button
              key={item.value}
              className={`nav-item ${view === item.value ? "active" : ""}`}
              aria-current={view === item.value ? "page" : undefined}
              onClick={() => go(item.value)}
            >
              <item.icon size={19} />
              <span>{item.label}</span>
              {item.value === "favorites" && favoriteCount > 0 && (
                <small>{favoriteCount}</small>
              )}
              {item.value === "upcoming" && (
                <span className="nav-count">{games.length - readyCount}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="studio-note">
            <span className="tiny-label">A SPACE FOR WHAT'S NEXT</span>
            <div className="orbital-icon">
              <Orbit size={36} strokeWidth={1} />
            </div>
            <h3>下一个世界，由你开启。</h3>
            <p>
              把灵感留在这里，
              <br />
              等待它成为一场冒险。
            </p>
            <button onClick={() => setEditor(null)} disabled={!loaded}>
              <Plus size={15} />
              添加游戏槽位
            </button>
          </div>
          <button
            className={`nav-item manage-nav ${view === "manage" ? "active" : ""}`}
            onClick={() => go("manage")}
          >
            <Settings2 size={18} />
            <span>管理游戏库</span>
          </button>
          <div className="sidebar-signature">
            <span className="avatar">N</span>
            <div>
              我的游戏空间<small>PERSONAL COLLECTION</small>
            </div>
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumbs">
            <button
              className="icon-button mobile-menu"
              aria-label="打开导航"
              onClick={() => setMobileNav(true)}
            >
              <Menu size={21} />
            </button>
            <span>游戏空间</span>
            <ChevronRight size={13} />
            <strong>{viewNames[view]}</strong>
          </div>
          <div className="top-actions">
            <label className="search-box">
              <Search size={17} />
              <input
                ref={search}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索游戏、发现新世界"
                aria-label="搜索游戏"
              />
              {query ? (
                <button aria-label="清空搜索" onClick={() => setQuery("")}>
                  <X size={14} />
                </button>
              ) : (
                <kbd>Ctrl K</kbd>
              )}
            </label>
            <span className="top-divider" />
            <span className="profile-avatar" aria-label="个人游戏空间">
              N
            </span>
          </div>
        </header>
        <main>
          {(warning || favoriteState.warning) && (
            <div className="warning" role="alert">
              {[warning, favoriteState.warning].filter(Boolean).join(" ")}
            </div>
          )}
          {view === "discover" && !query && (
            <>
              <div className="page-heading">
                <div>
                  <div className="eyebrow">YOUR NEXT ADVENTURE STARTS HERE</div>
                  <h1>
                    在此启程，探索未至之境<span>。</span>
                  </h1>
                </div>
                <span className="edition">
                  THE NOCTIS COLLECTION <span> / 01</span>
                </span>
              </div>
              <section
                className={`hero theme-panel-${hero?.theme || "violet"}`}
                aria-label="精选游戏"
              >
                {hero ? (
                  <Cover game={hero} className="hero-image" />
                ) : (
                  <img className="cover hero-image" src={art} alt="" />
                )}
                <div className="hero-shade" />
                <div className="hero-content">
                  <div className="hero-tag">
                    <Sparkles size={14} />
                    {hero ? "精选世界" : "全新起点"}
                    <span />
                    {hero ? statusLabel(hero.status) : "等待你的创作"}
                  </div>
                  <div className="hero-kicker">
                    {hero?.subtitle || "A NEW WORLD AWAITS"}
                  </div>
                  <h2>{hero?.title || "你的下一个世界"}</h2>
                  <p>
                    {hero?.description ||
                      "添加第一个游戏槽位，让下一场冒险从这里开始。"}
                  </p>
                  <div className="hero-buttons">
                    <button
                      className="button primary"
                      disabled={!loaded}
                      onClick={() => (hero ? setDetail(hero) : setEditor(null))}
                    >
                      {hero?.status === "ready" ? (
                        <Gamepad2 size={18} />
                      ) : (
                        <Orbit size={18} />
                      )}
                      {hero ? "探索这个世界" : "添加第一个槽位"}
                    </button>
                    {hero && (
                      <button
                        className={`button hero-favorite ${favorites.includes(hero.id) ? "selected" : ""}`}
                        onClick={() => toggleFavorite(hero.id)}
                      >
                        <Bookmark
                          size={18}
                          fill={
                            favorites.includes(hero.id)
                              ? "currentColor"
                              : "none"
                          }
                        />
                        {favorites.includes(hero.id)
                          ? "已加入收藏"
                          : "加入收藏"}
                      </button>
                    )}
                  </div>
                </div>
                <div className="hero-bottom">
                  <span className="hero-caption">
                    IMAGINATION HAS NO BOUNDARIES
                  </span>
                  <div className="hero-pagination">
                    <span>
                      {String(
                        slides.length ? (activeHero % slides.length) + 1 : 0,
                      ).padStart(2, "0")}
                      <small> / {String(slides.length).padStart(2, "0")}</small>
                    </span>
                    {slides.length > 1 && (
                      <>
                        <button
                          aria-label="上一款精选游戏"
                          onClick={() =>
                            setActiveHero(
                              (value) =>
                                (value - 1 + slides.length) % slides.length,
                            )
                          }
                        >
                          <ChevronLeft size={18} />
                        </button>
                        <button
                          aria-label="下一款精选游戏"
                          onClick={() => setActiveHero((value) => value + 1)}
                        >
                          <ChevronRight size={18} />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </section>
              <div className="collection-strip">
                <div>
                  <span className="strip-icon">
                    <Layers3 size={19} />
                  </span>
                  <span>
                    一个空间，无限可能
                    <small>每一场值得期待的冒险，都有自己的位置。</small>
                  </span>
                </div>
                <div className="collection-numbers">
                  <span>
                    <b>{String(games.length).padStart(2, "0")}</b>游戏槽位
                  </span>
                  <i />
                  <span>
                    <b>{String(readyCount).padStart(2, "0")}</b>可游玩
                  </span>
                  <button
                    className="text-button"
                    onClick={() => {
                      go("manage");
                      library.current?.scrollIntoView({ behavior: "smooth" });
                    }}
                  >
                    管理游戏库 <Settings2 size={15} />
                  </button>
                </div>
              </div>
            </>
          )}
          <section className="library-section" ref={library} id="game-library">
            <div className="section-heading">
              <div>
                <div className="eyebrow">
                  {view === "favorites"
                    ? "SAVED FOR YOUR NEXT ESCAPE"
                    : view === "manage"
                      ? "MAKE ROOM FOR NEW WORLDS"
                      : "CURATED WORLDS"}
                </div>
                <h2>
                  {view === "discover" ? "探索游戏库" : viewNames[view]}
                  <span className="count-badge">{filtered.length}</span>
                </h2>
              </div>
              <button
                className="button subtle"
                onClick={() => setEditor(null)}
                disabled={!loaded}
              >
                <Plus size={17} />
                添加槽位
              </button>
            </div>
            {view === "manage" && (
              <div className="management-bar">
                <div>
                  <h3>给未来的游戏，预留一个位置</h3>
                  <p>
                    这里的编辑保存在当前浏览器。导出配置可备份，也可用于更新项目的默认游戏库。
                  </p>
                </div>
                <div className="management-actions">
                  <button
                    className="button ghost"
                    onClick={download}
                    disabled={!loaded}
                  >
                    <Download size={16} />
                    导出配置
                  </button>
                  <button
                    className="button ghost"
                    onClick={() => fileInput.current?.click()}
                    disabled={!loaded}
                  >
                    <Upload size={16} />
                    导入配置
                  </button>
                </div>
              </div>
            )}
            <div className="filter-bar">
              <div className="genre-tabs" aria-label="游戏分类">
                {["全部游戏", ...GENRES].map((value) => (
                  <button
                    key={value}
                    className={genre === value ? "active" : ""}
                    aria-pressed={genre === value}
                    onClick={() => setGenre(value)}
                  >
                    {value}
                  </button>
                ))}
              </div>
              <label className="sort-select">
                <span className="sr-only">游戏排序</span>
                <select value={sort} onChange={(e) => setSort(e.target.value)}>
                  <option value="default">默认排序</option>
                  <option value="name">名称排序</option>
                  <option value="ready">可游玩优先</option>
                </select>
                <ChevronDown size={14} />
              </label>
            </div>
            {!loaded ? (
              <div className="empty-state">
                <Orbit className="loading-icon" size={28} />
                <h3>正在打开游戏空间…</h3>
              </div>
            ) : (
              <div className="game-grid">
                {filtered.map((game, index) => (
                  <article
                    className="game-card"
                    key={game.id}
                    style={{ animationDelay: `${index * 55}ms` }}
                  >
                    <button
                      className="card-art"
                      onClick={() => setDetail(game)}
                      aria-label={`查看 ${game.title}`}
                    >
                      <Cover game={game} />
                      <span className={`status-badge ${game.status}`}>
                        <span />
                        {statusLabel(game.status)}
                      </span>
                      <span className="art-caption">
                        {game.subtitle || "A NEW WORLD AWAITS"}
                      </span>
                      <span className="card-explore">
                        <ArrowUpRight size={21} />
                      </span>
                    </button>
                    <div className="card-information">
                      <div className="card-title-row">
                        <button
                          className="title-button"
                          aria-label={`查看 ${game.title}详情`}
                          onClick={() => setDetail(game)}
                        >
                          <h3>{game.title}</h3>
                        </button>
                        <button
                          className={`icon-button favorite-button ${favorites.includes(game.id) ? "selected" : ""}`}
                          aria-label={`${favorites.includes(game.id) ? "取消收藏" : "收藏"} ${game.title}`}
                          aria-pressed={favorites.includes(game.id)}
                          onClick={() => toggleFavorite(game.id)}
                        >
                          <Heart
                            size={18}
                            fill={
                              favorites.includes(game.id)
                                ? "currentColor"
                                : "none"
                            }
                          />
                        </button>
                      </div>
                      <div className="card-meta">
                        <span>{game.genre}</span>
                        <span>
                          {game.status === "ready" ? "即刻出发" : "敬请期待"}{" "}
                          <span className="small-line" />
                        </span>
                      </div>
                      {view === "manage" && (
                        <div className="card-admin">
                          <button onClick={() => setEditor(game)}>
                            <Pencil size={14} />
                            编辑槽位
                          </button>
                          <button
                            aria-label={`删除 ${game.title}`}
                            onClick={() => setDeleteTarget(game)}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                ))}
                {(view === "discover" ||
                  view === "library" ||
                  view === "manage") &&
                  !query &&
                  genre === "全部游戏" && (
                    <button
                      className="add-slot-card"
                      onClick={() => setEditor(null)}
                    >
                      <span className="plus-orbit">
                        <Plus size={26} strokeWidth={1.4} />
                      </span>
                      <h3>下一场冒险</h3>
                      <p>
                        为新的游戏，
                        <br />
                        留一个充满可能的位置。
                      </p>
                      <span className="add-slot-label">
                        添加游戏槽位 <Plus size={14} />
                      </span>
                      <span className="slot-corner">
                        SLOT {String(games.length + 1).padStart(2, "0")}
                      </span>
                    </button>
                  )}
              </div>
            )}
            {loaded &&
              filtered.length === 0 &&
              (query ||
                genre !== "全部游戏" ||
                view === "favorites" ||
                view === "upcoming") && (
                <div className="empty-state">
                  {view === "favorites" ? (
                    <Bookmark size={30} />
                  ) : (
                    <Search size={30} />
                  )}
                  <h3>
                    {view === "favorites" && !query && genre === "全部游戏"
                      ? "把期待的世界，收藏在这里"
                      : "暂时没有匹配的游戏"}
                  </h3>
                  <p>
                    {view === "favorites" && !query && genre === "全部游戏"
                      ? "点击游戏卡片上的爱心，下次就能轻松找到。"
                      : "试试其他关键词或分类，新的冒险正在路上。"}
                  </p>
                  <button
                    className="button ghost"
                    onClick={() => {
                      setQuery("");
                      setGenre("全部游戏");
                      if (view === "favorites" || view === "upcoming")
                        go("library");
                    }}
                  >
                    浏览全部游戏
                  </button>
                </div>
              )}
          </section>
          <footer>
            <span className="footer-brand">
              NOCTIS<span>夜航</span>
            </span>
            <p>好故事，值得等待。好游戏，也一样。</p>
            <span className="footer-end">
              CRAFTED FOR PLAY <span>✦</span>
            </span>
          </footer>
        </main>
      </div>
      <input
        ref={fileInput}
        className="sr-only"
        tabIndex={-1}
        type="file"
        accept=".json,application/json"
        aria-label="导入游戏库配置"
        onChange={(e) => importFile(e.target.files?.[0])}
      />
      {toast && (
        <div className="toast" role="status">
          <span>{toast}</span>
          <button aria-label="关闭提示" onClick={() => setToast("")}>
            <X size={15} />
          </button>
        </div>
      )}
      {editor !== undefined && (
        <Editor
          initial={editor}
          onSave={saveGame}
          onClose={() => setEditor(undefined)}
        />
      )}
      {detail && (
        <Modal notice={toast} title="游戏详情" onClose={() => setDetail(null)}>
          <div className="detail-cover">
            <Cover game={detail} />
            <span className={`status-badge ${detail.status}`}>
              {statusLabel(detail.status)}
            </span>
          </div>
          <div className="detail-content">
            <span className="eyebrow">
              {detail.subtitle || "A NEW WORLD AWAITS"}
            </span>
            <h2>{detail.title}</h2>
            <span className="detail-genre">{detail.genre}</span>
            <p>{detail.description || "这个世界的故事，正等待被写下。"}</p>
            {detail.status !== "ready" && (
              <div className="detail-note">
                <Orbit size={18} />
                <span>
                  {detail.status === "development"
                    ? "游戏正在开发中，暂未开放游玩。"
                    : "这是为未来游戏预留的槽位，尚未开始开发。"}
                </span>
              </div>
            )}
            <div className="detail-actions">
              {(detail.status === "ready" || detail.id === "forest-letters") && detail.launchUrl ? (
                <a
                  href={detail.launchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="button primary"
                >
                  <Gamepad2 size={18} />
                  {detail.id === "forest-letters" ? "查看 Windows 游戏" : "开始游戏"}
                  <ExternalLink size={14} />
                </a>
              ) : (
                <button
                  className="button primary"
                  onClick={() => toggleFavorite(detail.id)}
                >
                  <Bookmark size={17} />
                  {favorites.includes(detail.id)
                    ? "已收藏 · 取消收藏"
                    : "收藏这份期待"}
                </button>
              )}
              <button
                className="button ghost"
                onClick={() => {
                  const target = detail;
                  setDetail(null);
                  setEditor(target);
                }}
              >
                <Pencil size={16} />
                编辑槽位
              </button>
            </div>
          </div>
        </Modal>
      )}
      {deleteTarget && (
        <Modal
          notice={toast}
          title="删除这个槽位？"
          onClose={() => setDeleteTarget(null)}
        >
          <p className="confirm-copy">
            “{deleteTarget.title}
            ”将从当前浏览器的游戏库移除。你可以先导出配置留作备份。
          </p>
          <div className="confirm-actions">
            <button
              className="button ghost"
              onClick={() => setDeleteTarget(null)}
            >
              保留槽位
            </button>
            <button
              className="button danger"
              onClick={() => {
                try {
                  persist(games.filter((game) => game.id !== deleteTarget.id));
                  setDeleteTarget(null);
                  setToast("槽位已删除");
                } catch (error) {
                  setToast(errorMessage(error));
                }
              }}
            >
              删除槽位
            </button>
          </div>
        </Modal>
      )}
      {confirmImport && (
        <Modal
          notice={toast}
          title="替换当前游戏库？"
          onClose={() => setConfirmImport(null)}
        >
          <p className="confirm-copy">
            导入文件包含 {confirmImport.length} 个槽位，将替换当前浏览器中的{" "}
            {games.length} 个槽位。建议先导出当前配置。
          </p>
          <div className="confirm-actions">
            <button className="button ghost" onClick={download}>
              先导出备份
            </button>
            <button
              className="button primary"
              onClick={() => {
                try {
                  persist(confirmImport);
                  setConfirmImport(null);
                  setToast("游戏库已导入");
                } catch (error) {
                  setToast(errorMessage(error));
                }
              }}
            >
              确认替换
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
