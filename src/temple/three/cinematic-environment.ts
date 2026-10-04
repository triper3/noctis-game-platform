import * as THREE from 'three';
import type { TempleLevel } from '../levels.ts';
import type { TempleSpatialLevel } from '../spatial-levels.ts';
import { cinematicDelta, getCinematicBudget, getCinematicConfig } from './cinematic-config.ts';
import type { CinematicConfig, CinematicQuality } from './cinematic-config.ts';

// Original procedural shaders; official Three.js Sky / Water informed the
// camera-far sky, Fresnel and staggered wave practice. No copied third-party art.
const noise = /* glsl */`
float hash21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float noise21(vec2 p) { vec2 i=floor(p),f=fract(p),u=f*f*(3.-2.*f); return mix(mix(hash21(i),hash21(i+vec2(1,0)),u.x),mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),u.x),u.y); }
float fbm(vec2 p) { float n=0.,a=.5; for(int i=0;i<4;i++){n+=noise21(p)*a;p=mat2(1.72,1.18,-1.18,1.72)*p+3.1;a*=.5;}return n; }
`;
const surfaceVertex = /* glsl */`
varying vec2 vUv; varying vec3 vWorld;
void main(){vUv=uv;vWorld=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
`;
const skyVertex = /* glsl */`
varying vec3 vWorld;
void main(){vWorld=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w;}
`;
const skyFragment = /* glsl */`
uniform vec3 uZenith,uHorizon,uNebula;uniform float uKind,uBrightness,uMoon,uCloud,uTime,uSeed;
varying vec3 vWorld;
${noise}
void main(){
  vec3 d=normalize(vWorld-cameraPosition);float elevation=clamp(d.y*.75+.2,0.,1.);
  vec3 c=mix(uHorizon,uZenith,smoothstep(0.,uKind<.5?.6:1.,elevation));
  float az=atan(d.z,d.x);vec3 sunDir=normalize(vec3(-.4,.78,-.3));
  float sun=max(dot(d,sunDir),0.);
  if(uKind<.5){
    vec2 cp=d.xz/max(.16,d.y+.25)*1.8+vec2(uTime*.006,0.);float n=fbm(cp);
    float cloud=smoothstep(.44,.72,n)*smoothstep(.02,.3,d.y)*uCloud;
    c=mix(c,vec3(.96,.98,1.),cloud*.86);c+=vec3(1.,.83,.57)*pow(sun,22.)*.25;
    c+=vec3(1.,.94,.7)*pow(sun,850.)*3.;
    float ridge=.014+.017*sin(az*7.)+.008*sin(az*19.);
    float distant=1.-smoothstep(ridge-.018,ridge+.016,d.y);
    c=mix(c,uHorizon*.52,distant*.68);
  }else{
    // Continuous direction projections avoid an equirectangular seam at +/-pi.
    vec2 p=vec2(d.x*3.+d.z*1.7,d.y*6.+d.z*2.3);float n=fbm(p+uSeed*.013);
    float n2=fbm(d.xz*4.+d.y*3.+uSeed*.02);
    float band=exp(-pow((d.y-.15-d.x*.22)*4.4,2.));
    c+=uNebula*band*pow(n,2.)*(uKind>1.5?.66:.16);
    vec3 q=d*520.;vec3 cell=floor(q);vec3 f=fract(q)-.5;
    float h=hash21(cell.xy+cell.z*91.13);float star=pow(max(0.,1.-length(f)*2.4),12.)*step(.995,h);
    c+=mix(vec3(.65,.81,1.3),vec3(1.8,1.5,.86),h)*star*3.;
    float big=pow(max(0.,1.-length(fract(d.xz*110.+d.y*27.)-.5)*2.1),30.)*step(.993,hash21(floor(d.xz*110.+d.y*27.)));
    c+=vec3(.8,1.,1.7)*big*2.;
    float moon=pow(max(dot(d,normalize(vec3(-.08,.79,-.61))),0.),1200.);
    c+=vec3(.63,.81,1.)*(moon*3.+pow(max(dot(d,normalize(vec3(-.08,.79,-.61))),0.),32.)*.1)*uMoon;
    if(uKind>1.5){
      vec3 center=normalize(vec3(.16,.66,-.73));vec3 tangent=normalize(cross(center,vec3(0,1,0)));vec3 bitangent=cross(center,tangent);
      vec2 gp=vec2(dot(d,tangent),dot(d,bitangent));float r=length(gp);float a=atan(gp.y,gp.x);
      float arm=pow(.5+.5*sin(a*2.+log(max(.012,r))*7.6),4.);
      float galaxy=(arm*.24+exp(-r*26.)*1.1)*exp(-r*5.5)*smoothstep(.2,.72,dot(d,center));
      c+=mix(uNebula,vec3(1.7,1.5,1.7),exp(-r*18.))*galaxy*(1.2+n2);
    }else{float cloud=smoothstep(.46,.76,n)*uCloud;c=mix(c,uHorizon*.8,cloud*.2);}
  }
  c*=uBrightness;c=mix(c,uHorizon*.3,1.-smoothstep(-.38,.05,d.y));
  gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const shaftFragment = /* glsl */`
uniform vec3 uColor;uniform float uOpacity,uSeed;varying vec2 vUv;varying vec3 vWorld;
void main(){
  float lengthFade=smoothstep(0.,.24,vUv.y)*(1.-smoothstep(.85,1.,vUv.y));
  float narrow=.5+.5*sin(vUv.x*6.28318*9.+uSeed);float ribbon=mix(.55,1.,pow(narrow,7.));
  float nearFade=smoothstep(.6,2.,distance(vWorld,cameraPosition));
  gl_FragColor=vec4(uColor*1.35,uOpacity*lengthFade*ribbon*nearFade);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const glowFragment = /* glsl */`
uniform vec3 uColor;varying vec2 vUv;varying vec3 vWorld;
void main(){float r=length(vUv-.5)*2.;float a=pow(max(0.,1.-r),2.)*.38;gl_FragColor=vec4(uColor*2.,a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const waterFragment = /* glsl */`
uniform vec3 uColor;uniform float uTime,uFall;varying vec2 vUv;varying vec3 vWorld;
${noise}
void main(){
  vec2 p=vWorld.xz;float t=uTime;
  float w=sin(p.x*5.2+t*.82)*cos(p.y*3.4-t*.6)+sin(p.x*11.+p.y*7.-t*1.4)*.3;
  float line=pow(max(0.,1.-abs(sin(p.x*5.+p.y*3.+w*1.1+t*.34))),10.);
  float line2=pow(max(0.,1.-abs(sin(p.y*7.-p.x*2.+w*.6-t*.4))),15.);
  vec3 normal=normalize(vec3(cos(p.x*5.2+t*.82)*.13,1.,sin(p.y*3.4-t*.6)*.11));
  vec3 viewDir=normalize(cameraPosition-vWorld);float fresnel=.02+.98*pow(1.-max(0.,dot(normal,viewDir)),5.);
  vec3 c=mix(uColor*.24,vec3(.24,.43,.66),fresnel*.8)+uColor*(line*.55+line2*.32);
  float edge=smoothstep(0.,.05,vUv.x)*(1.-smoothstep(.95,1.,vUv.x));
  if(uFall>.5){float flow=fbm(vec2(vUv.x*8.,vUv.y*3.+t*.8));c=uColor*(.4+flow)+vec3(.55,.7,1.)*pow(flow,5.)*3.;edge*=smoothstep(0.,.14,vUv.y);}
  gl_FragColor=vec4(c,uFall>.5?edge*.58:.92);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const causticFragment = /* glsl */`
uniform vec3 uColor;uniform float uTime;varying vec2 vUv;varying vec3 vWorld;
void main(){float w=sin(vUv.x*27.+uTime*.5)*cos(vUv.y*23.-uTime*.7);float a=pow(max(0.,1.-abs(sin(vUv.x*32.+vUv.y*14.+w*1.8))),12.);
  a*=smoothstep(0.,.2,vUv.y)*(1.-smoothstep(.4,1.,vUv.y))*smoothstep(0.,.1,vUv.x)*(1.-smoothstep(.9,1.,vUv.x));
  gl_FragColor=vec4(uColor*1.4,a*.11);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const mistFragment = /* glsl */`
uniform vec3 uColor;uniform float uTime,uOpacity;varying vec2 vUv;varying vec3 vWorld;
${noise}
void main(){float mask=fbm(vUv*vec2(7.,2.)+vec2(uTime*.012,0.));float edge=sin(vUv.x*3.14159)*sin(vUv.y*3.14159);
  gl_FragColor=vec4(uColor,mask*edge*uOpacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const particleVertex = /* glsl */`
uniform float uTime,uMode;attribute float phase;attribute vec3 tint;varying vec3 vTint;varying float vFade;
void main(){
  vec3 p=position;float t=uTime;
  p.x+=sin(t*.14+phase)*.32;p.y+=sin(t*.11+phase*1.9)*.22;p.z+=cos(t*.13+phase*.7)*.3;
  if(uMode>1.5&&uMode<2.5)p.y+=mod(t*.35+phase,1.2)-.6;
  vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
  gl_PointSize=clamp((uMode>.5?3.8:2.1)*24./max(1.,-mv.z),1.1,6.);
  vTint=tint;vFade=(uMode>.5?.42:.25)*(.72+.28*sin(t*.3+phase));
}`;
const particleFragment = /* glsl */`
varying vec3 vTint;varying float vFade;
void main(){float r=length(gl_PointCoord-.5)*2.;float a=pow(max(0.,1.-r),3.)*vFade;gl_FragColor=vec4(vTint*1.9,a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export interface CinematicEnvironment {
  readonly group: THREE.Group;
  readonly config: CinematicConfig;
  update(delta: number, time?: number): void;
  setOptions(quality: CinematicQuality, reducedMotion: boolean): void;
  setPaused(paused: boolean): void;
  stats(): { elapsed: number; particles: number; meshes: number; disposed: boolean };
  dispose(): void;
}

/** All dressing is non-interactive and cannot change flat navigation or save data.
 * The caller must leave the authored 4.4m roof oculus at least 12m high open; every shaft and its
 * attached SpotLight come from that visible world aperture, not floating lamps.
 * Optional templates reserved for a future Blender-authored distant skyline.
 */
export function createCinematicEnvironment(
  _scene: THREE.Scene, roomGroup: THREE.Group, _camera: THREE.PerspectiveCamera,
  level: TempleLevel, spatial: TempleSpatialLevel, _templates?: ReadonlyMap<string, THREE.Object3D>,
): CinematicEnvironment {
  const config = getCinematicConfig(spatial);
  if (level.id !== spatial.levelId) throw new Error('Atmosphere and room IDs must agree.');
  const group = new THREE.Group(); group.name = `cinematic-environment-${level.id}`;
  group.userData.visualOnly = true;
  roomGroup.add(group);
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const animated: THREE.ShaderMaterial[] = [];
  const mesh = (name: string, geometry: THREE.BufferGeometry, material: THREE.Material) => {
    geometries.add(geometry); materials.add(material);
    const object = new THREE.Mesh(geometry, material); object.name = name; object.userData.visualOnly = true;
    object.frustumCulled = false; group.add(object); return object;
  };
  const shader = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, extra: Partial<THREE.ShaderMaterialParameters> = {}) => {
    const material = new THREE.ShaderMaterial({ vertexShader: surfaceVertex, fragmentShader, uniforms, transparent: true, depthWrite: false, fog: false, ...extra });
    if (uniforms.uTime) animated.push(material);
    return material;
  };
  const theme = config.theme;
  const sky = mesh('all-around-temple-sky', new THREE.SphereGeometry(config.skyRadius, 48, 24), shader(skyFragment, {
    uZenith: { value: new THREE.Color(theme.zenith) }, uHorizon: { value: new THREE.Color(theme.horizon) },
    uNebula: { value: new THREE.Color(theme.nebula) }, uKind: { value: theme.sky === 'daylight' ? 0 : theme.sky === 'moonlight' ? 1 : 2 },
    uBrightness: { value: theme.brightness }, uMoon: { value: theme.moon }, uCloud: { value: theme.cloud }, uTime: { value: 0 }, uSeed: { value: spatial.levelId },
  }, { vertexShader: skyVertex, side: THREE.BackSide, transparent: false, depthTest: true }));
  sky.position.y = 10; sky.renderOrder = -100;

  const source = config.roofSource;
  const sourceGroup = new THREE.Group(); sourceGroup.name = source.emitterId; sourceGroup.position.set(...source.position); group.add(sourceGroup);
  const glow = mesh('oculus-visible-scattering', new THREE.PlaneGeometry(source.radius * 2.5, source.radius * 2.5), shader(glowFragment, { uColor: { value: new THREE.Color(source.color) } }, { side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
  group.remove(glow); sourceGroup.add(glow); glow.rotation.x = -Math.PI / 2;
  const roofLight = new THREE.SpotLight(source.color, source.intensity, source.range, 0.58, 0.72, 2);
  roofLight.name = source.lightId; roofLight.target.position.set(0, 0.2, -2); sourceGroup.add(roofLight); group.add(roofLight.target);
  const shafts: THREE.Mesh[] = [];
  for (let index = 0; index < 3; index++) {
    const height = source.position[1] - 0.45;
    const ray = mesh(`oculus-shaft-${index}`, new THREE.CylinderGeometry(source.radius * (0.88 - index * 0.22), 3.4 - index * 0.45, height, 28, 1, true), shader(shaftFragment, {
      uColor: { value: new THREE.Color(source.color) }, uOpacity: { value: index === 0 ? 0.018 : 0.012 }, uSeed: { value: index * 2.1 },
    }, { side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    ray.position.set(0, height / 2 + .45, -2); ray.rotation.z = -0.035 * (index + 1); shafts.push(ray);
  }

  const particleGeometry = new THREE.BufferGeometry(); geometries.add(particleGeometry);
  const positions = new Float32Array(280 * 3), phases = new Float32Array(280), tints = new Float32Array(280 * 3);
  let seed = config.seed >>> 0;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const color = new THREE.Color(theme.atmosphere === 'fireflies' ? '#d9ff98' : theme.atmosphere === 'embers' ? '#ffbe87' : theme.illumination);
  for (let i = 0; i < 280; i++) {
    positions[i * 3] = (random() - .5) * (spatial.size.width - 1); positions[i * 3 + 1] = .35 + random() * (spatial.size.height - .8); positions[i * 3 + 2] = (random() - .5) * spatial.size.depth;
    phases[i] = random() * 60; color.toArray(tints, i * 3);
  }
  particleGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3)); particleGeometry.setAttribute('phase', new THREE.BufferAttribute(phases, 1)); particleGeometry.setAttribute('tint', new THREE.BufferAttribute(tints, 3));
  const particleMaterial = shader(particleFragment, { uTime: { value: 0 }, uMode: { value: theme.atmosphere === 'dust' ? 0 : theme.atmosphere === 'fireflies' ? 1 : theme.atmosphere === 'embers' ? 2 : 3 } }, { vertexShader: particleVertex, blending: THREE.AdditiveBlending });
  materials.add(particleMaterial); const particles = new THREE.Points(particleGeometry, particleMaterial); particles.name = 'bounded-temple-atmosphere'; particles.frustumCulled = false; group.add(particles);

  const waterfalls: THREE.Mesh[] = [];
  const waterColor = new THREE.Color(spatial.theme === 'heart' ? '#bda5ff' : '#63cfff');
  for (const [index, channel] of config.waterChannels.entries()) {
    const water = mesh(`outside-channel-${index}`, new THREE.PlaneGeometry(channel.width, channel.depth), shader(waterFragment, { uColor: { value: waterColor }, uTime: { value: 0 }, uFall: { value: 0 } }, { side: THREE.DoubleSide }));
    water.position.set(channel.x, channel.y, channel.z); water.rotation.x = -Math.PI / 2;
    for (const z of [-spatial.size.depth * .3, spatial.size.depth * .3]) {
      const fall = mesh(`outside-waterfall-${index}-${z}`, new THREE.PlaneGeometry(.65, 3.2, 4, 8), shader(waterFragment, { uColor: { value: waterColor }, uTime: { value: 0 }, uFall: { value: 1 } }, { side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
      fall.position.set(channel.x, 1.61, z); fall.rotation.y = index === 0 ? Math.PI / 2 : -Math.PI / 2; waterfalls.push(fall);
    }
    const caustic = mesh(`water-caustic-${index}`, new THREE.PlaneGeometry(channel.depth, 2.4), shader(causticFragment, { uColor: { value: waterColor }, uTime: { value: 0 } }, { side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    caustic.position.set(Math.sign(channel.x) * (spatial.size.width / 2 - .065), 1.2, 0); caustic.rotation.y = index === 0 ? Math.PI / 2 : -Math.PI / 2;
  }
  const mists: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const mist = mesh(`outside-arcade-mist-${side}`, new THREE.PlaneGeometry(spatial.size.depth + 3, 2.1), shader(mistFragment, { uColor: { value: new THREE.Color(theme.horizon) }, uTime: { value: 0 }, uOpacity: { value: theme.mist } }, { side: THREE.DoubleSide }));
    mist.position.set(side * (spatial.size.width / 2 + .03), .85, 0); mist.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2; mists.push(mist);
  }

  let budget = getCinematicBudget('medium');
  let paused = false, elapsed = 0, disposed = false;
  const setOptions = (next: CinematicQuality, reducedMotion: boolean) => {
    if (disposed) return; budget = getCinematicBudget(next, reducedMotion); particleGeometry.setDrawRange(0, budget.particles);
    shafts.forEach((ray, i) => { ray.visible = i < budget.shafts; }); waterfalls.forEach((fall, i) => { fall.visible = i < budget.waterfalls; }); mists.forEach((mist, i) => { mist.visible = i < budget.mist; });
  };
  setOptions('medium', false);
  return {
    group, config, setOptions,
    setPaused(next) { paused = next; },
    update(delta) { if (disposed || paused) return; elapsed += cinematicDelta(delta) * budget.animationRate; for (const material of animated) material.uniforms.uTime.value = elapsed; },
    stats() { return { elapsed, particles: disposed ? 0 : particleGeometry.drawRange.count, meshes: disposed ? 0 : geometries.size, disposed }; },
    dispose() { if (disposed) return; disposed = true; group.removeFromParent(); geometries.forEach(geometry => geometry.dispose()); materials.forEach(material => material.dispose()); roofLight.shadow.dispose(); group.clear(); },
  };
}
