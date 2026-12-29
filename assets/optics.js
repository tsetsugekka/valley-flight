import * as T from './vendor/three.module.min.js';
import { bedUV } from './terrain.js?v=7';

// The opaque scene, including fish and river stones, is rendered once.
// Reconstruct its metric depth for contact shading and the underwater light path.
export function optics(renderer, sun, uniforms, surface, waterShading) {
  const gl = renderer.getContext();
  const hdr = renderer.extensions.has('EXT_color_buffer_float');
  const format = hdr ? gl.RGBA16F : gl.SRGB8_ALPHA8;
  const levels = gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES);
  const samples = levels.find((count) => count <= 4) || 0;
  const buffer = new T.WebGLRenderTarget(1, 1, {
    depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
    type: hdr ? T.HalfFloatType : T.UnsignedByteType,
    colorSpace: hdr ? T.LinearSRGBColorSpace : T.SRGBColorSpace,
    samples,
  });
  const size = new T.Vector2();
  const cone = new T.Vector2();
  const overlay = new T.Scene();
  const screen = new T.BufferGeometry();
  screen.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const vertexShader = `
    varying vec2 st;
    void main(){
      st=position.xy*.5+.5;
      gl_Position=vec4(position.xy,0.,1.);
    }`;
  const planes = new T.Vector2();
  // Integrate light through damp air against the same packed sun depth
  // map that shadows the trees. Stop the ray at the nearest visible surface.
  const air = new T.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const shafts = new T.Scene();
  const lighting = new T.ShaderMaterial({
    uniforms: {
      sunZ: { value: null },
      worldToSun: { value: sun.shadow.matrix },
      sceneZ: { value: buffer.depthTexture },
      cone: { value: cone },
      planes: { value: planes },
    },
    vertexShader,
    depthTest: false,
    depthWrite: false,
    fragmentShader: `
      #include <packing>
      uniform sampler2D sunZ, sceneZ;
      uniform mat4 worldToSun;
      uniform vec2 cone,planes;
      varying vec2 st;
      void main(){
        vec3 view=vec3((st*2.-1.)*cone,-1.)*mat3(viewMatrix);
        float z=texture2D(sceneZ,st).r;
        float distanceToHit=planes.x*planes.y/(planes.y*(1.-z)+planes.x*z);
        distanceToHit=min(distanceToHit,cameraPosition.y/max(.0001,-view.y));
        float l=min(19.,distanceToHit);
        vec3 start=(worldToSun*vec4(cameraPosition,1.)).xyz;
        vec3 delta=(worldToSun*vec4(view,0.)).xyz*l;
        float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
        float total=0.;
        for(int i=0;i<30;i++){
          float t=(float(i)+jitter)/30.;
          vec3 s=start+delta*t;
          float r=max(abs(s.x-.5),abs(s.y-.5));
          float lit=step(s.z,unpackRGBAToDepth(texture2D(sunZ,s.xy)));
          float h=cameraPosition.y+view.y*l*t;
          total+=lit*(1.-smoothstep(.31,.49,r))*(1.-smoothstep(1.,7.5,h));
        }
        gl_FragColor=vec4(total*l/(19.*30.),l/19.,0.,1.);
      }`,
  });
  const volume = new T.Mesh(screen, lighting);
  volume.frustumCulled = false;
  shafts.add(volume);
  const pass = new T.ShaderMaterial({
    uniforms: {
      ...uniforms,
      sunZ: lighting.uniforms.sunZ,
      worldToSun: lighting.uniforms.worldToSun,
      sceneColor: { value: buffer.texture },
      sceneZ: { value: buffer.depthTexture },
      cone: { value: cone },
      pixels: { value: size },
      planes: { value: planes },
      air: { value: air.texture },
    },
    depthFunc: T.AlwaysDepth,
    vertexShader,
    fragmentShader:
      `
      varying vec2 st;
      #include <packing>
      uniform sampler2D sceneColor,sceneZ,air,sunZ;
      uniform mat4 worldToSun;
      uniform vec2 planes,cone,pixels;
      float eyeZ(float d){return planes.x*planes.y/(planes.y*(1.-d)+planes.x*d);}
      vec3 look(vec2 uv){return vec3((uv*2.-1.)*cone,-1.);}
      float occlusion(float z,vec3 hit){
        // Sample the hemisphere above the local surface. Restrict the
        // radius in world units so distant crowns do not darken the sky.
        vec3 n=cross(dFdx(hit),dFdy(hit));
        n*=inversesqrt(max(dot(n,n),1e-17));
        if(z>34.)return 1.;
        vec2 r=clamp(.17*pixels.y/(cone.y*z),4.,49.)/pixels;
        vec2 dir=vec2(.83147,.55557);
        float ao=0.;
        for(int i=0;i<10;i++){
          vec2 uv=st+r*dir*(.09+.097*float(i));
          float other=eyeZ(texture2D(sceneZ,uv).r);
          vec3 diff=look(uv)*other-hit;
          float l2=dot(diff,diff);
          float up=max(0.,(dot(diff,n)-.003-z*.00044)*inversesqrt(l2+.00001)-.078);
          ao+=up*max(0.,1.-l2*3.5);
          dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
        }
        return max(.39,1.-.154*ao*(1.-smoothstep(15.,34.,z)));
      }
      ` +
      surface +
      waterShading +
      `
      void main(){
        float d=texture2D(sceneZ,st).r;
        float z=eyeZ(d);
        vec3 ray=look(st);
        vec3 world=ray*mat3(viewMatrix);
        vec3 col=texture2D(sceneColor,st).rgb;
        float ao=occlusion(z,ray*z);
        col*=ao;
        if(z<103.)col*=mix(sunshine(cameraPosition+world*z),1.,smoothstep(44.,103.,z));
        float waterZ=surfaceDepth(world);
        if(waterZ<z && waterZ<105.){
          vec3 p=cameraPosition+world*waterZ;
          vec2 bedCoord=bedUV(p.xz);
          if(max(abs(bedCoord.x-.5),abs(bedCoord.y-.5)) < .499){
            col=waterColor(col,ao,p,world,z,waterZ);
            z=waterZ;
            d=(planes.y-planes.x*planes.y/z)/(planes.y-planes.x);
          }
        }
        // The near forest absorbs skylight. Only a small fraction of
        // the cool scattered light reaches the lens at low altitude.
        vec3 point=cameraPosition+world*z;
        float mist=(1.-smoothstep(0.,7.5,point.y))*smoothstep(4.,43.,z);
        mist*=1.-smoothstep(10.,24.,cameraPosition.y);
        col=mix(col,vec3(.56,.694,.81),mist*mix(.032,.012,smoothstep(26.,49.,-cameraPosition.z)));
        vec2 blur=vec2(2.8)/pixels;
        vec2 shaft=texture2D(air,st).rg*.32;
        shaft+=.17*(texture2D(air,st+blur).rg+texture2D(air,st-blur).rg+
                    texture2D(air,st+vec2(blur.x,-blur.y)).rg+texture2D(air,st+vec2(-blur.x,blur.y)).rg);
        float scattering=shaft.r*min(1.,z/(.1+shaft.g*19.));
        float humid=1.-smoothstep(27.,48.,-cameraPosition.z);
        col+=vec3(.113,.113,.1)*scattering*mix(.054,.46,humid);
        float l=dot(col,vec3(.241,.677,.082));
        float foliage=smoothstep(.0,.072,col.g-col.r)*smoothstep(.0,.07,col.g-col.b);
        col=mix(col,vec3(l),.038+.080*foliage);
        col*=vec3(1.025,1.014,1.02)*mix(.592,1.26,smoothstep(.005,.175,l));
        col+=vec3(.0008,.0014,.0029);
        // Soft highlight compression leaves a sun glint brighter than white gravel.
        vec3 excess=max(vec3(0.),col-.57);
        col=min(col,vec3(.57))+excess/(1.+excess/.445);
        gl_FragDepth=d;
        gl_FragColor=vec4(col,fishAlpha);
        #include <colorspace_fragment>
      }`,
  });
  const composite = new T.Mesh(screen, pass);
  composite.frustumCulled = false;
  overlay.add(composite);
  function present(scene, camera, output) {
    if (output) size.set(output.width, output.height);
    else renderer.getDrawingBufferSize(size);
    // Reuse the scene attachments. Large prints already supersample the
    // viewfinder. Do not allocate a second, multisampled HDR scene for them.
    buffer.samples = size.x * size.y > 2200000 ? 0 : samples;
    if (buffer.width !== size.x || buffer.height !== size.y) buffer.setSize(size.x, size.y);
    const projection = camera.projectionMatrix.elements;
    cone.set(1 / projection[0], 1 / projection[5]);
    planes.set(camera.near, camera.far);
    air.setSize(Math.ceil(size.x / 3), Math.ceil(size.y / 3));
    renderer.setRenderTarget(buffer);
    renderer.render(scene, camera);
    lighting.uniforms.sunZ.value = sun.shadow.map.texture;
    renderer.setRenderTarget(air);
    renderer.render(shafts, camera);
    renderer.setRenderTarget(output);
    renderer.render(overlay, camera);
  }
  // Sample the displayed surface, including the water over the opaque bed.
  // The camera may move before the GPU replies, so keep the original ray.
  const pixel = new T.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const pointer = new T.Vector2();
  const probe = new T.Mesh(screen, new T.ShaderMaterial({
    vertexShader,
    uniforms: { ...pass.uniforms, pointer: { value: pointer } },
    fragmentShader: `
      uniform sampler2D sceneZ;
      uniform vec2 pointer,planes,cone;
      ${surface}
      void main(){
        vec3 dir=vec3((pointer*2.-1.)*cone,-1.)*mat3(viewMatrix);
        float d=texture2D(sceneZ,pointer).r;
        float z=planes.x*planes.y/(planes.y*(1.-d)+planes.x*d);
        float depth=floor(min(127.,min(z,surfaceDepth(dir)))*512.+.5);
        gl_FragColor=vec4(floor(depth/256.),mod(depth,256.),0.,255.)/255.;
      }`,
  }));
  probe.frustumCulled = false;
  async function pick(camera, u, v) {
    pointer.set((Math.floor(u * size.x) + 0.5) / size.x, (Math.floor(v * size.y) + 0.5) / size.y);
    const origin = camera.position.clone();
    const ray = new T.Vector3((2 * pointer.x - 1) * cone.x, (2 * pointer.y - 1) * cone.y, -1)
      .applyQuaternion(camera.quaternion);
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(pixel);
    renderer.render(probe, camera);
    const bytes = new Uint8Array(4);
    const read = renderer.readRenderTargetPixelsAsync(pixel, 0, 0, 1, 1, bytes);
    // The shutter may read a different target before this fence resolves.
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    renderer.setRenderTarget(previous);
    await read;
    const z = (bytes[0] * 256 + bytes[1]) / 512;
    return z > 0 && z < 105 ? origin.addScaledVector(ray, z) : null;
  }
  // On shutter release only, reconstruct the foremost hit at each sample.
  // The same lens, resolved depth and crop as the print exclude hidden scenery.
  const samplesTarget = new T.WebGLRenderTarget(128, 96, { depthBuffer: false });
  const survey = new T.Mesh(
    screen,
    new T.ShaderMaterial({
      vertexShader,
      uniforms: {
        photo: { value: null },
        surfaces: { value: buffer.texture },
        planes: { value: planes },
        cone: { value: cone },
        sceneZ: { value: buffer.depthTexture },
      },
      fragmentShader: `
      varying vec2 st;
      uniform sampler2D sceneZ,photo,surfaces;
      uniform vec2 planes,cone;
      ${bedUV}
      void main(){
        vec2 uv=st;
        float depth=texture2D(sceneZ,uv).r;
        float z=planes.x*planes.y/(planes.y*(1.-depth)+planes.x*depth);
        vec3 ray=vec3((2.*uv-1.)*cone,-1.)*mat3(viewMatrix);
        vec3 hit=cameraPosition+z*ray;
        float type=depth>=.999999 ? 1. : (z>119. ? 2. : 3.);
        if(type!=1. && ray.z>.56 && hit.z-cameraPosition.z>102. && hit.y>16.) type=7.;
        // The flock marks its visible feathers in the opaque pass. Water
        // reflections, silhouettes behind tree trunks and wakes never count.
        if(hit.z>225. && hit.y>=.0 && hit.y<.36 && abs(texture2D(surfaces,uv).a-.56)<.015)type=0.;
        if(hit.y<0. && ray.y<0.){
          float d=-cameraPosition.y/ray.y;
          vec3 q=cameraPosition+d*ray;
          vec2 edge=abs(bedUV(q.xz)-.5);
          if(max(edge.x,edge.y)<.499 && d<105.){
            hit=q;
            float mark=texture2D(photo,uv).a;
            type=mark<.33 ? 5. : (mark<.83 ? 6. : 4.);
          }
        }
        // Keep the original longitudinal precision over the full route.
        // Three bits identify the surface, five hold the high bits of Z.
        float station=max(0.,floor((hit.z+114.)*1.6+.5));
        gl_FragColor=vec4(type+8.*floor(station/256.),128.+hit.x*4.,hit.y*8.,mod(station,256.))/255.;
      }`,
    }),
  );
  survey.frustumCulled = false;
  const hits = new Uint8Array(samplesTarget.width * samplesTarget.height * 4);
  function subjects(camera, output) {
    survey.material.uniforms.photo.value = output.texture;
    renderer.setRenderTarget(samplesTarget);
    renderer.render(survey, camera);
    renderer.readRenderTargetPixels(samplesTarget, 0, 0, samplesTarget.width, samplesTarget.height, hits);
    survey.material.uniforms.photo.value = null;
    renderer.setRenderTarget(null);
    return { hits, columns: samplesTarget.width };
  }
  return { overlay, present, subjects, pick };
}
