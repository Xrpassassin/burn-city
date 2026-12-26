// Local metre-space marks for the existing beach lot. No simulation, payment,
// collision geometry or new road network. Existing authored car slots remain.
export const BEACH_PARK = Object.freeze({halfWidth:21, halfDepth:10.5, bayWidth:3.1, bayBack:-7.5, bayFront:-1.3, walkHalfWidth:2, walkStart:2, walkOriginalEnd:26, walkMaxEnd:34});
export function beachParkingEnabled(query,city){
 return city==='xrpl'&&query.get('embervista')==='1'&&query.get('emberharbor')==='1'&&query.get('emberbeachfleet')==='1'&&query.get('emberparking')==='1';
}
// The park mesh uses yaw atan2(dir.x,dir.z). Its local +X points opposite
// lakeFrame's side vector: preserve the real entrance-side opening.
export function beachParkingLocal(p,origin,dir,side){
 const dx=p.x-origin.x,dz=p.z-origin.z;
 return {x:-(dx*side.x+dz*side.z),z:dx*dir.x+dz*dir.z};
}
// Every half metre, check the full width, not simply the centre of the path.
export function safeBeachWalkEnd(clear) {
 let result=BEACH_PARK.walkOriginalEnd;
 for(let z=result+.5;z<=BEACH_PARK.walkMaxEnd;z+=.5){
   if(![-2,-1.5,-1,-.5,0,.5,1,1.5,2].every(x=>clear(x,z)))break;
   result=z;
 }
 return result;
}
export function beachParkingPlan(entrySide=1,walkEnd=26){
 const end=Math.min(BEACH_PARK.walkMaxEnd,Math.max(26,walkEnd)),marks=[];
 const add=(kind,x,z,w,d,rotation=0)=>marks.push({kind,x,z,w,d,rotation});
 // 13 standard-width stalls, five existing static cars sit in alternating
 // bays. The centre bay is intentionally hatched and keeps clear of visitors.
 for(let i=0;i<=13;i++)add('paint',(i-6.5)*3.1,(-7.5-1.3)/2,.12,6.2);
 for(let i=-6;i<=6;i++)if(i!==0)add('paint',i*3.1,-7.5,3.0,.12);
 for(let z=-7;z<=-1.9;z+=.62)add('hatch',0,z,2.25,.11,.24);
 // Zebra at the sole pedestrian crossing; leave the drive aisle paved.
 for(let z=2.1;z<=8.7;z+=.78)add('paint',0,z,4,.34);
 // A separated shore-side sidewalk in the lot and a full-width beach link.
 add('walk',0,(9.3+end)/2,4,end-9.3);
 for(const sign of [-1,1]){
   // Keep the entry-side corner open for the authored approach sweep.
   const outer=sign===Math.sign(entrySide)?9:19.9,inner=2;
   add('walk',sign*(outer+inner)/2,9.65,outer-inner,1.7);
   add('curb',sign*(outer+inner)/2,8.75,outer-inner,.18);
   // Far edge and behind stalls: flat edging, not a collision wall.
   add('curb',sign*20.75,-5,.22,10.4);
 }
 add('curb',0,-10.25,41.5,.22);
 // Two-way aisle lines: no arrow within the protected crossing.
 for(const x of [-11,-7,7,11])add('lane',x,4.6,1.2,.12);
 return {marks,walkEnd:end,entrySide:Math.sign(entrySide)||1,bayCentres:Array.from({length:13},(_,i)=>(i-6)*3.1)};
}
export function approachMarkOutsideLot(a,b){
 const outside=p=>Math.abs(p.x)>BEACH_PARK.halfWidth+.25||Math.abs(p.z)>BEACH_PARK.halfDepth+.25;
 return outside(a)&&outside(b)&&outside({x:(a.x+b.x)/2,z:(a.z+b.z)/2});
}

// Conservative lower bound for the existing 3.7m half-width road sweep.
// Sample segment centres at ≤0.1m; nearest distance to these axis-aligned
// pavement/curb strips can decrease by at most half that sample interval.
export function beachApproachClearance(route,plan,step=.1){
 if(!Array.isArray(route)||route.length<2||!Number.isFinite(step)||step<=0)return 0;
 const edges=plan.marks.filter(m=>m.kind==='walk'||m.kind==='curb');
 let min=Infinity;
 for(let i=1;i<route.length;i++){
  const a=route[i-1],b=route[i],dx=b.x-a.x,dz=b.z-a.z,n=Math.max(1,Math.ceil(Math.hypot(dx,dz)/step));
  for(let j=0;j<=n;j++){
   const x=a.x+dx*j/n,z=a.z+dz*j/n;
   for(const m of edges)min=Math.min(min,Math.hypot(Math.max(0,Math.abs(x-m.x)-m.w/2),Math.max(0,Math.abs(z-m.z)-m.d/2)));
  }
 }
 return Math.max(0,min-step/2);
}
