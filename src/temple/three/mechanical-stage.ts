import * as THREE from 'three';
import type { TempleLevel } from '../levels.ts';
import type { TempleRoomState } from '../model.ts';
import type { TempleSpatialLevel } from '../spatial-levels.ts';
import { deriveMechanicalState, getMechanicalConfig } from './mechanics-state.ts';
import type { RoomVisualState } from './mechanics-state.ts';
import type { TempleVfx, VfxQuality } from './vfx.ts';

export interface MechanicalStageOptions {
  level: TempleLevel;
  spatial: TempleSpatialLevel;
  gateRoot: THREE.Group;
  deviceRoot: THREE.Group;
  hotspotRoots: Map<string, THREE.Group>;
  assets: Map<string, THREE.Object3D>;
  vfx: TempleVfx;
}
export interface MechanicalStage {
  readonly gatePassable: boolean;
  readonly gateAnimating: boolean;
  readonly gateProgress: number;
  syncState(state: TempleRoomState, animate?: boolean): void;
  update(dt: number): void;
  setOptions(quality: VfxQuality, reducedMotion: boolean): void;
  pause(paused: boolean): void;
  diagnostics(): Record<string, string | number | boolean>;
  dispose(): void;
}

type Axis = 'x' | 'y' | 'z';
interface Motion {
  node: THREE.Object3D; axis: Axis; kind: 'rotation' | 'translation'; base: number;
  amount: number; start: number; end: number; step: string; control: string; role: string;
  current: number; target: number;
  impulse: number; impulseAge: number;
}
interface Signal { node: THREE.Object3D; role: string; control: string; step: string; materials: THREE.MeshStandardMaterial[] }
interface Slot { node: THREE.Object3D; item: string; step: string; role: string; control: string; index: number; models: Map<string, THREE.Object3D> }
interface WaterSurface { start: number; count: number; bay: number; variant: string; role: string; bridge: number }
interface OpticalAnchor { node: THREE.Object3D; local: THREE.Vector3; point: THREE.Vector3 }

const MAX_MOTIONS = 64;
const MAX_WATER_PARTICLES = 96;
const MAX_WATER_POINTS = 128;
const DELTA_LIMIT = 0.05;
const EASE_RATE = 9;
const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
const ease = (value: number) => { const t = clamp01(value); return t * t * (3 - 2 * t); };
function delta(value: number) { return Number.isFinite(value) && value > 0 ? Math.min(DELTA_LIMIT, value) : 0; }
function string(data: Record<string, unknown>, key: string) { return typeof data[key] === 'string' ? data[key] as string : ''; }
function number(data: Record<string, unknown>, key: string, fallback: number) { return typeof data[key] === 'number' && Number.isFinite(data[key]) ? data[key] as number : fallback; }
function motion(node: THREE.Object3D, gate: boolean): Motion | undefined {
  const data = node.userData;
  const kind = string(data, 'motion_kind'), axis = string(data, 'motion_axis');
  if ((kind !== 'rotation' && kind !== 'translation') || (axis !== 'x' && axis !== 'y' && axis !== 'z')) return;
  const property = kind === 'rotation' ? node.rotation : node.position;
  return { node, axis, kind, base: property[axis], amount: number(data, 'motion_amount', 0),
    start: gate ? number(data, 'motion_start', 0) : 0, end: gate ? number(data, 'motion_end', 1) : 1,
    step: string(data, 'state_step'), control: string(data, 'state_control'), role: string(data, 'state_role'), current: 0, target: 0,impulse:0,impulseAge:0 };
}
function place(binding: Motion, value: number) {
  const property = binding.kind === 'rotation' ? binding.node.rotation : binding.node.position;
  property[binding.axis] = binding.base + binding.amount * value;
}

const WATER_VERTEX = /* glsl */`
attribute float aEnabled,aAlong,aAcross,aFill,aHeight,aDirection;
uniform float uFillForward,uFillReverse;
varying float vEnabled,vAlong,vAcross,vDirection;varying vec3 vWorld;
void main(){
  vec3 p=position;
  p.y+=aHeight*(aFill>.5?uFillForward:aFill<-.5?uFillReverse:0.);
  vEnabled=aEnabled;vAlong=aAlong;vAcross=aAcross;vDirection=aDirection;
  vWorld=(modelMatrix*vec4(p,1.)).xyz;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}`;
const WATER_FRAGMENT = /* glsl */`
uniform float uTime,uFlow,uMotion;uniform vec3 uColor;
varying float vEnabled,vAlong,vAcross,vDirection;varying vec3 vWorld;
void main(){
  if(vEnabled<.5)discard;
  float phase=vAlong*30.-uTime*2.2*vDirection*uFlow*uMotion;
  float ripple=pow(.5+.5*sin(phase+sin(vAcross*7.+uTime*.3*uMotion)),9.);
  vec3 viewDir=normalize(cameraPosition-vWorld);
  float fresnel=pow(1.-clamp(viewDir.y,0.,1.),3.);
  vec3 c=uColor*(.25+.28*ripple)+vec3(.19,.37,.48)*fresnel;
  float edge=smoothstep(0.,.08,vAcross)*(1.-smoothstep(.92,1.,vAcross));
  gl_FragColor=vec4(c,edge*.93);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const DROPLET_VERTEX = /* glsl */`
attribute float aAlpha;varying float vAlpha;
void main(){vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;
  gl_PointSize=clamp(24./max(1.,-p.z),1.2,5.);vAlpha=aAlpha;}
`;
const DROPLET_FRAGMENT = /* glsl */`
varying float vAlpha;
void main(){float r=length(gl_PointCoord-.5)*2.;float a=pow(max(0.,1.-r),3.)*vAlpha;
  if(a<.002)discard;gl_FragColor=vec4(.6,1.2,1.5,a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const FIRE_VERTEX = /* glsl */`
attribute float aAlpha;varying vec2 vUv;varying float vAlpha;
void main(){vUv=uv;vAlpha=aAlpha;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}
`;
const FIRE_FRAGMENT = /* glsl */`
uniform float uTime,uMotion;varying vec2 vUv;varying float vAlpha;
void main(){
  float h=vUv.y;float sway=sin(h*8.-uTime*3.)*.07*h*uMotion;
  float width=.36*pow(max(0.,1.-h),.8);
  float body=1.-smoothstep(width*.45,max(.005,width),abs(vUv.x-.5-sway));
  float a=body*smoothstep(0.,.08,h)*(1.-smoothstep(.86,1.,h))*vAlpha;
  if(a<.004)discard;gl_FragColor=vec4(mix(vec3(1.8,.2,.03),vec3(2.,1.2,.3),body*(1.-h*.6)),a*.7);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const OPTICAL_VERTEX = /* glsl */`
varying vec2 vUv;
void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}
`;
const OPTICAL_FRAGMENT = /* glsl */`
uniform float uTime,uMotion,uBrightness;varying vec2 vUv;
void main(){
  float rim=pow(max(0.,sin(vUv.x*3.14159265)),.6);
  float pulse=1.+.12*sin(vUv.y*18.-uTime*2.5*uMotion);
  gl_FragColor=vec4(vec3(.44,.94,1.15)*uBrightness*pulse,rim*.48);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Geometry is authored by Blender; only flow surfaces and bounded feedback are procedural.
 * Slots clone shared assets without owning their materials, buffers or textures.
 * All object traversal, material cloning, state projection and topology work is event-time.
 */
export function createMechanicalStage(options: MechanicalStageOptions): MechanicalStage {
  const { level, spatial, gateRoot, deviceRoot, hotspotRoots, assets, vfx } = options;
  if (level.id !== spatial.levelId) throw new Error('Mechanical stage and room IDs must agree.');
  const config = getMechanicalConfig(level.id);
  const gateMotions: Motion[] = [], deviceMotions: Motion[] = [], signals: Signal[] = [], slots: Slot[] = [];
  const ownedMaterials = new Set<THREE.Material>();
  const ownedGeometries = new Set<THREE.BufferGeometry>();
  const materialSwaps: {mesh:THREE.Mesh;original:THREE.Material|THREE.Material[]}[]=[];
  const installedModels: THREE.Object3D[] = [];
  const channels: THREE.Object3D[] = [];
  const effects = new THREE.Group(); effects.name = `mechanical-feedback-${level.id}`; effects.userData.visualOnly = true; deviceRoot.add(effects);
  let visual: RoomVisualState | undefined, roomState: TempleRoomState | undefined;
  let paused = false, disposed = false, reduced = false, quality: VfxQuality = 'medium';
  let elapsed = 0, gateElapsed = 0, gateProgress = 0, gateAnimating = false, gatePassable = false;
  let fillForward = 0, fillReverse = 0, targetForward = 0, targetReverse = 0;
  let flowMode = 'stopped', flowDirection = 0, pathCount = 0, pathLength = 0, connectedCount = 0;
  let waterParticleCount = 56;
  const sandBlockers: Motion[] = [];
  const pathPositions = new Float32Array(MAX_WATER_POINTS * 3), pathDistances = new Float32Array(MAX_WATER_POINTS);
  const waterSurfaces: WaterSurface[] = [];
  let waterMesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | undefined;
  let waterEnabled: Float32Array | undefined, waterDirections: Float32Array | undefined;
  let dropletPoints: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> | undefined;
  let liquidPackets: THREE.InstancedMesh<THREE.SphereGeometry, THREE.MeshStandardMaterial> | undefined;
  const packetPosition=new THREE.Vector3(),packetDirection=new THREE.Vector3(),packetUp=new THREE.Vector3(0,1,0);
  const packetScale=new THREE.Vector3(.78,2.2,.78),packetRotation=new THREE.Quaternion(),packetMatrix=new THREE.Matrix4();
  const networkPaths: Record<string, readonly (readonly number[])[]> = {};
  let networkReady=false,packetCount=24;
  const dropletPositions = new Float32Array(MAX_WATER_PARTICLES * 3), dropletAlphas = new Float32Array(MAX_WATER_PARTICLES);
  let flameMesh: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial> | undefined;
  const flameAlphas = new Float32Array(8), flameSignals: Signal[] = [];
  let opticalMesh: THREE.InstancedMesh<THREE.CylinderGeometry, THREE.ShaderMaterial> | undefined;
  const opticalAnchors: OpticalAnchor[] = [];
  const opticalInverse=new THREE.Matrix4(),opticalMatrix=new THREE.Matrix4(),opticalRotation=new THREE.Quaternion();
  const opticalDirection=new THREE.Vector3(),opticalCenter=new THREE.Vector3(),opticalScale=new THREE.Vector3();
  let opticalWidth=.01,opticalActive=false;

  const releaseOwned=()=>{effects.removeFromParent();for(const model of installedModels)model.removeFromParent();for(const swap of materialSwaps)swap.mesh.material=swap.original;
    ownedGeometries.forEach(g=>g.dispose());ownedMaterials.forEach(m=>m.dispose());flameMesh?.dispose();liquidPackets?.dispose();opticalMesh?.dispose();effects.clear();};
  try {
  gateRoot.traverse(node => { const bound = motion(node, true); if (bound) gateMotions.push(bound); });
  if (!gateMotions.length) throw new Error(`Mechanical gate ${level.id} has no Blender motion pivots.`);

  const register = (root: THREE.Object3D) => root.traverse(node => {
    const data = node.userData, role = string(data, 'state_role'), control = string(data, 'state_control'), step = string(data, 'state_step');
    const bound = motion(node, false); if (bound) deviceMotions.push(bound);
    if(role==='balance-pan'&&!bound)deviceMotions.push({node,axis:'z',kind:'rotation',base:node.rotation.z,amount:-.25,start:0,end:1,step:'',control:'',role,current:0,target:0,impulse:0,impulseAge:0});
    if (role === 'channel') channels.push(node);
    if (role === 'lamp' || role === 'sequence-control' || role === 'memory') {
      const materials: THREE.MeshStandardMaterial[] = [];
      node.traverse(object => {
        if (!(object instanceof THREE.Mesh)) return;
        materialSwaps.push({mesh:object,original:object.material});
        const source = Array.isArray(object.material) ? object.material : [object.material];
        const copied = source.map(material => {
          if (!(material instanceof THREE.MeshStandardMaterial) || (material.emissive.getHex()===0&&!/\b(Cyan|Amber|Violet|Crystal|Water)\b/.test(material.name))) return material;
          const clone = material.clone(); ownedMaterials.add(clone); materials.push(clone); return clone;
        });
        object.material = Array.isArray(object.material) ? copied : copied[0];
      });
      const signal = { node, role, control, step, materials }; signals.push(signal);
      if (level.id === 8 && role === 'sequence-control') flameSignals.push(signal);
      // Actual push or lowering motion accompanies symbol input, independently of glow.
      if (role === 'sequence-control' && !bound && level.id !== 8) deviceMotions.push({ node, axis: 'y', kind: 'translation', base: node.position.y,
        amount: -0.045, start: 0, end: 1, step: '', control, role, current: 0, target: 0,impulse:0,impulseAge:0 });
    }
    const item = string(data, 'installed_item_id');
    if (item || role === 'arrangement-slot' || role === 'weight-slot' || /^d04_weight_slot_[0-3]$/.test(node.name)) {
      const slot: Slot = { node, item, step: string(data, 'install_step'), role, control, index: Number(node.name.match(/_(\d+)$/)?.[1] ?? 0), models: new Map() };
      const possible = item ? [item] : level.hotspots.flatMap(h => h.item ? [h.item.id] : []);
      for (const id of possible) {
        const source = assets.get(id); if (!source) throw new Error(`Mechanical installation is missing asset ${id}.`);
        const model = source.clone(true); model.position.set(0, 0, 0); model.scale.setScalar(number(data, 'installed_scale', 1)); model.visible = false;
        model.name = `installed-${id}`; model.traverse(part => { part.userData.interaction = node.userData.interaction ?? '@mechanism'; });
        node.add(model); installedModels.push(model); slot.models.set(id, model);
      }
      slots.push(slot);
    }
  });
  register(deviceRoot);
  for (const root of hotspotRoots.values()) if (root !== deviceRoot && root !== gateRoot && !deviceRoot.getObjectById(root.id)) register(root);
  if (gateMotions.length + deviceMotions.length > MAX_MOTIONS) throw new Error('Mechanical motion binding budget exceeded.');
  if(level.id===5)for(const binding of deviceMotions)if(binding.step==='flush-outlet'&&binding.node.name.includes('sand'))sandBlockers.push(binding);

  if(level.id===3){
    // These five endpoints belong to the actual crystal seat, mirror faces and
    // shutter. This authored optical cue does not claim a reflection solver.
    for(const name of ['d03_crystal_slot','d03_mirror_1','d03_mirror_2','d03_mirror_3','d03_shutter']){
      const node=deviceRoot.getObjectByName(name),anchor=node?.userData.beam_anchor_local;
      if(!node||!Array.isArray(anchor)||anchor.length!==3||!anchor.every(Number.isFinite))throw new Error(`Mirrorlight device is missing authored endpoint ${name}.`);
      opticalAnchors.push({node,local:new THREE.Vector3(...anchor as [number,number,number]),point:new THREE.Vector3()});
    }
    const geometry=new THREE.CylinderGeometry(.5,.5,1,6,1,true);ownedGeometries.add(geometry);
    const material=new THREE.ShaderMaterial({vertexShader:OPTICAL_VERTEX,fragmentShader:OPTICAL_FRAGMENT,uniforms:{uTime:{value:0},uMotion:{value:1},uBrightness:{value:1}},transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,blending:THREE.AdditiveBlending});ownedMaterials.add(material);
    opticalMesh=new THREE.InstancedMesh(geometry,material,4);opticalMesh.name='mirrorlight-bound-to-device-parts';opticalMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);opticalMesh.frustumCulled=false;opticalMesh.visible=false;opticalMesh.userData.visualOnly=true;effects.add(opticalMesh);
  }

  if (level.id === 5) {
    const vertices: number[] = [], along: number[] = [], across: number[] = [], fill: number[] = [], heights: number[] = [], direction: number[] = [];
    const p1 = new THREE.Vector3(), p2 = new THREE.Vector3(), inverse = new THREE.Matrix4();
    deviceRoot.updateWorldMatrix(true, true); inverse.copy(deviceRoot.matrixWorld).invert();
    const transform = new THREE.Matrix4();
    const quad = (a: THREE.Vector3, b: THREE.Vector3, width: number, fillKind = 0, maxHeight = 0, offset = 0) => {
      const dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz);
      if (length < .0001) return;
      const x = -dz / length * width / 2, z = dx / length * width / 2;
      const data = [a.x+x,a.y,a.z+z, a.x-x,a.y,a.z-z, b.x+x,b.y,b.z+z, b.x+x,b.y,b.z+z, a.x-x,a.y,a.z-z, b.x-x,b.y,b.z-z];
      vertices.push(...data); along.push(offset,offset,offset+length,offset+length,offset,offset+length); across.push(0,1,0,0,1,1);
      for (let i=0;i<6;i++) { fill.push(fillKind); heights.push(maxHeight); direction.push(1); }
    };
    deviceRoot.traverse(node => {
      const data = node.userData, line = data.centerline;
      const authored=data.network_paths_json;
      if(typeof authored==='string'){
        const paths=JSON.parse(authored) as Record<string,unknown>;
        for(const key of ['forward_supply','forward_delivery','reverse_supply','reverse_return']){
          const samples=paths[key];
          if(!Array.isArray(samples)||samples.length<2||!samples.every(p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite)))throw new Error(`Moonwater network has invalid ${key} samples.`);
          networkPaths[key]=samples;
        }
        networkReady=true;
      }
      if (Array.isArray(line) && line.length >= 2 && line.every(p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite))) {
        transform.multiplyMatrices(inverse, node.matrixWorld); const start = vertices.length / 3;
        let offset = 0;
        for (let i=1;i<line.length;i++) {
          p1.set(...line[i-1] as [number,number,number]).applyMatrix4(transform); p2.set(...line[i] as [number,number,number]).applyMatrix4(transform);
          quad(p1,p2,number(data,'water_width',.14),0,0,offset); offset += p1.distanceTo(p2);
        }
        const bay = Number(node.name.match(/channel_(\d)_shape/)?.[1] ?? 0) - 1;
        waterSurfaces.push({ start, count: vertices.length/3-start, bay, variant: string(data,'variant_value'), role: string(data,'water_role'), bridge: (p1.x+p2.x)/2<0?0:1 });
      }
      const bounds = data.water_bounds;
      if (Array.isArray(bounds) && bounds.length === 6 && bounds.every(Number.isFinite)) {
        const [x,y,z,width,height,depth] = bounds as number[]; const start = vertices.length / 3;
        p1.set(x,y,z-depth/2); p2.set(x,y,z+depth/2); quad(p1,p2,width,x>0?1:-1,height);
        waterSurfaces.push({ start, count: 6, bay: -1, variant: '', role: x>0?'reservoir-forward':'reservoir-reverse', bridge: -1 });
      }
    });
    if (!waterSurfaces.some(s=>s.bay===0) || !waterSurfaces.some(s=>s.bay===1) || !waterSurfaces.some(s=>s.bay===2)) throw new Error('Moonwater device has no three authored channel centerlines.');
    if(!networkReady)throw new Error('Moonwater device has no authored wheel-to-gate pipe network.');
    const geometry = new THREE.BufferGeometry(); ownedGeometries.add(geometry);
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    for (const [key,array] of [['aAlong',along],['aAcross',across],['aFill',fill],['aHeight',heights]] as const) geometry.setAttribute(key,new THREE.Float32BufferAttribute(array,1));
    waterEnabled = new Float32Array(vertices.length/3); waterDirections = new Float32Array(direction);
    geometry.setAttribute('aEnabled',new THREE.BufferAttribute(waterEnabled,1).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('aDirection',new THREE.BufferAttribute(waterDirections,1).setUsage(THREE.DynamicDrawUsage));
    const material = new THREE.ShaderMaterial({ vertexShader:WATER_VERTEX,fragmentShader:WATER_FRAGMENT,uniforms:{uTime:{value:0},uFlow:{value:0},uMotion:{value:1},uFillForward:{value:0},uFillReverse:{value:0},uColor:{value:new THREE.Color('#74d9f3')}},transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true });
    ownedMaterials.add(material); waterMesh = new THREE.Mesh(geometry,material); waterMesh.name='connected-moonwater-surfaces'; waterMesh.frustumCulled=false; waterMesh.userData.visualOnly=true; effects.add(waterMesh);
    const dropletsGeometry = new THREE.BufferGeometry(); ownedGeometries.add(dropletsGeometry);
    dropletsGeometry.setAttribute('position',new THREE.BufferAttribute(dropletPositions,3).setUsage(THREE.DynamicDrawUsage));
    dropletsGeometry.setAttribute('aAlpha',new THREE.BufferAttribute(dropletAlphas,1).setUsage(THREE.DynamicDrawUsage)); dropletsGeometry.setDrawRange(0,waterParticleCount);
    const dropletsMaterial = new THREE.ShaderMaterial({vertexShader:DROPLET_VERTEX,fragmentShader:DROPLET_FRAGMENT,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending});ownedMaterials.add(dropletsMaterial);
    dropletPoints=new THREE.Points(dropletsGeometry,dropletsMaterial);dropletPoints.name='bounded-connected-moonwater';dropletPoints.frustumCulled=false;dropletPoints.userData.visualOnly=true;effects.add(dropletPoints);
    dropletPoints.visible=false;
    // Shaded liquid volumes, never additive beams, travel inside the copper and
    // transparent inspection pipes along the exact authored network centerline.
    const packetGeometry=new THREE.SphereGeometry(.035,8,5);ownedGeometries.add(packetGeometry);
    const packetMaterial=new THREE.MeshStandardMaterial({color:'#75cde0',roughness:.13,metalness:0,transparent:true,opacity:.86,depthWrite:false});ownedMaterials.add(packetMaterial);
    liquidPackets=new THREE.InstancedMesh(packetGeometry,packetMaterial,48);liquidPackets.name='bounded-pipe-liquid-volumes';liquidPackets.instanceMatrix.setUsage(THREE.DynamicDrawUsage);liquidPackets.count=packetCount;liquidPackets.frustumCulled=false;liquidPackets.visible=false;liquidPackets.userData.visualOnly=true;effects.add(liquidPackets);
  }

  if (flameSignals.length) {
    const geometry = new THREE.PlaneGeometry(.24,.43);ownedGeometries.add(geometry);
    geometry.setAttribute('aAlpha',new THREE.InstancedBufferAttribute(flameAlphas,1).setUsage(THREE.DynamicDrawUsage));
    const material = new THREE.ShaderMaterial({vertexShader:FIRE_VERTEX,fragmentShader:FIRE_FRAGMENT,uniforms:{uTime:{value:0},uMotion:{value:1}},transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,blending:THREE.AdditiveBlending});ownedMaterials.add(material);
    flameMesh=new THREE.InstancedMesh(geometry,material,8);flameMesh.name='four-authored-basin-flames';flameMesh.frustumCulled=false;flameMesh.userData.visualOnly=true;
    const box=new THREE.Box3(), center=new THREE.Vector3(), matrix=new THREE.Matrix4(), inverse=new THREE.Matrix4();deviceRoot.updateWorldMatrix(true,true);inverse.copy(deviceRoot.matrixWorld).invert();
    for(let i=0;i<flameSignals.length&&i<4;i++) {box.setFromObject(flameSignals[i].node);box.getCenter(center);center.y=box.max.y+.20;center.applyMatrix4(inverse);
      for(let cross=0;cross<2;cross++){matrix.makeRotationY(cross*Math.PI/2);matrix.setPosition(center);flameMesh.setMatrixAt(i*2+cross,matrix);}}
    effects.add(flameMesh);
  }
  } catch(error) { releaseOwned();throw error; }

  const updateOpticalPose=()=>{
    if(!opticalMesh)return;
    deviceRoot.updateWorldMatrix(true,false);opticalInverse.copy(deviceRoot.matrixWorld).invert();
    for(const anchor of opticalAnchors){anchor.node.updateWorldMatrix(true,false);anchor.point.copy(anchor.local).applyMatrix4(anchor.node.matrixWorld).applyMatrix4(opticalInverse);}
    for(let i=0;i<4;i++){
      const a=opticalAnchors[i].point,b=opticalAnchors[i+1].point;
      opticalDirection.subVectors(b,a);const length=opticalDirection.length();opticalDirection.multiplyScalar(1/Math.max(.0001,length));
      opticalRotation.setFromUnitVectors(packetUp,opticalDirection);opticalCenter.addVectors(a,b).multiplyScalar(.5);opticalScale.set(opticalWidth,length,opticalWidth);opticalMatrix.compose(opticalCenter,opticalRotation,opticalScale);opticalMesh.setMatrixAt(i,opticalMatrix);
    }
    opticalMesh.instanceMatrix.needsUpdate=true;
  };

  const updateTargets = (next: RoomVisualState, snap: boolean) => {
    for (const binding of deviceMotions) {
      let target = binding.step && next.checkpoints[binding.step] ? 1 : 0;
      if (binding.role === 'dial') {target = (next.dialAngles[binding.control] ?? 0) / (binding.amount || Math.PI*2);
        if(!snap){while(target-binding.target>.5)target--;while(target-binding.target<-.5)target++;}}
      else if (binding.role === 'balance-beam') target = next.checkpoints['release-scale'] ? Math.max(-1,Math.min(1,(next.weightTotal-6)/7)) : 0;
      else if (binding.role === 'balance-pan') target = next.checkpoints['release-scale'] ? Math.max(-1,Math.min(1,(next.weightTotal-6)/7)) : 0;
      else if (binding.role === 'sequence-control') target = next.sequencePrefix.includes(binding.control) ? 1 : 0;
      if (binding.node.name === 'd05_float') target = next.water?.flowMode === 'forward' ? 1 : 0;
      binding.target = target;
      if (snap) { binding.current=target;binding.impulse=0;binding.impulseAge=0;place(binding,target); }
    }
    for (const channel of channels) {
      const value = next.controlValues[string(channel.userData,'state_control')];
      for(const child of channel.children) if(typeof child.userData.variant_value==='string') child.visible=child.userData.variant_value===value;
    }
    for (const signal of signals) {
      const active = signal.role==='lamp' ? next.lamps[signal.control] : signal.role==='memory' ? next.checkpoints[signal.step] : next.sequencePrefix.includes(signal.control);
      for(const material of signal.materials) {material.emissive.set(active?level.id===8?'#ffb462':spatial.palette.accent:'#000000');material.emissiveIntensity=active?.8:0;}
    }
    for (const slot of slots) {
      const chosen = slot.role==='arrangement-slot' ? next.installedSlots[slot.control] : level.id===4&&!slot.item ? next.selectedItems[slot.index] : slot.step&&next.checkpoints[slot.step]&&next.installedItems.includes(slot.item)?slot.item:null;
      for(const [id,model] of slot.models) model.visible=chosen===id;
    }
    for(let i=0;i<flameSignals.length&&i<4;i++) {const active=next.sequencePrefix.includes(flameSignals[i].control);flameAlphas[i*2]=flameAlphas[i*2+1]=active?1:0;}
    if(flameMesh)flameMesh.geometry.getAttribute('aAlpha').needsUpdate=true;
    if(opticalMesh){opticalActive=!!next.checkpoints['trace-beam']&&next.controlValues['mirror-1']==='east'&&next.controlValues['mirror-2']==='south'&&next.controlValues['mirror-3']==='west';opticalMesh.visible=opticalActive;if(opticalActive)updateOpticalPose();}
    if (next.water && waterMesh && waterEnabled && waterDirections) {
      const water=next.water;flowMode=water.flowMode;flowDirection=water.direction;connectedCount=water.connectedSegments.filter(Boolean).length;
      targetForward=water.flowMode==='forward'?1:0;targetReverse=water.flushed?1:0;
      if(snap){fillForward=targetForward;fillReverse=targetReverse;}
      pathCount=0;pathLength=0;
      const append=(points:readonly (readonly number[])[])=>{for(const p of points){const previous=(pathCount-1)*3;
        const gap=pathCount?Math.hypot(p[0]-pathPositions[previous],p[1]-pathPositions[previous+1],p[2]-pathPositions[previous+2]):0;
        if(pathCount&&gap<.0001)continue;if(pathCount===MAX_WATER_POINTS)throw new Error('Moonwater network point budget exceeded.');
        pathPositions[pathCount*3]=p[0];pathPositions[pathCount*3+1]=p[1];pathPositions[pathCount*3+2]=p[2];pathLength+=gap;pathDistances[pathCount]=pathLength;pathCount++;}};
      append(networkPaths[`${water.sourceRoute}_supply`]??[]);append(water.points);
      if(water.firstBreak===null)append(networkPaths[water.sourceRoute==='forward'?'forward_delivery':'reverse_return']??[]);
      for(const surface of waterSurfaces){
        let enabled=false;
        if(surface.bay>=0)enabled=water.wheelInstalled&&water.connectedSegments[surface.bay]&&surface.variant===next.values[surface.bay];
        else if(surface.role==='bridge')enabled=water.wheelInstalled&&water.connectedSegments[surface.bridge]&&water.connectedSegments[surface.bridge+1];
        else if(surface.role==='reservoir-forward')enabled=water.valveOpen;
        else if(surface.role==='reservoir-reverse')enabled=water.flushed;
        else if(surface.role===`${water.sourceRoute}_inlet`)enabled=water.wheelInstalled;
        else if(surface.role===`${water.sourceRoute}_outlet`)enabled=water.wheelInstalled&&water.firstBreak===null;
        const surfaceDirection=surface.bay>=0||surface.role==='bridge'?water.sourceRoute==='reverse'?-1:1:1;
        waterEnabled.fill(enabled?1:0,surface.start,surface.start+surface.count);waterDirections.fill(surfaceDirection,surface.start,surface.start+surface.count);
      }
      waterMesh.geometry.getAttribute('aEnabled').needsUpdate=true;waterMesh.geometry.getAttribute('aDirection').needsUpdate=true;waterMesh.material.uniforms.uFlow.value=water.flowMode==='stopped'?0:1;
    }
  };

  const stage: MechanicalStage = {
    get gatePassable(){return !disposed&&gatePassable;},get gateAnimating(){return !disposed&&gateAnimating;},get gateProgress(){return gateProgress;},
    syncState(state,animate=true){
      if(disposed)return;if(state===roomState)return;
      const next=deriveMechanicalState(level,state),previous=visual;const snap=!animate||!previous||reduced;
      updateTargets(next,snap);
      if(animate&&previous&&!snap&&next.sequencePrefix.length>previous.sequencePrefix.length){const pressed=next.sequencePrefix[next.sequencePrefix.length-1];for(const binding of deviceMotions)if(binding.role==='sequence-control'&&binding.control===pressed){binding.impulse=.7;binding.impulseAge=0;}}
      if(next.sequencePrefix.length===0)for(const binding of deviceMotions){binding.impulse=0;binding.impulseAge=0;}
      if(!previous||!animate){gateProgress=next.gate.solved?1:0;gateElapsed=next.gate.solved?config.gate.duration:0;gateAnimating=false;gatePassable=next.gate.solved;}
      else if(!next.gate.solved){gateProgress=0;gateElapsed=0;gateAnimating=false;gatePassable=false;}
      else if(!previous.gate.solved){gateElapsed=0;gateProgress=reduced?1:0;gateAnimating=!reduced;gatePassable=reduced;}
      for(const binding of gateMotions)place(binding,ease((gateProgress-binding.start)/Math.max(.001,binding.end-binding.start)));
      visual=next;roomState=state;
      if(animate&&previous&&!paused&&!reduced&&!previous.gate.solved&&next.gate.solved){gateRoot.updateWorldMatrix(true,false);const p=new THREE.Vector3().setFromMatrixPosition(gateRoot.matrixWorld);vfx.emit('activate',{x:p.x,y:1.2,z:p.z});}
      if(waterMesh){waterMesh.material.uniforms.uFillForward.value=fillForward;waterMesh.material.uniforms.uFillReverse.value=fillReverse;}
    },
    update(dt){
      if(disposed||paused||!visual)return;const step=delta(dt);if(step===0)return;
      if(!reduced)elapsed+=step;
      if(gateAnimating){gateElapsed=Math.min(config.gate.duration,gateElapsed+step);gateProgress=gateElapsed/config.gate.duration;gateAnimating=gateProgress<1;gatePassable=!gateAnimating;
        for(const binding of gateMotions)place(binding,ease((gateProgress-binding.start)/Math.max(.001,binding.end-binding.start)));}
      const blend=1-Math.exp(-EASE_RATE*step);
      for(const binding of deviceMotions){binding.current=reduced?binding.target:binding.current+(binding.target-binding.current)*blend;
        let impulse=0;if(binding.impulse>0&&!reduced){binding.impulseAge+=step;if(binding.impulseAge>=.35)binding.impulse=0;else impulse=Math.sin(Math.PI*binding.impulseAge/.35)*binding.impulse;}
        place(binding,binding.current+impulse);}
      // The recorded flush unlocks the route, while the physical sand plug must
      // actually withdraw before liquid can pass the outlet observation tube.
      let outletClear=true;for(const blocker of sandBlockers)if(blocker.current<.98)outletClear=false;
      const availableForward=outletClear?targetForward:0,availableReverse=outletClear?targetReverse:0;
      fillForward=reduced?availableForward:fillForward+(availableForward-fillForward)*blend;fillReverse=reduced?availableReverse:fillReverse+(availableReverse-fillReverse)*blend;
      if(waterMesh){const u=waterMesh.material.uniforms;u.uTime.value=elapsed;u.uFlow.value=flowDirection!==0&&outletClear?1:0;u.uFillForward.value=fillForward;u.uFillReverse.value=fillReverse;}
      if(flameMesh)flameMesh.material.uniforms.uTime.value=elapsed;
      if(opticalMesh&&opticalActive){updateOpticalPose();opticalMesh.material.uniforms.uTime.value=elapsed;}
      if(dropletPoints){dropletPoints.visible=!reduced&&flowDirection!==0&&outletClear&&pathCount>1&&pathLength>.01;
        if(dropletPoints.visible){for(let i=0;i<waterParticleCount;i++){const distance=((i/waterParticleCount)*pathLength+elapsed*.7)%pathLength;let segment=1;while(segment<pathCount-1&&pathDistances[segment]<distance)segment++;const before=(segment-1)*3,after=segment*3,t=(distance-pathDistances[segment-1])/Math.max(.0001,pathDistances[segment]-pathDistances[segment-1]);
            dropletPositions[i*3]=pathPositions[before]+(pathPositions[after]-pathPositions[before])*t;dropletPositions[i*3+1]=pathPositions[before+1]+(pathPositions[after+1]-pathPositions[before+1])*t;dropletPositions[i*3+2]=pathPositions[before+2]+(pathPositions[after+2]-pathPositions[before+2])*t;dropletAlphas[i]=.36;}
          dropletPoints.geometry.getAttribute('position').needsUpdate=true;dropletPoints.geometry.getAttribute('aAlpha').needsUpdate=true;}}
      if(liquidPackets){liquidPackets.visible=!reduced&&networkReady&&flowDirection!==0&&outletClear&&pathCount>1&&pathLength>.01;
        if(liquidPackets.visible){for(let i=0;i<packetCount;i++){const distance=((i/packetCount)*pathLength+elapsed*.7)%pathLength;let segment=1;while(segment<pathCount-1&&pathDistances[segment]<distance)segment++;
            const before=(segment-1)*3,after=segment*3,t=(distance-pathDistances[segment-1])/Math.max(.0001,pathDistances[segment]-pathDistances[segment-1]);
            packetPosition.set(pathPositions[before]+(pathPositions[after]-pathPositions[before])*t,pathPositions[before+1]+(pathPositions[after+1]-pathPositions[before+1])*t,pathPositions[before+2]+(pathPositions[after+2]-pathPositions[before+2])*t);
            packetDirection.set(pathPositions[after]-pathPositions[before],pathPositions[after+1]-pathPositions[before+1],pathPositions[after+2]-pathPositions[before+2]).normalize();packetRotation.setFromUnitVectors(packetUp,packetDirection);packetMatrix.compose(packetPosition,packetRotation,packetScale);liquidPackets.setMatrixAt(i,packetMatrix);}
          liquidPackets.instanceMatrix.needsUpdate=true;}}
    },
    setOptions(nextQuality,nextReduced){
      if(disposed)return;quality=nextQuality;
      reduced=nextReduced;waterParticleCount=quality==='high'?96:quality==='medium'?56:24;
      packetCount=quality==='high'?48:quality==='medium'?24:12;if(liquidPackets)liquidPackets.count=packetCount;
      dropletPoints?.geometry.setDrawRange(0,waterParticleCount);
      if(reduced){if(dropletPoints)dropletPoints.visible=false;if(liquidPackets)liquidPackets.visible=false;}
      if(waterMesh)waterMesh.material.uniforms.uMotion.value=reduced?0:1;if(flameMesh)flameMesh.material.uniforms.uMotion.value=reduced?0:1;
      if(opticalMesh){opticalWidth=quality==='high'?.014:quality==='medium'?.01:.007;opticalMesh.material.uniforms.uBrightness.value=quality==='low'?.6:quality==='high'?1.2:1;opticalMesh.material.uniforms.uMotion.value=reduced?0:1;if(opticalActive)updateOpticalPose();}
      if(reduced&&visual){updateTargets(visual,true);if(visual.gate.solved){gateProgress=1;gateAnimating=false;gatePassable=true;for(const binding of gateMotions)place(binding,ease((gateProgress-binding.start)/Math.max(.001,binding.end-binding.start)));}}
    },
    pause(next){if(!disposed)paused=next;},
    diagnostics(){return {levelId:level.id,gateProgress,gateAnimating,gatePassable,gateSeconds:config.gate.duration,elapsed,boundMotionNodes:gateMotions.length+deviceMotions.length,deviceMotionNodes:deviceMotions.length,installedSlots:slots.length,weightTotal:visual?.weightTotal??0,checkpointCount:visual?.checkpointCount??0,quality,reducedMotion:reduced,paused,flowMode,flowDirection,connectedWaterSegments:connectedCount,waterParticles:dropletPoints?.visible?waterParticleCount:0,waterLevel:fillForward,networkReady,networkPoints:pathCount,networkLength:pathLength,liquidVolumes:liquidPackets?.visible?packetCount:0,waterSurfaceDraws:waterMesh?1:0,opticalSegments:opticalActive?4:0,feedbackDrawCeiling:(waterMesh?3:0)+(flameMesh?1:0)+(opticalMesh?1:0),disposed};},
    dispose(){if(disposed)return;disposed=true;gateAnimating=false;gatePassable=false;releaseOwned();},
  };
  return stage;
}
