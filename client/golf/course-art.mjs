// Original visual-only ground and tree art. No change to the lies/elevation
// queried by the golf physics. The broad mown first-cut band still plays as rough.
import {COURSE,modelFor,clamp} from './course.mjs';
export const ART_WIDTH=256, ART_HEIGHT=512, FIRST_CUT_M=1.65;
const names=Object.freeze(['rough','fairway','green','tee','sand','water']);
const colors=Object.freeze({rough:[65,88,47],firstCut:[76,109,51],fairway:[93,137,67],green:[116,151,75],tee:[112,143,72],sand:[194,176,137],water:[49,102,117]});
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t)};
const mix=(a,b,t)=>a+(b-a)*t;
function hash(x,z){
 let n=Math.imul(x+13,0x45d9f3b)^Math.imul(z+19,0x119de1f3);
 n=Math.imul(n^(n>>>16),0x45d9f3b);return ((n^(n>>>16))>>>0)/4294967295;
}
// Distance transform on the exact authored lie mask: no duplicated ellipse,
// fairway curve, bunker priority or tee formula. Both sweeps include diagonals.
export function courseGroundArt(course=COURSE){
 const {surfaceAt,fairwayRoute}=modelFor(course);
 const width=ART_WIDTH,height=ART_HEIGHT,b=course.bounds,dx=(b.maxX-b.minX)/width,dz=(b.maxZ-b.minZ)/height;
 const n=width*height,lies=new Uint8Array(n),dist=new Float32Array(n),diag=Math.hypot(dx,dz);
 for(let j=0;j<height;j++)for(let i=0;i<width;i++){
  const k=j*width+i,lie=names.indexOf(surfaceAt(b.minX+(i+.5)*dx,b.minZ+(j+.5)*dz));
  lies[k]=lie;dist[k]=lie===1?0:1000;
 }
 for(let j=0;j<height;j++)for(let i=0;i<width;i++){
  const k=j*width+i;let v=dist[k];
  if(i>0)v=Math.min(v,dist[k-1]+dx);
  if(j>0){v=Math.min(v,dist[k-width]+dz);if(i>0)v=Math.min(v,dist[k-width-1]+diag);if(i<width-1)v=Math.min(v,dist[k-width+1]+diag);}
  dist[k]=v;
 }
 for(let j=height-1;j>=0;j--)for(let i=width-1;i>=0;i--){
  const k=j*width+i;let v=dist[k];
  if(i<width-1)v=Math.min(v,dist[k+1]+dx);
  if(j<height-1){v=Math.min(v,dist[k+width]+dz);if(i>0)v=Math.min(v,dist[k+width-1]+diag);if(i<width-1)v=Math.min(v,dist[k+width+1]+diag);}
  dist[k]=v;
 }
 const pixels=new Uint8Array(n*4);let firstCut=0;
 for(let j=0;j<height;j++)for(let i=0;i<width;i++){
  const k=j*width+i,lie=names[lies[k]],x=b.minX+(i+.5)*dx,z=b.minZ+(j+.5)*dz;
  const coarse=Math.sin(x*.39+z*.12)*.5+Math.sin(x*.15-z*.59)*.32+Math.sin(z*.81+x*.67)*.18;
  const grain=(hash(i,j)-.5)*2,mow=t=>Math.tanh(Math.sin(t*2*Math.PI)*3);
  const fringe=FIRST_CUT_M*(.84+.16*Math.sin(z*.23+x*.17));
  const cut=lie==='rough'?1-smooth((dist[k]-.31)/(fringe-.31)):0;if(cut>.33)firstCut++;
  // Crisp but not neon striped fairway. A different mowing direction on the
  // green/tee, subtle natural rough mottling, authentic fine sandy grain.
  const stripe=lie==='fairway'?mow((z+x*.24)/10)*.075:lie==='green'?mow((x-z*.24)/6.3)*.035:lie==='tee'?mow((x+z*.3)/5)*.04:0;
  const broad=lie==='rough'?.105:lie==='sand'?.045:.035;
  let light=1+stripe+coarse*broad+grain*(lie==='sand'?.06:lie==='rough'?.035:.02);
  // Copper Ridge's narrower second mowing pattern catches slightly more
  // sun; mapped sand has a shallow darker lip at the real lie boundary.
  // The entire effect lives in the existing single terrain texture.
  if(course.split||course.drop||course.valley||course.dunes||course.alder){
   if(lie==='fairway'&&fairwayRoute?.(x,z)==='right')light+=.045;
   if(lie==='sand'){
    let edge=0;for(const [di,dj] of [[-1,0],[1,0],[0,-1],[0,1],[-2,0],[2,0],[0,-2],[0,2]]){
     const a=i+di,b=j+dj;if(a<0||a>=width||b<0||b>=height||lies[b*width+a]!==4)edge++;
    }
    light-=edge*.022;
   }
  }
  if(lie==='water'){
   // Calm subdued teal with fine, static ripple bands. A flat surface, not
   // grass masquerading as a water hazard. No extra shader or draw calls.
   light+=Math.exp(-22*Math.sin(z*.48+x*.15)**2)*.13;
  }
  // Duneland rough fades to dry straw on exposed sand ridges, keeping
  // the actual playable rough/first-cut/fairway mask entirely intact.
  const c=course.dunes&&lie==='rough'?
    colors.rough.map((v,k)=>mix(v,[146,137,81][k],.48+.16*coarse+.10*Math.sin(z*.11+x*.21))):
    course.alder&&lie==='rough'?colors.rough.map((v,k)=>mix(v,[53,79,46][k],.32+.06*coarse)):
    colors[lie]||colors.rough;
  for(let k0=0;k0<3;k0++)pixels[k*4+k0]=Math.round(Math.max(0,Math.min(255,mix(c[k0],colors.firstCut[k0],cut)*light)));
  pixels[k*4+3]=255;
 }
 return {pixels,lies,dist,firstCut,width,height};
}
// Same seeded tree sites and 3 existing instanced draw groups; foliage is
// reshaped, not multiplied, and no collision or world-placement change.
export function artTreeProfile(i){
 const a=hash(i,1),b=hash(i,2),c=hash(i,3),d=hash(i,4);
 const slender=a<.34;
 return {slender,lean:(b-.5)*.18,width:slender?.22+c*.035:.31+c*.085,
   height:slender?.46+d*.06:.31+d*.07,depth:slender?.21+b*.045:.27+b*.045,
   crownOffset:slender?.73:.72,secondX:(d>.5?1:-1)*(.09+c*.13),
   secondY:slender?.21:.16,secondScale:slender?.62:.70+b*.14,
   hue:.215+.08*b,saturation:.29+.19*c,lightness:.20+.09*d};
}
export function crownRadius(x,y,z,secondary=false){
 const angle=Math.atan2(z,x),wa=secondary?.17:.13;
 return 1+wa*Math.sin(3*angle+y*3.2)+.08*Math.cos(5*angle-y*5)+.06*Math.sin(y*7.9+angle*2);
}

// Original tapered evergreen profile for Cypress Hollow. Reuse the seeded
// tree sites and existing two crown tiers; vary the species' proportions and
// lightly shade the dense lower boughs without textures or added triangles.
export function cypressTreeProfile(i){
 const p=artTreeProfile(i),a=hash(i,5),b=hash(i,6),c=hash(i,7);
 return {...p,width:(p.slender?.155:.212)+a*.045,depth:(p.slender?.15:.19)+b*.045,
  height:.46+c*.14,crownOffset:.68+b*.025,lean:p.lean*.42,
  secondX:(p.secondX<0?-1:1)*(.026+a*.035),secondY:.24+c*.055,secondScale:.50+b*.10,
  hue:.245+b*.035,saturation:.34+a*.12,lightness:.15+c*.055};
}
export function cypressCrownVertex(x,y,z,secondary=false){
 const t=clamp((y+1)*.5,0,1),theta=Math.atan2(z,x),phase=secondary?.83:0;
 // Taper gradually toward the treetop, with gentle overlapping bough ridges.
 // Transform the original smooth normal with the vertical taper derivative
 // so adjacent vertices do not become flat-shaded triangular plates.
 const v=9*y+theta*3+phase,w=5*theta-y*4-phase;
 const stem=1.13-.52*t,ruffle=1+.035*Math.sin(v)+.028*Math.cos(w);
 const r=stem*ruffle,dy=-.26*ruffle+stem*(.315*Math.cos(v)+.112*Math.sin(w));
 const nx=x/r,nz=z/r,ny=y-(x*x+z*z)*dy/r,len=Math.hypot(nx,ny,nz)||1;
 const shade=.69+.23*t+.055*Math.cos(v)+.025*Math.sin(w);
 return {position:[x*r,y,z*r],normal:[nx/len,ny/len,nz/len],shade:clamp(shade,.57,1)};
}

// The long seventh hole has a curved water bank. Spend the existing terrain
// budget on that steep edge, not acres of smooth distant rough. Shared axis
// boundaries mean identical vertices on adjacent cells (no T-junctions).
export function valleyTerrainAxes(course){
 if(!course.valley)throw new TypeError('Valley terrain only');
 const {bounds:b,loch:l}=course;
 const axis=(min,max,c,r)=>{
  const coords=[min],lo=c-r-7,hi=c+r+7;
  while(coords.at(-1)<max){
   const x=coords.at(-1);coords.push(Math.min(x+(x>=lo&&x<hi?.6:1.35),max));
  }
  return coords;
 };
 return {x:axis(b.minX,b.maxX,l.x,l.rx),z:axis(b.minZ,b.maxZ,l.z,l.rz)};
}

// Deterministic windblown marram clumps. Every blade root is on the same
// surface sampler as physics; keep the sparse decorative tufts in rough
// and clear of the fairway apron, not fake hazards.
export function duneTussocks(course){
 if(!course.dunes)return [];
 const {surfaceAt,heightAt}=modelFor(course),b=course.bounds,out=[];
 for(let j=0;j<28;j++)for(let i=0;i<14;i++){
  const x=b.minX+3+(i+hash(i,j))*((b.maxX-b.minX-6)/14);
  const z=b.minZ+3+(j+hash(j,i+80))*((b.maxZ-b.minZ-6)/28);
  if(hash(i+55,j)<.20||![-1,0,1].every(dx=>[-1,0,1].every(dz=>surfaceAt(x+dx*1.5,z+dz*1.5)==='rough')))continue;
  out.push({x,y:heightAt(x,z),z,scale:.65+hash(i,j+90)*.9,yaw:(hash(i+17,j)-.5)*.9});
 }
 return out.slice(0,250);
}

// Ninth-only continuous grid axes: preserve mesh accuracy where a real
// shallow river bank and cup approach meet, spend fewer vertices in distant
// smooth rough. Shared boundaries prevent cracks/T junctions.
export function alderTerrainAxes(course){
 if(!course.alder)throw new TypeError('Alder terrain only');
 const b=course.bounds;
 const axis=(min,max,step)=>{const a=[min];while(a.at(-1)<max){const n=a.at(-1);a.push(Math.min(n+step(n),max));}return a;};
 return {x:axis(b.minX,b.maxX,x=>x>=-55&&x<22?.63:x>=22&&x<44?1.65:3),z:axis(b.minZ,b.maxZ,z=>(z>=44&&z<155||z>=195)?.61:1.6)};
}
