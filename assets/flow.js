import { channel, grid, groundAt, sandbar } from './terrain.js?v=7';

const { min, max, floor, hypot, abs, exp } = Math;
const cell = 0.125,
  left = 1.5 - grid.width / 2,
  bottom = grid.minZ,
  width = (grid.width - 2) / cell,
  height = grid.length / cell;
const encode = (v) => max(1, min(255, Math.round(128 + v * 40)));

// The long reach uses an analytical velocity field in world metres per second.
// RG = horizontal velocity, B = disturbed water, A = wet and unobstructed.
export function riverMap(solids) {
  const data = new Uint8Array(4 * width * height);
  for (let j = 0; j < height; j++) {
    const z = bottom + (j + 0.5) * cell;
    const reach = channel(z),
      before = channel(z - 0.125),
      after = channel(z + 0.125);
    const spit = sandbar(z, reach);
    const prev = sandbar(z - cell, before), next = sandbar(z + cell, after);
    const deltaLeft = after.leftFan - before.leftFan;
    const deltaRight = after.rightFan - before.rightFan;
    const dx = after.x - before.x + 0.5 * (deltaLeft - deltaRight);
    const dw = after.w - before.w - 0.5 * (deltaLeft + deltaRight);
    const local = solids.filter((o) => abs(z - o[1]) < o[2] * 5);
    for (let i = 0; i < width; i++) {
      const x = left + (i + 0.5) * cell,
        index = 4 * (i + j * width);
      data[index] = data[index + 1] = 128;
      const depth = -groundAt(x, z);
      if (depth <= 0.008) continue;
      const bank = (x - reach.x - 0.5 * (reach.leftFan - reach.rightFan)) /
        (reach.w - 0.5 * (reach.leftFan + reach.rightFan));
      let tangent = (dx + bank * dw) / (2 * cell);
      if (spit.radius > 0) {
        // Split into a shallow side channel and a faster outside current.
        const side = x > spit.x ? 1 : -1;
        const distance = max(0, abs(x - spit.x) - spit.radius);
        const edge = (next.x - prev.x + side * (next.radius - prev.radius)) / (2 * cell);
        tangent += (edge - tangent) * min(1, spit.radius) * exp(-0.8 * distance);
      }
      const spring = z > -9 && z < 5 ? min(1, max(0, (-bank - 0.85) * 3)) : 0;
      const pond = min(1, max(0, (-x - 9) * 0.34));
      tangent += (2.3 * (z < -3 ? -1 : 1) * (1 - pond) - tangent) * spring;
      const speed = ((0.51 + 0.91 * reach.woods + 0.28 * reach.bar - 0.33 * reach.backwater)
        * (1 - spring) + spring * (0.17 - 0.134 * pond)) * min(1, depth * 7.6);
      let vz = speed / hypot(tangent, 1),
        vx = tangent * vz;
      let white = 0,
        wet = true;
      for (const [cx, cz, r] of local) {
        const dx = x - cx,
          dz = z - cz,
          d = hypot(dx, dz);
        if (d < r) {
          wet = false;
          break;
        }
        if (d >= r * 5) continue;
        // Potential flow past a cylinder. The normal velocity vanishes at
        // its surface, while the two shoulders of the rock accelerate.
        const nx = dx / d,
          nz = dz / d,
          vn = nx * vx + nz * vz;
        const k = (r / d) ** 2 * min(1, 5 - d / r);
        vx += k * (vx - 2 * vn * nx);
        vz += k * (vz - 2 * vn * nz);
        const along = (dx * tangent + dz) / hypot(tangent, 1) / r;
        const across = (dx - dz * tangent) / hypot(tangent, 1) / r;
        const lee = along > 0 ? exp(-1.6 * across * across - 0.55 * (along - 1)) * min(1, 5 - d / r) : 0;
        vx *= 1 - 0.81 * lee;
        vz *= 1 - 0.81 * lee;
        // The foam tail persists in fast shallow water below the ledges.
        const froth = reach.woods * (along > 0 ? exp(-0.66 * across * across - 0.49 * along) : 0);
        white = max(white, min(1, speed * 0.75) * (k * 0.9 + lee * 0.68 + froth * 0.87));
      }
      if (!wet) continue;
      data[index] = encode(vx);
      data[index + 1] = encode(vz);
      data[index + 2] = min(255, Math.round(255 * white));
      data[index + 3] = 255;
    }
  }
  return { data, width, height, left, bottom, cell };
}

// Bilinear particle / face transfers on a staggered (MAC) grid.
const n = 56,
  length = n * n;
function scatter(a, w, x, z, v) {
  const i = floor(x),
    j = floor(z),
    s = x - i,
    t = z - j,
    k = i + n * j;
  const l = (1 - s) * (1 - t),
    r = s * (1 - t),
    b = (1 - s) * t,
    d = s * t;
  a[k] += v * l;
  a[k + 1] += v * r;
  a[k + n] += v * b;
  a[k + n + 1] += v * d;
  w[k] += l;
  w[k + 1] += r;
  w[k + n] += b;
  w[k + n + 1] += d;
}
function sample(a, x, z) {
  const i = floor(x),
    j = floor(z),
    s = x - i,
    t = z - j,
    k = i + n * j;
  return (a[k] * (1 - s) + a[k + 1] * s) * (1 - t) + (a[k + n] * (1 - s) + a[k + n + 1] * s) * t;
}

// A moving horizontal PIC/FLIP patch. Only the water under the rotor wash needs
// particle feedback. Inflow, outflow and new cells follow the river map.
export function localFlow(field) {
  const floats = () => new Float32Array(length);
  const u = floats(),
    v = floats(),
    oldU = floats(),
    oldV = floats(),
    wu = floats(),
    wv = floats();
  const sourceU = floats(),
    sourceV = floats(),
    bubbles = floats(),
    spray = floats();
  const wet = new Uint8Array(length),
    count = new Uint8Array(length);
  const particles = new Float32Array(length * 6 * 5);
  const data = new Uint8Array(length * 4);
  let ox = 0,
    oz = 0,
    end = 0,
    elapsed = 0;
  const impacts = [];
  function step(x, z, dt) {
    const originX = floor(x / cell) - n / 2,
      originZ = floor(z / cell) - n / 2;
    const shiftX = ox - originX,
      shiftZ = oz - originZ;
    ox = originX;
    oz = originZ;
    const start = ox - left / cell + (oz - bottom / cell) * width;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const a = 4 * (start + j * width + i),
          k = j * n + i;
        wet[k] = field.data[a + 3] === 255 ? 1 : 0;
        sourceU[k] = (field.data[a] - 128) * 0.025;
        sourceV[k] = (field.data[a + 1] - 128) * 0.025;
        spray[k] = field.data[a + 2] / 255;
      }
    }
    // Keep particles in world space when the patch moves. Reseed empty
    // cells at the inlet, and remove particles carried into a solid.
    count.fill(0);
    let write = 0;
    for (let s = 0; s < end; s += 5) {
      const px = particles[s] + shiftX,
        pz = particles[s + 1] + shiftZ;
      if (px < 1 || pz < 1 || px >= n - 1 || pz >= n - 1) continue;
      const k = floor(px) + n * floor(pz);
      if (!wet[k] || count[k] >= 6) continue;
      count[k]++;
      particles[write++] = px;
      particles[write++] = pz;
      particles[write++] = particles[s + 2];
      particles[write++] = particles[s + 3];
      particles[write++] = particles[s + 4];
    }
    end = write;
    for (let j = 1; j < n - 1; j++)
      for (let i = 1; i < n - 1; i++) {
        const k = i + j * n;
        if (!wet[k]) continue;
        while (count[k] < 2) {
          particles[end++] = i + (count[k] === 0 ? 0.28 : 0.72);
          particles[end++] = j + ((i + j) % 2 === count[k] ? 0.29 : 0.71);
          particles[end++] = sourceU[k];
          particles[end++] = sourceV[k];
          particles[end++] = spray[k];
          count[k]++;
        }
      }
    u.fill(0);
    v.fill(0);
    wu.fill(0);
    wv.fill(0);
    bubbles.fill(0);
    for (let s = 0; s < end; s += 5) {
      const a = particles[s],
        b = particles[s + 1];
      scatter(u, wu, a, b - 0.5, particles[s + 2]);
      scatter(v, wv, a - 0.5, b, particles[s + 3]);
      const k = floor(a) + n * floor(b);
      bubbles[k] += particles[s + 4] / count[k];
    }
    for (let k = n; k < length; k++) {
      const baseU = 0.5 * (sourceU[k] + sourceU[k - 1]),
        baseV = 0.5 * (sourceV[k] + sourceV[k - n]);
      oldU[k] = wu[k] ? u[k] / wu[k] : baseU;
      oldV[k] = wv[k] ? v[k] / wv[k] : baseV;
      const drag = dt * 2.4;
      u[k] = wet[k] && wet[k - 1] ? oldU[k] + drag * (baseU - oldU[k]) : 0;
      v[k] = wet[k] && wet[k - n] ? oldV[k] + drag * (baseV - oldV[k]) : 0;
    }
    // Deposit each impact once, before projecting the new face velocities.
    for (const hit of impacts) {
      const cx = hit.x / cell - ox,
        cz = hit.z / cell - oz;
      for (let j = max(1, floor(cz) - 4); j <= min(n - 2, floor(cz) + 4); j++)
        for (let i = max(1, floor(cx) - 4); i <= min(n - 2, floor(cx) + 4); i++) {
          const k = i + j * n;
          if (!wet[k]) continue;
          const dx = i + 0.5 - cx,
            dz = j + 0.5 - cz;
          const impulse = hit.size * exp(-0.26 * (dx * dx + dz * dz));
          u[k] += wet[k - 1] * impulse * ((dx - 0.5) * 1.73 + hit.dx);
          v[k] += wet[k - n] * impulse * ((dz - 0.5) * 1.73 + hit.dz);
          bubbles[k] = min(1, bubbles[k] + impulse * 1.72);
        }
    }
    impacts.length = 0;
    // In-place pressure projection. Faces adjacent to rock or land stay closed.
    for (let pass = 0; pass < 9; pass++) {
      for (let j = 1; j < n - 1; j++)
        for (let i = 1; i < n - 1; i++) {
          const k = i + j * n;
          if (!wet[k]) continue;
          const l = wet[k - 1],
            r = wet[k + 1],
            b = wet[k - n],
            f = wet[k + n];
          const neighbors = l + r + b + f;
          if (!neighbors) continue;
          const push = ((u[k + 1] - u[k] + v[k + n] - v[k]) * 1.54) / neighbors;
          u[k] += push * l;
          u[k + 1] -= push * r;
          v[k] += push * b;
          v[k + n] -= push * f;
        }
    }
    for (let k = 0; k < length; k++) {
      data[4 * k] = encode(0.5 * (u[k] + (u[k + 1] || 0)));
      data[4 * k + 1] = encode(0.5 * (v[k] + (v[k + n] || 0)));
      data[4 * k + 2] = Math.round(min(1, bubbles[k]) * 255);
      data[4 * k + 3] = wet[k] * 255;
      oldU[k] = u[k] - oldU[k];
      oldV[k] = v[k] - oldV[k];
    }
    // FLIP carries the velocity increment. A small PIC fraction damps grid noise.
    for (let s = 0; s < end; s += 5) {
      const a = particles[s],
        b = particles[s + 1],
        k = floor(a) + n * floor(b);
      const vx = sample(u, a, b - 0.5),
        vz = sample(v, a - 0.5, b);
      particles[s + 2] = 0.86 * (particles[s + 2] + sample(oldU, a, b - 0.5)) + 0.14 * vx;
      particles[s + 3] = 0.86 * (particles[s + 3] + sample(oldV, a - 0.5, b)) + 0.14 * vz;
      particles[s + 4] = max(spray[k], 0.95 * bubbles[k]);
      particles[s] += (vx * dt) / cell;
      particles[s + 1] += (vz * dt) / cell;
    }
  }
  return {
    data,
    n,
    span: n * cell,
    get x() {
      return ox * cell;
    },
    get z() {
      return oz * cell;
    },
    impact(x, z, size, dx, dz) {
      impacts.push({ x, z, size, dx, dz });
    },
    update(dt, p) {
      const tick = 1 / 36;
      elapsed += dt;
      if (elapsed < tick) return false;
      while (elapsed >= tick) {
        step(p.x, p.z, tick);
        elapsed -= tick;
      }
      return true;
    },
    reset() {
      end = impacts.length = 0;
      elapsed = 1 / 36;
      data.fill(0);
    },
  };
}
