// The existing cabinet is static. Its forward side is +z in model space.
// A small approach circle stays clear of its existing collision body.
export const ARCADE_OFFSET=1.5;
export const ARCADE_USE_RADIUS=.4;
export function arcadeApproach(cabinet){
  if(!cabinet||![cabinet.x,cabinet.z,cabinet.yaw].every(Number.isFinite))return null;
  return {x:cabinet.x+Math.sin(cabinet.yaw)*ARCADE_OFFSET,z:cabinet.z+Math.cos(cabinet.yaw)*ARCADE_OFFSET};
}
export function arcadeDistance(at,p){
  if(!at||!p||![p.x,p.y,p.z].every(Number.isFinite)||Math.abs(p.y)>.15)return Infinity;
  return Math.hypot(at.x-p.x,at.z-p.z);
}
export function arcadeCanOffer(state){
  return !!state&&state.ready===true&&state.scene==='xrpl'&&state.mode==='explore'&&state.grounded===true&&state.passive===true&&!state.blocked;
}
