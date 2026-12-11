// Local scenery only: deterministic surface detail, no terrain height or collision writes.
import * as THREE from 'three';

const profiles = Object.freeze({
  refinery: { light:0xffddb7, fill:0xddd8cd, bounce:0x47372a, pos:[-86,64,35], pad:0x66554b, layering:.48 },
  relay: { light:0xffefd8, fill:0xc9dff4, bounce:0x3e444e, pos:[-76,55,52], pad:0x545c60, layering:.28 },
  glass: { light:0xffe6dc, fill:0xd1ccf6, bounce:0x443955, pos:[-79,69,33], pad:0x67637c, layering:.4 },
});
const profileOf = key => Object.hasOwn(profiles,key) ? profiles[key] : profiles.relay;

export function surfaceLighting(key) {
  const t=profileOf(key), fill=new THREE.HemisphereLight(t.fill,t.bounce,1.28);
  const sun=new THREE.DirectionalLight(t.light,2.05); sun.position.set(...t.pos);
  return [fill,sun]; // no shadow maps or postprocessing
}
function tile(key){
  const n=128, p=new Uint8Array(n*n*4);
  const strata=profileOf(key).layering, TAU=Math.PI*2;
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const u=x/n*TAU,v=y/n*TAU;
    const grit=(Math.imul(x+1009,1103515245)^Math.imul(y+1699,214013))>>>0;
    const fleck=((grit^(grit>>>13))&255)/255;
    const ripples=Math.sin(3*u+5*v+Math.sin(u-v)*2)*.32+Math.cos(5*u-2*v)*.17+Math.sin(2*v+Math.cos(u))*strata;
    const t=Math.max(155,Math.min(255,222+Math.round(18*ripples+32*(fleck-.5))));
    const i=(y*n+x)*4;p[i]=p[i+1]=p[i+2]=t;p[i+3]=255;
  }
  const tex=new THREE.DataTexture(p,n,n,THREE.RGBAFormat);
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping; tex.repeat.set(31,31);
  tex.generateMipmaps=true;tex.minFilter=THREE.LinearMipmapLinearFilter;tex.magFilter=THREE.LinearFilter;
  tex.needsUpdate=true;return tex;
}
export function dressTerrain(geo,key,baseColor,accentColor,posts,groundY){
  const t=profileOf(key), pos=geo.attributes.position, col=new Float32Array(pos.count*3);
  const base=new THREE.Color(baseColor), accent=new THREE.Color(accentColor), pad=new THREE.Color(t.pad), c=new THREE.Color();
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i), z=pos.getZ(i), y=groundY(x,z); pos.setY(i,y);
    const band=Math.max(0,Math.min(1,.36+.18*Math.sin(x*.075+Math.cos(z*.061)*2)+.11*Math.sin(z*.21+x*.16)));
    c.copy(base).lerp(accent,band).multiplyScalar(1.06+Math.min(.18,Math.max(-.12,y*.026)));
    const d=Math.min(...posts.map(p=>Math.hypot(x-p.x,z-p.z)));
    c.lerp(pad,Math.max(0,Math.min(.78,(21-d)/14)));
    c.toArray(col,i*3);
  }
  geo.setAttribute('color',new THREE.BufferAttribute(col,3));
  geo.computeVertexNormals();
  const grain=tile(key);
  return new THREE.MeshStandardMaterial({vertexColors:true,roughness:.96,metalness:0,map:grain,bumpMap:grain,bumpScale:key==='glass'?.09:.20});
}
// Instanced cover keeps its existing geometry/envelope; variation comes from color.
export function shadeRocks(mesh,baseColor,rocks){
  const base=new THREE.Color(baseColor), tint=new THREE.Color();
  rocks.forEach((r,i)=>mesh.setColorAt(i,tint.copy(base).multiplyScalar(.82+.23*(.5+.5*Math.sin(r.x*.23+r.z*.17)))));
}
