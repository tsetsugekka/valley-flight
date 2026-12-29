import * as T from './vendor/three.module.min.js';

import { bedUV, channel, groundAt } from './terrain.js?v=7';

const { sin, cos, atan2, PI, min, max, hypot } = Math;
function skin() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const g = canvas.getContext('2d'),
    grad = g.createLinearGradient(0, 0, 0, 256);
  for (const [t, c] of [
    [0, '#343f35'],
    [0.22, '#66704b'],
    [0.46, '#b2a887'],
    [0.62, '#d2ad78'],
    [1, '#f1e3ce'],
  ])
    grad.addColorStop(t, c);
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 256);
  for (let j = 0; j < 11; j++) {
    g.fillStyle = '#263b3c64';
    g.beginPath();
    g.ellipse(138 + 32 * j, 104 + 10 * sin(j * 4), 10, 29, 0, 0, 2 * PI);
    g.fill();
  }
  for (let i = 0; i < 480; i++) {
    g.fillStyle = i % 4 ? '#242c258e' : '#efe2c6bb';
    g.beginPath();
    g.arc(90 + 400 * Math.random(), 126 * Math.random(), 1 + Math.random() * 2, 0, 2 * PI);
    g.fill();
  }
  // The gill plate and narrow lateral stripe wrap around both flanks.
  g.strokeStyle = '#f7deb286';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(103, 112);
  g.bezierCurveTo(225, 111, 300, 123, 469, 126);
  g.stroke();
  g.strokeStyle = '#392e2996';
  g.beginPath();
  g.moveTo(83, 78);
  g.bezierCurveTo(125, 107, 101, 178, 84, 194);
  g.moveTo(4, 120);
  g.lineTo(54, 136);
  g.stroke();
  for (const [x, y, radius, color] of [
    [49, 93, 11, '#a49061'], [49, 93, 8, '#141712'], [47, 90, 2.7, '#f8efd7'],
  ]) {
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y, radius, 0, 2 * PI);
    g.fill();
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}
// Check a full turn at each step. An unobstructed centreline can still
// put the tail into a gravel shelf as the fish turns to come back.
const turnCircle = Array.from({ length: 12 }, (_, i) => [0.33 * cos(i * PI / 6), 0.33 * sin(i * PI / 6)]);
function shallow(x, z) {
  return groundAt(x, z) > -0.175 || turnCircle.some(([u, v]) => groundAt(x + u, z + v) > -0.175);
}
// Pick two pockets of cover with a submerged, obstacle-free escape route.
// The vegetation is planted at those endpoints, not attached to the fish.
function escapeRoute(x, z, side, solids) {
  let best = -Infinity, route;
  for (let i = 0; i < 30; i++) {
    const a = side * (0.17 + 2.81 * ((i * 11) % 30) / 29);
    const dx = sin(a) * 0.13, dz = cos(a) * 0.13;
    for (let k = 1; k <= 15; k++) {
      const px = x + k * dx, pz = z + k * dz;
      if (shallow(px, pz) ||
          solids.some(([u, v, r]) => hypot(px - u, pz - v) < r + 0.27)) break;
      const score = k - 2.3 * Math.abs(a * side - PI / 2) + 0.7 * cos(18 * a + z);
      if (score > best) {
        route = { x: px, z: pz };
        best = score;
      }
    }
  }
  return route;
}

function meadow(scene, beds, breeze) {
  const pos = [], color = [], indices = [];
  let seed = 7832;
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const bed of beds) {
    for (let j = 0; j < 45; j++) {
      const x = bed.x + 0.62 * (r() - 0.5), z = bed.z + 1.13 * (r() - 0.5);
      const bottom = groundAt(x, z);
      if (bottom > -0.124) continue;
      const length = min(0.33, -bottom - 0.022) * (0.61 + 0.38 * r());
      const angle = r() * 2 * PI, spread = 0.04 + r() * 0.14;
      const lean = x < -8 ? 0.07 : 0.22;
      const olive = new T.Color(0x596a2c).lerp(new T.Color(0x9eae43), r());
      for (let k = 0; k < 5; k++) {
        const t = k / 4, w = 0.0095 * (1 - 0.96 * t ** 4);
        const i = pos.length / 3;
        for (const s of [-1, 1]) {
          const turn = angle + 1.76 * t;
          pos.push(x + t * spread * cos(angle) + w * s * sin(turn),
            bottom - 0.013 + length * (1.4 * t - 0.41 * t * t),
            z + t * spread * sin(angle) + lean * t * t - w * s * cos(turn));
          const light = 0.26 + 0.91 * t + 0.08 * s;
          color.push(olive.r * light, olive.g * light, olive.b * light);
        }
        if (k) indices.push(i - 2, i - 1, i, i, i - 1, i + 1);
      }
    }
  }
  const leaves = new T.BufferGeometry();
  leaves.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  leaves.setAttribute('color', new T.Float32BufferAttribute(color, 3));
  leaves.setIndex(indices);
  leaves.computeVertexNormals();
  const herb = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
  herb.onBeforeCompile = (shader) => {
    shader.uniforms.time = breeze;
    shader.vertexShader = 'uniform float time;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      float sway=.012*smoothstep(-.25,-.05,position.y);
      transformed.xz+=sway*vec2(sin(position.z*5.-time*2.),cos(position.x*7.+time*2.1));
    `);
  };
  const patch = new T.Mesh(leaves, herb);
  patch.layers.set(1);
  patch.receiveShadow = true;
  scene.add(patch);
}

// A single instanced pass projects soft shadows onto the bed. The
// displacement grows with the distance between fish and gravel.
function shadows(scene, bed, count) {
  const patches = new T.InstancedMesh(
    new T.PlaneGeometry(0.41, 0.79, 5, 9).rotateX(-PI / 2),
    new T.ShaderMaterial({
      depthWrite: false, transparent: true, uniforms: { bed: { value: bed } },
      vertexShader: `
        uniform sampler2D bed;
        varying vec2 local;
        ${bedUV}
        void main(){
          local=uv*2.-1.;
          vec4 p=instanceMatrix*vec4(position,1.);
          p.y=.511-texture2D(bed,bedUV(p.xz)).r;
          gl_Position=projectionMatrix*viewMatrix*p;
        }`,
      fragmentShader: `
        varying vec2 local;
        void main(){
          float shade=exp(-20.*local.x*local.x-3.42*local.y*local.y);
          gl_FragColor=vec4(.003,.008,.009,.58*shade);
          #include <colorspace_fragment>
        }`,
    }), count,
  );
  patches.layers.set(1);
  patches.frustumCulled = false;
  scene.add(patches);
  const m = new T.Matrix4();
  return (i, p, yaw, gap) => {
    if (p) m.makeRotationY(yaw).setPosition(p.x + gap * 0.46, 0, p.z + gap * 0.58);
    else m.makeScale(0, 0, 0);
    patches.setMatrixAt(i, m);
    patches.instanceMatrix.needsUpdate = true;
  };
}

export function shoals(scene, water, solids, breeze, bed) {
  const scales = skin();
  const body = new T.MeshStandardMaterial({ map: scales, roughness: 0.39 });
  const fin = new T.MeshStandardMaterial({ color: 0x765a37, side: T.DoubleSide, roughness: 0.49 });
  for (const material of [body, fin]) {
    material.onBeforeCompile = (shader) => {
      // The entire fish blocks the sand below. Only a clearly exposed
      // flank counts for naming, even when a tail is magnified at 4×.
      const mask = material === body ? '0.25 * smoothstep(.56,.73,vMapUv.x)' : '0.25';
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a=' + mask + ';',
      );
    };
  }
  const beds = [];
  const homes = [
    [-1.09, -1.94], [-1.64, -2.52], [-0.64, -2.81], [-1.86, -4.64], [-2.41, -10.25],
    [-0.74, -16.43], [-0.08, -22.13], [-0.6, -31.74], [-1.44, -38], [2.57, -48],
    [-14.18, -1.62], [-12.93, -2.27], [-14.87, -2.68], [-12.72, -3.48], [-14.9, -0.16],
    ...[
      [25.56, -.16], [33, .14], [46.25, -.29], [47.5, -.23], [48, -.39],
      [53.6, .23], [59.1, .04], [66.4, -.17], [80.2, -.25], [81.1, -.16],
      [87.4, -.31], [107.6, -.04], [116.1, .05], [125.6, .06],
      [138.4, .18], [139.8, .23], [150.1, .06], [169.8, .03], [170.4, -.09],
      [181.8, -.08], [193.5, .03], [207.54, .04], [214, -.12],
      [227.3, .18], [227.7, .24], [229.55, .29], [245.7, .51], [258.4, -.58],
    ].map(([z, t]) => [channel(z).x + channel(z).w * t, z]),
  ];
  const shadow = shadows(scene, bed, homes.length);
  const fish = homes.map(([x, z], i) => {
    const nearby = solids.filter(([, z0, radius]) => Math.abs(z0 - z) < 2.5 + radius);
    const routes = [-1, 1].map((s) => escapeRoute(x, z, s, nearby));
    beds.push(...routes);
    return trout(scene, water, i, { x, z }, routes, body, fin, shadow);
  });
  meadow(scene, beds, breeze);
  return fish;
}

function trout(scene, water, index, home, routes, scales, fin, shadow) {
  const fish = new T.Group();
  scene.add(fish);
  const geo = new T.SphereGeometry(1, 32, 20),
    v = geo.attributes.position;
  for (let i = 0; i < v.count; i++) {
    const z = v.getZ(i),
      f = 0.74 - 0.34 * z;
    geo.attributes.uv.setXY(i, 0.5 + z * 0.5, 0.5 + v.getY(i) * 0.5);
    v.setXYZ(i, v.getX(i) * 0.113 * f, v.getY(i) * 0.155 * f, 0.482 * z);
  }
  geo.computeVertexNormals();
  fish.add(new T.Mesh(geo, scales));
  const finGeo = new T.BufferGeometry();
  finGeo.setAttribute(
    'position',
    new T.Float32BufferAttribute([0, 0.043, 0, 0, 0.125, 0.186, 0, 0, 0.15,
      0, -0.043, 0, 0, -0.108, 0.181], 3),
  );
  finGeo.setIndex([0, 1, 2, 0, 2, 3, 3, 2, 4]);
  finGeo.computeVertexNormals();
  const tail = new T.Mesh(finGeo, fin);
  tail.position.z = 0.396;
  fish.add(tail);
  const dorsal = new T.BufferGeometry();
  dorsal.setAttribute('position', new T.Float32BufferAttribute([
    0, 0.101, -0.083, 0, 0.167, 0.031, 0, 0.122, 0.137, 0, 0.069, 0.091,
  ], 3));
  dorsal.setIndex([0, 1, 2, 0, 2, 3]);
  dorsal.computeVertexNormals();
  const ridge = new T.Mesh(dorsal, fin);
  fish.add(ridge);
  const fins = [];
  for (const s of [-1, 1]) {
    const sideFin = new T.Mesh(new T.SphereGeometry(1, 10, 6), fin);
    sideFin.scale.set(0.049, 0.009, 0.093);
    sideFin.position.set(0.102 * s, -0.037, -0.18);
    sideFin.rotation.y = -s * 0.64;
    fish.add(sideFin);
    fins.push(sideFin);
  }
  const rest = v.array.slice();
  fish.traverse((part) => part.layers.set(1));
  const length = min(0.39 + 0.046 * ((index + 2) % 4), -2.23 * groundAt(home.x, home.z));
  fish.scale.setScalar(length);
  const pos = fish.position;
  const offset = 3.71 * index;
  let cover, progress, hold, beat, yaw, surge;
  return {
    reset() {
      cover = routes[0];
      progress = hold = surge = 0;
      beat = offset;
      yaw = 0;
      pos.set(home.x, -0.102, home.z);
    },
    update(t, dt, p) {
      if (Math.abs(p.z - home.z) > 25) {
        if (fish.visible) shadow(index, null);
        fish.visible = false;
        return;
      }
      fish.visible = true;
      const range = 1.83 - 0.32 * p.y;
      const danger = p.y < 2.24 && hypot(pos.x - p.x, pos.z - p.z) < range;
      if (danger && hold === 0 && progress < 0.24) {
        cover = routes[Number(p.x < pos.x)];
        water.ripple(pos.x, pos.z, 0.26 + 0.04 * (index % 3));
      }
      const above = p.y < 2.24 && hypot(home.x - p.x, home.z - p.z) < range + 0.28;
      if (danger || (hold > 0 && above)) hold = 1.42 + 0.34 * (index % 4);
      else hold = max(0, hold - dt);
      const distance = hypot(cover.x - home.x, cover.z - home.z);
      const rate = hold > 0 ? 1.69 + 0.22 * sin(offset) : -0.44;
      progress = T.MathUtils.clamp(progress + dt * rate / distance, 0, 1);
      const blend = progress * progress * (3 - 2 * progress);
      const phase = 0.62 * t + offset;
      const patrol = 1 - blend;
      const dx = 0.33 * sin(phase), dz = 0.23 * cos(phase * 0.78);
      const px = home.x + dx * patrol + (cover.x - home.x) * blend;
      const pz = home.z + dz * patrol + (cover.z - home.z) * blend;
      const speed = 6 * progress * (1 - progress) * rate / distance;
      const vx = 0.205 * cos(phase) * patrol + (cover.x - home.x - dx) * speed;
      const vz = -0.111 * sin(phase * 0.78) * patrol + (cover.z - home.z - dz) * speed;
      const heading = atan2(-vx + 0.024 * blend * (cover.x - home.x), 0.016 - vz);
      const turn = atan2(sin(heading - yaw), cos(heading - yaw));
      yaw += turn * (1 - Math.exp(-dt * (9 + 16 * hold)));
      const bed = groundAt(px, pz);
      const tailBed = groundAt(px + 0.55 * length * sin(yaw), pz + 0.55 * length * cos(yaw));
      const depth = min(-0.096, max(bed + 0.093, tailBed + 0.104,
        -0.121 + 0.009 * cos(2.4 * phase) + blend * (bed + 0.234)));
      pos.set(px, depth, pz);
      shadow(index, pos, yaw, depth - bed);
      const attack = min(1, hypot(vx, vz) * 0.57);
      surge = T.MathUtils.damp(surge, attack, 8, dt);
      beat += dt * (7.2 + 21.4 * surge + 1.1 * sin(offset));
      fish.rotation.set(0.023 * sin(phase) - 0.041 * speed, yaw, -0.13 * turn, 'YXZ');
      const arc = 0.064 + 0.099 * surge;
      ridge.position.x = arc * 0.31 * sin(beat - 0.31);
      for (const f of fins) {
        const side = Math.sign(f.position.x);
        f.rotation.y = side * (0.55 + 0.18 * cos(beat * 0.61));
        f.rotation.z = side * (0.22 * sin(beat * 0.61) - 0.16);
      }
      for (let j = 0; j < v.count; j++) {
        const z = rest[3 * j + 2];
        v.setX(j, rest[3 * j] + arc * (z + 0.5) ** 2 * sin(beat - 6 * z));
      }
      v.needsUpdate = true;
      tail.position.x = arc * 0.8 * sin(beat - 2.38);
      tail.rotation.y = -arc * 4.1 * cos(beat - 2.38);
    },
  };
}
