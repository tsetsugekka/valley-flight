import { channel, flightFloor, flightLimits, grid, groundAt, westLimit } from './terrain.js?v=7';
import { bridgeBlocked, obstructedSpan } from './reaches.js?v=1';

const { abs, max, min, hypot } = Math;
const { upstream, downstream } = flightLimits;
const gap = (a, b) => hypot(b.x - a.x, b.z - a.z);

export function clearance(y, radius, top) {
  const t = max(0, min(1, (y - top + 0.25) / 0.8));
  return (radius + 0.35) * (1 - t * t * (3 - 2 * t));
}

// Cache the static banks at ten sections per metre. Only the trees
// crossing a section need a height-dependent test for lean and clearance.
const sections = 10;
function banks(z) {
  const reach = channel(z);
  return { left: westLimit(z, reach), right: reach.x + reach.w + reach.shelf - 0.43 };
}
export function flightMap(trunks) {
  return Array.from({ length: (downstream - upstream) * sections + 2 }, (_, i) => {
    const z = upstream + i / sections;
    const near = trunks.filter((tree) => abs(z - tree[1]) <= tree[2] + 0.35 + 0.22 + 1 / sections);
    return { ...banks(z), near };
  });
}
function open(x, z, altitude, map, margin) {
  if (z < upstream || z > downstream || bridgeBlocked(x, altitude, z, margin)) return false;
  const index = (z - upstream) * sections, i = Math.floor(index), t = index - i;
  const a = map[i], b = map[i + 1];
  if (margin) {
    if (x < a.left + (b.left - a.left) * t + margin || x > a.right + (b.right - a.right) * t - margin)
      return false;
  } else {
    const { left, right } = banks(z);
    if (x < left || x > right) return false;
  }
  for (const [base, tz, radius, top, lean] of a.near) {
    const dz = z - tz;
    if (altitude >= top + 0.55 || abs(x - base + lean * altitude) > radius + 0.35 + margin + abs(lean) * max(0, 1.77 - altitude))
      continue;
    const y = altitude >= 1.77 ? altitude : max(altitude, flightFloor(x, z));
    const dx = x - base + lean * y;
    if (dx * dx + dz * dz < (clearance(y, radius, top) + margin) ** 2) return false;
  }
  return true;
}

export function reachable(p, hit, map) {
  if (!hit || (gap(p, hit) < 0.62 && abs(p.y - hit.y) < 0.24)) return false;
  if (obstructedSpan(p, hit)) return false;
  const { x, y, z } = hit;
  // Ignore foliage and vertical faces. Accept exposed stones, boardwalks
  // and the rail where flightFloor already provides extra clearance.
  return y < max(groundAt(x, z) + 0.32, flightFloor(x, z) - 0.18) && open(x, z, p.y, map, 0);
}

// Only search when the direct line is blocked. A short flood over the
// flight corridor finds a way around snags and concave bends in the bank.
const step = 0.32;
const cols = Math.ceil(grid.width / step) + 1;
const cells = cols * (Math.ceil((downstream - upstream) / step) + 1);
const neighbours = [-1, 1, -cols, cols, -cols - 1, -cols + 1, cols - 1, cols + 1];
function centre(i) {
  return { x: (i % cols) * step - grid.width / 2, z: upstream + Math.floor(i / cols) * step };
}
export function plan(start, goal, map) {
  if (!reachable(start, goal, map)) return null;
  const clear = (a, b) => {
    const count = Math.ceil(gap(a, b) / 0.15);
    for (let i = 1; i < count; i++) {
      const u = i / count;
      const margin = min(0.2, 0.07 * min(i, count - i));
      if (!open(a.x + (b.x - a.x) * u, a.z + (b.z - a.z) * u, start.y, map, margin)) return false;
    }
    return true;
  };
  if (clear(start, goal)) return [goal];
  const root = Math.round((start.z - upstream) / step) * cols + Math.round((start.x + grid.width / 2) / step);
  const parent = new Int32Array(cells), queue = new Int32Array(cells);
  parent[root] = -1;
  queue[0] = root;
  let tail = 1;
  for (let head = 0; head < tail; head++) {
    const i = queue[head], pos = centre(i);
    if (i !== root && gap(pos, goal) < 0.7 && clear(pos, goal)) {
      // Pull each straight leg tight. Do not steer through the grid cells.
      const path = [goal];
      let next = pos;
      for (let j = parent[i]; j !== -1; j = parent[j]) {
        const pt = j === root ? start : centre(j);
        if (!clear(pt, path[0])) path.unshift(next);
        next = pt;
      }
      return path;
    }
    for (const offset of neighbours) {
      const j = i + offset;
      if (parent[j] !== 0) continue;
      const pt = centre(j);
      parent[j] = -1;
      if (!open(pt.x, pt.z, start.y, map, 0.22)) continue;
      parent[j] = i;
      queue[tail++] = j;
    }
  }
  return null;
}
