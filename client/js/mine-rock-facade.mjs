// Original stratified ridge, a closed radial terrain mesh. The same float32
// triangles drive the surface-height query: no hidden cylindrical tiers.
export const ROCK_SIDES=48;
export const ROCK_PEAK=16.5;
const TAU=Math.PI*2, FRACS=[1,.94,.82,.69,.56,.43,.30,.17,.075];
const rgb=(hex)=>[hex>>16&255,hex>>8&255,hex&255].map(v=>{const c=v/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;});
const tone=([r,g,b],factor)=>[r*factor,g*factor,b*factor];
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const smooth=(lo,hi,x)=>{const t=clamp((x-lo)/(hi-lo),0,1);return t*t*(3-2*t);};
const BASE=rgb(0x9e978c), PEAK=rgb(0xa5a092);
const f32=(p)=>p.map(Math.fround);
const sector=(x,z)=>Math.min(ROCK_SIDES-1,Math.floor(((Math.atan2(x,z)+TAU)%TAU)/TAU*ROCK_SIDES));
// Barycentric height on the rendered planar triangle (not a bilinear
// approximation). Coordinates are small local metres, including at ridges.
function triangleHeight(x,z,a,b,c){
 const bx=b[0]-a[0],bz=b[2]-a[2],cx=c[0]-a[0],cz=c[2]-a[2],dx=x-a[0],dz=z-a[2];
 const d=bx*cz-bz*cx,u=(dx*cz-dz*cx)/d,v=(bx*dz-bz*dx)/d;
 if(u< -2e-6||v< -2e-6||u+v>1+2e-6||!Number.isFinite(u+v))return null;
 return a[1]+u*(b[1]-a[1])+v*(c[1]-a[1]);
}
export function buildMineRock(radius){
 if(!Number.isFinite(radius)||radius<=0)throw new RangeError('mine rock radius');
 const positions=[],colors=[],uvs=[],indices=[],seams=[],rings=[];
 const summit=f32([0,ROCK_PEAK,0]);
 function vertex(p,c,u,v){const i=positions.length/3;positions.push(...p);colors.push(...c);uvs.push(u,v);return i;}
 // Narrow rock cut faces the mine's timber doorway; all the remaining
 // perimeter is broken talus. Different rise profiles on each angular
 // ridge produce a long west shoulder and a much shorter east face.
 function spoke(i){
  const a=i/ROCK_SIDES*TAU,front=Math.abs(Math.atan2(Math.sin(a),Math.cos(a)));
  const cut=1-smooth(.18,.66,front);
  const rough=.5+.5*(.53*Math.cos(a*5+.5)+.29*Math.sin(a*9-.4)+.18*Math.cos(a*13));
  const r=radius-(.025+(.20*rough+.09)*(1-cut));
  const edge=.10+.31*rough+cut*(4.20-.31*rough);
  const slope=clamp(1.48+.92*Math.sin(a-.43)+.20*Math.sin(a*3+.9)+.12*Math.cos(a*7-.2),.48,2.7);
  return {a,r,edge,slope,rough};
 }
 const spokes=Array.from({length:ROCK_SIDES},(_,i)=>spoke(i));
 for(let j=0;j<FRACS.length;j++){
  const f=FRACS[j],row=[];
  for(const {a,r,edge,slope} of spokes){
   // A few strata break the gradient without stepping through hidden slabs.
   // Ring radii are homothetic: each angular sector's surface remains a
   // single-valued graph, monotone outwards along its radial ray.
   const rise=1-Math.pow(f,slope);
   const y=edge+(ROCK_PEAK-edge)*rise;
   row.push(f32([r*f*Math.sin(a),y,r*f*Math.cos(a)]));
  }
  rings.push(row);
 }
 function topColor(p,j,i){
  const {a,rough}=spokes[i],tilt=.08*Math.sin(a*3)+.035*Math.cos(a*9+j*.7);
  // Mineral bands follow sloped bedding, not the old horizontal tower levels.
  const band=.85+.12*Math.sin((p[1]+.21*p[0]-.16*p[2])/1.24)+.07*Math.cos(a*5+j*.8);
  const k=clamp(p[1]/ROCK_PEAK,0,1),base=BASE.map((v,i)=>v+(PEAK[i]-v)*k);
  return tone(base,clamp(band+tilt+.11*rough,.57,1.22));
 }
 const top=[];
 for(let j=0;j<rings.length;j++){
  const row=rings[j];top.push(row.map((p,i)=>vertex(p,topColor(p,j,i),p[0]/4.2,p[2]/4.2)));
 }
 function quad(a,b,c,d){indices.push(a,b,c,a,c,d);}
 for(let j=0;j<top.length-1;j++)for(let i=0;i<ROCK_SIDES;i++){
  const n=(i+1)%ROCK_SIDES;quad(top[j][i],top[j][n],top[j+1][n],top[j+1][i]);
 }
 const apex=vertex(summit,PEAK,0,0),last=top[top.length-1];
 for(let i=0;i<ROCK_SIDES;i++)indices.push(last[i],last[(i+1)%ROCK_SIDES],apex);
 // Close the actual quarry cut and talus perimeter down to flat city ground.
 // The vertical surface gets its own cylindrical UVs, never pinched at the
 // summit. Top and side coordinates are exactly identical at their join.
 const upper=[],lower=[],repeat=Math.max(1,Math.round(TAU*radius/4.2));
 for(let i=0;i<=ROCK_SIDES;i++){
  const n=i%ROCK_SIDES,p=rings[0][n],u=i/ROCK_SIDES*repeat;
  upper.push(vertex(p,tone(topColor(p,0,n),.89),u,p[1]/2.9));
  lower.push(vertex([p[0],0,p[2]],tone(topColor(p,0,n),.73),u,0));
 }
 seams.push([upper[0],upper[ROCK_SIDES]],[lower[0],lower[ROCK_SIDES]]);
 for(let i=0;i<ROCK_SIDES;i++)quad(lower[i],lower[i+1],upper[i+1],upper[i]);
 const bottom=rings[0].map(p=>vertex([p[0],0,p[2]],tone(BASE,.73),p[0]/4.2,p[2]/4.2));
 const floor=vertex([0,0,0],tone(BASE,.73),0,0);
 for(let i=0;i<ROCK_SIDES;i++)indices.push(bottom[(i+1)%ROCK_SIDES],bottom[i],floor);
 const surface={radius,rings,summit};
 return {surface,positions:new Float32Array(positions),colors:new Float32Array(colors),uvs:new Float32Array(uvs),indices:new Uint16Array(indices),seams,triangles:indices.length/3};
}
export function mineSurfaceHeight(surface,x,z){
 if(!Number.isFinite(x)||!Number.isFinite(z)||Math.hypot(x,z)>surface.radius+.0001)return null;
 if(Math.hypot(x,z)<1e-7)return surface.summit[1];
 const i=sector(x,z),n=(i+1)%ROCK_SIDES,rings=surface.rings;
 for(let j=0;j<rings.length-1;j++){
  const a=rings[j][i],b=rings[j][n],c=rings[j+1][n],d=rings[j+1][i];
  const h=triangleHeight(x,z,a,b,c)??triangleHeight(x,z,a,c,d);
  if(h!==null)return h;
 }
 const inner=rings[rings.length-1];
 return triangleHeight(x,z,inner[i],inner[n],surface.summit);
}
// Exact radius of the polygon edge along a unit direction (the ray lies
// inside one angular sector, so the edge interpolation is unambiguous).
export function mineSurfaceEdge(surface,ux,uz){
 const i=sector(ux,uz),a=surface.rings[0][i],b=surface.rings[0][(i+1)%ROCK_SIDES];
 const dx=b[0]-a[0],dz=b[2]-a[2],den=ux*dz-uz*dx;
 const r=(a[0]*dz-a[2]*dx)/den;
 const t=clamp((a[0]*uz-a[2]*ux)/den,0,1);
 return {r,h:a[1]+t*(b[1]-a[1])};
}
// A single footprint remains for conservative placement/NPC route planning.
// For actual motion, collision consults the very same height field instead
// of the footprint's bounding cylinder. World/local transforms mirror the
// installed Three.js group's yaw exactly.
export function mineRockCollider(site,surface){
 const cx=site.center.x,cz=site.center.z,cs=Math.cos(site.yaw),sn=Math.sin(site.yaw);
 const local=(x,z)=>[(x-cx)*cs-(z-cz)*sn,(x-cx)*sn+(z-cz)*cs];
 const heightAt=(x,z)=>{if(Math.abs(x-cx)>surface.radius||Math.abs(z-cz)>surface.radius)return null;return mineSurfaceHeight(surface,...local(x,z));};
 const along=(x,z)=>{
  const [lx,lz]=local(x,z),r=Math.hypot(lx,lz),ux=r>1e-7?lx/r:0,uz=r>1e-7?lz/r:1;
  return {lx,lz,ux,uz,...mineSurfaceEdge(surface,ux,uz),distance:r};
 };
 // Exterior body clearance at the steep quarried wall is explicit; softer
 // talus is standable. Near the cliff a capsule may not overlap the wall.
 function blocks(x,z,y,margin=.38){
  if(Math.abs(x-cx)>surface.radius+margin||Math.abs(z-cz)>surface.radius+margin)return false;
  const a=along(x,z),h=mineSurfaceHeight(surface,a.lx,a.lz);
  return (h!==null&&h>y)||(a.h>y+.30&&a.distance>=a.r&&a.distance<a.r+margin);
 }
 function pushOut(p,margin=.38){
  if(Math.abs(p.x-cx)>surface.radius+margin||Math.abs(p.z-cz)>surface.radius+margin)return false;
  const a=along(p.x,p.z),y=p.y+.05,h=mineSurfaceHeight(surface,a.lx,a.lz);
  let next=a.distance;
  if(h!==null&&h>y){
   // Find the outward contour with no higher triangle than the player's
   // feet. The monotone radial mesh makes this bounded binary solve exact
   // within centimetres, and the steep perimeter keeps a body-size gap.
   if(a.h>y)next=a.r+margin;
   else{let lo=a.distance,hi=a.r;for(let k=0;k<16;k++){
    const m=(lo+hi)/2,at=mineSurfaceHeight(surface,a.ux*m,a.uz*m);
    if(at!==null&&at>y)lo=m;else hi=m;
   }next=hi+.035;}
  }else if(a.h>y+.30&&a.distance>=a.r&&a.distance<a.r+margin)next=a.r+margin;
  if(next<=a.distance+1e-7)return false;
  const x=a.ux*next,z=a.uz*next;p.x=cx+x*cs+z*sn;p.z=cz-x*sn+z*cs;return true;
 }
 // Third-person camera follows the visible solid. Sample the short actual
 // camera ray from head height; bounded work occurs only near this site.
 function clipCamera(player,want){
  if(Math.hypot(player.x-cx,player.z-cz)>surface.radius+17)return want;
  const y0=player.y+1.7,dx=want.x-player.x,dy=want.y-y0,dz=want.z-player.z;
  const blocked=t=>{const h=heightAt(player.x+dx*t,player.z+dz*t);return h!==null&&y0+dy*t<h+.30;};
  let before=0;
  for(let k=1;k<=24;k++){
   const t=k/24;if(!blocked(t)){before=t;continue;}
   let lo=before,hi=t;for(let k=0;k<8;k++){const mid=(lo+hi)/2;if(blocked(mid))hi=mid;else lo=mid;}
   const safe=Math.max(0,lo-.01);
   want.set(player.x+dx*safe,y0+dy*safe,player.z+dz*safe);return want;
  }
  return want;
 }
 return {...site.center,r:site.radius,h:ROCK_PEAK,mineRock:Object.freeze({heightAt,blocks,pushOut,clipCamera})};
}
