import {COURSE,BALL_RADIUS,CUP_RADIUS,clamp,heightAt,slopeAt,surfaceAt,inside,distance,bearing,modelFor} from './course.mjs';
const club=(id,label,loft,speed,carry)=>Object.freeze({id,label,loft,speed,carry});
export const CLUBS=Object.freeze([
  club('driver','Driver',12,61,235),club('3w','3 Wood',16,55,200),club('5w','5 Wood',19,50,183),club('7w','7 Wood',22,46,166),
  club('3h','3 Hybrid',22,47,171),club('4h','4 Hybrid',25,44,154),
  club('3i','3 Iron',21,46,163),club('4i','4 Iron',24,43,150),club('5i','5 Iron',27,40,138),club('6i','6 Iron',30,37,123),
  club('7i','7 Iron',34,34,108),club('8i','8 Iron',38,31,94),club('9i','9 Iron',42,28,80),
  club('pw','Pitching wedge',47,25,66),club('sw','Sand wedge',56,22,51),club('lw','Lob wedge',60,19,38),club('putter','Putter',0,7.5,15)
]);
export const FIXED_DT=1/120, SWING_DURATION=1.1, IMPACT_TIME=.55;
const SURFACES={tee:{roll:2.6,bounce:.3},fairway:{roll:2.3,bounce:.26},green:{roll:1.6,bounce:.18},rough:{roll:5,bounce:.12},sand:{roll:9,bounce:.04}};
const getClub=id=>CLUBS.find(c=>c.id===id);
const lieFactor={tee:1,green:1,fairway:1,rough:.81,sand:.66};
export const SPINS=Object.freeze(['neutral','check','backspin','roll']);
const validShot=(id,angle,power)=>!!getClub(id)&&Number.isFinite(angle)&&Number.isFinite(power)&&power>=1&&power<=100;
export function recommend(ball,course=COURSE){
  const {surfaceAt}=modelFor(course);
  const d=distance(ball,course.pin), lie=surfaceAt(ball.x,ball.z);
  if(d<12&&lie==='green')return 'putter';
  const choices=CLUBS.filter(c=>c.id!=='putter');
  return choices.reduce((a,b)=>Math.abs(b.carry-d)<Math.abs(a.carry-d)?b:a).id;
}
export const WINDS=Object.freeze([{x:2.3,z:-1.4},{x:-2.2,z:1.5},{x:1.2,z:2.5}].map(Object.freeze));
// Advisory terrain readout, relative to selected aim, not a predicted putt.
export function greenRead(state,clubId,angle,course=COURSE){
  const b=state?.ball;
  if(state?.phase!=='ready'||clubId!=='putter'||!b||![b.x,b.z,angle].every(Number.isFinite))return null;
  const m=modelFor(course);if(m.surfaceAt(b.x,b.z)!=='green')return null;
  const a=angle*Math.PI/180,[sx,sz]=m.slopeAt(b.x,b.z);
  return {pinRiseCm:100*(m.heightAt(course.pin.x,course.pin.z)-m.heightAt(b.x,b.z)),fallRightPct:100*(-sx*Math.cos(a)+sz*Math.sin(a))};
}
export function greenReadText(read){
  if(!read)return null;
  const n=Math.round(read.pinRiseCm),f=Math.abs(read.fallRightPct).toFixed(1);
  const pin=n===0?'Pin level':'Pin '+(n>0?'+':'−')+Math.abs(n)+' cm';
  const side=Number(f)===0?'Fall level':'Fall '+(read.fallRightPct>0?'right':'left')+' '+f+'%';
  return pin+' · '+side;
}
// Measured horizontal shot displacement, not club-rated carry or distance to pin.
// Keep penalty/cancel messages intact: a ball reset must never report a fake 0 m shot.
export function shotFeedback(state,course=COURSE){
  const shot=state?.shot;
  if(!shot||!['ready','holed'].includes(state.phase)||(shot.outOfBounds||shot.waterHazard)||!shot.origin)return null;
  const total=distance(shot.origin,state.ball);
  const carry=shot.firstLanding?distance(shot.origin,shot.firstLanding):null;
  if(!Number.isFinite(total)||(carry!==null&&!Number.isFinite(carry)))return null;
  const metres=n=>n<10?n.toFixed(1):String(Math.round(n));
  const destination=state.phase==='holed'?'Holed':modelFor(course).surfaceAt(state.ball.x,state.ball.z);
  const detail=shot.id==='putter'?'Putt '+metres(total)+' m':carry===null?'Total '+metres(total)+' m':'Carry '+metres(carry)+' m · Total '+metres(total)+' m';
  return detail+' · '+destination[0].toUpperCase()+destination.slice(1);
}
export function createPractice({wind={x:0,z:0},course=COURSE}={}){
  const {heightAt,slopeAt,surfaceAt,inside}=modelFor(course);
  // A round's steady breeze, in metres per second, never a random force per frame.
  const breeze=Object.freeze({x:Number.isFinite(wind?.x)?clamp(wind.x,-6,6):0,z:Number.isFinite(wind?.z)?clamp(wind.z,-6,6):0});
  const state={ball:{x:course.tee.x,y:heightAt(course.tee.x,course.tee.z)+BALL_RADIUS,z:course.tee.z,vx:0,vy:0,vz:0},phase:'ready',strokes:0,penalties:0,shot:null,swing:0,contactCount:0,lastLie:null,shotElapsed:0,message:'Select a club, aim and set power.',lastDistance:course===COURSE?132:distance(course.tee,course.pin),grounded:true};
  state.wind=breeze;let accumulator=0;
  const stop=()=>{state.ball.vx=state.ball.vy=state.ball.vz=0;state.ball.y=heightAt(state.ball.x,state.ball.z)+BALL_RADIUS;state.grounded=true};
  function start(id,angle,power,{spin='neutral',shape=0}={}){
    if(state.phase!=='ready'||!validShot(id,angle,power)||!SPINS.includes(spin)||!Number.isFinite(shape)||Math.abs(shape)>1)return false;
    if(id==='putter'){spin='neutral';shape=0;}
    state.lastLie={x:state.ball.x,z:state.ball.z};
    state.shot={id,angle,power,spin,shape,wind:id==='putter'?{x:0,z:0}:{...breeze},origin:{...state.lastLie},landings:0,firstLanding:null,reverse:null};
    state.swing=0;state.phase='swing';state.message='Swinging… cancel before contact.';return true;
  }
  function cancel(){
    if(state.phase!=='swing'||state.swing>=IMPACT_TIME)return false;
    state.phase='ready';state.shot=null;state.swing=0;state.message='Swing cancelled. No stroke counted.';return true;
  }
  function impact(){
    const {id,angle,power}=state.shot, c=getClub(id), b=state.ball;
    const a=angle*Math.PI/180,l=c.loft*Math.PI/180,speed=c.speed*(power/100)*lieFactor[surfaceAt(b.x,b.z)];
    b.vx=Math.sin(a)*Math.cos(l)*speed;b.vz=Math.cos(a)*Math.cos(l)*speed;b.vy=Math.sin(l)*speed;
    state.grounded=id==='putter';state.strokes++;state.contactCount++;state.phase='moving';state.shotElapsed=0;state.message=id==='putter'?'Rolling…':'Ball in play…';
  }
  function rest(message){
    stop();state.phase='ready';state.lastDistance=distance(state.ball,course.pin);
    state.message=message||'Ball at rest. Choose your next shot.';
  }
  function out(){
    state.shot.outOfBounds=true;
    state.penalties++;state.strokes++;Object.assign(state.ball,state.lastLie);rest('Out of bounds. One penalty stroke; ball returned to previous lie.');
  }
  function water(){
    // Deliberately use stroke-and-distance in this free practice game.
    // A shot entering the river must never stop on an invalid playable lie.
    state.shot.waterHazard={x:state.ball.x,z:state.ball.z};
    state.penalties++;state.strokes++;Object.assign(state.ball,state.lastLie);
    rest('Water hazard. One penalty stroke; ball returned to previous lie.');
  }
  function physics(dt){
    const b=state.ball;state.shotElapsed+=dt;
    const oldX=b.x,oldZ=b.z;
    if(!state.grounded){
      const w=state.shot.wind,rx=b.vx-w.x,rz=b.vz-w.z;
      const speed=Math.hypot(rx,b.vy,rz), drag=.0026*speed;
      const hSpeed=Math.hypot(b.vx,b.vz), shape=state.shot.shape;
      if(shape&&hSpeed>.01){const ax=b.vz/hSpeed*shape*hSpeed*.08,az=-b.vx/hSpeed*shape*hSpeed*.08;b.vx+=ax*dt;b.vz+=az*dt;}
      b.vx-=(b.vx-w.x)*drag*dt;b.vz-=(b.vz-w.z)*drag*dt;b.vy-= (9.81+b.vy*drag)*dt;
      b.x+=b.vx*dt;b.y+=b.vy*dt;b.z+=b.vz*dt;
      const floor=heightAt(b.x,b.z)+BALL_RADIUS;
      if(b.y<=floor&&b.vy<0){
        const lie=surfaceAt(b.x,b.z),shot=state.shot,first=shot.landings++===0;
        if(course.river&&lie==='water'&&inside(b.x,b.z)){
          if(first)shot.firstLanding={x:b.x,z:b.z,lie};
          water();return;
        }
        // A contact beyond the rectangular authored course is still OOB.
        const s=SURFACES[lie]??SURFACES.rough;
        // All modes share the same flight. On the first bounce, friction and spin
        // modify horizontal carry-over. Soft rough/sand absorb that extra effect.
        let carry=.67;
        if(first){
          shot.firstLanding={x:b.x,z:b.z,lie};
          const firmness=lie==='green'?1:lie==='tee'||lie==='fairway'?.72:.22;
          const diff={neutral:0,check:-.25,backspin:-.33,roll:.15}[shot.spin]*firmness;
          carry+=diff;
          if(shot.spin==='backspin'&&lie==='green'&&getClub(shot.id).loft>=30){
            const h=Math.hypot(b.vx,b.vz),kick=Math.min(2.7,h*.10);
            if(h>.01)shot.reverse={x:-b.vx/h*kick,z:-b.vz/h*kick};
          }
        }
        b.y=floor;b.vx*=carry;b.vz*=carry;b.vy=-b.vy*s.bounce;
        if(b.vy<.45){state.grounded=true;b.vy=0;if(shot.reverse&&lie==='green'){b.vx=shot.reverse.x;b.vz=shot.reverse.z;}shot.reverse=null;}

      }
    }else{
      const lie=surfaceAt(b.x,b.z);if(course.river&&lie==='water'&&inside(b.x,b.z)){water();return;}
      const s=SURFACES[lie]??SURFACES.rough, [sx,sz]=slopeAt(b.x,b.z);
      b.vx-=sx*9.81*dt;b.vz-=sz*9.81*dt;
      const speed=Math.hypot(b.vx,b.vz), next=Math.max(0,speed-s.roll*dt);
      if(speed>0){b.vx*=next/speed;b.vz*=next/speed;}
      b.x+=b.vx*dt;b.z+=b.vz*dt;b.y=heightAt(b.x,b.z)+BALL_RADIUS;
      if(course.river&&surfaceAt(b.x,b.z)==='water'&&inside(b.x,b.z)){water();return;}
      // Swept segment-to-cup test, only while the ball is rolling slowly enough to fall.
      const dx=b.x-oldX,dz=b.z-oldZ, ss=dx*dx+dz*dz;
      const t=ss?clamp(((course.pin.x-oldX)*dx+(course.pin.z-oldZ)*dz)/ss,0,1):0;
      const dist=Math.hypot(oldX+dx*t-course.pin.x,oldZ+dz*t-course.pin.z);
      if(dist<=CUP_RADIUS-BALL_RADIUS*.25&&speed<2.0){
        b.x=course.pin.x;b.z=course.pin.z;stop();b.y-=.065;state.phase='holed';state.lastDistance=0;state.message='Hole complete.';return;
      }
      if(next<.025){rest();return;}
    }
    if(!inside(b.x,b.z)){out();return;}
    if(state.shotElapsed>25)rest('Ball at rest.');
  }
  function advance(seconds){
    if(!Number.isFinite(seconds)||seconds<0)return;
    accumulator+=Math.min(seconds,.25);
    while(accumulator+1e-12>=FIXED_DT){accumulator-=FIXED_DT;
      if(state.phase==='swing'){
        state.swing=Math.min(SWING_DURATION,state.swing+FIXED_DT);
        if(state.swing+1e-9>=IMPACT_TIME)impact();
      }else if(state.phase==='moving'){
        state.swing=Math.min(SWING_DURATION,state.swing+FIXED_DT);physics(FIXED_DT);
      }else state.swing=Math.min(SWING_DURATION,state.swing+FIXED_DT);
    }
  }
  return Object.freeze({state,start,cancel,advance});
}
export function readBest(storage,course=COURSE.id){
  try{const n=JSON.parse(storage?.getItem('bc-golf-practice-v1')||'{}')[course];return Number.isSafeInteger(n)&&n>0?n:null}catch{return null}
}
export function saveBest(storage,strokes,course=COURSE.id){
  if(!Number.isSafeInteger(strokes)||strokes<1)return false;
  try{const old=readBest(storage,course);if(old!==null&&old<=strokes)return false;
    let v;try{v=JSON.parse(storage?.getItem('bc-golf-practice-v1')||'{}')}catch{}
    storage.setItem('bc-golf-practice-v1',JSON.stringify({...v,[course]:strokes}));return true;
  }catch{return false}
}
export {COURSE,BALL_RADIUS,CUP_RADIUS,clamp,heightAt,surfaceAt,distance,bearing};
