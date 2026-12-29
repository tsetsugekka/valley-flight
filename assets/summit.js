import * as T from './vendor/three.module.min.js';

// Pixel elevations along the summit and its lower shoulder. The first
// row of the mesh follows this contour so sky and cloud move independently.
const rim = [
  202, 202, 201, 199, 195, 191, 189, 186, 186, 187, 190, 190, 188, 188, 187, 184, 183, 182, 182, 184, 185, 186, 186, 187,
  187, 186, 185, 185, 183, 183, 181, 181, 181, 180, 180, 179, 178, 177, 175, 172, 171, 169, 166, 163, 159, 156, 155, 155,
  154, 152, 148, 145, 144, 143, 143, 143, 142, 142, 140, 137, 136, 133, 130, 125, 119, 109, 106, 103, 100, 103, 104, 104,
  104, 102, 101, 95, 94, 87, 85, 82, 80, 81, 81, 78, 77, 77, 76, 74, 72, 68, 63, 62, 53, 47, 46, 43,
  40, 36, 35, 32, 33, 33, 33, 33, 30, 30, 27, 27, 25, 25, 27, 27, 26, 25, 27, 29, 30, 32, 32, 32,
  31, 29, 32, 33, 33, 32, 31, 29, 30, 32, 32, 32, 30, 29, 27, 28, 30, 29, 28, 27, 26, 27, 28, 27,
  25, 25, 23, 20, 21, 21, 21, 19, 20, 21, 23, 25, 25, 25, 24, 22, 25, 27, 29, 29, 26, 27, 29, 31,
  33, 35, 38, 39, 38, 42, 46, 48, 48, 47, 50, 53, 56, 59, 63, 65, 65, 68, 70, 74, 77, 81, 86, 91,
  95, 96, 99, 101, 102, 105, 107, 111, 117, 119, 122, 127, 130, 133, 136, 137, 138, 142, 149, 153, 155, 157, 160, 162,
  163, 165, 165, 166, 168, 168, 167, 169, 171, 174, 177, 179, 179, 181, 183, 184, 184, 185, 186, 186, 187, 188, 187, 187,
  187, 185, 185, 183, 183, 181, 178, 176, 171, 168, 165, 166, 166, 167, 167, 165, 163, 161, 159, 152, 146, 144, 142, 141,
  145, 146, 148, 148, 145, 143, 144, 143, 144, 144, 144, 141, 138, 136, 134, 135, 136, 139, 140, 144, 147, 147, 147, 150,
  154, 155, 157, 162, 164, 168, 171, 174, 177, 179, 179, 181, 183, 183, 185, 186, 187, 189, 189, 188, 191, 192, 193, 196,
  199, 201, 205, 208, 211, 213, 216, 217, 220, 222, 223, 223, 226, 227, 228, 229, 229, 231, 233, 234, 233, 235, 236, 236,
  236, 237, 239, 240, 240, 242, 242, 242, 242, 241, 239, 237, 236, 235, 233, 234, 235, 236, 237, 237, 236, 236, 235, 234,
  232, 231, 231, 229, 229, 229, 229, 227, 228, 229, 231, 231, 232, 235, 237, 240, 244, 246, 250, 253, 254, 256, 257, 258,
  259, 257, 259, 258, 254, 253, 255, 255, 254, 257, 258, 261, 266, 266, 269, 271, 271,
];

export function summit(range, noise, granite, grain, map) {
  const cols = 720, rows = 35;
  const slope = new T.PlaneGeometry(1, 1, cols, rows);
  const { position, uv } = slope.attributes;
  // The moraine at the foot of the wall advances into the valley. Each
  // descending spur diverges from the central scree run as it approaches.
  for (let i = 0; i <= cols; i++) {
    const s = (i - 160) / (rim.length - 1);
    const u = Math.min(Math.abs(s), 2 - s);
    const shoulder = Math.max(0, -s, s - 1);
    const y0 = rim[Math.round(u * (rim.length - 1))];
    for (let r = 0; r <= rows; r++) {
      const t = (r / rows) ** 1.42, k = r * (cols + 1) + i;
      const v = (y0 + (793 - y0) * t) / 793;
      const x = (s - .433) * 157;
      const y = 46.3 - 65 * v - 106 * shoulder * (1 - t);
      const wedge = (centre, width) => Math.exp(-(((u - centre) / width) ** 2));
      const crags = 1 - Math.abs(2 * noise(39 * u - 4 * v, 6 * v) - 1);
      const spurs = 8 * wedge(.29 - .198 * v, .058) + 11 * wedge(.41 - .14 * v, .047)
        + 7 * wedge(.43 + .12 * v, .076) + 9 * wedge(.7 + .23 * v, .099);
      const depth = 145 + 2.83 * crags - v * (37 + 20 * v)
        + 5.6 * noise(14 * u - 3 * v, v * 2.36) - spurs * (.31 + .81 * v);
      const scale = depth / 145;
      position.setXYZ(k, -x * scale, y * scale, depth);
      uv.setXY(k, u, 1 - v);
    }
  }
  const rock = new T.ShaderMaterial({
    uniforms: { granite: { value: granite }, grain: { value: grain }, rock: { value: map } },
    vertexShader: `
      varying vec2 slope;
      varying vec3 site;
      void main(){
        slope=uv;
        site=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 slope;
      varying vec3 site;
      uniform sampler2D granite, grain, rock;
      void main(){
        vec2 stone=slope*vec2(1983.,793.);
        // Fine fissures run down the large fractures. An orthogonal band
        // and the source albedo keep the face legible at long focal lengths.
        vec2 st=stone*vec2(.00093,.00031);
        st.x-=st.y*clamp((slope.x-.44)*2.3,-.69,.72);
        float split=texture2D(grain,st).r-.5;
        float chip=dot(texture2D(granite,stone*.009+split*.012).rgb,vec3(.3,.58,.12))-.17;
        vec3 wall=texture2D(rock,slope+vec2(chip*.00069,0.)).rgb;
        vec3 lush=vec3(.84,1.01,1.08);
        wall*=mix(lush,vec3(.91,.94,1.03),smoothstep(.56,.85,slope.y));
        float relief=clamp(.37*split+1.52*chip,-.33,.44);
        wall*=.88+relief;
        float high=smoothstep(8.,46.,site.y);
        vec3 haze=mix(vec3(.281,.419,.51),vec3(.23,.37,.55),high);
        gl_FragColor=vec4(mix(wall,haze,.66-.43*high),1.);
        #include <colorspace_fragment>
      }`,
  });
  const mountain = new T.Mesh(slope, rock);
  mountain.renderOrder = 5;
  range.add(mountain);
}
