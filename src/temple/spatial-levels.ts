import { TEMPLE_LEVELS } from "./levels.ts";

export type TemplePosition = [x: number, y: number, z: number];
export type TempleDecorationKind = "pillar" | "root" | "crystal" | "mirror" | "water" | "bookshelf" | "brazier" | "obelisk" | "orbit" | "fracture";
export interface TempleCollisionBox { id: string; minX: number; maxX: number; minZ: number; maxZ: number; }
export interface TempleDecoration {
  id: string;
  kind: TempleDecorationKind;
  position: TemplePosition;
  scale: [number, number, number];
  rotation: number;
  color: string;
}

/** Blender template base/solid body dimensions in metres before scene scale.
 * Major overhanging capitals above the player's height do not enlarge a base.
 * These are asset dimensions, not player radius; navigation inflates the boxes.
 */
export const DECORATION_FOOTPRINTS: Readonly<Record<TempleDecorationKind, readonly [width: number, depth: number]>> = {
  pillar: [1.12, 1.12], // column foot, diameter 0.56 * 2
  root: [1.82, 1.82], // branching root tips + 0.053 m tube thickness
  crystal: [0.86, 0.86], // crystal matrix, radius 0.43
  mirror: [0.86, 0.86], // mirror pedestal; elevated mirror does not block feet
  water: [2.24, 2.24], // stone basin rim, radius 1.12
  bookshelf: [2.4, 0.76], // modeled four-tier shelf including its crown/feet
  brazier: [0.68, 0.68], // broad forged foot under the elevated bowl
  obelisk: [1.10, 0.90], // stepped monolith foundation
  orbit: [4.05, 0.79], // feet plus lower circular rim in the character-height band
  fracture: [0.86, 0.86], // uses the crystal template
};

/** Three.js applies local scale before Y rotation. AABB covers every corner. */
export function getDecorationCollision(decoration: TempleDecoration): TempleCollisionBox {
  const [width, depth] = DECORATION_FOOTPRINTS[decoration.kind];
  const halfX = width * decoration.scale[0] / 2;
  const halfZ = depth * decoration.scale[2] / 2;
  const cosine = Math.abs(Math.cos(decoration.rotation));
  const sine = Math.abs(Math.sin(decoration.rotation));
  const worldHalfX = halfX * cosine + halfZ * sine;
  const worldHalfZ = halfX * sine + halfZ * cosine;
  return {
    id: decoration.id,
    minX: decoration.position[0] - worldHalfX, maxX: decoration.position[0] + worldHalfX,
    minZ: decoration.position[2] - worldHalfZ, maxZ: decoration.position[2] + worldHalfZ,
  };
}
export interface TempleEmitter {
  id: string;
  /** 渲染器须在此处绘制发光灯源，灯光与源使用相同坐标。 */
  emitterId: string;
  type: "lantern" | "crystal" | "brazier" | "star";
  position: TemplePosition;
  color: string;
  intensity: number;
  range: number;
}
export interface TempleSpatialLevel {
  levelId: number;
  theme: "moss" | "mural" | "mirror" | "balance" | "water" | "library" | "observatory" | "ritual" | "oracle" | "heart";
  size: { width: number; depth: number; height: number };
  /** 所有行走、交互与过门点都位于 y=0；高处仅为不可行走装饰。 */
  spawn: TemplePosition;
  exit: TemplePosition;
  mechanism: TemplePosition;
  hotspots: Record<string, TemplePosition>;
  collisions: TempleCollisionBox[];
  palette: { floor: string; wall: string; stone: string; accent: string; secondary: string; fog: string };
  ambient: { color: string; intensity: number };
  emitters: TempleEmitter[];
  decorations: TempleDecoration[];
}

const THEMES: TempleSpatialLevel["theme"][] = ["moss", "mural", "mirror", "balance", "water", "library", "observatory", "ritual", "oracle", "heart"];
const COLORS = [
  ["#34413c", "#303d38", "#647262", "#c9e89d", "#8ae2ac", "#142720"],
  ["#40352d", "#44342e", "#7e6750", "#ffc781", "#e26b97", "#251b22"],
  ["#2a3e43", "#31484a", "#719794", "#9cecff", "#f0d99a", "#10212c"],
  ["#453522", "#493727", "#9f7848", "#ffce79", "#e99547", "#281b0e"],
  ["#183743", "#214657", "#4a7482", "#80e6ff", "#8da5ff", "#071c31"],
  ["#243128", "#293a31", "#57795b", "#b5f787", "#dfc1ff", "#102419"],
  ["#242641", "#2d2b50", "#626991", "#9ab5ff", "#debcff", "#0b112b"],
  ["#34222d", "#3e2932", "#7c4853", "#ffb5df", "#ffdd80", "#230b21"],
  ["#3a283b", "#3b2945", "#765278", "#dfabff", "#f7cd88", "#200d31"],
  ["#191b38", "#212043", "#515087", "#86f1ff", "#ffb8f3", "#090b24"],
];
const POSITIONS: TemplePosition[][] = [
  [[-5, 0, -3.4], [-4.5, 0, -0.8], [4.8, 0, 3.2], [3.1, 0, -6.4]],
  [[-5, 0, -4], [2.4, 0, -2.5], [4.8, 0, 2.6], [5, 0, -4.2]],
  [[-4.7, 0, 3.5], [-5, 0, -3.9], [5, 0, 1.5], [2.8, 0, -3.6]],
  [[-5, 0, 2.7], [-3.4, 0, 4], [3.4, 0, 4], [5, 0, 2.7], [2.8, 0, -2.8]],
  [[-5, 0, -4], [-4.9, 0, 3.2], [4.9, 0, -3.8], [2.4, 0, -2.2]],
  [[-5, 0, -3.6], [5, 0, -3.6], [2.4, 0, -2.3], [5, 0, 3.4]],
  [[-4.8, 0, 2.5], [-4.8, 0, -4.3], [2.4, 0, -2.3], [4.8, 0, 3.2]],
  [[-5, 0, -4], [4.8, 0, 3], [2.4, 0, -2.7], [5, 0, -3.9]],
  [[-5, 0, 2.7], [-3.4, 0, 4], [3.4, 0, 4], [5, 0, 2.7], [2.8, 0, -4.8]],
  [[-5, 0, -3.5], [-4.6, 0, 2.9], [2.4, 0, -2.6], [5, 0, 2.9]],
];

function dressing(index: number, accent: string, secondary: string): TempleDecoration[] {
  const kinds: TempleDecorationKind[][] = [
    ["root", "root", "crystal"], ["obelisk", "root", "obelisk"], ["mirror", "mirror", "crystal"],
    ["obelisk", "pillar", "obelisk"], ["water", "water", "crystal"], ["bookshelf", "bookshelf", "crystal"],
    ["orbit", "orbit", "obelisk"], ["brazier", "brazier", "obelisk"], ["fracture", "fracture", "crystal"],
    ["orbit", "fracture", "orbit"],
  ];
  return kinds[index].map((kind, n) => {
    const position = [...[[-6.5, 0, -5.6], [6.5, 0, -5.6], [6.5, 0, 5.6]][n]] as TemplePosition;
    // Keep full real footprint collision. Move broad decor, not gameplay anchors.
    if (kind === "bookshelf") position[2] = -6.4;
    if (kind === "water") { position[0] = n === 0 ? -6 : 6; position[2] = -6.9; }
    if (kind === "orbit") { position[0] = n === 0 ? -4.8 : 4.8; if (n === 2) position[2] = 7.6; }
    return {
      id: `room-${index + 1}-decor-${n + 1}`, kind, position,
      // The pools are visibly rescaled to fit the room; collider uses that same
      // scale. Their former 6.72 m depth protruded through the walls and clues.
      scale: kind === "water" ? [1.2, 0.08, 1.2] : kind === "bookshelf" ? [1.2, 3.3, 1] : kind === "orbit" ? [1.4, 1.5, 1.4] : [1, 2.7, 1],
      rotation: n === 0 ? 0.35 : -0.35, color: n === 1 ? secondary : accent,
    };
  });
}

/** 固定作者数据：中央装置两侧留绕行路线；物件前方留 1.25 米交互站位。 */
export const TEMPLE_SPATIAL_LEVELS: TempleSpatialLevel[] = TEMPLE_LEVELS.map((level, index) => {
  const [floor, wall, stone, accent, secondary, fog] = COLORS[index];
  const depth = index >= 6 ? 20 : 18;
  const decoration = dressing(index, accent, secondary);
  return {
    levelId: level.id, theme: THEMES[index], size: { width: 16, depth, height: 8 + Math.min(index, 5) },
    spawn: [0, 0, depth / 2 - 2.2], exit: [0, 0, -depth / 2 + 1.3], mechanism: [0, 0, -2.8],
    hotspots: Object.fromEntries(level.hotspots.map((hotspot, n) => [hotspot.id, [...POSITIONS[index][n]] as TemplePosition])),
    collisions: [
      { id: "mechanism-body", minX: -0.65, maxX: 0.65, minZ: -3.3, maxZ: -2.3 },
      ...level.hotspots.flatMap((hotspot, n) => {
        const [x, , z] = POSITIONS[index][n];
        // 中央热点与机关共用实体，不叠加碰撞而堵住近距离交互点。
        if (Math.abs(x) < 1 && Math.abs(z + 2.8) < 1) return [];
        return [{ id: `hotspot-${hotspot.id}`, minX: x - 0.34, maxX: x + 0.34, minZ: z - 0.34, maxZ: z + 0.34 }];
      }),
      { id: "west-front-pillar", minX: -7.25, maxX: -6.15, minZ: 3.7, maxZ: 4.8 },
      { id: "east-front-pillar", minX: 6.15, maxX: 7.25, minZ: 3.7, maxZ: 4.8 },
      { id: "west-back-pillar", minX: -7.25, maxX: -6.15, minZ: -5.3, maxZ: -4.2 },
      { id: "east-back-pillar", minX: 6.15, maxX: 7.25, minZ: -5.3, maxZ: -4.2 },
      ...decoration.map(getDecorationCollision),
    ],
    palette: { floor, wall, stone, accent, secondary, fog },
    ambient: { color: index < 3 ? "#cbe9e7" : "#adbbdf", intensity: index < 3 ? 1.1 : 0.72 },
    emitters: [
      { id: "west-light", emitterId: "west-lantern", type: index >= 7 ? "brazier" : "lantern", position: [-5.7, 2.7, -6.8], color: accent, intensity: 30, range: 14 },
      { id: "east-light", emitterId: "east-lantern", type: index >= 6 ? "star" : "crystal", position: [5.7, 2.7, -6.8], color: secondary, intensity: 26, range: 14 },
    ],
    decorations: decoration,
  };
});

export function getTempleSpatialLevel(levelId: number): TempleSpatialLevel {
  const level = TEMPLE_SPATIAL_LEVELS.find((entry) => entry.levelId === levelId);
  if (!level) throw new Error("三维关卡不存在。");
  return level;
}
