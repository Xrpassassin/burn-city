// Single existing XRPL street shelter, original footprint and supports.
// Classical gable, ashlar columns and timber seating; no new world placement,
// climbable pieces, colliders, light, texture or external asset.
import {COURTYARD_ROAD_PAD,pocketCourtyardIndex,pocketCourtyardMaterial} from './street-prop-art.mjs';
export {COURTYARD_ROAD_PAD};
// Adopt one proven shelter in the ordinary XRPL city. Keep independent
// explicit rollback (including malformed values) and other chains excluded.
export function streetPorticoEnabled(query,city){
 const flag=query.get('emberportico');return city==='xrpl'&&(flag===null||flag==='1');
}
export function streetPorticoApproachCandidates(p){
 const c=Math.cos(p.yaw),s=Math.sin(p.yaw);
 const world=([x,z])=>({x:p.x+x*c+z*s,z:p.z-x*s+z*c});
 const routes=[];
 // Old shelter is 5.9m off the street. The roof front is z=-.7;
 // these routes remain in the original sidewalk with 0.5m asphalt clearance.
 for(const z of [-1.3,-1.55,-1.8,-2.05,-2.3])for(const x of [-2,-3,-1])routes.push([[x,z],[x+3.6,z]]);
 return routes.map(([a,b])=>({start:world(a),end:world(b)}));
}
export function streetPorticoApproach(p,clear){
 for(const {start,end} of streetPorticoApproachCandidates(p)){
   if(Array.from({length:19},(_,i)=>i/18).every(t=>clear(start.x+(end.x-start.x)*t,start.z+(end.z-start.z)*t)))return {start,end};
 }
 return null;
}
export function streetPorticoIndex(placements,clear){return pocketCourtyardIndex(placements,p=>streetPorticoApproach(p,clear));}

export const PORTICO=Object.freeze({
 halfWidth:2.1,front:-.7,back:1.1,eave:2.67,ridge:3.19,
 stone:0xc4b8a3,shadow:0xa69b89,slate:0x666a68,bronze:0x827459,timber:0x8f6e4d,
});
export const PORTICO_POSTS=Object.freeze([-1.95,1.95].map(x=>Object.freeze({x,z:.9,r:.12,height:2.6})));

export function streetPorticoPlan(){
 const {stone,shadow,slate,bronze,timber}=PORTICO,boxes=[];
 const box=(w,h,d,x,y,z,color,rz=0)=>boxes.push({w,h,d,x,y,z,color,rz});
 // Existing cantilever support positions and roof envelope. Classical stone
 // cladding over a slim modern frame; no new front posts in the walkway.
 box(4.2,.12,1.8,0,2.6,.2,shadow);
 box(4.2,.05,1.8,0,2.655,.2,stone);
 box(4.08,.035,.035,0,2.53,-.695,bronze);
 const slope=Math.atan2(.52,2.1),length=Math.hypot(2.1,.52);
 for(const side of [-1,1])for(const z of [-.724,1.124]){
   box(length,.040,.055,side*1.05,2.93,z,stone,-side*slope);
 }
 box(.10,.035,1.8,0,3.19,.2,slate);
 // Recessed rectangular lintel and a symmetric row of modest dentils.
 for(let i=-7;i<=7;i++)box(.105,.055,.045,i*.245,2.585,-.725,stone);
 // Existing seat dimensions unchanged: 3.4m width, 0.5m depth, 0.52m top.
 for(const x of [-1.5,1.5])box(.08,.48,.4,x,.24,.65,shadow);
 for(let i=0;i<5;i++)box(3.4,.08,.092,0,.48,.45+i*.10,timber);
 return {boxes,posts:PORTICO_POSTS,roof:PORTICO};
}
function colorGeometry(THREE,g,hex){
 if(g.index){const indexed=g;g=g.toNonIndexed();indexed.dispose();}
 const c=new THREE.Color(hex),a=new Float32Array(g.attributes.position.count*3);
 for(let i=0;i<a.length;i+=3){a[i]=c.r;a[i+1]=c.g;a[i+2]=c.b;}
 g.setAttribute('color',new THREE.BufferAttribute(a,3));g.deleteAttribute('uv');return g;
}
function roofGeometry(THREE){
 const {halfWidth:x,front:f,back:b,eave:y,ridge:h,stone,slate,shadow}=PORTICO;
 const a=[-x,y,f],c=[x,y,f],peak=[0,h,f],d=[-x,y,b],e=[x,y,b],top=[0,h,b];
 const pos=[],colors=[];
 const tri=(p,q,r,hex)=>{const col=new THREE.Color(hex);for(const v of [p,q,r]){pos.push(...v);colors.push(col.r,col.g,col.b);}};
 // Independent front/back pediments and actual pitched slate roof surfaces.
 tri(a,peak,c,stone);tri(d,e,top,stone);
 tri(a,d,peak,slate);tri(d,top,peak,slate);
 tri(c,peak,e,slate);tri(e,peak,top,slate);
 tri(a,c,d,shadow);tri(c,e,d,shadow);
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.computeVertexNormals();return g;
}
function columnGeometry(THREE,p){
 const ring=[[0,0],[1,0],[1,.045],[.90,.065],[.83,.09],[.69,.14],[.68,.25],[.62,2.32],[.76,2.39],[.86,2.45],[1,2.49],[1,2.54],[0,2.54]];
 const g=new THREE.LatheGeometry(ring.map(([r,y])=>new THREE.Vector2(r*p.r,y)),16);
 const attr=g.attributes.position;
 for(let i=0;i<attr.count;i++){
   const x=attr.getX(i),z=attr.getZ(i),y=attr.getY(i);
   if(y>.14&&y<2.39){const flute=1-.09*(.5+.5*Math.cos(Math.atan2(x,z)*8));attr.setXYZ(i,x*flute,y,z*flute);}
 }
 attr.needsUpdate=true;g.computeVertexNormals();g.translate(p.x,0,p.z);return g;
}
export function buildStreetPorticoGeometry(THREE,merge){
 const {boxes,posts}=streetPorticoPlan();
 const parts=boxes.map(p=>colorGeometry(THREE,new THREE.BoxGeometry(p.w,p.h,p.d).rotateZ(p.rz).translate(p.x,p.y,p.z),p.color));
 parts.push(roofGeometry(THREE));
 for(const p of posts)parts.push(colorGeometry(THREE,columnGeometry(THREE,p),PORTICO.stone));
 // Small symmetric stone roundels in the pediments (original civic motif).
 for(const z of [-.715,1.115]){
   const disc=new THREE.CylinderGeometry(.115,.115,.03,16).rotateX(Math.PI/2).translate(0,2.86,z);
   parts.push(colorGeometry(THREE,disc,PORTICO.bronze));
 }
 try{return merge(parts);}finally{for(const g of parts)g.dispose();}
}
// Front remains open. Preserve exactly the old weather-shelter back panel;
// replace only the transparent dome with the dimensional classical roof.
export function buildStreetPorticoGlass(THREE){
 return colorGeometry(THREE,new THREE.BoxGeometry(4,2.2,.05).translate(0,1.3,1.05),0x9fd8ff);
}
export function streetPorticoMaterial(THREE,U){return pocketCourtyardMaterial(THREE,U);}
