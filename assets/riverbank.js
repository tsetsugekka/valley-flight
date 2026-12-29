import * as T from './vendor/three.module.min.js';

const { sin, cos, PI, abs, max, min, sqrt } = Math;
const tau = PI * 2;

// Round off intersecting fracture planes, then weather the edges.
// The same vertex on either side of the UV seam uses the same displacement.
function cobble(seed, segments) {
  const geo = new T.SphereGeometry(1, segments, Math.ceil(segments * 0.64));
  const { position, normal } = geo.attributes;
  const p = new T.Vector3();
  const cuts = [
    [0.28, 1, -0.16, 0.83 + 0.09 * sin(seed * 6)],
    [-1, 0.18, 0.26, 0.92 + 0.09 * cos(seed * 3)],
    [0.68, -0.42, 0.68, 0.82 + 0.07 * sin(seed)],
    [0.13, -0.38, -1, 0.91 + 0.07 * cos(seed * 7)],
    [1, 0.37, -0.14, 0.89 + 0.12 * sin(seed * 4)],
  ];
  const corners = 0.815 + 0.13 * sin(seed);
  for (let i = 0; i < position.count; i++) {
    const { x, y, z } = p.fromBufferAttribute(position, i);
    const round = (v) => Math.sign(v) * abs(v) ** corners;
    p.set(round(x), round(y), round(z));
    for (const [a, b, c, k] of cuts) {
      const amount = p.x * a + p.y * b + p.z * c - k;
      const f = (amount + sqrt(amount * amount + 0.016)) * 0.48;
      p.x -= a * f;
      p.y -= b * f;
      p.z -= c * f;
    }
    const erosion =
      0.042 * sin(x * 8 + z * 4 + seed) * cos(y * 7 + seed) + 0.032 * cos(z * 11 + y * 3 + seed);
    p.x += 0.099 * sin(z * 4 + y * 3 + seed);
    p.z += 0.057 * sin(x * 4.7 + seed);
    p.multiplyScalar(1 + erosion);
    position.setXYZ(i, p.x, p.y, p.z);
  }
  geo.computeVertexNormals();
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(normal, i).lerp(new T.Vector3().fromBufferAttribute(position, i).normalize(), 0.21);
    if (i % (segments + 1) === 0) {
      const j = i + segments;
      p.add(new T.Vector3().fromBufferAttribute(normal, j)).normalize();
      normal.setXYZ(j, p.x, p.y, p.z);
    } else if ((i + 1) % (segments + 1) === 0) continue;
    p.normalize();
    normal.setXYZ(i, p.x, p.y, p.z);
  }
  return geo;
}

export function riverStones(scene, instances, shade, stone, relief, noise) {
  stone.anisotropy = relief.anisotropy = 4;
  stone.wrapS = stone.wrapT = relief.wrapS = relief.wrapT = T.RepeatWrapping;
  const rock = new T.MeshStandardMaterial({
    map: stone,
    normalMap: relief,
    normalScale: new T.Vector2(0.83, 0.83),
    roughness: 0.84,
  });
  rock.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 localRock;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      localRock=(instanceMatrix*vec4(position,1.)).xyz;
      `,
      );
    shader.fragmentShader =
      'varying vec3 localRock;\n' +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
      #include <map_fragment>
      float lightness=dot(diffuseColor.rgb,vec3(.24,.66,.10));
      float lichen=smoothstep(.013,.086,diffuseColor.g-diffuseColor.r);
      vec3 granite=mix(diffuseColor.rgb,vec3(lightness),.64-.26*lichen);
      // Tangled fine quartz bands vary in world space across the cobbles.
      vec2 grains=localRock.xz*1.67+localRock.y*vec2(.64,1.14);
      float chips=texture2D(map,grains+vMapUv*.12).g;
      float ridge=texture2D(map,grains*.244).r+.32*chips;
      float vein=1.-smoothstep(.0,.038,abs(ridge-.273));
      granite=granite*(.94+.95*chips)+vec3(.032,.031,.028)*vein;
      float y=localRock.y+lightness*.055+.012*sin(localRock.x*29.+localRock.z*12.);
      float wet=1.-smoothstep(.04,.17,y);
      vec3 clast=mix(vec3(.94,.98,1.04),vec3(1.29,1.08,.92),smoothstep(.046,.355,vColor.r-vColor.b));
      diffuseColor.rgb=granite*mix(1.13,.72,wet)*clast;
      `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
      #include <roughnessmap_fragment>
      roughnessFactor=mix(.88,.205,wet)+.42*chips+.054*lightness;
      `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
      vec3 bounce=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
      float sky=smoothstep(.12,.94,bounce.y);
      float facing=abs(dot(normal,normalize(vViewPosition)));
      outgoingLight+=vec3(.51,.58,.72)*wet*sky*(.052+.32*pow(1.-facing,4.));
      #include <opaque_fragment>
      `,
        );
  };
  const shapes = [[1.7, 13], [3.25, 12], [5.2, 13], [4.1, 7], [0.84, 5]].map(([seed, sides]) => {
    const shape = cobble(seed, sides);
    if (sides > 7) shape.userData.distant = cobble(seed, 7);
    else shape.userData.near = true;
    return shape;
  });
  const batches = shapes.map((g) => instances(scene, g, rock));
  const tints = [0xc9c9c0, 0xf5f6fa, 0xd0cac6, 0xe4dfd3, 0xd9d3cd, 0xd8d2c5, 0xb5a796, 0xe3c1ac, 0x999ba3];
  return {
    add(x, y, z, w, h, d, color, rx = 0, ry = 0, rz = 0) {
      const k = noise(93 * x + z, 73 * z + x);
      const kind = w < 0.068 ? 4 : w < 0.177 ? 3 : Math.floor(k * 3);
      const tint = new T.Color(color).multiply(
        new T.Color(tints[Math.floor(noise(z * 84, x * 57) * tints.length)]),
      );
      tint.multiplyScalar(1.03 + noise(x * 32 + 4, z * 43) * 0.8);
      shade(x + 0.1 * w, z + 0.07 * w, w * 1.36, 0.57 + 0.19 * T.MathUtils.smoothstep(y, -0.21, 0.15));
      batches[kind].add(
        x,
        y,
        z,
        w,
        h,
        d,
        tint,
        rx + 0.32 * k - 0.16,
        ry + 2 * k,
        rz + 0.15 - 0.31 * noise(x * 6, z * 7),
      );
    },
    finish() {
      for (const batch of batches) batch.finish();
    },
  };
}

// Sedge leaves curve under their own weight. The ridge twists towards
// the tip, while the rooted segment stays fixed in wind and downwash.
export function sedges(scene, instances, actor, breeze, rand, noise, shade) {
  const geometry = new T.BufferGeometry(),
    pos = [],
    colors = [],
    indices = [];
  geometry.userData.blades = 33;
  geometry.userData.mirroredBlades = 6;
  for (let i = 0; i < geometry.userData.blades; i++) {
    const a = rand() * tau,
      r = sqrt(rand()),
      h = rand();
    const x = cos(a),
      z = sin(a);
    const curvature = 0.13 + 0.84 * r * r;
    const length = 0.44 + 0.49 * h + 0.17 * (1 - r);
    const width = 0.007 + 0.012 * noise(i, 4);
    const bend = 1.2 * (noise(i, 15) - 0.5);
    const tint = 0.52 + 0.66 * noise(i, 7);
    const start = pos.length / 3;
    for (let j = 0; j <= 4; j++) {
      const t = j / 4;
      const d = 0.22 * r + length * curvature * t * t;
      const px = d * x - z * bend * t * t * 0.53;
      const pz = d * z + x * bend * t * t * 0.53;
      const py = length * (1.21 * t - curvature * t * t * (0.81 + 0.32 * t)) - 0.024;
      const turn = a + 0.87 * t + 2.6 * bend;
      const w = width * (1 - 0.77 * t * t);
      const light = tint * (0.082 + 0.84 * Math.pow(t, 0.82));
      for (const side of j === 4 ? [0] : [-1, 1]) {
        pos.push(px + w * side * sin(turn), py + 0.32 * w * side, pz - w * side * cos(turn));
        const f = light * (1 + side * 0.14);
        colors.push(f * (0.78 + 0.29 * t), f, f * (0.91 + 0.17 * t));
      }
      if (j > 0) {
        const k = start + 2 * j;
        indices.push(k - 2, k - 1, k);
        if (j < 4) indices.push(k, k - 1, k + 1);
      }
    }
  }
  geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mat = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.craft = { value: actor };
    shader.uniforms.clock = breeze;
    shader.vertexShader =
      'uniform vec3 craft;uniform float clock;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      vec2 base=instanceMatrix[3].xz;
      vec2 rel=base-craft.xz;
      float phase=clock*1.51+base.x*.65+base.y*.82;
      float gust=.064*sin(phase)+.039*sin(clock*2.24+base.x*3.23);
      float wash=(1.-smoothstep(1.,2.62,craft.y))*(1.-smoothstep(.4,1.54,length(rel)));
      transformed.xz+=position.y*position.y*(vec2(gust,.48*gust)+rel*wash*(1.24+.31*sin(phase*12.)));
      `,
      );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      outgoingLight+=diffuseColor.rgb*vec3(.21,.24,.155);
      #include <opaque_fragment>
    `,
    );
  };
  const field = instances(scene, geometry, mat);
  return {
    add(x, y, z, w, h, d, color, rx, ry, rz) {
      if (w > 0.16) shade(x, z, w * 0.75, 0.58);
      field.add(x, y, z, w, h, d, new T.Color(color).lerp(new T.Color(0x687540), 0.31), rx, ry, rz);
    },
    finish: field.finish,
  };
}

// One compound frond follows an arch. Opposite pinnae grow shorter near
// the tip and fold around a central vein; multiple fronds form a crown.
function frond(fern) {
  const p = [],
    c = [],
    index = [];
  const along = (t) => [
    t * (fern ? 0.94 : 0.78),
    t * (1.32 - (fern ? 1.09 : 0.77) * t),
    0.107 * sin(3.82 * t),
  ];
  function vertex([x, y, z], k) {
    p.push(x, y, z);
    c.push(k * (0.8 + 0.28 * y), k, k * 0.92);
    return p.length / 3 - 1;
  }
  const count = fern ? 14 : 6;
  for (let j = 0; j <= count; j++) {
    const [x, y, z] = along(j / count);
    const k = vertex([x, y, z - 0.006], 0.64);
    vertex([x, y, z + 0.006], 1.08);
    if (j) index.push(k - 2, k - 1, k, k, k - 1, k + 1);
  }
  for (let j = 0; j < count; j++) {
    const t = 0.19 + (0.79 * j) / count;
    for (const side of [-1, 1]) {
      const [x, y, z] = along(t + (side === 1 ? 0.02 : 0));
      const f = sin(PI * (0.115 + 0.89 * t)) ** 0.73;
      const l = (fern ? 0.165 : 0.36) * f;
      const w = (fern ? 0.023 : 0.054) * f;
      const d = l * (fern ? 0.48 : 0.8) + 0.027;
      const curve = sin(24 * t + side) * l * 0.32;
      const tint = 0.71 + 0.44 * t + 0.13 * side;
      const b = vertex([x, y, z], tint * 0.5);
      vertex([x + d * 0.42 + w, y + 0.041 + curve, z + l * 0.44 * side], 0.9 * tint);
      vertex([x + d * 0.45, y + 0.049 + curve, z + l * 0.44 * side], 1.2 * tint);
      vertex([x + d * 0.35 - w, y + 0.041 + curve, z + l * 0.44 * side], 0.68 * tint);
      vertex([x + d, y + curve + 0.07 - 0.16 * t, z + l * side], 1.22 * tint);
      index.push(b, b + 1, b + 2, b, b + 2, b + 3, b + 1, b + 4, b + 2, b + 2, b + 4, b + 3);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(c, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  g.userData.near = true;
  return g;
}

export function understory(scene, instances, shade, noise) {
  const mat = new T.MeshLambertMaterial({
    side: T.DoubleSide,
    vertexColors: true,
  });
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      float trans=pow(1.-abs(dot(normal,normalize(vViewPosition))),2.);
      outgoingLight+=diffuseColor.rgb*(.19+.18*trans)*vec3(.87,1.,.68);
      #include <opaque_fragment>
    `,
    );
  };
  const ferns = instances(scene, frond(true), mat);
  const herbs = instances(scene, frond(false), mat);
  return {
    add(x, y, z, h, fern) {
      const light = noise(x * 0.93, z * 0.73);
      const tint = new T.Color(fern ? 0x48613d : 0x4e6635).lerp(
        new T.Color(fern ? 0x98a84a : 0x9da45b),
        light,
      );
      const count = fern ? 8 : 6;
      const batch = fern ? ferns : herbs;
      shade(x, z, h * 0.83, 0.72);
      for (let i = 0; i < count; i++) {
        const a = 2.4 * i + z + noise(x * 16, i) * 0.7;
        const k = noise(22 * x + i, 9 * z);
        const l = h * (0.76 + 0.44 * k);
        const slope = 0.07 + 0.89 * noise(i + 2, 9 * x);
        const color = tint.clone().multiplyScalar(0.64 + 0.67 * k);
        const euler = new T.Euler((k - 0.5) * 0.83, a, slope, 'YZX').reorder('XYZ');
        batch.add(x, y - 0.019, z, l, l, l, color, euler.x, euler.y, euler.z);
      }
    },
    finish() {
      ferns.finish();
      herbs.finish();
    },
  };
}
