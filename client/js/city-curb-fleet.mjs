// Stable in-game curb fleet identities shared with the room server; never derives ownership
// from a traffic slot. Local background traffic intentionally remains scenery.
import { LOANERS } from './city-loaner-core.mjs';
// Checked against the full render's colliders, road margins, dry ground, and door path.
// These IDs are permanent for a room. Append future authored bays rather than reordering.
const bays=[
  [-1.28, 43.83, -1.6],
  [72, 3.85, -1.571],
  [3.85, 72, 0],
  [-65.7, -4.48, 3.074],
  [6.18, -65.56, 1.477],
  [111, 3.85, -1.571],
  [81.21, 75.77, 0.785],
  [3.85, 111, 0],
  [-75.77, 81.21, -0.785],
  [-111, 3.85, -1.571],
  [-81.21, -75.77, -2.356],
  [-3.85, -111, 3.142],
  [75.77, -81.21, 2.356],
  [153.65, -2.13, -0.099],
  [111.27, 110.29, -0.823],
  [-2.25, 158.47, -1.436],
  [-110.08, 110.21, -2.361],
  [-158.25, 8.01, 2.696],
  [-111.48, -109.83, 2.293],
  [-1.28, -152.47, 1.514],
  [110.79, -107.75, 0.89],
  [217.48, 10.85, -0.25],
  [150.92, 151.62, -0.798],
  [-1.13, 211.29, -1.602],
  [-151.5, 153, -2.33],
  [-214.28, -0.74, 3.123],
  [-149.09, -153.72, 2.273],
  [-0.71, -212.9, -1.552],
  [152.76, -154.75, 0.819]
];
export const CITY_CURB_FLEET = Object.freeze(bays.map(([x,z,yaw], i)=>{
  const spec=LOANERS.find(s=>s.type===(i*5)%6);
  return Object.freeze({ id:'curb-'+i, x,z,yaw, type:spec.type,max:spec.max, occupied:i%3!==1 });
}));
export function nearCityVehicle(p, v) {
  if(!p || ![p.x,p.y,p.z].every(Number.isFinite) || Math.abs(p.y)>.6) return false;
  const dx=p.x-v.x,dz=p.z-v.z;
  const lateral=dx*Math.cos(v.yaw)-dz*Math.sin(v.yaw);
  const along=dx*Math.sin(v.yaw)+dz*Math.cos(v.yaw);
  return lateral>1.02&&lateral<3.25&&Math.abs(along)<1.7;
}
