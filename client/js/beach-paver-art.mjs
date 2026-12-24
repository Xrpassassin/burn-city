// Optional, material-only pavers on the existing XRPL beach parking walkway.
// The tile spans 1.6 x 1.2 world metres: two staggered rows of 0.8 x 0.6m slabs.
// No external texture, RNG, geometry, collision or road changes.
export function beachPaversEnabled(query,city,parkingPreview){
 return city==='xrpl'&&parkingPreview&&query.get('emberpavers')==='1';
}
export const BEACH_PAVER_SIZE=128;
export function beachPaverPixels(){
 const n=BEACH_PAVER_SIZE,data=new Uint8Array(n*n*4);
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
   const row=y>>6,sx=(x+(row?32:0))&127,xx=sx&63,yy=y&63;
   const edge=Math.min(xx,63-xx,yy,63-yy);
   const hash=(Math.imul(x+1,374761393)^Math.imul(y+1,668265263))>>>0;
   const noise=((hash>>>24)%9)-4;
   const slab=238+((sx>>6)^row)*3;
   const tone=(edge===0?203:edge===1?221:slab)+noise;
   const i=4*(y*n+x);
   data[i]=data[i+1]=data[i+2]=tone;data[i+3]=255;
 }
 return data;
}
export function makeBeachPaverMap(THREE){
 const n=BEACH_PAVER_SIZE,tex=new THREE.DataTexture(beachPaverPixels(),n,n,THREE.RGBAFormat);
 tex.name='beach-stone-pavers-128';
 tex.colorSpace=THREE.SRGBColorSpace;
 tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
 tex.magFilter=THREE.LinearFilter;tex.minFilter=THREE.LinearMipmapLinearFilter;
 tex.generateMipmaps=true;tex.anisotropy=1;tex.needsUpdate=true;
 return tex;
}
// Project translated geometry in the same local metre-space frame for every
// rectangle; the existing batching then preserves continuous UV phase.
export function projectBeachPaverUV(g){
 const p=g.attributes.position,n=g.attributes.normal,uv=g.attributes.uv;
 for(let i=0;i<p.count;i++){
   const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
   if(Math.abs(n.getY(i))>.5)uv.setXY(i,x/1.6,z/1.2);
   else if(Math.abs(n.getX(i))>.5)uv.setXY(i,z/1.6,y/1.2);
   else uv.setXY(i,x/1.6,y/1.2);
 }
 uv.needsUpdate=true;return g;
}
