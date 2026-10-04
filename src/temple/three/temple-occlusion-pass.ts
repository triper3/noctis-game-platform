import * as THREE from 'three';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';

/** Contact shading only on solid architecture. Atmospheric light cones and
 * translucent magical effects are deliberately absent from the normal/depth
 * prepass, while their already-rendered colour remains in the composer buffer. */
export class TempleOcclusionPass extends SSAOPass {
  private hidden: THREE.Object3D[] = [];
  constructor(scene: THREE.Scene,camera: THREE.Camera) {
    super(scene,camera,512,512,12);
    this.kernelRadius=0.38;
    this.minDistance=0.001;
    this.maxDistance=0.035;
  }
  override setSize(width: number,height: number) { super.setSize(Math.max(1,Math.ceil(width*0.6)),Math.max(1,Math.ceil(height*0.6))); }
  override render(renderer: THREE.WebGLRenderer,writeBuffer: THREE.WebGLRenderTarget,readBuffer: THREE.WebGLRenderTarget,deltaTime: number,maskActive: boolean) {
    this.hidden.length=0;
    this.scene.traverse(object=>{
      const visual=object.userData.visualOnly;
      const translucent=object instanceof THREE.Mesh && (Array.isArray(object.material)?object.material:[object.material]).every(material=>material.transparent&&material.alphaTest===0);
      if(object.visible&&(visual||translucent)){this.hidden.push(object);object.visible=false;}
    });
    try { super.render(renderer,writeBuffer,readBuffer,deltaTime,maskActive); }
    finally { for(const object of this.hidden)object.visible=true;this.hidden.length=0; }
  }
}
