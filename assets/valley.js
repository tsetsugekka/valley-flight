import { riverStones, sedges, understory } from './riverbank.js?v=3';
import { boardwalk } from './boardwalk.js?v=3';
import { bridges } from './bridges.js?v=2';
import { summit } from './summit.js?v=1';
import { floodplain } from './floodplain.js?v=2';
import { crossings, mouth } from './reaches.js?v=1';
import * as T from './vendor/three.module.min.js';

import {
  bankOffset, bedMap, bedUV, channel, deckDistance, grid, groundAt, sandbar, springBank, trail, trailPost,
  trailDistance, tread, tussocks, valleyRim, walkDistance, wallX, wallZ, westLimit,
} from './terrain.js?v=7';

let seed = 85431;
function rand() {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
}
const { sin, cos, abs, min, max, PI } = Math;
const blend = (a, b, x) => T.MathUtils.smoothstep(x, a, b);
const noiseGrid = Float32Array.from({ length: 65536 }, rand);
function noise(x, z) {
  const i = Math.floor(x),
    j = Math.floor(z),
    u = x - i,
    v = z - j;
  const at = (a, b) => noiseGrid[(a & 255) + ((b & 255) << 8)];
  return (
    (1 - v) * ((1 - u) * at(i, j) + u * at(i + 1, j)) + v * ((1 - u) * at(i, j + 1) + u * at(i + 1, j + 1))
  );
}
function art(name) {
  const map = new T.TextureLoader().load(new URL('./' + name + '.webp', import.meta.url).href);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}
function surfaceData(name) {
  const map = art(name);
  map.colorSpace = T.NoColorSpace;
  return map;
}
// Both the gimbal and the mirrored camera see the same sky by direction.
// The packed upper hemisphere stores linear radiance raised to 1/2.2.
function sky(scene, granite, grain, clock) {
  const daylight = surfaceData('summer-sky');
  daylight.wrapS = T.RepeatWrapping;
  const dome = new T.Mesh(
    new T.SphereGeometry(1, 40, 22),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: { daylight: { value: daylight }, clock },
      vertexShader: `
      varying vec3 direction;
      void main(){
        direction=position;
        vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*direction,1.);
        gl_Position=clip.xyww;
      }`,
      fragmentShader: `
      uniform sampler2D daylight;
      uniform float clock;
      varying vec3 direction;
      void main(){
        vec3 d=normalize(direction);
        d.xz-=d.y*vec2(.113,.038)*sin(clock*.027);
        d=normalize(d);
        float azimuth=atan(d.x,-d.z);
        float elevation=asin(clamp(d.y,0.,1.));
        float lift=.097*(1.-smoothstep(.60,1.57,elevation));
        // Preserve angular detail ahead and continue around the back
        // for the upward rays seen in a straight-down reflection.
        float u=.5+.159154943*(azimuth+.958*sin(azimuth));
        vec2 uv=vec2(u,lift+.63662*elevation);
        // The two sides of atan meet at the same texel. Use the short
        // gradient across that wrap so the rear view has no vertical seam.
        vec2 dx=dFdx(uv),dy=dFdy(uv);
        dx.x-=round(dx.x);
        dy.x-=round(dy.x);
        vec3 radiance=textureGrad(daylight,uv,dx,dy).rgb;
        // At the back of the packed dome a broad view spans just a few
        // columns. Blend in a second cloud bank from the detailed sector.
        vec2 clouds=vec2(.68+.212*atan(-d.x,d.z),uv.y+.063*(1.-uv.y));
        radiance=mix(radiance,texture2D(daylight,clouds).rgb,smoothstep(.62,.94,d.z));
        vec3 sky=pow(radiance,vec3(2.2))*2.65;
        float clear=smoothstep(.05,.15,sky.b-sky.r)* (1.-smoothstep(.22,.57,sky.r));
        sky*=mix(vec3(1.815,1.728,1.68),vec3(.678,1.16,1.58),clear);
        gl_FragColor=vec4(sky,1.);
        #include <colorspace_fragment>
      }`,
    }),
  );
  dome.frustumCulled = false;
  dome.renderOrder = 7;
  scene.add(dome);
  // Skyline elevations in source pixels, sampled across the 2172 × 724
  // range. Only the portion below this contour is mountain geometry.
  // prettier-ignore
  const outline=[
    236, 236, 237, 238, 239, 239, 240, 240, 241, 241, 241, 240, 242, 242, 242, 242, 244, 244, 242, 241, 239, 240, 241, 244,
    244, 244, 243, 240, 238, 236, 233, 232, 232, 234, 235, 235, 233, 232, 230, 229, 226, 226, 226, 228, 231, 233, 236, 237,
    240, 240, 239, 243, 241, 241, 243, 245, 247, 247, 246, 247, 247, 246, 248, 250, 249, 248, 249, 248, 246, 246, 247, 249,
    252, 253, 255, 258, 260, 260, 263, 263, 266, 267, 270, 270, 273, 274, 276, 277, 279, 279, 283, 283, 285, 287, 289, 291,
    292, 293, 295, 295, 293, 293, 292, 290, 288, 286, 284, 282, 282, 278, 277, 274, 272, 271, 269, 267, 264, 262, 261, 261,
    260, 258, 258, 256, 256, 256, 255, 254, 255, 257, 259, 260, 262, 263, 266, 268, 269, 271, 272, 274, 276, 277, 279, 282,
    282, 280, 281, 284, 286, 287, 286, 285, 284, 281, 278, 275, 274, 275, 277, 277, 274, 276, 277, 274, 273, 272, 271, 270,
    267, 266, 264, 263, 260, 259, 259, 260, 261, 261, 261, 263, 264, 263, 263, 265, 267, 268, 267, 265, 266, 269, 273, 276,
    276, 278, 277, 276, 279, 278, 278, 279, 282, 283, 281, 279, 278, 280, 282, 283, 282, 286, 285, 279, 277, 276, 274, 271,
    272, 269, 268, 267, 267, 269, 272, 275, 276, 277, 276, 278, 278, 281, 282, 280, 284, 285, 284, 287, 292, 293, 290, 285,
    282, 278, 273, 273, 271, 269, 270, 272, 277, 280, 275, 273, 269, 266, 264, 261, 258, 259, 262, 262, 257, 258, 256, 253,
    251, 250, 247, 247, 248, 249, 251, 253, 252, 255, 257, 260, 257, 257, 259, 258, 255, 254, 253, 254, 256, 253, 251, 246,
    243, 242, 243, 244, 248, 252, 253, 252, 251, 248, 248, 248, 251, 255, 259, 262, 264, 262, 259, 256, 254, 256, 258, 261,
    261, 261, 261, 260, 256, 253, 254, 251, 249, 250, 252, 253, 252, 254, 255, 256, 258, 260, 261, 261, 262, 265, 268, 269,
    270, 271, 274, 277, 278, 279, 279, 278, 279, 280, 283, 285, 286, 287, 286, 289, 291, 291, 291, 290, 290, 291, 291, 292,
    293, 294, 295, 295, 296, 297, 294, 290, 287, 286, 286, 290, 290, 289, 286, 283, 279, 278, 278, 278, 282, 284, 285, 287,
    286, 286, 286, 285, 281, 279, 280, 282, 281, 283, 286, 292, 292, 287, 287, 287, 289, 292, 294, 300, 301, 303, 310, 309,
    309, 309, 302, 301, 300, 302, 304, 305, 305, 308, 308, 309, 311, 311, 310, 310, 310, 310, 310, 310, 308, 307, 307, 307,
    307, 307, 309, 309, 311, 312, 314, 314, 315, 316, 317, 317, 319, 318, 315, 313, 311, 308, 305, 302, 300, 299, 296, 295,
    294, 292, 291, 289, 288, 287, 287, 285, 284, 283, 283, 284, 284, 283, 283, 282, 281, 281, 282, 285, 287, 288, 290, 291,
    292, 293, 292, 291, 290, 288, 289, 289, 289, 291, 294, 296, 297, 299, 301, 302, 304, 306, 307, 310, 311, 312, 313, 313,
    313, 314, 315, 317, 319, 318, 317, 315, 315, 315, 317, 318, 320, 321, 323, 323, 325, 326, 328, 348, 365, 365, 367, 369,
    372, 372, 372, 372, 372, 370, 360, 351, 350, 351, 353, 353, 354, 355, 355, 357,
  ];
  // Project the original skyline along spurs that advance towards the
  // valley floor. Sampling more densely near the crest keeps the rock
  // profile intact at the gimbal's longest focal length.
  const across = 4 * (outline.length - 1);
  const rows = 5;
  const ridge = new T.PlaneGeometry(330, 108, across, rows);
  const { position, uv } = ridge.attributes;
  for (let i = 0; i <= across; i++) {
    const j = min(outline.length - 2, Math.floor(i / 4));
    const h = T.MathUtils.lerp(outline[j], outline[j + 1], i / 4 - j);
    const tooth = 3.1 * noise(i * 0.31, 3) + 1.4 * noise(i, 17);
    for (let row = 0; row <= rows; row++) {
      const k = row * (across + 1) + i;
      const t = (row / rows) ** 1.75;
      const span = i - across / 2;
      const fold = span * (1 + t * 1.07) + 6.2 * noise(i * 0.035, t * 9);
      const depth =
        (1 - t) *
        (2.1 * noise(i * 0.021, 11) +
          min(1, 3 * t) * (6 + 8 * noise(fold * 0.023, 41) + 3 * noise(fold * 0.091, 98)));
      const y = (1 - (h + tooth + 0.72) / 724) * (1 - t);
      const scale = 1 - depth / 141;
      position.setXYZ(k, position.getX(k) * scale, 108 * (y - 0.5) * scale, depth);
      uv.setY(k, y);
    }
  }
  const map = art('alps');
  const horizon = new T.Mesh(ridge, new T.MeshBasicMaterial({ map, fog: false }));
  // Let the foreground fill the depth buffer first. The detailed rock
  // shader is then only evaluated through actual gaps in the forest.
  horizon.renderOrder = 5;
  horizon.material.onBeforeCompile = (shader) => {
    shader.uniforms.granite = { value: granite };
    shader.uniforms.grain = { value: grain };
    shader.fragmentShader =
      'uniform sampler2D granite, grain;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
      // Keep the large snowfields in the source. Layer smaller fractures
      // in two rock strata, aligned with the fall line on each flank.
      vec2 pixel=1./vec2(textureSize(map,0));
      vec2 p=(vMapUv-vec2(.5,.54))/pixel;
      float side=clamp(p.x*.0105+.16,-1.,1.);
      vec2 fold=vec2(p.x-.64*side*p.y,p.y);
      fold.x+=7.*(texture2D(grain,p*.00021).r-.5)+1.84*(texture2D(grain,p*.00113).r-.5);
      vec2 rock=fold*vec2(.007,.0032);
      vec2 chip=mat2(.92,.38,-.38,.92)*p*.012;
      float slab=dot(texture2D(granite,rock).rgb,vec3(.3,.58,.12));
      float split=dot(texture2D(granite,chip).rgb,vec3(.39,.53,.08));
      float plane=texture2D(grain,fold*vec2(.00064,.00020)).r;
      float rib=texture2D(grain,fold*vec2(.0021,.00066)).r;
      float fissure=abs(.5-rib);
      float grit=clamp((slab-.154)*1.78+(split-.154)*1.55,-.44,.62);
      vec2 tc=vMapUv+pixel*vec2(1.61*grit+.61*(rib-.5),grit+.43*(plane-.5));
      vec3 cliff=texture2D(map,tc).rgb;
      vec3 soft=.25*(texture2D(map,tc+pixel.xy).rgb+texture2D(map,tc-pixel.xy).rgb
        +texture2D(map,tc+vec2(pixel.x,-pixel.y)).rgb+texture2D(map,tc-vec2(pixel.x,-pixel.y)).rgb);
      float snow=smoothstep(.29,.59,cliff.r+grit*.12);
      float facet=(plane-.48)*.28+(fissure-.23)*.32+grit*.67;
      cliff+=.77*(cliff-soft);
      cliff*=vec3(1.02,1.09,1.07)*(.77+facet*mix(1.,.24,snow));
      float sunward=smoothstep(-.02,.07,soft.g-cliff.g-.016)*smoothstep(.51,.64,vMapUv.y);
      cliff+=vec3(.16,.136,.081)*max(0.,facet+.25*sunward)*(1.-snow);
      vec3 ice=vec3(.79,.9,1.02)*(.84+.21*plane+.12*grit);
      cliff=mix(cliff,ice,snow*.69);
      diffuseColor.rgb=mix(vec3(.26,.395,.529),max(cliff,vec3(.017)),.27+.61*smoothstep(.38,.64,vMapUv.y));
    `,
      );
  };
  horizon.scale.set(1.2, 1.76, 1);
  const range = new T.Group();
  // Place the joins well below the lateral ridges, behind the treeline.
  for (let i = 0; i < 4; i++) {
    if (i === 2) continue;
    const face = i === 0 ? horizon : horizon.clone();
    face.position.set(0, 0, 0);
    face.rotation.y = (i * PI) / 2;
    face.translateZ(-141);
    if (i) face.scale.y = 1.03;
    range.add(face);
  }
  // Banks of valley cloud sit in front of the high cirque, behind the
  // wooded ridges. Only their thinner edges cross the central snowfields.
  const veils = new T.Mesh(
    new T.PlaneGeometry(166, 46),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { grain: { value: grain }, clock },
      vertexShader: `
        varying vec2 site;
        varying float density;
        void main() {
          site=position.xy;
          density=modelMatrix[2].z<0. ? .32 : 1.;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader: `
        varying vec2 site;
        varying float density;
        uniform sampler2D grain;
        uniform float clock;
        float lobe(vec2 p, vec2 radii) {
          p/=radii;
          return exp(-dot(p,p));
        }
        void main() {
          vec2 q=site*vec2(.0007,.00121)-vec2(clock*.00023,0.);
          float billow=.49*texture2D(grain,q).r+.26*texture2D(grain,q*2.39).r
            +.16*texture2D(grain,q*5.5).r+.09*texture2D(grain,q*13.8).r;
          vec2 p=site+vec2(2.4*sin(clock*.038),14.*(billow-.5));
          float bank=lobe(p-vec2(-26.,2.),vec2(19.,4.9))+.58*lobe(p-vec2(-12.,-.1),vec2(11.,2.6))
            +.79*lobe(p-vec2(29.,-4.2),vec2(20.,2.7))+.59*lobe(p-vec2(11.,-6.),vec2(9.,1.25));
          float a=bank*smoothstep(.26,.76,billow+bank*.09);
          a*=density;
          vec3 light=mix(vec3(.38,.508,.647),vec3(.96,1.,1.04),smoothstep(-5.,7.,site.y+5.*billow));
          gl_FragColor=vec4(light,min(.85,a*.87));
          #include <colorspace_fragment>
        }`,
    }),
  );
  veils.position.set(0, 24, -111);
  range.add(veils);
  summit(range, noise, granite, grain, art('summit'));
  const downslope = veils.clone();
  downslope.rotation.y = PI;
  downslope.scale.set(1.31, .76, 1);
  downslope.position.set(5, 13.2, 107);
  range.add(downslope);
  scene.add(range);
  return range;
}

// A narrow sight line through foreground trees leaves the camera level,
// including on the way to the overhead view. Keep reflections and shadows.
function clearSight(material, actor) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.craft = { value: actor };
    shader.vertexShader =
      `uniform vec3 craft;
      varying vec4 viewGap;
      #ifdef TREE_AXIS
        attribute vec4 stem;
        varying float treeFade;
      #endif
      ` +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `
      #include <project_vertex>
      vec4 tree=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        tree=instanceMatrix*tree;
      #endif
      vec3 sight=cameraPosition-craft;
      vec3 rel=(modelMatrix*tree).xyz-craft;
      float u=dot(sight,rel)/max(.01,dot(sight,sight));
      viewGap=vec4(rel-u*sight,u);
      // The photographic lens has no airframe in front of it.
      if(craft.y > 50.) viewGap.w=-1.;
      #ifdef TREE_AXIS
        treeFade=0.;
        if(stem.w>0. && craft.y<50.){
          // Solve in a frame sheared by the trunk lean. The root, trunk
          // and all attached boughs share a single visibility factor.
          vec2 offset=stem.xy-craft.xz-vec2(stem.z*craft.y,0.);
          vec2 path=sight.xz+vec2(sight.y*stem.z,0.);
          float reach=clamp(dot(path,offset)/max(.0001,dot(path,path)),0.,1.);
          float above=max(0.,craft.y+reach*sight.y-stem.w);
          float gap=length(vec3(offset-reach*path,above));
          float limit=.45-.128*reach;
          treeFade=smoothstep(.024,.095,reach)*(1.-smoothstep(limit-.074,limit+.08,gap));
          #ifndef USE_INSTANCING
            viewGap.w=-1.;
          #endif
        }
      #endif
    `,
      );
    shader.fragmentShader =
      `varying vec4 viewGap;
      #ifdef TREE_AXIS
        varying float treeFade;
      #endif
      ` +
      shader.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        `
      #include <clipping_planes_fragment>
      if(cameraPosition.y>0.){
        float coverage=0.;
        if(viewGap.w>.035 && viewGap.w<1.2){
          float clearance=.73-.28*min(1.,viewGap.w);
          coverage=smoothstep(.035,.165,viewGap.w)*(1.-smoothstep(clearance-.24,clearance+.12,length(viewGap.xyz)));
        }
        #ifdef TREE_AXIS
          coverage=max(coverage,treeFade);
        #endif
        float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
        if(coverage>grain)discard;
      }
    `,
      );
  };
  return material;
}

function instances(scene, geo, material) {
  const groups = new Map(),
    o = new T.Object3D();
  const blades = geo.userData.blades;
  const backdrop = geo.attributes.position.count < 6 && !geo.userData.split;
  const step = blades ? 5 : backdrop ? 36 : 10;
  return {
    add(x, y, z, w, h, d, color, rx = 0, ry = 0, rz = 0, stem) {
      o.position.set(x, y, z);
      o.rotation.set(rx, ry, rz);
      o.scale.set(w, h, d);
      o.updateMatrix();
      const band = Math.floor(z / step);
      // Dense grass either side of the channel rarely shares a frustum.
      const key = blades ? band * 2 + Number(x > 0) : band;
      if (!groups.has(key)) groups.set(key, { band, group: [] });
      groups.get(key).group.push([o.matrix.clone(), new T.Color(color), stem]);
    },
    finish() {
      for (const { band, group } of groups.values()) {
        // Each sedge clump is ordered by independent blades. Bands share
        // vertex buffers, but can draw fewer complete blades at distance.
        const axes = material.defines?.TREE_AXIS;
        const geometry = blades || axes ? new T.BufferGeometry() : geo;
        if (blades || axes) {
          for (const [key, attr] of Object.entries(geo.attributes)) geometry.setAttribute(key, attr);
          geometry.setIndex(geo.index);
        }
        if (axes) {
          const stems = new Float32Array(group.length * 4);
          group.forEach(([, , stem], i) => {
            if (stem) stems.set(stem, i * 4);
          });
          geometry.setAttribute('stem', new T.InstancedBufferAttribute(stems, 4));
        }
        const m = new T.InstancedMesh(geometry, material, group.length);
        if (geo.userData.forest) m.renderOrder = 2;
        if (geo.userData.blossom) {
          // Decimate uniformly over both banks and all hummocks, instead of
          // cutting entire islands off at the edge of a draw band.
          for (let i = group.length - 1; i > 0; i--) {
            const j = Math.floor((i + 1) * noise(i * 7.13, band));
            [group[i], group[j]] = [group[j], group[i]];
          }
          m.userData.blooms = group.length;
        }
        if ((blades || geo.userData.blossom) && band * step >= 145) m.userData.range = 71;
        if (blades) {
          m.userData.blades = blades;
          // Keep roots and wind in register on both sides of the
          // waterline. The rippled half-resolution mirror needs less detail.
          const stride = geometry.index.count / blades;
          const reflected = geo.userData.mirroredBlades;
          m.onBeforeRender = (_, __, lens) => {
            geometry.setDrawRange(0, stride * (lens.position.y < 0 ? reflected : m.userData.visibleBlades));
          };
        }
        m.receiveShadow = true;
        m.castShadow = material.map != null && !geo.userData.near;
        if (material.alphaTest && material.map) material.alphaToCoverage = true;
        if (material.alphaTest > 0)
          m.customDepthMaterial = new T.MeshDepthMaterial({
            depthPacking: T.RGBADepthPacking,
            map: material.map,
            alphaTest: 0.42,
          });
        group.forEach(([mat, color], i) => {
          m.setMatrixAt(i, mat);
          m.setColorAt(i, color);
        });
        scene.add(m);
        // Establish full bounds before distant geometry or a partial
        // blossom count can become the first frame seen by the camera.
        if (geo.userData.distant || geo.userData.blossom) m.computeBoundingSphere();
        if (geo.userData.distant) m.userData.levels = [geometry, geo.userData.distant];
        m.userData.band = (band + 0.5) * step;
        const local = material.vertexColors || !material.map || geo.userData.near;
        // Trunks still screen reflected sky in a long lens. Keep them
        // with the distant forest until both pass out of view together.
        if (backdrop || !local) m.userData.range = 148;
        if (geo.userData.near || (geo.attributes.position.count <= 36 && !material.map))
          m.userData.detail = true;
        if (local) {
          if (!blades && !geo.userData.blossom) m.layers.set(1);
          if (geo.userData.crown) {
            // The entire top layer is transparent below its lowest spray.
            m.userData.range = 90;
            m.userData.lowestCrown = Math.min(...group.map(([mat]) => mat.elements[13]));
          }
        }
      }
    },
  };
}
// Bake soft occlusion where stones and shrubs touch the river bed. This
// remains visible beyond the moving sun shadow and under the water.
function groundShade(limit) {
  const density = min(18, Math.floor(limit / grid.length));
  const width = grid.width * density,
    height = grid.length * density;
  const pixels = new Uint8Array(width * height).fill(255);
  const map = new T.DataTexture(pixels, width, height, T.RedFormat);
  map.generateMipmaps = true;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.needsUpdate = true;
  function shade(x, z, radius, strength) {
    const cx = (x + grid.width * 0.5) * density - 0.5,
      cz = (z - grid.minZ) * density - 0.5;
    const r = radius * density;
    for (let j = max(0, Math.ceil(cz - r)); j < min(height, cz + r); j++) {
      for (let i = max(0, Math.ceil(cx - r)); i < min(width, cx + r); i++) {
        const t = max(0, 1 - ((i - cx) ** 2 + (j - cz) ** 2) / (r * r));
        const index = j * width + i;
        pixels[index] = min(pixels[index], 255 * (1 - strength * t * t));
      }
    }
  }
  return { map, shade };
}
// Collapse only interior samples. Adjacent tiles, even at different
// resolutions, keep exactly the same edge vertices and normals.
export function distantBedIndices(full, cols, left, top, right, bottom) {
  const stride = cols + 1, triangles = [];
  const snap = (id) => {
    const x = id % stride, z = Math.floor(id / stride);
    if (x === left || x === right || z === top || z === bottom) return id;
    return id - (x - left - 1) % 3 - ((z - top - 1) % 3) * stride;
  };
  for (let k = 0; k < full.length; k += 3) {
    const a = snap(full[k]), b = snap(full[k + 1]), c = snap(full[k + 2]);
    if (a !== b && a !== c && b !== c) triangles.push(a, b, c);
  }
  return triangles;
}
function earth(scene, actor, occlusion) {
  const { width, length, cols, rows, minZ } = grid;
  const ground = new T.PlaneGeometry(width, length, cols, rows)
    .rotateX(-Math.PI / 2)
    .translate(0, 0, minZ + length / 2);
  const v = ground.attributes.position,
    colors = new Float32Array(v.count * 3),
    c = new T.Color();
  for (let i = 0; i < v.count; i++) {
    const x = v.getX(i),
      z = v.getZ(i),
      { x: mid, w, bar, woods, shelf } = channel(z);
    const side = x > mid ? 1 : -1,
      n = noise(x * 1.71, z * 1.7),
      f = noise(x * 0.32, z * 0.32);
    const bank = min(abs(x - mid) - w - bankOffset(z, side), springBank(x, z));
    const lane = abs(bank - trail(z, side) + 0.26 * (n - 0.5));
    const grass = blend(0.34, 0.93, lane) * (1 - bar) * blend(0.25, 0.87, bank);
    v.setY(i, groundAt(x, z));
    c.set(0xb8bcc0).lerp(new T.Color(0xffffff), blend(-1.42, 0.24, bank));
    c.lerp(new T.Color(0x898c5c), max(grass * 0.84, blend(shelf - 0.4, shelf + 0.7, bank)));
    c.multiplyScalar(
      (0.62 + f * 0.59 + n * 0.39) * (0.85 + 0.29 * sin(x * 0.73 + z * 0.23 + f) + bar * 1.83 + woods * 0.1),
    );
    if (bar > 0) {
      // Pale exposed gravel gives way to darker, green-grey submerged deposits.
      const dry = blend(-0.2, 0.14, v.getY(i));
      const pocket = noise(x * 0.55 + z * 0.13, z * 0.24);
      const tint = new T.Color(0.76, 0.978, 1.06).lerp(new T.Color(0.982, 1.062, 1.23), dry);
      c.lerp(tint.multiplyScalar((0.9 + pocket * 1.41 + 2.29 * dry) * (0.82 + 0.36 * f)), 0.8 * bar);
      c.multiplyScalar(1 - 0.66 * bar * blend(shelf - 2.1, shelf + 0.13, bank + 1.35 * (pocket - 0.5)));
      c.lerp(new T.Color(0x484c39), bar * blend(shelf - 1.1, shelf + 1.17, bank + f));
      c.lerp(new T.Color(0x536348), blend(75, 99, -z) * blend(0.4, 2.6, bank));
    }
    const strand = bedMap[4 * i + 1] / 255;
    if (strand) c.lerp(new T.Color(2.05, 2.87, 2.43).multiplyScalar(0.83 + 0.47 * n), strand);
    // Where the trail gives way to rising banks, the forest floor is
    // shaded by the brush above it, even outside the live shadow map.
    const fringe = blend(2.1, 3.7, bank + 0.86 * f) * blend(0.17, 0.79, v.getY(i));
    c.lerp(new T.Color(0x58644a).multiplyScalar(0.51 + f), fringe * 0.88);
    if (z > 155 && v.getY(i) > -.08 && (bank < .66 || lane > .57)) {
      const cover = blend(-.08, .108, v.getY(i)) * (1 - blend(.69, 1.21, v.getY(i)));
      c.lerp(new T.Color(0x858c3d).multiplyScalar(.83 + .63 * f), cover * (.67 + .33 * n));
    }
    if (z > 35 && v.getY(i) > .25) {
      const apron = blend(.25, 1.1, v.getY(i));
      c.lerp(new T.Color(0x706449).multiplyScalar(.74 + f), apron);
    }
    if (tread[i]) c.lerp(new T.Color(0xe6d7c6).multiplyScalar(.83 + .81 * f + .57 * n), tread[i] / 255);
    c.toArray(colors, i * 3);
  }
  ground.setAttribute('wear', new T.BufferAttribute(tread, 1, true));
  ground.setAttribute('color', new T.BufferAttribute(colors, 3));
  ground.computeVertexNormals();
  const bed = new T.DataTexture(bedMap, cols + 1, rows + 1);
  bed.magFilter = bed.minFilter = T.LinearFilter;
  bed.needsUpdate = true;
  const map = art('bed'),
    track = art('path'),
    normalMap = surfaceData('bed-normal'),
    roadNormal = surfaceData('path-normal'),
    litter = art('forest-floor'),
    litterNormal = surfaceData('floor-normal');
  for (const tex of [map, track, normalMap, roadNormal, litter, litterNormal]) {
    tex.anisotropy = 4;
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.repeat.set(15, (length * 31) / 108);
    tex.offset.y = ((18 - length - minZ) * 31) / 108;
  }
  const earth = new T.MeshStandardMaterial({
    map,
    normalMap,
    normalScale: new T.Vector2(0.89, 0.89),
    roughness: 0.9,
    vertexColors: true,
  });
  earth.onBeforeCompile = (shader) => {
    shader.uniforms.soil = { value: track };
    shader.uniforms.soilN = { value: roadNormal };
    shader.uniforms.litter = { value: litter };
    shader.uniforms.litterN = { value: litterNormal };
    shader.uniforms.bed = { value: bed };
    shader.uniforms.contact = { value: occlusion };
    shader.uniforms.craft = { value: actor };
    shader.vertexShader =
      'attribute float wear; varying float footfall; varying vec3 terrain;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nterrain=position;footfall=wear;');
    shader.fragmentShader =
      bedUV +
      '\n' +
      'varying float footfall; varying vec3 terrain;uniform sampler2D soil,soilN,litter,litterN,bed,contact;uniform vec3 craft;\n' +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
      #include <map_fragment>
      vec4 terrainData=texture2D(bed,bedUV(terrain.xz));
      float bar=smoothstep(35.,49.,-terrain.z)+smoothstep(28.,46.,terrain.z)*(1.-smoothstep(91.,110.,terrain.z))
           +.48*smoothstep(122.,139.,terrain.z)*(1.-smoothstep(148.,162.,terrain.z));
      vec3 bedN=texture2D(normalMap,vMapUv).xyz;
      float damp=1.-smoothstep(.018,.17,terrain.y);
      diffuseColor.rgb*=mix(.13,1.19,bedN.b);
      vec3 gravel=texture2D(map,mat2(1.66,-1.12,1.12,1.66)*vMapUv).rgb;
      float luma=dot(gravel,vec3(.24,.68,.08));
      diffuseColor.rgb=mix(diffuseColor.rgb,mix(gravel,vec3(luma),.71),.55*bar);
      vec3 earth=texture2D(soil,vMapUv).rgb;
      vec2 mulchUV=vMapUv*1.41+vec2(.52,-.27);
      vec3 leaves=texture2D(litter,mulchUV).rgb;
      float stripes=.24*sin(2.21*terrain.z+terrain.x)+.16*cos(3.74*terrain.x-1.6*terrain.z);
      float detritus=smoothstep(.062,.24,leaves.r-leaves.g+stripes*.23);
      leaves=mix(leaves,vec3(dot(leaves,vec3(.52,.4,.08)))*vec3(.95,.89,.72),.68);
      float leafCover=clamp(.16+stripes+detritus*.92,.035,.91);
      vec3 path=mix(earth,leaves*.9,leafCover);
      float topsoil=smoothstep(.05,.96,terrainData.a+path.r*.44-diffuseColor.r*.28);
      if(terrain.z>35.){
        float moss=smoothstep(152.,166.,terrain.z)*smoothstep(-.03,.13,terrain.y)
          *(1.-smoothstep(.38,1.6,terrain.y))*(1.-smoothstep(.65,.94,terrainData.a));
        path=mix(path,leaves*vec3(.89,1.18,.61),smoothstep(.22,.71,terrain.y));
        topsoil=max(topsoil,smoothstep(.24,.94,terrain.y));
        diffuseColor.rgb=mix(diffuseColor.rgb,leaves*vec3(.72,1.31,.42),moss*.81);
      }
      diffuseColor.rgb=mix(diffuseColor.rgb,1.16*path,topsoil);
      float worn=footfall*smoothstep(.02,.81,footfall + (leaves.g-luma)*1.16);
      vec3 grit=mix(earth,gravel,.36)*vec3(1.12,1.02,.91);
      grit=mix(grit,leaves,min(.81,.06+leafCover*.35+(.9-worn)*.44));
      diffuseColor.rgb=mix(diffuseColor.rgb,grit,worn);
      topsoil=max(topsoil,worn);
      leafCover*=1.-worn;
      diffuseColor.rgb*=1.-.15*damp*(1.-bar);
      float wetLine=smoothstep(.0,.12,terrain.y)*(1.-smoothstep(.1,.24,terrain.y));
      diffuseColor.rgb*=1.-.29*wetLine;
      diffuseColor.rgb*=texture2D(contact,(terrain.xz+vec2(${width / 2}.,${-minZ}.))/vec2(${width}.,${length}.) ).r;
      vec2 separation=terrain.xz-craft.xz;
      diffuseColor.rgb*=1.-.24*(1.-smoothstep(1.,4.,craft.y))*exp(-dot(separation,separation)*1.83);
    `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
        #include <roughnessmap_fragment>
        roughnessFactor=mix(.39,.94,1.-damp);
      `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
        // The gravel scan packs tangent XY and ambient occlusion in B.
        vec2 soilSlope=mix(texture2D(soilN,vMapUv).xy,texture2D(litterN,mulchUV).xy,leafCover);
        vec2 slope=(mix(bedN.xy,soilSlope,topsoil)*2.-1.)*normalScale;
        normal=normalize(tbn*vec3(slope,sqrt(max(.1,1.-dot(slope,slope)))));
      `,
        );
  };
  // Draw only riverbed tiles intersected by this lens or its reflection.
  // All tiles share the same positions and normals across the seams.
  const bounds = new T.Vector3();
  const corners = new T.Box3();
  for (let row = 0; row < rows; row += 60) {
    for (let col = 0; col < cols; col += 65) {
      const tile = new T.BufferGeometry(),
        coarse = new T.BufferGeometry(),
        end = min(col + 65, cols),
        bottom = min(row + 60, rows),
        triangles = [];
      for (const [key, attr] of Object.entries(ground.attributes)) {
        tile.setAttribute(key, attr);
        coarse.setAttribute(key, attr);
      }
      corners.makeEmpty();
      for (let j = row; j <= bottom; j++) {
        for (let i = col; i <= end; i++)
          corners.expandByPoint(bounds.fromBufferAttribute(v, j * (cols + 1) + i));
        if (j === bottom) continue;
        const start = (j * cols + col) * 6;
        triangles.push(...ground.index.array.subarray(start, start + 6 * (end - col)));
      }
      tile.setIndex(triangles);
      coarse.setIndex(distantBedIndices(triangles, cols, col, row, end, bottom));
      coarse.boundingSphere = tile.boundingSphere = corners.getBoundingSphere(new T.Sphere());
      const floor = new T.Mesh(tile, earth);
      floor.userData.levels = [tile, coarse];
      floor.userData.band = minZ + (row + 30) / 5;
      floor.userData.range = 137;
      floor.receiveShadow = true;
      scene.add(floor);
    }
  }
  return bed;
}
// Leave clear ground between the water and the trees, including around bends.
function treeline(z, side) {
  let edge = -Infinity;
  for (const dz of [0, 2.5, 5.2]) {
    const { x, w, shelf } = channel(z - dz);
    edge = max(edge, x * side + w + shelf - dz * 0.17);
  }
  return side < 0 ? min(-edge, westLimit(z) - 0.58) : edge;
}
// Younger alders occupy the inside of the gravel bend, opening a view of
// the steep green wall from the opposite bank.
function canopyScale(z, side) {
  return side > 0 ? 1 : 1 - 0.46 * blend(49, 61, -z) * (1 - blend(75, 84, -z));
}
export const islands = [
  [-3.82, -1.55, 0.68],
  [2.43, -5.61, 0.51],
  [1.7, -9.7, 0.55],
  [-6.4, -8, 0.97],
  [-7.21, -11, 0.66],
  [-2.82, -0.6, 0.43],
  [-1.38, -6.93, 0.54],
  [trailPost.x, trailPost.z, 0.69],
  [1.2, -13.5, 0.56],
];
// Stem height, trunk radius and lean used by both the geometry and flight clearance.
export const wetland = [
  [9, 0.19, 0.026],
  [12, 0.21, -0.095],
  [5, 0.14, -0.185],
  [9, 0.146, 0.024],
  [10, 0.11, 0.05],
];
// Exposed rocks occupy the same footprints for navigation and current.
const boulders = [
  [-4.4, -0.59, 0.31],
  [-8.36, 0.51, 0.36],
  [-15.7, -0.5, 0.38],
  [-18.5, 0.65, 0.46],
  [-19.25, 0.42, 0.22],
  [-23.9, -0.49, 0.43],
  [-24.6, -0.63, 0.27],
  [-26.4, 0.48, 0.34],
  [-29.2, 0.59, 0.38],
  [-30.8, -0.64, 0.36],
  [-34.5, -0.35, 0.42],
  [-35.14, -0.18, 0.23],
  [-38.2, 0.61, 0.32],
  [-43.2, -0.77, 0.42],
  [18.71, .68, .44], [21.98, -.62, .39], [23.1, -.59, .22], [27.24, .72, .38],
  [34.7, -.79, .47], [44.5, .82, .37], [65.42, -.76, .53], [73.4, .27, .24],
  [96.11, -.6, .41], [99.68, .71, .46], [102.74, -.58, .49], [103.1, -.4, .25],
  [105.22, .7, .62], [106.6, .55, .41], [109.05, -.61, .57], [111, .66, .48],
  [113.5, .32, .41], [114.8, -.69, .56], [117.89, .63, .53], [119.05, .5, .21],
  [121.88, -.76, .56], [123.13, -.24, .29], [125.45, .67, .46], [126.4, .56, .23],
  [129.74, -.42, .46], [148.81, .71, .43], [154.29, -.78, .37],
  [203.34, .58, .47], [205.78, -.62, .45], [211.04, .59, .53], [216.56, -.68, .42],
].map(([z, k, r]) => [channel(z).x + channel(z).w * k, z, r]);
// Root position, footprint, height, lean and live crown. These trunks
// break up the two bank silhouettes and also participate in flight clearance.
export const riparian = [
  [-5.72, -4.05, 0.25, 8.9, -0.054, false],
  [-6.44, -10.25, 0.2, 11.4, -0.039, true],
  [-5.43, -10.91, 0.205, 6.75, -0.103, false],
  [2.48, -11.35, 0.155, 8.65, -0.202, true],
  [2.34, -16.92, 0.24, 10.63, -0.23, true],
  [-4.15, -18.31, 0.275, 9.96, 0.173, true],
  [-2.41, -22.7, 0.32, 8.13, 0.248, true],
  [2.68, -24.95, 0.295, 9.75, -0.237, true],
  [-2.24, -27.97, 0.243, 9.2, 0.234, true],
  [2.55, -30.86, 0.19, 7.31, -0.191, true],
  [-3.64, -33.7, 0.285, 11.2, 0.103, true],
  [2.53, -36.05, 0.241, 7.8, -0.16, true],
  [-5.33, -39.82, 0.23, 11.4, 0.013, true],
  // Smaller trunks stand in the gaps between the older leaning trees.
  [-2.68, -20.35, 0.123, 10.41, -0.029, true],
  [1.67, -21.38, 0.132, 8.61, 0.046, true],
  [-1.68, -25.74, 0.114, 9.43, 0.044, true],
  [1.94, -28.27, 0.108, 12.12, -0.064, true],
  [-2.15, -31.05, 0.17, 10.79, -0.057, true],
  [1.83, -33.13, 0.14, 9.24, -0.014, true],
  [-2.4, -35.52, 0.158, 11.19, 0.012, true],
  // The central slot stays open for a low flight between the snags.
  [3.78, 5.15, 0.187, 9.65, -0.048, false],
  [-2.08, 6.24, 0.146, 6.72, 0.12, false],
  [4.48, 8.46, 0.134, 7.42, 0.105, false],
  [-3.45, 9.11, 0.216, 12.28, 0.036, false],
  [1.73, 10.1, 0.156, 3.4, -0.153, false],
  [-4.05, 12.18, 0.121, 8.63, -0.058, false],
  [1.18, 12.08, 0.128, 10.58, 0.06, false],
  [6.14, 7.66, 0.255, 9.85, 0.115, true],
  [-5.55, 9.64, 0.182, 7.2, -0.17, true],
  [-13.67, -5.18, 0.169, 8.45, -0.062, false],
  [-11.34, 1.16, 0.112, 5.35, 0.068, false],
  [-16.47, 2.33, 0.138, 9.82, -0.072, false],
  [-9.64, -4.08, 0.218, 8.94, -0.103, true],
  [-11.26, -8.47, 0.185, 8.7, 0.031, true],
  [-19.48, 1.81, 0.131, 7.24, 0.091, true],
  // Old waterside alders. The sparse, drowned stands further down are
  // rooted on the shallow points of the lake, out of the main passage.
  ...[
    [17.72, -.91, .24, 9.21, -.138], [19.36, .86, .28, 10.18, .161],
    [22.18, -.97, .16, 11.22, .041], [24.44, .98, .28, 8.75, .092],
    [26.55, -.94, .26, 10.6, -.192], [28.27, -.91, .14, 8.72, .12],
    [31.14, .98, .25, 10.67, .175], [37.14, -.99, .21, 8.53, -.132],
    [47.62, .99, .22, 7.51, .078], [64.83, -.99, .24, 9.51, -.127],
    [83.89, .48, .16, 6.11, -.113], [90.17, .46, .19, 7.35, .188],
    [93.06, -.99, .28, 10.32, -.078], [99.72, .97, .29, 10.52, .184],
    [103.21, -.95, .26, 10.22, -.113], [106.43, .98, .26, 11.57, .131],
    [108.73, -.94, .21, 8.9, -.075], [110.85, -.97, .19, 10.38, -.129],
    [112.07, .97, .25, 9.49, .158], [114.51, .99, .21, 10.71, .076],
    [116.85, -.94, .31, 10.57, -.217], [119.32, .98, .19, 10.81, .054],
    [121.71, -.88, .28, 9.27, -.086], [123.84, .89, .24, 8.92, .182],
    [127.1, -.98, .29, 10.68, -.095], [132.79, .97, .18, 8.21, .09],
    [151.84, -.94, .26, 9.32, -.18], [157.87, .98, .185, 8.3, .115],
    [197.86, -.99, .29, 8.26, -.099], [202.92, .95, .23, 11.4, .173],
    [205.74, -.97, .27, 9.92, -.208], [209.4, .91, .22, 9.41, .13],
    [212.85, -.91, .26, 8.49, -.15], [214.91, -.95, .15, 7.92, .075],
    [218.25, .98, .23, 9.91, .074],
    [221.66, .7, .153, 6.79, .055, false], [228.68, -.66, .167, 8.69, -.035, false],
    [231.44, -.76, .14, 4.37, .073, false], [237.21, .91, .237, 10.55, .154],
    [243.88, .79, .186, 6.51, -.068, false], [245.07, .73, .125, 3.26, .193, false],
    [251.59, -.95, .175, 8.2, -.169], [262.93, -.81, .201, 7.43, .063, false],
    [264.74, -.68, .121, 4.6, -.23, false], [267.6, .93, .257, 9.2, .2],
  ].map(([z, k, r, h, lean, green = true]) => {
    const { x, w } = channel(z);
    return [x + k * w, z, r, h, lean, green];
  }),
];
export const riffles = [];
for (const [z, bank, skew] of [
  [-17.8, -0.5, 0.54],
  [-20.1, 0.19, -0.33],
  [-23.13, -0.32, 0.35],
  [-26.86, 0.35, 0.41],
  [-30.2, -0.12, -0.52],
  [-33.67, 0.24, 0.38],
  [19.4, -.32, .42], [26.94, .16, -.5], [29.75, -.23, .4],
  [100.24, .16, .26], [103.07, -.25, .43], [106.77, .32, -.64],
  [109.28, -.21, -.53], [111.84, .27, .37], [114.38, -.26, -.29],
  [117.16, .36, .51], [119.01, -.06, -.58], [121.39, -.39, .42],
  [123.62, .27, -.53], [127.17, -.14, .36], [206.13, .03, .74],
]) {
  const { x, w } = channel(z);
  for (let i = -3; i <= 3; i++) {
    const u = i * 0.274 + 0.081 * sin(i * 3 + z);
    const size = 0.083 + 0.137 * noise(i * 5.13, z);
    riffles.push([x + bank * w + u, z + u * skew + 0.23 * cos(z + i), size]);
  }
}
export const obstacles = [...islands, ...boulders, ...riparian, ...riffles];
// The two sides of the sign point to the same reaches even when viewed
// from the other bank. Paint is a decal so the plank edges retain their grain.
function trailMarker(scene, bark, actor) {
  const post = new T.Group();
  const [x, z] = islands[7];
  post.position.set(x, 0, z);
  post.rotation.y = trailPost.yaw;
  const wood = clearSight(new T.MeshLambertMaterial({ map: bark, color: 0x997963 }), actor);
  const iron = clearSight(new T.MeshStandardMaterial({ color: 0x473427, roughness: 0.65, metalness: 0.35 }), actor);
  function mount(geometry, material, x, y, z) {
    const part = new T.Mesh(geometry, material);
    part.position.set(x, y, z);
    part.castShadow = part.receiveShadow = true;
    post.add(part);
    return part;
  }
  mount(new T.BoxGeometry(0.164, 1.93, 0.164), wood, 0, 0.77, 0);
  const cap = new T.CylinderGeometry(0.058, 0.117, 0.051, 4);
  const cut = clearSight(new T.MeshLambertMaterial({ map: bark, color: 0xffebc6 }), actor);
  mount(cap, cut, 0, 1.757, 0).rotation.y = PI / 4;
  const board = new T.Shape();
  board.moveTo(-1.078, 0.141);
  board.lineTo(-0.91, -0.141);
  board.lineTo(0.91, -0.141);
  board.lineTo(1.078, 0.141);
  board.closePath();
  const plank = new T.ExtrudeGeometry(board, {
    depth: 0.069, bevelThickness: 0.003, bevelSize: 0.004, bevelSegments: 1,
  });
  mount(plank, wood, 0, 1.439, -0.097);
  mount(new T.BoxGeometry(0.066, 0.226, 0.91), wood, 0, 1.123, -0.51);
  const bolt = new T.CylinderGeometry(0.014, 0.017, 0.013, 6).rotateX(PI / 2);
  for (const h of [1.352, 1.513]) {
    mount(bolt, iron, 0, h, 0.086);
    mount(bolt, iron, 0, h, -0.106);
  }

  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 568;
  const ctx = canvas.getContext('2d');
  const ink = '#fffef4';
  const type = (label, size, x, y, width) => {
    ctx.font = '600 ' + size + 'px system-ui, sans-serif';
    ctx.fillStyle = ink;
    ctx.fillText(label, x, y, width);
  };
  for (const side of [1, -1]) {
    const row = side === 1 ? 0 : 284;
    for (const end of [-1, 1]) {
      ctx.save();
      ctx.translate(1024 + end * 781, row + 96);
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.roundRect(-62, -62, 124, 124, 12);
      ctx.fill();
      ctx.textAlign = 'center';
      type('自然探勝路', 28, 0, 108, 164);
      type('Nature trail', 25, 0, 139, 164);
      ctx.scale(end, 1);
      ctx.fillStyle = ctx.strokeStyle = '#181611';
      ctx.beginPath();
      ctx.arc(4, -39, 10, 0, PI * 2);
      ctx.fill();
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.lineWidth = 13;
      ctx.beginPath();
      ctx.moveTo(-34, 43);
      ctx.lineTo(-10, 5);
      ctx.lineTo(-2, -21);
      ctx.moveTo(-10, 5);
      ctx.lineTo(10, 16);
      ctx.lineTo(19, 42);
      ctx.stroke();
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(-28, -6);
      ctx.lineTo(-22, -25);
      ctx.moveTo(-1, -19);
      ctx.lineTo(14, -5);
      ctx.lineTo(29, -12);
      ctx.stroke();
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(30, -18);
      ctx.lineTo(38, 45);
      ctx.moveTo(-46, 52);
      ctx.lineTo(46, 52);
      ctx.stroke();
      ctx.restore();
      const pond = end * side < 0;
      const x = end < 0 ? 382 : 1152;
      ctx.textAlign = 'left';
      type(pond ? '立枯れの池' : '森の早瀬', 78, x, row + 133, 480);
      type(pond ? 'Mirror Pond' : 'Woodland Rapids', 39, x, row + 207, 362);
      type(pond ? '21 m' : '12 m', 38, x + 402, row + 207, 106);
    }
  }
  const paint = new T.CanvasTexture(canvas);
  paint.colorSpace = T.SRGBColorSpace;
  paint.anisotropy = 8;
  const decal = clearSight(new T.MeshLambertMaterial({
    map: paint, transparent: true, depthWrite: false, emissive: 0x949088, emissiveMap: paint,
  }), actor);
  for (const side of [1, -1]) {
    const face = new T.PlaneGeometry(2.048, 0.284);
    const uv = face.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, 0.5 * uv.getY(i) + (side > 0 ? 0.5 : 0));
    const letters = mount(face, decal, 0, 1.439, side > 0 ? -0.023 : -0.102);
    letters.rotation.y = side > 0 ? 0 : PI;
    letters.castShadow = false;
  }
  // A smaller blade faces walkers approaching along either bank.
  for (const side of [1, -1]) {
    const blade = document.createElement('canvas');
    blade.width = 800;
    blade.height = 200;
    const g = blade.getContext('2d');
    g.textAlign = 'center';
    g.fillStyle = '#fffef4';
    g.font = '600 74px system-ui, sans-serif';
    g.fillText('展望デッキ', 400, 90);
    g.font = '500 43px system-ui, sans-serif';
    g.fillText('Lookout    15 m', 400, 158);
    g.font = '500 118px system-ui, sans-serif';
    g.fillText(side > 0 ? '→' : '←', 400 + side * 294, 134);
    const ink = new T.CanvasTexture(blade);
    ink.colorSpace = T.SRGBColorSpace;
    ink.anisotropy = 4;
    const print = decal.clone();
    print.map = print.emissiveMap = ink;
    clearSight(print, actor);
    const label = mount(new T.PlaneGeometry(0.837, 0.209), print, side * 0.034, 1.123, -0.54);
    label.rotation.y = side * PI / 2;
    label.castShadow = false;
  }
  scene.add(post);
}

// Small crossed willow sprays and deeper rows of riparian forest overlap at
// different distances. Keep the far channel visible as it curls out of sight.
function undergrowth(scene, actor, shade) {
  const card = new T.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  const foliage = (file, alphaTest) =>
    instances(
      scene,
      card,
      clearSight(
        new T.MeshLambertMaterial({
          map: art(file),
          side: T.DoubleSide,
          alphaTest,
        }),
        actor,
      ),
    );
  const groves = foliage('grove', 0.35),
    willows = foliage('willow', 0.27);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 37; i++) {
      const z = 9 - i * 2.49,
        { woods, bar } = channel(z),
        h = (3.3 + rand() * 5.7 + 3.5 * woods) * (1 - 0.39 * bar);
      const x = treeline(z, side) + side * (8.7 + rand() * 4.3);
      const color = new T.Color(0xbacace).multiplyScalar(0.67 + rand() * 0.55);
      groves.add(x, -1.22, z, 1.63 * h, h, 1, color, 0, side * (1.27 + rand() * 0.57));
    }
    for (let i = 0; i < 470; i++) {
      const z = 8 - rand() * 89,
        { x: mid, w, shelf, bar } = channel(z);
      const near = rand() < 0.21 && bar < 0.55;
      const x = near
        ? mid + side * (w + 0.41 + rand() * 0.24)
        : treeline(z, side) + side * (rand() ** 1.7 * 3.3 - 0.08);
      const y = groundAt(x, z),
        h = near
          ? 0.17 + rand() * 0.32
          : (0.29 + 1.46 * rand() ** 1.3) * (0.65 + 0.54 * noise(z * 0.23, side * 16));
      const color = new T.Color(near ? 0xb4c3a5 : 0xb0cebb).multiplyScalar(0.52 + rand() * 0.87);
      shade(x, z, h * 0.79, 0.72);
      const a = rand() * 3.14;
      for (let k = 0; k < 3; k++)
        willows.add(
          x,
          y - 0.065,
          z,
          h * (0.85 + rand() * 0.5),
          h * (0.83 + rand() * 0.36),
          1,
          color,
          rand() * 0.32,
          a + k * 1.04,
          rand() * 0.27 - 0.14,
        );
    }
  }
  for (let i = 0; i < 11; i++) {
    const h = 5.1 + rand() * 6.9;
    // Broad grove silhouettes belong on the far slope, never across the water.
    const z = -108 - rand() * 9;
    groves.add((i - 5) * 7, 0.1, z, 2.14 * h, h, 1, '#b2c8cb', 0, rand() * 0.6 - 0.3);
  }
  // Break the bank into overlapping groups, with lower, sunlit growth
  // in front of the taller stems. Root every spray on its own triangle.
  function coppice(x, z, h, side, a) {
    if (trailDistance(x, z) < .66 + .58 * h) return;
    const y = groundAt(x, z);
    const tint = new T.Color(0xaec591).lerp(new T.Color(0x739587), noise(x, z));
    const spread = 0.7 + noise(x + 30, z) * 0.49;
    shade(x, z, h * 0.91, 0.96);
    shade(x + 0.25 * h, z + 0.32 * h, h * 0.82, 0.76);
    for (let k = 0; k < 3; k++) {
      willows.add(
        x,
        y - 0.14 * h,
        z,
        h * (1.26 + 0.18 * k) * spread,
        h * (1.05 - 0.13 * k),
        1,
        tint,
        0.19 - 0.14 * k,
        a + k * 1.1,
        0.14 * sin(x + k),
      );
    }
    for (let k = 0; k < 6; k++) {
      const px = x - side * h * (0.28 + noise(z, k) * 0.42);
      const pz = z + h * 1.58 * (noise(x, k + 1) - 0.5);
      const floor = groundAt(px, pz);
      if (floor < 0.035 || walkDistance(px, pz) < 1 || deckDistance(px, pz) < 0.4
          || trailDistance(px, pz) < .93 + .29 * h) continue;
      const size = h * (0.12 + 0.31 * noise(24 * x, k));
      const tone = tint.clone().multiplyScalar(0.95 + 0.61 * noise(x + k, z));
      shade(px, pz, size * 1.28, 0.88);
      for (const turn of [0, 1.65])
        willows.add(px, floor - 0.13 * size, pz, 1.61 * size, size, 1, tone, 0.2, a + k + turn);
    }
  }
  for (let i = 0; i < 32; i++) {
    const z = -58 - i * 0.82,
      { x, w } = channel(z),
      h = 1.6 + rand() * 2.6;
    const px = x - w - 3.32 - rand() * 2.36 - 1.52 * noise(z * 0.35, 8);
    const angle = 1.36 + 0.27 * rand();
    coppice(px, z, h, -1, angle + 2.4 * i);
  }
  for (const [x, z, r] of islands) {
    if (r < 0.52) continue;
    for (let i = 0; i < 5; i++) {
      const h = r * (0.59 + rand() * 0.5);
      willows.add(
        x + 0.32 * r * sin(i * 7),
        0.076,
        z + 0.25 * r * cos(i * 7),
        h * 1.4,
        h,
        1,
        '#a3beaa',
        0,
        i * 2.31,
      );
    }
  }
  for (let i = 0; i < 90; i++) {
    const z = -56.1 - i * 0.178;
    const { x, w } = channel(z);
    const pocket = noise(z * 0.48, 2);
    const px = x + w + 1.17 + 1.81 * noise(z * 6.1, 13) - 1.18 * pocket;
    const h = 0.49 + 2.3 * pocket + 0.67 * noise(z * 11, 19);
    if (i % 2 === 0) coppice(px, z, h, 1, z + i);
  }
  for (let i = 0; i < 174; i++) {
    const z = 7 + 23 * noise(i * 1.33, 17.9),
      d = noise(i * 3.15, 77);
    const { x, w } = channel(z);
    const px = x + (i % 2 ? 1 : -1) * (w + 0.45 + 3.7 * d);
    const y = groundAt(px, z);
    const h = 0.25 + 2.33 * d * d;
    shade(px, z, h * 0.64, 0.68);
    for (let j = 0; j < 2; j++)
      willows.add(px, y - 0.13, z, h * 1.38, h, 1, '#93b19c', 0.13, i * 1.81 + j * 1.41);
  }
  // Willow thickets close the slope behind the grass, leaving the
  // footpaths and the sight line along the two new reaches open.
  for (const side of [-1, 1]) {
    for (const [near, far] of [[2.5, 18], [-67, -34]]) {
      for (let i = 0; i < (far - near) * 1.8; i++) {
        const z = near + (i + 0.4 * noise(near, side + i)) / 1.8;
        const { x, w, shelf } = channel(z);
        const d = noise(i * 1.3, near + side);
        const px = (side < 0 ? westLimit(z) - 0.43 : x + w + shelf) + side * (d * 3.52 - 0.29);
        coppice(px, z, 0.78 + 2.46 * d, side, i * 2.4);
      }
    }
  }
  // The glade is open over the water. Layer shrubs only along the outside
  // margin, retaining the sight line from the lookout across the pool.
  for (let i = 0; i < 74; i++) {
    const x = -21.64 + 14.6 * noise(i, 41), z = -15 + 20 * noise(i, 61);
    const h = 0.65 + noise(i, 81) * 1.74;
    if (x > -19 && z > -9 && z < 3) continue;
    if (x > -10 || groundAt(x, z) < 0.08 || walkDistance(x, z) < h + 0.77 || deckDistance(x, z) < h) continue;
    coppice(x, z, h, -1, i * 1.57);
  }
  // Break the edge of the canopy into low thickets, with gaps over
  // shingle, the flower meadow and the planked bridge approaches.
  for (const side of [-1, 1]) {
    for (let i = 0; i < (mouth + 12) * 2.4; i++) {
      const z = 19 + (i + noise(i, 73)) / 2.4;
      const { x, w, shelf, meadow, lake, woods, bar } = channel(z);
      const d = noise(i, 42 + side);
      const gap = noise(z * .23, side * 7);
      const offset = shelf - .92 + 2.8 * d;
      const px = x + side * (w + offset);
      const h = (.9 + 2.21 * d + .8 * gap) * (1 + .28 * woods - .53 * meadow);
      if (gap > .12 && abs(px) < 26) coppice(px, z, h, side, i * 2.39);
      if (gap > .56 + .5 * meadow + .45 * bar && d > .28) {
        const x1 = x + side * (w + .36 + noise(z, 11) * .39);
        coppice(x1, z, (.39 + .86 * gap) * (.71 + .67 * lake + .23 * woods), side, i * 5.18);
      }
    }
  }
  groves.finish();
  willows.finish();
}

// Foliage and soil share the same band of clear air above the river mist.
// Reconstruct world height for both instanced trees and the two hill meshes.
const ridgeFog = `
  #include <fog_vertex>
  #ifdef USE_FOG
    float elevation=cameraPosition.y+dot(mvPosition.xyz,viewMatrix[1].xyz);
    vFogDepth*=1.-.32*smoothstep(8.,35.,elevation);
  #endif
`;

// Continue the valley behind the last bend, below the distant mountain skyline.
function foothills(scene, trees, relief, granite) {
  // Keep a winding notch open for the river until the second turn.
  const notch = (x, z) => {
    const reach = channel(z);
    return blend(reach.w + 0.25, reach.w + 8, abs(x - reach.x));
  };
  // Two interlocking spurs. Erosion cuts diagonal gullies in both slopes.
  // Taller rims at the sides leave an opening onto the glacial cirque.
  const slope = (x, z) => {
    const d = -z;
    const bend = 8.1 * sin(0.093 * d + 1.3) + 2.7 * cos(0.222 * d);
    const throat = abs(x - 4.1 - bend);
    const shoulder = blend(5.6, 54, throat + 0.86 * sin(z * 0.42 + x * 0.28));
    const base = blend(87, 131, d + 12 * shoulder + 6 * noise(x * 0.076, z * 0.054));
    const u = 0.14 * x - 0.074 * d * Math.sign(x - 3.6) + noise(x * 0.097, z * 0.11) * 0.85;
    const gully = 1 - abs(noise(u, d * 0.067) * 2 - 1);
    const crag = 1 - abs(noise(u * 2.51 + 0.58, d * 0.14) * 2 - 1);
    const crest =
      4.3 +
      4.1 * noise(x * 0.06, z * 0.075) +
      shoulder *
        (11.3 +
          7.1 * noise(x * 0.12, z * 0.075) +
          6.9 * gully +
          2.25 * crag +
          1.16 * noise(u * 4.1, d * 0.53));
    // Diagonal ribs converge in the drainage below the western skyline.
    // The ridge stays to one side of the long view towards the snowfields.
    const span = -x + 0.39 * (d - 105) + 2.3 * noise(x * 0.082, z * 0.089);
    const apron = -x + 2.2 * sin(d * 0.28 + x * 0.093) + 2.61 * (crag - 0.5);
    const spur = blend(-6, 32, apron) * blend(74, 111, d - 0.49 * (x + 27));
    const ribs = abs(2 * noise(span * 0.086, d * 0.021) - 1);
    const rill = abs(span - 40 - 2.3 * gully);
    const wall = 27 + 2.7 * sin(span * 0.117) + 6.5 * ribs + 3.7 * crag
      + 1.3 * noise(x * 0.48, d * 0.48) - 5.7 * Math.exp(-rill * 0.32);
    return max(base * crest, spur * wall) * max(notch(x, z), blend(97, 105, d)) - 0.74;
  };
  const geo = new T.PlaneGeometry(196, 61, 330, 112).rotateX(-PI / 2).translate(0, 0, -108);
  const v = geo.attributes.position;
  const colors = [];
  for (let i = 0; i < v.count; i++) {
    const x = v.getX(i),
      z = v.getZ(i),
      y = slope(x, z);
    v.setY(i, y);
    const west = blend(4, 24, -x);
    const stone = blend(24, 41, y + 8 * noise(x * 0.61, z * 0.72) - 13 * west);
    const light = 0.55 + 0.58 * noise(x * 0.135, z * 0.124) + 0.48 * noise(x * 1.47, z * 0.95);
    const shade = new T.Color(0x385e50).lerp(new T.Color(0x63824c), west * blend(20, 37, y))
      .lerp(new T.Color(0x637177), stone).multiplyScalar(light);
    colors.push(shade.r, shade.g, shade.b);
  }
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const ridge = new T.MeshLambertMaterial({ vertexColors: true });
  ridge.onBeforeCompile = (shader) => {
    shader.uniforms.grain = { value: relief };
    shader.uniforms.crags = { value: granite };
    shader.vertexShader =
      'varying vec3 slopePoint, slopeWeights;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
          #include <begin_vertex>
          slopePoint=position;
          vec3 w=normal*normal;
          slopeWeights=w*w/dot(w,w);
        `,
      );
    shader.vertexShader = shader.vertexShader.replace('#include <fog_vertex>', ridgeFog);
    shader.fragmentShader =
      `
        varying vec3 slopePoint, slopeWeights;
        uniform sampler2D grain, crags;
        // Steep faces occur on both sides and at the head of the valley.
        // Project along the surface normal to keep rock seams in proportion.
        float slopeSample(sampler2D tex, vec3 p) {
          return dot(slopeWeights,vec3(texture2D(tex,p.zy).r,
            texture2D(tex,p.xz).r,texture2D(tex,p.xy).r));
        }
      ` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        vec3 p=slopePoint/256.;
        float cloud=texture2D(grain,p.xz*.173).r;
        float fold=slopeSample(grain,p*vec3(2.07,.77,2.07));
        float grove=slopeSample(grain,p*5.4-.136);
        float detail=slopeSample(grain,p*15.1+.153);
        vec3 ribs=p*vec3(16.,7.,16.)+.0022*grove;
        float broken=slopeSample(crags,ribs);
        float shadow=smoothstep(.17,.65,cloud+.23*fold);
        diffuseColor.rgb*=(.07+cloud*.42+grove*.63+detail*.75+broken*1.94)*(.41+.69*shadow);
        float scree=smoothstep(.94,1.24,fold+.33*grove+.29*detail)*smoothstep(16.,32.,slopePoint.y);
        diffuseColor.rgb+=scree*vec3(.33,.28,.26)*broken;
        diffuseColor.rgb*=mix(vec3(.84,.91,.95),vec3(1.28,1.18,.94),grove*shadow);
      `,
      );
  };
  const rear = new T.Mesh(geo, ridge);
  rear.renderOrder = 4;
  scene.add(rear);
  for (let row = 0; row < 35; row++) {
    for (let i = -53; i <= 53; i++) {
      const x = i * 1.39 + 1.72 * rand();
      const z = -86 - row * 1.32 - 1.82 * rand();
      const y = slope(x, z);
      const crest = blend(10, 28, y);
      const h = (2.78 + rand() * 3.3) * (1 - 0.67 * crest);
      const tint = new T.Color(0xa0bec0).multiplyScalar(0.73 + rand() * 1.24);
      const kind = Math.floor(3 * rand());
      const yaw = rand() - 0.5;
      if (z > -101 && notch(x, z) < 0.19) continue;
      trees[kind].add(x, y - 0.29 * h, z, h * (kind === 2 ? 0.99 : 0.76), h, 1, tint, 0, yaw);
      if (x < -8 && x > -62 && y > 11) {
        // Shorter alpine growth follows the gullies up to the ridge.
        for (let j = 0; j < 4; j++) {
          const a = j * 2.4 + yaw;
          const px = x + 0.93 * cos(a), pz = z + 0.93 * sin(a);
          const height = 0.68 + 1.24 * noise(px * 4.3, pz * 2.34);
          const color = new T.Color(0xb1c3a3).multiplyScalar(0.73 + noise(px, pz));
          trees[(kind + j) % 3].add(px, slope(px, pz) - 0.32 * height, pz, height, height, 1, color, 0, yaw);
        }
      }
    }
  }
  // A continuous horseshoe of forest slopes closes the view from the
  // sides and behind the launch pool. Leave the inner river bed untouched.
  // From the deck the nearer bank frames a high green shoulder. Ribs
  // converge at its apron and part into narrow gullies towards the crest.
  const shoulder = (x, z) => blend(37, 77, x) * (1 - blend(8, 48, abs(z - 11 + (x - 75) * 0.21)));
  const outerHeight = (x, z) => {
    const lateral = blend(22, 86, abs(x) + 3 * sin(z * 0.16) + 5 * noise(x * 0.1, z * 0.14));
    const back = blend(mouth + 15, mouth + 72, z + 2.7 * sin(x * 0.32) + 3 * noise(z * 0.21, x * 0.074));
    const shore = 1 - (1 - notch(x, z)) * (1 - blend(mouth + 25, mouth + 34, z));
    const pass = .097 + .903 * blend(6, 63, abs(x + 4 * sin(z * .17)));
    const k = max(lateral, back * pass) * shore;
    const wave = 9 * sin(x * 0.057 + z * 0.063) + 5 * cos(z * 0.122 - x * 0.031);
    const relief =
      14 * noise(x * 0.075, z * 0.059) + 5 * noise(x * 0.23, z * 0.119) + 2 * noise(x * 0.58, z * 0.72);
    const ridge = 27 + wave + relief;
    const foot = valleyRim(x, z) * (2.53 + 1.42 * noise(0.29 * x, z * 0.34));
    const east = shoulder(x, z);
    const rib = z - x * 0.47 + 3.4 * sin(x * 0.11) + 2.3 * noise(z * 0.33, x * 0.13);
    const ravine = abs(rib + 22.7);
    const lift = 13 + 6.7 * noise(rib * 0.14, x * 0.018) - 6.1 * Math.exp(-0.29 * ravine);
    return -0.7 - 0.92 * (1 - k) * blend(201, 220, z) + max(k * ridge + east * lift, foot);
  };
  const farZ = mouth + 84;
  const flank = new T.PlaneGeometry(188, farZ + 111, 188, farZ + 111)
    .rotateX(-PI / 2).translate(0, 0, (farZ - 111) / 2);
  const pos = flank.attributes.position,
    tones = [];
  const tint = new T.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i),
      y = outerHeight(x, z);
    pos.setY(i, y);
    const east = shoulder(x, z);
    tint
      .set(0x345943)
      .lerp(new T.Color(0x547443), east * noise(x * 0.11, z * 0.2))
      .lerp(new T.Color(0x50575e), blend(27, 45, y - east * 25 + 10 * noise(x * 0.43, z * 0.54)))
      .multiplyScalar(0.31 + noise(x * 0.41, z * 0.37) + 0.17 * noise(x * 0.104, z * 0.11));
    tones.push(tint.r, tint.g, tint.b);
  }
  flank.setAttribute('color', new T.Float32BufferAttribute(tones, 3));
  flank.computeVertexNormals();
  const slopes = new T.Mesh(flank, ridge);
  slopes.renderOrder = 3;
  scene.add(slopes);
  for (let i = 0; i < 260; i++) {
    const x = rand() * 50 - 25,
      z = mouth + 31 + rand() * 17;
    const y = outerHeight(x, z);
    const h = 4 + rand() * 7 + blend(mouth + 34, mouth + 47, z) * 3;
    const kind = i % 3;
    const tint = new T.Color(0xa1bba6).multiplyScalar(0.6 + 0.7 * rand());
    trees[kind].add(x, y - 0.19 * h, z, h * (kind === 2 ? 0.92 : 0.64), h, 1, tint, 0, PI + rand() - 0.5);
  }
  for (let i = 0; i < 18100; i++) {
    const x = 178 * rand() - 89,
      z = (farZ + 91) * rand() - 99;
    if (abs(x) < 27 && z < mouth + 28) continue;
    const y = outerHeight(x, z);
    const k = Math.floor(rand() * 3);
    const h = (3.7 + rand() * 6.8) * (1 - 0.74 * blend(6, 34, y));
    const facing = Math.atan2(-x, min(mouth - z, max(-z - 24, 0))) + (rand() - 0.5) * 1.45;
    const shade = new T.Color(0xa3bbb2).multiplyScalar(0.69 + rand() * 0.88);
    trees[k].add(x, y - 0.17 * h, z, h * (k === 2 ? 0.93 : 0.68), h, 1, shade, 0, facing);
    // Clumps climb the slope right up to the ridgeline. Smaller trees
    // follow their own ground height, including on steep flanks.
    if (y > 8) {
      for (let j = 0; j < 4; j++) {
        const a = i + j * 2.4;
        const r = 0.68 + 2.4 * noise(i, j);
        const px = x + r * cos(a),
          pz = z + r * sin(a);
        const size = h * (0.47 + 0.48 * noise(pz, px));
        const kind = (i + j) % 3;
        trees[kind].add(
          px,
          outerHeight(px, pz) - 0.32 * size,
          pz,
          size * 0.87,
          size,
          1,
          shade,
          0,
          facing + 0.32 * sin(a),
        );
      }
    }
  }
  // The first pass stops inside the mesh so wide canopies do not overhang.
  // Continue with smaller stands along the crests, planted on the same slope.
  for (let i = 0; i < 2800; i++) {
    const side = i % 4;
    const x = side < 2 ? (side ? 1 : -1) * (88 + 5 * noise(i, 38)) : 184 * noise(i, 39) - 92;
    const z = side < 2 ? (farZ + 101) * noise(i, 7) - 105 : farZ - 11 + 10 * noise(i, 4);
    const y = outerHeight(x, z);
    const h = (2.1 + 2.6 * noise(i, 81)) * (1 - 0.48 * blend(18, 45, y));
    const shade = new T.Color(0x8fa8a0).multiplyScalar(0.77 + 0.74 * noise(x, z));
    trees[i % 3].add(x, y - 0.26 * h, z, h * 0.81, h, 1, shade, 0, Math.atan2(-x, -z - 24));
  }
}

// Stagger shorter trees between the trunks and larger ones behind the ridgeline.
function canopy(scene, actor, trees) {
  const apron = new T.Mesh(
    new T.PlaneGeometry(190, grid.length + 9).rotateX(-PI / 2),
    new T.MeshLambertMaterial({ color: 0x344333 }),
  );
  apron.position.set(0, -1.36, grid.minZ + grid.length / 2);
  scene.add(apron);
  function crown(file, power) {
    const shape = new T.PlaneGeometry(1, 1, 7, 7).rotateX(-PI / 2),
      v = shape.attributes.position;
    shape.userData.crown = true;
    const colors = [];
    for (let i = 0; i < v.count; i++) {
      const x = v.getX(i),
        z = v.getZ(i);
      const f = max(0, 1 - 3.9 * (x * x + z * z));
      const tuft = noise(15 * x, 11 * z);
      const lift = 0.7 * f ** power + 0.32 * (tuft - 0.43);
      v.setXYZ(i, x + lift * 0.054, lift, z - lift * 0.041);
      const shade = 0.45 + 0.46 * f + 0.21 * tuft;
      colors.push(shade, shade, shade);
    }
    shape.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    shape.computeVertexNormals();
    const map = art(file);
    map.anisotropy = 4;
    const foliage = clearSight(
      new T.MeshLambertMaterial({ map, vertexColors: true, alphaTest: 0.27 }),
      actor,
    );
    // Top-facing sprays only fill gaps between side branches from above.
    const sight = foliage.onBeforeCompile;
    foliage.onBeforeCompile = (shader) => {
      sight(shader);
      shader.vertexShader =
        'varying float crownAlpha;\n' +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          `
        #include <project_vertex>
        vec3 relative=cameraPosition-instanceMatrix[3].xyz;
        crownAlpha=smoothstep(-.025,.235,relative.y/max(.1,length(relative.xz)));
        if(crownAlpha<=.03)gl_Position=vec4(3.,3.,3.,1.);
      `,
        );
      shader.fragmentShader =
        'varying float crownAlpha;\n' +
        shader.fragmentShader.replace(
          '#include <alphatest_fragment>',
          `
        diffuseColor.a*=crownAlpha;
        #include <alphatest_fragment>
        float grey=dot(diffuseColor.rgb,vec3(.28,.62,.10));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(grey)*vec3(.76,.94,.95),.32);
      `,
        );
    };
    return instances(scene, shape, foliage);
  }
  const deciduous = crown('alder', 0.55),
    conifer = crown('larch', 1.13);
  // Keep the original wetland's seed independent of the length of the valley.
  let forestSeed = 1344;
  const lowerRoll = () => (forestSeed = (forestSeed * 16807) % 2147483647) / 2147483647;
  for (const side of [-1, 1]) {
    for (let row = 0; row < 12; row++) {
      for (let i = 0; i < 45 + Math.ceil((mouth + 20) / 2.42); i++) {
        const lower = i >= 45, roll = lower ? lowerRoll : rand;
        const z = (lower ? 18 + 2.42 * (i - 45) : 16 - 2.42 * i) + roll() * 1.74;
        const { woods, bar, lake, meadow } = channel(z);
        const offset = 1.5 + row * 3.18 + 1.9 * roll() + (lower ? meadow * 2.46 : 0);
        let x = treeline(z, side) + side * offset;
        if (lower && row < 2 && trailDistance(x, z) < 1.95) x += side * 1.52;
        const fir = roll() < .41 + .3 * woods - .25 * bar + (lower ? lake * .21 : 0);
        const ground = lower ? max(0, groundAt(x, z) - .47) : 0;
        const growth = lower
          ? (1 - .24 * meadow - .19 * bar + .117 * woods)
            * (.78 + .37 * noise(x * .12, z * .09)) * (1 - .51 * blend(mouth - 6, mouth + 27, z))
          : canopyScale(z, side);
        const wide = ((row === 0 ? 3.1 : 6.3) + 2.6 * roll() + 0.7 * woods) * Math.sqrt(growth);
        const h = ground + growth * (
          2.95 +
          min(5.25, offset * 0.51) +
          3.54 * roll() +
          woods * 1.92 +
          3.7 * (noise(0.31 * x, 0.28 * z) - 0.5));
        const shade = new T.Color(fir ? 0x8bafa8 : 0xc6cab1).multiplyScalar(0.65 + 0.6 * roll());
        const branch = fir ? conifer : deciduous;
        const rotation = roll() * 6.28;
        if (row >= 4) branch.add(x, h, z, wide, wide * 0.33, wide, shade, 0, rotation);
        else if (row > 0 || noise(z, side) > 0.42) {
          // Separate whorls for a fir and several offset tufts for an alder.
          // Their lower sprays overlap the vertical silhouette beneath.
          const tiers = (fir ? 7 : 5) + Math.floor(4 * noise(z, x));
          for (let k = 0; k < tiers; k++) {
            const a = rotation + 2.4 * k + noise(x, k);
            const t = k / (tiers - 1);
            const off = fir ? 0.127 * (1 - t) : k === tiers - 1 ? 0.03 : 0.17 + 0.15 * noise(x, k + 2);
            const r =
              wide * (fir ? (0.74 - 0.59 * t) * (0.83 + 0.29 * noise(z, k)) : 0.31 + 0.31 * noise(z, k));
            const py = fir
              ? h + wide * (0.69 * t - 0.23 + 0.05 * noise(x, k + 3))
              : h + wide * (0.32 * noise(z, k + 1) + 0.18 * (k === tiers - 1) - 0.14);
            const tone = shade.clone().multiplyScalar(0.64 + 0.43 * t + 0.22 * noise(x, k));
            branch.add(
              x + off * wide * cos(a),
              py,
              z + off * wide * sin(a),
              r,
              r * (fir ? 0.245 : 0.39),
              r * (0.66 + 0.51 * noise(k, z)),
              tone,
              0.36 * sin(a),
              a,
              0.28 * cos(a),
            );
          }
        }
        if (row < 6) {
          const variety = fir ? (roll() < 0.75 ? 1 : 0) : 2;
          const height = h + wide * (fir ? 0.45 : 0.37) + roll() * 0.85;
          const theta = 0.36 + roll() * 1.04;
          const tint = new T.Color(fir ? 0xcde3ec : 0xadc9d4).multiplyScalar(0.72 + 0.42 * roll());
          for (let k = 0; k < 2; k++) {
            trees[variety].add(
              x,
              ground - .34,
              z,
              (height - ground) * (fir ? .48 : .58),
              height - ground,
              1,
              tint,
              0,
              theta + k * 1.571,
            );
          }
        }
        if (row < 3) {
          const r = wide * (0.51 + 0.33 * roll());
          const turn = roll() * 6.28;
          if (row > 0) deciduous.add(x - 0.33 * side, h * 0.54, z - 1.7, r, r * 0.39, r, shade, 0, turn);
        }
      }
    }
  }
  // The far river turns behind a projecting stand of trees. Keep the
  // trunks on the dry bank even where the channel turns sharply.
  for (const [side, z0, setback, count] of [
    [1, -69, 4.7, 4],
    [-1, -73, 3.2, 5],
    [1, -76, 1.9, 7],
    [-1, -83, 4.3, 4],
  ]) {
    for (let i = 0; i < count; i++) {
      const z = z0 + 6.3 * (rand() - 0.5);
      const { x, w } = channel(z);
      const px = x + side * (w + setback + 2.5 * rand());
      const height = 2.1 + rand() * 4.8;
      const shade = new T.Color(0xb8caba).multiplyScalar(0.62 + rand() * 0.6);
      const wide = height * (0.65 + 0.38 * rand());
      trees[2].add(px, -0.16, z, wide, height, 1, shade, 0, rand() * 1.23 - 0.6);
      deciduous.add(px, height * 0.55, z, wide, wide * 0.43, wide, shade, 0, rand() * PI);
    }
  }
  // Build both unseen approaches from the water out. Low, irregular scrubs
  // hug the gravel and increasingly taller alder crowns cover the inner bend.
  for (const [start, end] of [
    [-98, -73],
    [mouth + 5, mouth + 35],
  ]) {
    for (let i = 0; i < 160; i++) {
      const side = i % 2 ? 1 : -1;
      const z = start + (end - start) * noise(i * 0.79, start * 4.7);
      const { x, w } = channel(z);
      const t = noise(i * 2.64, start);
      const h = 0.62 + 6.8 * t * t;
      const a = i * 2.39;
      const radius = h * (0.53 + 0.32 * noise(z, i));
      const px = x + side * (w + 0.27 + radius * 0.76 + t * 1.6);
      const y = groundAt(px, z);
      const tone = new T.Color(0xa3c59c).multiplyScalar(0.54 + 0.64 * noise(i, side + start));
      for (let k = 0; k < 2; k++) {
        trees[i % 4 === 0 ? 1 : 2].add(px, y - 0.19, z, radius * 1.34, h, 1, tone, 0, a + k * 1.57);
        deciduous.add(
          px + cos(a + k * 3) * radius * 0.2,
          y + h * (0.58 + 0.15 * k),
          z + sin(a) * radius * 0.1,
          radius,
          radius * 0.44,
          radius,
          tone,
          0,
          a + k,
        );
      }
    }
  }
  // The steep slope beyond the flooded grove is visible looking down
  // across the bend. Stagger low crowns on the actual hill surface.
  for (let i = 0; i < 426 + 7 * mouth; i++) {
    const local = i >= 426;
    const z = local ? 25 + (i - 426 + noise(i, 83)) / 7 : 7.7 + 27.9 * noise(i, 83);
    const { x: mid, w, shelf, meadow } = channel(z);
    // On the inside of a bend the neighbouring stations may be several
    // metres out of line. Fill this slope from its own ground samples.
    const x = local ? mid + (i % 2 ? 1 : -1) * (w + shelf + .65 + noise(i, 82) * 6.8)
      : (noise(i, 82) - 0.5) * 49;
    const bank = abs(x - mid) - w;
    const y = groundAt(x, z);
    if (bank < shelf + 0.51 || y < 0.35 || abs(x) > 25.6) continue;
    const h = (2.35 + 4.83 * noise(i, 85)) * (1 - .31 * meadow);
    const fir = noise(x, z) < 0.41;
    const radius = h * (fir ? 0.64 : 0.83);
    if (trailDistance(x, z) < .75 + .29 * radius) continue;
    const tint = new T.Color(fir ? 0x7d9580 : 0x9fb98e).multiplyScalar(0.66 + 0.66 * noise(x, z * 3));
    const a = 2.4 * i;
    for (let k = 0; k < 2; k++) {
      const yaw = a + k * 1.57;
      trees[fir ? 1 : 2].add(x, y - 0.51, z, radius, h, 1, tint, 0, yaw);
      const spread = radius * (1 - 0.28 * k);
      (fir ? conifer : deciduous).add(
        x + spread * 0.15 * cos(yaw), y + h * (0.46 + 0.2 * k), z + spread * 0.15 * sin(yaw),
        spread, 0.42 * spread, spread, tint, 0.14 * sin(a), yaw, 0.17 * cos(a),
      );
    }
  }
  deciduous.finish();
  conifer.finish();
}

// A curved leaf fan is anchored at the woody end. Rotate the second spray
// about the stem so both the waterline and the overhead view see foliage.
function alderBoughs(scene, actor, breeze) {
  const fan = new T.PlaneGeometry(1, 1, 5, 3).translate(0.5, 0, 0);
  const v = fan.attributes.position;
  for (let i = 0; i < v.count; i++) {
    const x = v.getX(i),
      y = v.getY(i);
    v.setXYZ(i, x, y - 0.074 * x * x, x * (0.15 * sin(y * 6 + x * 4) + 0.24 * y * y));
  }
  fan.computeVertexNormals();
  const map = art('bough');
  map.anisotropy = 4;
  const foliage = clearSight(
    new T.MeshLambertMaterial({
      map,
      alphaTest: 0.35,
      side: T.DoubleSide,
    }),
    actor,
  );
  const sight = foliage.onBeforeCompile;
  foliage.onBeforeCompile = (shader) => {
    sight(shader);
    shader.uniforms.clock = breeze;
    shader.vertexShader =
      'uniform float clock;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      vec3 base=instanceMatrix[3].xyz;
      float phase=dot(base,vec3(.63,.37,.84)) + 1.36*clock + position.x*1.9;
      float gust=.018*sin(phase)+.009*sin(phase*2.6+position.y*4.);
      vec3 delta=base+(mat3(instanceMatrix)*position)-craft;
      float wash=1.-smoothstep(.35,1.42,length(delta));
      transformed.y+=position.x*(gust+wash*(.045*sin(phase*8.)-.071));
      transformed.z+=position.x*(.8*gust+.035*wash*sin(phase*6.));
    `,
      );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
        // Sunlight through the thin back of a leaf is warmer than
        // skylight scattered between adjacent branches.
        vec3 toSun=mat3(viewMatrix)*normalize(vec3(-11.,24.,-14.));
        float translucent=max(0.,-dot(normal,toSun));
        float through=pow(max(0.,dot(toSun,-normalize(vViewPosition))),3.);
        float chlorophyll=smoothstep(.008,.16,diffuseColor.g);
        outgoingLight+=diffuseColor.rgb*(vec3(.077,.104,.136)+
            vec3(.95,.86,.38)*chlorophyll*(.26+.94*through)*translucent);
        float value=dot(outgoingLight,vec3(.26,.61,.13));
        outgoingLight=mix(outgoingLight,vec3(value)*vec3(.83,.95,1.),.21);
        #include <opaque_fragment>
      `,
    );
  };
  foliage.defines = { TREE_AXIS: 1 };
  const leaves = instances(scene, fan, foliage);
  const rotation = new T.Euler();
  const spread = (x, y, z, heading, slope, length, roll, stem) => {
    const k = noise(x * 4 + heading, z * 1.2 + 3 * y);
    const tint = new T.Color(0xbeccdf).lerp(new T.Color(0xf6f2cb), k).multiplyScalar(0.57 + k * 1.08);
    rotation.set(roll, -heading, slope, 'YZX').reorder('XYZ');
    leaves.add(
      x,
      y,
      z,
      length,
      length * (0.5 + k * 0.22),
      length,
      tint,
      rotation.x,
      rotation.y,
      rotation.z,
      stem,
    );
  };
  return {
    add(x, y, z, heading, slope, length, paired = false, stem) {
      const angle = noise(x + y, z + heading) * 1.19 - 0.52;
      spread(x, y, z, heading, slope, length, angle, stem);
      if (paired) spread(x, y, z, heading + 0.19, slope + 0.095, length * 0.91, angle + 1.32, stem);
    },
    finish: leaves.finish,
  };
}

// Keep the bark warm even in cool skylight. Moss is confined to broken
// patches along shaded, damp roots and low driftwood.
function timberMaterial(bark, barkNormal, actor, vertexColors) {
  const mat = clearSight(
    new T.MeshStandardMaterial({
      map: bark,
      normalMap: barkNormal,
      normalScale: new T.Vector2(0.91, 0.91),
      roughness: 0.83,
      vertexColors,
      color: vertexColors ? 0xffffff : 0xd9d4d9,
    }),
    actor,
  );
  const sight = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader) => {
    sight(shader);
    shader.vertexShader =
      'varying vec4 woodPoint;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
      vec4 trunkPosition=vec4(transformed,1.);
      vec3 trunkNormal=normal;
      #ifdef USE_INSTANCING
        trunkPosition=instanceMatrix*trunkPosition;
        trunkNormal=normalize(mat3(instanceMatrix)*trunkNormal);
      #endif
      woodPoint=vec4(trunkPosition.xyz, dot(trunkNormal,vec3(.86,0.,.52)));`,
      );
    shader.fragmentShader =
      'varying vec4 woodPoint;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
      #include <map_fragment>
      float grey=dot(diffuseColor.rgb,vec3(.26,.62,.12));
      vec3 barkColor=mix(diffuseColor.rgb,vec3(grey),.53)*vec3(1.05,1.,.95);
      vec2 crevice=woodPoint.xz*1.8+woodPoint.y*vec2(.164,.85);
      float scab=texture2D(map,crevice).r+.44*texture2D(map,crevice*5.7).g;
      float bloom=smoothstep(.34,.54,scab);
      barkColor+=vec3(.12,.124,.113)*bloom*(.71+.29*woodPoint.w);
      if(woodPoint.y<.52){
        vec2 coord=woodPoint.xz*1.63+woodPoint.y*vec2(.62,1.32);
        float fleck=texture2D(map,coord).g+texture2D(map,coord*3.4).r*.42;
        float moss=smoothstep(.24,.38,fleck)*smoothstep(.02,.72,woodPoint.w);
        moss*=1.-smoothstep(.08,.52,woodPoint.y);
        barkColor=mix(barkColor,vec3(.09,.121,.035)*(.52+fleck),.64*moss);
      }
      diffuseColor.rgb=barkColor;
    `,
      );
  };
  return mat;
}

// Near the flight path individual folded blades break the silhouette of
// the larger sprays. Each starts on its own petiole and tilts towards light.
function freshGrowth(scene, actor) {
  const blade = new T.BufferGeometry();
  const points = [],
    colors = [],
    faces = [];
  for (let j = 0; j <= 5; j++) {
    const t = j / 5,
      width = 0.315 * sin(t * PI) ** 0.78 * (1.28 - 0.55 * t);
    for (let k = -1; k <= 1; k++) {
      points.push(t, 0.14 * sin(3.9 * t) + abs(k) * width * 0.27, k * width + 0.052 * sin(2 * PI * t));
      const lum = 0.63 + 0.27 * t + (k === 0 ? 0.28 : 0);
      colors.push(lum, lum, lum);
      const i = j * 3 + k + 1;
      if (j && k > -1) faces.push(i - 4, i - 3, i, i - 4, i, i - 1);
    }
  }
  blade.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  blade.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  blade.setIndex(faces);
  blade.computeVertexNormals();
  const mat = clearSight(
    new T.MeshLambertMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      emissive: 0x151e08,
    }),
    actor,
  );
  mat.defines = { TREE_AXIS: 1 };
  const leaves = instances(scene, blade, mat);
  const spin = new T.Euler();
  return {
    add(p, angle, pitch, roll, length, age, stem) {
      spin.set(roll, -angle, pitch, 'YZX').reorder('XYZ');
      const tint = new T.Color(0x435328).lerp(new T.Color(0x93ab46), age);
      leaves.add(p.x, p.y, p.z, length, length, length, tint, spin.x, spin.y, spin.z, stem);
    },
    finish: leaves.finish,
  };
}

// Sweep tapered sections along each limb, with exposed snags on the outer bank.
function wetlandTrees(scene, bark, barkNormal, actor, foliage, shade) {
  const positions = [],
    normals = [],
    tints = [],
    uv = [],
    indices = [],
    V = T.Vector3;
  const buds = freshGrowth(scene, actor);
  let state = 985;
  let living = true;
  const timber = timberMaterial(bark, barkNormal, actor, true);
  timber.defines.TREE_AXIS = 1;
  const axes = [];
  let owner;
  function flush() {
    if (!positions.length) return;
    const shape = new T.BufferGeometry();
    for (const [name, array, n] of [
      ['position', positions, 3],
      ['normal', normals, 3],
      ['color', tints, 3],
      ['uv', uv, 2],
      ['stem', axes, 4],
    ]) {
      shape.setAttribute(name, new T.Float32BufferAttribute(array, n));
      array.length = 0;
    }
    shape.setIndex(indices);
    indices.length = 0;
    const mesh = new T.Mesh(shape, timber);
    shape.computeBoundingSphere();
    mesh.userData.band = shape.boundingSphere.center.z;
    mesh.userData.range = 67 + shape.boundingSphere.radius;
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  }
  const jitter = () => (state = (state * 16807) % 2147483647) / 2147483647;
  const up = new V(0, 1, 0),
    cross = new V(0, 0, 1);
  function limb(path, radii, n, main = false) {
    const sides = n + 1,
      offset = positions.length / 3;
    const seam = noise(path[0].x * 3, path[0].z * 5);
    const basis = path[0].clone().sub(path.at(-1)).normalize();
    const start = Math.abs(basis.y) < 0.8 ? up : cross;
    let l = 0;
    for (let j = 0; j < path.length; j++) {
      const p = path[j],
        a = path[Math.max(0, j - 1)],
        b = path[Math.min(j + 1, path.length - 1)];
      const dir = b.clone().sub(a).normalize();
      const u = new V().crossVectors(dir, start).normalize(),
        v = new V().crossVectors(dir, u);
      l += p.distanceTo(a);
      for (let k = 0; k <= n; k++) {
        const az = (k / n) * PI * 2,
          radial = u.clone().multiplyScalar(cos(az)).addScaledVector(v, sin(az));
        const uneven =
          sin(az * 5 + l * 0.25) * 0.052 + sin(az * 9 - l * 0.42) * 0.063 + 0.026 * sin(az * 2 + l * 3);
        const flare = main ? 1 + Math.exp(-max(0.0, p.y) * 3.1) * (0.48 + 0.26 * cos(az * 6)) : 1;
        const at = p.clone().addScaledVector(radial, radii[j] * (1 + uneven) * flare);
        if (main && j === path.length - 1) at.y += 0.12 * sin(az * 6) + 0.048 * cos(az * 3);
        positions.push(at.x, at.y, at.z);
        axes.push(...owner);
        normals.push(radial.x, radial.y, radial.z);
        uv.push(k / n + seam, l * (main ? 0.164 : 0.32) + 0.73 * seam);
        const brightness = main ? 1.05 + 0.29 * cos(az * 7 - l * 0.24) : 0.72 + 0.31 * jitter();
        const wet = main || p.z > 2 ? 1 - blend(0.055, 0.62, p.y + 0.09 * sin(az * 6)) : 0;
        const top = main ? blend(0.46, 3.82, p.y) : 0.69;
        const dry = brightness * (1 - 0.57 * wet) * (0.73 + 0.27 * top);
        if (living) tints.push(dry * 1.26, dry * 1.39, dry * 1.6);
        else {
          const sunBleached = p.z > 2 ? 0.4 + 0.35 * seam + top * (0.34 + 0.24 * cos(az * 6 + seam * 2)) : 1;
          tints.push(dry * 2.41 * sunBleached, dry * 2.83 * sunBleached, dry * 3.53 * sunBleached);
        }
        if (k > 0 && j > 0) {
          const i = offset + sides * j + k;
          indices.push(i - sides - 1, i - sides, i, i - sides - 1, i, i - 1);
        }
      }
    }
    const end = offset + sides * (path.length - 1);
    for (let i = 1; i < n - 1; i++) indices.push(end, end + i, end + i + 1);
  }
  function twig(origin, heading, l, r, slope, forks) {
    const path = [origin],
      radii = [r],
      turn = (jitter() - 0.5) * 0.63;
    const seg = forks ? 5 : 2;
    for (let i = 1; i <= seg; i++) {
      const t = i / seg;
      const angle = heading + turn * t + 0.23 * (jitter() - 0.5);
      const dy = slope + 0.25 * (jitter() - 0.5) + t * t * 0.23;
      const v = new V(cos(angle), dy, sin(angle)).setLength(l / seg);
      path.push(path.at(-1).clone().add(v));
      radii.push(r * (1 - 0.91 * t));
    }
    limb(path, radii, forks ? 5 : 3);
    if (!forks) return;
    if (living && origin.y > 2.28) {
      const start = path[1];
      const overWater = start.x > 0 && cos(heading) < -0.25 && start.y < 5;
      const size = overWater
        ? min(1.31, 0.22 + l * 1.13)
        : 0.34 + l * (0.73 + 0.24 * noise(start.y * 2, start.x));
      foliage.add(start.x, start.y, start.z, heading + turn * 0.52, slope + 0.08, size, l > 0.66, owner);
    }
    for (let i = 1; i < 5; i++) {
      if (jitter() < 0.31) continue;
      twig(
        path[i],
        heading + (i % 2 ? 1 : -1) * (0.37 + 0.91 * jitter()),
        l * (0.12 + 0.26 * jitter()),
        r * (0.56 - i * 0.08),
        slope + jitter() * 1.04 - 0.16,
        false,
      );
    }
  }
  // Forking lower boughs reach out from the sides of the two foreground
  // trunks. Preserve an open window down the middle of the stream.
  function spray(origin, heading, length, pitch) {
    const path = [origin],
      widths = [length * 0.037];
    const seed = state;
    const yaw = heading + 0.24 * sin(origin.y * 3.1);
    for (let j = 1; j <= 6; j++) {
      const t = j / 6;
      const a = heading + (yaw - heading) * t + 0.32 * (jitter() - 0.5);
      const dy = pitch + 0.36 * t * t + 0.14 * cos(j * 1.12);
      const b = path
        .at(-1)
        .clone()
        .add(new V(cos(a), dy, sin(a)).multiplyScalar(length / 6));
      path.push(b);
      widths.push(0.004 + 0.033 * length * (1 - t) ** 1.5);
      if (j === 1) continue;
      const az = a + (j % 2 ? -1 : 1) * (0.52 + 0.74 * jitter());
      const l = length * (0.19 + 0.27 * jitter());
      const d = new V(cos(az), 0.08 + 0.47 * jitter(), sin(az)).multiplyScalar(l);
      const mid = b.clone().addScaledVector(d, 0.49);
      mid.y -= 0.081 * l;
      const end = b.clone().add(d);
      limb([b, mid, end], [0.013, 0.009, 0.002], 5);
      foliage.add(b.x, b.y, b.z, az, 0.17 + jitter() * 0.33, l * 1.38, j % 2 === 1, owner);
      for (let k = 0; k < 3; k++) {
        const tip = mid.clone().lerp(end, k * 0.5);
        const branch = az + (k === 2 ? 0 : (k === 0 ? -1 : 1) * (0.61 + 0.46 * jitter()));
        const reach = 0.17 + 0.21 * jitter();
        const to = tip
          .clone()
          .add(new V(cos(branch), jitter() * 0.79 - 0.23, sin(branch)).multiplyScalar(reach));
        limb([tip, to], [0.005, 0.0015], 3);
        for (let n = 0; n < 6; n++) {
          buds.add(
            tip.clone().lerp(to, 0.19 + n * 0.16),
            branch + ((n % 2) * 2 - 1) * (0.56 + 0.76 * jitter()),
            jitter() * 0.85 - 0.56,
            jitter() * 2.07 - 1.13,
            0.065 + 0.084 * jitter(),
            0.18 + 0.62 * jitter(),
            owner,
          );
        }
      }
    }
    limb(path, widths, 8);
    const tip = path[5];
    foliage.add(tip.x, tip.y, tip.z, yaw, pitch + 0.1, 0.87 * length, true, owner);
    state = seed;
  }
  // The last part of a live leader is a crown of thin, ascending shoots.
  // Keep each shoot attached to its own trunk from either camera angle.
  function leader(at, h, r) {
    const [x, z] = owner;
    const phase = 6.28 * noise(x, z);
    const width = min(1.74, h * 0.214);
    for (let j = 0; j < 23; j++) {
      const t = (j + noise(x + j, 3 * z)) / 23;
      const base = at(h - width * (1 - t) * 1.41);
      const a = phase + j * 2.4 + 0.34 * sin(8 * t);
      const v = noise(5 * t + x, j - z);
      const length = width * (0.45 + 0.7 * v) * (1 - 0.56 * t);
      const pitch = 0.06 + 0.75 * t * t + 0.43 * noise(9 * j, x);
      const direction = new V(cos(a) * cos(pitch), sin(pitch), sin(a) * cos(pitch));
      const elbow = base.clone().addScaledVector(direction, 0.42 * length);
      elbow.y -= 0.073 * length;
      const end = base.clone().addScaledVector(direction, 0.79 * length);
      const gauge = r * (0.105 - 0.059 * t);
      limb([base, elbow, end], [gauge, 0.61 * gauge, 0.13 * gauge], 5);
      foliage.add(elbow.x, elbow.y, elbow.z, a, pitch + 0.09, length * 0.86, true, owner);
      foliage.add(
        base.x,
        base.y,
        base.z,
        a + (j % 2 ? 0.71 : -0.78),
        pitch - 0.16,
        length * 0.79,
        j % 3 === 0,
        owner,
      );
    }
  }
  for (const [i, [h, r, lean]] of wetland.entries()) {
    const [x, z] = islands[i],
      path = [],
      radii = [];
    owner = [x, z, lean, h];
    const at = (y) =>
      new V(
        x - lean * y + 0.046 * sin(y * 1.43) + 0.024 * sin(y * 3.14),
        y,
        z + 0.095 * sin(y * 0.73) + 0.038 * cos(y * 1.46),
      );
    for (let j = 0; j <= 40; j++) {
      const f = j / 40,
        y = f * (h + 0.38) - 0.38;
      path.push(at(y));
      radii.push(r * (1 - 0.95 * f ** 1.55));
    }
    limb(path, radii, 19, true);
    leader(at, h, r);
    if (i === 1 || i === 2) {
      const knots =
        i === 1
          ? [
              [1.89, 0.78, 0.85, -0.07],
              [2.42, 3.85, 0.95, -0.15],
              [2.87, 2.38, 1.08, 0.06],
              [3.79, 1.01, 1.34, -0.16],
              [4.52, 3.64, 1.32, 0.07],
              [5.08, 2.61, 1.09, -0.18],
              [6.67, 2.04, 1.41, 0.14],
              [8.34, 3.34, 1.42, -0.05],
              [9.63, 2.63, 1.15, 0.26],
              [11.48, 2.81, 0.75, 0.36],
            ]
          : [
              [1.46, 2.7, 0.72, -0.12],
              [1.9, 0.97, 1.14, 0.01],
              [2.5, 3.46, 0.91, -0.03],
              [3.47, 1.64, 1.43, 0.23],
              [3.91, 2.96, 0.95, 0.16],
              [4.56, 0.42, 0.91, 0.38],
              [4.86, 2.43, 0.76, 0.28],
            ];
      for (const [height, heading, length, pitch] of knots) spray(at(height), heading, length, pitch);
    } else {
      const y = i === 0 ? 3.04 : 2.95;
      const tip = at(y);
      foliage.add(tip.x, tip.y, tip.z, 0.09, -0.12, 2.49, true, owner);
      const low = at(y - 0.62);
      foliage.add(low.x, low.y, low.z, PI - 0.24, -0.16, 2.17, true, owner);
    }
    for (let j = 0; j < 41; j++) {
      const f = 0.165 + (0.82 * (j + jitter())) / 41,
        az = 2.395 * j + 0.63 * jitter();
      const length = (0.29 + 0.72 * jitter()) * (1.06 - f * 0.61) * (0.06 + h * 0.24);
      twig(
        at(h * f),
        az,
        length,
        r * (0.115 + 0.091 * jitter()) * (1 - 0.5 * f),
        -0.27 + 0.44 * jitter(),
        true,
      );
    }
    for (let j = 0; j < 10; j++) {
      const a = j * 2.4;
      const points = [
        at(0.36),
        new V(x + 0.23 * cos(a), 0.148, z + 0.23 * sin(a)),
        new V(x + 0.49 * cos(a + 0.2), 0.051, z + 0.49 * sin(a + 0.2)),
        new V(x + 0.7 * cos(a), -0.07, z + 0.7 * sin(a)),
      ];
      limb(points, [0.079, 0.077, 0.054, 0.019], 6);
    }
  }
  flush();
  for (const [x, z, r, h, lean, green] of riparian) {
    owner = [x, z, lean, h];
    living = green;
    const twist = noise(x, z);
    const line = (y) =>
      new V(
        x - lean * y + 0.086 * sin(1.36 * y + z) + 0.18 * sin(y * 0.67 + z) * sin(y * 0.41),
        y,
        z + 0.143 * sin(y * 0.82 + x) + 0.13 * sin(y * 0.56),
      );
    const root = max(0.0, groundAt(x, z));
    const stem = [],
      width = [];
    shade(x, z, r * 4.4, 0.79);
    for (let k = 0; k <= 32; k++) {
      const t = k / 32;
      const y = (h + 0.36) * t - 0.36;
      stem.push(line(y));
      width.push(r * (1 - (green ? 0.94 : 0.81) * t ** 1.44) * (0.83 + sin(y * 1.57 + z) * 0.039));
    }
    limb(stem, width, 15, true);
    for (let k = 0; k < 8; k++) {
      const a = 2.4 * k + x,
        len = r * (2.4 + 3.2 * jitter()),
        width = r * (0.26 + 0.18 * jitter());
      const path = [line(0.54 + root)];
      for (let j = 1; j <= 6; j++) {
        const heading = a + 0.24 * sin(j * 0.96 + z);
        const u = x + ((len * j) / 6) * cos(heading),
          v = z + ((len * j) / 6) * sin(heading);
        const y = max(-0.16, groundAt(u, v)) + width * (2.35 * Math.exp(-0.5 * j) - (0.28 * j) / 6);
        path.push(new V(u, y, v));
        shade(u, v, width * 2.45, 0.7);
      }
      limb(
        path,
        [1.1, 1, 0.87, 0.71, 0.51, 0.34, 0.095].map((f) => width * f),
        7,
      );
    }
    const branchCount = green || z < 0 ? (r < 0.18 ? 18 : 32) : Math.floor(3.5 * h);
    for (let j = 0; j < branchCount; j++) {
      const f = 0.173 + (0.806 * (j + jitter())) / branchCount;
      const a = 2.4 * j + 1.67 * jitter();
      const ease = blend(2.24, 4.5, f * h);
      const intoGap = blend(0.12, 0.95, -Math.sign(x) * cos(a));
      const opening = z > 0 ? 0 : 0.62 * blend(-33, -15, z) * intoGap;
      const len =
        (0.24 + jitter() ** 0.7) *
        (green ? 3.13 : z > 0 ? 2.59 : 1.94) *
        (1 - f * 0.59) *
        (0.29 + 0.71 * ease) *
        (1 - opening);
      twig(line(f * h), a, len, (0.013 + 0.032 * jitter()) * (1 - f * 0.56), -0.24 + 0.43 * jitter(), true);
    }
    if (!green) {
      if (positions.length > 42000) flush();
      continue;
    }
    leader(line, h, r);
    if (z > -14 && x > 0) spray(line(2.15), 2.45, 0.93, 0.02);
    // In the narrow reach the trees have grown sideways over the stream.
    // Keeping these attached to the parent stem also preserves camera clearance.
    if (z < -18 && z > -33 && r >= 0.18) {
      const saved = state;
      const side = -Math.sign(x);
      const base = line(2.68 + 1.07 * twist);
      const span = r * (10.3 + 4 * twist);
      const crook = [base];
      const widths = [0.54 * r];
      for (let k = 1; k <= 10; k++) {
        const f = k / 10;
        const reach = new V(
          side * span * (f - 0.04 * sin(9 * f)),
          0.77 * f + 0.21 * sin(5.7 * f) + 0.064 * cos(k * 2.38),
          0.21 * sin(k + z) + 1.26 * f * sin(z * 3.1),
        ).add(base);
        crook.push(reach);
        widths.push(r * (0.033 + 0.44 * (1 - f) ** 1.4));
        if (k % 2 === 0) {
          const a = (side < 0 ? PI : 0) + (k % 4 ? 1 : -1) * (0.55 + 0.48 * jitter());
          spray(reach, a, 1.05 + 0.89 * jitter(), k % 4 ? 0.18 : -0.13);
          twig(reach, a + 0.67, 1.1 + jitter(), 0.038, -0.29, true);
        }
      }
      limb(crook, widths, 10);
      // The high sides of exposed roots stay dry. Their forked toes
      // disappear between the stones at the new waterline.
      for (let j = 0; j < 5; j++) {
        const length = 1.23 + 0.83 * jitter();
        const az = (side < 0 ? PI : 0) + (j - 2) * 0.66;
        const root = [line(0.96 - 0.33 * jitter())];
        const profile = [r * 0.57];
        const width = r * (0.24 + 0.2 * jitter());
        for (let k = 1; k <= 11; k++) {
          const t = k / 11;
          const angle = az + 0.16 * sin(k * 0.78 + z) + 0.03 * cos(k * 2.5);
          const u = x + cos(angle) * length * t, v = z + sin(angle) * length * t;
          const toe = groundAt(u, v) + 0.025 + 0.47 * Math.exp(-4.1 * t) + 0.071 * sin(k + x);
          const pt = new V(u, toe - 0.1 * t ** 3, v);
          root.push(pt);
          profile.push(width * (1.11 - t));
          shade(u, v, 2.1 * width, 0.61);
          if (k !== 4 && k !== 7) continue;
          const d = angle + (k === 4 ? -0.73 : 0.83);
          const end = pt.clone().add(new V(0.46 * cos(d), 0, 0.46 * sin(d)));
          end.y = groundAt(end.x, end.z) - 0.046;
          const knuckle = pt.clone().lerp(end, 0.45);
          knuckle.y += 0.115;
          limb([pt, knuckle, end], [width * 0.53, 0.032, 0.011], 6);
        }
        const curve = new T.CatmullRomCurve3(root).getPoints(22);
        limb(curve, curve.map((_, k) => 0.5 * (profile[k >> 1] + profile[(k + 1) >> 1])), 9);
      }
      state = saved;
    }
    // An asymmetric fork starts above the flight corridor.
    const a = (x < 0 ? 0.23 : -PI + 0.2) + (twist - 0.57) * 2.65;
    const spread = 1 - 0.53 * blend(-34, -7, z);
    const fork = [line(2.58 + 2.97 * twist)];
    const widthAt = [r * 0.48];
    for (let j = 1; j <= 11; j++) {
      const f = j / 11;
      const limbEnd = fork
        .at(-1)
        .clone()
        .add(
          new V(
            spread * (0.197 + 0.12 * twist) * cos(a + 0.67 * sin(j)),
            0.044 + 0.14 * f + 0.11 * jitter() + 0.093 * sin(j + z),
            0.1 * sin(j * 0.87 + z) + 0.21 * sin(a),
          ),
        );
      fork.push(limbEnd);
      widthAt.push(r * 0.42 * (1 - 0.95 * f));
      if (j < 3) continue;
      const b = a + (j % 2 ? -1 : 1) * (0.59 + 0.85 * jitter());
      twig(
        limbEnd,
        b,
        spread * (0.65 + 0.87 * jitter()),
        0.034 * (1 - 0.61 * f),
        -0.14 + 0.35 * jitter(),
        true,
      );
    }
    limb(fork, widthAt, 9);
    if (positions.length > 42000) flush();
  }
  flush();
  // A snapped alder rests across the stream, low enough to skim above it.
  owner = [0, 0, 0, 0];
  living = true;
  const alder = new T.CatmullRomCurve3([
    new V(-2.21, 0.26, -27.86), new V(-1.39, 0.232, -27.69),
    new V(-0.67, 0.141, -27.54), new V(0.17, 0.127, -27.34),
    new V(1.21, 0.111, -27.18), new V(1.86, 0.225, -27.03), new V(2.48, 0.15, -26.83),
  ]).getPoints(32);
  limb(alder, alder.map((p, i) => 0.134 - 0.0026 * i + 0.008 * cos(i * 0.83)), 13);
  for (const i of [2, 4, 7, 11, 22, 24, 29, 30]) {
    const start = alder[i];
    const fork = start.clone().add(new V(0.136, 0.097, 0.24 * cos(i)));
    const end = fork.clone().add(new V(0.31, i % 2 ? -0.24 : 0.064, 0.24 * cos(i)));
    limb([start, fork, end], [0.041, 0.029, 0.009], 6);
  }
  for (const p of alder) shade(p.x, p.z, 0.24, 0.57);
  // On the wetland side a broken limb angles across the pool. It shares
  // its rooted end with the old larch and carries a small crown of regrowth.
  const [baseX, baseZ] = islands[3];
  owner = [baseX, baseZ, -0.92, 3.15];
  const snag = new T.CatmullRomCurve3([
    new V(baseX, 0.09, baseZ), new V(-6.13, 0.46, -7.98),
    new V(-5.34, 1.14, -7.97), new V(-4.83, 1.86, -8.1),
    new V(-4.02, 2.54, -8.08), new V(-3.57, 3.15, -7.93),
  ]).getPoints(20);
  limb(snag, snag.map((_, i) => 0.107 - 0.0045 * i), 10);
  for (const i of [3, 7, 11, 14, 17]) {
    const a = i % 3 === 0 ? -0.83 : 2.25;
    twig(snag[i], a, 0.52, 0.023, 0.63, true);
    if (i === 7 || i === 14) spray(snag[i], a - 0.4, 0.69, 0.33);
  }
  buds.finish();
  owner = [0, 0, 0, 0];
  // Broken trunks near the water have a submerged butt, an irregular crown
  // and branch stubs. The slender strand line follows the local river bend.
  function driftwood(x, z, length, heading, r) {
    const line = [],
      radii = [];
    const side = new V(-sin(heading), 0, cos(heading));
    const dir = new V(cos(heading), 0, sin(heading));
    for (let k = 0; k <= 20; k++) {
      const f = k / 20;
      const pt = new V(x, 0.068 + 0.079 * sin(4.6 * f + z) - 0.029 * f, z)
        .addScaledVector(dir, (f - 0.5) * length)
        .addScaledVector(side, 0.092 * sin(f * 5.5) + 0.031 * cos(f * 11));
      if (z < -50 || z > 35) pt.y = groundAt(pt.x, pt.z) + r * (0.3 + 0.12 * sin(5 * f));
      line.push(pt);
      radii.push(r * (1 - 0.47 * f + 0.17 * cos(f * 13) + 0.09 * jitter()));
      shade(pt.x, pt.z, r * 2.07, 0.62);
      if (k % 4 !== 1) continue;
      const b = pt.clone().addScaledVector(side, (jitter() - 0.5) * 0.53);
      b.y += r * (0.56 + 1.77 * jitter());
      const c = b.clone().addScaledVector(dir, (jitter() - 0.32) * 0.45);
      c.y += 0.05 + 0.094 * jitter();
      limb([pt, b, c], [0.43 * r, 0.23 * r, 0.105 * r], 6);
    }
    limb(line, radii, 12);
    const tip = line.at(-1);
    for (let i = 0; i < 7; i++) {
      const u = tip.clone().addScaledVector(side, r * 0.55 * cos(2.4 * i));
      u.y += r * 0.53 * sin(2.4 * i);
      limb([u, u.clone().addScaledVector(dir, r * (0.34 + 1.78 * jitter()))], [0.29 * r, 0.021 * r], 4);
    }
  }
  driftwood(-5.02, -5.17, 4.06, -0.85, 0.138);
  for (const [z, side, heading, len] of [
    [-18.67, 1, -0.63, 3.32],
    [-29.82, -1, 0.43, 3.04],
    [-35.6, 1, -0.64, 3.82],
  ]) {
    const { x, w } = channel(z);
    driftwood(x + side * (w - 0.73), z, len, heading, 0.147);
  }
  for (let j = 0; j < 32; j++) {
    const z = -1 - jitter() * 39,
      { x, w } = channel(z);
    const side = j % 2 ? -1 : 1;
    driftwood(
      x + side * (w - 0.18 + jitter() * 0.27),
      z,
      0.59 + jitter() * 1.1,
      PI * 0.5 + jitter() - 0.5,
      0.016 + 0.038 * jitter(),
    );
  }
  // The root end of the fallen tree is caught on the sedge mat.
  driftwood(-2.7, 7.78, 3.35, 1.93, 0.146);
  driftwood(3.54, 9.03, 2.03, -0.55, 0.09);
  living = false;
  driftwood(0.14, -57.14, 1.85, 1.22, 0.083);
  for (const [z, k, angle, length] of [
    [26.4, -.77, .6, 3.18], [45.6, -1.27, 1.82, 2.6], [70.5, 1.14, 1.36, 4.8],
    [78.2, .34, 1.42, 2.6], [90.1, .38, 2.19, 3.8], [99.4, .84, -.61, 2.83],
    [109.1, -.79, 1.12, 3.3], [114.6, .73, .92, 3.53], [125.1, .87, 1.55, 3.07],
    [156.55, -.98, .52, 2.78], [198.88, .95, 1.22, 3.5], [219.1, .98, 1.7, 2.9],
    [228.2, -.7, .89, 3.4], [261.9, -.74, .56, 3.42],
  ]) {
    if (positions.length > 8000) flush();
    const { x, w } = channel(z);
    driftwood(x + k * w, z, length, angle, .074 + .092 * noise(k, z));
  }
  flush();
}

// Rounded river stones held by a short wire gabion on the outside of the bend.
function gabion(scene, rocks, grass, plants) {
  const position = (s, y, u) => {
    const z = wallZ + s;
    return [wallX(z) + u + 0.018 * sin(3 * s + 2 * y), 0.131 + y + 0.017 * cos(s * 3.6), z];
  };
  for (let j = 0; j < 3; j++) {
    for (let i = 0; i < 27; i++) {
      const r = 0.116 + 0.045 * rand(),
        s = (i - 13) * 0.216 + 0.055 * rand();
      for (const side of [-1, 1]) {
        const variation = noise(i * 4 + side, j * 3);
        const [x, y, z] = position(s, 0.091 + j * 0.146 + 0.022 * (variation - 0.5), 0.112 * side);
        rocks.add(
          x, y, z, r * 1.12, 0.095 + 0.018 * variation, r * 1.04,
          new T.Color(variation < 0.18 ? 0x9e928c : 0xa1b2c7).multiplyScalar(1.06 + 2.16 * rand()),
          0.19, rand() * 6, 0.17,
        );
      }
    }
  }
  // One sheet of hexagonal wire folds over the crown and down both faces.
  // The short twisted joins are thicker than the sloping strands.
  const wire = instances(scene, new T.CylinderGeometry(1, 1, 1, 5, 1, true),
    new T.MeshStandardMaterial({ metalness: 0.32, roughness: 0.7 }));
  const up = new T.Vector3(0, 1, 0);
  const rotation = new T.Quaternion(), angles = new T.Euler();
  const weave = (i, j, high) => {
    const s = i * 0.08 - 2.88 + 0.012 * sin(4.3 * i + 0.75 * j);
    const d = 0.15 * j + 0.05 * high + 0.009 * cos(i * 3.7 + 0.8 * j);
    const height = min(d, 0.47, 1.55 - d) + 0.012 * sin(0.93 * i + 0.77 * j);
    const width = T.MathUtils.clamp(d - 0.775, -0.261, 0.261) + 0.014 * cos(1.2 * i - 1.48 * j);
    return new T.Vector3(...position(s, height, width));
  };
  const segment = (a, b, gauge) => {
    const centre = a.clone().lerp(b, 0.5);
    const dir = b.clone().sub(a);
    const length = dir.length() + gauge * 1.65;
    angles.setFromQuaternion(rotation.setFromUnitVectors(up, dir.normalize()));
    const rust = new T.Color(0x35282a).lerp(new T.Color(0x76584f), noise(a.x * 2.3, a.z * 4.41));
    wire.add(centre.x, centre.y, centre.z, gauge, length, gauge, rust, angles.x, angles.y, angles.z);
  };
  for (let j = 0; j <= 10; j++) {
    for (let i = j % 2; i <= 72; i += 2) {
      const a = weave(i, j, 0), b = weave(i, j, 1);
      segment(a, b, 0.0031);
      if (j === 10) continue;
      for (const side of [-1, 1]) {
        if (i + side >= 0 && i + side <= 72) segment(b, weave(i + side, j + 1, 0), 0.0019);
      }
      if ((j === 3 || j === 7) && i < 71) segment(a, weave(i + 2, j, 0), 0.0033);
    }
  }
  for (const end of [0, 72]) {
    for (let j = 0; j < 10; j++) {
      const a = end === 0 ? j % 2 : end - j % 2;
      segment(weave(a, j, 1), weave(end, j + 1, 0), 0.0036);
    }
    for (let j = 0; j < 4; j++) segment(weave(end, j, 1), weave(end, 10 - j, 0), 0.0023);
  }
  wire.finish();
  for (const s of [-2.74, -2.45, -1.17, -1.02, 0.57, 1.76, 2.17, 2.36]) {
    const [x, y, z] = position(s, 0.33, 0.12 * cos(s * 3));
    plants.add(x, y, z, 0.28 + 0.23 * noise(6 * s, 2), false);
  }
  for (let i = 0; i < 107; i++) {
    const [x, y, z] = position((noise(i, 92) - 0.5) * 5.7, 0.117 + 0.18 * (i % 2), 0.11 * sin(i));
    rocks.add(x, y, z, 0.099, 0.106, 0.126, 0x889099, 0.19, i, 0.29);
  }
  // Larger stones and a few tufts caught along the foot of the wire mesh.
  for (let i = 0; i < 81; i++) {
    const s = 6.5 * (noise(i, 47) - 0.5);
    const u = (i % 3 ? 1 : -1) * (0.29 + 0.46 * noise(i, 48) ** 2);
    const [x, , z] = position(s, 0, u);
    const y = groundAt(x, z);
    const r = 0.052 + 0.16 * noise(i, 49);
    rocks.add(
      x,
      y - r * 0.23,
      z,
      r,
      r * 0.73,
      r * 1.2,
      new T.Color(0xacb2b7).multiplyScalar(0.95 + 2.37 * noise(i, 51)),
      0.13,
      s * 5,
      0.31,
    );
    if (noise(s * 1.5, 50) > 0.39) grass.add(x, y - 0.02, z, 2.1 * r, 2.93 * r, r, '#9fa759', 0, s * 3);
  }
}

// Sheltered deposits gather along the waterline. The middle of each
// walking trail remains free of large plants, even in the narrow ravine.
function shoreGardens(scene, grass, rocks, shade, breeze) {
  const plants = understory(scene, instances, shade, noise);
  let s = 48603;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (const side of [-1, 1]) {
    for (let i = 0; i < 285; i++) {
      const z = 6 - 68 * r(),
        { x: mid, w, bar, woods, shelf } = channel(z);
      const pocket = noise(z * 0.64, side * 8.82);
      const front = r() < 0.57;
      const d = front ? 0.26 + 0.49 * r() : shelf - 0.37 + r() * 1.21;
      const x = mid + side * (w + bankOffset(z, side) + d);
      const h = 0.21 + r() * 0.33 + woods * 0.14;
      if (front && (pocket < 0.33 || bar > r() || d + h * 0.48 > trail(z, side) - 0.53)) continue;
      const y = groundAt(x, z);
      if (y < -0.03 || walkDistance(x, z) < 1.19) continue;
      if (r() < 0.64) plants.add(x, y, z, h * (front ? 0.72 : 1.31), r() < 0.62);
      for (let j = 0; j < 4; j++) {
        const xx = x + (r() - 0.5) * 0.36,
          zz = z + (r() - 0.5) * 1.13;
        const level = groundAt(xx, zz);
        if (level < -0.035) continue;
        const size = h * (0.21 + 0.79 * r());
        grass.add(
          xx,
          level - 0.018,
          zz,
          size,
          size * (0.7 + 0.56 * r()),
          size,
          r() < 0.5 ? 0x839549 : 0x839659,
          0,
          r() * PI,
        );
      }
    }
    for (let i = 0; i < 104; i++) {
      const z = 4 - r() * 66,
        { x: mid, w, bar, woods } = channel(z);
      const slip = (r() - 0.46) * (0.94 + woods * 1.23 + bar * 2.14);
      if (noise(z * 0.42, side * 34) < 0.34) continue;
      const cx = mid + side * (w + bankOffset(z, side) + slip);
      for (let k = 0; k < 19; k++) {
        const x = cx + (r() + r() - 1) * (0.71 + bar * 1.32);
        const zz = z + (r() + r() - 1) * 1.29;
        const y = groundAt(x, zz);
        const size = 0.026 + r() ** 2 * (0.088 + woods * 0.13 + bar * 0.017);
        const tone = new T.Color(r() < 0.52 ? 0xe0d7ce : 0xb8bdc0).multiplyScalar(
          0.7 + r() * 1.27 + bar * 2.03,
        );
        rocks.add(
          x,
          y - 0.026 * size,
          zz,
          size * (1.1 + r() * 0.55),
          size * (0.41 + r() * 0.46),
          size,
          tone,
          r() * 0.7,
          r() * 6,
          0.24 * r(),
        );
      }
    }
  }
  for (const [x, z, radius] of islands) {
    shade(x, z, radius * 1.37, 0.76);
    for (let i = 0; i < 5; i++) {
      const a = i * 2.4;
      plants.add(
        x + cos(a) * radius * 0.42,
        0.103,
        z + sin(a) * radius * 0.42,
        0.28 + 0.35 * r(),
        i % 2 === 0,
      );
    }
  }
  for (const [x, z, radius] of tussocks) {
    shade(x, z, radius * 1.6, 0.63);
    for (let i = 0; i < 48; i++) {
      const a = i * 2.4 + r() * 0.46;
      const d = radius * Math.sqrt(r()) * 1.07;
      const pz = z + d * sin(a) * 1.22;
      const px = x + d * cos(a) - 0.24 * (pz - z);
      const y = groundAt(px, pz);
      if (y < 0.012) {
        const s = 0.048 + r() * 0.12;
        rocks.add(px, y - 0.014, pz, s * 1.24, s * 0.66, s, 0x93977a, 0.2, a);
      } else {
        const h = (0.41 + 0.48 * r()) * (1 - 0.48 * d / radius);
        grass.add(px, y - 0.022, pz, h, h, h, i % 3 ? 0x87964f : 0xb2b85d, 0, a);
        if (i % 6 === 0) plants.add(px, y, pz, h * 0.93, i % 12 === 0);
      }
    }
  }
  // Bands of pale, water-sorted gravel. Finer particles settle centrally
  // and the larger wet cobbles sit just below the two waterlines.
  for (let i = 0; i < 1440; i++) {
    const z = -53.5 - r() * 16;
    const { x, radius } = sandbar(z);
    const u = r() * 2 - 1;
    const px = x + u * (radius + 0.32);
    const y = groundAt(px, z);
    const line = noise(px * 1.7 + z * 0.66, z * 0.83);
    const s = 0.019 + r() ** 2 * (0.04 + 0.066 * line + 0.068 * u ** 4);
    const tint = new T.Color(i % 7 ? 0xd4dce8 : 0x9697a4).multiplyScalar(1.95 + 2.45 * line + r());
    rocks.add(px, y - s * 0.12, z, s * 1.37, s * 0.66, s, tint, r() * 0.26, 2.2 * r(), 0.09);
    if (i % 17 === 0 && line > 0.6 && y > 0.15) plants.add(px, y, z, 0.12 + 0.18 * r(), false);
  }
  // Loose fans of mixed granite, pebbles and ferns below the exposed roots.
  for (let i = 0; i < 840; i++) {
    const side = i % 2 ? -1 : 1;
    const z = -17.7 - 18.42 * r();
    const { x, w, leftFan, rightFan } = channel(z);
    const fan = side < 0 ? leftFan : rightFan;
    const offset = (0.36 + fan) * r() - 0.31;
    const px = x + side * (w + bankOffset(z, side) - fan + offset);
    const y = groundAt(px, z);
    const patch = noise(z * 0.77 + side, px * 1.34);
    const h = 0.026 + r() ** 2 * (0.06 + 0.153 * patch);
    const tint = new T.Color(i % 6 ? 0xaab2c2 : 0xbc937c).multiplyScalar(0.74 + 1.84 * patch + r());
    rocks.add(px, y - h * 0.18, z, h * 1.34, h * 0.83, h, tint, r() * 0.86, 3.1 * r(), 0.22);
    if (offset > 0.56 && y > 0.093 && patch < 0.59 && i % 3 === 0)
      plants.add(px, y - 0.03, z, 0.29 + 0.35 * r(), true);
  }
  // Colonies of sedge fill the wet lips. Keep the narrow through-path
  // between the footbridges and the turnouts clear down to bare earth.
  for (let i = 0; i < 1660; i++) {
    const x = -21.9 + 16.6 * r(), z = -14.3 + 20.2 * r();
    const y = groundAt(x, z);
    const { x: mid, w } = channel(z);
    const trailGap = abs(mid - w - bankOffset(z, -1) - trail(z, -1) - x);
    if (x > mid - w - 0.55 || trailGap < 0.65 || walkDistance(x, z) < 0.89 || deckDistance(x, z) < 0.18) continue;
    const clump = noise(0.86 * x, 0.83 * z);
    if (y < -0.04 || (clump < 0.42 && r() < 0.62)) {
      if (y < -0.17 && r() < 0.86) continue;
      const s = 0.027 + 0.2 * r() ** 3;
      rocks.add(x, y - s * 0.19, z, s * 1.32, s * 0.73, s, 0xbaa997, 0.22, r() * 6);
    } else {
      const size = 0.2 + (0.28 + 0.38 * r()) * clump;
      const tint = new T.Color(0x6a813a).lerp(new T.Color(0xadb95d), noise(x * 0.54, z * 0.6));
      grass.add(x, y - 0.021, z, size, size * (0.83 + r() * 0.4), size, tint, 0, r() * 6);
      if (i % 5 === 0 && y > 0.05) plants.add(x, y, z, size * 1.19, r() < 0.7);
    }
  }
  gabion(scene, rocks, grass, plants);
  floodplain(scene, instances, grass, rocks, plants, noise, breeze);
  plants.finish();
}

// Blend the moving directional shadow into the baked contact shade at
// its limits. At oblique angles a hard boundary slices across the gravel.
function softenShadowEdge(scene) {
  const chunk = T.ShaderChunk.shadowmap_pars_fragment.replace(
    'return mix( 1.0, shadow, shadowIntensity );',
    `vec2 margin = abs(shadowCoord.xy - .5);
     float edge = smoothstep(.34, .498, max(margin.x, margin.y));
     return mix(1., shadow, shadowIntensity*(1.-edge));`,
  );
  const receivers = new Set();
  scene.traverse((obj) => {
    if (obj.receiveShadow && obj.material) receivers.add(obj.material);
  });
  for (const mat of receivers) {
    const key = mat.customProgramCacheKey();
    const setup = mat.onBeforeCompile;
    mat.customProgramCacheKey = () => key + '-sun-edge';
    mat.onBeforeCompile = function (shader, renderer) {
      setup.call(this, shader, renderer);
      shader.fragmentShader = shader.fragmentShader.replace('#include <shadowmap_pars_fragment>', chunk);
    };
  }
}

export function valley(scene, actor, textureLimit) {
  const granite = art('stone');
  const relief = new T.DataTexture(
    Uint8Array.from(noiseGrid, (n) => n * 255),
    256,
    256,
    T.RedFormat,
  );
  relief.wrapS = relief.wrapT = T.RepeatWrapping;
  relief.magFilter = T.LinearFilter;
  relief.minFilter = T.LinearMipmapLinearFilter;
  relief.generateMipmaps = true;
  relief.needsUpdate = true;
  const breeze = { value: 0 };
  const horizon = sky(scene, granite, relief, breeze);
  const { map: shadow, shade } = groundShade(textureLimit);
  const bed = earth(scene, actor, shadow);
  const atlas = art('forest');
  atlas.anisotropy = 4;
  const material = clearSight(
    new T.MeshLambertMaterial({ map: atlas, side: T.DoubleSide, alphaTest: 0.36 }),
    actor,
  );
  // At grazing angles, favour the overlapping side of a crossed tree.
  // Otherwise an entire birch collapses into a bright vertical streak.
  const forestSight = material.onBeforeCompile;
  material.onBeforeCompile = (shader) => {
    forestSight(shader);
    shader.vertexShader = shader.vertexShader.replace('#include <fog_vertex>', ridgeFog);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <alphatest_fragment>',
      `
        float aspect=abs(dot(normalize(vNormal),normalize(vViewPosition)));
        diffuseColor.a*=smoothstep(.10,.46,aspect);
        #include <alphatest_fragment>
        diffuseColor.rgb*=.60+.60*smoothstep(.05,.84,vMapUv.y);
      `,
    );
  };
  const trees = Array.from({ length: 3 }, (_, k) => {
    const plane = new T.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    plane.userData.forest = true;
    const uv = plane.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, (k + 0.014 + 0.972 * uv.getX(i)) / 3);
    return instances(scene, plane, material);
  });
  const bark = art('bark');
  bark.wrapS = bark.wrapT = T.RepeatWrapping;
  bark.repeat.y = 5;
  const barkNormal = surfaceData('bark-normal');
  barkNormal.wrapS = barkNormal.wrapT = T.RepeatWrapping;
  barkNormal.repeat.y = 5;
  bark.anisotropy = barkNormal.anisotropy = 4;
  trailMarker(scene, bark, actor);
  const timber = timberMaterial(bark, barkNormal, actor, false);
  const trunks = instances(scene, new T.CylinderGeometry(0.45, 1, 1, 9), timber);
  const living = instances(scene, new T.CylinderGeometry(0.057, 1, 1, 8, 1, true), timber);
  const sticks = instances(scene, new T.CylinderGeometry(0.29, 1, 1, 4, 1, true), timber);
  const log = {
    add(x, y, z, w, ...args) {
      (w < 0.081 ? sticks : trunks).add(x, y, z, w, ...args);
    },
  };
  const leaf = new T.BufferGeometry();
  leaf.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      [
        -1, -1.1, 0, -0.29, 0.4, -0.83, 0.42, 0.55, -0.7, 1, -1.9, 0, 0.39, 0.5, 0.73, -0.38, 0.48, 0.74,
        -0.14, -0.35, 0,
      ],
      3,
    ),
  );
  leaf.setIndex([0, 1, 6, 1, 2, 6, 2, 3, 6, 3, 4, 6, 4, 5, 6, 5, 0, 6]);
  leaf.computeVertexNormals();
  const leaves = instances(scene, leaf, clearSight(new T.MeshLambertMaterial({ side: T.DoubleSide }), actor));
  const rocks = riverStones(scene, instances, shade, granite, surfaceData('stone-normal'), noise);
  const grass = sedges(scene, instances, actor, breeze, rand, noise, shade);
  const foliage = alderBoughs(scene, actor, breeze);
  function treetop(x, y, z, extent) {
    for (let k = 0; k < 13; k++) {
      const t = k / 12;
      const a = x + k * 2.4 + noise(k, z);
      const size = extent * (0.91 - 0.53 * t) * (0.78 + 0.42 * noise(x, k));
      foliage.add(x, y - extent * (1.03 - t), z, a, 0.11 + 0.91 * t * t, size, true);
    }
  }
  function snag(x, z, h, r, lean) {
    const shade = rand() < 0.5 ? '#ffffff' : '#ccbca5';
    log.add(x - (lean * h) / 2, h / 2 - 0.17, z, r, h + 0.22, r, shade, 0, 0, lean);
    for (let j = 0; j < 29; j++) {
      const f = 0.28 + 0.71 * rand(),
        y = f * h,
        a = rand() * 6.28,
        l = (0.045 + rand() * 0.24) * h * (1.3 - f * 0.7);
      const dx = cos(a) * l,
        dz = sin(a) * l,
        dy = rand() * 0.45 - 0.16;
      if (j % 3 === 0 && h > 3.1) {
        foliage.add(x - lean * y + dx * 0.19, y + dy * l * 0.19, z + dz * 0.19, a, dy, 0.7 + l, j % 2 === 0);
      }
      log.add(
        x - lean * y + dx / 2,
        y + dy * l * 0.5,
        z + dz / 2,
        r * 0.118,
        l,
        r * 0.118,
        shade,
        0,
        -a,
        -Math.PI / 2 + dy,
      );
      log.add(
        x - lean * y + dx * 0.93,
        y + dy * l + l * 0.08,
        z + dz * 0.93,
        r * 0.069,
        l * 0.27,
        r * 0.069,
        shade,
        0,
        -a,
        -0.73,
      );
    }
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 640; i++) {
      const z = 10 - rand() * 92,
        { x, w, bar, woods } = channel(z),
        d = rand() ** 1.5 * 21;
      const h = (3 + rand() * 7) * (0.71 + woods * 0.15 + min(1, d / 10) * 0.6) * canopyScale(z, side),
        k = Math.floor(rand() * 3);
      const X = treeline(z, side) + side * (2.86 + d);
      trees[k].add(
        X,
        -0.55 + d * 0.16,
        z,
        (k < 2 ? 0.51 : 0.7) * h,
        h,
        1,
        new T.Color().setScalar(0.48 + rand() * 0.96),
        0,
        rand() * 1.2 - 0.6,
      );
      if (i % 6 === 0 && d < 7)
        log.add(X, h * 0.17, z, 0.17, h * 0.5, 0.17, '#927a66', 0, 0, rand() * 0.1 - 0.05);
    }
    for (let i = 0; i < 2200; i++) {
      const z = 9 - rand() * 82,
        { x, w, bar, shelf } = channel(z);
      const d = rand() ** 1.4 * (shelf + 2) - 0.95;
      const X = x + side * (w + bankOffset(z, side) + d),
        y = groundAt(X, z);
      const lane = abs(d - trail(z, side));
      const ridge = blend(0.76, 1.45, lane) * blend(0.48, 1, d) + blend(shelf - 0.1, shelf + 0.45, d);
      const r = (0.024 + (0.077 + 0.18 * ridge) * rand() ** 4) * (1 - 0.25 * bar);
      const shade = rand();
      rocks.add(
        X,
        y - r * 0.21,
        z,
        r * 1.23,
        r * (0.4 + rand() * 0.48),
        r,
        new T.Color(shade > 0.6 ? '#fff8ed' : '#c2c7c8').multiplyScalar(0.91 + shade * 1.35 + bar * 2.1),
        0.19,
        rand() * 6,
        0.12,
      );
      if (y > -0.028 && lane > 0.75 && d > bar * 3.8 - 0.32 && rand() < 0.78) {
        const s = (0.065 + rand() ** 1.65 * 0.44) * blend(0.68, 1.3, lane);
        grass.add(X, y - 0.029, z, s, s, s, rand() < 0.5 ? '#98ad50' : '#617937', 0, rand() * 6);
      }
    }
    for (let i = 0; i < 30; i++) {
      const z = 6 - rand() * 45;
      snag(
        treeline(z, side) + side * (0.85 + rand() * 3.9),
        z,
        2 + rand() * 7,
        0.09 + rand() * 0.18,
        (rand() - 0.5) * 0.17,
      );
    }
  }
  wetlandTrees(scene, bark, barkNormal, actor, foliage, shade);
  for (const [x, z, r] of islands) {
    for (let i = 0; i < 48; i++) {
      const a = rand() * 6.28,
        b = r * Math.sqrt(rand()),
        X = x + cos(a) * b * (0.86 + 0.25 * sin(z)),
        Z = z + sin(a) * b * (1.12 + 0.29 * cos(z));
      const s = 0.063 + rand() ** 1.6 * 0.279;
      rocks.add(
        X,
        0.01,
        Z,
        s * 1.5,
        s * 0.82,
        s,
        new T.Color(0xdadeca).multiplyScalar(0.6 + rand() * 2.6),
        0.2,
        rand() * 6,
        0.18,
      );
      if (b < r * 0.76) {
        const k = 0.28 + rand() ** 1.3 * 0.64;
        grass.add(X, 0.161, Z, k, k, k, rand() > 0.5 ? '#6c8337' : '#a4af57', 0, 11 * b);
      }
    }
  }
  for (let j = 0; j < 1350; j++) {
    const z = -38 - rand() * 37,
      { x, w } = channel(z),
      d = rand() * 4.5;
    const X = x + (j % 2 ? 1 : -1) * (w + d);
    const deposit = noise(X * 0.72 + z * 0.24, z * 0.47);
    const s = 0.026 + (0.05 + 0.09 * deposit) * rand() ** 1.4;
    rocks.add(
      X,
      groundAt(X, z) - s * 0.12,
      z,
      s * 1.5,
      s * 0.63,
      s,
      new T.Color(j % 4 ? 0xdcd8d2 : 0xadaba8).multiplyScalar(1.86 + rand() * 3.95),
      0,
      rand() * 6,
    );
    if (s > 0.07 && deposit > 0.46) {
      for (let k = 0; k < 4; k++) {
        const a = j + 2.4 * k,
          dist = s * (1.25 + noise(j, k) * 2.1);
        const px = X + dist * cos(a),
          pz = z + dist * sin(a);
        const r = s * (0.19 + 0.36 * noise(j, k + 8));
        const color = new T.Color(k % 2 ? 0xdadada : 0xaaa59c).multiplyScalar(1.2 + 3.4 * noise(j, k + 13));
        rocks.add(px, groundAt(px, pz) - r * 0.12, pz, r * 1.24, r * 0.74, r, color, 0.1, a);
      }
    }
  }
  for (let j = 0; j < 100; j++) {
    const z = -83 - rand() * 18;
    const { x, w } = channel(z);
    const side = j % 2 ? -1 : 1;
    const bank = x + side * (w + 2.25 + rand() * 7);
    const h = 3.5 + rand() * 5.5;
    trees[j % 3].add(bank, groundAt(bank, z) - 0.34, z, h * 0.68, h, 1, '#98b4a4', 0, side * 0.56);
  }
  for (let i = 0; i < 65; i++) {
    const side = i % 2 ? 1 : -1,
      z = 4 - rand() * 48,
      { x, w, woods } = channel(z);
    const X = treeline(z, side) + side * (1.03 + rand() * 2.6),
      h = 5 + rand() * 8;
    const r = 0.09 + rand() * 0.16;
    living.add(X, h * 0.5 - 0.15, z, r, h + 0.3, r, '#bebba8');
    treetop(X, h, z, min(h * 0.25, 2.3));
    for (let j = 0; j < 9; j++) {
      const y = h * (0.3 + 0.68 * rand()),
        a = rand() * 6.28;
      const l = (0.8 + rand() * 2.45) * (woods + 0.51),
        dx = cos(a) * l,
        dz = sin(a) * l;
      log.add(X + dx * 0.5, y + l * 0.15, z + dz * 0.5, 0.054, l * 1.05, 0.054, '#b0b9ac', 0, -a, -1.28);
      if (woods > 0.1 || j % 3 === 0) {
        foliage.add(X + dx * 0.59, y + l * 0.179, z + dz * 0.59, a, 0.17, 0.71 + 0.78 * l, true);
      }
      for (let k = 0; k < 6; k++) {
        const f = 0.46 + rand() * 0.56;
        const cx = X + dx * f + rand() - 0.5,
          cy = y + l * 0.3 * f + rand() * 0.62,
          cz = z + dz * f + rand() - 0.5;
        for (let m = 0; m < 12; m++) {
          const size = 0.041 + 0.1 * rand();
          leaves.add(
            cx + rand() - 0.5,
            cy + rand() * 0.42,
            cz + rand() - 0.5,
            size,
            0.024,
            size * 0.54,
            new T.Color(0x617943).multiplyScalar(0.43 + rand() * 1.3),
            rand() - 0.5,
            rand() * 6,
            rand() - 0.5,
          );
        }
      }
    }
  }
  // Keep the gravel fan open on the left and bunch low willows
  // together around the outside of the bend.
  for (let j = 0; j < 22; j++) {
    const z = -44 - j * 1.73 + 1.83 * noise(j, 1),
      side = j % 4 ? 1 : -1;
    const { x, w, shelf } = channel(z);
    const grove = z < -56 && z > -69 && side > 0;
    const trunk = x + side * (w + (grove ? 3.21 + 1.89 * noise(z, 33) : shelf + 0.53 + 1.83 * noise(z, 17)));
    const height = (grove ? 2.52 : 3.43) + (grove ? 4.7 : 6.12) * noise(z * 0.43, side);
    const r = 0.088 + 0.141 * noise(z, side);
    const lean = (0.042 + 0.26 * noise(z * 0.316, 3)) * side;
    living.add(
      trunk - lean * height * 0.5,
      height * 0.5 - 0.096,
      z,
      r,
      (height + 0.41) * Math.hypot(1, lean),
      r,
      0xd7ccc2,
      0,
      0,
      Math.atan(lean),
    );
    treetop(trunk - lean * height, height, z, min(1.88, height * 0.37));
    shade(trunk, z, 1.24, 0.77);
    for (let k = 0; k < 31; k++) {
      const t = (k + 0.3) / 32;
      const py = (0.26 + 0.68 * t) * height;
      const a = 2.4 * k + z;
      const b = 0.066 + 0.53 * noise(k, z);
      const l = (0.55 + height * 0.305) * (0.54 + 0.54 * noise(z * 3, k)) * Math.sqrt(1 - t * 0.54);
      const px = trunk - py * lean;
      const dx = cos(a) * l,
        dz = sin(a) * l;
      log.add(
        px + dx * 0.5,
        py + l * b * 0.5,
        z + dz * 0.5,
        0.044,
        l * Math.hypot(1, b),
        0.044,
        0xbcb3aa,
        0,
        -a,
        -PI / 2 + Math.atan(b),
      );
      foliage.add(px + dx * 0.34, py + l * b * 0.34, z + dz * 0.34, a, b - 0.16, l * 1.52, true);
      foliage.add(px + dx * 0.71, py + l * b * 0.71, z + dz * 0.71, a - 0.74, b * 0.61, l * 0.86);
    }
  }
  foliage.finish();
  for (let i = 0; i < 1290; i++) {
    const z = 4 - rand() * 68,
      { x, w, bar } = channel(z),
      side = i % 2 ? 1 : -1;
    // Scatter pebbles into irregular shoals instead of tracing the two banks.
    const cluster = noise(z * 0.44, 18 + side);
    const s = (0.034 + rand() ** 3 * 0.198) * (1 + bar * (cluster - 0.59));
    const depth = 0.16 + (1.55 + bar * (0.7 + 4.8 * cluster)) * rand();
    const X = x + side * (w - depth + bar * (1.6 * noise(z * 0.27, 29 + side) - 0.61));
    rocks.add(
      X,
      groundAt(X, z) - s * 0.32,
      z,
      s * 1.44,
      s * 0.65,
      s,
      new T.Color(0xb7b0a7).multiplyScalar(0.71 + rand() * 1.4 + bar * (0.55 + 1.56 * noise(i, 33))),
      0.21,
      i,
    );
  }
  // Fir boughs spread radially in whorls. Each shoot carries crossed sprays.
  const shoot = new T.PlaneGeometry(0.91, 1).translate(0, 0.5, 0);
  shoot.userData.split = true;
  const uv = shoot.attributes.uv;
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, (140 + 170 * uv.getX(i)) / 480, 1 - (379 - 185 * uv.getY(i)) / 480);
  const twigs = instances(
    scene,
    shoot,
    clearSight(
      new T.MeshLambertMaterial({
        map: art('fir'),
        side: T.DoubleSide,
        alphaTest: 0.26,
        emissive: 0x080d04,
      }),
      actor,
    ),
  );
  for (let i = 0; i < 98; i++) {
    const z = 5 - rand() * 69,
      { x, w, woods } = channel(z),
      side = i % 2 ? 1 : -1;
    const X = treeline(z, side) + side * (rand() * 4.4 + 0.82),
      h = (0.93 + rand() ** 1.6 * 12) * (1 + woods * 0.36);
    const r = 0.03 + h * 0.012,
      base = 0.12 + rand() * 0.35;
    living.add(X, h * 0.5 - 0.18, z, r, h + 0.25, r, '#b4b3ae');
    const branches = Math.ceil(12 + h * 5);
    for (let j = 0; j < branches; j++) {
      const f = base + ((1 - base) * j) / branches,
        a = 2.4 * j + rand() * 0.71,
        y = h * f;
      const l = h * (0.137 + 0.12 * rand()) * (1.02 - f) ** 0.68,
        dy = 0.34 * f - 0.24 + rand() * 0.25;
      const dx = cos(a) * l,
        dz = sin(a) * l;
      log.add(
        X + dx * 0.5,
        y + dy * l * 0.5,
        z + dz * 0.5,
        0.013 + l * 0.012,
        l,
        0.013 + l * 0.012,
        '#aba399',
        0,
        -a,
        -PI / 2 + dy,
      );
      for (let k = 0; k < 13; k++) {
        const t = 0.13 + 0.86 * rand(),
          s = (0.19 + 0.033 * h + l * 0.35) * (0.53 + rand() * 0.62);
        const tint = new T.Color(0xd7ecd3).multiplyScalar(0.4 + 0.62 * t + 0.51 * f);
        twigs.add(
          X + dx * t,
          y + dy * l * t,
          z + dz * t,
          s,
          s,
          1,
          tint,
          rand() * 2 - 1,
          -a + (k % 2 ? 1 : -1) * rand(),
          -PI / 2 + dy + rand() * 0.62 - 0.29,
        );
      }
    }
  }
  // Low willow thickets and sedge on the undercut banks.
  for (let j = 0; j < 180; j++) {
    const z = 4 - rand() * 63,
      { x, w, bar } = channel(z);
    const side = j % 2 ? 1 : -1;
    const X = treeline(z, side) + side * (0.92 + rand() ** 1.8 * 2.7);
    const size = 0.24 + rand() ** 2 * 1.13;
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4,
        l = size * (0.46 + rand() * 0.55),
        dx = l * 0.57 * cos(a),
        dz = l * 0.57 * sin(a);
      log.add(X + dx * 0.5, 0.12 + l * 0.44, z + dz * 0.5, 0.012, l * 1.12, 0.012, '#aa9c82', 0, -a, -0.56);
      for (let k = 0; k < 21; k++) {
        const f = 0.39 + rand() * 0.76,
          green = 0.4 + rand() * 0.57 + f * 0.48;
        const c = new T.Color(0x728b3f).multiplyScalar(green);
        leaves.add(
          X + f * dx + rand() * 0.34 - 0.17,
          0.11 + l * f,
          z + dz * f + rand() * 0.34 - 0.17,
          0.103,
          0.012,
          0.041,
          c,
          rand() * 0.4,
          rand() * 6,
          rand() * 1.4 - 0.7,
        );
      }
      grass.add(X + 0.63 * dx, 0.1, z + dz, 0.54, 0.41 + rand() * 0.43, 0.56, '#849444', 0, a);
    }
  }
  // Broken cross-stream gravel shelves in the forest reach.
  for (let j = 0; j < 165; j++) {
    const z = -17 - rand() * 17,
      { x } = channel(z);
    const size = 0.058 + 0.165 * rand() ** 2;
    const X = x + 5 * (rand() - 0.5);
    rocks.add(
      X,
      groundAt(X, z) - size * 0.29,
      z,
      size * 1.6,
      size * 0.82,
      size,
      new T.Color(0x9b9794).multiplyScalar(0.52 + rand() * 0.9),
      0.08,
      rand() * PI,
    );
  }
  for (const [x, z, r] of riffles) {
    rocks.add(x, -0.066, z, r * 1.25, r * (0.58 + noise(x, z) * 0.36), r, 0xa19f9c, 0.19, x * 15, 0.12);
  }
  for (const [x, z, r] of boulders) {
    rocks.add(x, -0.055, z, 1.14 * r, 0.73 * r, r, '#bbbbb7', 0.11, x * 3, 0.17);
    for (let i = 0; i < 4; i++) {
      const a = 2.4 * i,
        z1 = z + 0.84 * r * sin(a),
        x1 = x + 0.97 * r * cos(a);
      rocks.add(x1, -0.061, z1, r * 0.33, r * 0.27, r * 0.43, '#989b92', 0.2, a, 0.09);
    }
  }
  // Break the parallel shorelines with clumps of sedge, low cobbles and
  // fallen branches. Keep both narrow footpaths continuously open.
  for (let j = 0; j < 205; j++) {
    const z = 6 - 49 * rand(),
      side = j % 2 ? 1 : -1,
      { x, w, bar, woods } = channel(z);
    const edge = side * (w + bankOffset(z, side) + 0.27 + rand() * 0.36);
    const thick = 0.11 + rand() ** 1.23 * 0.41;
    for (let k = 0; k < 4; k++) {
      const px = x + edge + rand() * 0.44 - 0.22,
        pz = z + rand() - 0.5,
        y = groundAt(px, pz);
      if (y < -0.025) continue;
      const r = thick * (0.58 + rand() * 0.61);
      if (rand() > 0.55 + woods * 0.23) {
        const green = rand() < 0.63 ? 0x92a64b : 0xb2b662;
        grass.add(px, y - 0.029, pz, r * 1.26, r, r * 1.37, green, 0, rand() * 6);
      } else {
        const h = r * (0.27 + rand() * 0.41);
        rocks.add(
          px,
          y - 0.058,
          pz,
          r * 0.94,
          h,
          r * 0.83,
          new T.Color(0xbebcb3).multiplyScalar(0.67 + rand() * 1.38 + bar),
          0.13,
          rand() * 6,
          0.17,
        );
      }
    }
  }
  for (let i = 0; i < 11; i++) {
    const z = -16 - i * 1.73,
      { x, w } = channel(z),
      side = i % 2 ? 1 : -1;
    for (let j = 0; j < 11; j++) {
      const px = x + side * (w - 0.36 + rand() * 1.31),
        pz = z + rand() * 1.47;
      const r = 0.11 + rand() ** 2 * 0.36;
      rocks.add(px, groundAt(px, pz) - 0.051, pz, r * 1.3, r * 0.79, r, '#a7a8a1', 0.31, rand() * 6, 0.14);
    }
  }
  shoreGardens(scene, grass, rocks, shade, breeze);
  const cedar = boardwalk(scene, shade, noise);
  bridges(scene, cedar, granite, noise, shade);
  undergrowth(scene, actor, shade);
  canopy(scene, actor, trees);
  foothills(scene, trees, relief, granite);
  for (const batch of [...trees, trunks, living, sticks, rocks, grass, leaves, twigs]) batch.finish();

  softenShadowEdge(scene);
  return { horizon, bed, breeze };
}
