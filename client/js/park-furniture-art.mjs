// Original neo-classical finish for existing public park seats/lamps only.
// Preserve every placement, collision, route, light sprite and instanced draw.
export const parkFurnitureEnabled=(query,planet)=>planet==null&&(query.get('parkfurniture')===null||query.get('parkfurniture')==='1');
const STONE={foot:0xa99a83,edge:0xc9bda7,shaft:0xbdb3a0,cap:0xc6b69b};
const METAL={base:0x3f4545,bronze:0x8e7352,edge:0xb3986d,shadow:0x444647};
const WOOD=[0x896344,0x956e4c,0x876142,0x9b7552,0x8e6748];
function colored(T,geometry,hex){
 let g=geometry;if(g.index){g=g.toNonIndexed();geometry.dispose();}
 const c=new T.Color(hex),a=new Float32Array(g.attributes.position.count*3);
 for(let i=0;i<a.length;i+=3){a[i]=c.r;a[i+1]=c.g;a[i+2]=c.b;}
 g.setAttribute('color',new T.BufferAttribute(a,3));g.deleteAttribute('uv');g.clearGroups();return g;
}
export function parkBenchParts(T){
 const p=[],box=(w,h,d,x,y,z,c)=>p.push(colored(T,new T.BoxGeometry(w,h,d).translate(x,y,z),c));
 // Existing seat top .50m, back top 1.0m, exact 1.8 × .5m envelope.
 // Stone feet, inset shaft, stepped moulding and weathered timber slats.
 for(const x of [-.71,.71]){
  box(.28,.11,.46,x,.055,0,STONE.foot);
  box(.18,.235,.35,x,.2275,0,STONE.shaft);
  box(.24,.025,.405,x,.3575,0,STONE.edge);
  box(.28,.045,.45,x,.3925,0,STONE.cap);
  // Slender bronze back upright, entirely inside the old backrest depth.
  box(.045,.475,.065,x,.7575,-.22,METAL.base);
 }
 box(1.54,.055,.15,0,.4075,0,METAL.shadow);
 for(let i=0;i<5;i++)box(1.8,.082,.092,0,.459,-.20+i*.10,WOOD[i]);
 for(let i=0;i<4;i++)box(1.8,.105,.062,0,.5525+i*.13,-.22,WOOD[(i+2)%5]);
 return p;
}
// Profile follows the previous 3.4m post; base fits inside the existing
// audited .20m park lamp footprint. Original sprite remains at y=3.5,
// untouched. No second emissive mesh, texture, real light or animate loop.
const LAMP_PROFILE=Object.freeze([
 [0,0,STONE.foot],[.18,0,STONE.foot],[.18,.055,STONE.edge],[.15,.085,STONE.edge],
 [.12,.16,STONE.shaft],[.12,.26,STONE.shaft],[.09,.30,METAL.bronze],
 [.071,.33,METAL.edge],[.065,.36,METAL.base],[.044,2.96,METAL.base],
 [.065,3.02,METAL.bronze],[.10,3.08,METAL.shadow],[.105,3.12,METAL.edge],
 [.075,3.14,0x8c795c],[.075,3.30,0xac9876],[.11,3.34,METAL.bronze],
 [.09,3.385,METAL.edge],[.025,3.40,METAL.shadow],[0,3.40,METAL.shadow]
].map(Object.freeze));
export function parkLanternGeometry(T,low=false){
 const profile=LAMP_PROFILE,n=low?6:8;
 const g=new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),n),a=new Float32Array(g.attributes.position.count*3);
 for(let i=0;i<g.attributes.position.count;i++){
  const tone=new T.Color(profile[i%profile.length][2]),v=Math.floor(i/profile.length)%n;
  const shade=v%2?.93:1;a.set([tone.r*shade,tone.g*shade,tone.b*shade],i*3);
 }
 g.setAttribute('color',new T.BufferAttribute(a,3));g.deleteAttribute('uv');g.clearGroups();return g;
}
export const PARK_BENCH_MATERIAL=Object.freeze({vertexColors:true});
export const PARK_LANTERN_MATERIAL=Object.freeze({vertexColors:true,roughness:.8,metalness:.17});

// Keep the same diffuse Lambert material for the existing single bench
// draw. The city's cobalt diffuse shadows make warm stone and timber
// nearly black even at midday. A bounded local neutral diffuse response
// restores the authored palette on this mesh only, zero at night and
// attenuated by the existing storm uniform. No lamp, light or global grade.
export const parkBenchDaylightMix=(day,storm)=>{
 const d=Math.max(0,Math.min(1,(day-.12)/(.74-.12)));
 return d*d*(3-2*d)*(1-.65*Math.max(0,Math.min(1,storm)))*.72;
};
export function parkBenchMaterial(THREE,U){
 const m=new THREE.MeshLambertMaterial(PARK_BENCH_MATERIAL),grade={value:1};
 m.userData.parkBenchGrade=grade;
 m.customProgramCacheKey=()=>'bc-park-bench-daylight-v1';
 m.onBeforeCompile=shader=>{
  shader.uniforms.bcBenchDay=U.day;shader.uniforms.bcBenchStorm=U.storm;shader.uniforms.bcBenchGrade=grade;
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform float bcBenchDay;\nuniform float bcBenchStorm;\nuniform float bcBenchGrade;')
   .replace('#include <opaque_fragment>',`
    float bcBenchMix=smoothstep(.12,.74,bcBenchDay)*(1.-.65*clamp(bcBenchStorm,0.,1.))*.72*bcBenchGrade;
    vec3 bcBenchN=inverseTransformDirection(normal,viewMatrix);
    float bcBenchLambert=max(0.,dot(bcBenchN,normalize(vec3(.35,.86,-.25))));
    vec3 bcBenchDiffuse=diffuseColor.rgb*(.49+.32*bcBenchLambert)*vec3(1.02,.99,.94);
    outgoingLight=mix(outgoingLight,bcBenchDiffuse,bcBenchMix);
    #include <opaque_fragment>`);
 };
 return m;
}
