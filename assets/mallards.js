import * as T from './vendor/three.module.min.js';
import { ease } from './reaches.js?v=1';

const { PI, sin, cos } = Math;

// Lay the overlapping vanes back from the breast. The two sides of a bird
// share the same UVs, including the narrow white bars around the speculum.
function plumage(part, young) {
  const canvas = document.createElement('canvas');
  const scale = part === 'bill' ? .25 : young || part === 'head' ? .5 : 1;
  canvas.width = 768 * scale;
  canvas.height = 384 * scale;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.scale(scale, scale);
  let seed = 231;
  const rand = () => ((seed = seed * 16807 % 2147483647) / 2147483647);
  function patch(color, x, y, rx, ry, tilt = 0) {
    g.fillStyle = color;
    g.beginPath();
    g.ellipse(x, y, rx, ry, tilt, 0, PI * 2);
    g.fill();
  }
  g.fillStyle = young ? '#513621' : '#99704a';
  g.fillRect(0, 0, 768, 384);
  if (part === 'bill') {
    g.fillStyle = young ? '#584835' : '#c47e45';
    g.fillRect(0, 0, 768, 384);
    patch('#493427', 257, 9, 423, 94, -.09);
    patch('#352322', 740, 3, 74, 74);
    patch('#201a15', 413, 209, 412, 9, -.042);
    patch('#211912', 233, 57, 45, 17, .26);
    for (let i = 0; i < 72; i++)
      patch('#281f18a0', rand() * 644, 37 + rand() ** 3 * 112, rand() * 24, rand() * 17);
  } else if (part === 'head') {
    g.fillStyle = young ? '#ffdc85' : '#c7a879';
    g.fillRect(0, 0, 768, 384);
    patch('#413026', 313, 2, 439, 116, -.023);
    patch(young ? '#382419' : '#503627', 289, 172, 512, 24, -.027);
    if (young) patch('#674328', 204, 230, 38, 19);
    for (let i = 0; i < 4200; i++) {
      const x = rand() * 768, y = rand() * 357;
      patch(i % 3 ? '#371e115f' : '#ffe3a640', x, y, rand() * 20 + 3, 1.8, .46 - y * .0027);
    }
  } else if (young) {
    patch('#edc46f', 504, 254, 425, 123, -.12);
    patch('#e4b469', 648, 186, 113, 67, .21);
    patch('#c59860', 251, 120, 87, 34, -.18);
    patch('#d5a25e', 487, 89, 54, 22, .12);
    patch('#513623', 442, 142, 176, 42, .04);
  } else {
    const wing = part === 'wing';
    for (let j = 19; j >= 0; j--) {
      for (let i = -1; i < 28; i++) {
        const x = (i + .5 * (j % 2)) * 30 + rand() * 19, y = j * 18 + rand() * 14;
        const tilt = .1 + .42 * sin(y / 107) - .48 * (x / 768) + .19 * rand();
        const light = wing ? '#9d8268' : y > 157 ? '#d8b78a' : '#b68f63';
        const w = 22 + 18 * rand(), h = 12 + 4 * rand();
        patch(light, x, y, w, h, tilt);
        patch(rand() < .47 ? '#473526' : '#755339', x + 6, y, w - 2, h - 2, tilt);
        patch('#ae8353', x + 4, y, w * .61, 4 + rand() * 4, tilt);
        patch('#392823', x + 5, y, w * .52, rand() * 4, tilt);
        patch(light, x + 6, y, w - 3, .79, tilt);
      }
    }
    if (wing) {
      g.save();
      g.translate(226, 207);
      g.rotate(-.22);
      g.scale(1, .75);
      for (const [r, color] of [[155,'#281e1b'],[136,'#eee4cc'],[115,'#1d1a21'],[94,'#334683']]) {
        patch(color, 0, 0, r, r * .65);
      }
      for (let i = -2; i <= 2; i++) patch('#150d23af', 0, i * 26, 106, 2, .064);
      g.restore();
      patch('#513a2a', 32, 190, 91, 221);
    }
  }
  // Comb the pigment in short, uneven strokes across the colour boundaries.
  const { width, height } = canvas;
  const frame = g.getImageData(0, 0, width, height);
  const src = frame.data.slice();
  const fuzz = scale * (part === 'bill' ? .85 : young ? 16 : part === 'head' ? 9 : 3);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const u = T.MathUtils.clamp(Math.round(x + (rand() - .5) * 1.8 * fuzz), 0, width - 1);
    const v = T.MathUtils.clamp(Math.round(y + (rand() - .5 + .22 * sin(x * .12 + y * .04)) * fuzz), 0, height - 1);
    const to = (y * width + x) * 4, from = (v * width + u) * 4;
    const grain = .82 + rand() * .34;
    for (let c = 0; c < 3; c++) frame.data[to + c] = grain * src[from + c];
  }
  g.putImageData(frame, 0, 0);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  const mat = new T.MeshStandardMaterial({ map, roughness: .92 });
  if (young && part !== 'bill') mat.userData.down = part === 'head' ? .0036 : .0069;
  mat.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a=.56;',
    );
  };
  return mat;
}

// Horizontal sections are [tail-to-bill station, underside, crown, half-width].
// Blend the outlines independently so a high tapering tail sits clear of the lake.
function loft(parent, rows, material) {
  const position = [], uv = [], index = [];
  const segments = 24;
  const profile = rows.map(([z, bottom, top, width]) => new T.Vector3(z, (bottom + top) / 2, width));
  const curve = new T.CatmullRomCurve3(profile);
  const height = new T.CatmullRomCurve3(rows.map(([z, b, t]) => new T.Vector3(z, (t - b) / 2, 0)));
  const slices = (rows.length - 1) * 4;
  for (let i = 0; i <= slices; i++) {
    const c = curve.getPoint(i / slices), ry = height.getPoint(i / slices).y;
    for (let j = 0; j < segments; j++) {
      const a = 2 * PI * j / segments;
      position.push(c.z * sin(a), c.y + ry * cos(a), c.x);
      uv.push((c.x - profile[0].x) / (profile.at(-1).x - profile[0].x), Math.abs(1 - a / PI));
      if (i) {
        const n = i * segments + j, m = i * segments + (j + 1) % segments;
        index.push(n - segments, n, m, m, m - segments, n - segments);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const mesh = new T.Mesh(geometry, material);
  if (material.userData.down) {
    // Fine tufts grow from the feather pattern, so cheek and back markings
    // continue out to the silhouette in a close telephoto exposure.
    const attr = geometry.attributes, points = [], normals = [], tex = [];
    const n = new T.Vector3(), p = new T.Vector3(), a = new T.Vector3(), b = new T.Vector3();
    let seed = 279;
    const rand = () => ((seed = seed * 16807 % 2147483647) / 2147483647);
    for (let i = 0; i < 5300; i++) {
      const k = Math.floor(rand() * index.length / 3) * 3;
      const r = rand(), s = rand() * (1 - r);
      function sample(v, source) {
        return v.fromBufferAttribute(source, index[k]).multiplyScalar(r)
          .addScaledVector(a.fromBufferAttribute(source, index[k + 1]), s)
          .addScaledVector(a.fromBufferAttribute(source, index[k + 2]), 1 - r - s);
      }
      sample(n, attr.normal).normalize();
      sample(p, attr.position);
      const h = material.userData.down * (.32 + .78 * rand());
      const j = index[k + (r > .5 ? 0 : s > .45 ? 1 : 2)];
      a.set(rand() - .5, rand() - .5, -.7).addScaledVector(n, 1.3);
      b.crossVectors(n, a).normalize().multiplyScalar(.0019);
      for (const side of [-1, 0, 1]) {
        const shift = side ? 0 : h;
        points.push(p.x + shift * a.x + side * b.x, p.y + shift * a.y + side * b.y,
          p.z + shift * a.z + side * b.z);
        normals.push(n.x, n.y, n.z);
        tex.push(uv[2 * j], uv[2 * j + 1]);
      }
    }
    const tufts = new T.BufferGeometry();
    tufts.setAttribute('position', new T.Float32BufferAttribute(points, 3));
    tufts.setAttribute('uv', new T.Float32BufferAttribute(tex, 2));
    tufts.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
    mesh.add(new T.Mesh(tufts, material));
  }
  parent.add(mesh);
  return mesh;
}

function duck(young) {
  const body = new T.Group(), head = new T.Group();
  body.add(head);
  head.name = 'head';
  head.position.set(0, .111, .127);
  const bodyMat = plumage('body', young);
  loft(body, [
    young ? [-.227,.049,.072,.012] : [-.272,.069,.073,.006],
    young ? [-.206,.014,.099,.058] : [-.236,.027,.089,.063],
    [-.155,-.044,.116,.098], [-.062,-.062,.13,.108], [.046,-.063,.127,.105],
    [.131,-.04,.148,.088], [.187,-.004,.136,.061], [.216,.049,.095,.032], [.218,.076,.077,.001],
  ], bodyMat);
  if (!young) {
    const wing = loft(body, [[-.265,.077,.083,.003],[-.22,.056,.106,.026],[-.138,.022,.117,.032],
      [-.037,.013,.13,.038],[.069,.038,.114,.023],[.104,.082,.089,.002]], plumage('wing', false));
    wing.position.x = .076;
    wing.rotation.y = .08;
    const other = wing.clone();
    other.position.x *= -1;
    other.rotation.y *= -1;
    body.add(other);
    // Splayed primary tips project past the folded wings.
    const tips = loft(body, [[-.158,-.001,.001,.005],[-.139,-.005,.005,.023],
      [-.057,-.008,.008,.026],[0,-.002,.002,.001]], bodyMat);
    for (let i = -3; i <= 3; i++) {
      const tip = i === 0 ? tips : tips.clone();
      tip.position.set(i * .014, .078, -.163 + .012 * Math.abs(i));
      tip.scale.y = .72;
      tip.rotation.set(.145 - .017 * Math.abs(i), -i * .02, i * .04);
      body.add(tip);
    }
  } else head.scale.setScalar(1.24);
  loft(head, [
    [-.049,-.019,.038,.02], [-.035,-.042,.092,.041], [.003,-.055,.131,.049],
    [.041,-.006,.141,.056], [.079,.039,.127,.05], [.102,.056,.097,.031], [.113,.077,.085,.004],
  ], plumage('head', young));
  const bill = loft(head, [
    [.072,.052,.111,.026],[.103,.05,.088,.026],[.131,.046,.074,.023],
    [.16,.044,.065,.028],[.18,.047,.062,.022],[.192,.052,.056,.007],
  ], plumage('bill', young));
  if (young) { bill.scale.z = .63; bill.position.z = .029; }

  const ball = new T.SphereGeometry(1, 14, 10);
  function dot(parent, material, x, y, z, w, h, l) {
    const m = new T.Mesh(ball, material);
    m.scale.set(w, h, l);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }

  const eye = new T.MeshStandardMaterial({color: 0x17100a, roughness: .21});
  for (const sign of [-1, 1]) {
    dot(head, eye, sign * .0544, .098, .052, .0052, .0076, .0082);
    dot(head, new T.MeshBasicMaterial({color: 0xf5efda}), sign * .0589, .101, .053, .001, .0015, .0014);
  }
  body.traverse(part => { if (part.isMesh) part.castShadow = part.receiveShadow = true; });
  return body;
}

// The young follow the same line round bends a little later and each
// paddle at their own cadence. Offsets are local to the waterway.
const circuit = new T.CatmullRomCurve3([
  [-2,232], [3.3,233], [5,236.3], [2,239.3], [.2,244.6],
  [-4.2,245.8], [-6.5,242], [-3,237.1], [-3.8,234.1],
].map(([x, z]) => new T.Vector3(x, 0, z)), true);
const length = circuit.getLength();
const tangent = new T.Vector3();
export function swimmingLine(t, i, point) {
  const travel = t * .405 + .53 * sin(.31 * t) + .21 * cos(.73 * t);
  const lag = i ? .29 + .41 * i + .102 * sin(i * 4.7 + .96 * t) : 0;
  const side = i ? .183 * (i === 2 ? -1 : 1) + .138 * cos(t * .82 + i * 4) : 0;
  const where = (travel - lag) / length;
  const u = where - Math.floor(where);
  circuit.getPointAt(u, point);
  circuit.getTangentAt(u, tangent);
  point.x += side * tangent.z;
  point.z -= side * tangent.x;
  return point;
}

export function mallards(scene, water, renderer) {
  const flock = new T.Group(), birds = [];
  const ahead = new T.Vector3();
  const chick = duck(true);
  for (const [i, size] of [1, .42, .387, .4].entries()) {
    const bird = i ? chick.clone() : duck(false);
    bird.scale.setScalar(size);
    flock.add(bird);
    birds.push({ bird, head: bird.getObjectByName('head'), drinking: false });
  }
  // Upload during scenery loading, before the first flight into the meadow.
  const maps = new Set();
  flock.traverse(obj => { if (obj.material?.map) maps.add(obj.material.map); });
  for (const map of maps) renderer.initTexture(map);
  scene.add(flock);
  return (t, craft) => {
    flock.visible = craft.z > 171;
    if (!flock.visible) return;
    birds.forEach((actor, i) => {
      const { bird, head } = actor, p = swimmingLine(t, i, bird.position);
      swimmingLine(t + .16, i, ahead).sub(p).normalize();
      const step = t * (i ? 8.9 + i : 6.1) + i * 3;
      const roll = sin(step) + .32 * sin(2.33 * t + i);
      p.y = bird.scale.x * (.0029 * sin(3.7 * t + i) + .0014 * sin(step * 2));
      bird.rotation.set(.013 * cos(step * 2), Math.atan2(ahead.x, ahead.z) + .038 * roll, .034 * roll, 'YXZ');
      const turn = .27 * sin(.73 * t + i * 5.3) + .17 * sin(1.97 * t + i * 2);
      const phase = (t + i * 6.1) % (16.3 + i * 1.2);
      const sip = ease(8.1, 8.83, phase) * ease(9.89, 9.15, phase);
      head.rotation.set(.028 * sin(step * .97) + sip * (i ? .91 : 1.12) - .21 * ease(9.52, 9.88, phase)
        * ease(10.84, 10.14, phase), turn * (1 - .86 * sip), .04 * sin(t * 2.9 + i), 'YXZ');
      head.position.z = .127 + sip * .062;
      head.position.y = .113 + .005 * sin(step * .46) - .008 * sip;
      if (sip > .94 && !actor.drinking) {
        const reach = .31 * bird.scale.x;
        water.ripple(p.x + reach * ahead.x, p.z + reach * ahead.z, .115 * bird.scale.x);
      }
      actor.drinking = sip > .94;
      water.paddlers[i].set(p.x, p.z, ahead.x, ahead.z);
    });
  };
}
