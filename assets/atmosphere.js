import * as T from './vendor/three.module.min.js';
import { channel, groundAt } from './terrain.js?v=7';

// Water-level mist. Project each oriented 3D Gaussian's three axes into
// camera space. All wisps share one scattering colour, so alpha ordering
// between them does not change the composite.
export function atmosphere(scene, flow, riffles) {
  const time = { value: 0 };
  const geometry = new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(5.4, 5.4));
  const centers = [],
    axes = [];
  let seed = 91;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 680; i++) {
    const z = 4 - 77 * random(),
      { x, w, bar, woods } = channel(z),
      px = x + (random() - 0.5) * w * 1.86;
    if (groundAt(px, z) > -0.014) continue;
    const scale = 0.41 + random() ** 2 * 1.4;
    centers.push(px, 0.11 + random() ** 2 * 0.39, z, random() * 6.28);
    axes.push(0.58 * scale, 0.054 + random() * 0.19, scale, 0.124 * (1 - 0.47 * woods - 0.96 * bar));
  }
  // Low, elongated ribbons drift between the standing snags downstream.
  for (let i = 0; i < 105; i++) {
    const z = 3.8 + random() * 10.6;
    const reach = channel(z);
    const x = reach.x + (random() - 0.5) * 1.8 * reach.w;
    if (groundAt(x, z) > -0.05) continue;
    centers.push(x, 0.09 + random() * 0.29, z, random() * 6.28);
    axes.push(0.6 + random(), 0.076 + 0.135 * random(), 0.8 + 0.9 * random(), 0.155 * reach.backwater);
  }
  for (let i = 0; i < 42; i++) {
    const x = -17 + 8.9 * random(), z = -6.8 + 10.2 * random();
    if (groundAt(x, z) > -0.1) continue;
    centers.push(x, 0.09 + random() * 0.28, z, random() * 6.28);
    axes.push(0.7 + random(), 0.046 + 0.084 * random(), 1.06 + random(), 0.108);
  }
  // Thin groups of vapour cling to the cool inlets. Keep an open
  // central reflection on the lake and let the current pull the mist.
  for (const [a, b, count, opacity] of [
    [17, 29, 35, .058], [102, 124, 98, .065], [161, 195, 54, .064],
    [212, 226, 46, .074], [235, 273, 63, .09],
  ]) {
    for (let i = 0; i < count; i++) {
      const z = a + (b - a) * random(), { x, w, lake } = channel(z);
      const px = x + (i % 2 ? -1 : 1) * w * (.48 * lake + (.94 - .48 * lake) * random());
      if (groundAt(px, z) > -.06) continue;
      centers.push(px, .07 + .29 * random(), z, random() * 6.28);
      axes.push(.42 + random(), .049 + .17 * random(), .78 + 1.28 * random(), opacity);
    }
  }
  geometry.setAttribute('centerSeed', new T.InstancedBufferAttribute(new Float32Array(centers), 4));
  geometry.setAttribute('axes', new T.InstancedBufferAttribute(new Float32Array(axes), 4));
  geometry.instanceCount = centers.length / 4;
  const mist = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { time, river: flow.river, mapBounds: flow.mapBounds },
    vertexShader: `
      attribute vec4 centerSeed, axes;
      uniform float time; uniform sampler2D river; uniform vec4 mapBounds;
      varying vec2 offset;
      varying float density;
      vec2 projectAxis(vec3 axis,vec3 point){
        vec3 a=mat3(viewMatrix)*axis;
        return vec2(projectionMatrix[0].x,projectionMatrix[1].y)
          *(a.xy-point.xy*a.z/point.z)/(-point.z);
      }
      void main(){
        vec3 c=centerSeed.xyz;
        vec4 field=texture2D(river,(c.xz-mapBounds.xy)/mapBounds.zw);
        vec2 flow=(field.rg*255.-128.)/40.;
        vec2 dir=normalize(flow+vec2(.06,.04));
        float phase=fract(centerSeed.w+time*(.082+.034*length(flow)));
        c.xz+=(phase-.5)*flow*2.2+vec2(.19*sin(c.z*2.+time*.4),0.);
        c.y+=.058*sin(6.28*phase+centerSeed.w);
        vec3 eye=(viewMatrix*vec4(c,1.)).xyz;
        if(eye.z>-.8){gl_Position=vec4(2.,2.,2.,1.);density=0.;offset=vec2(0.);return;}
        vec2 a=projectAxis(axes.x*vec3(dir.y,0.,-dir.x),eye);
        vec2 b=projectAxis(vec3(0.,axes.y,0.),eye);
        vec2 d=projectAxis(axes.z*vec3(dir.x,0.,dir.y),eye);
        vec3 vx=vec3(a.x,b.x,d.x),vy=vec3(a.y,b.y,d.y);
        float xx=length(vx),xy=dot(vx,vy)/xx;
        float yy=sqrt(max(1.e-9,dot(vy,vy)-xy*xy));
        offset=position.xy;
        gl_Position=projectionMatrix*vec4(eye,1.);
        gl_Position.xy+=mat2(xx,xy,0.,yy)*offset*gl_Position.w;
        density=axes.w*mix(1.,.24,smoothstep(3.,18.,cameraPosition.y))*field.a*smoothstep(2.4,9.,-eye.z)*sin(phase*3.14159);
      }`,
    fragmentShader: `
      varying float density; varying vec2 offset;
      void main(){
        float r2=dot(offset,offset);
        float alpha=max(0.,exp(-.5*r2)-.026)*density;
        gl_FragColor=vec4(.84,.924,.948,alpha);
      }`,
  });
  const layers = new T.Mesh(geometry, mist);
  layers.frustumCulled = false;
  layers.renderOrder = 3;
  layers.layers.set(1);
  scene.add(layers);
  // Tiny arcs of spray launch from the upstream shoulders of the rocks.
  // Sample velocity beside the solid, where the current splits in two.
  const sources = [],
    velocity = [];
  for (const [x, z, r] of riffles) {
    for (let i = 0; i < 27; i++) {
      const a = (i % 2 ? 1 : -1) * (0.66 + random() * 1.33);
      sources.push(x + Math.sin(a) * r * 1.12, 0.018 + random() * 0.037, z - Math.cos(a) * r * 1.16);
      velocity.push(random(), 0.32 + random() ** 2 * 0.82, random() * 0.68 - 0.34, 0.58 + random() * 1.16);
    }
  }
  const splashGeometry = new T.BufferGeometry();
  splashGeometry.setAttribute('position', new T.Float32BufferAttribute(sources, 3));
  splashGeometry.setAttribute('launch', new T.Float32BufferAttribute(velocity, 4));
  const spray = new T.Points(
    splashGeometry,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { time, river: flow.river, mapBounds: flow.mapBounds },
      vertexShader: `
      attribute vec4 launch;
      uniform float time;
      uniform vec4 mapBounds;
      uniform sampler2D river;
      varying float light;
      void main(){
        vec4 f=texture2D(river,(position.xz-mapBounds.xy)/mapBounds.zw);
        vec2 current=(f.rg*255.-128.)/40.;
        float life=.24+.12*launch.w+.18*launch.x;
        float age=fract(time/life+launch.x)*life;
        vec3 p=position;
        p.xz+=age*(current*.54+vec2(launch.z,.19));
        p.y+=age*(launch.y-4.905*age);
        vec4 eye=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*eye;
        gl_PointSize=clamp(5.1*launch.w/max(.1,-eye.z),1.,3.6);
        float pulse=.5+.5*sin(time*7.+dot(position.xz,vec2(3.4,2.1)));
        light=(.29+.47*pulse)*f.a*smoothstep(.0,.05,p.y)*(1.-smoothstep(3.,13.,-eye.z));
      }`,
      fragmentShader: `
      varying float light;
      void main(){
        float mask=1.-smoothstep(.09,.5,length(gl_PointCoord-.5));
        gl_FragColor=vec4(.846,.926,.984,light*mask);
      }`,
    }),
  );
  spray.renderOrder = 2;
  scene.add(spray);
  const dustGeometry = new T.BufferGeometry(),
    p = [];
  for (let i = 0; i < 1300; i++) p.push(random() * 24 - 12, random() * 8, -random() * 68);
  for (let i = 0; i < 2290; i++) {
    const z = random() * 247;
    const { x, w } = channel(z);
    p.push(x + (random() - .5) * (2 * w + 9), .22 + random() * 6, z);
  }
  dustGeometry.setAttribute('position', new T.Float32BufferAttribute(p, 3));
  const pollen = new T.Points(
    dustGeometry,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { time },
      vertexShader: `
      uniform float time;
      varying float glow;
      void main(){
        vec3 p=position+vec3(sin(time*.47+position.y*4.),.26*cos(time*.9+position.x),cos(time*.29+position.z));
        vec4 pt=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*pt;
        gl_PointSize=clamp(16./(-pt.z),1.,4.);
        glow=(.45+.37*sin(time*2.+position.z))*(1.-smoothstep(4.,19.,-pt.z));
      }`,
      fragmentShader: `
      varying float glow;
      void main(){gl_FragColor=vec4(1.,.94,.7,glow*(1.-smoothstep(.1,.5,length(gl_PointCoord-.5))));}`,
    }),
  );
  pollen.renderOrder = 4;
  scene.add(pollen);
  return (t) => {
    time.value = t;
  };
}
