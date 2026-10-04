import test from 'node:test';
import assert from 'node:assert/strict';
import { getCinematicArchitecture, getCinematicGateCollisions } from './cinematic-architecture.ts';
import { TEMPLE_SPATIAL_LEVELS } from '../spatial-levels.ts';
import { canStand, findGroundPath, moveOnGround } from './navigation.ts';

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
    assert.deepEqual(plan.find(p=>p.name==='cinematic_gate')?.position,room.exit);
    assert.ok(plan.every(p=>p.position.every(Number.isFinite)&&p.scale.every(v=>v>0)));
  }
});
test('carved jambs remain solid while an unlocked central doorway is traversable',()=>{
  for(const room of TEMPLE_SPATIAL_LEVELS) {
    for(const open of [false,true]) {
      const nav={...room.size,obstacles:[...room.collisions,...getCinematicGateCollisions(room,open)]};
      for(const x of [-2.26,2.26]) assert.equal(canStand(nav,{x,z:room.exit[2]}),false);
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
