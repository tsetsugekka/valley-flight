// Distances are measured along the valley axis. The floodplain stays
// inside the original 52 m strip, including both trails and their banks.
const { abs, max, min, sin, cos, sqrt } = Math;
export const mouth = 267;
export const suspension = { z: 57, x: 0, span: 19.2, deck: 3.37, rail: 0.99, width: 2.34 };
export const crossing = { z: 143, x: -2.8, span: 18.4, deck: 2.32, rail: 0.85, width: 1.98 };
export const crossings = [suspension, crossing];
export const pierX = -6.1;
export const cableHeight = dx => suspension.deck + 1.47 + 3.04 * (2 * dx / suspension.span) ** 2;

// A bridge has two disjoint passages. Use the same cross-section for
// steering, altitude presets and the click-to-fly search. The guard band
// includes the propellers, the short outriggers and the central stone pier.
export function bridgeGap(x, z, margin = 0) {
  for (const site of crossings) {
    const hanging = site === suspension;
    if (abs(z - site.z) > site.width / 2 + .73 + margin) continue;
    const dx = abs(x - site.x) + margin;
    const blocked = dx > site.span / 2 - 1.9 || (!hanging && abs(x - pierX) < 1.09 + margin);
    const top = hanging ? cableHeight(min(site.span / 2, dx + .49)) + .69 : site.deck + site.rail + .55;
    return { below: blocked ? 0 : site.deck - .89, above: top };
  }
  return null;
}
export function bridgeBlocked(x, y, z, margin = 0) {
  const gap = bridgeGap(x, z, margin);
  return gap !== null && y > gap.below && y < gap.above;
}

// A point across an entire span cannot be reached at deck height, even
// by going around a pier. Use the widest opening for the preview as well.
export function obstructedSpan(p, goal) {
  for (const site of crossings) {
    const half = site.width / 2 + .73;
    if (min(p.z, goal.z) >= site.z + half || max(p.z, goal.z) <= site.z - half) continue;
    const gap = bridgeGap(site.x, site.z);
    if (p.y > gap.below && p.y < gap.above) return gap;
  }
  return null;
}

// Sweep the chase boom from the aircraft outwards. A soft margin before
// contact brings the lens closer even on a diagonal pass around a pier.
// The gimbal and the physical flight envelope are independent of the boom.
export function boomFraction(p, lens) {
  const dx = lens.x - p.x, dy = lens.y - p.y, dz = lens.z - p.z;
  let fraction = 1;
  for (const bridge of crossings) {
    if (abs(bridge.z - p.z) > abs(dz) + 3) continue;
    const high = bridge === suspension;
    const steps = Math.ceil(Math.hypot(dx, dy, dz) / .06);
    for (let i = 1; i <= steps && i / steps < fraction; i++) {
      const t = i / steps, x = p.x + dx * t, y = p.y + dy * t;
      const u = abs(x - bridge.x), v = abs(p.z + dz * t - bridge.z) - bridge.width / 2;
      const top = high ? cableHeight(min(u, bridge.span / 2)) + .16 : bridge.deck + bridge.rail + .14;
      let distance = max(v - (high ? .32 : .13), bridge.deck - .46 - y, y - top, u - bridge.span / 2 - .23);
      if (!high) distance = min(distance, max(v - .47, abs(x - pierX) - .72, y - 1.9));
      distance = min(distance, max(v - .54, bridge.span / 2 - u - .9, y - bridge.deck));
      const softness = .14 + .55 * t;
      fraction = min(fraction, t + (1 - t) * ease(.154, .154 + softness, distance));
    }
  }
  return max(.064, fraction);
}

// z, centre, half-width, dry shelf. Monotone cubic interpolation avoids a
// kink in the current at the transition between a straight and a bend.
const profile = [
  [10, -1, 5.4, 3.5], [16, -1.85, 3.43, 3.6], [23, -1.29, 2.98, 3.85],
  [32, .56, 4.03, 4.2], [41, 2.33, 5.24, 4.86], [51, 0, 7.31, 5.75],
  [57, 0, 7.38, 5.9], [62, 0, 7.22, 5.78], [71, 3.35, 7.45, 5.21],
  [81, 5.91, 8.2, 4.62], [93, 1.11, 8.61, 4.88], [104, -2.08, 4.03, 4.54],
  [111, -1.53, 3.43, 4.72], [119, .63, 3.61, 3.96], [125, 0.44, 4.39, 3.97],
  [134, -2.01, 6.96, 4.45], [140, -2.8, 7.68, 4.6], [148, -2.8, 7.23, 4.78],
  [158, 1.2, 4.16, 4.4], [169, 1.42, 6.24, 6.11], [180, 1.23, 7.64, 7.0],
  [188, -1.86, 7.37, 6.78], [197, -1.34, 5.46, 5.43], [207, 1.43, 3.21, 4.35],
  [214, 2.22, 3.96, 4.04], [224, 1.73, 7.81, 4.8], [237, -1.24, 12.47, 4.71],
  [247, -2.39, 12.95, 4.91], [259, 0.66, 11.47, 4.49], [270, 2.85, 9.75, 4.4],
  [277, 5.24, 6.36, 4.16], [286, 9.21, 3.36, 3.9], [300, -0.8, 1.76, 3.9],
  [310, -3.45, 1.35, 3.9],
];
const tangents = profile.map((row, i) => row.map((v, k) => {
  const a = profile[i - 1], b = profile[i + 1];
  if (!a || !b || k === 0) return 0;
  const l = (v - a[k]) / (row[0] - a[0]), r = (b[k] - v) / (b[0] - row[0]);
  return l * r > 0 ? 2 * l * r / (l + r) : 0;
}));

export function ease(a, b, x) {
  const u = max(0, min(1, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
}
export function lowerReach(z) {
  let i = 0;
  while (i + 2 < profile.length && profile[i + 1][0] < z) i++;
  const a = profile[i], b = profile[i + 1], l = b[0] - a[0];
  const t = max(0, min(1, (z - a[0]) / l)), s = t * t * (3 - 2 * t);
  const at = k => a[k] + (b[k] - a[k]) * s
    + l * (tangents[i][k] * (1 - t) - tangents[i + 1][k] * t) * t * (1 - t);
  const wild = ease(2, 8, min(abs(z - suspension.z), abs(z - crossing.z)));
  const x = at(1) + wild * (0.33 * sin(z * 0.41) + 0.19 * sin(z * 0.247));
  const w = at(2) + wild * (0.21 * cos(z * 0.55) + 0.24 * sin(z * 0.36));
  const bar = ease(28, 46, z) * ease(110, 91, z) + 0.48 * ease(122, 139, z) * ease(162, 148, z);
  const woods = 0.61 * ease(12, 19, z) * ease(37, 24, z)
    + ease(97, 106, z) * ease(133, 120, z) + 0.44 * ease(196, 206, z) * ease(221, 211, z);
  const meadow = ease(152, 167, z) * ease(206, 192, z);
  const lake = ease(212, 234, z);
  return { x, w, shelf: at(3), bar, woods, meadow, lake,
    backwater: 0.94 * meadow + 1.47 * lake, leftFan: 0, rightFan: 0 };
}

// The river forks off centre, keeping an open channel through both braids.
export function braid(z, reach) {
  const fork = z < 115;
  const t = fork ? (z - 85) / 13.2 : (z - 143.8) / 10.2;
  const x = reach.x + (fork ? 1 : -1) * (reach.w * (fork ? 0.422 : 0.431) + 0.25 * sin(4.8 * t));
  const radius = (fork ? 2.16 + 0.33 * sin(4 * t) : 1.81 + 0.24 * cos(5 * t)) * sqrt(max(0, 1 - t * t));
  return { x, radius };
}

// A pair of summer marsh channels and the reed tongues at the lake inlet.
export const hummocks = [
  [162.8, -0.64, 1.05, 2.94], [165.5, 0.67, 1.09, 4.41],
  [172.5, -0.55, 1.69, 6.94], [178.1, 0.5, 1.45, 5.38],
  [182.6, -0.67, 1.32, 3.85], [185.8, 0.46, 1.05, 4.63],
  [191.1, -0.51, 1.76, 5.21], [194.6, 0.61, 1.14, 4.18],
  [221.8, 0.71, 1.04, 3.56], [228.24, -0.63, 1.15, 3.43],
  [244.3, 0.79, 1.46, 3.69], [263.77, -0.78, 1.64, 3.71],
];
export function reedEdge(dx, z, w) {
  let edge = -10;
  for (const [pz, f, r, l] of hummocks) {
    const t = (z - pz) / l;
    if (abs(t) > 1.45) continue;
    const u = (dx - w * f + 0.32 * sin(t * 3 + pz)) / r;
    edge = max(edge, r * (1 - Math.hypot(u, t)));
  }
  return edge;
}
