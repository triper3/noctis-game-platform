import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, test } from "node:test";
import {
  DEFAULT_GAMES,
  exportCatalog,
  loadCatalog,
  parseCatalog,
  readFavorites,
  readFavoritesState,
  saveCatalog,
  saveFavorites,
  validateGame,
  upgradeBundledCatalog,
} from "./catalog.ts";
import type { GameSlot } from "./catalog.ts";

const CATALOG_KEY = "noctis.catalog.v1";
const FAVORITES_KEY = "noctis.favorites.v1";

class MemoryStorage implements Storage {
  private values = new Map<string, string>();
  get length() {
    return this.values.size;
  }
  clear() {
    this.values.clear();
  }
  getItem(key: string) {
    return this.values.get(key) ?? null;
  }
  key(index: number) {
    return [...this.values.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.values.delete(key);
  }
  setItem(key: string, value: string) {
    this.values.set(key, value);
  }
}

let storage: MemoryStorage;
let originalStorage: PropertyDescriptor | undefined;
let originalFetch: typeof fetch;

beforeEach(() => {
  storage = new MemoryStorage();
  originalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  originalFetch = globalThis.fetch;
  Object.defineProperty(globalThis, "localStorage", {
    value: storage,
    configurable: true,
  });
  globalThis.fetch = async () => new Response(exportCatalog(DEFAULT_GAMES));
});

test("old built-in slots upgrade without replacing user edits or added games", () => {
  const descriptions = ["为未来的探索冒险游戏预留的作品位。这里将承载下一段旅程，具体内容与上线时间待定。", "为未来的休闲治愈游戏预留的作品位。暂未提供游戏内容，等待一个适合慢慢展开的故事。", "为未来的策略模拟游戏预留的作品位。玩法与制作计划尚待确定，目前不可游玩。"];
  const old = DEFAULT_GAMES.map((entry, index) => ({ ...entry, status: "planned" as const, cover: "", launchUrl: "", description: descriptions[index] }));
  const all = upgradeBundledCatalog(old);
  assert.equal(all.updated, 3);
  assert.deepEqual(all.games, DEFAULT_GAMES);
  const edited = { ...old[0], title: "我的探索游戏" };
  const extra = { ...old[1], id: "my-new-game" };
  const mixed = upgradeBundledCatalog([edited, old[1], extra]);
  assert.equal(mixed.updated, 1);
  assert.deepEqual(mixed.games, [edited, DEFAULT_GAMES[1], extra]);
  assert.deepEqual(old[0].cover, "");
});

afterEach(() => {
  if (originalStorage)
    Object.defineProperty(globalThis, "localStorage", originalStorage);
  else Reflect.deleteProperty(globalThis, "localStorage");
  globalThis.fetch = originalFetch;
});

function game(overrides: Partial<GameSlot> = {}): GameSlot {
  return { ...DEFAULT_GAMES[0], ...overrides };
}

test("shipped catalog and fallback agree, with adventure and two native entries", () => {
  const file = readFileSync(
    new URL("../public/data/games.json", import.meta.url),
    "utf8",
  );
  assert.deepEqual(parseCatalog(file), DEFAULT_GAMES);
  assert.equal(DEFAULT_GAMES.length, 3);
  assert.equal(DEFAULT_GAMES[0].status, "ready");
  assert.equal(DEFAULT_GAMES[0].launchUrl, "./#/play/stellar-echo");
  assert.equal(DEFAULT_GAMES[1].launchUrl, "./#/games/forest-letters");
  assert.equal(DEFAULT_GAMES[1].status, "ready");
  assert.equal(DEFAULT_GAMES[2].status, "ready");
  assert.equal(DEFAULT_GAMES[2].launchUrl, "./#/games/frontier-era");
  assert.equal(new Set(DEFAULT_GAMES.map(entry => entry.cover)).size, 3);
  assert.ok(DEFAULT_GAMES.every(entry => entry.cover.endsWith(".webp")));
  assert.deepEqual(parseCatalog(exportCatalog(DEFAULT_GAMES)), DEFAULT_GAMES);
});

test("untouched frontier placeholder upgrades while personal edits and added slots survive", () => {
  const old = { ...DEFAULT_GAMES[2], description: "为未来的策略模拟游戏预留的作品位。玩法与制作计划尚待确定，目前不可游玩。", status: "planned" as const, cover: "images/covers/frontier-era.webp", launchUrl: "" };
  const renamed = { ...old, title: "我的边境" };
  const edited = { ...old, launchUrl: "./my-game.html" };
  const extra = { ...old, id: "my-frontier" };
  assert.deepEqual(upgradeBundledCatalog([old, renamed, edited, extra]), { games: [DEFAULT_GAMES[2], renamed, edited, extra], updated: 1 });
});

test("the untouched 0.7 forest slot upgrades while personally edited forest slots survive", () => {
  const old = { ...DEFAULT_GAMES[1], description: "为未来的休闲治愈游戏预留的作品位。暂未提供游戏内容，等待一个适合慢慢展开的故事。", status: "planned" as const, launchUrl: "" };
  const edited = { ...old, title: "我的林间作品" };
  assert.deepEqual(upgradeBundledCatalog([old, edited]), { games: [DEFAULT_GAMES[1], edited], updated: 1 });
});

test("the untouched 0.8 forest description upgrades to 0.2 while personal changes survive", () => {
  const forest01 = { ...DEFAULT_GAMES[1], description: "走进六百米森林，以第一人称认识旅行家、渔夫和林间小动物。拆开不必急着回复的信，听风、看水，让风景随来信轻轻改变。Windows 独立游戏。" };
  const edited = { ...forest01, description: forest01.description + " 我的收藏。" };
  const renamed = { ...forest01, title: "我的森林" };
  const extra = { ...forest01, id: "my-forest" };
  assert.deepEqual(upgradeBundledCatalog([forest01, edited, renamed, extra]), { games: [DEFAULT_GAMES[1], edited, renamed, extra], updated: 1 });
});

test("untouched 0.3 forest description upgrades while user edits remain intact", () => {
  const old = { ...DEFAULT_GAMES[1], description: "在四季森林中认识伙伴与小动物。v0.3 增添专属小屋与生活日程、金色麦田、水车和星夜，保留来信、湖岸与快艇。Windows 第一人称独立游戏。" };
  const edited = { ...old, description: old.description + " 我的旅程。" };
  const renamed = { ...old, title: "我的森林" };
  assert.deepEqual(upgradeBundledCatalog([old, edited, renamed]), { games: [DEFAULT_GAMES[1], edited, renamed], updated: 1 });
});

test("untouched05 forest description upgrades to06 without overwriting personal cards", () => {
  const old = { ...DEFAULT_GAMES[1], description: "在四季森林中认识伙伴与小动物。v0.5 带来71段情感对白，修复调时后的人物行走与曝光缓存，延续小屋日常、自然声、来信与湖岸。Windows 第一人称独立游戏。" };
  const edited = { ...old, description: old.description + " 我的旅程。" };
  const renamed = { ...old, title: "我的森林" };
  assert.deepEqual(upgradeBundledCatalog([old, edited, renamed]), { games: [DEFAULT_GAMES[1], edited, renamed], updated: 1 });
  assert.ok(DEFAULT_GAMES[1].description.includes("v0.7"));
});

test("untouched06 forest card upgrades to07 while personal descriptions stay", () => {
  const old = { ...DEFAULT_GAMES[1], description: "走进常春山谷，认识六位新邻居，体验门灯与小屋日常。v0.6 加入DLSS超分辨率和均衡性能档，保留四季森林、伙伴对白、来信与湖岸。Windows 第一人称独立游戏。" };
  const personal = { ...old, description: old.description + " 我的旅程。" };
  assert.deepEqual(upgradeBundledCatalog([old, personal]), { games: [DEFAULT_GAMES[1], personal], updated: 1 });
});

test("URLs reject unsafe schemes and browser slash ambiguities for links and covers", () => {
  const rejected = [
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "data:text/html,test",
    "file:///C:/test",
    "//evil.example/game",
    "\\evil.example/game",
    "/\\evil.example/game",
    "java\nscript:alert(1)",
    "https:evil.example",
    "https://",
    "https://user:password@example.com/game",
    "game folder/index.html",
  ];
  for (const value of rejected) {
    assert.ok(
      validateGame(game({ launchUrl: value })).error,
      `launchUrl rejected: ${value}`,
    );
    assert.ok(
      validateGame(game({ cover: value })).error,
      `cover rejected: ${value}`,
    );
  }
});

test("valid external and relative URLs are preserved without rewriting the deployment host", () => {
  for (const launchUrl of [
    "https://example.com/game?mode=1#start",
    "http://localhost:9000/play",
    "/games/demo/index.html",
    "./games/demo/",
    "../demo/",
    "games/demo.html",
    "games/my%20game/",
  ]) {
    const result = validateGame(game({ status: "ready", launchUrl }));
    assert.equal(result.error, undefined);
    assert.equal(result.game?.launchUrl, launchUrl);
  }
  assert.match(validateGame(game({ status: "ready", launchUrl: "" })).error ?? "", /游戏地址/);
});

test("schema rejects missing, unknown, oversized and wrong-type fields", () => {
  assert.match(
    validateGame({ ...game(), featured: "false" }).error ?? "",
    /精选/,
  );
  assert.match(
    validateGame({ ...game(), title: "字".repeat(81) }).error ?? "",
    /80/,
  );
  assert.match(
    validateGame({ ...game(), subtitle: "a".repeat(101) }).error ?? "",
    /100/,
  );
  assert.match(
    validateGame({ ...game(), description: "字".repeat(601) }).error ?? "",
    /600/,
  );
  assert.match(
    validateGame({ ...game(), cover: "/".repeat(2049) }).error ?? "",
    /2048/,
  );
  assert.match(
    validateGame({ ...game(), genre: "不存在" }).error ?? "",
    /分类/,
  );
  assert.match(
    validateGame({ ...game(), status: "published" }).error ?? "",
    /状态/,
  );
  assert.match(validateGame({ ...game(), theme: "pink" }).error ?? "", /颜色/);
  assert.match(
    validateGame({ ...game(), extra: "unknown" }).error ?? "",
    /未知字段/,
  );
  const missing = { ...game() } as Partial<GameSlot>;
  delete missing.launchUrl;
  assert.match(validateGame(missing).error ?? "", /游戏地址/);
  assert.match(validateGame(game({ id: "../invalid" })).error ?? "", /作品 ID/);
});

test("import validates the whole catalog and identifies the failing slot", () => {
  assert.throws(() => parseCatalog("bad json"), /有效的 JSON/);
  assert.throws(() => parseCatalog(JSON.stringify([])), /JSON 对象/);
  assert.throws(
    () => parseCatalog(JSON.stringify({ version: 2, games: [] })),
    /版本/,
  );
  assert.throws(
    () =>
      parseCatalog(
        JSON.stringify({
          version: 1,
          games: [game(), { ...game({ id: "second" }), status: "broken" }],
        }),
      ),
    /第 2 个作品/,
  );
  assert.throws(() => exportCatalog([game(), game()]), /ID.*重复/);
  assert.throws(() => exportCatalog(Array<GameSlot>(1)), /第 1 个作品/);
  assert.throws(
    () =>
      exportCatalog(
        Array.from({ length: 1001 }, (_, i) => game({ id: `game-${i}` })),
      ),
    /1000/,
  );
  assert.equal(
    parseCatalog(
      exportCatalog(
        Array.from({ length: 1000 }, (_, i) => game({ id: `game-${i}` })),
      ),
    ).length,
    1000,
  );
  assert.deepEqual(parseCatalog("\uFEFF" + exportCatalog([])), []);
});

test("valid local catalog wins without contacting the server, including an intentionally empty catalog", async () => {
  globalThis.fetch = async () => {
    throw new Error("Unexpected fetch");
  };
  saveCatalog([game({ title: "用户的作品" })]);
  assert.equal((await loadCatalog()).games[0].title, "用户的作品");
  saveCatalog([]);
  assert.deepEqual(await loadCatalog(), { games: [] });
});

test("missing local data requests the versioned site catalog", async () => {
  let requestedUrl: string | undefined;
  globalThis.fetch = async (url) => {
    requestedUrl = String(url);
    return new Response(exportCatalog([game({ title: "站点作品" })]));
  };
  const result = await loadCatalog();
  assert.equal(requestedUrl, "/data/games.json");
  assert.equal(result.games[0].title, "站点作品");
  assert.equal(result.warning, undefined);
});

test("corrupt local data is retained, with a warning and the validated server catalog", async () => {
  const corrupt = JSON.stringify({
    version: 1,
    games: [game(), { id: "broken" }],
  });
  storage.setItem(CATALOG_KEY, corrupt);
  globalThis.fetch = async () =>
    new Response(exportCatalog([game({ id: "site" })]));
  const result = await loadCatalog();
  assert.equal(result.games[0].id, "site");
  assert.match(result.warning ?? "", /第 2 个作品/);
  assert.match(result.warning ?? "", /原始数据已保留/);
  assert.equal(storage.getItem(CATALOG_KEY), corrupt);
});

test("failed or malformed server catalog falls back with a warning and isolated objects", async () => {
  globalThis.fetch = async () => new Response('{"version":1,"games":[{}]}');
  const result = await loadCatalog();
  assert.deepEqual(result.games, DEFAULT_GAMES);
  assert.match(result.warning ?? "", /站点目录未能加载/);
  result.games[0].title = "changed locally";
  assert.equal(DEFAULT_GAMES[0].title, "星渊回响");
  globalThis.fetch = async () => new Response("Not found", { status: 404 });
  assert.match((await loadCatalog()).warning ?? "", /404/);
});

test("storage write failure is surfaced and never reported as a saved change", () => {
  saveCatalog(DEFAULT_GAMES);
  const before = storage.getItem(CATALOG_KEY);
  storage.setItem = () => {
    throw new DOMException("Quota exceeded", "QuotaExceededError");
  };
  assert.throws(() => saveCatalog([game({ title: "unsaved" })]), /保存失败/);
  assert.throws(() => saveFavorites(["stellar-echo"]), /收藏保存失败/);
  assert.equal(storage.getItem(CATALOG_KEY), before);
});

test("unavailable browser storage still loads the server catalog and warns", async () => {
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get: () => {
      throw new DOMException("Blocked", "SecurityError");
    },
  });
  const result = await loadCatalog();
  assert.deepEqual(result.games, DEFAULT_GAMES);
  assert.match(result.warning ?? "", /本地存储不可用/);
  assert.throws(() => saveCatalog(DEFAULT_GAMES), /保存失败/);
});

test("favorites have separate persistence and corrupt values are never deleted during read", () => {
  saveCatalog(DEFAULT_GAMES);
  saveFavorites(["stellar-echo", "forest-letters"]);
  assert.deepEqual(readFavorites(), ["stellar-echo", "forest-letters"]);
  assert.equal(parseCatalog(storage.getItem(CATALOG_KEY) ?? "").length, 3);
  storage.setItem(FAVORITES_KEY, '["good", 12]');
  assert.deepEqual(readFavorites(), []);
  assert.equal(storage.getItem(FAVORITES_KEY), '["good", 12]');
  assert.throws(() => saveFavorites(["same", "same"]), /重复/);
  assert.throws(() => saveFavorites(Array<string>(1)), /无效/);
});

test("damaged favorites warn and must be backed up successfully before any replacement", () => {
  const corrupt = '["stellar-echo", 12]';
  const recoveryKey = `${FAVORITES_KEY}.recovery`;
  storage.setItem(FAVORITES_KEY, corrupt);
  assert.deepEqual(readFavoritesState().ids, []);
  assert.match(readFavoritesState().warning ?? "", /损坏.*备份/);
  const originalSet = storage.setItem.bind(storage);
  storage.setItem = (key, value) => {
    if (key === recoveryKey)
      throw new DOMException("Quota exceeded", "QuotaExceededError");
    originalSet(key, value);
  };
  assert.throws(() => saveFavorites(["forest-letters"]), /无法备份.*未覆盖/);
  assert.equal(storage.getItem(FAVORITES_KEY), corrupt);
  assert.equal(storage.getItem(recoveryKey), null);
  storage.setItem = originalSet;
  saveFavorites(["forest-letters"]);
  assert.equal(storage.getItem(recoveryKey), corrupt);
  assert.deepEqual(readFavoritesState(), { ids: ["forest-letters"] });
  saveFavorites(["frontier-era"]);
  assert.equal(storage.getItem(recoveryKey), corrupt);
});

test("import and export enforce the same 8 MiB UTF-8 byte limit", () => {
  const limit = 8 * 1024 * 1024;
  const compact = JSON.stringify({ version: 1, games: [] });
  const exactLimit =
    compact + " ".repeat(limit - new TextEncoder().encode(compact).byteLength);
  assert.deepEqual(parseCatalog(exactLimit), []);
  assert.throws(() => parseCatalog(exactLimit + " "), /UTF-8.*8 MiB/);
  const oversized = Array.from({ length: 1000 }, (_, i) =>
    game({
      id: `game-${i}`,
      cover: `/${"字".repeat(2047)}`,
      launchUrl: `/${"界".repeat(2047)}`,
    }),
  );
  const serialized = JSON.stringify({ version: 1, games: oversized });
  assert.ok(
    serialized.length < limit,
    "UTF-16 character count alone must not pass this file",
  );
  assert.ok(new TextEncoder().encode(serialized).byteLength > limit);
  assert.throws(() => parseCatalog(serialized), /UTF-8.*8 MiB/);
  assert.throws(() => exportCatalog(oversized), /UTF-8.*8 MiB/);
  const valid = oversized.slice(0, 400);
  assert.deepEqual(parseCatalog(exportCatalog(valid)), valid);
});
