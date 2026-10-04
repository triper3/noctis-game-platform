import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { getTempleLevel } from '../levels.ts';
import { createTempleSave } from '../model.ts';
import type { TempleRoomState } from '../model.ts';
import { getTempleSpatialLevel } from '../spatial-levels.ts';
import { TempleVfx } from './vfx.ts';
import { createMechanicalStage } from './mechanical-stage.ts';
import type { MechanicalStage } from './mechanical-stage.ts';

function advance(stage:MechanicalStage,seconds:number){for(let i=0;i<Math.ceil(seconds/.025);i++)stage.update(.025);}
function fixture(id:number){
  const scene=new THREE.Scene(),gateRoot=new THREE.Group(),deviceRoot=new THREE.Group(),hotspotRoots=new Map<string,THREE.Group>(),assets=new Map<string,THREE.Object3D>();
  scene.add(gateRoot,deviceRoot);const level=getTempleLevel(id),spatial=getTempleSpatialLevel(id);
  const geometry=new THREE.BoxGeometry(.08,.1,.08),material=new THREE.MeshStandardMaterial({color:'#654f32'});material.name='Mechanic Bronze';
  const cyan=new THREE.MeshStandardMaterial({emissive:'#50dfff',emissiveIntensity:.7});cyan.name='Mechanic Cyan';
  const part=(name:string,data:Record<string,unknown>,parent:THREE.Object3D=deviceRoot)=>{const n=new THREE.Group();n.name=name;n.userData=data;n.add(new THREE.Mesh(geometry,material));parent.add(n);return n;};
  const gateRelease=part(`g${id}_release`,{motion_kind:'translation',motion_axis:'x',motion_amount:.3,motion_start:0,motion_end:.25},gateRoot);
  const gateLeaf=part(`g${id}_leaf`,{motion_kind:'translation',motion_axis:'y',motion_amount:3.5,motion_start:.25,motion_end:1},gateRoot);
  for(const item of level.hotspots.flatMap(h=>h.item?[h.item]:[])){const n=new THREE.Group();n.add(new THREE.Mesh(geometry,material));assets.set(item.id,n);}
  const stepNodes=new Map<string,THREE.Group>();
  for(const step of level.sceneInteractions){const root=hotspotRoots.get(step.hotspotId)??new THREE.Group();hotspotRoots.set(step.hotspotId,root);scene.add(root);stepNodes.set(step.id,part(`step-${step.id}`,{motion_kind:'translation',motion_axis:'x',motion_amount:.25,state_step:step.id},root));}
  for(const control of level.mechanism.controls){
    if(level.mechanism.kind==='dials'&&id!==5){const n=part(id===3?`d03_mirror_${control.id.slice(-1)}`:`dial-${control.id}`,{motion_kind:'rotation',motion_axis:'y',motion_amount:Math.PI*2,state_role:'dial',state_control:control.id});if(id===3){n.position.set((Number(control.id.slice(-1))-2)*.8,.84,0);n.userData.beam_anchor_local=[0,.73,.03];}}
    if(level.mechanism.kind==='sequence'||level.mechanism.kind==='toggle'){
      const n=part(`signal-${control.id}`,{state_role:id===6?'lamp':'sequence-control',state_control:control.id});n.add(new THREE.Mesh(geometry,cyan));
    }
    if(id===9)part(`d09_slot_${control.id.slice(-1)}`,{state_role:'arrangement-slot',state_control:control.id});
  }
  if(id===3){part('d03_crystal_slot',{beam_anchor_local:[0,.15,0]}).position.set(-1.05,.99,-.03);part('d03_shutter',{motion_kind:'translation',motion_axis:'y',motion_amount:.42,state_step:'trace-beam',beam_anchor_local:[0,0,.07]}).position.set(-1.02,1.34,.12);}
  if(id===4){const beam=part('d04_beam',{motion_kind:'rotation',motion_axis:'z',motion_amount:.25,state_role:'balance-beam'});for(const side of ['l','r']){
    const pan=part(`d04_pan_${side}`,{state_role:'balance-pan'},beam);pan.position.set(side==='l'?-.88:.88,-.56,0);
    for(let i=0;i<2;i++)part(`d04_weight_slot_${(side==='l'?0:2)+i}`,{state_role:'weight-slot'},pan);
  }}
  if(id===6){part('memory-pulse',{state_role:'memory',state_step:'record-pulse'}).add(new THREE.Mesh(geometry,cyan));}
  if(id===5){
    for(let bay=0;bay<3;bay++){const channel=part(`d05_channel_${bay+1}`,{state_role:'channel',state_control:`channel-${bay+1}`});channel.position.set((bay-1)*.8,.82,0);
      const paths:Record<string,number[][]>={vertical:[[0,.02,-.36],[0,.02,.36]],straight:[[-.36,.02,0],[.36,.02,0]],right:bay===0?[[0,.02,-.36],[0,.02,0],[.36,.02,0]]:[[-.36,.02,0],[0,.02,0],[0,.02,-.36]],left:bay===0?[[0,.02,.36],[0,.02,0],[.36,.02,0]]:[[-.36,.02,0],[0,.02,0],[0,.02,.36]]};
      for(const [value,centerline] of Object.entries(paths))part(`d05_channel_${bay+1}_shape_${value}`,{variant_value:value,centerline,water_width:.14},channel);
    }
    for(const [role,x,z1,z2] of [['forward_inlet',-.8,-.72,-.36],['forward_outlet',.8,.36,.72],['reverse_inlet',.8,-.72,-.36],['reverse_outlet',-.8,.36,.72]] as const)part(role,{water_role:role,centerline:[[x,.84,z1],[x,.84,z2]],water_width:.14});
    for(const x of [-.4,.4])part(`bridge-${x}`,{water_role:'bridge',centerline:[[x-.04,.84,0],[x+.04,.84,0]],water_width:.14});
    part('d05_water_forward',{water_bounds:[.8,.55,.72,.44,.25,.14]});part('d05_water_reverse',{water_bounds:[-.8,.55,.72,.44,.25,.14]});
    part('d05_float',{motion_kind:'translation',motion_axis:'y',motion_amount:.22,state_step:'release-water'}).position.set(.8,.63,.72);
    part('d05_outlet_sand',{motion_kind:'translation',motion_axis:'z',motion_amount:.35,state_step:'flush-outlet'}).position.set(4.9,.9,-1);
    part('d05_pipeline',{network_paths_json:JSON.stringify({
      forward_supply:[[-4.9,.35,6],[-4.9,3.05,6],[-.8,3.05,-.72],[-.8,.84,-.72]],
      forward_delivery:[[.8,.80,.72],[.8,3.05,.72],[4.9,3.05,-1],[4.9,.9,-1],[1.78,1.05,-4.9]],
      reverse_supply:[[-4.9,.35,6],[-4.9,3.05,6],[4.9,3.05,-1],[.8,3.05,-.72],[.8,.84,-.72]],
      reverse_return:[[-.8,.80,.72],[-.8,3.05,.72],[-4.9,3.05,6],[-4.9,.35,6]],
    })});
    part('valve-slot',{installed_item_id:'water-wheel',install_step:'fit-wheel',installed_scale:1});
  }
  const vfx=new TempleVfx(scene,{quality:'low'});
  const stage=createMechanicalStage({level,spatial,gateRoot,deviceRoot,hotspotRoots,assets,vfx});
  const initial=createTempleSave().rooms[id-1];
  const state=(patch:Partial<TempleRoomState>={})=>({...initial,inspected:[],collected:[],sceneSteps:[],mechanism:[...initial.mechanism],...patch});
  const cleanup=()=>{stage.dispose();vfx.dispose();geometry.dispose();material.dispose();cyan.dispose();};
  return {scene,stage,level,deviceRoot,gateRoot,gateRelease,gateLeaf,stepNodes,assets,material,cyan,geometry,vfx,state,cleanup};
}

test('all ten solved transitions use authored phases and block traversal until every pivot finishes',()=>{
  for(let id=1;id<=10;id++){const f=fixture(id);f.stage.syncState(f.state(),false);f.stage.syncState(f.state({solved:true}),true);
    assert.equal(f.stage.gateAnimating,true);assert.equal(f.stage.gatePassable,false);advance(f.stage,.1);assert.ok(f.gateRelease.position.x>0);assert.equal(f.gateLeaf.position.y,0);
    advance(f.stage,1.1);assert.equal(f.stage.gatePassable,false);const duration=Number(f.stage.diagnostics().gateSeconds);advance(f.stage,duration);
    assert.equal(f.stage.gatePassable,true);assert.equal(f.stage.gateAnimating,false);assert.equal(f.stage.gateProgress,1);assert.equal(f.gateRelease.position.x,.3);assert.equal(f.gateLeaf.position.y,3.5);f.cleanup();
  }
});

test('restoring solved saves opens immediately without VFX replay; reset and unrelated content remain independent',()=>{
  const f=fixture(1),unrelated=new THREE.Group();f.scene.add(unrelated);f.stage.syncState(f.state({solved:true,cleared:true}),false);
  assert.equal(f.stage.gatePassable,true);assert.equal(f.stage.gateAnimating,false);assert.equal(f.stage.gateProgress,1);assert.equal(f.vfx.stats().transientParticles,0);assert.equal(f.vfx.stats().rings,0);
  f.stage.syncState(f.state(),false);assert.equal(f.gateLeaf.position.y,0);assert.equal(f.stage.gatePassable,false);
  f.stage.dispose();f.stage.dispose();assert.ok(f.scene.children.includes(unrelated));assert.ok(f.scene.children.includes(f.gateRoot));f.cleanup();
});

test('all thirty checkpoints transform actual hotspot pivots and survive input clearing',()=>{
  for(let id=1;id<=10;id++){const f=fixture(id);f.stage.syncState(f.state(),false);
    const steps=f.level.sceneInteractions.map(s=>s.id);f.stage.syncState(f.state({sceneSteps:steps,collected:f.level.hotspots.flatMap(h=>h.item?[h.item.id]:[]),mechanism:[...f.level.mechanism.solution]}));advance(f.stage,1.2);
    for(const step of steps)assert.ok((f.stepNodes.get(step)?.position.x??0)>.249,`room ${id} ${step} never moved`);
    f.stage.syncState(f.state({sceneSteps:steps,collected:f.level.hotspots.flatMap(h=>h.item?[h.item.id]:[])}));advance(f.stage,.2);
    for(const step of steps)assert.ok((f.stepNodes.get(step)?.position.x??0)>.249);f.cleanup();
  }
});

test('pause and quality changes cannot advance a mechanical gate or implicitly resume it',()=>{
  const f=fixture(7);f.stage.syncState(f.state(),false);f.stage.syncState(f.state({solved:true}));advance(f.stage,.4);const pose=f.gateRelease.position.x,progress=f.stage.gateProgress;
  f.stage.pause(true);f.stage.setOptions('low',false);advance(f.stage,3);assert.equal(f.stage.gateProgress,progress);assert.equal(f.gateRelease.position.x,pose);assert.equal(f.stage.diagnostics().paused,true);
  f.stage.pause(false);advance(f.stage,6);assert.equal(f.stage.gatePassable,true);f.cleanup();
});

test('dial wrap advances one quarter turn and linked controls retain independent real transforms',()=>{
  const f=fixture(3),dial=f.deviceRoot.getObjectByName('d03_mirror_1')!;f.stage.syncState(f.state({mechanism:['west','west','west']}),false);const before=dial.rotation.y;
  f.stage.syncState(f.state({mechanism:['north','north','north']}));advance(f.stage,1);assert.ok(dial.rotation.y>before);assert.ok(Math.abs(dial.rotation.y-Math.PI*2)<.001);f.cleanup();
});

test('mirrorlight has four real moving part endpoints only under the current correct mirror input',()=>{
  const f=fixture(3),mesh=f.deviceRoot.getObjectByName('mirrorlight-bound-to-device-parts') as THREE.InstancedMesh<THREE.CylinderGeometry,THREE.ShaderMaterial>;
  f.stage.syncState(f.state({sceneSteps:['trace-beam'],mechanism:['north','south','west']}),false);assert.equal(mesh.visible,false);
  f.stage.syncState(f.state({sceneSteps:['trace-beam'],mechanism:['east','south','west']}),false);assert.equal(mesh.visible,true);assert.equal(mesh.count,4);assert.equal(f.stage.diagnostics().feedbackDrawCeiling,1);
  const matrix=new THREE.Matrix4(),center=new THREE.Vector3(),source=new THREE.Vector3(),mirror=new THREE.Vector3();mesh.getMatrixAt(0,matrix);center.setFromMatrixPosition(matrix);
  const seat=f.deviceRoot.getObjectByName('d03_crystal_slot')!,face=f.deviceRoot.getObjectByName('d03_mirror_1')!;source.set(0,.15,0).applyMatrix4(seat.matrixWorld);mirror.set(0,.73,.03).applyMatrix4(face.matrixWorld);
  source.add(mirror).multiplyScalar(.5);assert.ok(center.distanceTo(source)<1e-6,'beam endpoint is disconnected from its physical part');
  advance(f.stage,.3);const time=mesh.material.uniforms.uTime.value;f.stage.pause(true);advance(f.stage,1);assert.equal(mesh.material.uniforms.uTime.value,time);
  f.stage.pause(false);f.stage.setOptions('low',true);advance(f.stage,1);assert.equal(mesh.material.uniforms.uMotion.value,0);assert.equal(mesh.visible,true);assert.ok(mesh.material.uniforms.uBrightness.value<1);
  f.stage.syncState(f.state({sceneSteps:['trace-beam'],mechanism:['east','north','west']}));assert.equal(mesh.visible,false);assert.equal(f.stage.diagnostics().opticalSegments,0);f.cleanup();
});

test('all four selected weights remain visible; tilt and pendulum compensation preserve the pan orientation',()=>{
  const f=fixture(4),weights=['weight-one','weight-two','weight-three','weight-five'];f.stage.syncState(f.state({collected:weights,mechanism:weights,sceneSteps:['release-scale']}),false);
  let visible=0;f.deviceRoot.traverse(o=>{if(o.name.startsWith('installed-weight-')&&o.visible)visible++;});assert.equal(visible,4);
  assert.equal(f.stage.diagnostics().weightTotal,11);
  const beam=f.deviceRoot.getObjectByName('d04_beam')!,left=f.deviceRoot.getObjectByName('d04_pan_l')!;assert.ok(beam.rotation.z>0);assert.ok(Math.abs(beam.rotation.z+left.rotation.z)<1e-8);
  f.stage.syncState(f.state({collected:weights,mechanism:['weight-one','weight-five'],sceneSteps:['release-scale','zero-scale']}),false);assert.equal(beam.rotation.z,0);
  f.stage.syncState(f.state({collected:weights,mechanism:['weight-two','weight-five'],sceneSteps:['release-scale','zero-scale','latch-scale']}),false);assert.ok(beam.rotation.z>0);f.cleanup();
});

test('newly flushed liquid waits for the actual sand plug withdrawal rather than crossing the obstructed outlet',()=>{
  const f=fixture(5);f.stage.syncState(f.state({collected:['water-wheel'],sceneSteps:['fit-wheel'],mechanism:['left','straight','right']}),false);
  f.stage.syncState(f.state({collected:['water-wheel'],sceneSteps:['fit-wheel','flush-outlet'],mechanism:['left','straight','right']}));f.stage.update(.025);
  assert.equal(f.stage.diagnostics().liquidVolumes,0);assert.equal(f.stage.diagnostics().waterParticles,0);
  const mesh=f.deviceRoot.getObjectByName('connected-moonwater-surfaces') as THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>;assert.equal(mesh.material.uniforms.uFlow.value,0);
  advance(f.stage,.5);assert.ok(Number(f.stage.diagnostics().liquidVolumes)>0);assert.equal(mesh.material.uniforms.uFlow.value,1);assert.ok(f.deviceRoot.getObjectByName('d05_outlet_sand')!.position.z>-.66);f.cleanup();
});

test('reverse flushing, forward filling and broken routes share the full authored network without crossing a disconnection',()=>{
  const f=fixture(5),collected=['water-wheel'];f.stage.syncState(f.state(),false);
  f.stage.syncState(f.state({collected,sceneSteps:['fit-wheel','flush-outlet'],mechanism:['left','straight','right']}),false);f.stage.update(.025);let d=f.stage.diagnostics();
  assert.equal(d.flowMode,'reverse');assert.equal(d.connectedWaterSegments,3);assert.equal(d.networkReady,true);assert.ok(Number(d.networkPoints)>11);assert.ok(Number(d.networkLength)>20);assert.ok(Number(d.liquidVolumes)>0);
  const reverseMesh=f.deviceRoot.getObjectByName('connected-moonwater-surfaces') as THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>;assert.equal(reverseMesh.material.uniforms.uFillReverse.value,1);assert.equal(reverseMesh.material.uniforms.uFillForward.value,0);
  f.stage.syncState(f.state({collected,sceneSteps:['fit-wheel','flush-outlet','release-water'],mechanism:['right','straight','left']}));advance(f.stage,1);d=f.stage.diagnostics();assert.equal(d.flowMode,'forward');assert.equal(d.flowDirection,1);assert.ok(Number(d.waterLevel)>.999);assert.ok(f.deviceRoot.getObjectByName('d05_float')!.position.y>.849);
  f.stage.syncState(f.state({collected,sceneSteps:['fit-wheel','flush-outlet','release-water'],mechanism:['right','vertical','left']}));f.stage.update(.025);d=f.stage.diagnostics();assert.equal(d.flowMode,'stopped');assert.equal(d.connectedWaterSegments,1);assert.equal(d.waterParticles,0);assert.equal(d.liquidVolumes,0);assert.ok(Number(d.networkPoints)<20);
  // No unreachable downstream surface is enabled merely because the old checkpoint remains true.
  const enabled=reverseMesh.geometry.getAttribute('aEnabled');const nonzero=Array.from(enabled.array).filter(x=>x===1).length;assert.ok(nonzero>0);assert.ok(nonzero<enabled.count);f.cleanup();
});

test('low quality and reduced motion retain water levels and mechanical final poses with fixed bounded batches',()=>{
  const f=fixture(5);f.stage.setOptions('low',true);f.stage.syncState(f.state({collected:['water-wheel'],sceneSteps:['fit-wheel','flush-outlet','release-water'],mechanism:['right','straight','left'],solved:true}),false);f.stage.update(1);
  const d=f.stage.diagnostics();assert.equal(f.stage.gatePassable,true);assert.equal(d.waterLevel,1);assert.equal(d.waterParticles,0);assert.equal(d.liquidVolumes,0);assert.equal(d.feedbackDrawCeiling,3);
  const group=f.deviceRoot.getObjectByName('mechanical-feedback-5')!,count=group.children.length;for(let i=0;i<1000;i++)f.stage.update(.016);assert.equal(group.children.length,count);assert.equal(d.elapsed,0);f.cleanup();
});

test('signal ownership leaves shared PBR metal untouched and restores borrowed resources exactly once on dispose',()=>{
  const f=fixture(6),lamp=f.deviceRoot.getObjectByName('signal-sun')!;const metal=lamp.children[0] as THREE.Mesh,emitter=lamp.children[1] as THREE.Mesh;
  assert.equal(metal.material,f.material);assert.notEqual(emitter.material,f.cyan);const own=emitter.material as THREE.Material;let originalDisposals=0,ownedDisposals=0;
  f.material.addEventListener('dispose',()=>originalDisposals++);f.cyan.addEventListener('dispose',()=>originalDisposals++);f.geometry.addEventListener('dispose',()=>originalDisposals++);own.addEventListener('dispose',()=>ownedDisposals++);
  f.stage.syncState(f.state({mechanism:['sun','river'],sceneSteps:['socket-core','record-pulse']}),false);assert.ok((emitter.material as THREE.MeshStandardMaterial).emissiveIntensity>0);
  f.stage.syncState(f.state({sceneSteps:['socket-core','record-pulse']}),false);assert.equal((emitter.material as THREE.MeshStandardMaterial).emissiveIntensity,0);
  const memory=f.deviceRoot.getObjectByName('memory-pulse')!.children[1] as THREE.Mesh;assert.ok((memory.material as THREE.MeshStandardMaterial).emissiveIntensity>0);
  f.stage.dispose();f.stage.dispose();assert.equal(originalDisposals,0);assert.equal(ownedDisposals,1);assert.equal(emitter.material,f.cyan);f.cleanup();
});

test('a missing gate rig fails clearly and does not leave a procedural feedback group attached',()=>{
  const device=new THREE.Group(),vfx=new TempleVfx(new THREE.Scene());assert.throws(()=>createMechanicalStage({level:getTempleLevel(1),spatial:getTempleSpatialLevel(1),gateRoot:new THREE.Group(),deviceRoot:device,hotspotRoots:new Map(),assets:new Map(),vfx}),/no Blender motion pivots/);assert.equal(device.children.length,0);vfx.dispose();
});
