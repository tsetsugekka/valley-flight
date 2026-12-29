import * as T from './vendor/three.module.min.js';
import { cableHeight, crossings, pierX, suspension } from './reaches.js?v=1';
import { beachPath, risers } from './terrain.js?v=7';

const V = T.Vector3;
const { abs, max, min } = Math;

// Beams share one batch per material and crossing. Cut from a different
// strip of grain for each face, always running along the timber.
function stock(scene, material, rod, noise, z) {
  const vertices = [], uv = [], tones = [], indices = [];
  const n = rod ? 9 : 4;
  let serial = 0;
  function cut(a, b, width, height, tint) {
    const length = a.distanceTo(b), axis = new V().subVectors(b, a).normalize();
    const up = abs(axis.y) > .98 ? new V(1, 0, 0) : new V(0, 1, 0);
    const side = new V().crossVectors(axis, up).normalize();
    up.crossVectors(side, axis);
    const end = Array.from({ length: n }, (_, i) => {
      const theta = i * Math.PI * 2 / n;
      const h = rod ? Math.cos(theta) : (i < 2 ? 1 : -1);
      const w = rod ? Math.sin(theta) : (i === 1 || i === 2 ? 1 : -1);
      return up.clone().multiplyScalar(h * height / 2).addScaledVector(side, w * width / 2);
    });
    const colour = new T.Color(tint);
    const point = (p, d, u, v, k) => {
      vertices.push(p.x + d.x, p.y + d.y, p.z + d.z);
      tones.push(k * colour.r, k * colour.g, k * colour.b);
      uv.push(u, v);
    };
    const u = noise(++serial, z), run = length / 2.6;
    for (let i = 0; i < n; i++) {
      const v = noise(serial, i);
      const p = end[i], q = end[(i + 1) % n], edge = v + p.distanceTo(q) * .93;
      const l = vertices.length / 3;
      const k = .91 + .16 * noise(serial, i + z);
      point(a, p, u, v, k);
      point(a, q, u, edge, k);
      point(b, q, u + run, edge, k);
      point(b, p, u + run, v, k);
      indices.push(l, l + 1, l + 2, l, l + 2, l + 3);
    }
    // The side strips all start at the same U. Give each end its own
    // planar projection and a sharp edge at the join with the long grain.
    for (const cap of [a, b]) {
      const l = vertices.length / 3;
      for (const delta of end)
        point(cap, delta, u + delta.dot(side) * .76, .54 + delta.dot(up) * .76, .95);
      for (let i = 1; i + 1 < n; i++) {
        if (cap === a) indices.push(l, l + i + 1, l + i);
        else indices.push(l, l + i, l + i + 1);
      }
    }
  }
  function finish() {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(tones, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.setIndex(indices);
    g.computeVertexNormals();
    const m = new T.Mesh(g, material);
    m.castShadow = m.receiveShadow = true;
    m.userData.band = z;
    m.userData.range = 131;
    scene.add(m);
  }
  return { cut, finish };
}

export function bridges(scene, cedar, stone, noise, shade) {
  const wood = new T.MeshStandardMaterial({
    map: cedar, bumpMap: cedar, bumpScale: .011, roughness: .85, vertexColors: true,
  });
  const iron = new T.MeshStandardMaterial({ metalness: .46, roughness: .54, vertexColors: true });
  const masonry = new T.MeshStandardMaterial({
    map: stone, bumpMap: stone, bumpScale: .026, roughness: 1, vertexColors: true,
  });
  for (const site of crossings) {
    const { x, z, width, deck, span, rail } = site;
    const ropes = site === suspension;
    const h = span / 2, w = width / 2, ends = [-1, 1];
    const timber = stock(scene, wood, false, noise, z);
    const steel = stock(scene, iron, true, noise, z);
    const rock = stock(scene, masonry, false, noise, z);
    const at = (u, y, v) => new V(x + u, y, z + v);
    const beam = (a, b, width, depth, k) =>
      timber.cut(a, b, width, depth, new T.Color(k, k * (ropes ? .9 : .84), k * .8));
    const wire = (a, b, d, colour = 0x594f40) => steel.cut(a, b, d, d, colour);
    const camber = u => deck + (ropes ? .127 * (1 - (u / h) ** 2) : 0);
    const railLine = w - .077;
    const studs = (u, y, v) => {
      for (const sign of ends)
        wire(at(u, y - .06, v * sign), at(u, y + .006, v * sign), .028);
    };

    // Key the ends of the two spans into low courses of river stone.
    for (const side of ends) {
      const edge = side * h;
      for (let i = 0; i < (ropes ? 9 : 7); i++) {
        const y = deck - .25 - i * .36;
        const front = edge + side * (.17 - min(i, 6) * .076);
        const splits = i % 2 ? [-1, -.5, .25, 1] : [-1, -.31, .56, 1];
        for (let j = 1; j < splits.length; j++)
          rock.cut(at(front, y, (w + .54) * splits[j - 1] + .006),
            at(front, y, (w + .54) * splits[j] - .006), 1.12 + .031 * noise(i, j), .362,
            new T.Color(0xc8c6b8).multiplyScalar(.65 + .49 * noise(j, i)));
      }
      shade(edge + x, z, 2.6, .57);
    }
    const joint = pierX - x;
    if (!ropes) {
      rock.cut(at(joint, .67, -w - .19), at(joint, .67, w + .19), 1.18, 1.53, 0x746c61);
      for (let course = 0; course < 5; course++) {
        const y = .057 + course * .31;
        const split = course % 2 ? [-.62, .14, .62] : [-.62, -.26, .62];
        for (let j = 0; j < 2; j++) {
          const u = joint + (split[j] + split[j + 1]) / 2;
          const length = w + .33 - .018 * course;
          const tint = new T.Color(0xcec5b4).multiplyScalar(.68 + .52 * noise(u, y));
          rock.cut(at(u, y, -length), at(u, y, length), split[j + 1] - split[j] - .009, .301, tint);
        }
      }
      rock.cut(at(joint, 1.53, -w - .47), at(joint, 1.53, w + .47), 1.44, .21, 0xe7dfcb);
      for (const side of ends)
        beam(at(joint + side * .39, 1.73, -w - .27), at(joint + side * .39, 1.73, w + .27), .27, .21, .39);
      shade(pierX, z, 2.3, .9);
    }

    // Deck crosscuts, transverse floor beams, stringers and bolted rails.
    const sections = ropes ? [[-h, h, 16]] : [[-h, joint - .035, 5], [joint + .035, h, 10]];
    for (const [start, end, bays] of sections) {
      const bay = (end - start) / bays;
      const count = bays * 6;
      for (let i = 0; i < count; i++) {
        const u = start + (i + .5) * bay / 6;
        const y = camber(u);
        beam(at(u, y - .04, -w), at(u, y - .04, w), bay / 6 - .007, .08, .7 + .48 * noise(i, z));
        studs(u, y, w - .26);
      }
      for (let i = 0; i <= bays; i++) {
        const u = start + i * bay, next = u + bay;
        const top = camber(u);
        const out = w + (ropes ? .32 : .13);
        if (ropes || (i > 0 && i < bays))
          beam(at(u, top - .327, -out), at(u, top - .327, out), .164, .174, .5);
        if (i < bays) {
          for (const line of [-1, 0, 1]) {
            const v = (w - .19) * line;
            beam(at(u, top - .171, v), at(next, camber(next) - .171, v), .155, .188, .38);
          }
        }
        for (const sign of ends) {
          const v = sign * railLine;
          if (ropes || i !== 0 || start === -h) {
            beam(at(u, top - .31, v), at(u, top + rail + .09, v), .124, .124, .59);
            beam(at(u, top + rail + .088, v), at(u, top + rail + .116, v), .157, .157, .43);
            for (const dh of [.12, rail - .095, -.245])
              wire(at(u, top + dh, v), at(u, top + dh, v + .081 * sign), .044, 0x685f4b);
          }
          if (i === bays) continue;
          const across = (dh, r, d, k, delta = dh) =>
            beam(at(u, top + dh, v), at(next, camber(next) + delta, v), r, d, k);
          across(.081, .089, .103, .53);
          across(rail - .048, .157, .095, .86);
          if (ropes) {
            across(.139, .068, .08, .65, rail - .114);
            across(rail - .114, .046, .065, .48, .139);
          } else {
            across(.447, .079, .087, .62);
            for (const t of [.25, .5, .75]) {
              const a = u + t * bay;
              beam(at(a, top + .11, v), at(a, top + rail - .074, v), .039, .052, .45);
            }
            across(-.286, .178, .32, .47);
          }
        }
      }
    }
    if (ropes) {
      for (const side of ends) {
        const u = side * h;
        const head = cableHeight(u);
        const v = w + .234;
        for (const sign of ends) {
          const t = sign * v;
          const post = (y, r, d, k) => beam(at(u, y - d / 2, t), at(u, y + d / 2, t), r, r, k);
          post((deck + head) / 2, .345, head - deck + .51, .69);
          post(deck + .24, .47, .54, .41);
          post(head - .22, .447, .18, .52);
          post(head + .21, .48, .072, .78);
          beam(at(u, head - 1.79, t), at(u, head - .46, t - .93 * sign), .218, .21, .63);
          beam(at(u, deck + 2.45, t), at(u + 1.26 * side, deck - .26, t), .188, .178, .42);
          wire(at(u, head, t - .22), at(u, head, t + .22), .224);
          wire(at(u, head + .05, t), at(u + side * 4.7, deck - 1.33, t), .081);
          rock.cut(at(u + side * 4.7, .96, t), at(u + side * 4.7, deck - 1.07, t), .64, .75, 0x8b8982);
        }
        for (const [dy, r, ext, k] of [[-.49, .29, .24, .7], [-.86, .15, .14, .71], [.12, .1, .4, .81]])
          beam(at(u, head + dy, -v - ext), at(u, head + dy, v + ext), r, r, k);
      }
      for (const side of ends) {
        const v = side * (w + .234);
        for (let i = 0; i < 64; i++) {
          const a = span * i / 64 - h, b = a + span / 64;
          const y = cableHeight(a);
          wire(at(a, y + .05, v), at(b, cableHeight(b) + .05, v), .081, 0x47463f);
          if (i % 4 || i === 0) continue;
          wire(at(a, y, v), at(a, camber(a) - .334, v), .036, 0x514f47);
          wire(at(a, y - .06, v), at(a, y + .11, v), .091);
          wire(at(a, camber(a) - .34, v), at(a, camber(a) - .151, v), .066);
        }
      }
    }
    // Short, half-buried sleepers retain the dirt on the descent to the bar.
    if (!ropes) {
      for (const t of risers) {
        const path = beachPath(t), skew = .093 * (noise(t * 13, 7) - .5);
        const point = side => new V(path.x + side * (.56 + .15 * noise(t * 7, side)),
          path.y - .081 + .042 * noise(t * 9, side), path.z + side * skew);
        const a = point(-1), b = point(1);
        beam(a, b, .092 + .018 * noise(13, t), .19, .26 + noise(t * 4, 9) * .31);
        for (let u = .06; u < 1; u += .1) shade(a.x + u * (b.x - a.x), path.z + .066, .195, .46);
        for (const end of [a, b]) {
          const peg = end.clone().add(new V(0, 0, .081));
          beam(peg.clone().add(new V(0, -.21, 0)), peg.clone().add(new V(0, .102, 0)), .059, .065, .36);
        }
      }
    }
    timber.finish();
    steel.finish();
    rock.finish();
  }
}
