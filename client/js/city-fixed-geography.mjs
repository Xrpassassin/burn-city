// Fixed public XRPL geometry inputs shared by city renderer and server-side
// invariant audit. These are existing authored coordinates, not new anchors.
export const XRPL_LAKE_PREFERENCE=.35;
export const XRPL_LAUNCHPAD_ANGLE=(6.5/8)*Math.PI*2-Math.PI/2;
export const XRPL_LAUNCHPAD_RADIUS=124;
export const XRPL_LAUNCHPAD_CENTER=Object.freeze({x:Math.cos(XRPL_LAUNCHPAD_ANGLE)*XRPL_LAUNCHPAD_RADIUS,z:Math.sin(XRPL_LAUNCHPAD_ANGLE)*XRPL_LAUNCHPAD_RADIUS});
export const XRPL_SKATEPARK=Object.freeze({x:-106,z:54,yaw:0,hx:24,hz:21});
export const launchpadKeepOutRadius=count=>count?16+count*2:0;
