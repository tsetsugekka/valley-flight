import { boomFraction, braid, crossing, crossings, lowerReach, mouth, reedEdge, suspension } from './reaches.js?v=1';

// The mesh, water shaders and river current all use this same stream bed.
// Negative Y is below the water line. Upstream points towards -Z.
const { sin, cos, abs, max, min, floor } = Math;
const length = 106 + mouth + 47;
export const grid = { width: 52, length, cols: 260, rows: length * 5, minZ: -106 };
export const flightLimits = { upstream: -63, downstream: mouth };
export const trailPost = { x: -6.51, z: -13.31, yaw: 1.04 };
// A spring pool in the left floodplain. Two shallow necks pass beneath
// the trail, one at the shaded intake, the other at the sunny outlet.
export const deck = { x: -17.84, z: -2.88, halfX: 1.63, halfZ: 1.78, y: 0.49 };
export const walks = [
  [[-7.87, -13.17], [-11.24, -12.01], [-14.65, -7.29], [deck.x, -6.22], [deck.x, deck.z - deck.halfZ]],
  [-8.15, -7, -6, -5, -3.95].map(trailPoint),
  [0.26, 1.55, 2.78, 3.76, 4.96].map(trailPoint),
];
function trailPoint(z) {
  const { x, w } = channel(z);
  return [x - w - bankOffset(z, -1) - trail(z, -1), z];
}
const segments = walks.flatMap((path) => path.slice(1).map(([x, z], i) => {
  const [a, b] = path[i], dx = x - a, dz = z - b;
  return { a, b, dx, dz, length2: dx * dx + dz * dz };
}));
export function walkDistance(x, z) {
  if (x > -2.5 || z < -16 || z > 6) return Infinity;
  let d = Infinity;
  for (const { a, b, dx, dz, length2 } of segments) {
    const f = max(0, min(1, ((x - a) * dx + (z - b) * dz) / length2));
    d = min(d, (x - a - f * dx) ** 2 + (z - b - f * dz) ** 2);
  }
  return Math.sqrt(d);
}
export function deckDistance(x, z) {
  return max(abs(x - deck.x) - deck.halfX, abs(z - deck.z) - deck.halfZ);
}
export function springBank(x, z) {
  if (x > -1 || z < -11 || z > 8) return Infinity;
  const edge = 0.27 * sin(x * 1.6 + z * 0.56) + 0.18 * sin(1.92 * z - x) + 0.083 * sin(4 * z + x);
  const pool = Math.hypot(x + 14.1 + 0.6 * sin(z * 0.93), 0.84 * (z + 1.8)) - 4.93;
  const inlet = max(abs(z + 5.87 + 0.23 * sin(x * 1.1)) - 1.14, -x - 13.5, x + 5.25);
  const outlet = max(abs(z - 2.64 - 0.36 * sin(x * 0.7 + 1.9)) - 1.13, -x - 14, x + 1.98);
  return min(pool, inlet, outlet) + edge * 0.68;
}
// Extend the lateral flight corridor only where the wetland widens.
export function westLimit(z, reach = channel(z)) {
  const old = reach.x - reach.w - reach.shelf + 0.43;
  return old + (-20.12 - old) * ramp(-15.9, -9.3, z) * (1 - ramp(2.65, 8.12, z));
}
export const wallZ = -46.8;
export function wallX(z) {
  const { x, w } = channel(z);
  return x + w + 2.94 + 0.24 * sin(0.9 * (z - wallZ));
}
// Root mats carry real dry ground above a flooded grove. The current,
// shadows and grasses use the same elevations as the waterline.
export const tussocks = [
  [3.78, 5.15, 0.86],
  [-2.08, 6.24, 0.63],
  [4.48, 8.46, 0.93],
  [-3.45, 9.11, 1.08],
  [-2.59, 9.62, 0.45],
  [1.73, 10.1, 0.76],
  [-4.05, 12.18, 0.72],
  [-13.67, -5.18, 0.79],
  [-11.34, 1.16, 0.51],
  [-16.47, 2.33, 0.87],
];
const { width, cols, rows, minZ } = grid;
const scale = cols / width;
// Texel centres coincide with the vertices, including both banks.
const half = 0.5 / scale;
export const bedUV = `vec2 bedUV(vec2 xz) {
  return (xz+vec2(${width / 2 + half}, ${-minZ + half}))/vec2(${width + 2 * half}, ${grid.length + 2 * half});
}`;
function ramp(a, b, x) {
  const t = max(0, min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
// Past the playable banks the high-detail ground rolls underneath the
// surrounding foothills. Their overlap hides the outer mesh boundary.
export function valleyRim(x, z) {
  return max(ramp(width * 0.5 - 6, width * 0.5, abs(x)), ramp(minZ + grid.length - 6, minZ + grid.length, z));
}
export function channel(z) {
  if (z >= 15.5) return lowerReach(z);
  const pool = 1 - ramp(8, 21, -z);
  const woods = (1 - pool) * (1 - ramp(33, 46, -z));
  const bar = ramp(33, 49, -z);
  const bend = ramp(55, 81, -z);
  const backwater = ramp(1.8, 6.8, z) * (1 - ramp(10, 16, z));
  const x =
    13.55 * bend -
    21 * ramp(78, 104, -z) -
    10.4 * ramp(5, 23, z) +
    1.14 * sin(z * 0.198) +
    1.21 * sin(z * 0.087) -
    0.48 * pool +
    bar * 2.3 * sin(z * 0.21);
  const w =
    2.57 +
    2.35 * backwater +
    pool * (0.49 + 2.13 * ramp(0, 6, -z)) +
    3.86 * bar -
    3.45 * bend +
    0.29 * sin(0.36 * z) -
    1.13 * ramp(83, 103, -z);
  // Two continuous shelves, widest at the gravel bend.
  const glade = 1.68 * (1 - ramp(1, 5.4, abs(z + 24))) + 1.46 * (1 - ramp(0.8, 4.2, abs(z + 9)));
  const shelf = 3.55 + 0.49 * cos(0.31 * z) + 1.76 * bar + glade;
  // Alternating gravel fans pinch the forest stream, while the two
  // walking paths keep following the higher, older banks.
  const fans = woods * ramp(14, 20, -z) * (1 - ramp(32, 39, -z));
  const leftFan = fans * (0.78 + 0.43 * sin(z * 0.72) + 0.18 * cos(z * 1.35));
  const rightFan = fans * (0.81 - 0.39 * sin(z * 0.72) + 0.22 * sin(z * 1.57));
  const reach = { x, w, woods, bar, shelf, backwater, leftFan, rightFan, lake: 0, meadow: 0 };
  if (z > 10.8) {
    const next = lowerReach(z), t = ramp(10.8, 15.5, z);
    for (const key in reach) reach[key] += (next[key] - reach[key]) * t;
  }
  return reach;
}
// The long axis of the gravel island follows the inside of the bend.
export function sandbar(z, reach = channel(z)) {
  if (z > 65 && z < 160) return braid(z, reach);
  const t = (z + 61.55) / 8.65;
  const x = reach.x - reach.w * (0.49 + 0.052 * sin(4.8 * t));
  const radius = reach.w * (0.306 + 0.026 * cos(6 * t)) * Math.sqrt(max(0, 1 - t * t));
  return { x, radius };
}
export function bankOffset(z, side) {
  return 0.218 * sin(z * 0.72 + side) + 0.124 * cos(1.91 * z - side) + 0.071 * sin(z * 3.154 - side * 1.32);
}
// Short trails recede under the trees. The suspension bridge stays straight
// between its backstays. The lower bridge has a gentler, sloping east bank.
export function trailZ(site, side, run) {
  if (site.z === suspension.z) {
    const turn = ramp(3.2, 10, run);
    return site.z + turn * (side < 0 ? 3.9 : -3.2) + .13 * sin(run * 1.2) * ramp(.3, 3, run);
  }
  return site.z + (side < 0 ? -2.97 : 2.45) * ramp(.46, 7.4, run) + side * .31 * sin(run * .92) * ramp(0, 3, run);
}
// One trail leaves the eastern landing of the lower bridge and fades
// into the shingle. Timber risers sit on the steep part of this grade.
export const risers = [1.84, 2.31, 2.74, 3.13, 3.51, 3.88, 4.28, 4.7, 5.15];
export function beachPath(t) {
  const edge = crossing.x + crossing.span / 2;
  const x = edge + 1.51 + .42 * ramp(0, 2.4, t) - 3.66 * ramp(2.3, 7.9, t);
  const y = crossing.deck - .089 - (crossing.deck - .26) * ramp(.95, 6.6, t);
  return { x, y, z: crossing.z + t };
}
export function trailDistance(x, z) {
  const site = z < (suspension.z + crossing.z) / 2 ? suspension : crossing;
  if (abs(z - site.z) > 8) return Infinity;
  const run = abs(x - site.x) - site.span / 2;
  const offset = z - trailZ(site, x < site.x ? -1 : 1, run);
  const main = Math.hypot(offset, min(0, run) + max(0, run - 6.5));
  const t = z - crossing.z;
  return t > 0 ? min(main, abs(x - beachPath(t).x)) : main;
}
// Use smooth shore outlines for minimum flight height. Gravel and individual
// triangles on the riverbed must never make the camera bob.
export function flightFloor(x, z, reach = channel(z)) {
  const bank = min(springBank(x, z), max(x - reach.x + 0.5 * reach.rightFan, reach.x - x + 0.5 * reach.leftFan) - reach.w);
  let island = -Infinity;
  if (z < -52 || (z > 65 && z < 160)) {
    const bar = sandbar(z, reach);
    island = bar.radius - abs(x - bar.x) - max(0, 0.8 - bar.radius) * 2;
  }
  if (z > 158) island = max(island, reedEdge(x - reach.x, z, reach.w));
  if (z < 15 && (z > 1 || (x < -9 && z > -7))) {
    for (const [px, pz, r] of tussocks) {
      const dz = z - pz;
      island = max(island, r - Math.hypot(x - px + 0.24 * dz, dz / 1.23));
    }
  }
  let level = 0.5 + 0.34 * max(ramp(-1.6, 0.36, bank), ramp(z > 65 ? -0.32 : -0.57, 0.36, island));
  for (const site of crossings) {
    const dz = abs(z - site.z);
    if (dz > 8) continue;
    const edge = abs(x - site.x) - site.span / 2;
    const d = abs(z - trailZ(site, x < site.x ? -1 : 1, edge));
    level += (site.deck + .46 - level) * ramp(-2.23, -.25, edge) * ramp(6.7, 1.44, min(d, dz));
  }
  if (z > 15) {
    const t = z - crossing.z;
    if (t > 0 && t < 6.6) {
      const path = beachPath(t);
      const rise = ramp(0, .8, t) * ramp(6.6, 5.9, t) * ramp(2.02, .86, abs(x - path.x));
      level = max(level, .5 + (path.y + .1) * rise);
    }
    return level;
  }
  // Rise smoothly ahead of the planks and the viewing rail, even at full speed.
  return max(level, 0.5 + 0.41 * ramp(2.23, 0.75, walkDistance(x, z)),
    0.5 + 1.27 * ramp(2.65, 0.27, deckDistance(x, z)));
}
export function trail(z, side) {
  return 1.85 + 0.39 * sin(z * 0.48 + side) + 0.18 * cos(z * 0.76);
}
const heights = new Float32Array((cols + 1) * (rows + 1));
export const tread = new Uint8Array(heights.length);
export const bedMap = new Uint8Array(4 * heights.length);
for (let j = 0; j <= rows; j++) {
  const z = minZ + j / scale;
  const reach = channel(z);
  const { x: mid, w, bar, woods, shelf } = reach;
  const setback = max(0, mid - westLimit(z, reach) - w - shelf + 0.43);
  const ridge = sandbar(z, reach);
  const t = z - crossing.z, descent = t > 0 && t < 7.85 ? beachPath(t) : null;
  // Soil collects above each sleeper and wears away on the downhill side.
  let bench = 0;
  if (descent) for (const step of risers)
    bench += .32 * (step - t) * ramp(.21, .075, abs(step - t));
  const mats = tussocks.filter(([, pz, r]) => abs(pz - z) < r * 1.8);
  for (let i = 0; i <= cols; i++) {
    const x = i / scale - width * 0.5,
      idx = j * (cols + 1) + i;
    const side = x > mid ? 1 : -1;
    const bank = min(abs(x - mid) - w - bankOffset(z, side), springBank(x, z));
    const grain = sin(4.31 * x - 1.45 * z) * sin(3.64 * z + 1.16 * x) + 0.6 * cos(6.2 * x + 3.35 * z);
    const roll = sin(1.42 * x + 0.46 * z) * sin(0.63 * z - 0.51 * x);
    const spring = ramp(7.4, 11.9, -x) * ramp(-10, -6, z) * (1 - ramp(4, 8, z));
    const shoal = 0.27 + 0.035 * sin(0.5 * z) + 0.041 * roll - 0.05 * woods + 0.054 * bar
      + spring * (0.114 + 0.057 * sin(x * 0.86 - z * 0.52));
    const wet = -shoal * (1 - ramp(-2.34, 0.52, bank));
    const dry = (0.186 + 0.025 * roll + 0.042 * sin(0.77 * z + side)) * ramp(-0.36, 1.45, bank);
    const rise = ramp(shelf - 0.3, shelf + 6.5, bank - (side < 0 ? setback : 0))
      * (3.25 + 1.26 * sin(x * 0.45 - z * 0.32) + 0.7 * roll);
    const head = ramp(mouth + 27, mouth + 39, z + roll * 0.52);
    let y = wet + dry + rise + 0.012 * grain + 0.021 * roll + 0.64 * head;
    if (z > 15) {
      const deep = ramp(1.2, 4.6, -bank);
      const shelfLine = 0.62 + 0.2 * sin(x * 0.47 + z * 0.19) + 0.18 * roll;
      y -= deep * (bar * 0.11 + reach.lake * (0.4 + 0.56 * shelfLine));
      // The two bridge approaches rise into their stone abutments.
      for (const bridge of crossings) {
        const dz = abs(z - bridge.z);
        if (dz > 8) continue;
        const run = abs(x - bridge.x) - bridge.span / 2;
        if (run < -1.6) continue;
        const dir = x < bridge.x ? -1 : 1;
        const d = abs(z - trailZ(bridge, dir, run));
        // Keep the centre of the stone footing exposed above the gravel.
        const apron = ramp(.96, .31, dz - bridge.width / 2);
        const face = ramp(-1.34 + .64 * apron, 0, run);
        const slope = bridge === suspension ? .72 : dir > 0 ? 1.18 : .52;
        const grade = bridge.deck - .03 - slope * ramp(.58, 9.6, run);
        const shoulder = ramp(5.8, 1.14, min(dz, d)) * ramp(11.5, 7, run);
        const crown = .032 * d + .045 * roll * ramp(0, 1.7, run) + .012 * grain;
        y += (grade - crown - y) * shoulder * face;
        const width = .56 + .38 * ramp(3.35, .1, run) + .105 * sin(run * 1.42 + bridge.z);
        const edge = d - width + .112 * grain + .17 * roll;
        tread[idx] = Math.round(255 * face * ramp(.43, -.35, edge) * ramp(9, 4.65, run));
      }
      if (descent) {
        const d = abs(x - descent.x);
        const fade = ramp(0, .95, t) * ramp(7.85, 5.6, t);
        const grade = descent.y + bench * ramp(.75, .42, d) + .014 * grain + .017 * roll;
        y += (grade - y) * fade * ramp(1.47, .58, d);
        const wear = ramp(.92, .26, d + .11 * grain + .12 * roll);
        tread[idx] = max(tread[idx], Math.round(242 * fade * wear));
      }
      if (z > 158 && z < 270 && bank < 0) {
        const rim = reedEdge(x - mid, z, w);
        if (rim > -1) y = max(y, min(0.176, rim * 0.385) + 0.024 * roll + 0.014 * grain);
        if (reach.meadow && y < -0.04) {
          const shoal = 0.58 + 0.37 * sin(x * 1.45 - z * 0.51 + roll) + 0.19 * grain;
          bedMap[4 * idx + 1] = Math.round(255 * reach.meadow * ramp(0.28, 1, shoal));
        }
      }
    }
    const fan = side < 0 ? reach.leftFan : reach.rightFan;
    if (fan && bank < 0.88) {
      const lip = bank + fan;
      const gravel = 0.149 + 0.03 * grain + 0.066 * roll - 0.43 * ramp(-0.42, 0.79, -lip);
      y += max(0, gravel - y) * ramp(0, 0.38, fan) * (1 - ramp(0.13, 0.88, bank));
    }
    if (ridge.radius > 0) {
      const inward = ridge.radius - abs(x - ridge.x) + 0.087 * roll + 0.04 * grain;
      const gravel = 0.235 * min(inward, 0.87) + 0.011 * grain + 0.026 * roll - 0.42 * (1 - ramp(0, 0.84, ridge.radius));
      y = max(y, gravel);
    }
    for (const [px, pz, r] of mats) {
      const u = (x - px + 0.24 * (z - pz)) / r, v = (z - pz) / (1.23 * r);
      y = max(y, 0.15 + 0.027 * grain - 0.18 * (u * u + v * v));
    }
    // Pale tongues of spring sand curl along the deeper pools. The same
    // deposit controls bed height, mineral colour and water clarity.
    if (z > -14 && z < 15 && y < -0.045) {
      const bend = x - mid + spring * (14 + mid) + 0.57 * sin(z * 0.77) + roll * 0.37 + grain * 0.128;
      const fork = min(abs(bend - 1.69 * sin(z * 0.28)), abs(bend + 0.63 * w) + 0.18);
      const thickness = 1.19 + roll * 0.47 + 0.44 * sin(1.19 * z + x * 0.93);
      const strand = (1 - ramp(0.06, thickness, fork)) * ramp(0.045, 0.21, -y)
        * (0.65 + 0.35 * cos(z * 0.89 - x * 0.61 + 0.27 * grain))
        * ramp(-14, -9, z) * (1 - ramp(10, 15, z));
      y += strand * 0.043;
      bedMap[4 * idx + 1] = Math.round(strand * 255);
    }
    y += valleyRim(x, z) * (1.11 + 0.16 * roll - y);
    heights[idx] = y;
    bedMap[4 * idx] = Math.round(255 * max(0, min(1, 0.5 - y)));
    bedMap[4 * idx + 2] = Math.round(255 * woods);
    bedMap[4 * idx + 3] = Math.round(255 * ramp(0.02, 0.63, bank + 0.13 * grain) * (1 - bar));
  }
}
// The chase lens can be on a steep bank even when the aircraft is
// over open water. Check the whole sight line, including partly retracted
// positions on the return from behind a pier.
export function chaseFraction(p, lens) {
  const dx = lens.x - p.x, dy = lens.y - p.y, dz = lens.z - p.z;
  let fraction = boomFraction(p, lens);
  const steps = Math.ceil(Math.hypot(dx, dz) / .05);
  for (let i = 0; i < steps * fraction; i++) {
    const before = i / steps, t = (i + 1) / steps;
    const gap = p.y + dy * t - groundAt(p.x + dx * t, p.z + dz * t);
    const margin = .22 + .38 * ramp(.035, .49, t);
    fraction = min(fraction, before + (1 - before) * ramp(margin, margin + .12 + .34 * t, gap));
  }
  return max(.064, fraction);
}

// Linear interpolation on the same triangle diagonal as THREE.PlaneGeometry.
export function groundAt(x, z) {
  const col = max(0, min(cols - 0.001, (x + width * 0.5) * scale));
  const row = max(0, min(rows - 0.001, (z - minZ) * scale));
  const i = floor(col),
    j = floor(row);
  const u = col - i,
    v = row - j;
  const a = i + j * (cols + 1),
    b = a + cols + 1;
  return u + v <= 1
    ? heights[a] * (1 - u - v) + heights[a + 1] * u + heights[b] * v
    : heights[b + 1] * (u + v - 1) + heights[a + 1] * (1 - v) + heights[b] * (1 - u);
}
