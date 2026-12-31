// One input owner, one movement step per deadline, never replay missed time.
export const MOVE_HOLD_DELAY=320, MOVE_HOLD_REPEAT=180;
export function createMoveHold(){
 let active=null;
 function stop(id){if(!active||id!==undefined&&active.id!==id)return false;active=null;return true;}
 function begin(id,now,step){
  if(active||!Number.isInteger(id)||!Number.isFinite(now)||typeof step!=='function')return false;
  active={id,next:now+MOVE_HOLD_DELAY,step};
  if(!step(now))stop(id);
  return true;
 }
 function advance(now){
  const hold=active;
  if(!hold||!Number.isFinite(now)||now<hold.next)return false;
  hold.next=now+MOVE_HOLD_REPEAT;
  if(!hold.step(now))stop(hold.id);
  return true;
 }
 return Object.freeze({begin,advance,stop,get active(){return active!==null;}});
}
