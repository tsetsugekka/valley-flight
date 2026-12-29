import * as T from './vendor/three.module.min.js';

const { sin, cos, PI } = Math;
const { clamp, damp } = T.MathUtils;
const tau = 2 * PI;
const V = T.Vector3;

// Bevelled ribs along a longitudinal axis. Hard normals keep the facets
// and the machined edges legible in the small silhouette seen in flight.
function loft(ribs, profile = 0.31) {
  const v = [],
    faces = [];
  const c = 1 - profile;
  const section = [
    [1, 0.43],
    [c, 1],
    [-c, 1],
    [-1, 0.43],
    [-1, -0.43],
    [-0.74, -1],
    [0.74, -1],
    [1, -0.43],
  ];
  const n = section.length;
  for (const [j, [z, x, y, w, h]] of ribs.entries()) {
    for (const [u, t] of section) v.push(x + u * w, y + t * h, z);
    if (!j) continue;
    for (let i = 0; i < n; i++) {
      const a = (j - 1) * n + i,
        b = (j - 1) * n + ((i + 1) % n);
      faces.push(a, b, b + n, a, b + n, a + n);
    }
  }
  const end = (ribs.length - 1) * n;
  for (let i = 1; i < n - 1; i++) faces.push(0, i + 1, i, end, end + i, end + i + 1);
  const indexed = new T.BufferGeometry();
  indexed.setAttribute('position', new T.Float32BufferAttribute(v, 3));
  indexed.setIndex(faces);
  indexed.computeVertexNormals();
  const g = indexed.toNonIndexed();
  const rounded = g.attributes.normal.clone();
  g.computeVertexNormals();
  const n0 = new V(),
    n1 = new V(),
    normal = g.attributes.normal;
  for (let i = 0; i < normal.count; i++) {
    n0.fromBufferAttribute(normal, i);
    n1.fromBufferAttribute(rounded, i);
    n0.lerp(n1, 0.23).normalize();
    normal.setXYZ(i, n0.x, n0.y, n0.z);
  }
  return g;
}

// Static metalwork shares one draw call per finish, including the fasteners.
function batch(frame) {
  const parts = new Map();
  function add(g, m, x = 0, y = 0, z = 0, ax = 0, ay = 0, az = 0) {
    g = g.index ? g.toNonIndexed() : g;
    g.rotateX(ax).rotateY(ay).rotateZ(az).translate(x, y, z);
    if (!parts.has(m)) parts.set(m, { position: [], normal: [] });
    const part = parts.get(m);
    for (const key of ['position', 'normal']) part[key].push(...g.attributes[key].array);
  }
  function finish() {
    for (const [material, arrays] of parts) {
      const geometry = new T.BufferGeometry();
      for (const key of ['position', 'normal'])
        geometry.setAttribute(key, new T.Float32BufferAttribute(arrays[key], 3));
      const mesh = new T.Mesh(geometry, material);
      mesh.castShadow = mesh.receiveShadow = true;
      frame.add(mesh);
    }
  }
  return { add, finish };
}

function propellers() {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    uniforms: { clock: { value: 0 } },
    vertexShader: `
      varying vec2 disc;
      void main(){
        disc=2.*uv-1.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 disc; uniform float clock;
      void main(){
        float r=length(disc);
        if(r<.115||r>.998) discard;
        float a=atan(disc.y,disc.x)+.47*r+clock;
        float pass=.5+.5*cos(3.*a);
        float streak=pow(pass,4.);
        float tip=smoothstep(.84,.88,r)*(1.-smoothstep(.93,.99,r));
        float ring=.038*cos(57.*r);
        vec3 ink=mix(vec3(.086,.109,.126),vec3(.79,.92,.95),tip*(.36+.59*streak));
        gl_FragColor=vec4(ink,(.16+.34*streak+ring+tip*.13)*(1.-smoothstep(.96,1.,r)));
      }`,
  });
}

// Finish stays in part space, with sub-pixel weave averaged out at flight distance.
function finishSurface(material, carbon) {
  material.defines = { ...material.defines, WEAVE: carbon ? 1 : 0 };
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 part;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\npart=position;');
    shader.fragmentShader =
      'varying vec3 part;\n' +
      shader.fragmentShader
        .replace(
          '#include <roughnessmap_fragment>',
          `
      #include <roughnessmap_fragment>
      vec2 panel=part.xz+part.y*vec2(.48,.84);
      vec2 weave=mat2(.83,.56,-.56,.83)*panel*130.;
      float zoom=1.-smoothstep(.38,1.68,length(fwidth(weave)));
      float grain=fract(sin(dot(floor(panel*vec2(1560.,430.)),vec2(12.9898,78.233)))*43758.5453);
      #if WEAVE == 1
        float fiber=mix(sin(weave.x*3.1416),sin(weave.y*3.1416),mod(floor(weave.x)+floor(weave.y),2.));
        diffuseColor.rgb*=.8+zoom*(.36*fiber+.085*grain);
        roughnessFactor+=zoom*(.067*fiber+.026*grain);
      #else
        diffuseColor.rgb*=1.+.12*zoom*(grain-.5);
        roughnessFactor+=zoom*.072*(grain-.5);
      #endif
    `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
      vec3 reflectionDir=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
      float streak=pow(max(0.,1.-abs(dot(reflectionDir,normalize(vec3(.46,-.15,.93)))-.23)),13.);
      outgoingLight+=vec3(.71,.87,1.)*streak*.44*max(.0,reflectionDir.y+.12)*metalnessFactor;
      #include <opaque_fragment>
    `,
        );
  };
}

export function drone(scene) {
  const root = new T.Group(),
    frame = new T.Group(),
    gimbal = new T.Group();
  scene.add(root);
  root.add(frame);
  frame.add(gimbal);
  root.scale.setScalar(0.665);
  const { add, finish } = batch(frame);
  const metals = [];
  const metal = (color, roughness, metalness = 0.86) => {
    const m = new T.MeshStandardMaterial({ color, roughness, metalness, envMapIntensity: 1.42 });
    metals.push(m);
    return m;
  };
  const gunmetal = metal(0x566471, 0.225);
  const titanium = metal(0x9babb9, 0.206, 0.93);
  const graphite = metal(0x202933, 0.32, 0.62);
  const ceramic = metal(0x101923, 0.21, 0.67);
  const copper = metal(0xbf7139, 0.3, 0.77);
  const glass = metal(0x133447, 0.105, 0.62);
  for (const m of metals) finishSurface(m, m === graphite);
  const cavity = new T.MeshLambertMaterial({ color: 0x05090e });
  const ice = new T.MeshBasicMaterial({ color: 0x80f7ff });
  const cyan = new T.MeshBasicMaterial({ color: 0x08cfef });
  const marker = new T.MeshBasicMaterial({ color: 0xff8551 });
  const hull = (m, ribs, bevel) => add(loft(ribs, bevel), m);
  const box = (m, x, y, z, w, h, d, ax = 0, ay = 0, az = 0) =>
    add(new T.BoxGeometry(w, h, d), m, x, y, z, ax, ay, az);
  const drum = (m, x, y, z, r, h, taper = 1, steps = 24) =>
    add(new T.CylinderGeometry(r * taper, r, h, steps), m, x, y, z);
  function strut(m, a, b, r, tip = r) {
    const origin = new V(...a),
      axis = new V(...b).sub(origin);
    const geo = new T.CylinderGeometry(tip, r, axis.length(), 6);
    geo.applyQuaternion(new T.Quaternion().setFromUnitVectors(new V(0, 1, 0), axis.normalize()));
    add(geo, m, (a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5);
  }
  // Central keel and split upper fairing taper into a recessed rear light.
  hull(graphite, [
    [-0.409, 0, 0.018, 0.061, 0.025],
    [-0.35, 0, 0.013, 0.123, 0.055],
    [-0.133, 0, -0.025, 0.171, 0.089],
    [0.152, 0, -0.021, 0.185, 0.09],
    [0.32, 0, 0.017, 0.146, 0.067],
    [0.361, 0, 0.035, 0.109, 0.04],
  ]);
  hull(
    ceramic,
    [
      [-0.36, 0, 0.058, 0.099, 0.018],
      [-0.123, 0, 0.063, 0.156, 0.054],
      [0.098, 0, 0.055, 0.169, 0.069],
      [0.273, 0, 0.082, 0.142, 0.038],
      [0.348, 0, 0.087, 0.121, 0.011],
    ],
    0.41,
  );
  hull(
    gunmetal,
    [
      [-0.404, 0, 0.034, 0.042, 0.013],
      [-0.17, 0, 0.103, 0.089, 0.024],
      [0.054, 0, 0.127, 0.082, 0.021],
      [0.157, 0, 0.133, 0.059, 0.011],
    ],
    0.55,
  );
  hull(graphite, [
    [-0.326, 0, 0.084, 0.016, 0.008],
    [-0.173, 0, 0.127, 0.044, 0.009],
    [0.04, 0, 0.148, 0.049, 0.007],
    [0.099, 0, 0.148, 0.021, 0.004],
  ]);
  hull(cavity, [
    [0.314, 0, 0.049, 0.142, 0.048],
    [0.369, 0, 0.048, 0.114, 0.03],
  ]);
  hull(cyan, [
    [0.36, 0, 0.05, 0.125, 0.012],
    [0.374, 0, 0.049, 0.107, 0.007],
  ]);
  box(ice, 0, 0.049, 0.374, 0.163, 0.006, 0.003);
  box(ceramic, 0, 0.054, 0.377, 0.022, 0.036, 0.008);
  // Exhaust louvres sit on a recessed bed behind the dorsal spine.
  box(cavity, 0, 0.125, 0.215, 0.136, 0.012, 0.089, 0.068);
  for (let i = -4; i <= 4; i++) box(gunmetal, i * 0.014, 0.132, 0.215, 0.007, 0.01, 0.083, 0.077);
  for (let i = -6; i <= 6; i++) box(cavity, i * 0.012, 0.008, 0.363, 0.007, 0.014, 0.014);
  for (let i = -4; i <= 4; i++) box(graphite, i * 0.014, 0.062, 0.357, 0.009, 0.007, 0.022);
  for (const s of [-1, 1]) {
    box(cavity, s * 0.109, 0.048, 0.371, 0.023, 0.021, 0.012);
    box(ice, s * 0.108, 0.05, 0.378, 0.011, 0.009, 0.004);
    box(gunmetal, s * 0.102, 0.006, 0.347, 0.032, 0.021, 0.04, 0.1, -s * 0.39);
    box(titanium, s * 0.153, 0.01, 0.252, 0.006, 0.016, 0.074, 0, -s * 0.29);
  }

  for (let i = 0; i < 4; i++)
    box(i === 0 ? ice : cyan, 0, 0.156 - 0.00017 * i, -0.042 + i * 0.016, 0.034 - 0.003 * i, 0.004, 0.006);
  // Suspended gimbal and coated lens; rotate the entire optical assembly.
  drum(cavity, 0, -0.072, -0.264, 0.087, 0.08);
  gimbal.position.set(0, -0.12, -0.296);
  const optics = batch(gimbal);
  optics.add(
    loft([
      [-0.067, 0, 0, 0.073, 0.061],
      [0.035, 0, 0, 0.085, 0.068],
      [0.08, 0, 0.003, 0.052, 0.049],
    ]),
    graphite,
  );
  for (const [z, r, m] of [
    [-0.069, 0.061, titanium],
    [-0.082, 0.057, ceramic],
    [-0.094, 0.045, glass],
    [-0.097, 0.03, cavity],
  ]) {
    optics.add(new T.CylinderGeometry(r, r, 0.014, 28), m, 0, 0, z, PI / 2);
  }
  optics.finish();
  const blur = propellers(),
    disks = [];
  // Soft optical bloom confined to the emitters, without a full-screen pass.
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const c = canvas.getContext('2d'),
    grad = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, '#b7ffff');
  grad.addColorStop(0.23, '#27edff86');
  grad.addColorStop(1, '#20ddff00');
  c.fillStyle = grad;
  c.fillRect(0, 0, 64, 64);
  const glow = new T.SpriteMaterial({
    map: new T.CanvasTexture(canvas),
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    opacity: 0.63,
  });
  function beacon(x, y, z, w, h) {
    const light = new T.Sprite(glow);
    light.scale.set(w, h, 1);
    light.position.set(x, y, z);
    light.renderOrder = 6;
    frame.add(light);
  }
  beacon(0, 0.054, 0.391, 0.51, 0.102);
  for (const s of [-1, 1]) {
    // Brushed shoulder armour, open air intakes and inlaid navigation strips.
    hull(
      titanium,
      [
        [-0.338, s * 0.102, 0.045, 0.014, 0.016],
        [-0.214, s * 0.137, 0.072, 0.036, 0.027],
        [-0.026, s * 0.157, 0.077, 0.042, 0.042],
        [0.16, s * 0.155, 0.079, 0.05, 0.041],
        [0.29, s * 0.138, 0.093, 0.035, 0.024],
        [0.349, s * 0.116, 0.094, 0.012, 0.009],
      ],
      0.39,
    );
    hull(gunmetal, [
      [-0.186, s * 0.092, 0.088, 0.012, 0.016],
      [-0.014, s * 0.108, 0.103, 0.024, 0.028],
      [0.108, s * 0.118, 0.104, 0.026, 0.028],
      [0.326, s * 0.107, 0.103, 0.011, 0.009],
    ]);
    strut(cyan, [s * 0.077, 0.127, -0.169], [s * 0.084, 0.14, 0.042], 0.006);
    strut(ice, [s * 0.084, 0.14, 0.042], [s * 0.113, 0.125, 0.225], 0.006, 0.004);
    strut(cyan, [s * 0.113, 0.125, 0.225], [s * 0.121, 0.108, 0.335], 0.004);
    for (let k = 0; k < 5; k++) box(cavity, s * 0.184, -0.022, 0.072 - 0.026 * k, 0.019, 0.069, 0.015, 0.31);
    // Keyed fasteners and paired thermal channels.
    for (let i = 0; i < 4; i++) {
      const z = -0.094 + i * 0.027;
      box(cavity, s * 0.149, 0.119 + i * 0.001, z, 0.029, 0.01, 0.009, 0.084, s * 0.28);
    }
    for (const z of [-0.13, 0.145]) {
      drum(ceramic, s * 0.164, z < 0 ? 0.102 : 0.118, z, 0.014, 0.011);
      drum(titanium, s * 0.164, z < 0 ? 0.109 : 0.125, z, 0.008, 0.005, 1, 6);
      drum(cavity, s * 0.164, z < 0 ? 0.112 : 0.128, z, 0.003, 0.002, 1, 6);
    }
    for (const e of [-1, 1]) {
      const x = (e < 0 ? 0.52 : 0.477) * s,
        z = e * (e < 0 ? 0.343 : 0.373);
      const rootZ = e < 0 ? -0.164 : 0.141,
        base = [s * 0.136, 0.011, rootZ];
      const top = (u, d, h, w, a) => [
        Math.abs(base[0] + (x - base[0]) * u),
        -(rootZ + (z - rootZ) * u + d * e),
        h,
        w,
        a,
      ];
      // Each arm carries two load paths around a triangular opening.
      function spar(m, ribs) {
        const shape = loft(ribs);
        shape.rotateY(PI / 2);
        if (s < 0) {
          shape.scale(-1, 1, 1);
          for (const key of ['position', 'normal']) {
            const attr = shape.attributes[key];
            for (let j = 0; j < attr.count; j += 3) {
              const a = new V().fromBufferAttribute(attr, j),
                b = new V().fromBufferAttribute(attr, j + 1);
              attr.setXYZ(j, b.x, b.y, b.z);
              attr.setXYZ(j + 1, a.x, a.y, a.z);
            }
          }
        }
        add(shape, m);
      }
      spar(graphite, [
        top(0, 0, 0.029, 0.105, 0.046),
        top(0.35, 0.046, 0.031, 0.039, 0.039),
        top(0.78, 0.024, 0.047, 0.034, 0.032),
        top(1.01, 0, 0.059, 0.054, 0.022),
      ]);
      spar(gunmetal, [
        top(0.035, 0.041, 0.061, 0.064, 0.032),
        top(0.31, 0.061, 0.075, 0.047, 0.031),
        top(0.81, 0.023, 0.085, 0.031, 0.023),
        top(0.98, 0.005, 0.092, 0.027, 0.012),
      ]);
      spar(titanium, [
        top(0.06, -0.062, 0.028, 0.032, 0.025),
        top(0.38, -0.089, 0.021, 0.018, 0.017),
        top(0.84, -0.029, 0.053, 0.026, 0.023),
        top(1, 0, 0.07, 0.018, 0.02),
      ]);
      spar(cavity, [
        top(0.204, 0.062, 0.103, 0.026, 0.007),
        top(0.68, 0.034, 0.104, 0.019, 0.007),
        top(0.861, 0.014, 0.101, 0.01, 0.007),
      ]);
      spar(cyan, [
        top(0.245, 0.06, 0.111, 0.012, 0.003),
        top(0.39, 0.056, 0.112, 0.011, 0.003),
        top(0.79, 0.026, 0.112, 0.007, 0.002),
      ]);
      for (let i = 0; i < 3; i++) {
        const u = 0.207 + i * 0.039;
        spar(titanium, [top(u, -0.083, 0.032, 0.022, 0.007), top(u + 0.014, -0.083, 0.032, 0.022, 0.007)]);
      }
      strut(cavity, [s * 0.18, -0.039, rootZ - 0.058 * e], [s * 0.428, 0.024, z - 0.083 * e], 0.018, 0.012);
      strut(titanium, [s * 0.179, 0.031, rootZ], [s * 0.204, -0.056, rootZ - 0.09 * e], 0.016, 0.012);
      // Outrunner motors with exposed windings, alloy rims and landing skids.
      drum(ceramic, x, 0.008, z, 0.043, 0.066, 1.48);
      drum(e > 0 ? ice : marker, x, 0.034, z, 0.066, 0.014);
      drum(gunmetal, x, 0.065, z, 0.068, 0.05, 1.07);
      drum(cavity, x, 0.066, z, 0.069, 0.009);
      drum(titanium, x, 0.083, z, 0.074, 0.008);
      drum(copper, x, 0.103, z, 0.06, 0.035);
      for (let k = 0; k < 3; k++) drum(cavity, x, 0.095 + k * 0.009, z, 0.061, 0.0019);
      for (let i = 0; i < 10; i++) {
        const a = (tau * i) / 10;
        box(graphite, x + 0.06 * sin(a), 0.106, z + 0.06 * cos(a), 0.027, 0.036, 0.009, 0, a);
      }
      drum(titanium, x, 0.13, z, 0.066, 0.019, 0.94);
      drum(cavity, x, 0.15, z, 0.059, 0.023, 0.8);
      drum(cyan, x, 0.165, z, 0.045, 0.006);
      for (let i = 0; i < 6; i++) {
        const a = (tau * i) / 6;
        drum(graphite, x + 0.055 * sin(a), 0.142, z + 0.055 * cos(a), 0.0048, 0.008, 1, 6);
      }
      drum(ceramic, x, 0.176, z, 0.038, 0.022, 0.82);
      drum(titanium, x, 0.192, z, 0.015, 0.008, 1, 6);
      if (e > 0) beacon(x, 0.036, z + 0.065, 0.19, 0.1);
      strut(graphite, [x, -0.006, z], [x - 0.083 * s, -0.065, z - 0.092 * e], 0.031, 0.018);
      strut(cavity, [x - 0.041 * s, -0.063, z - 0.061 * e], [x - 0.11 * s, -0.062, z - 0.118 * e], 0.014);
      const disk = new T.Mesh(new T.PlaneGeometry(0.65, 0.65), blur);
      disk.position.set(x, 0.172, z);
      disk.rotation.x = -PI / 2;
      disk.renderOrder = 5;
      frame.add(disk);
      disks.push(disk);
    }
  }
  finish();
  function reflect(renderer) {
    // Bake a local light probe once at the waterline. The environment is
    // shared by the airframe materials only, avoiding a per-frame cube pass.
    const target = new T.WebGLCubeRenderTarget(128, { type: T.UnsignedByteType });
    const probe = new T.CubeCamera(0.06, 196, target);
    probe.position.set(0.1, 1.18, -0.1);
    root.visible = false;
    probe.update(renderer, scene);
    root.visible = true;
    for (const m of metals) {
      m.envMap = target.texture;
      m.needsUpdate = true;
    }
  }
  const opticRotation = new T.Quaternion(),
    opticAxis = new V(1, 0, 0);
  let spin = 0;
  function pose(time, dt, v, acceleration, tilt, climb, heading) {
    root.rotation.y = heading;
    // Pitch and roll follow forces in the aircraft's own axes. The gimbal
    // cancels these tilts but inherits the heading from the root.
    const c = cos(heading),
      s = sin(heading);
    const x = clamp(0.018 * (s * (v.x + acceleration.x) + c * (v.z + acceleration.z)), -0.31, 0.31);
    const z = clamp(
      -0.013 * (c * v.x - s * v.z) - 0.017 * (c * acceleration.x - s * acceleration.z),
      -0.28,
      0.28,
    );
    frame.rotation.x = damp(frame.rotation.x, x, 7.1, dt);
    frame.rotation.z = damp(frame.rotation.z, z, 7.1, dt);
    frame.position.y = 0.012 * sin(1.66 * time) + 0.004 * sin(3.2 * time);
    gimbal.quaternion
      .copy(frame.quaternion)
      .invert()
      .multiply(opticRotation.setFromAxisAngle(opticAxis, tilt));
    spin += dt * (24 + 0.95 * climb);
    disks.forEach((d, i) => (d.rotation.z = (i === 0 || i === 3 ? 1 : -1) * spin + i * 1.23));
    blur.uniforms.clock.value = spin * 0.1;
    glow.opacity = 0.61 + 0.085 * sin(time * 2.7);
  }
  return {
    root,
    gimbal,
    pose,
    reflect,
    reset() {
      spin = 0;
      root.rotation.y = 0;
      frame.rotation.set(0, 0, 0);
    },
  };
}
