import * as THREE from 'three';

type JsonRecord = Record<string, any>;
export interface CpuGlbFixture {
  json: JsonRecord;
  scene: THREE.Group;
  assets: Map<string, THREE.Object3D>;
  dispose(): void;
}

/** Test/CLI loader for uncompressed GLB geometry. Preserves actual scene hierarchy,
 * TRS, indices and extras; omits images only. Does not request a renderer or GPU. */
export function parseCpuGlb(bytes: Uint8Array): CpuGlbFixture {
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(bytes.byteLength<20||view.getUint32(0,true)!==0x46546c67||view.getUint32(4,true)!==2||view.getUint32(8,true)!==bytes.byteLength)throw Error('Invalid GLB v2 container');
  let json:JsonRecord|undefined,bin:Uint8Array|undefined;
  for(let offset=12;offset<bytes.byteLength;){
    const length=view.getUint32(offset,true),kind=view.getUint32(offset+4,true);offset+=8;
    if(offset+length>bytes.byteLength)throw Error('Truncated GLB chunk');
    const chunk=bytes.subarray(offset,offset+length);
    if(kind===0x4e4f534a)json=JSON.parse(new TextDecoder().decode(chunk));
    else if(kind===0x004e4942)bin=chunk;
    offset+=length;
  }
  if(!json||!bin)throw Error('GLB must contain JSON and embedded BIN');
  if((json.extensionsRequired??[]).some((name:string)=>/draco|meshopt/i.test(name)))throw Error('Compressed fixture needs its actual decoder');
  const binary=new DataView(bin.buffer,bin.byteOffset,bin.byteLength);
  const widths:Record<number,number>={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4};
  const components:Record<string,number>={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT2:4,MAT3:9,MAT4:16};
  const read=(offset:number,kind:number)=>{
    if(kind===5126)return binary.getFloat32(offset,true);if(kind===5125)return binary.getUint32(offset,true);
    if(kind===5123)return binary.getUint16(offset,true);if(kind===5122)return binary.getInt16(offset,true);
    if(kind===5121)return binary.getUint8(offset);if(kind===5120)return binary.getInt8(offset);
    throw Error(`Unsupported accessor component ${kind}`);
  };
  const accessor=(index:number,indices=false)=>{
    const acc=json!.accessors[index];if(acc.sparse||acc.bufferView===undefined)throw Error('Sparse or missing fixture accessor');
    const buffer=json!.bufferViews[acc.bufferView];if((buffer.buffer??0)!==0)throw Error('Fixture has external buffer');
    const size=components[acc.type],width=widths[acc.componentType];if(!size||!width)throw Error('Unknown accessor type');
    const stride=buffer.byteStride??size*width,start=(buffer.byteOffset??0)+(acc.byteOffset??0);
    if(start+(acc.count-1)*stride+size*width>bin!.byteLength)throw Error('Accessor exceeds embedded buffer');
    const values=indices?new Uint32Array(acc.count*size):new Float32Array(acc.count*size);
    for(let i=0;i<acc.count;i++)for(let component=0;component<size;component++){
      let value=read(start+i*stride+component*width,acc.componentType);
      if(acc.normalized&&!indices){const denominator=acc.componentType===5120?127:acc.componentType===5121?255:acc.componentType===5122?32767:acc.componentType===5123?65535:4294967295;value=Math.max(acc.componentType===5120||acc.componentType===5122?-1:0,value/denominator);}
      values[i*size+component]=value;
    }
    return new THREE.BufferAttribute(values,size);
  };
  const materials:THREE.MeshStandardMaterial[]=(json.materials??[]).map((source:JsonRecord)=>{
    const pbr=source.pbrMetallicRoughness??{},factor=pbr.baseColorFactor??[1,1,1,1];
    const material=new THREE.MeshStandardMaterial({color:new THREE.Color().fromArray(factor),opacity:factor[3],metalness:pbr.metallicFactor??1,roughness:pbr.roughnessFactor??1,
      emissive:new THREE.Color().fromArray(source.emissiveFactor??[0,0,0]),side:source.doubleSided?THREE.DoubleSide:THREE.FrontSide,transparent:source.alphaMode==='BLEND',alphaTest:source.alphaMode==='MASK'?(source.alphaCutoff??.5):0});
    material.name=source.name??'';material.userData=structuredClone(source.extras??{});return material;
  });
  const fallback=new THREE.MeshStandardMaterial();materials.push(fallback);
  const geometries:THREE.BufferGeometry[]=[];
  const meshTemplates:THREE.Object3D[]=(json.meshes??[]).map((source:JsonRecord)=>{
    const primitives=source.primitives.map((primitive:JsonRecord)=>{
      if((primitive.mode??4)!==4)throw Error('Fixture contains a non-triangle primitive');
      const geometry=new THREE.BufferGeometry();geometries.push(geometry);
      for(const [gltf,name] of [['POSITION','position'],['NORMAL','normal'],['TEXCOORD_0','uv']] as const)if(primitive.attributes[gltf]!==undefined)geometry.setAttribute(name,accessor(primitive.attributes[gltf]));
      if(primitive.indices!==undefined)geometry.setIndex(accessor(primitive.indices,true));
      geometry.computeBoundingBox();geometry.computeBoundingSphere();
      return new THREE.Mesh(geometry,primitive.material===undefined?fallback:materials[primitive.material]);
    });
    if(primitives.length===1)return primitives[0];const group=new THREE.Group();group.add(...primitives);return group;
  });
  const nodes:THREE.Object3D[]=(json.nodes??[]).map((source:JsonRecord)=>{
    const object=source.mesh===undefined?new THREE.Group():meshTemplates[source.mesh].clone(true);object.name=source.name??'';object.userData=structuredClone(source.extras??{});
    if(source.matrix)new THREE.Matrix4().fromArray(source.matrix).decompose(object.position,object.quaternion,object.scale);
    else{if(source.translation)object.position.fromArray(source.translation);if(source.rotation)object.quaternion.fromArray(source.rotation);if(source.scale)object.scale.fromArray(source.scale);}
    return object;
  });
  for(const [index,source] of (json.nodes??[]).entries())for(const child of source.children??[]){if(nodes[child].parent)throw Error('GLB node has multiple parents');nodes[index].add(nodes[child]);}
  const scene=new THREE.Group();scene.name='actual-glb-cpu-scene';
  for(const index of json.scenes[json.scene??0].nodes??[])scene.add(nodes[index]);scene.updateMatrixWorld(true);
  const assets=new Map(scene.children.map(child=>[child.name,child]));
  if(assets.size!==scene.children.length)throw Error('GLB root asset names are not unique');
  return {json,scene,assets,dispose(){for(const geometry of geometries)geometry.dispose();for(const material of materials)material.dispose();}};
}

/** Matches renderer.template: resets the authored root position but retains its
 * real exported orientation/scale and every child transform. */
export function cloneCpuAsset(assets:Map<string,THREE.Object3D>,name:string):THREE.Group {
  const source=assets.get(name);if(!source)throw Error(`Missing actual GLB asset ${name}`);
  const root=new THREE.Group(),clone=source.clone(true);clone.position.set(0,0,0);root.name=name;root.userData={...source.userData};root.add(clone);return root;
}

export function cpuVisible(object:THREE.Object3D):boolean {
  for(let parent:THREE.Object3D|null=object;parent;parent=parent.parent)if(!parent.visible||parent.userData.visualOnly)return false;
  return true;
}

/** Exact triangle/AABB SAT after complete parent transforms. Broad geometry
 * boxes only reject candidates; an arc's empty centre is never counted solid. */
export function intersectCpuTriangles(root:THREE.Object3D,box:THREE.Box3):{count:number;examples:string[]} {
  root.updateWorldMatrix(true,true);let count=0;const examples:string[]=[];
  const broad=new THREE.Box3(),triangle=new THREE.Triangle(),a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3();
  root.traverse(object=>{
    if(!(object instanceof THREE.Mesh)||!cpuVisible(object))return;
    const position=object.geometry.getAttribute('position');if(!position)return;
    if(!object.geometry.boundingBox)object.geometry.computeBoundingBox();broad.copy(object.geometry.boundingBox!).applyMatrix4(object.matrixWorld);if(!box.intersectsBox(broad))return;
    const index=object.geometry.index,length=index?index.count:position.count;
    for(let i=0;i+2<length;i+=3){
      a.fromBufferAttribute(position,index?index.getX(i):i).applyMatrix4(object.matrixWorld);
      b.fromBufferAttribute(position,index?index.getX(i+1):i+1).applyMatrix4(object.matrixWorld);
      c.fromBufferAttribute(position,index?index.getX(i+2):i+2).applyMatrix4(object.matrixWorld);
      triangle.set(a,b,c);if(triangle.getArea()>1e-10&&box.intersectsTriangle(triangle)){count++;if(examples.length<12)examples.push(`${object.name||object.parent?.name||'mesh'} triangle ${i/3}`);}
    }
  });return {count,examples};
}
