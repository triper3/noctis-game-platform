import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { assetPath, DEFAULT_MODEL, MAP_NAMES, resolveMapManifest } from "./paths";
import type { MapPaths } from "./paths";
import "./style.css";

function element<T extends HTMLElement>(id: string): T {
  const result = document.getElementById(id);
  if (!result) throw new Error(`Missing workbench element: ${id}`);
  return result as T;
}

const viewport = element<HTMLDivElement>("viewport");
const status = element<HTMLDivElement>("status");
const warning = element<HTMLParagraphElement>("asset-warning");
const modelInput = element<HTMLInputElement>("model-path");
const mapsInput = element<HTMLInputElement>("maps-path");
const animationSelect = element<HTMLSelectElement>("animation");
const viewSelect = element<HTMLSelectElement>("geometry-view");
const params = new URLSearchParams(window.location.search);
const hasMaps = params.has("maps") || MAP_NAMES.some((name) => params.has(name));
modelInput.value = params.get("model") ?? (hasMaps ? "" : DEFAULT_MODEL);
mapsInput.value = params.get("maps") ?? "";

function message(text: string, error = false) {
  status.textContent = text;
  status.dataset.state = error ? "error" : "ready";
}
function report(fields: [string, string][]) {
  const target = element<HTMLDListElement>("asset-info");
  target.replaceChildren();
  for (const [name, value] of fields) {
    const dt = document.createElement("dt"); dt.textContent = name;
    const dd = document.createElement("dd"); dd.textContent = value;
    target.append(dt, dd);
  }
}

function disposeTree(root: THREE.Object3D) {
  const textures = new Set<THREE.Texture>();
  const materials = new Set<THREE.Material>();
  const geometries = new Set<THREE.BufferGeometry>();
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    geometries.add(node.geometry);
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      materials.add(material);
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
    }
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
  textures.forEach((texture) => texture.dispose());
}

async function start() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  viewport.append(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.01, 100);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 0.45;
  controls.maxDistance = 20;
  controls.autoRotateSpeed = 1;
  const resetView = () => { camera.position.set(4.3, 2.9, 5.7); controls.target.set(0, 0, 0); controls.update(); };
  resetView();

  const environment = new RoomEnvironment();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environmentTarget = pmrem.fromScene(environment);
  scene.environment = environmentTarget.texture;
  environment.dispose();
  pmrem.dispose();
  scene.add(new THREE.HemisphereLight(0xc9e5ec, 0x403930, 1.2));
  const key = new THREE.DirectionalLight(0xffecd1, 3.3);
  key.position.set(4, 7, 5);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -4; key.shadow.camera.right = 4;
  key.shadow.camera.top = 4; key.shadow.camera.bottom = -4;
  key.shadow.camera.near = 0.1; key.shadow.camera.far = 20;
  key.shadow.normalBias = 0.025;
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xa4c9dd, 2);
  rim.position.set(-5, 3, -4); scene.add(rim);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(100, 100), new THREE.ShadowMaterial({ opacity: 0.22 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -1.65; floor.receiveShadow = true; scene.add(floor);
  const grid = new THREE.GridHelper(14, 28, 0x45595e, 0x26383e);
  grid.position.y = -1.645;
  for (const material of Array.isArray(grid.material) ? grid.material : [grid.material]) {
    material.transparent = true; material.opacity = 0.32;
  }
  scene.add(grid);

  let asset: THREE.Group | undefined;
  let mixer: THREE.AnimationMixer | undefined;
  let clips: THREE.AnimationClip[] = [];
  let loadGeneration = 0;
  let pendingRequest: AbortController | undefined;
  const originals = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  const normalMaterial = new THREE.MeshNormalMaterial();
  let lastFrame = 0;
  renderer.setAnimationLoop((time: number) => {
    const delta = lastFrame ? Math.min((time - lastFrame) / 1000, 0.05) : 0;
    lastFrame = time;
    if (document.hidden) return;
    mixer?.update(delta);
    controls.update();
    renderer.render(scene, camera);
  });
  const resize = () => {
    const width = Math.max(viewport.clientWidth, 1), height = Math.max(viewport.clientHeight, 1);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize); observer.observe(viewport); resize();

  element<HTMLButtonElement>("reset-view").addEventListener("click", resetView);
  element<HTMLButtonElement>("auto-rotate").addEventListener("click", (event) => {
    controls.autoRotate = !controls.autoRotate;
    (event.currentTarget as HTMLButtonElement).setAttribute("aria-pressed", String(controls.autoRotate));
  });
  element<HTMLInputElement>("exposure").addEventListener("input", (event) => {
    renderer.toneMappingExposure = Number((event.currentTarget as HTMLInputElement).value);
    element<HTMLOutputElement>("exposure-value").value = renderer.toneMappingExposure.toFixed(1);
  });
  function applyView() {
    for (const [mesh, material] of originals) {
      mesh.material = viewSelect.value === "normal" ? normalMaterial : material;
      for (const item of Array.isArray(material) ? material : [material]) {
        if (item instanceof THREE.MeshStandardMaterial) item.wireframe = viewSelect.value === "wireframe";
      }
    }
  }
  viewSelect.addEventListener("change", applyView);
  animationSelect.addEventListener("change", () => {
    if (!mixer) return;
    mixer.stopAllAction();
    const clip = clips[Number(animationSelect.value)];
    if (animationSelect.value !== "" && clip) mixer.clipAction(clip).reset().play();
  });

  const manager = new THREE.LoadingManager();
  manager.setURLModifier((url) => {
    if (url.startsWith("blob:")) {
      if (new URL(url).origin !== window.location.origin) throw new Error("模型包含外部 blob 资源。");
      return url;
    }
    if (/^data:(image\/(png|jpeg|webp)|application\/octet-stream);base64,/i.test(url)) return url;
    const resolved = new URL(url, window.location.origin);
    if (resolved.origin !== window.location.origin || resolved.search || resolved.hash) throw new Error("模型包含外部资源；请在 Blender 中导出自包含 GLB。");
    return assetPath(resolved.pathname, /\.glb$/i.test(resolved.pathname) ? "model" : "image");
  });
  const gltfLoader = new GLTFLoader(manager);
  const textureLoader = new THREE.TextureLoader(manager);

  async function fetchAsset(path: string, abort: AbortController): Promise<Response> {
    const response = await fetch(path, { signal: abort.signal, credentials: "omit", cache: "no-store" });
    if (!response.ok) throw new Error(`文件读取失败（HTTP ${response.status}）：${decodeURIComponent(path)}`);
    return response;
  }

  async function mapPaths(search: URLSearchParams, abort: AbortController): Promise<MapPaths> {
    const paths: MapPaths = {};
    const source = search.get("maps")?.trim();
    if (source) {
      if (/\.json$/i.test(source)) {
        const manifest = assetPath(source, "manifest");
        const response = await fetchAsset(manifest, abort);
        Object.assign(paths, resolveMapManifest(await response.json(), manifest));
      } else {
        const folder = assetPath(source.endsWith("/") ? source : `${source}/`, "directory");
        for (const name of MAP_NAMES.filter((item) => item !== "height")) paths[name] = `${folder}${name}.png`;
      }
    }
    for (const name of MAP_NAMES) {
      const value = search.get(name);
      if (value) paths[name] = assetPath(value, "image");
    }
    return paths;
  }

  async function load(search: URLSearchParams) {
    const generation = ++loadGeneration;
    pendingRequest?.abort();
    const abort = new AbortController(); pendingRequest = abort;
    const timeout = window.setTimeout(() => abort.abort(), 30_000);
    let candidate: THREE.Group | undefined;
    let pbr: THREE.MeshStandardMaterial | undefined;
    const looseTextures = new Set<THREE.Texture>();
    message("加载素材…"); warning.hidden = true;
    try {
      const mapRequest = search.has("maps") || MAP_NAMES.some((name) => search.has(name));
      const modelValue = search.get("model") ?? (mapRequest ? "" : DEFAULT_MODEL);
      const modelPath = modelValue.trim() ? assetPath(modelValue, "model") : undefined;
      const maps = await mapPaths(search, abort);
      if (!modelPath && !Object.keys(maps).length) throw new Error("请填写模型路径或材质贴图清单。");
      let sizeBytes = 0;
      let rawSize = new THREE.Vector3(2.5, 2.5, 2.5);
      let animations: THREE.AnimationClip[] = [];
      let loadedRoot: THREE.Object3D;
      const notes: string[] = [];
      if (modelPath) {
        const response = await fetchAsset(modelPath, abort);
        const buffer = await response.arrayBuffer(); sizeBytes = buffer.byteLength;
        if (sizeBytes > 64 * 1024 * 1024) throw new Error("模型超过 64 MiB，请先在 Blender 中优化再导出。");
        const gltf = await gltfLoader.parseAsync(buffer, modelPath.slice(0, modelPath.lastIndexOf("/") + 1));
        loadedRoot = gltf.scene; animations = gltf.animations;
        candidate = new THREE.Group(); candidate.add(loadedRoot);
        const bounds = new THREE.Box3().setFromObject(loadedRoot);
        if (bounds.isEmpty()) throw new Error("GLB 没有可见网格。");
        rawSize = bounds.getSize(new THREE.Vector3());
        loadedRoot.position.sub(bounds.getCenter(new THREE.Vector3()));
        candidate.scale.setScalar(3 / Math.max(rawSize.x, rawSize.y, rawSize.z, 0.001));
      } else {
        const geometry = new THREE.SphereGeometry(1.25, 64, 48);
        loadedRoot = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0xb8b9ac, roughness: 0.8 }));
        candidate = new THREE.Group(); candidate.add(loadedRoot);
      }
      const textures = new Map<string, THREE.Texture>();
      for (const name of MAP_NAMES) {
        const path = maps[name];
        if (!path) continue;
        if (generation !== loadGeneration || abort.signal.aborted) throw new DOMException("Loading cancelled", "AbortError");
        try {
          const texture = await textureLoader.loadAsync(path);
          texture.colorSpace = name === "albedo" ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          texture.flipY = !modelPath;
          texture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
          texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
          textures.set(name, texture);
          looseTextures.add(texture);
        } catch { notes.push(`${name} 贴图未加载：${decodeURIComponent(path)}`); }
      }
      if (Object.keys(maps).length && !textures.size) throw new Error(`全部贴图加载失败。${notes.join("；")}`);
      if (textures.size) {
        pbr = new THREE.MeshStandardMaterial({
          color: textures.has("albedo") ? 0xffffff : 0xb8b9ac,
          map: textures.get("albedo") ?? null,
          normalMap: textures.get("normal") ?? null,
          roughnessMap: textures.get("roughness") ?? null,
          metalnessMap: textures.get("metallic") ?? null,
          aoMap: textures.get("ao") ?? null,
          bumpMap: textures.get("height") ?? null,
          roughness: textures.has("roughness") ? 1 : 0.75,
          metalness: textures.has("metallic") ? 1 : 0,
          bumpScale: 0.07,
        });
        if (pbr.aoMap) pbr.aoMap.channel = 1;
        if (textures.has("height")) notes.push(textures.has("normal") ? "法线与高度图同时存在时优先显示法线；高度图不会改变网格轮廓。" : "高度图以表面凹凸显示，不改变网格轮廓。");
      }
      if (generation !== loadGeneration || abort.signal.aborted) throw new DOMException("Loading cancelled", "AbortError");
      let meshes = 0, vertices = 0, triangles = 0;
      const materials = new Set<THREE.Material>();
      const discardedMaterials = new Set<THREE.Material>();
      const discardedTextures = new Set<THREE.Texture>();
      candidate.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        meshes++; vertices += node.geometry.getAttribute("position")?.count ?? 0;
        triangles += (node.geometry.index?.count ?? node.geometry.getAttribute("position")?.count ?? 0) / 3;
        node.castShadow = true; node.receiveShadow = true;
        if (pbr) {
          for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
            discardedMaterials.add(material);
            for (const value of Object.values(material)) if (value instanceof THREE.Texture) discardedTextures.add(value);
          }
          node.material = pbr;
          if (pbr.aoMap && !node.geometry.getAttribute("uv1") && node.geometry.getAttribute("uv")) node.geometry.setAttribute("uv1", node.geometry.getAttribute("uv").clone());
        }
        for (const material of Array.isArray(node.material) ? node.material : [node.material]) materials.add(material);
      });
      discardedMaterials.forEach((material) => material.dispose());
      discardedTextures.forEach((texture) => texture.dispose());
      // Restore original materials before disposing any previous diagnostic view.
      for (const [mesh, original] of originals) mesh.material = original;
      originals.clear();
      if (asset) { mixer?.stopAllAction(); mixer?.uncacheRoot(asset); scene.remove(asset); disposeTree(asset); }
      asset = candidate; candidate = undefined;
      looseTextures.clear();
      asset.traverse((node) => { if (node instanceof THREE.Mesh) originals.set(node, node.material); });
      scene.add(asset); applyView(); resetView();
      clips = animations; mixer = clips.length ? new THREE.AnimationMixer(asset) : undefined;
      animationSelect.replaceChildren();
      animationSelect.add(new Option(clips.length ? "暂停动画" : "无动画片段", ""));
      clips.forEach((clip, index) => animationSelect.add(new Option(clip.name || `动作 ${index + 1}`, String(index))));
      animationSelect.disabled = !clips.length;
      element<HTMLSpanElement>("stage-mode").textContent = modelPath ? (textures.size ? "GLB / PBR 检查" : "GLB 模型") : "PBR 材质球";
      report([
        ["素材", modelPath?.split("/").at(-1) ?? "Material Maker 材质"],
        ["网格", meshes.toLocaleString()], ["顶点", vertices.toLocaleString()], ["三角面", Math.round(triangles).toLocaleString()],
        ["材质", materials.size.toString()], ["动画", clips.length.toString()],
        ["尺寸", `${rawSize.x.toFixed(2)} × ${rawSize.y.toFixed(2)} × ${rawSize.z.toFixed(2)}`],
        ...(sizeBytes ? [["GLB 大小", `${(sizeBytes / 1024).toFixed(1)} KiB`] as [string, string]] : []),
        ["外部贴图", `${textures.size} / ${Object.keys(maps).length}`],
      ]);
      warning.textContent = notes.join("；"); warning.hidden = !notes.length;
      message("已加载。拖动检查轮廓、光照与表面细节。");
      document.title = `${modelPath?.split("/").at(-1) ?? "PBR 材质"} · NOCTIS 素材工作台`;
    } catch (error) {
      if (candidate) disposeTree(candidate);
      pbr?.dispose();
      looseTextures.forEach((texture) => texture.dispose());
      if (generation !== loadGeneration) return;
      const detail = error instanceof Error ? error.message : String(error);
      message(error instanceof DOMException && error.name === "AbortError" ? "加载超时，请检查文件大小和路径后重新加载。" : `加载失败：${detail}`, true);
      warning.textContent = "已有预览会保留。压缩 GLB 需要对应解码器；当前可直接读取 Blender 导出的普通自包含 GLB。";
      warning.hidden = false;
    } finally { window.clearTimeout(timeout); }
  }

  element<HTMLFormElement>("asset-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const next = new URLSearchParams();
    if (modelInput.value.trim()) next.set("model", modelInput.value.trim());
    if (mapsInput.value.trim()) next.set("maps", mapsInput.value.trim());
    history.replaceState(null, "", `${window.location.pathname}${next.size ? `?${next}` : ""}`);
    void load(next);
  });
  window.addEventListener("pagehide", () => {
    ++loadGeneration; pendingRequest?.abort(); renderer.setAnimationLoop(null); observer.disconnect(); controls.dispose();
    mixer?.stopAllAction();
    for (const [mesh, original] of originals) mesh.material = original;
    if (asset) disposeTree(asset);
    normalMaterial.dispose(); disposeTree(floor); grid.geometry.dispose();
    for (const material of Array.isArray(grid.material) ? grid.material : [grid.material]) material.dispose();
    environmentTarget.dispose(); renderer.dispose();
  }, { once: true });
  await load(params);
}

void start().catch((error) => {
  message(`三维预览未能启动：${error instanceof Error ? error.message : String(error)}。请使用支持 WebGL 的浏览器。`, true);
  warning.hidden = false; warning.textContent = "可继续使用 Blender 打开源模型；此预览失败不影响线上游戏。";
});
