// Original free practice course. Dimensions in metres; rendering and physics sample the same surface.
const sq = x => x*x;
export const COURSE = Object.freeze({
  id:'ember-links', name:'Ember Links', hole:1, par:3,
  tee:Object.freeze({x:0,z:0}), pin:Object.freeze({x:5,z:132}),
  bounds:Object.freeze({minX:-45,maxX:45,minZ:-12,maxZ:158}),
  bunkers:Object.freeze([{x:-9,z:112,rx:7,rz:8},{x:18,z:125,rx:8,rz:6},{x:1,z:145,rx:8,rz:4}].map(Object.freeze))
});
export const BALL_RADIUS=.02135, CUP_RADIUS=.105;
export const clamp = (v,min,max)=>Math.min(max,Math.max(min,v));
const ell=(x,z,c)=>(sq((x-c.x)/c.rx)+sq((z-c.z)/c.rz));
const green={...COURSE.pin,rx:13,rz:14};
const apron={...COURSE.pin,rx:16,rz:17};
const fairwayCenter=z=>5*Math.sin(Math.PI*clamp(z/132,0,1)/2);
const fairwayWidth=z=>13+3*Math.sin(Math.PI*clamp(z/112,0,1));
export function surfaceAt(x,z){
  if(ell(x,z,{x:0,z:0,rx:5,rz:7})<=1)return 'tee';
  if(ell(x,z,green)<=1)return 'green';
  if(COURSE.bunkers.some(b=>ell(x,z,b)<1))return 'sand';
  if(ell(x,z,apron)<=1 || z>0&&z<133&&Math.abs(x-fairwayCenter(z))<fairwayWidth(z))return 'fairway';
  return 'rough';
}
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t)};
export function heightAt(x,z){
  const greenWeight=smooth((ell(x,z,green)-.35)/1.4);
  const teeWeight=smooth((ell(x,z,{x:0,z:0,rx:8,rz:12})-.5)/1.5);
  let y=(.22*Math.sin(z*.051)+.26*Math.sin(x*.1+z*.042)+.13*Math.cos(x*.17-z*.07))*greenWeight*teeWeight;
  // The cup sits on a gentle, readable green slope, without a hidden assisted pull.
  y+=(1-greenWeight)*(.003*(x-COURSE.pin.x)+.002*(z-COURSE.pin.z));
  for(const b of COURSE.bunkers){const t=ell(x,z,b);if(t<1)y-=.34*Math.pow(1-t,2);}
  return y;
}
export function slopeAt(x,z){
  const d=.06;
  return [(heightAt(x+d,z)-heightAt(x-d,z))/(2*d),(heightAt(x,z+d)-heightAt(x,z-d))/(2*d)];
}
export function inside(x,z){const b=COURSE.bounds;return x>=b.minX&&x<=b.maxX&&z>=b.minZ&&z<=b.maxZ;}
export const bearing=(a,b)=>Math.atan2(b.x-a.x,b.z-a.z)*180/Math.PI;
export const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
