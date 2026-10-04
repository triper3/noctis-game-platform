import { test, after } from 'node:test';
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { ExtendedTriangle } from 'three-mesh-bvh';
import { getTempleLevel, TEMPLE_LEVELS } from '../levels.ts';
import { createTempleSave } from '../model.ts';
import type { TempleRoomState } from '../model.ts';
import { getTempleSpatialLevel } from '../spatial-levels.ts';
import { getCinematicArchitecture, getCinematicGateCollisions, getFoldedShutterCollisions } from './cinematic-architecture.ts';
import { canStand, findGroundPath } from './navigation.ts';
import type { NavigationRoom } from './navigation.ts';
import { createMechanicalStage } from './mechanical-stage.ts';
import type { MechanicalStage } from './mechanical-stage.ts';
import { getMechanicalConfig, WATER_TOPOLOGY } from './mechanics-state.ts';
import type { WaterChannelValue } from './mechanics-state.ts';
import { TempleVfx } from './vfx.ts';
import { cloneCpuAsset, cpuVisible, intersectCpuTriangles, parseCpuGlb } from './glb-cpu-fixture.ts';

const kitBytes=readFileSync(new URL('../../../public/models/temple-mechanics/mechanics-kit.glb',import.meta.url));
const kitHash=createHash('sha256').update(kitBytes).digest('hex');
const kit=parseCpuGlb(kitBytes);
const architecture=parseCpuGlb(readFileSync(new URL('../../../public/models/temple-cinematic/environment-kit.glb',import.meta.url)));
after(()=>kit.dispose());
after(()=>architecture.dispose());
function advance(stage:MechanicalStage,seconds:number){for(let i=0;i<Math.ceil(seconds/.025);i++)stage.update(.025);}
function fixture(id:number,assets:Map<string,THREE.Object3D>=kit.assets){
  const level=getTempleLevel(id),spatial=getTempleSpatialLevel(id),number=String(id).padStart(2,'0');
  const scene=new THREE.Scene(),gate=cloneCpuAsset(assets,`gate_${number}`),device=cloneCpuAsset(assets,`device_${number}`);
  gate.position.fromArray(spatial.exit);device.position.fromArray(spatial.mechanism);scene.add(gate,device);
  const hotspots=new Map<string,THREE.Group>();
  for(const hotspot of level.hotspots){
    const root=hotspot.item?cloneCpuAsset(assets,`base_${number}`):cloneCpuAsset(assets,`prop_${number}_${hotspot.id.replaceAll('-','_')}`);
    if(hotspot.item){const pickup=cloneCpuAsset(assets,hotspot.item.id);pickup.position.y=.69;pickup.scale.setScalar(1.7);root.add(pickup);}
    root.position.fromArray(spatial.hotspots[hotspot.id]);scene.add(root);hotspots.set(hotspot.id,root);
  }
  const vfx=new TempleVfx(scene,{quality:'low'});
  const stage=createMechanicalStage({level,spatial,gateRoot:gate,deviceRoot:device,hotspotRoots:hotspots,assets,vfx});
  const initial=structuredClone(createTempleSave().rooms[id-1]);
  const state=(patch:Partial<TempleRoomState>={})=>({...structuredClone(initial),...patch});
  const complete=state({inspected:level.hotspots.map(h=>h.id),collected:level.hotspots.flatMap(h=>h.item?[h.item.id]:[]),sceneSteps:level.sceneInteractions.map(s=>s.id),mechanism:[...level.mechanism.solution],solved:true});
  return {level,spatial,scene,gate,device,hotspots,vfx,stage,state,complete,dispose(){stage.dispose();vfx.dispose();}};
}

interface Pose { visible:boolean; matrix:number[] }
function geometryPoses(root:THREE.Object3D):Map<string,Pose>{
  root.updateWorldMatrix(true,true);const poses=new Map<string,Pose>();
  const visit=(object:THREE.Object3D,path:string)=>{
    if(object.userData.visualOnly)return;
    if(object instanceof THREE.Mesh&&object.geometry.getAttribute('position'))poses.set(path,{visible:cpuVisible(object),matrix:object.matrixWorld.elements.map(value=>Math.round(value*1e6)/1e6)});
    object.children.forEach((child,index)=>visit(child,`${path}/${index}:${child.name}`));
  };visit(root,root.name);return poses;
}
function changedGeometry(before:Map<string,Pose>,after:Map<string,Pose>):string[]{
  const changed:string[]=[];
  for(const [name,current] of after){const previous=before.get(name);if(!previous){if(current.visible)changed.push(name);continue;}
    if(current.visible!==previous.visible||current.visible&&current.matrix.some((value,index)=>Math.abs(value-previous.matrix[index])>2e-5))changed.push(name);
  }return changed;
}

interface WorldTriangle { triangle:ExtendedTriangle; bounds:THREE.Box3; mesh:string }
function worldTriangles(root:THREE.Object3D):WorldTriangle[]{
  root.updateWorldMatrix(true,true);const result:WorldTriangle[]=[];
  root.traverse(node=>{
    if(!(node instanceof THREE.Mesh)||!cpuVisible(node))return;
    const position=node.geometry.getAttribute('position'),indices=node.geometry.index;
    if(!position)return;
    for(let offset=0;offset<(indices?.count??position.count);offset+=3){
      const points=[0,1,2].map(index=>new THREE.Vector3().fromBufferAttribute(position,indices?indices.getX(offset+index):offset+index).applyMatrix4(node.matrixWorld));
      const triangle=new ExtendedTriangle(points[0],points[1],points[2]);
      if(triangle.getArea()<1e-12)continue;
      result.push({triangle,bounds:new THREE.Box3().setFromPoints(points),mesh:node.name});
    }
  });return result;
}
/** Triangle bounds only reject impossible pairs; a reported collision always
 * passes triangle/triangle SAT using the shipped indexed mesh and full TRS. */
function firstTriangleIntersection(left:WorldTriangle[],right:WorldTriangle[]):string|null{
  for(const a of left)for(const b of right)if(a.bounds.intersectsBox(b.bounds)&&a.triangle.intersectsTriangle(b.triangle))return `${a.mesh} / ${b.mesh}`;
  return null;
}

test('real GLB runtime opens ten distinct gates and clears an exact human passage in world Y-up',context=>{
  context.diagnostic(`Actual embedded GLB: ${kitBytes.byteLength} bytes / SHA256 ${kitHash}; CPU geometry/runtime, no GPU or texture loading.`);
  const signatures=new Set<string>();
  for(const level of TEMPLE_LEVELS){const f=fixture(level.id);try{
    const z=f.spatial.exit[2],passage=new THREE.Box3(new THREE.Vector3(-.65,.05,z-.15),new THREE.Vector3(.65,2.1,z+.30));
    f.stage.syncState(f.state(),false);const closed=intersectCpuTriangles(f.gate,passage);
    assert.ok(closed.count>0,`gate ${level.id} has no actual closed geometry in human passage`);
    const before=geometryPoses(f.gate);f.stage.syncState(f.complete);advance(f.stage,getMechanicalConfig(level.id).gateDuration*.5);
    assert.equal(f.stage.gatePassable,false,`gate ${level.id} passed midway`);assert.ok(changedGeometry(before,geometryPoses(f.gate)).length>0,`gate ${level.id} did not physically move`);
    advance(f.stage,getMechanicalConfig(level.id).gateDuration);assert.equal(f.stage.gateProgress,1);assert.equal(f.stage.gatePassable,true);
    const opened=intersectCpuTriangles(f.gate,passage);assert.equal(opened.count,0,`gate ${level.id} still fills human passage: ${opened.examples.join('; ')}`);
    const tracks:unknown[]=[];f.gate.traverse(node=>{if(node.userData.motion_kind)tracks.push([node.userData.motion_kind,node.userData.motion_axis,node.userData.motion_amount,node.userData.motion_start,node.userData.motion_end]);});
    signatures.add(JSON.stringify(tracks));
    const restored=fixture(level.id);try{restored.stage.syncState(f.complete,false);assert.deepEqual(geometryPoses(restored.gate),geometryPoses(f.gate));assert.equal(restored.stage.gatePassable,true);assert.equal(restored.vfx.stats().transientParticles,0);}finally{restored.dispose();}
  }finally{f.dispose();}}
  assert.equal(signatures.size,10,'Distinct gate names hide identical motion tracks');
});

test('actual folding shutters clear the rearward stone frame through every phase and retain solid parked side leaves',context=>{
  const f=fixture(6),oldFrame=cloneCpuAsset(architecture.assets,'cinematic_gate'),newFrame=cloneCpuAsset(architecture.assets,'cinematic_gate');
  try{
    oldFrame.position.fromArray(f.spatial.exit);
    const placement=getCinematicArchitecture(f.spatial).find(placed=>placed.name==='cinematic_gate')!;
    newFrame.position.fromArray(placement.position);newFrame.scale.fromArray(placement.scale);newFrame.rotation.y=placement.rotation;
    const oldTriangles=worldTriangles(oldFrame),newTriangles=worldTriangles(newFrame);
    assert.ok(oldTriangles.length>0&&newTriangles.length>0,'The regression must use actual carved-frame triangles');
    const leaves=Array.from({length:4},(_,index)=>f.gate.getObjectByName(`g06_shutter_${index}`)!);
    assert.ok(leaves.every(Boolean),'Four real folding leaves must exist');
    for(const progress of [0,.25,.5,.75,1]){
      f.stage.syncState(f.state(),false);f.stage.syncState(f.complete);advance(f.stage,getMechanicalConfig(6).gateDuration*progress);
      assert.ok(Math.abs(f.stage.gateProgress-progress)<1e-6,`Actual runtime did not reach phase ${progress}`);
      const leafTriangles=leaves.flatMap(worldTriangles);
      assert.ok(leafTriangles.length>0,'Invisible or missing leaves cannot satisfy clearance');
      const frameMaxZ=Math.max(...newTriangles.map(part=>part.bounds.max.z)),leafMinZ=Math.min(...leafTriangles.map(part=>part.bounds.min.z));
      assert.ok(frameMaxZ<leafMinZ,`Phase ${progress}: shifted carved frame and shutters have no depth separation (${frameMaxZ}, ${leafMinZ})`);
      assert.equal(firstTriangleIntersection(newTriangles,leafTriangles),null,`Phase ${progress}: rearward frame intersects a real shutter triangle`);
      if(progress===1){
        const oldHit=firstTriangleIntersection(oldTriangles,leafTriangles);
        assert.ok(oldHit,'Negative control: the former frame must really intersect an opened leaf, rather than merely overlap broad bounds');
        context.diagnostic(`Former frame/open leaf triangle SAT: ${oldHit}; new frame depth gap ${(leafMinZ-frameMaxZ).toFixed(4)}m.`);
      }
    }
    assert.equal(f.stage.gatePassable,true);
    const parked=getFoldedShutterCollisions(f.gate);
    assert.equal(parked.length,4);assert.equal(new Set(parked.map(box=>box.id)).size,4);
    const nav:NavigationRoom={...f.spatial.size,obstacles:parked},emptyNav:NavigationRoom={...f.spatial.size,obstacles:[]};
    for(const [index,box] of parked.entries()){
      const bounds=new THREE.Box3().setFromObject(leaves[index]),center=bounds.getCenter(new THREE.Vector3());
      assert.deepEqual([box.minX,box.maxX,box.minZ,box.maxZ],[bounds.min.x,bounds.max.x,bounds.min.z,bounds.max.z],'Parked collider must follow the actual animated world geometry');
      assert.ok(canStand(emptyNav,{x:center.x,z:center.z}),'The leaf centre must be inside the room, so room bounds cannot masquerade as collision');
      assert.equal(canStand(nav,{x:center.x,z:center.z}),false,`Parked leaf ${index} is traversable`);
      assert.ok(box.maxX<=-1.4||box.minX>=1.4,`Leaf ${index} collider invades the 2.8m central opening`);
    }
    const z=f.spatial.exit[2],opening=new THREE.Box3(new THREE.Vector3(-1.4,.05,z-.9),new THREE.Vector3(1.4,2.1,z+.8));
    for(const leaf of leaves)assert.equal(intersectCpuTriangles(leaf,opening).count,0,'A real parked leaf occupies the central human-height opening');
    // A .32m-radius traveller fits in a 2.8m opening at these centre lines;
    // the outer +-1.4m above is geometry clearance, not a player-centre claim.
    for(const x of [-1.05,0,1.05])for(const offset of [-.6,0,.6])assert.ok(canStand(nav,{x,z:z+offset}),`Parked leaves block the central route at ${x}/${offset}`);
  }finally{f.dispose();}
});

test('every one of thirty checkpoints moves real exported geometry or shows an installed object, and restores without rewards',()=>{
  let verified=0;const missing:string[]=[];
  for(const level of TEMPLE_LEVELS)for(const [index,step] of level.sceneInteractions.entries()){
    const f=fixture(level.id);try{
      const checkpointBefore=level.sceneInteractions.slice(0,index).map(s=>s.id);
      const patch={inspected:level.hotspots.map(h=>h.id),collected:level.hotspots.flatMap(h=>h.item?[h.item.id]:[]),sceneSteps:checkpointBefore,mechanism:[...(step.requires.mechanism??level.mechanism.initial)]};
      const initial=f.state(patch),completed=f.state({...patch,sceneSteps:[...checkpointBefore,step.id]}),saved=JSON.stringify(completed);
      f.stage.syncState(initial,false);const before=geometryPoses(f.scene);f.stage.syncState(completed);advance(f.stage,3);
      if(changedGeometry(before,geometryPoses(f.scene)).length===0)missing.push(`${level.id}/${step.id}`);
      assert.equal(JSON.stringify(completed),saved,`runtime consumed/rewarded ${step.id}`);
      const restored=fixture(level.id);try{
        restored.stage.syncState(completed,false);assert.deepEqual(geometryPoses(restored.device),geometryPoses(f.device),`${step.id} device restore differs`);
        for(const [id,hotspot] of restored.hotspots)assert.deepEqual(geometryPoses(hotspot),geometryPoses(f.hotspots.get(id)!),`${step.id} hotspot restore differs`);
        assert.equal(restored.vfx.stats().transientParticles,0);assert.equal(restored.vfx.stats().rings,0);
      }finally{restored.dispose();}verified++;
    }finally{f.dispose();}
  }assert.equal(verified,30);assert.deepEqual(missing,[],'Checkpoints with no actual node transform or installed visibility');
});

test('real exported water variants and bridges match the authored ports after every glTF parent transform',context=>{
  // Explicit CPU-only negative-control input: consume the existing build asset
  // directly instead of copying a model into a local rollback/backup package.
  const overrideBytes=process.env.TEMPLE_WATER_CPU_GLB?readFileSync(process.env.TEMPLE_WATER_CPU_GLB):null;
  const override=overrideBytes?parseCpuGlb(overrideBytes):null;
  const f=fixture(5,override?.assets??kit.assets);try{
    const testedBytes=overrideBytes??kitBytes;
    context.diagnostic(`Water CPU source: ${process.env.TEMPLE_WATER_CPU_GLB??'public/models/temple-mechanics/mechanics-kit.glb'}; ${testedBytes.byteLength} bytes / SHA256 ${createHash('sha256').update(testedBytes).digest('hex')}.`);
    f.device.updateWorldMatrix(true,true);const inverse=f.device.matrixWorld.clone().invert(),routes=new Map<string,number[][]>(),bridges:number[][][]=[],shapes=new Map<string,THREE.Object3D>();
    f.device.traverse(node=>{
      if(!Array.isArray(node.userData.centerline))return;
      const local=node.userData.centerline as number[][];
      assert.ok(local.length>=2);const points=local.map(p=>new THREE.Vector3().fromArray(p).applyMatrix4(node.matrixWorld).applyMatrix4(inverse).toArray());
      const control=node.parent?.userData.state_control;
      if(typeof control==='string'&&node.userData.variant_value){const key=`${Number(control.split('-').at(-1))-1}:${node.userData.variant_value}`;routes.set(key,points);shapes.set(key,node);}
      if(node.userData.water_role==='bridge')bridges.push(points);
      // Liquid centreline must sit over the actual bronze channel floor after
      // all parent transforms; an extras-only path in empty space fails.
      if(node.userData.state_role==='channel-shape'||node.userData.water_role==='bridge')for(const p of points){const world=new THREE.Vector3().fromArray(p).applyMatrix4(f.device.matrixWorld),floorBox=new THREE.Box3(world.clone().add(new THREE.Vector3(-.015,-.07,-.015)),world.clone().add(new THREE.Vector3(.015,-.003,.015)));
        assert.ok(intersectCpuTriangles(node,floorBox).count>0,`${node.name} water path has no actual floor at ${p}`);}
    });
    for(const [bay,center] of WATER_TOPOLOGY.bayCenters.entries())for(const variant of ['straight','vertical','right','left'] as WaterChannelValue[]){
      const points=routes.get(`${bay}:${variant}`);assert.ok(points,`Missing actual channel shape ${bay}/${variant}`);
      for(const p of points!)assert.ok(Math.abs(p[1]-.84)<.005,`channel ${bay}/${variant} exported outside actual water plane: ${p}`);
      const ports=WATER_TOPOLOGY.channels[bay][variant];
      const expected=ports.map(port=>[center[0]+WATER_TOPOLOGY.ports[port][0],.84,center[2]+WATER_TOPOLOGY.ports[port][2]]);
      for(const end of [points![0],points!.at(-1)!])assert.ok(expected.some(p=>new THREE.Vector3().fromArray(p).distanceTo(new THREE.Vector3().fromArray(end))<.005),`${bay}/${variant} endpoint is not its actual port ${end}`);
    }
    assert.equal(routes.size,12);
    assert.equal(bridges.length,2);for(const bridge of bridges)assert.ok(Math.abs(new THREE.Vector3().fromArray(bridge[0]).distanceTo(new THREE.Vector3().fromArray(bridge.at(-1)!))-.08)<.005,'Actual bridge length changed');
    // Test the assembled device, not an isolated U-channel: a deck or ornament
    // above .84m would hide the real flowing water despite valid port extras.
    const covered:string[]=[],longitudinalObstructions:string[]=[],ray=new THREE.Raycaster();let longitudinalRays=0;
    for(const [key,shape] of shapes){
      const [bay,variant]=key.split(':'),values=['vertical','vertical','vertical'];values[Number(bay)]=variant;
      f.stage.syncState(f.state({collected:[...f.level.mechanism.requiredItems],sceneSteps:f.level.sceneInteractions.slice(0,2).map(step=>step.id),mechanism:values}),false);
      f.device.updateWorldMatrix(true,true);assert.ok(cpuVisible(shape),`Selected actual channel ${key} is hidden`);
      const meshes:THREE.Mesh[]=[];f.device.traverse(node=>{if(node instanceof THREE.Mesh&&cpuVisible(node)&&(Array.isArray(node.material)?node.material:[node.material]).some(material=>material.visible&&(!material.transparent||material.opacity>.12)))meshes.push(node);});
      const points=shape.userData.centerline as number[][];
      for(const [index,p] of points.entries()){
        const water=new THREE.Vector3().fromArray(p).applyMatrix4(shape.matrixWorld);
        ray.set(water.clone().add(new THREE.Vector3(0,.75,0)),new THREE.Vector3(0,-1,0));ray.near=.01;ray.far=.9;
        const first=ray.intersectObjects(meshes,false)[0],local=first?.point.clone().applyMatrix4(inverse);
        let ownFloor=false,joinedPortFloor=false;
        for(let node:THREE.Object3D|null=first?.object??null;node;node=node.parent){
          if(node===shape)ownFloor=true;
          // At a shared port, the inlet/bridge floor and U floor can coincide
          // to floating-point precision. Accept only an authored water-path
          // endpoint at this actual port, still hit as real geometry below .83.
          if((index===0||index===points.length-1)&&['forward_inlet','forward_outlet','reverse_inlet','reverse_outlet','bridge'].includes(String(node.userData.water_role))&&Array.isArray(node.userData.centerline)){
            const ends=node.userData.centerline as number[][];
            joinedPortFloor=[ends[0],ends.at(-1)!].some(end=>{const endpoint=new THREE.Vector3().fromArray(end).applyMatrix4(node!.matrixWorld);return Math.hypot(endpoint.x-water.x,endpoint.z-water.z)<.005&&Math.abs(endpoint.y-water.y)<.005;});
          }
        }
        if(!first||!local||local.y>.83||local.y<.79||!ownFloor&&!joinedPortFloor)covered.push(`${key}[${index}] first=${first?.object.name??'none'} localY=${local?.y} ownFloor=${ownFloor} joinedPortFloor=${joinedPortFloor}`);
      }
      if(variant==='left'||variant==='right'){
        assert.equal(points.length,3,`L-channel ${key} must contain two actual straight legs`);
        // All actual visible device triangles participate, including bronze
        // inner walls; material transparency cannot excuse physical blockage.
        const solids:THREE.Mesh[]=[];f.device.traverse(node=>{if(node instanceof THREE.Mesh&&cpuVisible(node)&&(Array.isArray(node.material)?node.material:[node.material]).some(material=>material.visible))solids.push(node);});
        for(let segment=0;segment<points.length-1;segment++){
          const start=new THREE.Vector3().fromArray(points[segment]).applyMatrix4(shape.matrixWorld),end=new THREE.Vector3().fromArray(points[segment+1]).applyMatrix4(shape.matrixWorld);
          const direction=end.clone().sub(start),length=direction.length(),endpointInset=.003;
          assert.ok(length>endpointInset*2,`Actual water leg ${key}/${segment} is degenerate`);
          direction.normalize();ray.set(start.clone().addScaledVector(direction,endpointInset),direction);ray.near=.0001;ray.far=length-endpointInset*2-.000001;
          const first=ray.intersectObjects(solids,false)[0];longitudinalRays++;
          context.diagnostic(`Longitudinal water ${key}/${segment}: ${JSON.stringify({start:start.toArray(),end:end.toArray(),inset:endpointInset,first:first?{mesh:first.object.name,distance:first.distance,point:first.point.toArray()}:null})}`);
          if(first)longitudinalObstructions.push(`${key}/${segment} first=${first.object.name} distance=${first.distance.toFixed(6)} at=${JSON.stringify(first.point.clone().applyMatrix4(inverse).toArray())}`);
        }
      }
    }
    assert.equal(shapes.size,12);assert.deepEqual(covered,[],'Assembled device geometry covers a selected water channel centreline or port');
    assert.equal(longitudinalRays,12,'All three bays need both legs of both L variants checked');
    assert.deepEqual(longitudinalObstructions,[],'An actual inner wall crosses a longitudinal water centreline before its segment endpoint');
  }finally{f.dispose();override?.dispose();}
});

test('all four selected weights are real visible slot geometry and stage disposal retains shared GLB resources',()=>{
  const f=fixture(4);const shared=kit.assets.get('weight-one')!;const originals:THREE.BufferGeometry[]=[];shared.traverse(node=>{if(node instanceof THREE.Mesh)originals.push(node.geometry);});
  let disposed=0;const listener=()=>{disposed++;};for(const geometry of originals)geometry.addEventListener('dispose',listener);
  try{
    const weights=f.level.hotspots.flatMap(h=>h.item?[h.item.id]:[]);f.stage.syncState(f.state({collected:weights,mechanism:weights,sceneSteps:['release-scale']}),false);
    const visible=new Set<string>();f.device.traverse(node=>{if(node.name.startsWith('installed-')&&cpuVisible(node))visible.add(node.name.slice('installed-'.length));});
    assert.deepEqual([...visible].sort(),[...weights].sort(),'A selected weight has no actual visible installation');
    f.dispose();assert.equal(disposed,0,'Stage disposed shared GLB geometry');for(const geometry of originals)assert.ok(geometry.getAttribute('position').count>0);
  }finally{for(const geometry of originals)geometry.removeEventListener('dispose',listener);f.dispose();}
});

function propApproaches(f:ReturnType<typeof fixture>,hotspotId:string,focusHeight?:number):{positions:unknown[];rejected:unknown[]}{
  const obstacles=f.spatial.collisions.filter(obstacle=>obstacle.id!=='mechanism-body'&&!obstacle.id.startsWith('hotspot-'));
  const footprint=(root:THREE.Group,id:string)=>{
    const width=Number(root.userData.footprint_width)||.68,depth=Number(root.userData.footprint_depth)||.68;
    const x=root.position.x+(Number(root.userData.footprint_center_x)||0),z=root.position.z+(Number(root.userData.footprint_center_z)||0);
    obstacles.push({id,minX:x-width/2,maxX:x+width/2,minZ:z-depth/2,maxZ:z+depth/2});
  };
  footprint(f.device,'mechanism-body');
  for(const [id,root] of f.hotspots)if(Math.abs(root.position.x)>=1||Math.abs(root.position.z-f.spatial.mechanism[2])>=1)footprint(root,`hotspot-${id}`);
  const nav:NavigationRoom={width:f.spatial.size.width,depth:f.spatial.size.depth,obstacles:[...obstacles,...getCinematicGateCollisions(f.spatial,false)]};
  const target=f.hotspots.get(hotspotId)!;f.scene.updateMatrixWorld(true);
  const focus=new THREE.Box3().setFromObject(target).getCenter(new THREE.Vector3());focus.y=Math.max(.55,Math.min(2.05,focus.y));
  if(focusHeight!==undefined)focus.y=focusHeight;
  const meshes:THREE.Mesh[]=[];f.scene.traverse(object=>{if(object instanceof THREE.Mesh&&cpuVisible(object)&&(Array.isArray(object.material)?object.material:[object.material]).some(material=>material.visible&&(!material.transparent||material.opacity>.12)))meshes.push(object);});
  const ray=new THREE.Raycaster(),positions:unknown[]=[],rejected:unknown[]=[];
  const contains=(object:THREE.Object3D)=>{for(let node:THREE.Object3D|null=object;node;node=node.parent)if(node===target)return true;return false;};
  for(const radius of [1.3,2])for(const angle of [0,Math.PI/2,-Math.PI/2,Math.PI,Math.PI/4,-Math.PI/4,Math.PI*3/4,-Math.PI*3/4]){
    const requested={x:target.position.x+Math.sin(angle)*radius,z:target.position.z+Math.cos(angle)*radius};if(!canStand(nav,requested))continue;
    const route=findGroundPath(nav,{x:f.spatial.spawn[0],z:f.spatial.spawn[2]},requested),end=route.at(-1);
    if(!end||!canStand(nav,end)||Math.hypot(end.x-target.position.x,end.z-target.position.z)>2.12)continue;
    assert.ok(route.every(point=>canStand(nav,point)),'Approach A* route entered a real collider');
    const eye=new THREE.Vector3(end.x,1.65,end.z),direction=focus.clone().sub(eye),distance=direction.length();ray.set(eye,direction.normalize());ray.near=.05;ray.far=distance+.1;
    const hit=ray.intersectObjects(meshes,false)[0];
    if(hit&&contains(hit.object))positions.push({end,focus:focus.toArray(),hit:hit.object.name,pathPoints:route.length});
    else rejected.push({end,focus:focus.toArray(),hit:hit?.object.name,parent:hit?.object.parent?.name});
  }return {positions,rejected};
}

test('independent central props and pickups have real reachable eye-height LOS to their own mesh, without accepting the main device as a hit',context=>{
  const checked:string[]=[],missing:string[]=[];
  for(const level of TEMPLE_LEVELS){const f=fixture(level.id);try{
    f.stage.syncState(f.state(),false);
    // Actual indoor architecture participates in LOS, including the existing
    // arches and pillars. No rays are allowed to ignore an intervening mesh.
    for(const placed of getCinematicArchitecture(f.spatial)){
      const root=cloneCpuAsset(architecture.assets,placed.name);root.position.fromArray(placed.position);root.scale.fromArray(placed.scale);root.rotation.y=placed.rotation;f.scene.add(root);
    }
    for(const hotspot of level.hotspots){
      const root=f.hotspots.get(hotspot.id)!;
      if(!root.userData.related_device&&!(Math.abs(root.position.x)<=3&&Math.abs(root.position.z-f.spatial.mechanism[2])<1.2))continue;
      const result=propApproaches(f,hotspot.id);checked.push(`${level.id}/${hotspot.id}`);
      if(result.positions.length===0){missing.push(`${level.id}/${hotspot.id}`);context.diagnostic(`Unreachable ${level.id}/${hotspot.id}: ${JSON.stringify(result.rejected)}; raised visible face probes ${JSON.stringify([1.05,1.15,1.25].map(y=>({y,ownHits:propApproaches(f,hotspot.id,y).positions.length})))}`);}
      context.diagnostic(`${level.id}/${hotspot.id}: ${result.positions.length} own-mesh approaches, ${JSON.stringify(result.positions[0])}`);
    }
  }finally{f.dispose();}}
  assert.ok(checked.includes('3/frame')&&checked.includes('5/channels'),'Central optical and real water fixtures were not checked');
  assert.deepEqual(missing,[],'Independent prop is occluded at every real walkable approach');
});

test('the former rear-centre mirror lectern is rejected when the device physically hides every legal approach',()=>{
  const f=fixture(3);try{
    f.stage.syncState(f.state(),false);
    for(const placed of getCinematicArchitecture(f.spatial)){const root=cloneCpuAsset(architecture.assets,placed.name);root.position.fromArray(placed.position);root.scale.fromArray(placed.scale);root.rotation.y=placed.rotation;f.scene.add(root);}
    // Reconstruct only the known bad authored layout; no game state or input
    // radius is altered. The same ray and legal endpoint rules reject it.
    f.hotspots.get('frame')!.position.set(0,0,-3.1);
    const result=propApproaches(f,'frame');assert.equal(result.positions.length,0,'Regression accepted a device hit as the hidden lectern');assert.ok(result.rejected.length>0);
  }finally{f.dispose();}
});
