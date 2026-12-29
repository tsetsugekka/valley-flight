import { channel, deckDistance, groundAt, trail, trailDistance, trailPost, walkDistance, wallX, wallZ } from './terrain.js?v=7';
import { crossing, mouth, reedEdge, suspension } from './reaches.js?v=1';

// Names are attached to visible subjects, never to a task number or nearby waypoint.
// The weights let thin watercourses and distant ridgelines compete with a canopy.
const scenes = {
  peak: ['雪の峰', 'Snow Peaks', 2.15],
  sky: ['夏空', 'Summer Sky', 0.81],
  ridge: ['緑の稜線', 'Green Ridge', 0.92],
  trees: ['森の梢', 'Treetops', 0.74],
  woods: ['深い森', 'Deep Woods', 0.83],
  grove: ['水辺の木立', 'Riverside Grove', 0.9],
  path: ['森の小径', 'Forest Path', 1.75],
  sign: ['森の道しるべ', 'Trail Marker', 3.55],
  boardwalk: ['水辺の木道', 'Wetland Boardwalk', 2.33],
  deck: ['展望デッキ', 'Lookout', 5.8],
  spring: ['湧き水のほとり', 'Spring Pool', 1.84],
  trout: ['渓流の魚影', 'Trout', 180],
  ducks: ['マガモ', 'Mallards', 112],
  isle: ['緑の小島', 'Green Isle', 1.56],
  pond: ['霧の水辺', 'Misty Cove', 1.74],
  mirror: ['立枯れの池', 'Mirror Pond', 1.82],
  rapids: ['森の早瀬', 'Woodland Rapids', 1.93],
  river: ['翡翠の流れ', 'Jade River', 1.59],
  bend: ['銀の河原', 'Silver Bend', 1.68],
  beach: ['白い砂州', 'White Sandbar', 1.49],
  wall: ['川石の護岸', 'Stone Embankment', 2.42],
  rocks: ['岸辺の岩', 'River Stones', 1.22],
  span: ['木の吊り橋', 'Timber Suspension Bridge', 7.4],
  channels: ['二筋の流れ', 'Braided River', 1.57],
  gorge: ['岩間の早瀬', 'Boulder Rapids', 1.93],
  twins: ['中洲の双橋', 'Island Footbridges', 6.2],
  meadow: ['夏の湿原', 'Summer Marsh', 2.18],
  shallows: ['草間の水路', 'Marsh Channels', 1.45],
  lake: ['静かな湖面', 'Still Lake', 1.83],
  crags: ['岩峰', 'Rocky Summit', 2.44],
};
function subject(type, x, y, z, height) {
  if (type === 1) return 'sky';
  if (type === 2) return 'peak';
  if (type === 7) return 'crags';
  if (type === 4) {
    if (z > 216) return 'lake';
    if (z > 199) return 'river';
    if (z > 158) return 'shallows';
    if (z > 129) return 'channels';
    if (z > 101) return 'gorge';
    if (z > 72) return 'channels';
    if (z > 30) return 'river';
    if (z > 15) return 'rapids';
    if (x < -3 && z > -8 && z < 5) {
      const reach = channel(z);
      if (x < reach.x - reach.w - 0.41) return 'spring';
    }
    if (z > 3.5) return 'mirror';
    if (z < -54) return 'bend';
    return z > -14 ? 'pond' : z > -34 ? 'rapids' : 'river';
  }
  if (y > 15 || Math.abs(x) > 29 || z < -101 || z > mouth + 32) return 'ridge';
  if (z > 30 && y >= 0.38) {
    for (const bridge of [suspension, crossing]) {
      if (Math.abs(z - bridge.z) < bridge.width / 2 + 0.54 && Math.abs(x - bridge.x) < bridge.span / 2 + 0.62
        && y <= (bridge === suspension ? 9 : 3.55)) return bridge === suspension ? 'span' : 'twins';
    }
  }
  if (trailDistance(x, z) < .94 && Math.abs(groundAt(x, z) - y) < .41) return 'path';
  if (y >= 0.25 && y <= 1.5 && deckDistance(x, z) < 0.2) return 'deck';
  if (y >= 0.25 && y <= 0.5 && walkDistance(x, z) < 0.77) return 'boardwalk';
  // Classify depth hits on the sign and wire cage, with half a depth
  // sample of tolerance (0.25 m across and 0.625 m along the river).
  if (y >= 0.5 && y <= 1.875 && Math.abs(z - trailPost.z) < 1.36) {
    const dx = x - trailPost.x, dz = z - trailPost.z;
    const depth = dx * Math.sin(trailPost.yaw) + dz * Math.cos(trailPost.yaw);
    if (Math.abs(dx) < 0.22 && Math.abs(dz) < 0.42) return 'sign';
    if (y >= 1.25 && y <= 1.625 && Math.abs(depth + 0.06) < 0.33) return 'sign';
  }
  if (y >= 0.25 && y <= 0.75 && Math.abs(z - wallZ) < 3.2 && Math.abs(x - wallX(z)) < 0.6)
    return 'wall';
  const { x: mid, w, meadow } = channel(z);
  const bank = Math.abs(x - mid) - w;
  if (meadow > 0.18 && y < 1 && (bank > -0.5 || reedEdge(x - mid, z, w) > -0.42)) return 'meadow';
  if (y < 0.66) {
    if (z > 34 && z < 102 && bank < 4.8) return 'beach';
    if (z > 102 && z < 130 && bank < 1.7) return 'rocks';
    if (z < -37 && bank < 5.8) return 'beach';
    if (z > -14 && bank < -0.3) return 'isle';
    if (Math.abs(bank - trail(z, x > mid ? 1 : -1)) < 0.9) return 'path';
    if (bank < 1.1) return 'rocks';
  }
  if (z > -15 && bank < 2 && height < 8) return 'grove';
  return height > 7 || y > 8 ? 'trees' : 'woods';
}

export function photoTitle({ hits, columns }, height, counts) {
  const scores = {};
  let trout = 0, totalFlank = 0, ducks = 0;
  const rows = hits.length / (4 * columns);
  for (let i = 0; i < hits.length; i += 4) {
    const u = (0.5 + ((i / 4) % columns)) / columns - 0.5;
    const v = (0.5 + Math.floor(i / (4 * columns))) / rows - 0.5;
    const type = hits[i] & 7;
    const centre = 1 + 2.3 * Math.exp(-10 * (u * u + v * v));
    if (type === 0) {
      ducks += centre * Math.min(1, 12 * (0.5 - Math.max(Math.abs(u), Math.abs(v))));
      continue;
    }
    const fish = type === 5 || type === 6;
    const key = subject(
      fish ? 4 : type,
      (hits[i + 1] - 128) * 0.25,
      hits[i + 2] / 8,
      ((hits[i] >> 3) * 256 + hits[i + 3]) / 1.6 - 114,
      height,
    );
    scores[key] = (scores[key] || 0) + centre * scenes[key][2];
    if (fish) {
      // A magnified fin clipped by a narrow crop can occupy many
      // samples without revealing a fish inside the composition.
      const margin = 0.5 - Math.max(Math.abs(u), Math.abs(v));
      totalFlank += centre;
      if (type === 5) trout += centre * Math.max(0, Math.min(1, (margin - 0.05) * 10));
    }
  }
  // A few visible scales or a sliver of tail do not make a subject.
  if (ducks > columns * rows * 0.005) scores.ducks = ducks * scenes.ducks[2];
  if (trout > columns * rows * 0.008 && trout > 0.38 * totalFlank) scores.trout = trout * scenes.trout[2];
  // The same wooded backdrop frames the path, lookout and pool. More
  // foliage adds less information once it already fills much of the frame.
  const forestScale = columns * rows * 0.4;
  for (const key of ['woods', 'grove']) {
    if (scores[key]) scores[key] /= 1 + scores[key] / forestScale;
  }
  // Merge nearby forest layers. A sliver at the edge cannot add a second name.
  const ranked = Object.keys(scores).sort((a, b) => scores[b] - scores[a]);
  const chosen = [];
  for (const key of ranked) {
    const same = ['trees', 'woods', 'grove', 'ridge'];
    if (chosen.length && scores[key] < scores[chosen[0]] * 0.46) break;
    if (same.includes(key) && same.includes(chosen[0])) continue;
    chosen.push(key);
    if (chosen.length === 2) break;
  }
  // Canonical order keeps the counter stable if two subjects trade prominence.
  const names = Object.keys(scenes);
  chosen.sort((a, b) => names.indexOf(a) - names.indexOf(b));
  let base = chosen.join('+');
  // The gimbal floats a few millimetres. Near a tie, moving leaf edges must
  // not rename a burst. Keep the first exposure of each distinct composition:
  // a low shot and a top-down shot may both be called "Misty Cove".
  const total = Object.values(scores).reduce((sum, value) => sum + value, 0);
  const mix = names.map((key) => (scores[key] || 0) / total);
  const tolerance = 0.08;
  let nearest = tolerance;
  for (const [name, entry] of counts) {
    if (['trout', 'ducks'].some(k => name.split('+').includes(k) !== chosen.includes(k))) continue;
    for (const reference of entry.frames) {
      const difference = mix.reduce((sum, value, i) => sum + Math.abs(value - reference[i]), 0);
      if (difference < nearest) {
        nearest = difference;
        base = name;
      }
    }
  }
  const entry = counts.get(base) ?? { frames: [], n: 0 };
  if (nearest === tolerance) entry.frames.push(mix);
  counts.set(base, entry);
  const keys = base.split('+');
  const suffix = ++entry.n === 1 ? '' : ' ' + entry.n;
  return {
    ja: keys.map((key) => scenes[key][0]).join('と') + suffix,
    en: keys.map((key) => scenes[key][1]).join(' & ') + suffix,
  };
}
