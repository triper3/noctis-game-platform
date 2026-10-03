export const DEFAULT_MODEL = "/models/temple/stone-key.glb";
export const MAP_NAMES = ["albedo", "normal", "roughness", "metallic", "ao", "height"] as const;
export type MapName = typeof MAP_NAMES[number];
export type MapPaths = Partial<Record<MapName, string>>;

/** Keep asset requests within public assets, with no remote URL or file traversal. */
export function assetPath(value: string, extension: "model" | "image" | "manifest" | "directory"): string {
  const raw = value.trim();
  if (!raw || raw.length > 1024 || /^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.startsWith("//")) {
    throw new Error("请填写 public 目录内的相对素材路径。");
  }
  let decoded: string;
  try { decoded = decodeURIComponent(raw); } catch { throw new Error("素材路径编码不完整。"); }
  if (/[\\?#\u0000-\u001f\u007f]/.test(decoded) || decoded.includes("%") || decoded.split("/").some((part) => part === ".." || part === ".")) {
    throw new Error("素材路径不能含目录跳转、查询参数或特殊协议。");
  }
  const path = decoded.replace(/^\/?public\//, "/").replace(/^\/*/, "/");
  if (!/^\/(models|materials|textures|images|creative-materials)\//.test(path)) {
    throw new Error("请选择 public 内的素材，或 /creative-materials/ 下的本地材质导出。");
  }
  const allowed = extension === "model" ? /\.glb$/i
    : extension === "image" ? /\.(png|jpe?g|webp)$/i
    : extension === "manifest" ? /\.json$/i : /\/$/;
  if (!allowed.test(path)) {
    throw new Error(extension === "model" ? "模型预览只接受 GLB 文件。"
      : extension === "image" ? "贴图需为 PNG、JPEG 或 WebP。"
      : extension === "manifest" ? "贴图清单需为 JSON。" : "贴图文件夹需以 / 结尾。");
  }
  return path.split("/").map(encodeURIComponent).join("/");
}

export function resolveMapManifest(data: unknown, manifestPath: string): MapPaths {
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("贴图清单应是 JSON 对象。");
  const record = data as Record<string, unknown>;
  const fields = record.maps && typeof record.maps === "object" && !Array.isArray(record.maps)
    ? record.maps as Record<string, unknown> : record;
  const folder = decodeURIComponent(manifestPath.slice(0, manifestPath.lastIndexOf("/") + 1));
  const paths: MapPaths = {};
  for (const name of MAP_NAMES) {
    const item = fields[name];
    if (item === undefined || item === null || item === "") continue;
    if (typeof item !== "string") throw new Error(`贴图 ${name} 的值应是文件路径。`);
    if (/^[a-z][a-z0-9+.-]*:/i.test(item.trim()) || item.trim().startsWith("//")) throw new Error(`贴图 ${name} 必须使用本地素材路径。`);
    const relative = !item.startsWith("/") && !item.startsWith("public/");
    paths[name] = assetPath(relative ? `${folder}${item}` : item, "image");
  }
  if (!Object.keys(paths).length) throw new Error("清单没有可用贴图；支持 albedo、normal、roughness、metallic、ao、height。");
  return paths;
}
