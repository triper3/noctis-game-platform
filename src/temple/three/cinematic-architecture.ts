import type { TempleCollisionBox, TempleSpatialLevel } from '../spatial-levels';
import { Box3, type Object3D } from 'three';

export interface ArchitecturalPlacement {
  name: string;
  position: [number, number, number];
  scale: [number, number, number];
  rotation: number;
}

export const gateFrameOffset = (room: TempleSpatialLevel) => room.levelId === 6 ? -0.9 : 0;

/** The carved stone frame sits behind the folding shutters in room six.
 * Closed-door collision still follows the mechanical door's actual plane. */
export function getCinematicGateCollisions(room: TempleSpatialLevel, open: boolean): TempleCollisionBox[] {
  const z=room.exit[2], frameZ=z+gateFrameOffset(room);
  return [
    {id:'gate-left-jamb',minX:-2.84,maxX:-1.73,minZ:frameZ-0.49,maxZ:frameZ+0.50},
    {id:'gate-right-jamb',minX:1.73,maxX:2.84,minZ:frameZ-0.49,maxZ:frameZ+0.50},
    ...(open?[]:[{id:'closed-entrance-door',minX:-1.73,maxX:1.73,minZ:z-0.15,maxZ:z+0.35}]),
  ];
}

/** Called only once when the four human-height leaves reach their parked pose.
 * Bounds come from their real Blender meshes, excluding the overhead relays. */
export function getFoldedShutterCollisions(gate: Object3D): TempleCollisionBox[] {
  gate.updateWorldMatrix(true,true);
  return Array.from({length:4},(_,index) => {
    const leaf=gate.getObjectByName(`g06_shutter_${index}`);
    if(!leaf)throw new Error(`Folding gate is missing shutter ${index}`);
    const bounds=new Box3().setFromObject(leaf);
    if(bounds.isEmpty() || bounds.min.y>1.8 || bounds.max.y<0)throw new Error('Folding shutter has no human-height geometry');
    return {id:`parked-folding-shutter-${index}`,minX:bounds.min.x,maxX:bounds.max.x,minZ:bounds.min.z,maxZ:bounds.max.z};
  });
}

/** Visual architecture shares the four existing pillar footprints. Wall bays,
 * ferns and rubble sit outside the playable boundary; no new elevation is added.
 * Every plan is deterministic so the same room can be rebuilt after a reload. */
export function getCinematicArchitecture(room: TempleSpatialLevel): ArchitecturalPlacement[] {
  const result: ArchitecturalPlacement[] = [];
  const add = (name: string, x: number, y: number, z: number, scale: [number,number,number] = [1,1,1], rotation = 0) => {
    result.push({ name, position: [x,y,z], scale, rotation });
  };
  const {width,depth} = room.size;
  for (let x = -width / 2 + 1; x < width / 2; x += 2) {
    for (let z = -depth / 2 + 1; z < depth / 2; z += 2) {
      add('cinematic_floor',x,0,z,[1,1,1],((Math.round(x+z)+room.levelId)%4)*Math.PI/2);
    }
  }
  add('cinematic_medallion',0,0,2.0);
  for (const x of [-6.7,6.7]) for (const z of [-4.75,4.25]) add('cinematic_column',x,0,z);
  for (const z of [-4.75,4.25]) add('cinematic_arch',0,2.1,z,[1.675,0.9,1]);
  const bays = Math.ceil(depth/4);
  for (let i=0;i<bays;i++) {
    const z=-depth/2+2+i*4;
    const bayDepth = Math.min(4,depth-(i*4));
    for (const side of [-1,1]) {
      const rotation = -side*Math.PI/2;
      const exterior = side*(width/2+0.3);
      // Moonlit water and cosmic rooms retain tall openings to their vistas.
      const window = room.theme !== 'library' && (i%2===0 || room.levelId===1 || room.levelId>=7 || room.levelId===5);
      const lowWaterWindow=window&&(room.levelId===5||room.levelId===10);
      add(window?(lowWaterWindow?'cinematic_water_window':'cinematic_window'):'cinematic_wall',exterior,0,z,[bayDepth/4,1,1],rotation);
      add('cornice',exterior,7.55,z,[bayDepth/4,1,1],rotation);
      if(room.levelId!==1){
        add(window?'cinematic_window':'cinematic_wall',exterior,7.6,z,[bayDepth/4,0.56,1],rotation);
        add('cornice',exterior,11.85,z,[bayDepth/4,1,1],rotation);
      }
      // The existing carved rail is 1.26m tall. Water bays need an unobstructed
      // downward view over their 0.85m sill from the standing first-person eye.
      if(window) add('balustrade',exterior,0,z,[bayDepth/4,lowWaterWindow?0.8/1.26:1,1],rotation);
      if(room.levelId!==1) add('cinematic_banner',side*7.96,0,z,[0.8,1,1],rotation);
      if(room.levelId===1 || room.levelId===2 || room.levelId===6) {
        add('ivy_cluster',side*7.99,2.5,z,[0.82,0.82+(i%2)*0.12,0.8],rotation);
      }
      if(room.levelId===1 || room.levelId===9) add('cinematic_rubble',side*9.1,0,z,[1,1,1],rotation);
    }
  }
  if(room.levelId===1) for(const side of [-1,1]) for(const z of [-5.6,5]) add('fern_cluster',side*7.1,0,z,[0.85,0.85,0.85],-side*Math.PI/2);
  // The front is closed and dressed too: a first-person player can look behind.
  for(const x of [-6,-2,2,6]) {
    add('cinematic_wall',x,0,depth/2+0.3,[1,1,1],Math.PI);
    add('cornice',x,7.55,depth/2+0.3,[1,1,1],Math.PI);
    if(room.levelId!==1) add('cinematic_wall',x,7.6,depth/2+0.3,[1,0.56,1],Math.PI);
  }
  for(const side of [-1,1]) {
    add('cinematic_wall',side*5.4,0,-depth/2-0.2,[1.35,1,1]);
    add('cornice',side*5.4,7.55,-depth/2-0.2,[1.35,1,1]);
    if(room.levelId!==1) add('cinematic_wall',side*5.4,7.6,-depth/2-0.2,[1.35,0.56,1]);
    if(room.levelId<=2) add('ivy_cluster',side*2.7,3.9,room.exit[2]+0.2,[1.2,0.9,1]);
  }
  add('cinematic_gate',room.exit[0],room.exit[1],room.exit[2]+gateFrameOffset(room));
  if(room.levelId!==1) add('cinematic_wall',0,7.6,-depth/2-0.2,[1.35,0.56,1]);
  if(room.levelId===7 || room.levelId===10) add('cinematic_astrolabe',0,7.5,room.exit[2]-0.7,[1.5,1.5,1.5]);
  return result;
}
