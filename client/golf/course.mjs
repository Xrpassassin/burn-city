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

// Original additional practice holes. Coordinates are local to each
// approach/green; the round advances sequentially, loading one course at a time.
const authoredHole=(data)=>Object.freeze({
  ...data,tee:Object.freeze(data.tee),pin:Object.freeze(data.pin),
  bounds:Object.freeze(data.bounds),bunkers:Object.freeze(data.bunkers.map(Object.freeze)),
  green:Object.freeze(data.green),apron:Object.freeze(data.apron)
});
export const HOLES=Object.freeze([
  COURSE,
  authoredHole({id:'ember-links-juniper',name:'Juniper Bend',hole:2,par:3,
    tee:{x:8,z:0},pin:{x:-18,z:87},bounds:{minX:-48,maxX:46,minZ:-12,maxZ:116},
    bunkers:[{x:-3,z:65,rx:7,rz:10},{x:-33,z:84,rx:6,rz:8},{x:-10,z:105,rx:6,rz:5}],
    green:{rx:11,rz:12},apron:{rx:14,rz:15},fairwayWidth:11,bend:8,relief:.82,seed:10021}),
  authoredHole({id:'ember-links-ashridge',name:'Ash Ridge',hole:3,par:4,
    tee:{x:-12,z:0},pin:{x:19,z:205},bounds:{minX:-53,maxX:57,minZ:-14,maxZ:235},
    bunkers:[{x:4,z:90,rx:8,rz:17},{x:-33,z:155,rx:8,rz:11},{x:35,z:200,rx:8,rz:9},{x:15,z:222,rx:9,rz:5}],
    green:{rx:14,rz:13},apron:{rx:18,rz:17},fairwayWidth:14,bend:-23,relief:1.55,seed:20131})
]);
// Four-hole preview: a broad outer-left route and a narrow shorter right
// route across a central sand ridge. Existing three holes remain untouched.
export const COPPER_RIDGE=Object.freeze({
  ...authoredHole({id:'ember-links-copperridge',name:'Copper Ridge',hole:4,par:4,
    tee:{x:-18,z:0},pin:{x:23,z:232},bounds:{minX:-52,maxX:57,minZ:-12,maxZ:257},
    bunkers:[{x:2,z:86,rx:9,rz:13},{x:12,z:144,rx:10,rz:15},{x:42,z:171,rx:6,rz:10},{x:8,z:218,rx:7,rz:8},{x:38,z:228,rx:7,rz:9}],
    green:{rx:12,rz:13},apron:{rx:15,rz:16},fairwayWidth:11,bend:-3,relief:2.75,seed:30337}),
  split:true,baseY:-1.5,greenSlope:Object.freeze({x:.004,z:.014})
});
export const FOUR_HOLES=Object.freeze([...HOLES,COPPER_RIDGE]);
// Fifth original practice hole: elevated tee above a wooded hollow, with a
// narrow fairway and mapped bunkers guarding the actual sloping green.
export const CYPRESS_HOLLOW=Object.freeze({
  ...authoredHole({id:'ember-links-cypresshollow',name:'Cypress Hollow',hole:5,par:3,
    tee:{x:10,z:0},pin:{x:-9,z:155},bounds:{minX:-48,maxX:48,minZ:-12,maxZ:182},
    bunkers:[{x:-20,z:129,rx:10,rz:13},{x:5,z:136,rx:9,rz:11},{x:-9,z:173,rx:8,rz:5}],
    green:{rx:11,rz:10.5},apron:{rx:15,rz:14},fairwayWidth:9,bend:7,relief:.6,seed:40511}),
  drop:4.8,baseY:-1.8,greenSlope:Object.freeze({x:-.012,z:.006})
});
export const FIVE_HOLES=Object.freeze([...FOUR_HOLES,CYPRESS_HOLLOW]);
// The first real water hazard: a river curls into a dry landward lay-up,
// then recedes to make the more exposed approach across the bend possible.
// All coordinates and the water level are shared by art, map and physics.
export const RIVER_REACH=Object.freeze({
  ...authoredHole({id:'ember-links-riverreach',name:'River Reach',hole:6,par:4,
    tee:{x:-12,z:0},pin:{x:19,z:241},bounds:{minX:-57,maxX:52,minZ:-12,maxZ:264},
    bunkers:[{x:-39,z:139,rx:7,rz:12},{x:-8,z:222,rx:8,rz:9},{x:13,z:257,rx:9,rz:4}],
    green:{rx:12,rz:13},apron:{rx:16,rz:16},fairwayWidth:15,bend:-18,relief:1.7,seed:50671}),
  river:true, waterLevel:-1.05, baseY:-1.8,greenSlope:Object.freeze({x:.005,z:-.007})
});
export const SIX_HOLES=Object.freeze([...FIVE_HOLES,RIVER_REACH]);
// Original par five: a lake splits a wide landward route from a narrower
// direct landing, then a rising valley leads toward a tucked hilltop green.
export const SLATEWATER_VALE=Object.freeze({
  ...authoredHole({id:'ember-links-slatewater',name:'Slatewater Vale',hole:7,par:5,
    tee:{x:-26,z:0},pin:{x:16,z:366},bounds:{minX:-70,maxX:65,minZ:-14,maxZ:392},
    bunkers:[{x:-55,z:151,rx:8,rz:12},{x:18,z:182,rx:6,rz:8},{x:-17,z:291,rx:8,rz:13},{x:0,z:349,rx:8,rz:9},{x:31,z:360,rx:9,rz:11},{x:19,z:385,rx:9,rz:4}],
    green:{rx:13,rz:14},apron:{rx:16,rz:17},fairwayWidth:14,bend:4,relief:1.5,seed:60757}),
  river:true,valley:true,loch:Object.freeze({x:-5,z:101,rx:14,rz:23}),
  waterLevel:-1.4,baseY:-1.8,greenSlope:Object.freeze({x:.007,z:-.006})
});
export const SEVEN_HOLES=Object.freeze([...SIX_HOLES,SLATEWATER_VALE]);
// Eighth original Earth hole: short dogleg links through rolling dunes.
// A broad outside landing zone avoids the central pot bunker; a direct
// carry crosses a saddle and trades a shorter approach for tighter sand.
export const SALTWIND_DUNES=Object.freeze({
  ...authoredHole({id:'ember-links-saltwind',name:'Saltwind Dunes',hole:8,par:4,
    tee:{x:-19,z:0},pin:{x:22,z:222},bounds:{minX:-53,maxX:57,minZ:-13,maxZ:249},
    bunkers:[{x:0,z:88,rx:6,rz:10},{x:-9,z:134,rx:8,rz:6},{x:26,z:155,rx:7,rz:9},{x:8,z:211,rx:6,rz:8},{x:36,z:228,rx:7,rz:5}],
    green:{rx:12,rz:11},apron:{rx:15,rz:14},fairwayWidth:13,bend:-22,relief:1.35,seed:70981}),
  dunes:true,guide:Object.freeze({x:3,z:104}),baseY:-1.8,greenSlope:Object.freeze({x:.007,z:-.009})
});
export const EIGHT_HOLES=Object.freeze([...SEVEN_HOLES,SALTWIND_DUNES]);
// Ninth original Earth hole: a wooded river meander cuts the inside line.
// The broad landward fairway follows the outside shoulder; a precisely
// carried approach can find the dry inside strip beyond the real water.
export const BLACK_ALDER_REACH=Object.freeze({
  ...authoredHole({id:'ember-links-blackalder',name:'Black Alder Reach',hole:9,par:4,
    tee:{x:-18,z:0},pin:{x:16,z:255},bounds:{minX:-64,maxX:64,minZ:-12,maxZ:280},
    bunkers:[{x:36,z:118,rx:6,rz:9},{x:31,z:191,rx:7,rz:8},{x:0,z:249,rx:7,rz:8},{x:29,z:270,rx:7,rz:4}],
    green:{rx:13,rz:12},apron:{rx:17,rz:16},fairwayWidth:14,bend:22,relief:1.15,seed:80989}),
  river:true,alder:true,guide:Object.freeze({x:-38,z:39}),waterLevel:-1.4,baseY:-1.9,greenSlope:Object.freeze({x:-.006,z:-.007})
});
export const NINE_HOLES=Object.freeze([...EIGHT_HOLES,BLACK_ALDER_REACH]);
const alderShore=z=>-54+65*Math.exp(-sq((z-100)/43))+8*Math.exp(-sq((z-173)/60))+43*Math.exp(-sq((z-250)/35));
const riverShore=z=>43-47*Math.exp(-sq((z-76)/26))-8*Math.exp(-sq((z-185)/56));
// Isolated samplers: no mutable active-course global, so independent rounds
// can be simulated concurrently. Hole 1 keeps its exact original functions.
export function modelFor(course=COURSE){
  if(course===COURSE)return {course,surfaceAt,heightAt,slopeAt,inside};
  if(!NINE_HOLES.includes(course))throw new TypeError('Unknown authored golf hole');
  const {tee,pin,bounds,bunkers}=course, g={...pin,...course.green},a={...pin,...course.apron};
  const teeShape={...tee,rx:5,rz:7},teeSlope={...tee,rx:8,rz:12};
  const progress=z=>clamp((z-tee.z)/(pin.z-tee.z),0,1);
  const center=z=>tee.x+(pin.x-tee.x)*progress(z)+course.bend*Math.sin(progress(z)*Math.PI);
  const width=z=>course.fairwayWidth+3*Math.sin(Math.PI*progress(z));
  function fairwayRoute(x,z){
    const c=center(z),w=width(z);
    if(course.valley){
      const fork=Math.sin(Math.PI*clamp((progress(z)-.035)/.69,0,1));
      const left=Math.abs(x-(c-25*fork))<w,right=Math.abs(x-(c+26*fork))<w*(1-.40*fork);
      return left&&right?'shared':left?'left':right?'right':null;
    }
    if(course.alder){
      const fork=Math.sin(Math.PI*clamp((progress(z)-.08)/.75,0,1));
      const left=Math.abs(x-(c-22*fork))<w*(1-.42*fork),right=Math.abs(x-c)<w;
      return left&&right?'shared':left?'left':right?'right':null;
    }
    if(!course.split)return Math.abs(x-c)<w?'shared':null;
    // Smoothly reconnect both routes near the tee and green; the narrow
    // right side is shorter, but must cross/avoid real mapped sand.
    const fork=Math.sin(Math.PI*clamp((progress(z)-.12)/.74,0,1));
    const left=Math.abs(x-(c-19*fork))<w,right=Math.abs(x-(c+15*fork))<w*(1-.42*fork);
    return left&&right?'shared':left?'left':right?'right':null;
  }
  const shoreDistance=(x,z)=>course.alder?x-alderShore(z):course.valley?(Math.sqrt(ell(x,z,course.loch))-1)*Math.min(course.loch.rx,course.loch.rz):riverShore(z)-x;
  function lie(x,z){
    if(course.river&&shoreDistance(x,z)<=0)return 'water';
    if(ell(x,z,teeShape)<=1)return 'tee';
    if(ell(x,z,g)<=1)return 'green';
    if(bunkers.some(b=>ell(x,z,b)<1))return 'sand';
    if(ell(x,z,a)<=1||z>tee.z&&z<pin.z+1&&fairwayRoute(x,z))return 'fairway';
    return 'rough';
  }
  function elevation(x,z){
    const greenWeight=smooth((ell(x,z,g)-.35)/1.4),teeWeight=smooth((ell(x,z,teeSlope)-.5)/1.5);
    const t=progress(z);
    let y=(.28*Math.sin(z*.047)+.25*Math.sin(x*.093+z*.036)+.16*Math.cos(x*.17-z*.071)+course.relief*Math.sin(Math.PI*t))*greenWeight*teeWeight;
    y+=(1-greenWeight)*((course.greenSlope?.x??.003)*(x-pin.x)+(course.greenSlope?.z??.002)*(z-pin.z));
    if(course.drop)y+=course.drop*(1-smooth(t));
    if(course.valley){
      // Ground rises over the far shoulder into a hilltop green. Smooth
      // shoulders leave both routes playable, never a discontinuous collision.
      y+=2.1*(1-smooth(t/.36))+2.8*smooth((t-.55)/.39);
      y+=(3.7*Math.exp(-sq((z-246)/63))*(.68+.32*Math.cos((x+12)*.028))
        +2.6*Math.exp(-sq((x+64)/23)-sq((z-216)/119)))*greenWeight*teeWeight;
    }
    if(course.alder){
      // Smooth landward wooded shoulders, gently raised approach and a
      // shallow front swale. The green keeps its own readable slope.
      const d=x-center(z);
      y+=(2.4*Math.exp(-sq((d-34)/16)-sq((z-122)/83))+
        1.5*Math.exp(-sq((x+40)/19)-sq((z-213)/56)))*greenWeight*teeWeight;
      y-=.30*Math.exp(-sq((x-15)/14)-sq((z-229)/8))*greenWeight;
      y+=.075*Math.exp(-sq((z-250)/4)-sq((x-11)/10))*(1-greenWeight);
    }
    if(course.dunes){
      // Rounded wind-shaped outer ridges, not invisible vertical obstacles.
      // The lee-side fairway is sheltered by modest smooth terrain flanks.
      const d=x-center(z),ridge=(shift,rx,zz,rz)=>Math.exp(-sq((d-shift)/rx)-sq((z-zz)/rz));
      y+=(3.3*ridge(-27,10,76,51)+4.5*ridge(28,14,115,69)+2.5*ridge(-25,12,180,44)
        +1.1*Math.sin(z*.064+.9)*Math.exp(-sq(d/20)))*greenWeight*teeWeight;
      y-=.48*Math.exp(-sq((z-199)/9)-sq((x-14)/12))*greenWeight;
      // Small readable ridge away from the cup on the front approach.
      y+=.095*Math.exp(-sq((z-215)/4)-sq((x-18)/13))*(1-greenWeight);
    }
    for(const b of bunkers){const q=ell(x,z,b);if(q<1)y-=.42*Math.pow(1-q,2);}
    if(course.river){
      const bank=shoreDistance(x,z);
      // A smooth dry bank descends to a horizontal water surface. No
      // artificial gradient/roll force is applied inside the river.
      y=course.waterLevel+(y-course.waterLevel)*smooth(bank/(course.alder?9.7:4.5));
    }
    return y;
  }
  function gradient(x,z){const d=.06;return [(elevation(x+d,z)-elevation(x-d,z))/(2*d),(elevation(x,z+d)-elevation(x,z-d))/(2*d)]}
  return {course,surfaceAt:lie,heightAt:elevation,slopeAt:gradient,fairwayRoute,inside:(x,z)=>x>=bounds.minX&&x<=bounds.maxX&&z>=bounds.minZ&&z<=bounds.maxZ};
}
