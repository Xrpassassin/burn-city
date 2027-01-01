// All movement inputs share the same world-space axis and bounded frame dt.
// Actual collision and target origin live in Mine, not in this control layer.
export const WALK_SPEED=3.0, WALK_FRAME_MAX=.09, STICK_DEAD_ZONE=.13;
export function stickVector(dx,dy,r){
 if(![dx,dy,r].every(Number.isFinite)||r<=0)return [0,0];
 const mag=Math.hypot(dx,dy),a=Math.min(1,mag/r);
 if(a<=STICK_DEAD_ZONE)return [0,0];
 const strength=(a-STICK_DEAD_ZONE)/(1-STICK_DEAD_ZONE);
 return [dx/mag*strength,-dy/mag*strength];
}
export function walkDelta(yaw,side,forward,seconds){
 if(![yaw,side,forward,seconds].every(Number.isFinite)||seconds<=0)return [0,0];
 const mag=Math.hypot(side,forward);if(mag<1e-8)return [0,0];
 const scale=WALK_SPEED*Math.min(WALK_FRAME_MAX,seconds)/Math.max(1,mag);
 return [(Math.sin(yaw)*forward-Math.cos(yaw)*side)*scale,(Math.cos(yaw)*forward+Math.sin(yaw)*side)*scale];
}
// Near-wall lamp attenuation avoids bleaching texture when the actual eye
// moves close to rock. No extra lights, geometry, or change to the ray.
export function lanternIntensity(base,distance){
 return Number.isFinite(distance)&&distance>=0?base*Math.max(.035,Math.min(1,(distance/2.25)**2)):base;
}
// The miner's light follows the real camera; there is no second active
// light or change to the physical ray. Fade the diffuse fill continuously
// through the hub's edges and as the actual (not snapped) eye descends.
export function mineBeamProfile(x,z,depth,distance){
 const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
 const fromHub=Math.max(Math.abs(x),Math.abs(z)), below=Math.max(0,depth-3);
 const hub=(1-smooth((fromHub-2.4)/2.7))*(1-smooth(below/2.25));
 return {ambient:.38+.27*hub,intensity:lanternIntensity(19,distance)};
}
// Browser pointer lock may report a cursor-recenter delta upon activation.
// Ignore that first outlier and bound real per-event motion to avoid a snap.
export function lockedLook(dx,dy,entry=false){
 if(![dx,dy].every(Number.isFinite))return [0,0];
 const mag=Math.hypot(dx,dy);if(entry&&mag>120)return [0,0];
 const scale=.004*Math.min(1,50/Math.max(1,mag));return [-dx*scale,-dy*scale];
}
