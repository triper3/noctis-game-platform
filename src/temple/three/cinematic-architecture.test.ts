import test from 'node:test';
import assert from 'node:assert/strict';
import { gateFrameOffset, getCinematicArchitecture, getCinematicGateCollisions } from './cinematic-architecture.ts';
import { TEMPLE_SPATIAL_LEVELS } from '../spatial-levels.ts';
import { canStand, findGroundPath, moveOnGround } from './navigation.ts';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { TEMPLE_LEVELS } from '../levels.ts';
import { FIRST_PERSON_EYE_HEIGHT } from './first-person.ts';
import { createCinematicEnvironment } from './cinematic-environment.ts';

interface GeometryGLB {
  nodes: { name?: string; mesh?: number; children?: number[]; matrix?: number[]; translation?: number[]; rotation?: number[]; scale?: number[] }[];
  meshes: { primitives: { attributes: { POSITION: number }; indices: number }[] }[];
  accessors: { bufferView: number; byteOffset?: number; componentType: number; count: number }[];
  bufferViews: { byteOffset?: number; byteStride?: number }[];
}

/** Read the shipped Blender triangles directly. No DOM, texture decode, build,
 * Blender process or WebGL context is needed to test physical sightlines. */
function cinematicStoneGeometry() {
  const bytes=readFileSync(new URL('../../../public/models/temple-cinematic/environment-kit.glb',import.meta.url));
  const jsonLength=bytes.readUInt32LE(12);
  const glb=JSON.parse(bytes.subarray(20,20+jsonLength).toString()) as GeometryGLB;
  const binaryStart=28+jsonLength;
  const geometries=new Set<THREE.BufferGeometry>();
  const material=new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
  const accessor=(index:number,components:number) => {
    const a=glb.accessors[index], view=glb.bufferViews[a.bufferView];
    const componentBytes=a.componentType===5123?2:4;
    assert.ok([5126,5123,5125].includes(a.componentType),'fixture supports the exported position and index types');
    const values=a.componentType===5126?new Float32Array(a.count*components):new Uint32Array(a.count*components);
    for(let i=0;i<a.count;i++) for(let c=0;c<components;c++) {
      const offset=binaryStart+(view.byteOffset??0)+(a.byteOffset??0)+i*(view.byteStride??componentBytes*components)+c*componentBytes;
      values[i*components+c]=a.componentType===5126?bytes.readFloatLE(offset):a.componentType===5123?bytes.readUInt16LE(offset):bytes.readUInt32LE(offset);
    }
    return new THREE.BufferAttribute(values,components);
  };
  const node=(index:number):THREE.Group => {
    const source=glb.nodes[index], group=new THREE.Group(); group.name=source.name??'';
    if(source.matrix){group.matrix.fromArray(source.matrix);group.matrix.decompose(group.position,group.quaternion,group.scale);}
    if(source.translation)group.position.fromArray(source.translation);
    if(source.rotation)group.quaternion.fromArray(source.rotation);
    if(source.scale)group.scale.fromArray(source.scale);
    if(source.mesh!==undefined) for(const primitive of glb.meshes[source.mesh].primitives) {
      const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',accessor(primitive.attributes.POSITION,3));geometry.setIndex(accessor(primitive.indices,1));geometries.add(geometry);
      const mesh=new THREE.Mesh(geometry,material);mesh.name=group.name;group.add(mesh);
    }
    for(const child of source.children??[])group.add(node(child));
    return group;
  };
  const templates=new Map<string,THREE.Group>();
  return {
    template(name:string) {
      if(!templates.has(name)){const index=glb.nodes.findIndex(n=>n.name===name);assert.ok(index>=0,`shipped template ${name} exists`);templates.set(name,node(index));}
      return templates.get(name)!.clone(true);
    },
    dispose(){geometries.forEach(geometry=>geometry.dispose());material.dispose();},
  };
}

test('cinematic architecture preserves flat floors, pillar footprints and stable gates in all ten rooms',()=>{
  for(const room of TEMPLE_SPATIAL_LEVELS) {
    const plan=getCinematicArchitecture(room);
    assert.deepEqual(plan,getCinematicArchitecture(room));
    const tiles=plan.filter(p=>p.name==='cinematic_floor');
    assert.equal(tiles.length,room.size.width*room.size.depth/4);
    assert.ok(tiles.every(p=>p.position[1]===0 && p.scale.every(v=>v===1)));
    const columns=plan.filter(p=>p.name==='cinematic_column');
    assert.equal(columns.length,4);
    assert.deepEqual(columns.map(p=>p.position),[[-6.7,0,-4.75],[-6.7,0,4.25],[6.7,0,-4.75],[6.7,0,4.25]]);
    const frameOffset=room.levelId===6?-.9:0;
    assert.equal(gateFrameOffset(room),frameOffset,'Only the folding gate needs a rearward stone frame');
    assert.deepEqual(plan.find(p=>p.name==='cinematic_gate')?.position,[room.exit[0],room.exit[1],room.exit[2]+frameOffset]);
    assert.ok(plan.every(p=>p.position.every(Number.isFinite)&&p.scale.every(v=>v>0)));
  }
});
test('carved jambs remain solid while an unlocked central doorway is traversable',()=>{
  for(const room of TEMPLE_SPATIAL_LEVELS) {
    for(const open of [false,true]) {
      const nav={...room.size,obstacles:[...room.collisions,...getCinematicGateCollisions(room,open)]};
      const frameZ=room.exit[2]+(room.levelId===6?-.9:0);
      for(const x of [-2.26,2.26]) assert.equal(canStand(nav,{x,z:frameZ}),false);
      assert.equal(canStand(nav,{x:0,z:room.exit[2]}),open);
      const approach={x:0,z:room.exit[2]+1.5};
      assert.ok(findGroundPath(nav,{x:0,z:6.8},approach).length>0);
      const moved=moveOnGround(nav,approach,0,-3);
      assert.equal(moved.z<room.exit[2],open);
    }
    const lowWindows=getCinematicArchitecture(room).filter(p=>p.name==='cinematic_water_window');
    assert.equal(lowWindows.length>0,room.levelId===5||room.levelId===10);
  }
});
test('all-around bays and scenic rubble remain outside the playable footprint',()=>{
  for(const room of TEMPLE_SPATIAL_LEVELS) {
    const plan=getCinematicArchitecture(room);
    const front=plan.filter(p=>p.name==='cinematic_wall'&&p.position[2]>room.size.depth/2&&p.position[1]===0);
    assert.equal(front.length,4);
    for(const p of plan.filter(p=>p.name==='cinematic_rubble')) {
      assert.ok(Math.abs(p.position[0])>=room.size.width/2+0.8);
    }
    assert.ok(plan.filter(p=>p.name==='cinematic_window').length>0 || room.theme==='library');
    assert.equal(plan.filter(p=>p.name==='fern_cluster').length,room.levelId===1?4:0);
  }
});

test('oracle story tablet has physical clearance from the altar and a reachable front approach',()=>{
  const room=TEMPLE_SPATIAL_LEVELS.find(room=>room.levelId===9)!;
  const [x,,z]=room.hotspots.story;
  // The exported altar is 2.34 x 1.50m at ground level. The 0.7-scaled
  // rune tablet has a 0.735 x 0.455m foot; they must not be nested solids.
  assert.ok(Math.abs(x-room.mechanism[0])>(2.34+0.735)/2||Math.abs(z-room.mechanism[2])>(1.50+0.455)/2);
  assert.ok(room.collisions.some(box=>box.id==='hotspot-story'));
  const nav={...room.size,obstacles:[...room.collisions,...getCinematicGateCollisions(room,false)]};
  const approach={x,z:z+1.3};
  assert.ok(canStand(nav,approach));
  const path=findGroundPath(nav,{x:0,z:6.8},approach);
  assert.ok(path.length>0);
  assert.ok(Math.hypot(path.at(-1)!.x-x,path.at(-1)!.z-z)<2.2);
});

test('standing eyes in both water rooms see actual channel meshes over the shipped stone sills and rails',()=>{
  const stone=cinematicStoneGeometry();
  try {
    for(const room of TEMPLE_SPATIAL_LEVELS.filter(room=>room.levelId===5||room.levelId===10)) {
      const scene=new THREE.Scene(), roomGroup=new THREE.Group(), architecture=new THREE.Group();scene.add(roomGroup);roomGroup.add(architecture);
      const plan=getCinematicArchitecture(room);
      for(const p of plan.filter(p=>['cinematic_water_window','cinematic_window','cinematic_wall','balustrade'].includes(p.name))) {
        const object=stone.template(p.name);object.position.set(...p.position);object.scale.set(...p.scale);object.rotation.y=p.rotation;architecture.add(object);
      }
      const environment=createCinematicEnvironment(scene,roomGroup,new THREE.PerspectiveCamera(),TEMPLE_LEVELS.find(level=>level.id===room.levelId)!,room);
      try {
        scene.updateMatrixWorld(true);
        for(const [index,channel] of environment.config.waterChannels.entries()) {
          const side=Math.sign(channel.x);
          const bay=plan.filter(p=>p.name==='cinematic_water_window'&&Math.sign(p.position[0])===side).sort((a,b)=>Math.abs(a.position[2])-Math.abs(b.position[2]))[0];
          assert.ok(bay);
          const eye=new THREE.Vector3(side*(room.size.width/2-.37),FIRST_PERSON_EYE_HEIGHT,bay.position[2]+.2);
          const water=environment.group.getObjectByName(`outside-channel-${index}`)!;
          const ray=new THREE.Raycaster(eye,new THREE.Vector3(side*Math.cos(.5),-Math.sin(.5),0),.05,8);
          const hit=ray.intersectObjects([architecture,water],true)[0];
          assert.equal(hit?.object,water,`room ${room.levelId} side ${side}: standing downward view reaches the water before stone`);
          assert.ok(Math.abs(hit.point.x)>room.size.width/2,'visible water remains outside the walkable floor');
          // The previously full-height carved cap must really obstruct this
          // same ray: the regression cannot pass with a synthetic empty wall.
          const rails=architecture.children.filter(object=>object.name==='balustrade');
          const scales=rails.map(object=>object.scale.y);
          rails.forEach(object=>object.scale.y=1);scene.updateMatrixWorld(true);
          assert.notEqual(ray.intersectObjects([architecture,water],true)[0]?.object,water,'the old full-height cap occludes this view');
          rails.forEach((object,i)=>object.scale.y=scales[i]);scene.updateMatrixWorld(true);
        }
      } finally {environment.dispose();}
    }
  } finally {stone.dispose();}
});
