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

// A waypoint is a straight-line location cue, never a route or movement command.
export function arcadeGuideReadout(at,p){
  if(!at||!p||![at.x,at.z,p.x,p.z].every(Number.isFinite))return null;
  const dx=at.x-p.x,dz=at.z-p.z,distance=Math.hypot(dx,dz);
  return {distance:Math.round(distance),bearing:['N','NE','E','SE','S','SW','W','NW'][Math.round((Math.atan2(dx,-dz)+2*Math.PI)/(Math.PI/4))%8]};
}
export function drawArcadeGuide(ctx,scale,width,at){
  if(!at||![scale,width,at.x,at.z].every(Number.isFinite)||scale<=0||width<26)return;
  const x=at.x*scale,z=at.z*scale,r=Math.hypot(x,z),k=r>width/2-12?(width/2-12)/r:1;
  ctx.save();ctx.translate(x*k,z*k);
  // Violet silhouette stays distinguishable even when the player's white arrow
  // covers the center as they approach the cabinet. Round-map edge is preserved.
  ctx.beginPath();ctx.moveTo(0,-10);ctx.lineTo(10,0);ctx.lineTo(0,10);ctx.lineTo(-10,0);ctx.closePath();
  ctx.fillStyle='#c67dff';ctx.fill();ctx.strokeStyle='#f0d2ff';ctx.lineWidth=1.5;ctx.stroke();
  ctx.fillStyle='#24123e';ctx.fillRect(-2,-2,4,4);ctx.restore();
}
