export const GENRES = [
  "探索冒险",
  "休闲治愈",
  "策略模拟",
  "动作挑战",
  "其他",
] as const;
export type Genre = (typeof GENRES)[number];
export type GameStatus = "planned" | "development" | "ready";
export type GameTheme = "violet" | "amber" | "emerald" | "blue";

export interface GameSlot {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  genre: Genre;
  status: GameStatus;
  theme: GameTheme;
  cover: string;
  launchUrl: string;
  featured: boolean;
}

export const STATUSES: { value: GameStatus; label: string }[] = [
  { value: "planned", label: "规划中" },
  { value: "development", label: "开发中" },
  { value: "ready", label: "可游玩" },
];

export const THEMES: { value: GameTheme; label: string }[] = [
  { value: "violet", label: "星河紫" },
  { value: "amber", label: "落日金" },
  { value: "emerald", label: "森林绿" },
  { value: "blue", label: "深海蓝" },
];

export const DEFAULT_GAMES: GameSlot[] = [
  {
    id: "stellar-echo",
    title: "星渊回响",
    subtitle: "INTO THE UNKNOWN",
    description:
      "走入异世界古庙，穿过十道被遗忘的门。探索场景、收集遗物，破解符文、镜光与星盘机关，听见星渊最深处的回响。",
    genre: "探索冒险",
    status: "ready",
    theme: "violet",
    cover: "images/covers/stellar-echo.webp",
    launchUrl: "./#/play/stellar-echo",
    featured: true,
  },
  {
    id: "forest-letters",
    title: "林间来信",
    subtitle: "LET THE WORLD SLOW DOWN",
    description:
      "在升级地图上查看方向、道路和地点，走进开放丘陵桃源，听按场景变化的实录交互声。v0.7 保留六位居民、小屋日常、四季森林、伙伴对白与来信。Windows 第一人称独立游戏。",
    genre: "休闲治愈",
    status: "ready",
    theme: "emerald",
    cover: "images/covers/forest-letters.webp",
    launchUrl: "./#/games/forest-letters",
    featured: false,
  },
  {
    id: "frontier-era",
    title: "边境纪元",
    subtitle: "BUILD YOUR OWN WORLD",
    description:
      "从一座营地出发，在四阵营与三个AI之间经营边境。建设聚落、调度生产、研究科技，也能用地图与规则创作台构筑自己的世界。Windows 策略游戏，精修聚落预览版。",
    genre: "策略模拟",
    status: "ready",
    theme: "amber",
    cover: "images/frontier/settlement-cover.webp",
    launchUrl: "./#/games/frontier-era",
    featured: false,
  },
];

const CATALOG_KEY = "noctis.catalog.v1";
const FAVORITES_KEY = "noctis.favorites.v1";
const FAVORITES_RECOVERY_KEY = "noctis.favorites.v1.recovery";
const MAX_GAMES = 1000;
const MAX_JSON_BYTES = 8 * 1024 * 1024;
const ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;
const GAME_FIELDS = new Set([
  "id",
  "title",
  "subtitle",
  "description",
  "genre",
  "status",
  "theme",
  "cover",
  "launchUrl",
  "featured",
]);

// Upgrade only byte-for-byte equivalent old built-ins; user edits and added slots stay intact.
export function upgradeBundledCatalog(games: GameSlot[]): { games: GameSlot[]; updated: number } {
  const originalDescriptions = [
    "为未来的探索冒险游戏预留的作品位。这里将承载下一段旅程，具体内容与上线时间待定。",
    "为未来的休闲治愈游戏预留的作品位。暂未提供游戏内容，等待一个适合慢慢展开的故事。",
    "为未来的策略模拟游戏预留的作品位。玩法与制作计划尚待确定，目前不可游玩。",
  ];
  const legacy = DEFAULT_GAMES.map((entry, index) => ({
    ...entry,
    status: "planned" as const,
    cover: "",
    launchUrl: "",
    description: originalDescriptions[index],
  }));
  const previousForest = { ...legacy[1], cover: "images/covers/forest-letters.webp" };
  const previousFrontier = { ...legacy[2], cover: "images/covers/frontier-era.webp" };
  const forest01 = { ...DEFAULT_GAMES[1], description: "走进六百米森林，以第一人称认识旅行家、渔夫和林间小动物。拆开不必急着回复的信，听风、看水，让风景随来信轻轻改变。Windows 独立游戏。" };
  const forest02 = { ...DEFAULT_GAMES[1], description: "走进六百米森林，认识伙伴与林间小动物。v0.2 可坐下交谈、沿溪涉水、驾驶快艇穿过湖面，在昼夜与天气变化中拆开来信。Windows 第一人称独立游戏。" };
  const forest03 = { ...DEFAULT_GAMES[1], description: "在四季森林中认识伙伴与小动物。v0.3 增添专属小屋与生活日程、金色麦田、水车和星夜，保留来信、湖岸与快艇。Windows 第一人称独立游戏。" };
  const forest04 = { ...DEFAULT_GAMES[1], description: "在四季森林中认识伙伴与小动物。v0.4 加入伙伴中文配音、真实动物声音和启动器内检查更新，延续小屋日常、麦田水车、来信与湖岸。Windows 第一人称独立游戏。" };
  const forest05 = { ...DEFAULT_GAMES[1], description: "在四季森林中认识伙伴与小动物。v0.5 带来71段情感对白，修复调时后的人物行走与曝光缓存，延续小屋日常、自然声、来信与湖岸。Windows 第一人称独立游戏。" };
  const forest06 = { ...DEFAULT_GAMES[1], description: "走进常春山谷，认识六位新邻居，体验门灯与小屋日常。v0.6 加入DLSS超分辨率和均衡性能档，保留四季森林、伙伴对白、来信与湖岸。Windows 第一人称独立游戏。" };
  let updated = 0;
  return { games: games.map(entry => {
    const index = legacy.findIndex(old => old.id === entry.id);
    if (index < 0) return entry;
    const originals = index === 1 ? [legacy[index], previousForest, forest01, forest02, forest03, forest04, forest05, forest06] : index === 2 ? [legacy[index], previousFrontier] : [legacy[index]];
    if (!originals.some(old => Object.keys(old).every(key => entry[key as keyof GameSlot] === old[key as keyof GameSlot]))) return entry;
    updated++;
    return { ...DEFAULT_GAMES[index] };
  }), updated };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fail(message: string): never {
  throw new Error(message);
}

function textField(
  value: unknown,
  label: string,
  max: number,
  required = false,
): string {
  if (typeof value !== "string") fail(`${label}必须是文字。`);
  const result = value.trim();
  if (required && result.length === 0) fail(`请填写${label}。`);
  if (result.length > max) fail(`${label}不能超过 ${max} 个字符。`);
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(result)) {
    fail(`${label}包含不支持的控制字符。`);
  }
  return result;
}

function safeUrl(value: unknown, label: string): string {
  const result = textField(value, label, 2048);
  if (!result) return "";
  if (/\s|\\/.test(result))
    fail(`${label}不能包含空白或反斜杠；路径中的空格请写为 %20。`);
  if (result.startsWith("//"))
    fail(`${label}不能使用以 // 开头的地址，请填写完整的 https:// 地址。`);
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(result);
  if (scheme) {
    if (!/^https?$/i.test(scheme[1]))
      fail(`${label}仅支持 http://、https:// 或相对路径。`);
    if (!/^https?:\/\//i.test(result)) fail(`${label}的网络地址格式不正确。`);
    let parsed: URL;
    try {
      parsed = new URL(result);
    } catch {
      return fail(`${label}的网络地址格式不正确。`);
    }
    if (!parsed.hostname || parsed.username || parsed.password) {
      fail(`${label}须包含有效域名，且不能包含用户名或密码。`);
    }
  } else if (result.split(/[/?#]/, 1)[0].includes(":")) {
    fail(`${label}仅支持 http://、https:// 或相对路径。`);
  }
  // Preserve relative paths exactly: deployment location belongs to the caller.
  return result;
}

export function validateGame(input: unknown): {
  game?: GameSlot;
  error?: string;
} {
  try {
    if (!isRecord(input)) fail("游戏条目必须是一个对象。");
    const unknownField = Object.keys(input).find(
      (field) => !GAME_FIELDS.has(field),
    );
    if (unknownField) fail(`游戏条目包含未知字段「${unknownField}」。`);
    const id = textField(input.id, "作品 ID", 64, true);
    if (!ID_PATTERN.test(id))
      fail("作品 ID 须以字母或数字开头，且只含字母、数字、连字符或下划线。");
    const title = textField(input.title, "作品名称", 80, true);
    const subtitle = textField(input.subtitle, "副标题", 100);
    const description = textField(input.description, "作品介绍", 600);
    if (!GENRES.includes(input.genre as Genre)) fail("请选择有效的游戏分类。");
    if (!STATUSES.some(({ value }) => value === input.status))
      fail("请选择有效的作品状态。");
    if (!THEMES.some(({ value }) => value === input.theme))
      fail("请选择有效的主题颜色。");
    if (typeof input.featured !== "boolean")
      fail("精选标记必须是 true 或 false。");
    const cover = safeUrl(input.cover, "封面地址");
    const launchUrl = safeUrl(input.launchUrl, "游戏地址");
    if (input.status === "ready" && !launchUrl)
      fail("将作品设为「可游玩」前，请先填写游戏地址。");
    return {
      game: {
        id,
        title,
        subtitle,
        description,
        genre: input.genre as Genre,
        status: input.status as GameStatus,
        theme: input.theme as GameTheme,
        cover,
        launchUrl,
        featured: input.featured,
      },
    };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "游戏条目格式不正确。",
    };
  }
}

function validateCatalog(input: unknown): GameSlot[] {
  if (!isRecord(input))
    fail("目录文件须为包含 version 和 games 的 JSON 对象。");
  if (input.version !== 1)
    fail("不支持此目录版本；当前仅支持 version 为 1 的目录。");
  if (Object.keys(input).some((key) => key !== "version" && key !== "games")) {
    fail("目录文件只能包含 version 和 games 字段。");
  }
  if (!Array.isArray(input.games)) fail("目录的 games 字段必须是数组。");
  if (input.games.length > MAX_GAMES)
    fail(`目录最多可包含 ${MAX_GAMES} 个作品。`);
  const seen = new Set<string>();
  return Array.from(input.games, (value, index) => {
    const result = validateGame(value);
    if (!result.game)
      fail(`第 ${index + 1} 个作品：${result.error ?? "数据格式不正确。"}`);
    if (seen.has(result.game.id))
      fail(
        `第 ${index + 1} 个作品的 ID「${result.game.id}」重复，请使用唯一 ID。`,
      );
    seen.add(result.game.id);
    return result.game;
  });
}

function checkCatalogSize(text: string): void {
  if (new TextEncoder().encode(text).byteLength > MAX_JSON_BYTES) {
    fail(
      "目录的 UTF-8 编码大小超过 8 MiB（8,388,608 字节），请减少内容后重试。",
    );
  }
}

export function parseCatalog(text: string): GameSlot[] {
  if (typeof text !== "string") fail("目录内容必须是 JSON 文字。");
  checkCatalogSize(text);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    return fail("目录文件不是有效的 JSON，请检查文件内容后重试。");
  }
  return validateCatalog(parsed);
}

export function exportCatalog(games: GameSlot[]): string {
  const validated = validateCatalog({ version: 1, games });
  const text = `${JSON.stringify({ version: 1, games: validated }, null, 2)}\n`;
  checkCatalogSize(text);
  return text;
}

export function saveCatalog(games: GameSlot[]): void {
  const text = exportCatalog(games);
  try {
    globalThis.localStorage.setItem(CATALOG_KEY, text);
  } catch {
    fail(
      "保存失败：浏览器存储不可用或空间不足。请先导出目录备份，再检查浏览器设置。",
    );
  }
}

export async function loadCatalog(): Promise<{
  games: GameSlot[];
  warning?: string;
}> {
  const warnings: string[] = [];
  try {
    const stored = globalThis.localStorage.getItem(CATALOG_KEY);
    if (stored !== null) {
      try {
        const migrated = upgradeBundledCatalog(parseCatalog(stored));
        return { games: migrated.games, ...(migrated.updated ? { warning: "内置作品已更新。你修改过的槽位和新增作品均已保留。" } : {}) };
      } catch (error) {
        const detail =
          error instanceof Error ? error.message : "数据格式不正确。";
        warnings.push(
          `本地目录无法读取：${detail} 原始数据已保留，现尝试加载站点目录；保存新目录将覆盖原始数据。`,
        );
      }
    }
  } catch {
    warnings.push(
      "浏览器本地存储不可用，现尝试加载站点目录；当前修改可能无法保存。",
    );
  }
  try {
    const baseUrl =
      (import.meta as ImportMeta & { env?: { BASE_URL?: string } }).env
        ?.BASE_URL ?? "/";
    const response = await fetch(`${baseUrl}data/games.json`, {
      cache: "no-cache",
    });
    if (!response.ok) fail(`请求返回 ${response.status}。`);
    const games = parseCatalog(await response.text());
    return {
      games,
      ...(warnings.length ? { warning: warnings.join(" ") } : {}),
    };
  } catch (error) {
    const detail = error instanceof Error ? error.message : "请检查网络连接。";
    warnings.push(`站点目录未能加载：${detail} 当前显示内置游戏目录。`);
    return {
      games: DEFAULT_GAMES.map((game) => ({ ...game })),
      warning: warnings.join(" "),
    };
  }
}

function validateFavorites(input: unknown): string[] {
  if (!Array.isArray(input) || input.length > MAX_GAMES)
    fail("收藏列表格式不正确。");
  if (
    Array.from(input).some(
      (id) => typeof id !== "string" || !ID_PATTERN.test(id),
    )
  )
    fail("收藏列表包含无效的作品 ID。");
  if (new Set(input).size !== input.length) fail("收藏列表包含重复的作品 ID。");
  return [...input] as string[];
}

export function readFavoritesState(): { ids: string[]; warning?: string } {
  let text: string | null;
  try {
    text = globalThis.localStorage.getItem(FAVORITES_KEY);
  } catch {
    return {
      ids: [],
      warning: "浏览器本地存储不可用，暂时无法读取收藏；原始数据未作更改。",
    };
  }
  if (text === null) return { ids: [] };
  try {
    return { ids: validateFavorites(JSON.parse(text)) };
  } catch {
    return {
      ids: [],
      warning:
        "本地收藏数据已损坏，暂时显示空收藏。原始数据已保留，再次收藏前会自动备份；备份失败时将停止保存。",
    };
  }
}

export function readFavorites(): string[] {
  return readFavoritesState().ids;
}

export function saveFavorites(ids: string[]): void {
  const validated = validateFavorites(ids);
  let storage: Storage;
  let previous: string | null;
  try {
    storage = globalThis.localStorage;
    previous = storage.getItem(FAVORITES_KEY);
  } catch {
    return fail(
      "收藏保存失败：无法读取浏览器中的原始收藏，已停止保存。请检查浏览器设置后重试。",
    );
  }
  if (previous !== null) {
    let damaged = false;
    try {
      validateFavorites(JSON.parse(previous));
    } catch {
      damaged = true;
    }
    if (damaged) {
      try {
        storage.setItem(FAVORITES_RECOVERY_KEY, previous);
      } catch {
        return fail(
          "收藏保存失败：无法备份损坏的原始收藏，已停止保存且未覆盖原始数据。请检查浏览器存储空间后重试。",
        );
      }
    }
  }
  try {
    storage.setItem(FAVORITES_KEY, JSON.stringify(validated));
  } catch {
    fail("收藏保存失败：浏览器存储不可用或空间不足，请检查浏览器设置后重试。");
  }
}
