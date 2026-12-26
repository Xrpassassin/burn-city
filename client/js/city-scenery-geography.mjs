// Authored pre-Estate scenery geography. Renderer uses these same positions,
// random scatter radius and collision footprints. No random calls here.
export const PARK_SCATTER_RADIUS=20;
export const PARK_TREE_COLLIDER=.4;
export const MONORAIL_PYLON_COLLIDER=.7;
export function districtParkCenters(core,by,ring){
 const active=core.filter(name=>by(name)),centers=active.map(name=>{
  const a=by(name).ang+Math.PI/active.length;
  return {x:Math.cos(a)*ring,y:0,z:Math.sin(a)*ring};
 });
 for(let i=0;i<6;i++){const a=i/6*6.283+.3;centers.push({x:Math.cos(a)*103,y:0,z:Math.sin(a)*103});}
 return centers;
}
export function monorailWaypoints(){
 return Array.from({length:64},(_,i)=>{const a=i/64*6.283;return{x:Math.cos(a)*96,y:26+Math.sin(a*3)*3,z:Math.sin(a)*96};});
}
// A cubic Hermite segment equals a cubic Bézier through b, b+t1/3,
// c-t2/3, c. The nonnegative Bernstein coefficients sum to 1 throughout
// w∈[0,1], so the projected radius cannot exceed the largest control
// point's projected norm. Use the exact closed, centripetal Catmull-Rom
// tangent construction of the bundled Three.js  (MIT).
export function closedCurveRadialBound(points){
 if(!Array.isArray(points)||points.length<4||points.some(p=>!p||![p.x,p.y,p.z].every(Number.isFinite)))return null;
 const n=points.length,sq=(a,b)=>(a.x-b.x)**2+(a.y-b.y)**2+(a.z-b.z)**2;
 let max=0;
 for(let i=0;i<n;i++){
  const a=points[(i+n-1)%n],b=points[i],c=points[(i+1)%n],d=points[(i+2)%n];
  let s=Math.pow(sq(a,b),.25),u=Math.pow(sq(b,c),.25),v=Math.pow(sq(c,d),.25);if(u<1e-4)u=1;if(s<1e-4)s=u;if(v<1e-4)v=u;
  const tangent=(key)=>[((b[key]-a[key])/s-(c[key]-a[key])/(s+u)+(c[key]-b[key])/u)*u,((c[key]-b[key])/u-(d[key]-b[key])/(u+v)+(d[key]-c[key])/v)*u];
  const [bx,cx]=tangent('x'),[bz,cz]=tangent('z');
  max=Math.max(max,Math.hypot(b.x,b.z),Math.hypot(c.x,c.z),Math.hypot(b.x+bx/3,b.z+bz/3),Math.hypot(c.x-cx/3,c.z-cz/3));
 }
 return Number.isFinite(max)?max:null;
}
const EPS=1e-6;
// Contain every possible physical pre-Estate tree/pylon circle, independent
// of renderer RNG, density, road-clearance retries and chosen pylon positions.
// Highway adds 22m if the *actual* collider center is near the hub, else 8m.
// An envelope center can be outside that gate while an enclosed center is
// inside: add the missing 14m conservatively. This can reject a valid layout,
// but cannot certify one through a possible obstruction.
export function preEstateSceneryEnvelopes({core,by,ring,hub}){
 if(!hub?.pos||![hub.pos.x,hub.pos.z,hub.distR,ring].every(Number.isFinite)||hub.distR<=0)return null;
 const curve=closedCurveRadialBound(monorailWaypoints());if(curve==null)return null;
 const parks=districtParkCenters(core,by,ring),raw=parks.map(({x,z})=>({kind:'park',x,z,r:PARK_SCATTER_RADIUS+PARK_TREE_COLLIDER+EPS})).concat({kind:'monorail',x:0,z:0,r:curve+MONORAIL_PYLON_COLLIDER+EPS});
 if(raw.some(c=>![c.x,c.z,c.r].every(Number.isFinite)))return null;
 return raw.map(c=>{
  const d=Math.hypot(c.x-hub.pos.x,c.z-hub.pos.z),th=hub.distR*2.2;
  return {...c,searchR:c.r+(d>=th&&d-c.r<th+EPS?14:0)};
 });
}
