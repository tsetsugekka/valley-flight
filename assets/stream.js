import * as T from './vendor/three.module.min.js';
import { optics } from './optics.js?v=6';
import { bedUV, groundAt } from './terrain.js?v=7';
import { riverMap, localFlow } from './flow.js?v=7';

// Independent swell and capillary waves. Store both slopes of each
// periodic height field so the normals filter smoothly into the distance.
function waveSlopes() {
  const n = 256,
    data = new Uint8Array(n * n * 4);
  const sums = new Float32Array(data.length);
  for (let i = 0; i < 56; i++) {
    const k = (2 * Math.PI) / n;
    const a = i * 2.39996;
    const l = 4 + ((i * 17) % 25);
    const u = Math.round(l * Math.cos(a)),
      v = Math.round(l * Math.sin(a));
    const band = i % 2 ? 2 : 0;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const h = Math.sin(k * (x * u + y * v) + a * 4.14) / l;
        const j = (x + y * n) * 4 + band;
        sums[j] += u * h;
        sums[j + 1] += v * h;
      }
    }
  }
  for (let i = 0; i < sums.length; i++) data[i] = Math.round(T.MathUtils.clamp(128 + sums[i] * 16, 0, 255));
  const waves = new T.DataTexture(data, n, n);
  waves.wrapS = waves.wrapT = T.RepeatWrapping;
  waves.magFilter = T.LinearFilter;
  waves.generateMipmaps = true;
  waves.minFilter = T.LinearMipmapLinearFilter;
  waves.needsUpdate = true;
  return waves;
}

export function stream(scene, renderer, bed, obstacles, sun) {
  const field = riverMap(obstacles);
  const fluid = localFlow(field);
  function map(data, w, h) {
    const tex = new T.DataTexture(data, w, h);
    tex.magFilter = tex.minFilter = T.LinearFilter;
    tex.needsUpdate = true;
    return tex;
  }
  const patch = map(fluid.data, fluid.n, fluid.n);
  const mirror = new T.PerspectiveCamera();
  const cut = new T.Plane(),
    clip = new T.Vector4(),
    corner = new T.Vector4();
  const surfaceNormal = new T.Vector3(0, 1, 0);
  // Reserve a border beyond the main lens for rays perturbed by ripples.
  // Bright cloud reflections retain their radiance until compositing.
  const mirrorScale = 0.79;
  const hdr = renderer.extensions.has('EXT_color_buffer_float');
  const reflection = new T.WebGLRenderTarget(1, 1, {
    type: hdr ? T.HalfFloatType : T.UnsignedByteType,
    colorSpace: hdr ? T.LinearSRGBColorSpace : T.SRGBColorSpace,
  });
  const rings = Array.from({ length: 12 }, () => new T.Vector4(0, 0, -10, 0));
  let next = 0,
    time = 0;
  function ripple(x, z, size = 1, dx = 0, dz = 0) {
    rings[next++ % rings.length].set(x, z, time, size);
    fluid.impact(x, z, Math.abs(size), dx, dz);
  }
  const noise = new T.DataTexture(
    Uint8Array.from({ length: 256 * 256 * 4 }, () => Math.random() * 256),
    256,
    256,
  );
  noise.wrapS = noise.wrapT = T.RepeatWrapping;
  noise.magFilter = T.LinearFilter;
  noise.generateMipmaps = true;
  noise.minFilter = T.LinearMipmapLinearFilter;
  noise.needsUpdate = true;
  const uniforms = {
    polarizer: { value: 0 },
    bed: { value: bed },
    river: { value: map(field.data, field.width, field.height) },
    patchMap: { value: patch },
    patchBounds: { value: new T.Vector3(0, 0, fluid.span) },
    mapBounds: {
      value: new T.Vector4(field.left, field.bottom, field.width * field.cell, field.height * field.cell),
    },
    craft: { value: new T.Vector3() },
    pressure: { value: 0 },
    motion: { value: new T.Vector2() },
    t: { value: 0 },
    ripples: { value: rings },
    paddlers: { value: Array.from({ length: 4 }, () => new T.Vector4(0, 0, 0, 1)) },
    sky: { value: reflection.texture },
    mirrorScale: { value: mirrorScale },
    field: { value: noise },
    waves: { value: waveSlopes() },
  };
  const { overlay, present, subjects, pick } = optics(
    renderer,
    sun,
    uniforms,
    `
      uniform sampler2D sky,field,bed,river,patchMap,waves;
      uniform vec3 patchBounds;uniform vec4 mapBounds;
      uniform vec3 craft; uniform vec2 motion;
      uniform float polarizer, t, pressure, mirrorScale; uniform vec4 ripples[12], paddlers[4];
      ${bedUV}
      vec2 n(vec2 q){return texture2D(field,q/256.).rg-.5;}
      // Project the same drifting cloud shadow along the sun direction
      // onto the crowns, the bank and the submerged gravel.
      float sunshine(vec3 p){
        vec2 q=(p.xz+p.y*vec2(.458,.583)-t*vec2(.91,.31))*.081;
        float shade=n(q).x+.31*n(2.6*q).y+.16*n(5.1*q).x;
        return 1.036-.29*smoothstep(.017,.376,shade);
      }
      // Elevate the water sheet at the shoulders of a rock. Solve the
      // ray's intersection a second time at the displaced point, fading
      // grazing angles before they can fold across a distant bank.
      float crestHeight(vec2 q) {
        vec4 f = texture2D(river, (q - mapBounds.xy) / mapBounds.zw);
        vec2 drift = (255. * f.rg - 128.) / 40.;
        vec2 swell = n(q*vec2(5.8,9.2)-vec2(.34,6.1)*t);
        float shortWave = n(q*vec2(17.,23.)-vec2(2.1,17.1)*t+.81*swell).r;
        return f.a*((.011+.066*f.b)*swell.y+.009*shortWave+
             f.b*(.058+.032*shortWave)+.003*length(drift));
      }
      float surfaceDepth(vec3 dir){
        float slope = max(.00001,-dir.y);
        float plane = cameraPosition.y/slope;
        float factor = smoothstep(.052,.32,slope)*(1.-smoothstep(9.,23.,plane))/slope;
        if (factor < .002) return plane;
        float offset = crestHeight(cameraPosition.xz+dir.xz*plane)*factor;
        float h = crestHeight(cameraPosition.xz+dir.xz*(plane-offset));
        return plane-mix(offset,h*factor,.63);
      }
    `,
    `
      float fishAlpha=1.;
      vec3 waterColor(vec3 bottom,float ao,vec3 p,vec3 ray,float z,float waterZ){
        vec3 view=-normalize(ray);
        vec2 uv=.5+vec2(1.,-1.)*(st-.5)*mirrorScale;
        vec2 q=p.xz;
        float d=length(q-cameraPosition.xz);
        vec4 floorData=texture2D(bed,bedUV(q));
        float depth=max(0.,floorData.r-.5);
        float openRiver=smoothstep(28.,46.,p.z)*(1.-smoothstep(91.,110.,p.z))
            +.48*smoothstep(122.,139.,p.z)*(1.-smoothstep(148.,162.,p.z));
        float bend=smoothstep(33.,49.,-p.z)+openRiver;
        float lake=smoothstep(212.,234.,p.z);
        float marsh=smoothstep(152.,167.,p.z)*(1.-smoothstep(192.,206.,p.z));
        float riffle=floorData.b;
        vec4 fieldData=texture2D(river,(q-mapBounds.xy)/mapBounds.zw);
        vec2 local=(q-patchBounds.xy)/patchBounds.z;
        vec4 sampleFlow=texture2D(patchMap,clamp(local,.001,.999));
        float edgeZone=max(abs(local.x-.5),abs(local.y-.5));
        float influence=(1.-smoothstep(.31,.46,edgeZone))*sampleFlow.a;
        vec2 baseVelocity=(255.*fieldData.rg-128.)/40.;
        vec2 actualVelocity=(255.*sampleFlow.rg-128.)/40.;
        vec2 current=mix(baseVelocity,actualVelocity,.82*influence)*fieldData.a;
        float speed=length(current);
        float turbulence=fieldData.b;
        float trail=sampleFlow.b*influence;
        // Advect surface details through two overlapping cycles. The short
        // phases keep strong velocity gradients near boulders from stretching.
        vec2 flow=-current*mod(t,1.28);
        vec2 other=-current*mod(t+.64,1.28);
        float blend=abs(2.*fract(t/1.28)-1.);
        vec2 a=mix(n((q+flow)*vec2(1.6,3.1)),n((q+other)*vec2(1.6,3.1)),blend);
        vec2 b=mix(n((q+flow*.72)*vec2(5.,11.)+a*.65),n((q+other*.72)*vec2(5.,11.)+a*.65),blend);
        vec2 c=n(q*vec2(12.,27.)-vec2(.4,18.)*t+b);
        vec2 fine=n(q*vec2(39.,71.)+1.23*a+.44*b-vec2(1.7,15.2)*t);
        vec2 micro=n(q*vec2(116.,197.)+3.7*fine-vec2(.43,29.)*t);
        // Resolve small waves by their apparent size. At 4x the far bend
        // spans as many pixels as water a quarter of the distance away.
        float lensScale=min(1.,2.05*cone.y);
        float detail=1.-smoothstep(7.,21.,length(cameraPosition-p)*lensScale);
        vec2 slope1=mix(texture2D(waves,(q+flow*.65)*vec2(.246,.47)+.013*a).rg,
                        texture2D(waves,(q+other*.65)*vec2(.246,.47)+.013*a).rg,blend)-.502;
        vec2 slope2=texture2D(waves,q*vec2(.79,1.52)-vec2(.041,.58)*t+.04*slope1+.015*b).ba-.502;
        vec2 midWave=n(q*vec2(2.66,6.43)-vec2(.29,4.1)*t);
        vec2 v=(slope1*.94+slope2*(.54+.33*detail)+a*.23+b*.19+c*.16+.145*detail*fine+.085*midWave)*min(1.,22./max(d*lensScale,.02));
        float crest=n(q*vec2(.86,1.45)+.18*a).x;
        float rapids=riffle*smoothstep(.01,.31,crest)*smoothstep(-.16,.38,a.x+b.y+c.x*.79);
        float churn=smoothstep(-.25,.54,b.x+c.y+.33*a.y);
        float broken=riffle*smoothstep(.1,.66,turbulence)*smoothstep(.0,.076,depth);
        float foam=rapids*.39+(.34+.78*churn)*(turbulence*.72+trail*.32)+broken*(.55+.42*churn);
        v+=churn*(turbulence+.74*trail)*vec2(c.x+b.y,c.y-b.x);
        v*=.62+.52*speed+.57*riffle+.39*bend+.86*rapids;
        v+=detail*(.06+riffle*.13+foam*.91)*(micro+.32*fine);
        vec2 wake=vec2(0.);
        float focus=0.;
        for(int i=0;i<12;i++){
          vec4 r=ripples[i];
          float age=t-r.z;
          float life=r.w<0. ? 2.95 : 1.43;
          if(age>life)continue;
          vec2 delta=q-r.xy-current*age*.26;
          float dist=length(delta);
          if(dist>3.)continue;
          if(r.w<0.){
            float offset=dist-.4-age*.79+.047*a.x+.015*c.y+.034*dot(b,delta);
            float envelope=(-r.w)*(1.-age/life)*exp(-6.8*abs(offset));
            float phase=35.*offset-1.35*age;
            wake+=envelope*sin(phase)*(delta/(.02+dist)+.35*b);
            // The derivative of the wave slope focuses transmitted
            // light on the gravel, even when viewed straight down.
            focus+=envelope*cos(phase);
            continue;
          }
          float radius=age*(.76+r.w*.41)+.048;
          float w=dist-radius+(.048*a.x+.061*b.y+.029*c.x)*(1.+age);
          float wave=exp(-26.*abs(w))*max(0.,1.-age/1.43)*r.w;
          v+=wave*(delta/(dist+.04)+.66*c);
          foam+=wave*.22*smoothstep(-.37,.31,a.x+b.y);
        }
        // A shallow radial wave packet spreads below the four rotors.
        vec2 rel=q-craft.xz;
        if(dot(rel,rel)<9. && pressure>.001){
          float radial=length(rel+.052*motion);
          float r=radial+.089*a.x+.071*b.y+.035*c.y;
          float front=(1.-smoothstep(.44,1.27,r))*smoothstep(.13,.41,r)*pressure;
          vec2 radialDir=rel/(.09+radial);
          float wave=sin(42.*r-t*16.+1.8*b.x+1.2*c.y);
          v+=front*((.29*wave+.14)*radialDir+.84*b+1.26*c);
          foam+=front*(.014+.18*smoothstep(.24,.69,b.x+c.y))*(.56+.44*wave);
        }

        vec3 face=cross(dFdx(p),dFdy(p));
        vec2 roll=clamp(face.xz/max(.0001,abs(face.y))*sign(face.y),vec2(-.31),vec2(.31));
        float pool=(1.-smoothstep(10.,19.,-q.y))*(1.-smoothstep(12.,24.,q.y))+.93*marsh+lake;
        float still=pool*smoothstep(7.6,11.4,-q.x)*(1.-smoothstep(3.,7.,q.y))+.88*marsh+lake;
        float calm=1.-pool*(.735+.14*still)*(1.-clamp(2.5*turbulence+trail,0.,1.));
        calm*=1.-.61*lake*(1.-min(1.,trail*2.+turbulence));
        vec3 normal=normalize(vec3(calm*(.335*v.x+.62*roll.x),1.,calm*(.37*v.y+.63*roll.y)));
        normal.xz+=wake*(.16+.095*calm);
        vec2 driftUV = q + .105*a + .08*b;
        vec2 rippleA = n(driftUV*vec2(7.1,33.8)-vec2(.5,7.2)*t);
        vec2 rippleB = n((q+.025*a+.009*c)*vec2(34.6,146.5)-vec2(2.,34.)*t);
        float shoalEdge=.55+.67*smoothstep(.08,.25,depth)+.21*speed;
        float breakup=(.009+.082*bend+.017*riffle+.008*pool)*shoalEdge*(1.-.52*still)*(1.-.72*lake);
        float streamers=sin(q.x*4.8+q.y*.8+1.5*sin(q.y*1.03)+.5*crest+.67*a.y);
        float scud=smoothstep(-.42,.54,streamers)*(.36+.39*pool+.09*bend);
        float stretch=mix(1.,.52,scud);
        normal.xz*=vec2(stretch,mix(1.,.74,scud));
        normal = normalize(normal+vec3((rippleA.x+rippleB.x*.54)*breakup,0.,(rippleA.y*.82+rippleB.y*.47)*breakup));
        // A rounded bow wave, two diverging crests and a weaker train
        // between them. Perturb the same reflected and refracted rays.
        float waterline=0.;
        if(q.y>225. && q.y<252. && d<36.){
          for(int i=0;i<4;i++){
            vec2 r=q-paddlers[i].xy;
            if(dot(r,r)>6.25)continue;
            float span=i==0?1.:.45;
            vec2 f=paddlers[i].zw, across=vec2(f.y,-f.x);
            float x=dot(r,across)/span, back=-dot(r,f)/span;
            float rim=length(vec2(x/.1,back/.207));
            waterline=max(waterline,1.-smoothstep(.91,1.86,rim));
            float range=length(vec2(x*.78,max(0.,-back+.02)*.48));
            float wave=range-.093-.30*max(0.,back)+.009*a.y;
            float envelope=exp(-abs(wave)*15.-max(0.,back)*1.17);
            float slope=sin(83.*wave+1.4*b.x+.47*sin(4.*t-back*9.));
            vec2 outward=normalize(across*x+f*(.037+max(.0,-back)*.38));
            float mid=sin(43.*back+4.*t+float(i))*smoothstep(.09,.43,back)
                *exp(-x*x*12.-abs(back)*1.43);
            normal.xz+=sqrt(span)*(outward*slope*envelope*.048+f*mid*.024);
          }
          normal=normalize(normal);
        }
        float cosine=clamp(dot(normal,view),.0,1.);
        float fresnel=.021+.975*pow(1.-cosine,4.73);
        vec3 bounce=reflect(-view,normal);
        vec3 mirrorRay=mat3(viewMatrix)*(bounce*vec3(1.,-1.,1.));
        vec2 projected=.5+mirrorScale*.5*vec2(1.,-1.)*mirrorRay.xy/(cone*max(.24,-mirrorRay.z));
        vec2 mirrorUV=uv+clamp(projected-uv,vec2(-.128),vec2(.128))*(.57+.29*pool);
        vec3 refl=texture2D(sky,clamp(mirrorUV,.002,.998)).rgb;
        // Use a short refracted ray in camera space. Never borrow colour
        // from an exposed rock or a tree in front of the surface.
        float path=min(1.62,max(0.,(z-waterZ)*length(ray)));
        // Trace to a continuous reference surface. Using a fish's own
        // silhouette as the ray length splits it into two displaced images.
        vec3 refracted=refract(-view,normal,.75188);
        float distanceInWater=min(.225,depth)/max(.6,-refracted.y);
        vec3 endPoint=look(st)*waterZ+mat3(viewMatrix)*refracted*distanceInWater;
        vec2 backUV=.5-endPoint.xy/(endPoint.z*cone*2.);
        vec2 shift=(backUV-st)*(.71*smoothstep(.07,.56,view.y));
        vec2 margin=mix(st,1.-st,step(vec2(0.),shift));
        backUV=st+shift*margin/(margin+abs(shift)*1.6+.0001);
        float here=eyeZ(texture2D(sceneZ,backUV).r);
        float below=-(cameraPosition+look(backUV)*mat3(viewMatrix)*here).y;
        float underwater=smoothstep(.003,.035,below);
        path=mix(path,min(1.62,below/max(.032,view.y)),underwater);
        vec4 bedHit=texture2D(sceneColor,backUV);
        vec3 rock=bedHit.rgb*mix(1.,ao,.87);
        // The opaque trout write a mask alongside their colour. Read it
        // at the refracted position, after the same depth test as the bed.
        float trout=(1.-smoothstep(.26,.47,bedHit.a))*underwater;
        float flank=trout*(1.-smoothstep(.035,.19,bedHit.a));
        bottom=mix(bottom,rock,underwater);
        float channel=smoothstep(.023,.32,depth);
        float light=clamp(dot(bottom,vec3(.33,1.03,.14))*3.+.25,.34,1.19);
        float caustic=pow(max(0.,1.-2.47*abs(slope1.x+slope2.y*.59+a.x*.24)),5.);
        bottom*=1.+(caustic*.53-.042)*light*channel*detail;
        bottom*=1.+clamp(focus,-.49,.65)*.94*light*channel*detail*(1.-.66*trout);
        bottom*=1.+.52*riffle;
        float wet=smoothstep(.0,.132,depth);
        float skyLight=smoothstep(.08,.29,refl.b)*smoothstep(.05,.21,refl.b-refl.r);
        float sunlit=smoothstep(.26,.82,refl.g);
        float grazing=1.-smoothstep(.44,.97,cosine);
        float lumaBed=dot(bottom,vec3(.222,.692,.086));
        float daylight=smoothstep(.026,.24,lumaBed);
        float shadow=1.-daylight;
        float narrow=1.-smoothstep(.06,.26,depth);
        vec3 deposit=mix(vec3(1.15,1.02,.84),vec3(1.,1.,.974),bend);
        vec3 stone=mix(bottom, lumaBed*deposit, .20+.21*pool);
        stone*=(1.+.12*shadow+.14*riffle-.35*pool)*(1.-.17*bend*daylight);
        float sand=smoothstep(.09,.72,floorData.g*.91+.10*n(q*vec2(5.,2.)).x);
        float stain=clamp(0.53+.47*sin(q.x*1.72+sin(q.y*.7))+.22*n(q*.7).x,0.,1.);
        float sediment=sand*(.67+.33*stain)*(1.-trout);
        // The sandy shallows should read as sediment on a stream bed.
        stone=mix(stone,vec3(.424,.425,.335)*(.46+.62*daylight+.36*light)*(.96+.24*fine.y),.59*sediment);
        float travel=min(path,(depth+.026)/(sqrt(.437+.563*cosine*cosine)+0.0001));
        float streamPath=mix(travel,path,.65);
        vec3 trans=exp(-streamPath*mix(vec3(1.58,1.00,.94),vec3(1.97,1.10,1.15),bend));
        vec3 waterHaze=mix(vec3(.048,.104,.088),vec3(.038,.15,.143),bend);
        waterHaze=mix(waterHaze,vec3(.024,.093,.096),lake);
        waterHaze=mix(waterHaze,vec3(.096,.098,.079),max(riffle*.65,narrow*.8));
        waterHaze*=.46+.62*daylight;
        vec3 subsurface=mix(waterHaze,stone,trans);
        subsurface+=vec3(.004,.006,.006)*shadow*(.45+.58*pool);
        vec3 silver=vec3(.57,.69,.78);
        float overcast=dot(refl,vec3(.22,.69,.09));
        vec3 reflectedLight=mix(refl,vec3(overcast),.109+.166*skyLight+.24*bend*skyLight);
        reflectedLight=mix(reflectedLight,silver,.005+.013*shadow+.002*riffle);
        // Broad mineral tongues, surface streaks and calmer eddies in the lee.
        float silverLane=smoothstep(-.09,.22,n(q*vec2(2.05,.52)+.4*a).x+.42*crest+.12*c.y);
        float wavelet=clamp(.58+.43*v.y+.44*c.y+.2*b.x+.26*micro.y,0.,1.);
        float lane=(.26+.74*silverLane)*wavelet;
        float sheen=(.015+.061*bend+.035*pool)*lane;
        float amount=clamp(fresnel*1.01+sheen+.047*grazing+.029*turbulence
               +(.33*pool+.096*skyLight+.12*sunlit+.11*bend)*wet*(1.-smoothstep(.24,.84,cosine)),0.,1.);
        amount=mix(amount,.942,lake*wet*(1.-smoothstep(.09,.58,cosine))*.88);
        float ni=1.333,ct=sqrt(1.-(1.-cosine*cosine)/(ni*ni));
        float rs=(cosine-ni*ct)/(cosine+ni*ct);
        float rp=(ni*cosine-ct)/(ni*cosine+ct);
        float pol=(rs*rs-rp*rp)/max(.00001,rs*rs+rp*rp);
        float polarStrength=1.-.97*polarizer*pol;
        amount*=polarStrength;
        reflectedLight*=mix(.85,1.14+skyLight*.47+sunlit*.28,grazing);
        // Prefer direct shafts of light on quartz to a flat ambient fill.
        float sunMask = smoothstep(-.28,.23,n(q*vec2(.95,.38)+.17*b).x+.24*n(q*1.42).y);
        vec2 stripeUV=q*vec2(.88,.24)+vec2(.61*sin(q.y*.6),.1)+.09*n(q*vec2(2.7,.81));
        float rockShelf=clamp(1.75*n(stripeUV).y+.36*n(stripeUV*1.39).x+.5,.0,1.);
        float warmLip=clamp(1.-smoothstep(.07,mix(.23,.29,bend),depth)+.55*rockShelf-.25,.0,1.)*wet;
        vec3 tint=mix(vec3(1.),vec3(1.145,.96,.74),warmLip);
        float undertow=1.-(.09+.38*bend+.12*pool)*smoothstep(.13,.35,depth)*rockShelf;
        float direct=sunshine(p);
        subsurface *= mix(.87,1.02,sunMask)*tint*undertow*direct;
        subsurface+=vec3(.038,.028,.012)*warmLip;
        float ochre=clamp(.37+.52*daylight+.25*n(stripeUV*.67).x,0.,1.);
        subsurface*=mix(vec3(1.),mix(vec3(.93,.93,.96),vec3(1.24,1.01,.87),ochre),riffle);
        vec3 col=mix(subsurface,reflectedLight,amount);
        // Broken silver highlights concentrate in the outward current.
        float bead=smoothstep(.47,.83,.37*micro.x+fine.y+.42*c.y+.28*b.x);
        col+=vec3(.59,.69,.72)*bead*wet*(.096+.69*bend+.20*riffle)*sunMask*polarStrength;
        col+=vec3(.038,.042,.046)*wet*(.24+grazing)*(.23+1.07*bend+.49*pool)*lane*polarStrength;
        // Direct glints only appear through gaps in the canopy. The
        // normal points to the same sun as the tree and terrain shadows.
        vec3 s=(worldToSun*vec4(p,1.)).xyz;
        float marginSun=max(abs(s.x-.5),abs(s.y-.5));
        float lit=step(s.z-.0004,unpackRGBAToDepth(texture2D(sunZ,s.xy)));
        lit=mix(lit,light,smoothstep(.41,.49,marginSun));
        float spec=pow(max(0.,dot(bounce,normalize(vec3(-11.,24.,-14.)))),510.)*lit;
        float glint=smoothstep(.62,.85,v.y+.17*v.x+.24*fine.x+.16*micro.y)
          *(.24*light+.76*lit)*mix(.11,1.,grazing);
        // Stretch entrained bubbles downstream in the lee of each stone.
        // Shorter overlapping phases keep the fine filaments from tearing.
        vec2 drift=vec2(.69*current.x,.5*current.y+.29*riffle+.045);
        vec2 uvFoam=q+(.007+.008*riffle)*b+.014*c+.006*fine;
        vec2 froth=mix(n((uvFoam-drift*mod(t,.64))*vec2(98.,61.)),
                       n((uvFoam-drift*mod(t+.32,.64))*vec2(98.,61.)),abs(2.*fract(t/.64)-1.));
        float crestLine=1.-smoothstep(.013,.21,abs(froth.x+.18*c.x+.21*fine.y));
        float filaments=clamp(.39+.57*froth.y+.45*micro.x+.46*fine.y+.31*crestLine,0.,1.);
        float density=foam*(.54+.69*churn+.59*fine.x+.34*c.y);
        float pockets=smoothstep(.18,.84,density+.59*froth.x+.32*micro.y);
        foam=clamp((.23+.87*filaments)*density+pockets*min(.42,foam*1.32)+.21*broken,0.,.94);
        vec3 whitewater=vec3(.82,.908,.969)*(.37+.51*light)*(.8+.42*filaments);
        col=mix(col,whitewater,foam);
        col+=vec3(1.,.988,.922)*(glint*.86+spec*3.7)*polarStrength*direct;
        float glare=amount*overcast+(glint+spec*3.)*polarStrength;
        // Reserve two marks in the print's alpha channel. A small clear
        // patch on a large, mostly reflected fish should not win a title.
        float visibility=flank*(1.-amount)*(1.-foam)*(1.-smoothstep(.036,.16,glare));
        if(flank>.5)fishAlpha=visibility>.54 ? .0 : .67;
        return mix(bottom,col,smoothstep(.0,.032,path))*(1.-.38*waterline);
      }
  `,
  );
  const view = new T.Matrix4(),
    reflectedView = new T.Matrix4();
  let lastWash = -1,
    lastWave = -1,
    lastReflection = -1;
  function render(cam, t, p, velocity, output = null) {
    uniforms.craft.value.copy(p);
    const motion = uniforms.motion.value;
    const response = 1 - Math.exp(-9 * (t - time));
    motion.x += (velocity.x - motion.x) * response;
    motion.y += (velocity.z - motion.y) * response;
    const wash = 1 - T.MathUtils.smoothstep(p.y, 0.55, 3.3) + 0.3 * (1 - T.MathUtils.smoothstep(p.y, 0.5, 1));
    uniforms.pressure.value = wash;
    if (t - lastWash >= 1 / 18 && wash > 0 && groundAt(p.x, p.z) < 0.16) {
      // Retain outgoing waves in world space as the simulation patch
      // follows the aircraft. A repeated exposure adds no new impulse.
      if (t - lastWave > 0.29 && wash > 0.05 && groundAt(p.x, p.z) < -0.035) {
        rings[next++ % rings.length].set(p.x, p.z, t, -0.59 * wash);
        lastWave = t;
      }
      const power = 0.041 * wash;
      for (const sx of [-1, 1])
        for (const sz of [-1, 1]) {
          fluid.impact(
            p.x + 0.295 * sx,
            p.z + 0.244 * sz,
            power,
            0.81 * sx - 0.15 * motion.x,
            0.81 * sz - 0.15 * motion.y,
          );
        }
      lastWash = t;
    }
    if (fluid.update(t - time, p)) {
      patch.needsUpdate = true;
      uniforms.patchBounds.value.set(fluid.x, fluid.z, fluid.span);
    }
    uniforms.t.value = t;
    // Only the undistorted reflection can be reused, for up to 1/30 s
    // at a fixed viewpoint. Waves and the riverbed still draw every frame.
    // Exposure calls repeat the current time and always get a fresh pass.
    cam.updateMatrixWorld();
    view.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    if (
      t <= time ||
      t - lastReflection >= 1 / 30 - 0.001 ||
      renderer.shadowMap.needsUpdate ||
      !view.equals(reflectedView)
    ) {
      reflect(cam, output);
      lastReflection = t;
      reflectedView.copy(view);
    }
    time = t;
    present(scene, cam, output);
  }
  function reflect(cam, output) {
    mirror.copy(cam);
    mirror.layers.set(0);
    mirror.zoom *= mirrorScale;
    mirror.updateProjectionMatrix();
    const { width, height } = output || renderer.domElement;
    const scale = Math.min(1, Math.sqrt((output ? 2097152 : 1048576) / (width * height)));
    reflection.setSize(Math.round(width * scale), Math.round(height * scale));
    mirror.position.y *= -1;
    mirror.rotation.x *= -1;
    // The reflecting camera must see the sky and the parts above the
    // waterline. Use that plane as its near clip instead of showing the bed.
    mirror.updateMatrixWorld();
    cut.set(surfaceNormal, 0.002).applyMatrix4(mirror.matrixWorldInverse);
    clip.set(cut.normal.x, cut.normal.y, cut.normal.z, cut.constant);
    corner.set(Math.sign(clip.x), Math.sign(clip.y), 1, 1).applyMatrix4(mirror.projectionMatrixInverse);
    clip.multiplyScalar(2 / clip.dot(corner));
    const e = mirror.projectionMatrix.elements;
    e[2] = clip.x;
    e[6] = clip.y;
    e[10] = clip.z + 1;
    e[14] = clip.w;
    renderer.setRenderTarget(reflection);
    renderer.render(scene, mirror);
  }
  return {
    overlay,
    subjects,
    pick,
    polarizer: uniforms.polarizer,
    river: uniforms.river,
    mapBounds: uniforms.mapBounds,
    paddlers: uniforms.paddlers.value,
    ripple,
    render,
    reset() {
      lastWash = lastWave = lastReflection = -1;
      fluid.reset();
      uniforms.motion.value.set(0, 0);
      time = 0;
      rings.forEach((r) => (r.z = -10));
    },
  };
}
