export type GroundPoint = { x: number; z: number };
export interface GroundObstacle { minX: number; maxX: number; minZ: number; maxZ: number }
export interface NavigationRoom { width: number; depth: number; obstacles: GroundObstacle[] }
export const PLAYER_RADIUS = 0.32;

export function canStand(room: NavigationRoom, p: GroundPoint, radius = PLAYER_RADIUS): boolean {
  return Number.isFinite(p.x) && Number.isFinite(p.z)
    && Math.abs(p.x) <= room.width / 2 - radius && Math.abs(p.z) <= room.depth / 2 - radius
    && !room.obstacles.some(b => p.x > b.minX - radius && p.x < b.maxX + radius && p.z > b.minZ - radius && p.z < b.maxZ + radius);
}

export function moveOnGround(room: NavigationRoom, from: GroundPoint, dx: number, dz: number): GroundPoint {
  const result = { ...from };
  // Separate axes avoid tunnelling and let the player slide past a pillar.
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.12));
  for (let i = 0; i < steps; i++) {
    const x = { x: result.x + dx / steps, z: result.z };
    if (canStand(room, x)) result.x = x.x;
    const z = { x: result.x, z: result.z + dz / steps };
    if (canStand(room, z)) result.z = z.z;
  }
  return result;
}

/** Move the final few centimetres too: a nearby point can still be on the
 * occluded side of a prop. Never finish a route before its endpoint is reached. */
export function advanceGroundWaypoint(room: NavigationRoom, from: GroundPoint, waypoint: GroundPoint, maxStep: number): { position: GroundPoint; reached: boolean; blocked: boolean } {
  const distance = Math.hypot(waypoint.x - from.x, waypoint.z - from.z);
  const step = Math.min(distance, Math.max(0, maxStep));
  const position = distance > 1e-8 && step > 0
    ? moveOnGround(room, from, (waypoint.x - from.x) / distance * step, (waypoint.z - from.z) / distance * step)
    : { x: from.x, z: from.z };
  const reached = Math.hypot(waypoint.x - position.x, waypoint.z - position.z) < 1e-6;
  const blocked = !reached && step > 1e-6 && Math.hypot(position.x - from.x, position.z - from.z) < 1e-8;
  return { position, reached, blocked };
}

export function findGroundPath(room: NavigationRoom, start: GroundPoint, requested: GroundPoint): GroundPoint[] {
  const cell = 0.45;
  const cols = Math.floor(room.width / cell), rows = Math.floor(room.depth / cell);
  const point = (id: number) => ({ x: (id % cols + 0.5) * cell - room.width / 2, z: (Math.floor(id / cols) + 0.5) * cell - room.depth / 2 });
  const nearest = (p: GroundPoint) => {
    let id = -1, distance = Infinity;
    for (let i = 0; i < cols * rows; i++) {
      const q = point(i), d = (q.x - p.x) ** 2 + (q.z - p.z) ** 2;
      if (d < distance && canStand(room, q)) { id = i; distance = d; }
    }
    return id;
  };
  const origin = nearest(start), destination = nearest(requested);
  if (origin < 0 || destination < 0) return [];
  const open = new Set([origin]), previous = new Map<number, number>();
  const cost = new Map([[origin, 0]]);
  const heuristic = (id: number) => Math.abs(id % cols - destination % cols) + Math.abs(Math.floor(id / cols) - Math.floor(destination / cols));
  while (open.size) {
    let best = -1, score = Infinity;
    for (const id of open) { const value = cost.get(id)! + heuristic(id); if (value < score) { best = id; score = value; } }
    if (best === destination) {
      const route: number[] = [best];
      while (previous.has(route[0])) route.unshift(previous.get(route[0])!);
      return route.slice(1).map(point);
    }
    open.delete(best);
    const x = best % cols, z = Math.floor(best / cols);
    for (const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      if (x + dx < 0 || x + dx >= cols || z + dz < 0 || z + dz >= rows) continue;
      const next = best + dx + dz * cols;
      if (!canStand(room, point(next))) continue;
      const value = cost.get(best)! + 1;
      if (value < (cost.get(next) ?? Infinity)) { cost.set(next, value); previous.set(next, best); open.add(next); }
    }
  }
  return [];
}
