// The original BURN City gets the new fleet; other planets keep their defaults.
export function streetFleetEnabled(choice,scene){
 return choice==='1'||(choice==null&&scene==='xrpl');
}

// Static display geometry only. The traffic simulation still uses its original eight types.
const TYPES=10, STRIDE=14, HEADER=12+TYPES*24;
export function decodeStreetFleet(buffer){
 const v=new DataView(buffer);
 if(v.byteLength<HEADER||v.getUint32(0,true)!==0x31464342)throw Error('Bad street fleet header');
 const n=v.getUint32(4,true),m=v.getUint32(8,true);
 if(n<30||n>33500||m<30||m>69000||m%3||v.byteLength!==HEADER+n*STRIDE+m*2)throw Error('Bad street fleet size');
 const batches=Array.from({length:TYPES},(_,i)=>({
  positions:[],normals:[],color:[],paint:[],indices:[],
  lamps:Array.from({length:6},(_,k)=>v.getFloat32(12+i*24+k*4,true)),
 }));
 const map=new Uint16Array(n),type=new Uint8Array(n);
 for(let k=0;k<n;k++){
  const o=HEADER+k*STRIDE,t=v.getUint8(o+12),b=batches[t];
  if(!b)throw Error('Bad street fleet type');
  type[k]=t;map[k]=b.paint.length;
  for(let j=0;j<3;j++){
   b.positions.push(v.getInt16(o+j*2,true)/4096);
   b.normals.push(v.getInt8(o+6+j));
   b.color.push(v.getUint8(o+9+j));
  }
  b.paint.push(v.getUint8(o+13));
 }
 for(let k=0;k<m;k+=3){
  const o=HEADER+n*STRIDE+k*2,a=v.getUint16(o,true),b=v.getUint16(o+2,true),c=v.getUint16(o+4,true);
  if(a>=n||b>=n||c>=n||type[a]!==type[b]||type[a]!==type[c])throw Error('Bad street fleet triangle');
  batches[type[a]].indices.push(map[a],map[b],map[c]);
 }
 if(batches.some(b=>!b.indices.length||b.lamps.some(v=>!Number.isFinite(v)||Math.abs(v)>10)))throw Error('Bad street fleet part');
 return batches;
}
// Share only the original 539 KB asset bytes, not mutable decoded arrays.
// Separate consumers decode their own working copies. No extra network request
// when the beach preview and street traffic need the same asset concurrently.
// A fetch or decode failure clears the cached promise for a later retry.
let fleetBytes;
export function loadStreetFleetData(){
 if(!fleetBytes)fleetBytes=fetch(new URL('../assets/traffic/street-fleet.bin',import.meta.url))
  .then(r=>{if(!r.ok)throw Error('Street fleet unavailable');return r.arrayBuffer();});
 const pending=fleetBytes;
 return pending.then(decodeStreetFleet)
  .catch(error=>{if(fleetBytes===pending)fleetBytes=undefined;throw error;});
}
// Quiet electric trims on a few ambient sedans and vans, never a different physics type.
export function streetFleetStyle(car){
 if(Number.isInteger(car.artStyle))return car.artStyle;   // a jacked car keeps the body it had in traffic
 if(car.spec||!Number.isInteger(car.i))return car.type;
 if(car.type===0&&car.i%7===1)return 8;
 if(car.type===4&&car.i%3===1)return 9;
 return car.type;
}

// Render-only condition cue shared with the existing HUD's percent thresholds. Eight
// or fewer puffs per visible non-ambient vehicle; no persistent particles or timers.
export function conditionVapourTier(car){
 if(!car.spec||!Number.isFinite(car.body)||!(car.spec.body>0))return 0;
 const hp=Math.ceil(100*car.body/car.spec.body);
 return hp<=0?3:hp<=35?2:hp<=72?1:0;
}
export function writeConditionVapour(positions,colors,start,car,t,night){
 const tier=conditionVapourTier(car);
 const count=tier===3?8:tier===2?6:tier===1?4:0;
 const n=Math.min(count,positions.length/3-start,colors.length/4-start);
 if(n<=0)return 0;
 const fx=Math.sin(car.yaw),fz=Math.cos(car.yaw);
 const sourceZ=car.spec.len*(car.type===7?-.32:.30);
 const sourceY=car.type>=6?1.45:.83;
 const gray=.065+.17*night;
 const opacity=tier===3?.72:tier===2?.58:.36;
 for(let j=0;j<n;j++){
  const shift=t*.56+j/count+(car.x+car.z)*.013;
  const age=shift-Math.floor(shift);
  const drift=Math.sin(j*2.4+age*2.7)*(.07+age*.24);
  const z=sourceZ-(Math.max(-.9,Math.min(.9,(car.speed||0)*.07))+.12)*age;
  const k=(start+j)*3,c=(start+j)*4;
  positions[k]=car.x+fx*z-fz*drift;
  positions[k+1]=sourceY+.25+age*(tier===1?1.25:1.85);
  positions[k+2]=car.z+fz*z+fx*drift;
  colors[c]=gray;colors[c+1]=gray;colors[c+2]=gray*.97;
  // Smooth in/out at the recycled phase, with no persistent trail or smoke jump.
  colors[c+3]=opacity*Math.min(1,age*7,(1-age)*4);
 }
 return n;
}

// The original CC0 sedan's exact front driver-side glass pane can be
// lowered on the single occupied courier instance. Never mask body, rear
// glass, windshield, or a different model; fail closed on an asset change.
export function courierWindowMask(part){
 if(!part||part.positions.length!==part.paint.length*3||part.color.length!==part.positions.length)return null;
 const mask=new Uint8Array(part.paint.length);
 let vertices=0,triangles=0,partial=0;
 for(let i=0;i<mask.length;i++){
  const k=i*3,[x,y,z]=part.positions.slice(k,k+3),[r,g,b]=part.color.slice(k,k+3);
  if(part.paint[i]===0&&r===3&&g===5&&b===9&&x>.48&&y>.92&&y<1.25&&z>=.12&&z<=.89){mask[i]=255;vertices++;}
 }
 for(let i=0;i<part.indices.length;i+=3){
  const n=+!!mask[part.indices[i]]+ +!!mask[part.indices[i+1]]+ +!!mask[part.indices[i+2]];
  if(n===3)triangles++;else if(n>0)partial++;
 }
 return vertices===47&&triangles===24&&!partial?mask:null;
}

// The baked coachwork has a coplanar opaque inner cap behind the glass.
// Open only the inset driver's main sliding pane, not the fixed quarter
// pane, roof, sill, rear glass, or another painted body surface.
const APERTURE=Object.freeze({minX:.52,maxX:.56,minY:.965,maxY:1.19,minZ:.145,maxZ:.59,slopeStart:.51,slope:.68});
export function courierWindowOpening(x,y,z){
 const a=APERTURE;
 return x>a.minX&&x<a.maxX&&z>a.minZ&&z<a.maxZ&&y>a.minY&&y<a.maxY-Math.max(0,z-a.slopeStart)*a.slope;
}
export const courierWindowGLSL=(() => {const a=APERTURE;return `vCourierLocal.x>${a.minX}&&vCourierLocal.x<${a.maxX}&&vCourierLocal.z>${a.minZ}&&vCourierLocal.z<${a.maxZ}&&vCourierLocal.y>${a.minY}&&vCourierLocal.y<${a.maxY}-max(0.0,vCourierLocal.z-${a.slopeStart})*${a.slope}`;})();

// Seated drivers (traffic-occupants.mjs, Dec 28, 2026): every street-fleet body gets tinted, see-through glass.
// Glass vertices (the fleet's 3,5,9 glass colour) and, on the closed-cabin bodies (sedan, pickup, taxi, whose
// greenhouse is a solid painted block just behind the panes), the block's upright faces inside the glass envelope
// get a per-vertex cabin band (y0, y1, z0, z1) in the car's local space. The fragment shader screen-door discards
// part of any fragment inside its band (tinted glass you can see the driver through) and darkens the rest. Band
// triangles get their own vertices, so no body triangle ever interpolates a band. Returns the same part shape plus
// `band` (Float32Array, 4 per vertex) and `tinted` (band triangle count), or the part unchanged when it has no glass.
export const GLASS_RGB=Object.freeze([3,5,9]);
const isGlass=(part,i)=>part.paint[i]===0&&part.color[i*3]===3&&part.color[i*3+1]===5&&part.color[i*3+2]===9;
export function cabinGlass(part){
 if(!part?.indices?.length)return part;
 const n=part.paint.length,idx=part.indices,P=part.positions;
 let y0=9,y1=-9,z0=9,z1=-9,gx=0,g=0;
 for(let i=0;i<n;i++)if(isGlass(part,i)){g++;const x=Math.abs(P[i*3]),y=P[i*3+1],z=P[i*3+2];gx=Math.max(gx,x);y0=Math.min(y0,y);y1=Math.max(y1,y);z0=Math.min(z0,z);z1=Math.max(z1,z);}
 if(!g)return {...part,band:null,tinted:0};
 const band=[y0-.005,y1+.005,z0-.005,z1+.005];
 // a triangle is "cabin glass" when it is glass, or an upright face lying inside the glass envelope
 const tri=[];
 for(let t=0;t<idx.length;t+=3){
  const a=idx[t],b=idx[t+1],c=idx[t+2];
  if(isGlass(part,a)&&isGlass(part,b)&&isGlass(part,c)){tri.push(1);continue;}
  let inside=true;for(const v of [a,b,c]){const x=Math.abs(P[v*3]),y=P[v*3+1],z=P[v*3+2];if(x>gx+.02||y<y0-.03||y>y1+.06||z<z0-.06||z>z1+.06){inside=false;break;}}
  if(inside){
   const ux=P[b*3]-P[a*3],uy=P[b*3+1]-P[a*3+1],uz=P[b*3+2]-P[a*3+2],vx=P[c*3]-P[a*3],vy=P[c*3+1]-P[a*3+1],vz=P[c*3+2]-P[a*3+2];
   const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx,l=Math.hypot(nx,ny,nz)||1;
   inside=Math.abs(ny/l)<.55;   // never the roof or the sill tops
  }
  tri.push(inside?2:0);
 }
 // rebuild: band triangles get private vertex copies
 const pos=[...P],nrm=[...part.normals],col=[...part.color],paint=[...part.paint],bnd=new Array(n*4).fill(0),out=[];let tinted=0;
 const used=new Uint8Array(n);for(let t=0;t<idx.length;t+=3)if(!tri[t/3])for(let j=0;j<3;j++)used[idx[t+j]]=1;
 for(let t=0;t<idx.length;t+=3){
  if(!tri[t/3]){out.push(idx[t],idx[t+1],idx[t+2]);continue;}
  tinted++;
  for(let j=0;j<3;j++){
   let v=idx[t+j];
   if(used[v]===1){const k=pos.length/3;pos.push(P[v*3],P[v*3+1],P[v*3+2]);nrm.push(part.normals[v*3],part.normals[v*3+1],part.normals[v*3+2]);col.push(part.color[v*3],part.color[v*3+1],part.color[v*3+2]);paint.push(part.paint[v]);bnd.push(0,0,0,0);v=k;}
   else used[v]=2;
   bnd[v*4]=band[0];bnd[v*4+1]=band[1];bnd[v*4+2]=band[2];bnd[v*4+3]=band[3];out.push(v);
  }
 }
 if(pos.length/3>65535)return {...part,band:null,tinted:0};
 return {...part,positions:pos,normals:nrm,color:col,paint,indices:out,band:new Float32Array(bnd),tinted,glassBand:band};
}
// Screen-door tint: keep ~45% of the band's fragments as dark glass, drop the rest (one opaque draw, no sorting).
export const cabinGlassGLSL=`if(vCabinBand.y>0.0&&vCabinLocal.y>vCabinBand.x&&vCabinLocal.y<vCabinBand.y&&vCabinLocal.z>vCabinBand.z&&vCabinLocal.z<vCabinBand.w){
 vec2 cg=floor(gl_FragCoord.xy);if(mod(cg.x+cg.y,2.0)>.5||mod(cg.y,4.0)<.5)discard;
 diffuseColor.rgb=vec3(.035,.05,.065);
}`;
