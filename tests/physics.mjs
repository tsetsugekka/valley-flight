import assert from 'node:assert/strict';
import { bankOffset, beachPath, channel, chaseFraction, deck, flightFloor, flightLimits, grid, groundAt, risers, sandbar,
  trail, trailDistance, trailZ, tread, tussocks, walkDistance, walks, westLimit } from '../assets/terrain.js';
import { localFlow, riverMap } from '../assets/flow.js';
import { flightMap, plan, reachable } from '../assets/navigation.js';
import { distantBedIndices, obstacles, riparian } from '../assets/valley.js';
import { boomFraction, bridgeGap, bridgeBlocked, crossings, hummocks, pierX } from '../assets/reaches.js';
import { swimmingLine } from '../assets/mallards.js';
import { Vector3 } from '../assets/vendor/three.module.min.js';
import { photoTitle } from '../assets/titles.js';
import { arrange } from '../assets/prints.js';

assert.deepEqual(flightLimits, { upstream: -63, downstream: 267 });
const start = { x: 0, y: 0.91, z: 0 }, end = { x: 0, y: 0, z: -8 };
const snag = flightMap([[0, -4, 0.25, 5, 0]]);
assert(!reachable(start, null, snag));
assert(!reachable(start, { ...end, z: -4 }, snag), 'no target inside the snag');
assert(!reachable(start, { ...end, y: 6 }, snag), 'no target in a canopy');
assert(!reachable(start, { ...end, x: 25 }, snag), 'do not clamp to the bank');
assert(!reachable(start, { ...end, z: -64 }, snag), 'do not clamp to the upstream edge');
assert(reachable(start, deck, snag));
assert.deepEqual(plan({ ...start, y: 7 }, end, snag), [end], 'fly above a short snag');
const path = plan(start, end, snag);
assert(path.length > 1 && path.at(-1) === end, 'fly around the trunk to the exact point');
for (const [i, waypoint] of path.entries()) {
  const a = i ? path[i - 1] : start;
  for (let j = 0; j <= 50; j++) {
    const x = a.x + (waypoint.x - a.x) * j / 50;
    const z = a.z + (waypoint.z - a.z) * j / 50;
    assert(Math.hypot(x, z + 4) > 0.6, 'avoid cutting a corner');
  }
}
assert.deepEqual(plan(start, end, flightMap([])), [end]);
for (let z = flightLimits.downstream; z >= flightLimits.upstream; z -= 0.1) {
  const { x, w, shelf } = channel(z);
  assert(groundAt(x, z) < -0.09);
  assert.equal(flightFloor(x, z), 0.5, 'steady low flight down the channel');
  for (const side of [-1, 1]) {
    const lane = x + side * (w + bankOffset(z, side) + trail(z, side));
    assert(groundAt(lane, z) > 0.05 || walkDistance(lane, z) < 0.41, 'dry trail or timber bridge');
    assert(Math.abs(lane - x) < w + shelf - 0.35);
    for (const [cx, cz, r] of obstacles) assert(Math.hypot(cx - lane, cz - z) > r + 0.42);
  }
}

// Follow the timber path from the trail marker to the deck, and both
// crossings of the spring. The old shore at takeoff must stay dry.
assert(groundAt(-5.3, 0) > 0.07);
assert(groundAt(-14, -1.6) < -0.25);
assert(flightFloor(deck.x, deck.z) >= deck.y + 1.25);
for (const [route, path] of walks.entries()) {
  assert(groundAt(...path[0]) > 0.05);
  if (route) assert(groundAt(...path.at(-1)) > 0.05);
  for (let j = 1; j < path.length; j++) {
    const [a, b] = path[j - 1], [c, d] = path[j];
    for (let k = 0; k <= 60; k++) {
      const x = a + (c - a) * k / 60, z = b + (d - b) * k / 60;
      assert(x >= westLimit(z) && flightFloor(x, z) > 0.9);
      for (const [cx, cz, r] of obstacles) assert(Math.hypot(x - cx, z - cz) > r + 0.42);
    }
  }
}

// Every near/far tile pairing must share its whole border. Test away
// from the origin so row stride and offsets cannot accidentally cancel.
{
  const cols = 260, stride = cols + 1, full = [], edge = new Set();
  for (let z = 60; z < 120; z++) {
    for (let x = 65; x < 130; x++) {
      const i = z * stride + x;
      full.push(i, i + stride, i + 1, i + stride, i + stride + 1, i + 1);
    }
  }
  const far = distantBedIndices(full, cols, 65, 60, 130, 120);
  assert(far.length < full.length / 4);
  let area = 0;
  for (let k = 0; k < far.length; k += 3) {
    const [a, b, c] = far.slice(k, k + 3);
    const x = i => i % stride, z = i => Math.floor(i / stride);
    const twice = (x(c) - x(a)) * (z(b) - z(a)) - (x(b) - x(a)) * (z(c) - z(a));
    assert(twice > 0, 'no flipped or empty faces');
    area += twice / 2;
    for (const [u, v] of [[a, b], [b, c], [c, a]])
      if (!edge.delete(v + '/' + u)) edge.add(u + '/' + v);
  }
  assert.equal(area, 65 * 60);
  assert.equal(edge.size, 2 * (65 + 60));
  for (const pair of edge) {
    const [a, b] = pair.split('/').map(Number);
    assert([1, stride].includes(Math.abs(a - b)), 'one cell per border edge');
  }
}

// The distant turns have a continuous wet bed before closing on land, inside the mesh.
for (let z = -98; z <= 293; z += 0.25) {
  const { x, w } = channel(z);
  assert(Math.abs(x) + w < 24 && groundAt(x, z) < -0.08);
}
assert(groundAt(channel(292).x, 292) < 0);
assert(groundAt(channel(309).x, 309) > 0);
// A first flight at the default altitude should follow water for the
// whole length of the new passage without steering assistance.
for (let z = -22; z <= flightLimits.downstream; z += .125) {
  assert(groundAt(0, z) < -.06 && flightFloor(0, z) < .91);
}
for (const [x, z, r, , lean] of riparian) {
  if (z >= -22) assert(Math.abs(x - .91 * lean) > r + .45, 'space for both propellers at launch altitude');
}
// Sample a full circuit, with different phases of the four paddle strokes.
const flock = Array.from({length: 4}, () => new Vector3());
for (let t = 0; t < 136; t += .17) {
  for (let i = 0; i < flock.length; i++) {
    const p = swimmingLine(t, i, flock[i]);
    assert(groundAt(p.x, p.z) < -.25);
    for (let j = 0; j < i; j++) assert(p.distanceTo(flock[j]) > (j === 0 ? .46 : .24));
  }
}

// The propeller envelope, bridge mesh and routing must agree. Medium
// heights remain on the approach, never jumping across the solid deck.
const valley = flightMap(riparian);
for (const { x, z, deck, span, rail } of crossings) {
  const gap = bridgeGap(x, z);
  assert(gap.below > .91 && gap.below < deck - .7);
  assert(gap.above > deck + rail && gap.above < 10);
  const goal = { x, y: 0, z: z + 6 };
  const trip = y => plan({ x, y, z: z - 6 }, goal, valley);
  assert.deepEqual(trip(.91), [goal]);
  assert(!reachable({ x, y: deck, z: z - 6 }, goal, valley), 'no flight cursor through the deck');
  const under = { x, y: .91, z: z + 2 };
  const behind = { x, y: 1.25, z: z - 2 };
  assert(boomFraction(under, behind) > .95, 'maintain distance under the beams');
  assert(chaseFraction(under, behind) > .95, 'open channel needs no terrain correction');
  for (const side of [-1, 1]) {
    const exiting = { x, y: deck, z: z + side * 2 };
    const lens = { x, y: deck + .17, z: z - side * 2 };
    assert(boomFraction(exiting, lens) * 4 < 1, 'keep chase lens on the same side of the rails');
  }
  assert.equal(trip(deck), null);
  assert.deepEqual(trip(10), [goal]);
  assert(bridgeBlocked(x + span / 2, .91, z), 'closed past the tower');
  for (let pz = z - 7; pz < z + 7; pz += .1) {
    for (let px = x - span * .65; px < x + span * .65; px += .1) {
      assert(flightFloor(px, pz) - groundAt(px, pz) > .27, 'clear of the sloping abutment');
    }
  }
}
assert(bridgeBlocked(pierX, .91, crossings[1].z));
assert(!bridgeBlocked(pierX - 2, .91, crossings[1].z));
assert(!bridgeBlocked(pierX + 2, .91, crossings[1].z));
assert(plan({ x: pierX, z: 137, y: .91 }, { x: pierX, z: 149, y: 0 }, valley).length > 1);

// Four dry exits under the trees. Only the lower bridge has a descent to the shingle.
function wearAt(x, z) {
  const density = grid.cols / grid.width;
  return tread[Math.round((z - grid.minZ) * density) * (grid.cols + 1) + Math.round((x + grid.width / 2) * density)];
}
for (const site of crossings) for (const sign of [-1, 1]) {
  let last = site.deck;
  for (let i = 0; i <= 50; i++) {
    const x = site.x + sign * (site.span / 2 + i / 10), z = trailZ(site, sign, i / 10);
    const h = groundAt(x, z);
    assert(h > 1 && Math.abs(last - h) < .06, 'continuous grade at deck and on trail');
    assert(trailDistance(x, z) < .01 && wearAt(x, z) > 180, 'visible path beyond the abutment');
    last = h;
  }
  const end = site.x + sign * (site.span / 2 + 10);
  assert.equal(wearAt(end, trailZ(site, sign, 10)), 0, 'path ends under the canopy');
}
for (let i = 0; i <= 75; i++) {
  const { x, y, z } = beachPath(i / 10);
  const h = groundAt(x, z);
  assert(h > 0 && flightFloor(x, z) > h + .27, 'dry, clear descent');
  if (i > 12 && i < 60) assert(Math.abs(y - h) < .05 && wearAt(x, z) > 180, 'wood retained in the slope');
  if (i === 75) assert(h < .15 && wearAt(x, z) < 36, 'shingle at the foot of the steps');
}
assert.equal(wearAt(crossings[0].span / 2 + 1.5, crossings[0].z + 4), 0);
for (const t of risers) {
  const { x, y, z } = beachPath(t);
  for (const u of [-.55, 0, .55]) {
    assert(Math.abs(groundAt(x + u, z) - y) < .065, 'risers anchored across the path');
    assert(groundAt(x + u, z - .1) > groundAt(x + u, z + .1), 'fill retained uphill');
  }
}
// Turning away from a landing can put the follow camera inside the new slope.
// The full and partially extended boom both need clearance during recovery.
for (const [x, z, yaw] of [[-6.5, 60, 255], [4.5, 140, 60], [8, 59.5, 105], [5, 140.5, 75]]) {
  const p = new Vector3(x, Math.max(.91, flightFloor(x, z)), z);
  for (const length of [4.18, 5.96]) {
    const a = yaw * Math.PI / 180;
    const lens = p.clone().add(new Vector3(length * Math.sin(a), .5, length * Math.cos(a)));
    const fraction = chaseFraction(p, lens);
    assert(fraction < 1, 'pull in before entering the bank');
    for (let i = 0; i <= 40; i++) {
      const point = p.clone().lerp(lens, fraction * i / 40);
      assert(point.y - groundAt(point.x, point.z) > .2);
    }
  }
}

// The GPU subject pass packs surface type and world position in four bytes.
const sky = [1, 0, 0, 0],
  peak = [2, 0, 0, 0],
  water = [4, 128, 0, 106],
  sand = [3, 164, 1, 106];
const counts = new Map();
function nameOf(...row) {
  return photoTitle({ hits: Uint8Array.from(row.flat()), columns: row.length }, 12, counts);
}
assert.deepEqual(nameOf(sky, sky, sky), { ja: '夏空', en: 'Summer Sky' });
assert.deepEqual(nameOf(water, water, sand, sand), {
  ja: '翡翠の流れと白い砂州',
  en: 'Jade River & White Sandbar',
});
assert.deepEqual(nameOf(sand, sand, water, water), {
  ja: '翡翠の流れと白い砂州 2',
  en: 'Jade River & White Sandbar 2',
});
assert.deepEqual(nameOf(sky, peak, peak, peak, peak, peak), { ja: '雪の峰', en: 'Snow Peaks' });
assert.deepEqual(nameOf(sky, sky, sky), { ja: '夏空 2', en: 'Summer Sky 2' });
assert.deepEqual(nameOf(sky, sky, sky), { ja: '夏空 3', en: 'Summer Sky 3' });
// A new framing can share a name with an earlier, quite different shot.
// One leaf at the edge then moves a second subject across the 46% threshold.
const treetop = [3, 128, 80, 106];
const edge = [...Array(16).fill(water), ...Array(16).fill(treetop)];
assert.equal(nameOf(water).en, 'Jade River');
assert.equal(nameOf(...edge.slice(0, -1), water).en, 'Jade River 2');
assert.equal(nameOf(...edge).en, 'Jade River 3');
assert.equal(nameOf(water).ja, '翡翠の流れ 4');
assert.deepEqual(nameOf([3, 102, 12, 161]), { ja: '森の道しるべ', en: 'Trail Marker' });
assert.deepEqual(nameOf([3, 172, 4, 108]), { ja: '川石の護岸', en: 'Stone Embankment' });
assert.equal(nameOf([3, 174, 4, 108]).en, 'White Sandbar');
assert.equal(nameOf([4, 128, 0, 195]).en, 'Mirror Pond');
assert.equal(nameOf([4, 128, 0, 86]).en, 'Silver Bend');
assert.equal(nameOf([3, 57, 4, 178]).en, 'Lookout');
assert.equal(nameOf([3, 83, 4, 163]).en, 'Wetland Boardwalk');
const pool = [4, 72, 0, 180], trout = [5, 72, 0, 180];
assert.equal(nameOf(pool).en, 'Spring Pool');
assert.equal(nameOf(trout, ...Array(255).fill(pool)).en, 'Spring Pool 2');
assert.equal(nameOf(...Array(127).fill(pool), trout, trout, ...Array(127).fill(pool)).en, 'Spring Pool & Trout');
assert.equal(nameOf(trout).en, 'Trout');
// Z must not wrap to the former edge of the map at 46 or 206 metres.
for (const [kind, x, y, z, name] of [
  [3, 12, 3.25, 57, 'Forest Path'],
  [3, 0, 4, 57, 'Timber Suspension Bridge'], [4, 4, 0, 86, 'Braided River'],
  [4, -2, 0, 117, 'Boulder Rapids'], [3, -2.8, 2.8, 143, 'Island Footbridges'],
  [3, -2, .5, 172, 'Summer Marsh'], [4, 1, 0, 184, 'Marsh Channels'],
  [4, -1, 0, 244, 'Still Lake'], [7, 21, 43, 385, 'Rocky Summit'], [0, -1, .125, 238, 'Mallards'],
]) {
  const station = Math.round((z + 114) * 1.6);
  const hit = [kind + 8 * (station >> 8), 128 + 4 * x, 8 * y, station & 255];
  assert.equal(nameOf(hit).en, name);
  assert.equal(nameOf(hit).en, name + ' 2');
}
const lake = [20, 128, 0, 48], plumage = [16, 121, 1, 49];
assert.equal(nameOf(plumage, ...Array(320).fill(lake)).en, 'Still Lake 3');
assert.equal(nameOf(...Array(59).fill(lake), plumage, ...Array(59).fill(lake)).en, 'Mallards & Still Lake');
// A magnified fish clipped to a sliver across the very top of a 21:9 frame.
const clipped = [...Array(64).fill(trout), ...Array(32 * 30).fill(pool)];
assert.equal(photoTitle({ hits: Uint8Array.from(clipped.flat()), columns: 32 }, 1.4, counts).en, 'Spring Pool 3');
const glare = [6, 72, 0, 180];
assert.equal(nameOf(pool, glare, glare, trout, glare, glare, pool).en, 'Spring Pool 4');

// A narrow landmark in the trees still distinguishes successive views.
const forest = [3, 58, 31, 180], deckHit = [3, 57, 4, 178], pathHit = [3, 83, 4, 163];
function framed(centre, width, start = 48) {
  const strip = Array(100).fill(forest);
  strip.fill(centre, start, start + width);
  return photoTitle({ hits: Uint8Array.from(strip.flat()), columns: strip.length }, 2.3, new Map());
}
assert.equal(framed(pathHit, 6).en, 'Deep Woods & Wetland Boardwalk');
assert.equal(framed(deckHit, 3).en, 'Deep Woods & Lookout');
assert.equal(framed(pool, 8).ja, '深い森と湧き水のほとり');
assert.equal(framed(deckHit, 1, 0).en, 'Deep Woods');

// Widescreen, portrait and mixed sets keep all five uncropped images.
for (const ratios of [[2.33, 2.33, 2.33, 2.33, 2.33], [0.46, 2.33, 0.46, 1, 2.33], [1.6, 0.46, 0.46, 2.33, 0.46]]) {
  const { width, height, boxes } = arrange(ratios.map((width) => ({ width, height: 1 })));
  assert.equal(Math.max(width, height), 2880);
  assert.equal(boxes.length, 5);
  for (const [i, [x, y, w, h]] of boxes.entries()) {
    assert(x > 0 && y > 0 && x + w < width && y + h < height);
    assert(Math.abs(w - ratios[i] * h) < 2);
    for (const [a, b, c, d] of boxes.slice(0, i)) {
      assert(x + w < a || y + h < b || a + c < x || b + d < y);
    }
  }
}

// Compare the flanks and the lee of the same rock to an unobstructed flow.
const base = riverMap([]),
  islet = riverMap([[-0.5, -0.5, 0.56]]);
function read(map, x, z) {
  const i = Math.floor((x - map.left) / map.cell),
    j = Math.floor((z - map.bottom) / map.cell);
  const k = 4 * (i + j * map.width);
  return [(map.data[k] - 128) / 40, (map.data[k + 1] - 128) / 40, map.data[k + 2], map.data[k + 3]];
}
for (const [x, z] of tussocks) {
  assert(groundAt(x, z) > 0.09 && flightFloor(x, z) >= 0.83);
  assert.equal(read(base, x, z)[3], 0);
}
for (let z = -55; z >= -67; z -= 0.1) {
  const { x, w } = channel(z);
  const bar = sandbar(z);
  const side = 0.5 * (x - w - bankOffset(z, -1) + bar.x - bar.radius);
  assert(groundAt(bar.x, z) > 0.1 && flightFloor(bar.x, z) >= 0.83);
  assert.equal(read(base, bar.x, z)[3], 0);
  for (const px of [x, side]) {
    assert(groundAt(px, z) < -0.025 && read(base, px, z)[3] === 255, 'both arms carry water');
  }
}
for (const z of [80, 85, 90, 139, 143, 148]) {
  const { x, w } = channel(z), bar = sandbar(z);
  const arm = (bar.x + Math.sign(bar.x - x) * (bar.radius + w) + x) / 2;
  assert.equal(read(base, bar.x, z)[3], 0);
  for (const u of [x, arm]) assert(read(base, u, z)[1] > .08 && read(base, u, z)[3] === 255);
}
for (const [z, f] of hummocks) {
  const { x, w } = channel(z);
  assert(groundAt(x + f * w, z) > .06 && read(base, x + f * w, z)[3] === 0);
}
const current = z => Math.hypot(...read(base, channel(z).x, z).slice(0, 2));
assert(current(111) > current(88) && current(88) > current(175) && current(175) > current(245));
assert(current(245) <= .06);
const spring = read(base, -14, -1.6);
assert(spring[3] === 255 && Math.hypot(spring[0], spring[1]) < 0.08);
assert(read(base, -9.4, -6)[0] < -0.05 && read(base, -7, 2.5)[0] > 0.05);
assert(read(base, channel(8).x, 8)[1] < read(base, channel(-25).x, -25)[1] * 0.3);
assert.deepEqual(read(islet, -0.5, -0.5), [0, 0, 0, 0]);
assert(read(islet, -1.3, -1.2)[0] < read(base, -1.3, -1.2)[0]);
assert(read(islet, 0.3, -1.2)[0] > read(base, 0.3, -1.2)[0]);
assert(read(islet, 0.3, -0.5)[1] > read(base, 0.3, -0.5)[1]);
assert(read(islet, -0.5, 0.3)[1] < read(base, -0.5, 0.3)[1] * 0.5);
const flow = localFlow(islet);
function step(count) {
  for (let i = 0; i < count; i++) flow.update(1 / 36, { x: 0, z: 0 });
}
function patch(x, z) {
  return read({ data: flow.data, width: flow.n, left: flow.x, bottom: flow.z, cell: base.cell }, x, z);
}
step(36);
const calm = patch(0.87, 0);
flow.impact(0.87, 0, 0.82, 0.4, -0.76);
step(1);
const kick = patch(0.87, 0);
assert(kick[2] > calm[2] + 130 && kick[1] < calm[1]);
step(144);
assert(patch(0.87, 0)[2] < kick[2] * 0.15);
assert.deepEqual(patch(-0.5, -0.5), [0, 0, 0, 0]);
flow.reset();
flow.update(1 / 60, { x: 5.2, z: 0 });
assert.deepEqual(patch(5.2, 0), [0, 0, 0, 0]);
console.log(
  'Trails, bridges, split channels, meadow, lake, currents, photo titles, bursts and photo sets OK',
);
