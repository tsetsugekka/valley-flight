import * as T from './vendor/three.module.min.js';
import { deck, groundAt, walks } from './terrain.js?v=7';

const V = T.Vector3;
const { sin, cos, min, max, PI } = Math;

// Sawn cedar. A knot bends the same annual rings that run along the board.
// Every cut uses its own section of the stock, including the upright posts.
function cedar(noise) {
  const size = 768, pixels = new Uint8Array(4 * size * size);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = i / size, y = j / size;
      const dx = (x * 3) % 1 - 0.5;
      const row = Math.floor(y * 7);
      const dy = y * 7 - row - 0.19 - 0.6 * noise(row, Math.floor(x * 3));
      const knot = Math.exp(-62 * (dx * dx + dy * dy * 0.7));
      const v = y + 0.009 * noise(5 * x, 9 * y) + 0.017 * dy * knot * 10;
      const band = noise(5 * x, v * 93);
      const rings = 0.5 + 0.5 * sin(894 * v + band * 4.6);
      const scratch = noise(11 * x, v * 341);
      const l = 81 + 46 * band + 30 * noise(x * 23, v * 81) + 39 * scratch
        - 26 * rings ** 5 - 48 * knot + 33 * noise(i * 0.8, j * 0.88);
      const wash = 0.45 + 0.55 * noise(7 * x, y * 19);
      const k = 4 * (i + size * j);
      pixels[k] = l + 20 * wash;
      pixels[k + 1] = l - 4;
      pixels[k + 2] = l - 25 * wash;
      pixels[k + 3] = 255;
    }
  }
  const wood = new T.DataTexture(pixels, size, size);
  wood.colorSpace = T.SRGBColorSpace;
  wood.wrapS = wood.wrapT = T.RepeatWrapping;
  wood.generateMipmaps = true;
  wood.minFilter = T.LinearMipmapLinearFilter;
  wood.magFilter = T.LinearFilter;
  wood.anisotropy = 8;
  wood.needsUpdate = true;
  return wood;
}

export function boardwalk(scene, shade, noise) {
  const positions = [], colors = [], uv = [], bolts = [];
  const up = new V(0, 1, 0);
  const lerp = (a, b, t) => a.clone().lerp(b, t);
  let seed = 4901;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  function face(a, b, c, d, tint) {
    const w = min(0.97, a.distanceTo(b) / 2.45), h = min(0.97, a.distanceTo(d) / 1.08);
    const x = 0.01 + rand() * (0.98 - w), y = 0.01 + rand() * (0.98 - h);
    for (const p of [a, b, c, a, c, d]) {
      positions.push(p.x, p.y, p.z);
      const tone = tint * (0.47 + 0.53 * T.MathUtils.smoothstep(p.y, -0.06, 0.32));
      colors.push(tone, tone * 0.967, tone * 0.91);
      uv.push(p === b || p === c ? x + w : x, p === c || p === d ? y + h : y);
    }
  }
  // The four corners can be mitered so there is no overlap in a turn.
  function plank(a, b, c, d, depth, tint, bevel = 0) {
    const lower = [a, b, c, d].map((p) => p.clone().addScaledVector(up, -depth));
    const rim = [a, b, c, d].map((p) => p.clone().addScaledVector(up, -bevel));
    const top = bevel ? [lerp(a, d, 0.034), lerp(b, c, 0.034), lerp(c, b, 0.034), lerp(d, a, 0.034)] : rim;
    face(...top, tint);
    face(...lower, tint * 0.46);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      face(rim[i], rim[j], lower[j], lower[i], tint * 0.73);
      if (bevel) face(top[i], top[j], rim[j], rim[i], tint * 1.07);
    }
  }
  function beam(a, b, width, depth, tint) {
    const n = new V().subVectors(b, a).cross(up).setLength(width / 2);
    plank(a.clone().sub(n), b.clone().sub(n), b.clone().add(n), a.clone().add(n), depth, tint);
  }
  function pier(at, radius, railing = false) {
    const bottom = groundAt(at.x, at.z) - 0.14;
    const sides = Array.from({ length: 4 }, (_, i) => {
      const angle = (i + 0.5) * PI / 2;
      return at.clone().add(new V(radius * cos(angle), 0, radius * sin(angle)));
    });
    for (let i = 0; i < 4; i++) {
      const a = sides[i], b = sides[(i + 1) % 4];
      face(a, a.clone().setY(bottom), b.clone().setY(bottom), b, 0.56);
    }
    face(...sides, 0.9);
    shade(at.x, at.z, 0.32, 0.76);
    if (railing) {
      const cap = at.clone().addScaledVector(up, 0.008);
      beam(cap.clone().add(new V(-0.085, 0, 0)), cap.clone().add(new V(0.085, 0, 0)), 0.17, 0.032, 0.31);
    }
  }

  function boards(path, halfWidth, platform = false, approach = false) {
    const run = path.map(([x, z]) => new V(x, deck.y, z));
    const ends = run.map((p, i) => {
      const n = (a, b) => new V().subVectors(b, a).cross(up).normalize();
      const before = i ? n(run[i - 1], p) : n(p, run[1]);
      const after = i < run.length - 1 ? n(p, run[i + 1]) : before;
      const miter = before.clone().add(after).normalize();
      miter.multiplyScalar(halfWidth / miter.dot(before));
      if (!platform && (i === 0 || (i === run.length - 1 && !approach)))
        p.y = max(0.21, groundAt(p.x, p.z) + 0.082);
      return [p.clone().sub(miter), p.clone().add(miter)];
    });
    const runners = platform ? [0.06, 0.35, 0.65, 0.94] : [0.14, 0.86];
    for (let i = 1; i < run.length; i++) {
      const [a, b] = ends[i - 1], [d, c] = ends[i];
      const length = run[i].distanceTo(run[i - 1]);
      const count = Math.round(length / 0.192);
      for (let j = 0; j < count; j++) {
        const t = (j + 0.026) / count, u = (j + 0.974) / count;
        const corners = [lerp(a, d, t), lerp(b, c, t), lerp(b, c, u), lerp(a, d, u)];
        const variation = 0.005 * (rand() - 0.5);
        for (const p of corners) p.y += variation;
        plank(...corners, 0.074, 0.69 + rand() * 0.41, 0.005);
        for (const f of runners) {
          const p = lerp(lerp(corners[0], corners[3], 0.5), lerp(corners[1], corners[2], 0.5), f);
          bolts.push(p);
        }
        const centre = lerp(run[i - 1], run[i], t);
        shade(centre.x, centre.z, halfWidth * 1.12, 0.2);
      }
      for (const f of runners) {
        const start = lerp(a, b, f).addScaledVector(up, -0.074);
        const end = lerp(d, c, f).addScaledVector(up, -0.074);
        beam(start, end, 0.115, 0.138, 0.58);
        const spans = Math.ceil(length / 1.78);
        for (let k = 0; k < spans; k++) {
          const u = k === 0 && i === 1 ? 0.18 / length : k / spans;
          pier(lerp(start, end, u).addScaledVector(up, -0.126), 0.098);
        }
        if (i === run.length - 1) pier(lerp(end, start, 0.18 / length).addScaledVector(up, -0.126), 0.098);
      }
    }
  }
  walks.forEach((path, i) => boards(path, i ? 0.66 : 0.69, false, i === 0));
  const { x, z, halfZ, halfX, y } = deck;
  boards([[x, z - halfZ], [x, z + halfZ]], halfX, true);
  for (const dz of [-halfZ + 0.18, 0, halfZ - 0.18]) {
    const a = new V(x - halfX + 0.04, y - 0.206, z + dz);
    beam(a, a.clone().setX(x + halfX - 0.04), 0.162, 0.126, 0.48);
  }
  const point = (i, j) => new V(x + (halfX - 0.092) * i, y + 0.89, z + (halfZ - 0.092) * j);
  const rail = [
    point(-0.51, -1), point(-1, -1), point(-1, 0), point(-1, 1), point(0, 1),
    point(1, 1), point(1, 0), point(1, -1), point(0.51, -1),
  ];
  rail.forEach((p, i) => {
    pier(p, 0.104, true);
    if (!i) return;
    for (const drop of [0.08, 0.5]) {
      const a = rail[i - 1].clone().addScaledVector(up, -drop);
      const b = p.clone().addScaledVector(up, -drop);
      beam(a, b, drop < 0.1 ? 0.124 : 0.069, 0.084, drop < 0.1 ? 0.78 : 0.52);
    }
  });

  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  const map = cedar(noise);
  const wood = new T.Mesh(geometry, new T.MeshStandardMaterial({
    map, bumpMap: map, bumpScale: 0.009, side: T.DoubleSide, vertexColors: true, roughness: 0.84,
  }));
  const studs = new T.InstancedMesh(
    new T.CylinderGeometry(0.011, 0.013, 0.007, 7),
    new T.MeshStandardMaterial({ color: 0x433832, metalness: 0.46, roughness: 0.57 }),
    bolts.length,
  );
  const matrix = new T.Matrix4();
  bolts.forEach((p, i) => studs.setMatrixAt(i, matrix.makeTranslation(p)));
  wood.castShadow = wood.receiveShadow = studs.receiveShadow = true;
  scene.add(wood, studs);
  return map;
}
