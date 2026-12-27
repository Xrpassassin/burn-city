// Independent material-only XRPL parking preview. The existing lot, access
// strip, paint, walkway, traffic and collision geometry remain untouched.
export function beachAsphaltEnabled(query,city,parkingPreview){
 return city==='xrpl'&&parkingPreview&&query.get('emberasphalt')==='1';
}
export const BEACH_ASPHALT_SIZE=128,BEACH_ASPHALT_PERIOD=3.2;
const mod=(x,n)=>(x%n+n)%n;
function hash(x,z,n){
 x=mod(x,n);z=mod(z,n);
 let v=Math.imul(x+17,0x45d9f3b)^Math.imul(z+31,0x119de1f3);
 v=Math.imul(v^(v>>>16),0x45d9f3b);return ((v^(v>>>16))>>>0)/4294967295;
}
const lerp=(a,b,t)=>a+(b-a)*t;
function periodicNoise(u,v,n){
 const x=Math.floor(u),z=Math.floor(v),a=u-x,b=v-z;
 const s=a*a*(3-2*a),t=b*b*(3-2*b);
 return lerp(lerp(hash(x,z,n),hash(x+1,z,n),s),lerp(hash(x,z+1,n),hash(x+1,z+1,n),s),t);
}
// Neutral, low-contrast aggregate and weathered binder; periodic coarse noise
// has no tile seams. No cracks/debris painted as fake obstacles.
export function beachAsphaltPixels(){
 const n=BEACH_ASPHALT_SIZE,data=new Uint8Array(n*n*4);
 for(let z=0;z<n;z++)for(let x=0;x<n;x++){
  const broad=periodicNoise(x/32,z/32,4),grain=hash(x,z,n),fine=periodicNoise(x/4,z/4,32);
  const shade=Math.max(195,Math.min(255,Math.round(228+24*(broad-.5)+22*(fine-.5)+26*(grain-.5))));
  const i=(z*n+x)*4;data[i]=data[i+1]=data[i+2]=shade;data[i+3]=255;
 }
 return data;
}
export function makeBeachAsphaltMap(THREE){
 const n=BEACH_ASPHALT_SIZE,t=new THREE.DataTexture(beachAsphaltPixels(),n,n,THREE.RGBAFormat);
 t.name='beach-asphalt-aggregate-128';t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;
 t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=1;t.needsUpdate=true;
 return t;
}
// Map every position into a single lot-local metre frame; the access road
// geometry is world-space, the parking slab/apron already lot-local.
export function projectBeachAsphaltUV(THREE,geometry,toLot=(x,z)=>({x,z})){
 const p=geometry.attributes.position,uv=geometry.attributes.uv||new THREE.Float32BufferAttribute(new Float32Array(p.count*2),2);
 for(let i=0;i<p.count;i++){
  const local=toLot(p.getX(i),p.getZ(i));
  uv.setXY(i,local.x/BEACH_ASPHALT_PERIOD,local.z/BEACH_ASPHALT_PERIOD);
 }
 geometry.setAttribute('uv',uv);uv.needsUpdate=true;return geometry;
}
