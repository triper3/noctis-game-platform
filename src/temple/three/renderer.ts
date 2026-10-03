import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { TempleLevel } from '../levels';
import type { TempleRoomState } from '../model';
import { getTempleSpatialLevel } from '../spatial-levels';
import type { TempleSpatialLevel } from '../spatial-levels';
import { canStand, findGroundPath, moveOnGround } from './navigation';
import type { GroundPoint, NavigationRoom } from './navigation';
import { TempleVfx } from './vfx';
import type { TempleEffectKind, VfxQuality } from './vfx';

const asset = (path: string) => `${import.meta.env.BASE_URL}${path}`;
interface Options { paused: boolean; inputEnabled: boolean; quality: VfxQuality; reducedMotion: boolean; markers: boolean }
interface Callbacks { onInteract(id: string): void; onFeedback(message: string): void; onNear(label: string): void; onProgress(message: string): void }
interface Anchor { id: string; label: string; position: THREE.Vector3; group: THREE.Group; marker: THREE.Sprite; item?: string }
const point = (p: readonly number[]) => new THREE.Vector3(p[0], p[1], p[2]);

export class TempleRenderer {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(45, 1, 0.15, 110);
  private controls: OrbitControls;
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private vfx: TempleVfx;
  private roomGroup = new THREE.Group();
  private staticGeometries: THREE.BufferGeometry[] = [];
  private labelMaterials: THREE.SpriteMaterial[] = [];
  private templates: GLTF[] = [];
  private assets = new Map<string, THREE.Object3D>();
  private roomMaterials = new Map<string,THREE.MeshStandardMaterial>();
  private mechanismTokens: THREE.Group[] = [];
  private avatar = new THREE.Group();
  private mixer?: THREE.AnimationMixer;
  private actions = new Map<string, THREE.AnimationAction>();
  private walking = false;
  private followCamera = true;
  private anchors = new Map<string, Anchor>();
  private spatial?: TempleSpatialLevel;
  private level?: TempleLevel;
  private state?: TempleRoomState;
  private nav: NavigationRoom = { width: 16, depth: 18, obstacles: [] };
  private path: GroundPoint[] = [];
  private pending = '';
  private near = '';
  private keys = new Set<string>();
  private stick = { x: 0, z: 0 };
  private options: Options = { paused: false, inputEnabled: true, quality: 'medium', reducedMotion: false, markers: true };
  private observer: ResizeObserver;
  private disposers: (() => void)[] = [];
  private disposed = false;
  private last = 0;
  private time = 0;
  private doorLeaves: THREE.Object3D[] = [];
  private environment: THREE.WebGLRenderTarget;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private statsTime = 0;
  private frameSamples: number[] = [];

  constructor(private host: HTMLDivElement, private callbacks: Callbacks) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.info.autoReset = false;
    host.append(this.renderer.domElement);
    this.camera.position.set(10.5, 13.5, 17);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 1.1, -0.4);
    this.controls.enableDamping = true;
    this.controls.enablePan = false;
    this.controls.minDistance = 7;
    this.controls.maxDistance = 28;
    this.controls.minPolarAngle = 0.3;
    this.controls.maxPolarAngle = Math.PI / 2.6;
    this.controls.mouseButtons = { LEFT: -1 as THREE.MOUSE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
    this.controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_ROTATE };
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.6, 0.4, 1.12);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.vfx = new TempleVfx(this.scene, { quality: 'medium', reducedMotion: false });
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnvironment = new RoomEnvironment();
    this.environment = pmrem.fromScene(roomEnvironment);
    this.scene.environment = this.environment.texture;
    this.scene.environmentIntensity = 0.62;
    roomEnvironment.dispose(); pmrem.dispose();
    this.scene.add(this.roomGroup, this.avatar);
    this.observer = new ResizeObserver(() => this.resize()); this.observer.observe(host); this.resize();
    this.bindInput();
    this.renderer.setAnimationLoop(t => this.frame(t));
  }

  async initialize() {
    const loader = new GLTFLoader();
    for (const [i, file] of ['environment-kit.glb', 'relic-kit.glb', 'traveler.glb'].entries()) {
      this.callbacks.onProgress(`构筑殿堂与旅人 · ${i + 1} / 3`);
      const gltf = await loader.loadAsync(asset(`models/temple3d/${file}`));
      if (this.disposed) { this.disposeAsset(gltf.scene); return; }
      this.templates.push(gltf);
      for (const child of gltf.scene.children) this.assets.set(child.name, child);
      if (file === 'traveler.glb') {
        const hero = cloneSkeleton(gltf.scene);
        this.avatar.add(hero);
        hero.traverse(o => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
        this.mixer = new THREE.AnimationMixer(hero);
        for (const clip of gltf.animations) this.actions.set(clip.name.toLowerCase(), this.mixer.clipAction(clip));
        this.actions.get('idle')?.play();
      }
    }
  }

  setOptions(next: Options) {
    const qualityChanged = this.options.quality !== next.quality;
    this.options = { ...next };
    this.controls.enabled = next.inputEnabled && !next.paused;
    this.vfx.setOptions({ quality: next.quality, reducedMotion: next.reducedMotion });
    this.vfx.setPaused(next.paused);
    if (!next.inputEnabled || next.paused) { this.keys.clear(); this.stick = { x: 0, z: 0 }; this.path = []; this.pending = ''; }
    for (const a of this.anchors.values()) a.marker.visible = next.markers;
    if (qualityChanged) this.resize();
    this.renderer.shadowMap.enabled = next.quality !== 'low';
    this.bloom.strength = next.reducedMotion ? 0.32 : next.quality === 'high' ? 0.72 : 0.48;
  }

  setLevel(level: TempleLevel, state: TempleRoomState) {
    if (this.disposed) return;
    this.state = state;
    if (this.level?.id === level.id) { this.updateState(); return; }
    this.level = level; this.spatial = getTempleSpatialLevel(level.id);
    this.nav = { width: this.spatial.size.width, depth: this.spatial.size.depth, obstacles: this.spatial.collisions };
    this.clearRoom();
    const data = this.spatial, p = data.palette;
    this.scene.background = new THREE.Color(p.fog);
    this.scene.fog = new THREE.FogExp2(p.fog, level.id < 3 ? 0.013 : 0.024);
    this.roomGroup.add(new THREE.HemisphereLight(data.ambient.color, p.floor, data.ambient.intensity * 0.72));
    const sun = new THREE.DirectionalLight(level.id < 3 ? '#f1d6a0' : '#c5d8ff', level.id < 3 ? 1.8 : 1.35);
    sun.position.set(-5, 12, 5); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 11, bottom: -11, near: 1, far: 35 });
    sun.shadow.normalBias = 0.035; this.roomGroup.add(sun);
    const staticGroup = new THREE.Group();
    const add = (name: string, position: number[], scale: number[] = [1,1,1], rotation = 0) => {
      const object = this.template(name); object.position.copy(point(position)); object.scale.set(scale[0],scale[1],scale[2]); object.rotation.y = rotation; staticGroup.add(object); return object;
    };
    for (let x = -data.size.width / 2 + 1; x < data.size.width / 2; x += 2) for (let z = -data.size.depth / 2 + 1; z < data.size.depth / 2; z += 2) add('floor_tile', [x,0,z]);
    for (let x = -7; x <= 7; x += 2) { if (Math.abs(x) > 2) add('wall',[x,0,-data.size.depth/2], [1,1.15,1]); }
    // An open foreground keeps the character readable; arches frame the deeper rooms.
    for (const x of [-6.7,6.7]) for (const z of [-4.75,4.25]) add('column',[x,0,z],[1, level.id >= 7 ? 1.35 : 1.05,1]);
    add('arch',data.exit,[1.15,1.12,1]);
    for (const d of data.decorations) {
      const names = { pillar:'column', root:'root', crystal:'crystal', mirror:'mirror', water:'water_basin', bookshelf:'bookshelf', brazier:'brazier', obelisk:'obelisk', orbit:'portal_ring', fracture:'crystal' };
      add(names[d.kind],d.position,d.scale,d.rotation);
    }
    if (data.theme === 'moss') add('root',[-7,0,1],[1.3,1,1.6]);
    if (data.theme === 'mural') for (const x of [-5,5]) add('rune_stone',[x,0,-7],[1.3,2.6,0.6]);
    if (data.theme === 'observatory' || data.theme === 'heart') add('portal_ring',[0,4,-7],[2.3,2.3,2.3]);
    if (data.theme === 'ritual') for (const x of [-4,4]) add('statue',[x,0,-6],[1,1.4,1]);
    this.bakeStatic(staticGroup);
    const door = this.template('door'); door.position.copy(point(data.exit)); this.roomGroup.add(door);
    this.doorLeaves = [];
    door.traverse(o => { if (o.name === 'door_left' || o.name === 'door_right') { o.userData.closedX = o.position.x; this.doorLeaves.push(o); } });
    this.anchor('@exit', '封印之门', point(data.exit), door);
    const deviceNames = { key:'altar', sequence:'rune_stone', dials: level.id === 3 ? 'mirror' : level.id === 5 ? 'water_basin' : 'star_dial', selection:'balance', toggle:'lantern', arrangement:'altar' };
    const device = this.template(deviceNames[level.mechanism.kind]); device.position.copy(point(data.mechanism)); this.roomGroup.add(device);
    this.anchor('@mechanism', level.mechanism.title, point(data.mechanism), device);
    this.mechanismTokens=[];
    for(let i=0;i<level.mechanism.controls.length;i++){
      const token=this.template(level.id===3?'mirror':'rune_stone');token.scale.setScalar(level.id===3?0.42:0.2);const angle=i/level.mechanism.controls.length*Math.PI*2;token.position.set(data.mechanism[0]+Math.sin(angle)*1.05,level.id===3?0.85:0.65,data.mechanism[2]+Math.cos(angle)*1.05);
      token.traverse(o=>{o.userData.interaction='@mechanism';if(o instanceof THREE.Mesh){const m=(o.material as THREE.MeshStandardMaterial).clone();o.material=m;o.userData.ownedMaterial=true;}});this.roomGroup.add(token);this.mechanismTokens.push(token);
    }
    for (const h of level.hotspots) {
      const pos = point(data.hotspots[h.id]);
      const group = new THREE.Group(); group.position.copy(pos);
      if (h.item) {
        const pedestal = this.template('altar'); pedestal.scale.setScalar(0.38); group.add(pedestal);
        const item = this.template(h.item.id); item.position.y = 0.69; item.scale.setScalar(1.7); item.userData.relic = true; group.add(item);
      } else {
        const name = /守|像|祭司/.test(h.label) ? 'statue' : /镜/.test(h.label) ? 'mirror' : /水|盆/.test(h.label) ? 'water_basin' : /灯/.test(h.label) ? 'lantern' : 'rune_stone';
        const prop = this.template(name); prop.scale.setScalar(name === 'statue' ? 0.85 : 0.7); group.add(prop);
      }
      this.roomGroup.add(group); this.anchor(h.id,h.label,pos,group,h.item?.id);
      this.vfx.setAura(`hotspot-${h.id}`,{x:pos.x,y:0.08,z:pos.z},{color:p.accent,radius:0.64,active:true});
    }
    const torches: THREE.Vector3[] = [];
    for (const source of data.emitters) {
      const emitter = this.template(source.type === 'star' ? 'crystal' : source.type); emitter.scale.setScalar(0.55); emitter.position.copy(point(source.position));
      emitter.traverse(o => { if (o instanceof THREE.Mesh) { const m = (o.material as THREE.MeshStandardMaterial).clone(); m.emissive?.set(source.color); m.emissiveIntensity = 1.8; o.material = m; o.userData.ownedMaterial = true; } });
      const light = new THREE.PointLight(source.color,source.intensity,source.range,2); emitter.add(light); this.roomGroup.add(emitter); torches.push(point(source.position));
    }
    this.vfx.setAmbient({ color:p.accent,stage:level.id,door:{x:data.exit[0],y:2.3,z:data.exit[2]},torches });
    this.resetPlayer(); this.updateState();
    this.setCameraFollow(this.followCamera);
    this.callbacks.onFeedback(level.story);
  }

  private template(name: string): THREE.Group {
    const root = new THREE.Group();
    const source = this.assets.get(name) ?? this.assets.get(name === 'bookshelf' ? 'chest' : 'rune_stone');
    if (source) { const clone = source.clone(true); clone.position.set(0,0,0); root.add(clone); }
    root.traverse(o => { if (o instanceof THREE.Mesh) {
      o.castShadow = true; o.receiveShadow = true;
      if(this.spatial && !Array.isArray(o.material) && o.material instanceof THREE.MeshStandardMaterial && ['MIT Material Maker weathered temple wall','Stone','DarkStone'].includes(o.material.name)){
        const role=name==='floor_tile'?'floor':name==='wall'?'wall':'stone';const key=`${o.material.uuid}-${role}`;let m=this.roomMaterials.get(key);
        if(!m){m=o.material.clone();const tint=new THREE.Color(this.spatial.palette[role]).lerp(new THREE.Color('#c1c7b7'),role==='stone'?0.45:0.28);m.color.multiply(tint);this.roomMaterials.set(key,m);}o.material=m;
      }
    } });
    return root;
  }

  private bakeStatic(source: THREE.Group) {
    source.updateMatrixWorld(true);
    const buckets = new Map<THREE.Material,THREE.BufferGeometry[]>();
    source.traverse(o => {
      if (!(o instanceof THREE.Mesh) || Array.isArray(o.material)) return;
      let geometry = o.geometry.clone().applyMatrix4(o.matrixWorld);
      if (geometry.index) { const expanded = geometry.toNonIndexed(); geometry.dispose(); geometry = expanded; }
      for (const key of Object.keys(geometry.attributes)) if (!['position','normal','uv'].includes(key)) geometry.deleteAttribute(key);
      if (!geometry.attributes.normal) geometry.computeVertexNormals();
      if (!geometry.attributes.uv) geometry.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count * 2),2));
      const list = buckets.get(o.material) ?? []; list.push(geometry); buckets.set(o.material,list);
    });
    for (const [material,list] of buckets) {
      const combined = mergeGeometries(list,false); list.forEach(g=>g.dispose());
      if (combined) { const mesh = new THREE.Mesh(combined,material); mesh.castShadow = true; mesh.receiveShadow = true; this.roomGroup.add(mesh); this.staticGeometries.push(combined); }
    }
  }

  private anchor(id: string,label: string,position: THREE.Vector3,group: THREE.Group,item?: string) {
    group.traverse(o=>{ o.userData.interaction = id; });
    const canvas = document.createElement('canvas'); canvas.width = 384; canvas.height = 96;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'rgba(8,17,24,.88)'; ctx.beginPath(); ctx.roundRect(8,12,368,72,20); ctx.fill();
    ctx.strokeStyle = '#d3dfad'; ctx.lineWidth = 2; ctx.stroke(); ctx.fillStyle = '#f4f2d7'; ctx.font = '26px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label,192,48);
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.SpriteMaterial({map:texture,depthTest:false,transparent:true}); this.labelMaterials.push(material);
    const marker = new THREE.Sprite(material); marker.position.copy(position).add(new THREE.Vector3(0,id==='@exit'?4.1:id==='@mechanism'?2.1:2.2,0)); marker.scale.set(2.8,0.7,1); marker.renderOrder = 20; marker.visible = this.options.markers;
    this.roomGroup.add(marker); this.anchors.set(id,{id,label,position,group,marker,item});
  }

  private updateState() {
    if (!this.state || !this.level || !this.spatial) return;
    const state = this.state, p = this.spatial.palette;
    for (const a of this.anchors.values()) {
      if (a.item) {
        const collected = state.collected.includes(a.item);
        const revealed=this.level.hotspots.find(h=>h.id===a.id)?.requiredSteps?.every(id=>state.sceneSteps.includes(id))??true;
        for (const child of a.group.children) if (child.userData.relic) child.visible = !collected&&revealed;
        this.vfx.setAura(`hotspot-${a.id}`,{x:a.position.x,y:0.08,z:a.position.z},{color:collected?p.secondary:p.accent,radius:collected?0.28:0.65,active:!collected});
      }
    }
    const device = this.anchors.get('@mechanism')!;
    this.vfx.setAura('mechanism',{x:device.position.x,y:0.12,z:device.position.z},{color:state.solved?'#ffe2a5':p.accent,radius:1.5,active:true});
    this.vfx.setBeam('seal',device.position.clone().add(new THREE.Vector3(0,1.25,0)),point(this.spatial.exit).add(new THREE.Vector3(0,2.3,0)),state.solved?'#ffe2b3':p.secondary,state.solved);
    if(state.cleared)this.vfx.removeAura('__temple-door');
    const activated = state.sceneSteps?.length ?? 0;
    for(const step of this.level.sceneInteractions){const a=this.anchors.get(step.hotspotId);if(a)this.vfx.setBeam(`step-${step.id}`,a.position.clone().add(new THREE.Vector3(0,0.9,0)),device.position.clone().add(new THREE.Vector3(0,1,0)),p.accent,state.sceneSteps.includes(step.id));}
    this.mechanismTokens.forEach((token,i)=>{
      const control=this.level!.mechanism.controls[i];const options=control.options??this.level!.mechanism.options;
      const value=this.level!.mechanism.kind==='sequence'?state.mechanism[i]:this.level!.mechanism.kind==='selection'||this.level!.mechanism.kind==='toggle'?(state.mechanism.includes(control.id)?control.id:'empty'):state.mechanism[i];
      const active=value!==undefined&&value!=='empty';token.userData.turn=(Math.max(0,options.findIndex(o=>o.value===value))/Math.max(1,options.length))*Math.PI*2;
      token.traverse(o=>{if(o instanceof THREE.Mesh&&o.userData.ownedMaterial){const m=o.material as THREE.MeshStandardMaterial;m.emissive.set(state.solved?'#ffdb92':p.accent);m.emissiveIntensity=active?0.6:0.04;}});
    });
    this.host.dataset.sceneSteps = String(activated);
    this.host.dataset.solved = String(state.solved);
    this.host.dataset.mechanism = state.mechanism.join(',');
  }

  resetPlayer() {
    if (!this.spatial) return;
    this.avatar.position.copy(point(this.spatial.spawn)); this.avatar.rotation.y = Math.PI; this.path = []; this.pending = ''; this.keys.clear();
  }
  setCameraFollow(follow:boolean){this.followCamera=follow;if(follow){this.controls.target.copy(this.avatar.position).add(new THREE.Vector3(0,1.1,-0.65));this.camera.position.copy(this.avatar.position).add(new THREE.Vector3(6.2,7.3,9.2));}else{this.camera.position.set(10.5,13.5,17);this.controls.target.set(0,1,-0.5);}this.controls.update();}
  setStick(x:number,z:number) { if (this.options.inputEnabled) { this.stick={x,z}; this.path=[]; this.pending=''; } }
  goTo(id:string) {
    if (this.disposed || !this.options.inputEnabled || this.options.paused) return;
    const anchor = this.anchors.get(id); if (!anchor) return;
    const distance = Math.hypot(this.avatar.position.x-anchor.position.x,this.avatar.position.z-anchor.position.z);
    if (distance < 2.2) { this.callbacks.onInteract(id); return; }
    const target = { x:anchor.position.x,z:anchor.position.z + (id==='@exit'?1.7:1.25) };
    this.path = findGroundPath(this.nav,this.avatar.position,target); this.pending = this.path.length?id:'';
    this.callbacks.onFeedback(this.path.length?`正在靠近${anchor.label}…`:'这条路被石柱挡住了，换一个方向靠近。');
  }
  emit(kind:TempleEffectKind,id='@mechanism') {
    const origin = this.anchors.get(id)?.position.clone().add(new THREE.Vector3(0,0.9,0)) ?? this.avatar.position.clone().add(new THREE.Vector3(0,1,0));
    this.vfx.emit(kind,origin,this.avatar.position.clone().add(new THREE.Vector3(0,1.2,0)));
  }
  interactNearby() { if (this.near && this.options.inputEnabled) this.callbacks.onInteract(this.near); }

  private layoutMarkers() {
    this.camera.updateMatrixWorld();
    const occupied: {left:number;right:number;top:number;bottom:number}[]=[];
    const anchors=[...this.anchors.values()].sort((a,b)=>{
      const priority=(id:string)=>id==='@mechanism'?0:id==='@exit'?1:2;
      return priority(a.id)-priority(b.id)||a.position.distanceToSquared(this.avatar.position)-b.position.distanceToSquared(this.avatar.position);
    });
    const focal=this.host.clientHeight/(2*Math.tan(THREE.MathUtils.degToRad(this.camera.fov/2)));
    for(const anchor of anchors){
      const marker=anchor.marker,p=marker.position.clone().project(this.camera),distance=marker.position.distanceTo(this.camera.position);
      const x=(p.x+1)*this.host.clientWidth/2,y=(1-p.y)*this.host.clientHeight/2,w=marker.scale.x*focal/distance,h=marker.scale.y*focal/distance;
      const rect={left:x-w/2-5,right:x+w/2+5,top:y-h/2-4,bottom:y+h/2+4};
      const visible=this.options.markers&&p.z>-1&&p.z<1&&rect.right>0&&rect.left<this.host.clientWidth&&rect.bottom>0&&rect.top<this.host.clientHeight&&!occupied.some(r=>rect.left<r.right&&rect.right>r.left&&rect.top<r.bottom&&rect.bottom>r.top);
      marker.visible=visible;if(visible)occupied.push(rect);
    }
  }

  private frame(now:number) {
    if (this.disposed) return;
    const realDt = this.last?(now-this.last)/1000:0; const dt=Math.min(realDt,0.05); this.last = now;
    if (document.hidden) return;
    if (!this.options.paused) {
      this.time+=dt;
      const beforeX=this.avatar.position.x,beforeZ=this.avatar.position.z;
      if (this.options.inputEnabled) {
        let dx=(this.keys.has('d')||this.keys.has('arrowright')?1:0)-(this.keys.has('a')||this.keys.has('arrowleft')?1:0)+this.stick.x;
        let dz=(this.keys.has('s')||this.keys.has('arrowdown')?1:0)-(this.keys.has('w')||this.keys.has('arrowup')?1:0)+this.stick.z;
        if (dx||dz) {
          this.path=[];this.pending=''; const length=Math.hypot(dx,dz); dx/=length;dz/=length;
          const yaw=this.controls.getAzimuthalAngle(); const worldX=dx*Math.cos(yaw)+dz*Math.sin(yaw),worldZ=-dx*Math.sin(yaw)+dz*Math.cos(yaw);
          const next=moveOnGround(this.nav,this.avatar.position,worldX*dt*3.5,worldZ*dt*3.5);this.avatar.position.set(next.x,0,next.z);
        } else if(this.path.length) {
          const waypoint=this.path[0]; const distance=Math.hypot(waypoint.x-beforeX,waypoint.z-beforeZ);
          if(distance<0.08)this.path.shift();else { const step=Math.min(distance,dt*4.4); const next=moveOnGround(this.nav,this.avatar.position,(waypoint.x-beforeX)/distance*step,(waypoint.z-beforeZ)/distance*step); this.avatar.position.set(next.x,0,next.z); }
          if(this.pending) { const a=this.anchors.get(this.pending)!; const distanceToObject=Math.hypot(this.avatar.position.x-a.position.x,this.avatar.position.z-a.position.z);if(distanceToObject<2.0 || !this.path.length) { const id=this.pending;this.pending='';this.path=[];if(distanceToObject<2.2)this.callbacks.onInteract(id);else this.callbacks.onFeedback('还未到达物件附近，请绕过装置继续靠近。'); } }
        }
      }
      const speed=Math.hypot(this.avatar.position.x-beforeX,this.avatar.position.z-beforeZ);
      if(speed>0.0001){const desired=Math.atan2(this.avatar.position.x-beforeX,this.avatar.position.z-beforeZ);this.avatar.rotation.y+=Math.atan2(Math.sin(desired-this.avatar.rotation.y),Math.cos(desired-this.avatar.rotation.y))*Math.min(1,dt*10);}
      const walking=speed>0.0001;
      if(walking!==this.walking) { const next=this.actions.get(walking?'walk':'idle'),old=this.actions.get(this.walking?'walk':'idle');next?.reset().play(); if(next&&old)old.crossFadeTo(next,0.2,false);this.walking=walking; }
      this.mixer?.update(dt); this.vfx.update(dt,this.time);
      for(const token of this.mechanismTokens)token.rotation.y=THREE.MathUtils.damp(token.rotation.y,Number(token.userData.turn)||0,5,dt);
      const doorProgress=this.state?.cleared?1:0;
      for(const leaf of this.doorLeaves)leaf.position.x=THREE.MathUtils.damp(leaf.position.x,Number(leaf.userData.closedX)+(leaf.name==='door_left'?-1.6:1.6)*doorProgress,4,dt);
      let near=''; let best=2.5;
      for(const anchor of this.anchors.values()) { const distance=this.avatar.position.distanceTo(anchor.position);if(distance<best){near=anchor.id;best=distance;} }
      if(near!==this.near){this.near=near;this.callbacks.onNear(this.anchors.get(near)?.label??'');}
    }
    if(!this.options.paused){
      if(this.followCamera&&this.level){const dx=(this.avatar.position.x-this.controls.target.x)*Math.min(1,dt*6),dz=(this.avatar.position.z-0.65-this.controls.target.z)*Math.min(1,dt*6);this.controls.target.x+=dx;this.controls.target.z+=dz;this.camera.position.x+=dx;this.camera.position.z+=dz;}
      this.controls.update();
      this.layoutMarkers();
    }
    this.renderer.info.reset();
    if(this.options.quality==='low')this.renderer.render(this.scene,this.camera);else this.composer.render();
    this.host.dataset.playerX=this.avatar.position.x.toFixed(2);this.host.dataset.playerZ=this.avatar.position.z.toFixed(2);
    if(realDt)this.frameSamples.push(realDt*1000);
    if(now-this.statsTime>1500){this.statsTime=now;this.host.dataset.drawCalls=String(this.renderer.info.render.calls);this.host.dataset.triangles=String(this.renderer.info.render.triangles);this.host.dataset.frameMs=(this.frameSamples.reduce((a,b)=>a+b,0)/Math.max(1,this.frameSamples.length)).toFixed(1);this.frameSamples=[];}
  }

  private bindInput() {
    const listen=(target:EventTarget,name:string,fn:EventListener)=>{target.addEventListener(name,fn);this.disposers.push(()=>target.removeEventListener(name,fn));};
    listen(window,'keydown',(event)=>{ const e=event as KeyboardEvent;if(!this.options.inputEnabled||this.options.paused||e.altKey||e.ctrlKey||e.metaKey)return;if(e.target instanceof HTMLElement&&e.target.matches('input,textarea,select,button'))return;const key=e.key.toLowerCase();if(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright','e'].includes(key)){e.preventDefault();if(key==='e'&&!e.repeat)this.interactNearby();else this.keys.add(key);} });
    listen(window,'keyup',event=>this.keys.delete((event as KeyboardEvent).key.toLowerCase()));
    listen(window,'blur',()=>{this.keys.clear();this.stick={x:0,z:0};});
    listen(document,'visibilitychange',()=>{if(document.hidden){this.keys.clear();this.stick={x:0,z:0};}this.last=0;});
    listen(this.host,'contextmenu',e=>e.preventDefault());
    let start={x:0,y:0};
    listen(this.renderer.domElement,'pointerdown',event=>{const e=event as PointerEvent;start={x:e.clientX,y:e.clientY};this.host.focus({preventScroll:true});});
    listen(this.renderer.domElement,'pointerup',event=>{
      const e=event as PointerEvent;if(!this.options.inputEnabled||this.options.paused||e.button!==0||Math.hypot(start.x-e.clientX,start.y-e.clientY)>9)return;
      const bounds=this.renderer.domElement.getBoundingClientRect();this.pointer.set((e.clientX-bounds.left)/bounds.width*2-1,-(e.clientY-bounds.top)/bounds.height*2+1);this.raycaster.setFromCamera(this.pointer,this.camera);
      const hits=this.raycaster.intersectObjects([...this.anchors.values()].map(a=>a.group),true);
      const hit=hits.find(h=>h.object.visible&&h.object.userData.interaction);if(hit){this.goTo(hit.object.userData.interaction);return;}
      const ground=new THREE.Vector3();if(this.raycaster.ray.intersectPlane(this.floorPlane,ground)&&canStand(this.nav,ground)){this.path=findGroundPath(this.nav,this.avatar.position,ground);this.pending='';}
    });
    listen(this.renderer.domElement,'webglcontextlost',e=>{e.preventDefault();this.callbacks.onProgress('图形上下文已丢失。请刷新页面恢复三维场景，游戏进度已保存。');});
  }
  private resize(){const w=Math.max(1,this.host.clientWidth),h=Math.max(1,this.host.clientHeight);const ratio=Math.min(window.devicePixelRatio,this.options.quality==='high'?1.65:this.options.quality==='medium'?1.25:1);this.renderer.setPixelRatio(ratio);this.renderer.setSize(w,h,false);this.composer.setPixelRatio(ratio);this.composer.setSize(w,h);this.vfx.setViewport(h,ratio);this.camera.aspect=w/h;this.camera.updateProjectionMatrix();}
  private clearRoom(){this.vfx.clear();this.path=[];this.pending='';this.near='';this.callbacks.onNear('');this.anchors.clear();for(const geometry of this.staticGeometries)geometry.dispose();this.staticGeometries=[];for(const material of this.labelMaterials){material.map?.dispose();material.dispose();}this.labelMaterials=[];this.roomGroup.traverse(o=>{if(o instanceof THREE.Mesh&&o.userData.ownedMaterial)(o.material as THREE.Material).dispose();if(o instanceof THREE.DirectionalLight||o instanceof THREE.SpotLight||o instanceof THREE.PointLight)o.shadow.dispose();});this.roomGroup.clear();for(const material of this.roomMaterials.values())material.dispose();this.roomMaterials.clear();this.mechanismTokens=[];}
  private disposeAsset(root:THREE.Object3D){const geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>(),textures=new Set<THREE.Texture>();root.traverse(o=>{if(o instanceof THREE.Mesh){geometries.add(o.geometry);for(const material of Array.isArray(o.material)?o.material:[o.material]){materials.add(material);for(const value of Object.values(material))if(value instanceof THREE.Texture)textures.add(value);}}});geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());}
  dispose(){if(this.disposed)return;this.disposed=true;this.renderer.setAnimationLoop(null);this.disposers.forEach(fn=>fn());this.observer.disconnect();this.controls.dispose();this.mixer?.stopAllAction();if(this.mixer)this.mixer.uncacheRoot(this.mixer.getRoot());const skeletons=new Set<THREE.Skeleton>();this.avatar.traverse(o=>{if(o instanceof THREE.SkinnedMesh)skeletons.add(o.skeleton);});skeletons.forEach(s=>s.dispose());this.clearRoom();this.vfx.dispose();for(const gltf of this.templates)this.disposeAsset(gltf.scene);this.environment.dispose();this.composer.passes.forEach(pass=>pass.dispose());this.composer.dispose();this.renderer.dispose();this.renderer.domElement.remove();}
}
