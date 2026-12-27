// Render-only timing for an original in-game vehicle transition.
const U = t => Math.max(0, Math.min(1, t));
const S = t => { t=U(t); return t*t*(3-2*t); };
export const SEAT_HANDOFF_SECONDS = 1.35;
// The NPC is visibly out of the open door at this beat. Preserve it once if
// a stalled renderer crosses it, but let the next frame catch up to wall time.
const HANDOFF_BEAT = .75;
export function advanceCitySeat(seconds, wallDelta) {
 const next=Math.min(SEAT_HANDOFF_SECONDS,seconds+Math.max(0,wallDelta));
 return seconds<HANDOFF_BEAT&&next>=HANDOFF_BEAT?HANDOFF_BEAT:next;
}
export function citySeatPose(seconds) {
 const t=U(seconds/SEAT_HANDOFF_SECONDS);
 return { door:S(t/.23)*(1-S((t-.77)/.23)), exit:S((t-.19)/.45),
   stumble: Math.sin(Math.PI*S((t-.3)/.41)), seat:S((t-.52)/.46), done:t>=1 };
}

// GLTFLoader strips punctuation from bone names (thigh.L becomes thighL).
// Normalize both authored spelling and loaded names to the same stable key.
export const seatBoneKey=name=>String(name).replace(/\./g,'');
export const seatDriverScale=.86;
export const seatDriverBends=Object.freeze({thigh:-2.25,shin:1.8,foot:-.5,upperarm:-.65,forearm:.35});
export const seatDriverCompactBends=Object.freeze({...seatDriverBends,thigh:-2.7,shin:1.5});
// Existing CC0 fleet cabin envelopes; taxi roof excludes its roof-mounted sign.
// [driver x, root y, driver z, roof, torso side, floor, head back/front, compact].
// The compact preset bends the knees and leans slightly toward the wheel in
// low cars; the taller vehicles retain the more upright seating position.
const CABINS=Object.freeze([
 Object.freeze([.28,-.20,.10,1.30,.55,.35,-.55,.60,true]), // sedan
 Object.freeze([.28,-.23,-.05,1.30,.58,.20,-1.20,.40,true]), // hatchback
 Object.freeze([.31,.04,.32,1.64,.66,.38,-1.45,.70,false]), // SUV
 Object.freeze([.31,.04,.43,1.64,.64,.44,-.40,1.00,false]), // pickup
 Object.freeze([.33,.18,.91,1.88,.68,.30,-2.20,1.40,false]), // van
 Object.freeze([.28,-.16,.10,1.33,.55,.41,-.55,.60,true]), // taxi
]);
export const seatDriverCabin=type=>CABINS[type]??null;
export const seatDriverCompact=type=>seatDriverCabin(type)?.[8]===true;
export const seatDriverSpine=Object.freeze({spine:.25,chest:.1375});
export const seatDriverStepDirection=(type,along)=>along<(seatDriverCabin(type)?.[2]??0)?1:-1;
// Render-only asymmetric follow-through when the authored root has moved
// clear of the doorway. The old root motion and handoff timing are intact:
// while seated and once planted again, these offsets are exactly zero.
// Use a smooth pulse to show one lead foot, a small trailing step and
// compensating arms instead of sliding both folded legs together.
const NO_STRIDE=Object.freeze({thigh:0,shin:0,foot:0,upperarm:0,forearm:0});
export function seatDriverStride(exit,direction,side){
 if(!Number.isFinite(exit)||exit<=.56||exit>=1||![-1,1].includes(direction)||!['L','R'].includes(side))return NO_STRIDE;
 const wave=Math.sin(Math.PI*S((exit-.56)/.44)),lead=side===(direction===1?'R':'L');
 return {thigh:(lead?-.38:.16)*direction*wave,shin:(lead?.30:.12)*wave,
  foot:(lead?-.13:-.05)*wave,upperarm:(lead?.12:-.12)*direction*wave,
  forearm:(lead?.06:-.03)*wave};
}

export function seatDriverVisual(type,width,seconds,direction=-1){
 const cabin=seatDriverCabin(type);if(!cabin||!(width>0))return null;
 const [x,y,z]=cabin,p=citySeatPose(seconds),side=width*.5;
 // Move laterally out while still seated; unfold and rise only after the
 // torso has cleared the vehicle. Keep the original handoff beat and lease.
 const rise=S((p.exit-.55)/.45),fold=1-rise;
 // Once out of the doorway, take one small longitudinal step away from the
 // approaching walker, rather than emerging into their occupied position.
 const sidestep=.85*S((p.exit-.46)/.40)*(direction===1?1:-1);
 return {...p,fold,rise,doorVisible:p.door>.02,
  // The step-out raises the feet over the sill before they settle.
  x:x+(side+1.55-x)*p.exit,y:y*fold+.12*Math.sin(Math.PI*rise)+.10*p.stumble*rise,z:z+sidestep,
  pitch:-.1*p.stumble*rise,yaw:.56*rise,roll:-.20*p.stumble*rise};
}


// An accepted occupied curb-seat grant carries a short-lived visual receipt.
// Origin stays at the authored bay even while the leased vehicle drives off.
export const SHARED_SEAT_MS=4000;
export function sharedSeatReceipt(row,bay,self){
 const h=row?.[6];
 if(!bay?.occupied||row?.[0]!==bay.id||!Number.isSafeInteger(row[1])||row[1]<=0||row[1]===self||row[5]!==1||
  !Array.isArray(h)||h.length!==6||!Number.isSafeInteger(h[0])||h[0]<0||!Number.isSafeInteger(h[1])||h[1]<0||h[1]>=SHARED_SEAT_MS||
  ![-1,1].includes(h[2])||!h.slice(3).every(Number.isFinite)||Math.hypot(h[3]-bay.x,h[4]-bay.z)>.02||Math.abs(h[5]-bay.yaw)>.02)return null;
 return {id:bay.id,driver:row[1],at:h[0],age:h[1],direction:h[2],x:h[3],z:h[4],yaw:h[5]};
}
// A slow renderer may have already shown the open-door exit beat when
// the next authoritative snapshot removes its expired cinematic receipt.
// The open-door exit is visible before the mandatory catch-up beat. Judge
// actual exit progress rather than that timing landmark: a naturally rendered
// early step-out is just as eligible.
// Finish that already-seen action once, door closed, only while the exact
// bay/driver remains leased and vacant. Never restart or extend the receipt.
const SHARED_SEAT_FINISH_GRACE_MS=4000;
function finishSharedSeat(previous,lease,now){
 if(!previous||previous.expired||previous.settling||citySeatPose(previous.time).exit<.75||previous.time>=SEAT_HANDOFF_SECONDS||
    !Number.isFinite(previous.arrived)||now<previous.arrived||now-previous.arrived>SHARED_SEAT_MS+SHARED_SEAT_FINISH_GRACE_MS||
    lease?.[0]!==previous.id||lease[1]!==previous.driver||lease[5]!==1||
    (lease[6]&&lease[6][0]!==previous.at))return null;
 return {...previous,time:SEAT_HANDOFF_SECONDS,settling:true};
}
export function sharedSeatFrame(previous,receipt,now,lease){
 if(!Number.isFinite(now))return null;
 if(!receipt)return finishSharedSeat(previous,lease,now);
 const same=previous?.id===receipt.id&&previous.at===receipt.at&&previous.driver===receipt.driver;
 const arrived=same?previous.arrived:now-receipt.age;
 const age=Math.max(receipt.age,now-arrived);
 if(age>=SHARED_SEAT_MS)return (same&&finishSharedSeat(previous,lease,now))||{...receipt,arrived,time:SEAT_HANDOFF_SECONDS,expired:true};
 // Catch up from one actual active receipt; preserve the authored visible
 // beat once if a slow frame would skip it. Late joins don't replay a theft.
 const time=same?advanceCitySeat(previous.time,age/1000-previous.time):Math.min(SEAT_HANDOFF_SECONDS,age/1000);
 return {...receipt,arrived,time};
}
