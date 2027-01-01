// One-way terminal circulation and pedestrian crossing geometry, in world metres.
export const FORECOURT = Object.freeze({
  entranceZ:-335, joinZ:-509, curbZ:-522, eastX:77, westX:-77,
  crossings:Object.freeze([-42,42]), pickup:Object.freeze([-61,-24,0,24,61]),
  bollards:Object.freeze([-72,-61,-52,-32,-22,-11,11,22,32,52,61,72]),
});
export function terminalTrip(stop) {
  const {entranceZ,joinZ,curbZ,eastX,westX,pickup} = FORECOURT;
  if (!pickup.includes(stop)) throw new RangeError('unknown terminal stop');
  return {stopAt:4, path:[[3,entranceZ],[3,joinZ-2],[eastX,joinZ-2],
    [eastX,curbZ-3],[stop,curbZ-3],[westX,curbZ-3],[westX,joinZ+2],
    [-3,joinZ+2],[-3,entranceZ]]};
}
export function yieldsAtCrossing(car, headingX, walker, laneZ) {
  if (!walker || !Number.isFinite(walker.y) || walker.y > 2.2 ||
      Math.abs(car.z - laneZ) > 1.2 || Math.abs(walker.z - laneZ) > 4.3 || Math.abs(headingX) < .8) return false;
  return FORECOURT.crossings.some(x => {
    const ahead = (x - car.x) * Math.sign(headingX);
    return ahead > 1 && ahead < 8 && Math.abs(walker.x - x) < 2.25;
  });
}

// Paint-only improvement to the existing west car park. Dimensions in metres;
// this describes spaces and circulation marks, not a new road graph, reserved
// inventory, traffic spawn or secured parking facility.
export const AIRPORT_PARKING_LOT = Object.freeze({x:-170,z:-480,w:120,d:60});
export const airportLotPaintEnabled=query=>query.get('airportlot')!=='0';
export function airportLotPaint(){
  const {x,z,w,d}=AIRPORT_PARKING_LOT;
  const rows=[],aisles=[],quads=[];
  // Scene-linear weathered paint: stay below the normal city bright-pass
  // threshold without touching the shared runway material or global bloom.
  const offWhite=[.29,.29,.27],amber=[.31,.22,.06],arrowCol=[.34,.34,.30];
  const quad=(points,color)=>quads.push({points,color});
  const rect=(x0,z0,x1,z1,color)=>quad([[x0,z0],[x1,z0],[x1,z1],[x0,z1]],color);
  const left=x-w/2+9,right=left+36*2.8;
  // Six rows of real-scale perpendicular bays, paired around 7.2m aisles.
  for(let i=0;i<3;i++){
    const a=z-d/2+3+i*18.8,b=a+5.4,c=b+7.2,e=c+5.4;
    rows.push([a,b],[c,e]);aisles.push([b,c]);
    for(const [a0,b0,back] of [[a,b,a],[c,e,e]]){
      for(let j=0;j<=36;j++){const X=left+j*2.8;rect(X-.055,a0,X+.055,b0,offWhite);}
      rect(left,back-.055,right,back+.055,offWhite);
    }
    // Opposing directional hints in each open aisle; all are paint only.
    const Z=(b+c)/2;
    for(const [X,dir,offset] of [[left+22,1,-1.55],[right-22,-1,1.55]]){
      const zz=Z+offset,tip=X+dir*2.1,base=X+dir*.55;
      rect(Math.min(X-dir*1.8,base),zz-.13,Math.max(X-dir*1.8,base),zz+.13,arrowCol);
      quad([[base,zz-.60],[tip,zz-.03],[tip,zz+.03],[base,zz+.60]],arrowCol);
    }
  }
  // A protected-looking walking stripe inside the lot's eastern edge, not a
  // new connection outside the existing paved footprint. Three short marked
  // crossings pass through the open aisles; dark gaps leave clear circulation.
  const walkL=right+1.5,walkR=walkL+2;
  for(const [a,b] of rows){
    rect(walkL-.06,a,walkL+.06,b,amber);
    rect(walkR-.06,a,walkR+.06,b,amber);
  }
  for(const [a,b] of aisles)for(let zz=a+.45;zz+.27<b-.15;zz+=.76)rect(walkL,zz,walkR,zz+.27,offWhite);
  return {rows,aisles,quads,stalls:36*rows.length,walk:[walkL,walkR]};
}

// A compact, metre-scaled asphalt aggregate for the existing west lot.
// No canvas randomness, external art, repeated decals, new geometry or lights.
// The tile is periodic at every octave so repeat wrapping doesn't draw seams.
export const AIRPORT_LOT_SURFACE_SIZE=128, AIRPORT_LOT_SURFACE_METRES=4;
export const airportLotSurfaceEnabled=(query,city)=>city==='xrpl'&&query.get('airportlotsurface')!=='0';
const wrap=(x,n)=>(x%n+n)%n;
function asphaltHash(x,y,n,salt){
  const a=wrap(x,n),b=wrap(y,n);
  let h=Math.imul(a+17,0x9e3779b1)^Math.imul(b+37,0x85ebca77)^Math.imul(salt+1,0xc2b2ae3d);
  h=Math.imul(h^(h>>>16),0x7feb352d);h=Math.imul(h^(h>>>15),0x846ca68b);
  return ((h^(h>>>16))>>>0)/4294967295;
}
function asphaltNoise(x,y,n,salt){
  const ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy;
  const u=fx*fx*(3-2*fx),v=fy*fy*(3-2*fy);
  const a=asphaltHash(ix,iy,n,salt)*(1-u)+asphaltHash(ix+1,iy,n,salt)*u;
  const b=asphaltHash(ix,iy+1,n,salt)*(1-u)+asphaltHash(ix+1,iy+1,n,salt)*u;
  return a*(1-v)+b*v;
}
export function airportLotSurfacePixels(){
  const n=AIRPORT_LOT_SURFACE_SIZE,p=new Uint8Array(n*n*4);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const binder=asphaltNoise(x/32,y/32,4,2);
    const weather=asphaltNoise(x/8,y/8,16,5);
    const aggregate=asphaltNoise(x/2,y/2,64,8);
    const grain=asphaltHash(x,y,n,11);
    // Broad soft binder variations, scattered fine embedded stones and
    // shallow darker aggregate pockets. Tone stays neutral and low-contrast.
    const s=Math.round(Math.max(182,Math.min(255,226+27*(binder-.5)+19*(weather-.5)+24*(aggregate-.5)+25*(grain-.5))));
    const i=(y*n+x)*4;p[i]=p[i+1]=p[i+2]=s;p[i+3]=255;
  }
  return p;
}
// In the real low-tier daylight view, an unmodified StandardMaterial slab
// reads almost navy even at noon. A neutral diffuse-only sky fill keeps
// dark charcoal aggregate visible in daylight; night is exactly ungraded.
// The same bounded blend drives shader and CPU contract tests.
export function airportLotDaylightMix(day,storm){
  const d=Math.max(0,Math.min(1,(day-.12)/(.9-.12)));
  return d*d*(3-2*d)*(1-.65*Math.max(0,Math.min(1,storm)))*.67;
}
export function airportLotSurfaceMaterial(THREE,enabled,{low=false,U=null}={}){
  const m=new THREE.MeshStandardMaterial({color:enabled?0x424349:0x3a3b40,roughness:.95});
  if(enabled){
    const n=AIRPORT_LOT_SURFACE_SIZE;
    const t=new THREE.DataTexture(airportLotSurfacePixels(),n,n,THREE.RGBAFormat);
    t.name='airport-west-lot-asphalt-aggregate';
    t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;
    t.repeat.set(AIRPORT_PARKING_LOT.w/AIRPORT_LOT_SURFACE_METRES,AIRPORT_PARKING_LOT.d/AIRPORT_LOT_SURFACE_METRES);
    t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;
    t.generateMipmaps=true;t.anisotropy=low?1:4;t.needsUpdate=true;
    m.map=t;
    if(U?.day&&U?.storm){
      m.customProgramCacheKey=()=> 'bc-airport-lot-daylight-v1';
      m.onBeforeCompile=shader=>{
        shader.uniforms.bcLotDay=U.day;shader.uniforms.bcLotStorm=U.storm;
        shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform float bcLotDay;\nuniform float bcLotStorm;')
          .replace('#include <opaque_fragment>',`
          float lotMix=smoothstep(.12,.9,bcLotDay)*(1.-.65*clamp(bcLotStorm,0.,1.))*.67;
          // Restrain the neutral diffuse albedo; no emissive contribution.
          outgoingLight=mix(outgoingLight,diffuseColor.rgb*.52,lotMix);
          #include <opaque_fragment>`);
      };
    }
  }
  return m;
}

// Preserve the straight 12m airport access road, but use the city's exact
// canonical asphalt/paint/weather shader. This is material-only: it neither
// adds a graph edge nor expands the permitted vehicle driving area.
export const airportAccessSurfaceEnabled=(query,city)=>city==='xrpl'&&query.get('airportaccesssurface')!=='0';
export function airportAccessFragment(source){
  if(typeof source!=='string')return null;
  const edits=[
    ['e=a-2.5,lit=', 'e=a-6.0,lit='],
    ['abs(a-2.24),.06','abs(a-5.74),.06'],
  ];
  // Fail closed if the canonical road shader changes: don't silently render
  // the airport with displaced lane marks or the wrong surface width.
  if(edits.some(([from])=>source.split(from).length!==2)||
      !source.includes('a-1.25')||!source.includes('float cl=step(abs(a-.13),.055)'))return null;
  let result=source;
  for(const [from,to] of edits)result=result.replace(from,to);
  // Airport pickups use lanes +/-3m. This also shifts the optional oil
  // and wet tyre-rut shader cues when those layers are enabled.
  return result.replaceAll('a-1.25','a-3.0');
}
export function applyAirportAccessSurface(THREE,mesh,cityMaterial,{length=180,width=12,repeat=8}={}){
  if(length!==180||width!==12||repeat!==8||
      !cityMaterial?.isShaderMaterial||!cityMaterial.vertexShader?.includes('attribute vec4 aj;'))return false;
  const fragment=airportAccessFragment(cityMaterial.fragmentShader);
  const geo=mesh?.geometry,uv=geo?.attributes?.uv,pos=geo?.attributes?.position;
  if(!fragment||!uv||uv.count!==4||pos?.count!==4||!cityMaterial.uniforms?.day||!cityMaterial.uniforms?.wet)return false;
  const material=cityMaterial.clone();
  material.fragmentShader=fragment;
  // THREE's clone copies uniform values. Share the canonical uniform wrappers
  // instead so this strip follows the exact same time, day, weather and fog.
  material.uniforms={...cityMaterial.uniforms};
  // Only the clone receives the pre-existing airport flat-layer flags.
  material.side=mesh.material.side;
  material.transparent=mesh.material.transparent;
  material.depthWrite=mesh.material.depthWrite;
  material.polygonOffset=false;
  for(let i=0;i<uv.count;i++)uv.setXY(i,(uv.getX(i)-.5)*width,uv.getY(i)*repeat);
  uv.needsUpdate=true;
  geo.setAttribute('aj',new THREE.Float32BufferAttribute(new Float32Array(pos.count*4),4));
  const old=mesh.material;mesh.material=material;old.dispose();
  return true;
}
