import * as T from './vendor/three.module.min.js';
import { bankOffset, beachPath, channel, groundAt, sandbar, trail, trailDistance, trailZ } from './terrain.js?v=7';
import { crossings, hummocks, mouth, suspension } from './reaches.js?v=1';

const { sin, cos, abs, max, min, PI } = Math;
const tau = PI * 2;

// Each head is a curved stem with either an uneven tuft of cotton or
// six recurved tepals. The plants sway about their own roots in the wind.
function flower(lily) {
  const pos = [], colours = [], indices = [];
  function point(x, y, z, colour, k) {
    pos.push(x + .16 * y * y, y, z + .078 * sin(y * 3.6));
    colours.push(colour.r * k, colour.g * k, colour.b * k);
    return pos.length / 3 - 1;
  }
  const stalk = new T.Color(0x9fba58);
  for (let i = 0; i < 7; i++) {
    const t = i / 6;
    for (let j = 0; j < 3; j++) {
      const a = tau * j / 3;
      const k = point(.006 * cos(a), t, .006 * sin(a), stalk, .28 + .56 * t);
      if (i) {
        const l = j === 2 ? k - 2 : k + 1;
        indices.push(l - 3, k - 3, k, l - 3, k, l);
      }
    }
  }
  const tip = new T.Color(lily ? 0xffce36 : 0xfff9de), base = new T.Color(lily ? 0xd15b0c : 0xc4b997);
  for (let j = 0; j < (lily ? 6 : 11); j++) {
    const a = j * (lily ? PI / 3 : 2.4);
    for (let i = 0; i < 5; i++) {
      const t = i / 4, f = sin(PI * t);
      const r = lily ? .136 * t ** 1.43 : .009 + (.015 + .024 * f) * (.73 + .32 * sin(j));
      const w = (lily ? .027 : .014) * (.16 + f);
      const h = lily ? .146 * t + .079 * f - .084 * t * t + .03 * t * sin(j * 2.5)
        : (.081 + .031 * cos(j * .84)) * t;
      const colour = base.clone().lerp(tip, min(1, t * 1.86));
      for (const side of [-1, 1]) {
        const k = point(r * cos(a) - side * w * sin(a), 1 + h + side * w * .36,
          r * sin(a) + side * w * cos(a), colour, .91 + .32 * t);
        if (i && side === 1) indices.push(k - 3, k - 2, k - 1, k - 1, k - 2, k);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colours, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.userData.blossom = true;
  return geometry;
}

export function floodplain(scene, instances, grass, rocks, plants, noise, breeze) {
  let seed = 3162;
  const roll = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const bloom = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
  bloom.onBeforeCompile = shader => {
    shader.uniforms.breeze = breeze;
    shader.vertexShader = 'uniform float breeze;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', `
      #include <begin_vertex>
      vec2 root=instanceMatrix[3].xz;
      transformed.x+=.079*position.y*position.y*sin(breeze*1.51+dot(root,vec2(.65,.82)));
    `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',
      'outgoingLight+=max(vec3(0.),diffuseColor.rgb-.1)*.41;\n#include <opaque_fragment>');
  };
  const lilies = instances(scene, flower(true), bloom);
  const cotton = instances(scene, flower(false), bloom);
  function sedge(x, z, size, summer = false) {
    const y = groundAt(x, z);
    if (y < -.068) return;
    const tint = new T.Color(summer ? 0x7a8b35 : 0x506532)
      .lerp(new T.Color(summer ? 0xd1cd63 : 0x94a94c), noise(.93 * x, .81 * z))
      .multiplyScalar(.75 + .54 * roll());
    const height = size * (.91 + roll() * .39), angle = tau * roll();
    if (trailDistance(x, z) < .66 + size * .42) return;
    grass.add(x, y - .021, z, size, height, size, tint, 0, angle);
    if (summer && y > .035) {
      const f = noise(1.5 * x, z * .71), yellow = f > .75;
      if (!yellow && (f > .46 || roll() < .3)) return;
      const count = yellow ? 1 : 2 + Math.floor(roll() * 4);
      for (let j = 0; j < count; j++) {
        const px = x + .26 * (roll() - .5), pz = z + .26 * (roll() - .5);
        const l = (.18 + .59 * size) * (.8 + .47 * roll());
        (yellow ? lilies : cotton).add(px, groundAt(px, pz) - .01, pz, l, l, l,
          yellow ? 0xffe6b2 : 0xffffff, .19 * roll(), roll() * tau, .16 * roll());
      }
    }
  }
  const pebble = (x, z, r, shingle) => {
    const y = groundAt(x, z);
    const tint = new T.Color(roll() < .28 ? 0xbaa598 : 0xc3c9cd);
    tint.multiplyScalar((.59 + 1.66 * roll()) * (1 + 1.46 * shingle));
    const w = r * (1.04 + .54 * roll()), h = r * (.44 + .49 * roll());
    const turn = [.4 * roll(), tau * roll(), .22 * roll()];
    if (r >= .056 && trailDistance(x, z) <= .78 + w) return;
    // Keep loose gravel on the gentler sections at the foot of a cut.
    if (y > .15 && crossings.some(b => abs(z - b.z) < 6)) {
      const slope = Math.hypot(groundAt(x + .13, z) - groundAt(x - .13, z),
        groundAt(x, z + .13) - groundAt(x, z - .13)) / .26;
      if (slope > .9) return;
    }
    rocks.add(x, y - r * .143, z, w, h, r, tint, ...turn);
  };
  for (const side of [-1, 1]) {
    for (let i = 0; i < (mouth - 1) * 5; i++) {
      const z = 14 + (i + roll()) / 5;
      const { x, w, shelf, bar, meadow, woods, lake } = channel(z);
      const bank = x + side * (w + bankOffset(z, side));
      const patch = noise(z * .62, side * 11) * .63 + noise(z * .21, side * 3) * .37;
      const gap = trail(z, side);
      const wet = patch > .38 + .45 * bar - .24 * lake - .37 * meadow;
      if (!wet || woods > .66 || bar > .17) {
        const extent = .6 + 2.61 * bar + .76 * woods;
        const delta = extent * roll() - .38;
        const r = .035 + .071 * roll() + .19 * woods * patch;
        for (let j = 0; j < 6 + 10 * bar; j++) {
          const px = bank + side * (delta + (roll() + roll() - 1) * extent * .64);
          pebble(px, z + roll() * 1.61 - .81, (.28 + roll() ** 2) * r, bar);
        }
      }
      if (wet || meadow > .1) {
        const n = 1 + 3.7 * meadow + 1.67 * lake;
        for (let j = 0; j < n; j++) {
          const d = -.11 + roll() * (gap - .43);
          const px = bank + side * d;
          const size = .19 + (.37 + .22 * meadow) * patch + .16 * roll();
          sedge(px, z + roll() - .5, size, meadow > .54);
        }
      }
      if (patch > .37 && roll() > bar * .85) {
        const d = gap + .58 + roll() * (shelf - gap - .47);
        const px = bank + side * d;
        if (i % 4 === 0 && meadow < .62) {
          const fern = roll() < .63;
          if (trailDistance(px, z) > 1) plants.add(px, groundAt(px, z), z, .27 + .56 * patch, fern);
        } else sedge(px, z, .28 + .48 * patch, meadow > .62);
      }
      if (woods > .42) {
        if (i % 3 === 0) {
          const px = bank + side * (.38 + roll() * .29);
          plants.add(px, groundAt(px, z), z, .26 + .51 * patch, true);
        }
        if (i % 5 === 1) {
          const px = bank + side * (shelf + 1.24 + roll() * .87);
          const r = 1.23 + patch * 1.64;
          const tint = new T.Color(0x88847e).lerp(new T.Color(0x6b7652), roll());
          rocks.add(px, groundAt(px, z) + .18, z, r, r * (1.26 + roll() * .51), r, tint,
            roll() * .17, roll() * tau, .22);
        }
      }
    }
    // Bank ends are clothed in low shrubs, stones and ferns. Leave a
    // worn approach to the bridge just behind each tower.
    for (const b of crossings) {
      for (let i = 0; i < 189; i++) {
        const dz = (roll() < .5 ? -1 : 1) * (b.width / 2 + .18 + roll() * 4.16);
        const z = b.z + dz;
        const x = b.x + side * (b.span / 2 - 1.31 + roll() * 3.85);
        if (i % 5 === 0) pebble(x, z, .18 + .23 * roll(), .18);
        else if (i % 4 === 0) {
          const size = .4 + roll() * .47, fern = roll() < .7;
          if (trailDistance(x, z) > 1.04) plants.add(x, groundAt(x, z), z, size, fern);
        } else sedge(x, z, .3 + roll() * .57);
      }
    }
  }
  // The gravel island ends in finer tailings downstream. The second
  // island is older and has a darker, well-established fringe.
  for (const centre of [85, 143.8]) {
    const lower = centre > 100;
    for (let i = 0; i < 1160; i++) {
      const z = centre + (2 * roll() - 1) * (lower ? 10 : 13);
      const { x, radius } = sandbar(z);
      const t = 2 * roll() - 1;
      const px = x + t * (radius + .24);
      const pocket = noise(px * 1.53, z * .74);
      const h = .019 + (.087 + .097 * abs(t)) * roll() ** 2;
      const colonised = lower ? abs(z - 143) > 1.73 && pocket > .34
        : abs(z - 86.1) < 5.6 && pocket > .46 && abs(t) < .93;
      if (colonised && groundAt(px, z) > .04) {
        if (i % 7 === 0) plants.add(px, groundAt(px, z), z, .21 + .37 * pocket, i % 3 === 0);
        else sedge(px, z, .14 + .54 * pocket);
      } else pebble(px, z, h, lower ? .35 : .9);
    }
  }
  for (const [centre, f, r, length] of hummocks) {
    for (let i = 0; i < length * r * 92; i++) {
      const t = roll() * 2 - 1, z = centre + length * t;
      const { x, w } = channel(z);
      const edge = x + f * w - .32 * sin(t * 3 + centre);
      const px = edge + (2 * roll() - 1) * r;
      const density = noise(px * .87, z * 1.23);
      const size = .18 + density * .43 + .19 * roll();
      if (density < .17 && i % 2 === 0) continue;
      sedge(px, z, size, centre < 210);
      if (centre > 210 && groundAt(px, z) > .09 && i % 13 === 0)
        plants.add(px, groundAt(px, z), z, size * 1.32, false);
    }
  }
  // Leafy edges break up the tread as it recedes into the shade.
  for (const b of crossings) for (const side of [-1, 1]) {
    for (let i = 0; i < 174; i++) {
      const run = .15 + 8.35 * roll(), x = b.x + side * (b.span / 2 + run);
      const offset = (roll() < .5 ? -1 : 1) * (.69 + roll() ** 1.5 * 1.92);
      const z = trailZ(b, side, run) + offset;
      if (i % 4 === 0)
        pebble(x, z, .026 + .18 * roll() ** 3, .06);
      else if (abs(offset) > 1.13 && i % 3 === 1)
        plants.add(x, groundAt(x, z), z, .28 + .55 * roll(), roll() < .8);
      else sedge(x, z, .15 + .46 * roll());
    }
  }
  // Exposed cobbles in the wet shallows, larger outcrops where the tall
  // suspension footings meet the bank. Seat each rock in the cut.
  for (const b of crossings) for (const side of [-1, 1]) {
    const high = b === suspension;
    for (let i = 0; i < 48; i++) {
      const dz = (roll() - .5) * (b.width + 2.4);
      const x = b.x + side * (b.span / 2 - 1.09 - roll() * .6), z = b.z + dz;
      const r = .063 + (high ? .16 : .22) * roll() ** 2;
      const tint = new T.Color(0xc5c6bf).lerp(new T.Color(0x8d8170), roll());
      rocks.add(x, groundAt(x, z) - .16 * r, z, r, .66 * r, 1.27 * r, tint, .1, tau * roll(), .27);
    }
    for (const edge of [-1, 1]) {
      for (let i = 0; i < (high ? 26 : 15); i++) {
        const x = b.x + side * (b.span / 2 - 1.62 + 1.1 * roll());
        const z = b.z + edge * (b.width / 2 + .65 + 2.87 * roll());
        const r = .18 + (high ? .52 : .31) * roll() ** 1.5;
        if (trailDistance(x, z) < .8 + r) continue;
        const y = groundAt(x, z);
        const tint = new T.Color(0xaca9a1).lerp(new T.Color(0x778061), roll());
        const foot = groundAt(x - side * r * .46, z);
        rocks.add(x, min(y - .27 * r, foot + .33 * r), z, .89 * r, r, 1.23 * r, tint,
          .49 * roll(), tau * roll(), -.29 * side);
        if (i % 3 === 0) plants.add(x, y, z, .46 + .35 * roll(), true);
      }
    }
  }
  for (let i = 0; i < 84; i++) {
    const { x, z } = beachPath(.4 + roll() * 6.9);
    const side = roll() > .5 ? 1 : -1;
    const px = x + side * (.43 + .73 * roll());
    if (i % 3) pebble(px, z, .022 + .12 * roll() ** 3, 0);
    else sedge(px, z, .19 + .39 * roll());
  }
  lilies.finish();
  cotton.finish();
}
