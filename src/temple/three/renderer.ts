import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshBVH, acceleratedRaycast, disposeBoundsTree } from 'three-mesh-bvh';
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
import { advanceGroundWaypoint, canStand, findGroundPath, moveOnGround } from './navigation';
import type { GroundPoint, NavigationRoom } from './navigation';
import { TempleVfx } from './vfx';
import type { TempleEffectKind, VfxQuality } from './vfx';
import { applyFirstPersonLook, cameraRelativeMovement, FIRST_PERSON_EYE_HEIGHT, FIRST_PERSON_FOV, FIRST_PERSON_REACH, firstPersonFocusScore, lookAtFirstPerson } from './first-person';
import type { FirstPersonLook } from './first-person';
import { getCinematicArchitecture, getCinematicGateCollisions, getFoldedShutterCollisions } from './cinematic-architecture';
import { createCinematicEnvironment } from './cinematic-environment';
import type { CinematicEnvironment } from './cinematic-environment';
import { getCinematicConfig } from './cinematic-config';
import { TempleOcclusionPass } from './temple-occlusion-pass';
import { createMechanicalStage } from './mechanical-stage';
import type { MechanicalStage } from './mechanical-stage';
import { getMechanicalConfig } from './mechanics-state';

const asset = (path: string) => `${import.meta.env.BASE_URL}${path}`;
interface Options { paused: boolean; inputEnabled: boolean; keepPointerLocked: boolean; quality: VfxQuality; reducedMotion: boolean; markers: boolean }
interface Callbacks { onInteract(id: string): void; onFeedback(message: string): void; onNear(label: string): void; onProgress(message: string): void; onPointerLock(locked: boolean): void; onPointerUnlock(): void }
interface Anchor { id: string; label: string; position: THREE.Vector3; focus: THREE.Vector3; group: THREE.Group; marker: THREE.Sprite; item?: string }
const point = (p: readonly number[]) => new THREE.Vector3(p[0], p[1], p[2]);

export class TempleRenderer {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FIRST_PERSON_FOV, 1, 0.06, 110);
  private look: FirstPersonLook = { yaw: 0, pitch: 0 };
  private drag: { id: number; x: number; y: number; startX: number; startY: number; moved: boolean } | null = null;
  private lastFocus = 0;
  private interactionBusy = false;
  private intentionalUnlock = false;
  private pointerRequestPending = false;
  private interactionUntil = 0;
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private occlusion: TempleOcclusionPass;
  private atmosphere?: CinematicEnvironment;
  private vfx: TempleVfx;
  private roomGroup = new THREE.Group();
  private roomRayMeshes: THREE.Mesh[] = [];
  private staticGeometries: THREE.BufferGeometry[] = [];
  private labelMaterials: THREE.SpriteMaterial[] = [];
  private templates: GLTF[] = [];
  private assets = new Map<string, THREE.Object3D>();
  private roomMaterials = new Map<string,THREE.MeshStandardMaterial>();
  private mechanics?: MechanicalStage;
  private mechanicalGate?: THREE.Group;
  private physicalCollisions: TempleSpatialLevel['collisions'] = [];
  private avatar = new THREE.Group();
  private mixer?: THREE.AnimationMixer;
  private actions = new Map<string, THREE.AnimationAction>();
  private walking = false;
  private anchors = new Map<string, Anchor>();
  private spatial?: TempleSpatialLevel;
  private level?: TempleLevel;
  private state?: TempleRoomState;
  private nav: NavigationRoom = { width: 16, depth: 18, obstacles: [] };
  private path: GroundPoint[] = [];
  private pending = '';
  private triedApproaches = new Set<string>();
  private near = '';
  private keys = new Set<string>();
  private stick = { x: 0, z: 0 };
  private options: Options = { paused: true, inputEnabled: false, keepPointerLocked: false, quality: 'medium', reducedMotion: false, markers: true };
  private observer: ResizeObserver;
  private disposers: (() => void)[] = [];
  private disposed = false;
  private last = 0;
  private time = 0;
  private environment: THREE.WebGLRenderTarget;
  private raycaster = new THREE.Raycaster();
  private centerPointer = new THREE.Vector2(0, 0);
  private statsTime = 0;
  private frameSamples: number[] = [];
  private needsRender = true;

  constructor(private host: HTMLDivElement, private callbacks: Callbacks) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.93;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.info.autoReset = false;
    host.append(this.renderer.domElement);
    this.camera.rotation.order = 'YXZ';
    this.raycaster.firstHitOnly = true;
    this.camera.position.set(0, FIRST_PERSON_EYE_HEIGHT, 6.8);
    this.avatar.visible = false;
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.occlusion = new TempleOcclusionPass(this.scene,this.camera);
    this.occlusion.enabled = false;
    this.composer.addPass(this.occlusion);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.6, 0.4, 1.12);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.vfx = new TempleVfx(this.scene, { quality: 'medium', reducedMotion: false });
    this.vfx.group.userData.visualOnly = true;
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
    for (const [i, file] of ['temple3d/environment-kit.glb', 'temple3d/relic-kit.glb', 'temple3d/traveler.glb', 'temple-cinematic/environment-kit.glb', 'temple-mechanics/mechanics-kit.glb'].entries()) {
      this.callbacks.onProgress(`构筑神庙、遗物与机关 · ${i + 1} / 5`);
      const gltf = await loader.loadAsync(asset(`models/${file}`));
      if (this.disposed) { this.disposeAsset(gltf.scene); return; }
      this.templates.push(gltf);
      for (const child of gltf.scene.children) this.assets.set(child.name, child);
      if (file === 'temple3d/traveler.glb') {
        const hero = cloneSkeleton(gltf.scene);
        this.avatar.add(hero);
        hero.traverse(o => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; } });
        this.mixer = new THREE.AnimationMixer(hero);
        for (const clip of gltf.animations) this.actions.set(clip.name.toLowerCase(), this.mixer.clipAction(clip));
        this.actions.get('idle')?.play();
      }
    }
    for (let id = 1; id <= 10; id++) for (const kind of ['gate', 'device', 'base']) {
      const name = `${kind}_${String(id).padStart(2, '0')}`;
      if (!this.assets.has(name)) throw new Error(`机关模型缺少 ${name}`);
    }
  }

  setOptions(next: Options) {
    this.needsRender = true;
    const qualityChanged = this.options.quality !== next.quality;
    this.options = { ...next };
    this.vfx.setOptions({ quality: next.quality, reducedMotion: next.reducedMotion });
    this.vfx.setPaused(next.paused);
    this.atmosphere?.setOptions(next.quality,next.reducedMotion);
    const gateWasPassable = this.canPassGate();
    this.mechanics?.setOptions(next.quality, next.reducedMotion);
    this.mechanics?.pause(next.paused);
    if (this.spatial && gateWasPassable !== this.canPassGate()) this.updateNavigation();
    this.atmosphere?.setPaused(next.paused);
    this.occlusion.enabled = next.quality === 'high';
    if (!next.inputEnabled || next.paused) { this.clearInput(); if (!next.keepPointerLocked || next.paused) this.releasePointerLook(); this.setNear(''); }
    else this.interactionBusy = false;
    for (const a of this.anchors.values()) a.marker.visible = false;
    if (qualityChanged) this.resize();
    this.renderer.shadowMap.enabled = next.quality !== 'low';
    this.bloom.strength = next.reducedMotion ? 0.28 : next.quality === 'high' ? 0.55 : 0.38;
  }

  setLevel(level: TempleLevel, state: TempleRoomState) {
    if (this.disposed) return;
    this.needsRender = true;
    this.state = state;
    if (this.level?.id === level.id) { this.updateState(); return; }
    this.level = level; this.spatial = getTempleSpatialLevel(level.id);
    this.nav = { width: this.spatial.size.width, depth: this.spatial.size.depth, obstacles: this.spatial.collisions };
    this.clearRoom();
    const data = this.spatial, p = data.palette;
    const cinematic = getCinematicConfig(data);
    this.scene.background = new THREE.Color(p.fog);
    this.scene.fog = new THREE.FogExp2(level.id===1?'#bac6bc':p.fog, level.id < 3 ? 0.008 : 0.014);
    this.scene.environmentIntensity = level.id === 1 ? 0.52 : level.id===10 ? 0.58 : 0.38;
    this.roomGroup.add(new THREE.HemisphereLight(cinematic.theme.illumination,level.id===1?'#5c6550':'#292c3b',level.id===1?0.95:level.id===10?0.8:0.56));
    const sun = new THREE.DirectionalLight(cinematic.theme.illumination,level.id===1?2.15:level.id===2?1.65:level.id===9?1.85:level.id===10?1.75:1.15);
    sun.position.set(level.id<=2?-7:-1,13,level.id<=2?-6:-10); sun.target.position.set(0,0,-2); sun.castShadow = true; sun.shadow.mapSize.set(2048,2048);
    Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 13, bottom: -13, near: 1, far: 40 });
    sun.shadow.normalBias = 0.018; sun.shadow.bias=-0.00015; this.roomGroup.add(sun,sun.target);
    const staticGroup = new THREE.Group();
    const add = (name: string, position: number[], scale: number[] = [1,1,1], rotation = 0) => {
      const object = this.template(name); object.position.copy(point(position)); object.scale.set(scale[0],scale[1],scale[2]); object.rotation.y = rotation; staticGroup.add(object); return object;
    };
    for(const placed of getCinematicArchitecture(data)) add(placed.name,placed.position,placed.scale,placed.rotation);
    if(level.id!==1) {
      // Solid roof surrounds a real 4.8m aperture, matching the authored shaft.
      const roofY=cinematic.roofSource.position[1];
      for(const side of [-1,1]) {
        const panel=add('cinematic_floor',[side*5.3,roofY,0],[2.9,1,data.size.depth/2+0.2]);panel.rotation.x=Math.PI;
      }
      const frontDepth=data.size.depth/2-0.4,backDepth=data.size.depth/2-4.4;
      const front=add('cinematic_floor',[0,roofY,(data.size.depth/2+0.4)/2],[2.4,1,frontDepth/2]);front.rotation.x=Math.PI;
      const back=add('cinematic_floor',[0,roofY,(-data.size.depth/2-4.4)/2],[2.4,1,backDepth/2]);back.rotation.x=Math.PI;
    }
    for (const d of data.decorations) {
      const names = { pillar:'column', root:'root', crystal:'crystal', mirror:'mirror', water:'water_basin', bookshelf:'bookshelf', brazier:'brazier', obelisk:'obelisk', orbit:'portal_ring', fracture:'crystal' };
      add(names[d.kind],d.position,d.scale,d.rotation);
    }
    if (data.theme === 'moss') for(const x of [-7.6,7.6]) add('ivy_cluster',[x,2.0,1],[1.2,1.5,0.8],x<0?Math.PI/2:-Math.PI/2);
    if (data.theme === 'observatory' || data.theme === 'heart') add('cinematic_astrolabe',[0,7.8,-2],[1.1,1.1,1.1]);
    if (data.theme === 'ritual') for (const x of [-4,4]) add('statue',[x,0,-6],[1,1.4,1]);
    this.bakeStatic(staticGroup);
    if(level.id===1 || level.id===9) {
      // Distant ruined arcades give the open windows a real three-dimensional
      // vista. They are outside the walk bounds and do not cast indoor shadows.
      const ruins=new THREE.Group();
      const far=(name:string,pos:number[],scale:number[]=[1,1,1],yaw=0)=>{const object=this.template(name);object.position.copy(point(pos));object.scale.set(...scale as [number,number,number]);object.rotation.y=yaw;ruins.add(object);};
      for(const side of [-1,1]){
        far('cinematic_rubble',[side*21,-3,-3],[12,9,12]);
        for(const z of [-7,6])far('cinematic_column',[side*15,0,z],[0.85,0.95,0.85]);
        far('cinematic_arch',[side*15,1.9,-0.5],[1.625,0.9,1],side*Math.PI/2);
        if(level.id===1)for(const z of [-7,6])far('ivy_cluster',[side*15,3.2,z],[0.8,0.9,0.8],side*Math.PI/2);
      }
      if(level.id===9){
        // The giant stands on an actual stone terrace and rock foundation.
        // Both are existing Blender meshes, wholly outside the walk bounds.
        far('cinematic_floor',[0,0,-22],[6,1,6]);
        far('cinematic_rubble',[0,-6,-22],[8,15,12]);
        far('statue',[0,0,-22],[6,6,6]);
      }
      this.bakeStatic(ruins,false);
    }
    const number = String(level.id).padStart(2, '0');
    const door = this.template(`gate_${number}`); door.position.copy(point(data.exit)); this.roomGroup.add(door);
    this.mechanicalGate=door;
    this.anchor('@exit', getMechanicalConfig(level.id).gateName, point(data.exit), door);
    const device = this.template(`device_${number}`); device.position.copy(point(data.mechanism)); this.roomGroup.add(device);
    this.anchor('@mechanism', level.mechanism.title, point(data.mechanism), device);
    const hotspotRoots = new Map<string, THREE.Group>();
    this.physicalCollisions = this.spatial.collisions.filter(c => c.id !== 'mechanism-body' && !c.id.startsWith('hotspot-'));
    const halfOpening = (Number(door.userData.opening_width)||2.8)/2;
    if (halfOpening < 1.73) for (const side of [-1,1]) this.physicalCollisions.push({
      id: `mechanical-gate-${side<0?'left':'right'}-jamb`,
      minX: data.exit[0]+(side<0?-1.73:halfOpening), maxX: data.exit[0]+(side<0?-halfOpening:1.73),
      minZ: data.exit[2]-.49, maxZ: data.exit[2]+.5,
    });
    const footprint = (id: string, group: THREE.Group, pos: THREE.Vector3, fallbackWidth: number, fallbackDepth: number) => {
      const width = Number(group.userData.footprint_width) || fallbackWidth, depth = Number(group.userData.footprint_depth) || fallbackDepth;
      const x = pos.x+(Number(group.userData.footprint_center_x)||0), z = pos.z+(Number(group.userData.footprint_center_z)||0);
      this.physicalCollisions.push({ id, minX: x-width/2, maxX: x+width/2, minZ: z-depth/2, maxZ: z+depth/2 });
    };
    footprint('mechanism-body', device, point(data.mechanism), 1.3, 1.0);
    for (const h of level.hotspots) {
      const pos = point(data.hotspots[h.id]);
      const group = new THREE.Group(); group.position.copy(pos);
      if (h.item) {
        const pedestal = this.template(`base_${number}`); group.add(pedestal); group.userData = { ...pedestal.userData };
        const item = this.template(h.item.id); item.position.y = 0.69; item.scale.setScalar(1.7); item.userData.relic = true; group.add(item);
      } else {
        const prop = this.template(`prop_${number}_${h.id.replaceAll('-', '_')}`); group.add(prop); group.userData = { ...prop.userData };
      }
      this.roomGroup.add(group); hotspotRoots.set(h.id, group); this.anchor(h.id,h.label,pos,group,h.item?.id);
      if (Math.abs(pos.x) >= 1 || Math.abs(pos.z-data.mechanism[2]) >= 1) footprint(`hotspot-${h.id}`, group, pos, 0.68, 0.68);
      if (h.item) this.vfx.setAura(`hotspot-${h.id}`,{x:pos.x,y:0.08,z:pos.z},{color:p.accent,radius:0.5,active:true});
    }
    this.mechanics = createMechanicalStage({ level, spatial: data, gateRoot: door, deviceRoot: device, hotspotRoots, assets: this.assets, vfx: this.vfx });
    this.mechanics.setOptions(this.options.quality, this.options.reducedMotion);
    this.mechanics.pause(this.options.paused);
    this.mechanics.syncState(state, false);
    const torches: THREE.Vector3[] = [];
    for (const source of data.emitters) {
      const emitter = this.template(source.type === 'star' ? 'crystal' : source.type); emitter.scale.setScalar(0.55); emitter.position.copy(point(source.position));
      emitter.traverse(o => { if (o instanceof THREE.Mesh) { const m = (o.material as THREE.MeshStandardMaterial).clone(); m.emissive?.set(source.color); m.emissiveIntensity = 1.8; o.material = m; o.userData.ownedMaterial = true; } });
      const light = new THREE.PointLight(source.color,source.intensity,source.range,2); emitter.add(light); this.roomGroup.add(emitter); torches.push(point(source.position));
    }
    this.vfx.setAmbient({ color:p.accent,stage:level.id,torches });
    this.atmosphere=createCinematicEnvironment(this.scene,this.roomGroup,this.camera,level,data,this.assets);
    this.atmosphere.setOptions(this.options.quality,this.options.reducedMotion);this.atmosphere.setPaused(this.options.paused);
    this.roomRayMeshes=[];
    this.roomGroup.traverse(object=>{if(object instanceof THREE.Mesh)this.roomRayMeshes.push(object);});
    this.resetPlayer(true); this.updateState();
    this.callbacks.onFeedback(level.story);
  }

  private template(name: string): THREE.Group {
    const root = new THREE.Group();
    const mechanical = /^(gate|device|base|prop)_\d\d(?:_|$)/.test(name);
    if (mechanical && !this.assets.has(name)) throw new Error(`机关素材缺少 ${name}，请检查资产包。`);
    const source = this.assets.get(name) ?? this.assets.get(name === 'bookshelf' ? 'chest' : 'rune_stone');
    if (source) { const clone = source.clone(true); clone.position.set(0,0,0); root.userData = { ...source.userData }; root.name = name; root.add(clone); }
    root.traverse(o => { if (o instanceof THREE.Mesh) {
      o.castShadow = true; o.receiveShadow = true;
      if(this.spatial && !Array.isArray(o.material) && o.material instanceof THREE.MeshStandardMaterial && ['MIT Material Maker weathered temple wall','Stone','DarkStone'].includes(o.material.name)){
        const role=name==='floor_tile'?'floor':name==='wall'?'wall':'stone';const key=`${o.material.uuid}-${role}`;let m=this.roomMaterials.get(key);
        if(!m){m=o.material.clone();const tint=new THREE.Color('#dbd7c9').lerp(new THREE.Color(this.spatial.palette[role]),0.12);m.color.multiply(tint);this.roomMaterials.set(key,m);}o.material=m;
      }
    } });
    return root;
  }

  private bakeStatic(source: THREE.Group,castShadow=true) {
    source.updateMatrixWorld(true);
    const buckets = new Map<THREE.Material,THREE.BufferGeometry[]>();
    source.traverse(o => {
      if (!(o instanceof THREE.Mesh) || Array.isArray(o.material)) return;
      let geometry = o.geometry.clone().applyMatrix4(o.matrixWorld);
      if(!geometry.index){const indices=new Uint32Array(geometry.attributes.position.count);for(let i=0;i<indices.length;i++)indices[i]=i;geometry.setIndex(new THREE.BufferAttribute(indices,1));}
      for (const key of Object.keys(geometry.attributes)) if (!['position','normal','uv'].includes(key)) geometry.deleteAttribute(key);
      if (!geometry.attributes.normal) geometry.computeVertexNormals();
      if (!geometry.attributes.uv) geometry.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count * 2),2));
      const list = buckets.get(o.material) ?? []; list.push(geometry); buckets.set(o.material,list);
    });
    for (const [material,list] of buckets) {
      const combined = mergeGeometries(list,false); list.forEach(g=>g.dispose());
      if (combined) {
        combined.computeBoundingBox();
        combined.boundsTree=new MeshBVH(combined,{targetLeafSize:16});
        const mesh = new THREE.Mesh(combined,material);
        mesh.raycast=acceleratedRaycast;
        mesh.castShadow = castShadow; mesh.receiveShadow = castShadow;
        this.roomGroup.add(mesh); this.staticGeometries.push(combined);
      }
    }
  }

  private anchor(id: string,label: string,position: THREE.Vector3,group: THREE.Group,item?: string) {
    group.traverse(o=>{
      let owner: THREE.Object3D | null = o, hint = '';
      while (owner && owner !== group.parent) {
        if (typeof owner.userData.interaction_hotspot === 'string') { hint = owner.userData.interaction_hotspot; break; }
        owner = owner.parent;
      }
      o.userData.interaction = this.level?.hotspots.some(hotspot=>hotspot.id===hint) ? hint : id;
    });
    const canvas = document.createElement('canvas'); canvas.width = 384; canvas.height = 96;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'rgba(8,17,24,.88)'; ctx.beginPath(); ctx.roundRect(8,12,368,72,20); ctx.fill();
    ctx.strokeStyle = '#d3dfad'; ctx.lineWidth = 2; ctx.stroke(); ctx.fillStyle = '#f4f2d7'; ctx.font = '26px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label,192,48);
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
    group.updateWorldMatrix(true, true);
    const focus = id === '@mechanism' ? position.clone().add(new THREE.Vector3(0, 1, 0))
      : id === '@exit' ? position.clone().add(new THREE.Vector3(0, 1.65, 0))
      : new THREE.Box3().setFromObject(group).getCenter(new THREE.Vector3());
    focus.y = THREE.MathUtils.clamp(focus.y, 0.55, 2.05);
    // Labels are HUD annotations; actual entity line of sight still controls visibility.
    const material = new THREE.SpriteMaterial({map:texture,depthTest:false,depthWrite:false,transparent:true}); this.labelMaterials.push(material);
    const bounds = new THREE.Box3().setFromObject(group);
    const labelY = id === '@exit' ? position.y + 2.7
      : id === '@mechanism' ? Math.min(bounds.max.y, position.y + 2.55) + 0.18 : bounds.max.y + 0.15;
    const marker = new THREE.Sprite(material); marker.position.copy(focus); marker.position.y = labelY; marker.scale.set(1.4,0.35,1); marker.renderOrder = 20; marker.visible = false;
    this.roomGroup.add(marker); this.anchors.set(id,{id,label,position,focus,group,marker,item});
  }

  private updateState() {
    if (!this.state || !this.level || !this.spatial) return;
    const state = this.state, p = this.spatial.palette;
    this.mechanics?.syncState(state);
    this.updateNavigation();
    for (const a of this.anchors.values()) {
      if (a.item) {
        const collected = state.collected.includes(a.item);
        const revealed=this.level.hotspots.find(h=>h.id===a.id)?.requiredSteps?.every(id=>state.sceneSteps.includes(id))??true;
        for (const child of a.group.children) if (child.userData.relic) child.visible = !collected&&revealed;
        this.vfx.setAura(`hotspot-${a.id}`,{x:a.position.x,y:0.08,z:a.position.z},{color:collected?p.secondary:p.accent,radius:collected?0.28:0.65,active:!collected});
      }
    }
    const activated = state.sceneSteps?.length ?? 0;
    this.host.dataset.sceneSteps = String(activated);
    this.host.dataset.solved = String(state.solved);
    this.host.dataset.mechanism = state.mechanism.join(',');
  }

  canPassGate() { return this.mechanics?.gatePassable ?? false; }

  private updateNavigation() {
    if(!this.spatial)return;
    const open=this.canPassGate();
    this.nav.obstacles=[...this.physicalCollisions,...getCinematicGateCollisions(this.spatial,open),
      ...(open && this.level?.id===6 && this.mechanicalGate ? getFoldedShutterCollisions(this.mechanicalGate) : [])];
  }

  resetPlayer(preservePointerLock = false) {
    if (!this.spatial) return;
    if (!preservePointerLock) this.releasePointerLook(); this.clearInput(); this.setNear(''); this.interactionBusy = false;
    this.avatar.position.copy(point(this.spatial.spawn)); this.avatar.rotation.y = Math.PI;
    this.look = { yaw: 0, pitch: 0 };
    this.updateFirstPersonCamera(); this.lastFocus = 0;
  }
  setStick(x:number,z:number) { if (this.options.inputEnabled && !this.options.paused && !this.interactionBusy) { this.stick={x,z}; this.path=[]; this.pending=''; } }
  async requestPointerLook() {
    if (this.disposed || !this.options.inputEnabled || this.options.paused || this.interactionBusy || this.pointerRequestPending || document.hidden) return;
    const canvas = this.renderer.domElement;
    if (this.getPointerLocked()) return;
    this.host.focus({preventScroll:true});
    if (!canvas.requestPointerLock) { this.callbacks.onFeedback('当前浏览器不支持鼠标锁定；按住画面拖动也能环顾神庙。'); return; }
    this.pointerRequestPending = true;
    try {
      await canvas.requestPointerLock();
      if (this.disposed || !this.options.inputEnabled || this.options.paused) this.releasePointerLook();
    } catch { this.pointerRequestPending = false; if(!this.disposed)this.callbacks.onFeedback('浏览器未允许鼠标控制。点击画面重试；也可暂时按住右键拖动环顾。'); }
  }
  releasePointerLook() { if(document.pointerLockElement===this.renderer.domElement) { this.intentionalUnlock = true; document.exitPointerLock(); } }
  getPointerLocked() { return document.pointerLockElement===this.renderer.domElement; }
  private clearInput() { this.keys.clear(); this.stick={x:0,z:0}; this.path=[]; this.pending=''; this.triedApproaches.clear(); this.drag=null; }
  private setNear(id: string) { if(id!==this.near){this.near=id;this.callbacks.onNear(this.anchors.get(id)?.label??'');} }
  private openInteraction(id: string) {
    if (!this.options.inputEnabled || this.options.paused || this.interactionBusy || document.hidden) return;
    if (id === '@exit' && this.state?.solved && !this.canPassGate()) { this.callbacks.onFeedback('门机正在解闩、传动并打开通路，请等待实体门完全让开。'); return; }
    this.interactionBusy = true; this.interactionUntil=performance.now()+200; this.clearInput(); if (id !== '@exit') this.releasePointerLook(); this.setNear('');
    this.callbacks.onInteract(id);
  }
  private updateFirstPersonCamera() {
    this.camera.position.set(this.avatar.position.x,FIRST_PERSON_EYE_HEIGHT,this.avatar.position.z);
    this.camera.rotation.set(this.look.pitch,this.look.yaw,0,'YXZ');
    this.camera.updateMatrixWorld(true);
  }
  private faceAnchor(anchor: Anchor, dt?: number) {
    const target=lookAtFirstPerson(this.camera.position,anchor.focus);
    if(dt!==undefined){const t=1-Math.exp(-dt*7);this.look.yaw+=Math.atan2(Math.sin(target.yaw-this.look.yaw),Math.cos(target.yaw-this.look.yaw))*t;this.look.pitch=THREE.MathUtils.lerp(this.look.pitch,target.pitch,t);}
    else this.look=target;
    this.updateFirstPersonCamera();
  }
  goTo(id:string) {
    if (this.disposed || !this.options.inputEnabled || this.options.paused || this.interactionBusy) return;
    const anchor = this.anchors.get(id); if (!anchor) return;
    this.clearInput(); this.host.focus({preventScroll:true});
    this.updateFirstPersonCamera(); this.refreshFocus();
    this.roomGroup.updateMatrixWorld(true);
    const distance = Math.hypot(this.avatar.position.x-anchor.position.x,this.avatar.position.z-anchor.position.z);
    if (distance < 2.2 && (this.near===id || this.hasLineOfSight(anchor))) { this.openInteraction(id); return; }
    this.faceAnchor(anchor);
    const queued=this.queueApproach(anchor);
    this.callbacks.onFeedback(queued?`正在靠近${anchor.label}…`:'这条路被石柱挡住了，换一个方向靠近。');
  }
  private queueApproach(anchor: Anchor) {
    let best:GroundPoint[]=[];let cost=Infinity;
    // Select an actual walkable endpoint with a clear view of the prop. A single
    // front approach can be hidden behind a pillar, especially at eye height.
    for(const radius of [1.3,2.0])for(const angle of [0,Math.PI/2,-Math.PI/2,Math.PI,Math.PI/4,-Math.PI/4,Math.PI*3/4,-Math.PI*3/4]){
      const target={x:anchor.position.x+Math.sin(angle)*radius,z:anchor.position.z+Math.cos(angle)*radius};
      if(!canStand(this.nav,target))continue;
      const route=findGroundPath(this.nav,this.avatar.position,target),end=route.at(-1);
      if(!end||this.triedApproaches.has(`${end.x.toFixed(4)},${end.z.toFixed(4)}`)||Math.hypot(end.x-anchor.position.x,end.z-anchor.position.z)>2.12||!this.hasLineOfSight(anchor,new THREE.Vector3(end.x,FIRST_PERSON_EYE_HEIGHT,end.z)))continue;
      const score=route.length+(radius>1.3?7:0);
      if(score<cost){best=route;cost=score;}
    }
    this.path=best; this.pending = this.path.length?anchor.id:'';
    const end=this.path.at(-1);if(end)this.triedApproaches.add(`${end.x.toFixed(4)},${end.z.toFixed(4)}`);
    return this.path.length>0;
  }
  emit(kind:TempleEffectKind,id='@mechanism') {
    if (kind === 'door' || kind === 'transition') return;
    const origin = this.anchors.get(id)?.position.clone().add(new THREE.Vector3(0,0.9,0)) ?? this.avatar.position.clone().add(new THREE.Vector3(0,1,0));
    this.vfx.emit(kind,origin,this.avatar.position.clone().add(new THREE.Vector3(0,1.2,0)));
  }
  interactNearby() {
    if (!this.options.inputEnabled || this.options.paused || this.interactionBusy) return;
    this.updateFirstPersonCamera(); this.refreshFocus();
    if (this.near) this.openInteraction(this.near);
  }

  private visibleMesh(object: THREE.Object3D) {
    if(!(object instanceof THREE.Mesh)) return false;
    for(let parent:THREE.Object3D|null=object;parent;parent=parent.parent)if(!parent.visible||parent.userData.visualOnly)return false;
    return (Array.isArray(object.material)?object.material:[object.material]).some(m=>m.visible && (!m.transparent||m.opacity>0.12));
  }
  private hasLineOfSight(anchor: Anchor, from=this.camera.position) {
    const direction=anchor.focus.clone().sub(from),distance=direction.length();
    this.raycaster.set(from,direction.normalize());this.raycaster.near=0.05;this.raycaster.far=distance+0.1;
    const hit=this.raycaster.intersectObjects(this.roomRayMeshes.filter(mesh=>this.visibleMesh(mesh)),false)[0];
    return !hit || hit.object.userData.interaction===anchor.id || hit.distance>=distance-0.12;
  }
  private refreshFocus() {
    if(!this.options.inputEnabled||this.options.paused||this.interactionBusy){this.setNear('');return;}
    this.roomGroup.updateMatrixWorld(true);
    this.raycaster.setFromCamera(this.centerPointer,this.camera);this.raycaster.near=0.05;this.raycaster.far=FIRST_PERSON_REACH+0.8;
    const hit=this.raycaster.intersectObjects(this.roomRayMeshes.filter(mesh=>this.visibleMesh(mesh)),false)[0];
    const direct=hit?this.anchors.get(hit.object.userData.interaction):undefined;
    if(direct && Math.hypot(direct.position.x-this.avatar.position.x,direct.position.z-this.avatar.position.z)<=FIRST_PERSON_REACH){this.setNear(direct.id);return;}
    let near='',best=-Infinity;
    for(const anchor of this.anchors.values()){
      const score=firstPersonFocusScore(this.camera.position,anchor.focus,this.look,false);
      if(score!==null&&score>best&&this.hasLineOfSight(anchor)){near=anchor.id;best=score;}
    }
    this.setNear(near);
  }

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
      const depth=-marker.position.clone().applyMatrix4(this.camera.matrixWorldInverse).z;
      const w=188,h=47;
      marker.scale.set(w*Math.max(depth,0.01)/focal,h*Math.max(depth,0.01)/focal,1);
      const x=(p.x+1)*this.host.clientWidth/2,y=(1-p.y)*this.host.clientHeight/2;
      const rect={left:x-w/2-5,right:x+w/2+5,top:y-h/2-4,bottom:y+h/2+4};
      const visible=this.options.markers&&depth>0&&distance<4.8&&p.z>-1&&p.z<1&&rect.right>0&&rect.left<this.host.clientWidth&&rect.bottom>0&&rect.top<this.host.clientHeight&&!occupied.some(r=>rect.left<r.right&&rect.right>r.left&&rect.top<r.bottom&&rect.bottom>r.top)&&this.hasLineOfSight(anchor);
      marker.visible=visible;if(visible)occupied.push(rect);
    }
  }

  private frame(now:number) {
    if (this.disposed) return;
    if(this.interactionBusy&&now>this.interactionUntil&&this.options.inputEnabled&&!document.querySelector('dialog[open]'))this.interactionBusy=false;
    const realDt = this.last?(now-this.last)/1000:0; const dt=Math.min(realDt,0.05); this.last = now;
    if (document.hidden) return;
    if(this.options.paused&&!this.needsRender)return;
    if (!this.options.paused) {
      this.time+=dt;
      const beforeX=this.avatar.position.x,beforeZ=this.avatar.position.z;
      if (this.options.inputEnabled && !this.interactionBusy) {
        const dx=(this.keys.has('d')||this.keys.has('arrowright')?1:0)-(this.keys.has('a')||this.keys.has('arrowleft')?1:0)+this.stick.x;
        const dz=(this.keys.has('s')||this.keys.has('arrowdown')?1:0)-(this.keys.has('w')||this.keys.has('arrowup')?1:0)+this.stick.z;
        if (dx||dz) {
          this.path=[];this.pending='';
          const movement=cameraRelativeMovement(dx,dz,this.look.yaw);
          const next=moveOnGround(this.nav,this.avatar.position,movement.x*dt*3.2,movement.z*dt*3.2);this.avatar.position.set(next.x,0,next.z);
        } else if(this.path.length) {
          const movement=advanceGroundWaypoint(this.nav,this.avatar.position,this.path[0],dt*4.4);
          this.avatar.position.set(movement.position.x,0,movement.position.z);
          if(movement.reached)this.path.shift();
          this.updateFirstPersonCamera();
          if(this.pending) {
            const a=this.anchors.get(this.pending)!;this.faceAnchor(a,dt);
            if(!this.path.length || movement.blocked) {
              const id=this.pending,distanceToObject=Math.hypot(this.avatar.position.x-a.position.x,this.avatar.position.z-a.position.z);
              // Reuse the same nearest visible mesh/cone check as E. The centre
              // of a large mechanism can be behind its empty item pedestal even
              // while its actual controls are visible beneath the reticle.
              this.refreshFocus();
              if(distanceToObject<2.2&&(this.near===id||this.hasLineOfSight(a)))this.openInteraction(id);
              else if(this.queueApproach(a))this.callbacks.onFeedback(`正在换一个角度靠近${a.label}…`);
              else this.callbacks.onFeedback('还未到达物件附近，请绕过装置继续靠近。');
            }
          }
        }
      }
      const speed=Math.hypot(this.avatar.position.x-beforeX,this.avatar.position.z-beforeZ);
      if(speed>0.0001){const desired=Math.atan2(this.avatar.position.x-beforeX,this.avatar.position.z-beforeZ);this.avatar.rotation.y+=Math.atan2(Math.sin(desired-this.avatar.rotation.y),Math.cos(desired-this.avatar.rotation.y))*Math.min(1,dt*10);}
      const walking=speed>0.0001;
      if(walking!==this.walking) { const next=this.actions.get(walking?'walk':'idle'),old=this.actions.get(this.walking?'walk':'idle');next?.reset().play(); if(next&&old)old.crossFadeTo(next,0.2,false);this.walking=walking; }
      this.mixer?.update(dt); this.vfx.update(dt,this.time); this.atmosphere?.update(dt);
      const passable = this.canPassGate(); this.mechanics?.update(dt);
      if (passable !== this.canPassGate() && this.spatial) this.updateNavigation();
    }
    if(!this.options.paused){
      this.updateFirstPersonCamera();
      // Mesh occlusion checks run at 10 Hz; input actions always recheck immediately.
      if(now-this.lastFocus>100){this.lastFocus=now;this.refreshFocus();this.layoutMarkers();}
    }
    this.renderer.info.reset();
    if(this.options.quality==='low')this.renderer.render(this.scene,this.camera);else this.composer.render();
    this.needsRender=false;
    this.host.dataset.playerX=this.avatar.position.x.toFixed(2);this.host.dataset.playerZ=this.avatar.position.z.toFixed(2);
    this.host.dataset.cameraY=this.camera.position.y.toFixed(2);this.host.dataset.cameraYaw=this.look.yaw.toFixed(3);this.host.dataset.cameraPitch=this.look.pitch.toFixed(3);this.host.dataset.view='first-person';this.host.dataset.focused=this.near;this.host.dataset.pointerLocked=String(this.getPointerLocked());
    if(realDt)this.frameSamples.push(realDt*1000);
    this.host.dataset.gatePassable=String(this.canPassGate()); this.host.dataset.gateProgress=String(this.mechanics?.gateProgress ?? 0);
    this.host.dataset.gateBlocked=String(this.nav.obstacles.some(obstacle=>'id' in obstacle&&obstacle.id==='closed-entrance-door'));
    if(now-this.statsTime>1500){this.statsTime=now;this.host.dataset.drawCalls=String(this.renderer.info.render.calls);this.host.dataset.triangles=String(this.renderer.info.render.triangles);this.host.dataset.frameMs=(this.frameSamples.reduce((a,b)=>a+b,0)/Math.max(1,this.frameSamples.length)).toFixed(1);this.frameSamples=[];if(this.mechanics)for(const [key,value] of Object.entries(this.mechanics.diagnostics()))this.host.dataset[key]=String(value);}
  }

  private bindInput() {
    const listen=(target:EventTarget,name:string,fn:EventListener)=>{target.addEventListener(name,fn);this.disposers.push(()=>target.removeEventListener(name,fn));};
    const enabled=()=>this.options.inputEnabled&&!this.options.paused&&!this.interactionBusy&&!document.hidden&&!document.querySelector('dialog[open]');
    listen(window,'keydown',(event)=>{ const e=event as KeyboardEvent;if(!enabled()||e.defaultPrevented||e.isComposing||e.altKey||e.ctrlKey||e.metaKey)return;if(e.target instanceof Element&&e.target.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"])'))return;const key=e.key.toLowerCase();if(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright','e'].includes(key)){e.preventDefault();if(key==='e'){if(!e.repeat)this.interactNearby();}else this.keys.add(key);} });
    listen(window,'keyup',event=>this.keys.delete((event as KeyboardEvent).key.toLowerCase()));
    listen(window,'blur',()=>{this.clearInput();this.releasePointerLook();});
    listen(document,'visibilitychange',()=>{if(document.hidden){this.clearInput();this.releasePointerLook();}this.last=0;});
    let wasLocked = false;
    listen(document,'pointerlockchange',()=>{
      this.pointerRequestPending = false;
      const locked=this.getPointerLocked();
      if(locked&&(!this.options.keepPointerLocked||this.options.paused||document.hidden||document.querySelector('dialog[open]'))){this.releasePointerLook();return;}
      if(!locked){this.keys.clear();this.stick={x:0,z:0};this.drag=null;}
      this.callbacks.onPointerLock(locked);
      if (wasLocked && !locked && !this.intentionalUnlock && enabled()) this.callbacks.onPointerUnlock();
      if (!locked) this.intentionalUnlock = false;
      wasLocked = locked;
      if(locked)this.host.focus({preventScroll:true});
    });
    listen(document,'pointerlockerror',()=>{this.pointerRequestPending=false;if(!this.disposed)this.callbacks.onFeedback('浏览器未允许鼠标控制。点击画面重试；也可暂时按住右键拖动环顾。');});
    listen(document,'mousemove',event=>{
      if(!enabled()||!this.getPointerLocked())return;
      const e=event as MouseEvent;this.look=applyFirstPersonLook(this.look,e.movementX,e.movementY);
      if (e.movementX || e.movementY) { this.path.length = 0; this.pending = ''; }
    });
    listen(this.host,'contextmenu',e=>e.preventDefault());
    listen(this.renderer.domElement,'pointerdown',event=>{
      const e=event as PointerEvent;if(!enabled()||e.button>2)return;
      this.host.focus({preventScroll:true});
      if(this.getPointerLocked()){if(e.button===0)this.interactNearby();return;}
      if(e.pointerType==='mouse' && e.button===0 && typeof this.renderer.domElement.requestPointerLock==='function'){this.drag=null;void this.requestPointerLook();return;}
      this.drag={id:e.pointerId,x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,moved:false};
      this.renderer.domElement.setPointerCapture(e.pointerId);
    });
    listen(this.renderer.domElement,'pointermove',event=>{
      const e=event as PointerEvent;if(!enabled()||this.getPointerLocked()||this.drag?.id!==e.pointerId)return;
      const drag=this.drag,dx=e.clientX-drag.x,dy=e.clientY-drag.y;
      drag.moved ||= Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)>6;
      drag.x=e.clientX;drag.y=e.clientY;
      this.look=applyFirstPersonLook(this.look,dx,dy,e.pointerType==='touch'?0.004:0.003);this.path=[];this.pending='';
    });
    listen(this.renderer.domElement,'pointerup',event=>{
      const e=event as PointerEvent,drag=this.drag;
      if(drag?.id!==e.pointerId)return;
      this.drag=null;
      if(enabled()&&e.button===0&&!drag.moved)this.interactNearby();
    });
    listen(this.renderer.domElement,'pointercancel',()=>{this.drag=null;});
    listen(this.renderer.domElement,'lostpointercapture',()=>{this.drag=null;});
    listen(this.renderer.domElement,'webglcontextlost',e=>{e.preventDefault();this.callbacks.onProgress('图形上下文已丢失。请刷新页面恢复三维场景，游戏进度已保存。');});
  }
  private resize(){this.needsRender=true;const w=Math.max(1,this.host.clientWidth),h=Math.max(1,this.host.clientHeight);const ratio=Math.min(window.devicePixelRatio,this.options.quality==='high'?1.65:this.options.quality==='medium'?1.25:1);this.renderer.setPixelRatio(ratio);this.renderer.setSize(w,h,false);this.composer.setPixelRatio(ratio);this.composer.setSize(w,h);this.vfx.setViewport(h,ratio);this.camera.aspect=w/h;this.camera.updateProjectionMatrix();}
  private clearRoom(){this.mechanics?.dispose();this.mechanics=undefined;this.mechanicalGate=undefined;this.physicalCollisions=[];this.atmosphere?.dispose();this.atmosphere=undefined;this.vfx.clear();this.path=[];this.pending='';this.near='';this.callbacks.onNear('');this.anchors.clear();for(const geometry of this.staticGeometries){disposeBoundsTree.call(geometry);geometry.dispose();}this.staticGeometries=[];for(const material of this.labelMaterials){material.map?.dispose();material.dispose();}this.labelMaterials=[];this.roomGroup.traverse(o=>{if(o instanceof THREE.Mesh&&o.userData.ownedMaterial)(o.material as THREE.Material).dispose();if(o instanceof THREE.DirectionalLight||o instanceof THREE.SpotLight||o instanceof THREE.PointLight)o.shadow.dispose();});this.roomGroup.clear();this.roomRayMeshes=[];for(const material of this.roomMaterials.values())material.dispose();this.roomMaterials.clear();}
  private disposeAsset(root:THREE.Object3D){const geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>(),textures=new Set<THREE.Texture>();root.traverse(o=>{if(o instanceof THREE.Mesh){geometries.add(o.geometry);for(const material of Array.isArray(o.material)?o.material:[o.material]){materials.add(material);for(const value of Object.values(material))if(value instanceof THREE.Texture)textures.add(value);}}});geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());}
  dispose(){if(this.disposed)return;this.releasePointerLook();this.clearInput();this.disposed=true;this.renderer.setAnimationLoop(null);this.disposers.forEach(fn=>fn());this.observer.disconnect();this.mixer?.stopAllAction();if(this.mixer)this.mixer.uncacheRoot(this.mixer.getRoot());const skeletons=new Set<THREE.Skeleton>();this.avatar.traverse(o=>{if(o instanceof THREE.SkinnedMesh)skeletons.add(o.skeleton);});skeletons.forEach(s=>s.dispose());this.clearRoom();this.vfx.dispose();for(const gltf of this.templates)this.disposeAsset(gltf.scene);this.environment.dispose();this.composer.passes.forEach(pass=>pass.dispose());this.composer.dispose();this.renderer.dispose();this.renderer.domElement.remove();}
}
