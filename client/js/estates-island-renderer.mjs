import {estatesRoadArtProfile,installEstatesRoadArt} from './estates-road-art.mjs';
import {pocketCourtyardMaterial} from './street-prop-art.mjs';
import {disposeEstateSurfaceMaterial} from './estates-material-fidelity.mjs';
import {estateFreeStyle} from './estate-free-style-options.mjs';
import { renderEstateHouses } from './estates-house-design.mjs';
import {createEstateNeighborhoodDecor} from './estates-neighborhood-renderer.mjs';
import { createEstateTycoonDecor } from './estates-tycoon-decor.mjs';
import { createEstateLotDressing } from './estates-lot-dressing.mjs';
import { createEstateOwnerMarkers } from './estates-owner-markers.mjs';
import { isPublicEstateOwner,estateOwnerTag } from './estates-owner-tag.mjs';
import { setEstateHouseNight } from './estates-house-design.mjs';
import { estatesLowGraphics } from './estates-kit-models.mjs';
import { loadEstateUpgradeModels } from './estates-upgrade-models.mjs';
// Optional Three.js renderer adapter for buildEstatesIslandScene().
// Pass the same THREE namespace already used by the host experience; no new CDN or bundle dependency.
const PALETTE = {
  grass:0x526d3b, asphalt:0x292b2b, stone:0x9b9588, 'weathered-concrete':0x77766e,
  'steel-concrete':0x525d61, timber:0x765034, 'lake-water':0x164f70, 'rock-and-reeds':0x77765b,
  'lot-boundary':0xe5b45d, 'interaction-volume':0x34d7ff, pine:0x31563a, deciduous:0x4d7544,
  trailer:0x8e8a80, apartment:0xc2b5a1, starter:0xb59a76, family:0x9e8466, mansion:0xd1c3a2, plaza:0x8e9b9a
};
function assertThree(THREE) {
  for (const name of ['Group','Mesh','MeshStandardMaterial','BoxGeometry','CylinderGeometry','ConeGeometry','CircleGeometry','RingGeometry','EdgesGeometry','LineBasicMaterial','LineSegments']) {
    if (!THREE || typeof THREE[name] !== 'function') throw new TypeError('Three.js constructor required: '+name);
  }
}
function material(THREE,color,options={}) {
  return new THREE.MeshStandardMaterial({color,roughness:options.roughness??0.86,metalness:options.metalness??0,transparent:options.transparent??false,opacity:options.opacity??1,side:THREE.DoubleSide});
}
// Lot borders are a flat, lit ground frame, not GL lines. The old
// EdgesGeometry box drew two 1-px unlit rectangles (.12 m apart) plus posts in
// full-bright orange; without MSAA (the composer targets have none) those
// pixel-thin lines doubled up and crawled whenever the camera moved
// (Dec 2, 2026, Derrik: "a bunch of lines moving"). The frame is four 0.32 m
// strips. Seen from afar or at a grazing angle a strip would shrink below a
// pixel and break into crawling dashes, so the vertex shader measures each
// strip's on-screen thickness (across its own screen direction) and, below BORDER_MIN_PX, widens it inward and fades
// it by the same ratio (same brightness per metre, a continuous steady band).
// Lit (a soft emissive keeps it readable at night without the full-bright
// glow), 3 cm over the grass with a polygon offset, under the roads (top
// 0.16). One shared program for every lot.
const BORDER_W=.32, BORDER_Y=.03, BORDER_MIN_PX=1.8, BORDER_MAX_WIDEN=10;
// Shared by every lot's program (exported for tests / tuning).
export const estateLotBorderUniforms={uBorderVp:{value:{x:1280,y:800,isVector2:true}},uBorderW:{value:BORDER_W},uBorderMinPx:{value:BORDER_MIN_PX}};
const borderViewport=estateLotBorderUniforms.uBorderVp;
function borderShader(shader){
  Object.assign(shader.uniforms,estateLotBorderUniforms);
  shader.vertexShader='uniform vec2 uBorderVp;\nuniform float uBorderW;\nuniform float uBorderMinPx;\nattribute vec3 aBorder;\nvarying float vBorderA;\n'+
    shader.vertexShader.replace('#include <begin_vertex>',[
      '#include <begin_vertex>',
      '{ vec3 bcAcross=vec3(aBorder.x,0.0,aBorder.y);',
      '  vec4 bcA=projectionMatrix*modelViewMatrix*vec4(position,1.0);',
      '  vec4 bcB=projectionMatrix*modelViewMatrix*vec4(position+bcAcross*uBorderW,1.0);',
      '  vec4 bcC=projectionMatrix*modelViewMatrix*vec4(position+vec3(-aBorder.y,0.0,aBorder.x),1.0);',
      '  vec2 bcS=bcA.xy/max(bcA.w,1e-3);',
      '  vec2 bcPx=(bcB.xy/max(bcB.w,1e-3)-bcS)*0.5*uBorderVp;',
      '  vec2 bcAl=(bcC.xy/max(bcC.w,1e-3)-bcS)*uBorderVp;',
      // on-screen thickness = across-vector component perpendicular to the strip's own screen direction
      '  float bcT=abs(bcPx.x*bcAl.y-bcPx.y*bcAl.x)/max(length(bcAl),1e-6);',
      '  float bcK=clamp(uBorderMinPx/max(bcT,1e-3),1.0,'+BORDER_MAX_WIDEN.toFixed(1)+');',
      '  transformed+=bcAcross*uBorderW*(bcK-1.0)*aBorder.z;',
      '  vBorderA=1.0/bcK; }'].join('\n'));
  shader.fragmentShader='varying float vBorderA;\n'+shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.a*=vBorderA;');
}
const borderSize={x:0,y:0,set(x,y){this.x=x;this.y=y;return this;},floor(){this.x=Math.floor(this.x);this.y=Math.floor(this.y);return this;}};
function borderBeforeRender(renderer){
  const target=renderer.getRenderTarget?.(),vp=borderViewport.value;
  if(target?.width>0&&target?.height>0){vp.x=target.width;vp.y=target.height;return;}
  const size=renderer.getDrawingBufferSize?.(borderSize);
  if(size?.x>0&&size?.y>0){vp.x=size.x;vp.y=size.y;}
}
// Four strips (north/south run along X, east/west along Z), each its own quad
// so a strip's fade follows its own on-screen width. Corners overlap; at full
// opacity that is invisible, at a distance it is a faint dot.
export function estateLotBorderGeometryData(w,dep,width=BORDER_W){
  const ox=w/2,oz=dep/2,pos=[],border=[],idx=[];
  const quad=(x0,z0,x1,z1,ax,az,inner)=>{
    // outer edge (x0,z0)-(x1,z1); inner edge offset by width along (ax,az)
    const b=pos.length/3;
    const ix0=x0+ax*width,iz0=z0+az*width,ix1=x1+ax*width,iz1=z1+az*width;
    pos.push(x0,0,z0, x1,0,z1, ix1,0,iz1, ix0,0,iz0);
    border.push(ax,az,0, ax,az,0, ax,az,1, ax,az,1);
    // keep +Y facing for either winding of the outer edge
    const cross=(x1-x0)*(iz0-z0)-(z1-z0)*(ix0-x0);
    if(cross<0)idx.push(b,b+1,b+2, b,b+2,b+3); else idx.push(b,b+2,b+1, b,b+3,b+2);
  };
  quad(-ox,-oz, ox,-oz, 0,1);   // north strip, inward +Z
  quad(-ox, oz, ox, oz, 0,-1);  // south strip, inward -Z
  quad(-ox,-oz,-ox, oz, 1,0);   // west strip, inward +X
  quad( ox,-oz, ox, oz,-1,0);   // east strip, inward -X
  return {pos,border,idx};
}
function lotBorder(THREE,w,dep){
  if(typeof THREE.BufferGeometry!=='function'||typeof THREE.Float32BufferAttribute!=='function')
    return new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w,.12,dep)),new THREE.LineBasicMaterial({color:PALETTE['lot-boundary']}));
  const {pos,border,idx}=estateLotBorderGeometryData(w,dep);
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('normal',new THREE.Float32BufferAttribute(pos.map((_,k)=>k%3===1?1:0),3));
  g.setAttribute('aBorder',new THREE.Float32BufferAttribute(border,3));
  g.setIndex(idx);g.computeBoundingSphere?.();
  const m=new THREE.MeshStandardMaterial({color:PALETTE['lot-boundary'],roughness:.8,metalness:0,emissive:PALETTE['lot-boundary'],emissiveIntensity:.35,
    transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
  m.onBeforeCompile=borderShader;m.customProgramCacheKey=()=>'estates-lot-border-v2';
  const mesh=new THREE.Mesh(g,m);mesh.userData.lotBorder=true;mesh.onBeforeRender=borderBeforeRender;
  return mesh;
}
function place(mesh,p) { mesh.position.set(p.x,p.y,p.z); return mesh; }
function box(THREE,parent,id,p,w,h,d,color,options={}) {
  const mesh=new THREE.Mesh(new THREE.BoxGeometry(Math.max(.05,w),Math.max(.05,h),Math.max(.05,d)),material(THREE,color,options));
  mesh.name=id; place(mesh,p); parent.add(mesh); return mesh;
}
function ring(THREE,parent,id,p,inner,outer,color) {
  const mesh=new THREE.Mesh(new THREE.RingGeometry(inner,outer,96),material(THREE,color));
  mesh.name=id; place(mesh,p); mesh.rotation.x=-Math.PI/2; parent.add(mesh); return mesh;
}
// The existing public lookout, not a future transit entrance. Keep the
// deck's exact top and entire original horizontal rail collider footprint.
// A single static vertex-colored mesh has no added world/physics state.
export function estatesOverlookTerraceEnabled(query){return query.get('estateoverlook')!=='0';}
export function estatesOverlookTerracePlan(item){
  const {position:p,dimensions:d}=item,w=d.width,l=d.depth,top=p.y+.1+d.height/2;
  if(item.id!=='lake-overlook'||w!==9||l!==6||d.height!==.25)throw new TypeError('Existing lake overlook footprint only');
  const parts=[],put=(role,x,y,z,sx,sy,sz,color)=>parts.push({role,x,y,z,sx,sy,sz,color});
  // Slate-tinted seams sit below the warm limestone surface. Neither an
  // extra step nor a new walkable surface is registered.
  const grout=0x726e64,edge=0xbbad91,base=0x9c927d,rail=0x59554b,baseH=d.height-.025;
  put('deck-base',0,top-d.height+baseH/2,0,w,baseH,l,base);
  put('joint-bed',0,top-.025,0,w,.012,l,grout);
  const border=.24,insideW=w-2*border,insideL=l-2*border,gap=.012;
  put('coping',0,top-.0125,-l/2+border/2,w,.025,border,edge);
  put('coping',0,top-.0125,l/2-border/2,w,.025,border,edge);
  for(const side of [-1,1])put('coping',side*(w/2-border/2),top-.0125,0,border,.025,insideL,edge);
  const palette=[0xb9ae97,0xc1b29b,0xc9bba3,0xb6ab99,0xc4b8a1,0xb5a88e,0xcbbea5],rows=7,step=insideL/rows;
  for(let j=0;j<rows;j++){
    const z=-insideL/2+(j+.5)*step;let x=-insideW/2,i=0;
    // Aligned staggered ashlar joints, alternating smaller end pieces.
    while(x<insideW/2-1e-6){
      const len=Math.min(j%2&&i===0?.64:(i+j)%3===0?1.08:1.30,insideW/2-x);
      const col=palette[(i*3+j*5)%palette.length];
      put('paver',x+len/2,top-.0125,z,Math.max(.035,len-gap),.025,step-gap,col);x+=len;i++;
    }
  }
  // Existing side collider x=±4.35, width .18, full depth6. Front
  // collider z=2.88, thickness .18, width9. Rail members align inside
  // these footprints, leaving the entire north entrance unchanged.
  const yTop=top+1.05,postBase=top+.11,postH=.83;
  for(const side of [-1,1]){
    const x=side*(w/2-.15);
    put('rail-plinth',x,top+.055,-.09,.18,.11,l-.18,edge);
    put('handrail',x,yTop-.045,-.09,.145,.09,l-.18,rail);
    put('lower-rail',x,postBase+.045,-.09,.10,.07,l-.18,rail);
    for(let i=0;i<13;i++)put('baluster',x,postBase+postH/2,-2.67+i*5.36/12,.082,postH,.082,rail);
    put('stone-post',x,top+.48,-l/2+.09,.18,.96,.18,edge);
    put('stone-cap',x,yTop-.055,-l/2+.09,.18,.11,.18,0xc4b69a);
  }
  const front=l/2-.12;
  put('rail-plinth',0,top+.055,front,w,.11,.18,edge);
  put('handrail',0,yTop-.045,front,w,.09,.145,rail);
  put('lower-rail',0,postBase+.045,front,w,.07,.10,rail);
  for(let i=0;i<19;i++)put('baluster',-3.95+i*7.9/18,postBase+postH/2,front,.082,postH,.082,rail);
  for(const side of [-1,0,1]){
    put('stone-post',side*(w/2-.15),top+.48,front,.18,.96,.18,edge);
    put('stone-cap',side*(w/2-.15),yTop-.055,front,.18,.11,.18,0xc4b69a);
  }
  return {parts,top};
}
export const ESTATES_OVERLOOK_DAYLIGHT_GRADE=.62;
export function makeEstatesOverlookTerrace(THREE,item,lighting=globalThis.__city?.U){
  const {parts}=estatesOverlookTerracePlan(item),pos=[],normal=[],colors=[],idx=[];
  for(const p of parts){
    const g=new THREE.BoxGeometry(p.sx,p.sy,p.sz);g.translate(p.x,p.y-item.position.y,p.z);
    const a=g.attributes.position,n=g.attributes.normal,base=pos.length/3,c=new THREE.Color(p.color);
    for(let i=0;i<a.count;i++){
      pos.push(a.getX(i),a.getY(i),a.getZ(i));normal.push(n.getX(i),n.getY(i),n.getZ(i));
      const ny=n.getY(i),shade=ny>.5?1:ny<-.5?.68:p.role==='paver'?.87:.88;
      colors.push(c.r*shade,c.g*shade,c.b*shade);
    }
    for(const k of g.index.array)idx.push(k+base);g.dispose();
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(normal,3));g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.setIndex(idx);
  g.computeBoundingBox();g.computeBoundingSphere();
  // The already-reviewed city matte surface grade uses actual shared day
  // and storm uniforms; no extra light, emissive, texture or global change.
  // At night the grade is exactly zero and storm attenuation is unchanged.
  const mat=lighting?.day&&lighting?.storm?pocketCourtyardMaterial(THREE,lighting):new THREE.MeshStandardMaterial({vertexColors:true,roughness:.86,metalness:.04});
  mat.roughness=.86;mat.metalness=.04;mat.envMapIntensity=1;
  if(mat.userData.pocketCourtGrade)mat.userData.pocketCourtGrade.value=ESTATES_OVERLOOK_DAYLIGHT_GRADE;
  const mesh=new THREE.Mesh(g,mat);
  mesh.name=item.id+'-terrace';place(mesh,item.position);return mesh;
}
// Original public visitor pavilion. The unchanged authored central
// counter is the collision footprint; no doorway or new route implied.
// Existing roof/sign envelope remains exact, with a single merged mesh.
export function estatesKioskPavilionEnabled(query=new URLSearchParams(globalThis.location?.search||'')){return query.get('estatekiosk')!=='0';}
const KIOSK_LETTERS={
 E:['11111','10000','10000','11110','10000','10000','11111'],
 S:['01111','10000','10000','01110','00001','00001','11110'],
 T:['11111','00100','00100','00100','00100','00100','00100'],
 A:['01110','10001','10001','11111','10001','10001','10001']
};
export function makeEstatesWelcomePavilion(THREE,item){
 const d=item.dimensions;
 if(item.id!=='welcome-kiosk'||item.style!=='kiosk'||d.width!==4.2||d.depth!==2.8||d.height!==2.8)throw new Error('unexpected public pavilion dimensions');
 const pos=[],normal=[],colors=[],idx=[];
 const append=(g,hex,fluted=false)=>{
  const a=g.attributes.position,n=g.attributes.normal,base=pos.length/3,c=new THREE.Color(hex);
  for(let i=0;i<a.count;i++){
   const x=a.getX(i),y=a.getY(i),z=a.getZ(i),ny=n.getY(i),shade=ny>.5?1:ny<-.5?.69:.91;
   const flute=fluted?.92+.08*Math.abs(Math.cos(Math.atan2(n.getZ(i),n.getX(i))*4)):1;
   pos.push(x,y,z);normal.push(n.getX(i),ny,n.getZ(i));colors.push(c.r*shade*flute,c.g*shade*flute,c.b*shade*flute);
  }
  for(const k of g.index.array)idx.push(base+k);g.dispose();
 };
 const slab=(x,y,z,w,h,l,hex)=>append(new THREE.BoxGeometry(w,h,l).translate(x,y,z),hex);
 const warm=0xe8cfa6,stone=0xc29d70,edge=0xf5dfba,bronze=0x80613f,teal=0x213833;
 // Counter remains solid in the exact current 4.2 x 2.8 collision rectangle.
 slab(0,.065,0,4.2,.13,2.8,stone);
 slab(0,.255,0,4.06,.25,2.66,warm);
 for(const side of [-1,1])for(const x of [-1.28,0,1.28])slab(x,.26,side*1.326,1.13,.17,.018,0x977549);
 slab(0,.405,0,4.12,.05,2.72,bronze);
 slab(0,.55,0,4.2,.24,2.8,edge);
 // Four fitted classical tapered columns under original roof.
 const profile=[[.155,.665],[.155,.72],[.128,.755],[.108,.82],[.095,2.55],[.12,2.61],[.145,2.67],[.145,2.72]];
 for(const x of [-1.9,1.9])for(const z of [-1.2,1.2]){
  slab(x,.715,z,.31,.10,.31,stone);
  append(new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r,y)),8).translate(x,0,z),warm,true);
  slab(x,2.715,z,.32,.07,.32,edge);
 }
 // Same overall roof 4.85 x 3.45 x .28 at y=2.8, same sign
 // 3.024 x .55 x .16 at y=3.12 z=-1.2, no expanded structure.
 slab(0,2.69,0,4.60,.06,3.20,stone);
 slab(0,2.78,0,4.85,.12,3.45,edge);
 slab(0,2.875,0,4.72,.07,3.30,bronze);
 slab(0,2.925,0,4.60,.03,3.20,teal);
 slab(0,3.12,-1.2,3.024,.55,.156,bronze);
 for(const side of [-1,1]){
  slab(0,3.12,-1.2+side*.074,2.94,.47,.008,teal);
  // Original small, readable lettering from geometric glyphs; two flat
  // faces, no font/texture asset or extra mesh draw.
  const text='ESTATES',cell=.052,total=(text.length*6-1)*cell;
  for(let c=0;c<text.length;c++)for(let j=0;j<7;j++)for(let k=0;k<5;k++)if(KIOSK_LETTERS[text[c]][j][k]==='1'){
   const x=side*(-total/2+(c*6+k+.5)*cell),y=3.12+(3-j)*cell,z=-1.2+side*.0795;
   const g=new THREE.PlaneGeometry(cell*.94,cell*.94);if(side<0)g.rotateY(Math.PI);g.translate(x,y,z);append(g,0xfff0d5);
  }
 }
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(normal,3));g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.setIndex(idx);g.computeBoundingBox();g.computeBoundingSphere();
 const mat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.86,metalness:.04,envMapIntensity:1});
 const mesh=new THREE.Mesh(g,mat);mesh.name='welcome-kiosk-pavilion';
 // Already merged: do not allow startup material-key batching to absorb it
 // into the identically keyed overlook mesh and inherit its local grade.
 mesh.userData.noBatch=1;place(mesh,item.position);return mesh;
}
function addLandmark(THREE,parent,item) {
  const {x,y,z}=item.position,d=item.dimensions,style=item.style;
  const made=[];
  if(style==='kiosk'||style==='market') {
    if(item.id==='welcome-kiosk'&&d.width===4.2&&d.depth===2.8&&d.height===2.8&&typeof THREE.BufferGeometry==='function'&&typeof THREE.LatheGeometry==='function'&&typeof THREE.PlaneGeometry==='function'&&estatesKioskPavilionEnabled()){const pavilion=makeEstatesWelcomePavilion(THREE,item);parent.add(pavilion);return [pavilion];}
    made.push(box(THREE,parent,item.id+'-counter',{x,y:y+.55,z},d.width,.25,d.depth,0x755238));
    const postColor=style==='kiosk'?0x354750:0x4d4030;
    for(const sx of [-1,1]) for(const sz of [-1,1]) made.push(box(THREE,parent,item.id+'-post-'+sx+'-'+sz,{x:x+sx*(d.width/2-.2),y:y+d.height/2,z:z+sz*(d.depth/2-.2)},.22,d.height,.22,postColor));
    made.push(box(THREE,parent,item.id+'-roof',{x,y:y+d.height,z},d.width+.65,.28,d.depth+.65,style==='kiosk'?0x2a7d8b:0x9b6a32));
    if(style==='kiosk') made.push(box(THREE,parent,item.id+'-sign',{x,y:y+d.height+.32,z:z-d.depth/2+.2},d.width*.72,.55,.16,0x29dfff));
    if(style==='market') for(let i=-1;i<=1;i++) made.push(box(THREE,parent,item.id+'-stall-'+i,{x:x+i*d.width*.23,y:y+1.05,z},.12,.9,d.depth*.65,0xc98a48));
  } else if(style==='plaza') {
    const slab=new THREE.Mesh(new THREE.CircleGeometry(Math.min(d.width,d.depth)/2,48),material(THREE,0x8e9b9a));
    slab.name=item.id+'-paving';place(slab,{x,y:y+.03,z});slab.rotation.x=-Math.PI/2;parent.add(slab);made.push(slab);
    made.push(box(THREE,parent,item.id+'-plaza-marker',{x,y:y+.42,z},1.4,.65,1.4,0x354750));
    for(const sx of [-1,1]) made.push(box(THREE,parent,item.id+'-bench-'+sx,{x:x+sx*4,y:y+.32,z:z+2.5},2.8,.35,.75,0x765034));
  } else if(style==='overlook') {
    if(item.id==='lake-overlook'&&d.width===9&&d.depth===6&&d.height===.25&&typeof THREE.BufferGeometry==='function'&&typeof THREE.Float32BufferAttribute==='function'&&typeof THREE.Color==='function'&&estatesOverlookTerraceEnabled(new URLSearchParams(globalThis.location?.search||''))){
      const terrace=makeEstatesOverlookTerrace(THREE,item);parent.add(terrace);return [terrace];
    }
    made.push(box(THREE,parent,item.id+'-deck',{x,y:y+.1,z},d.width,d.height,d.depth,0x77766e));
    for(const side of [-1,1]) {
      made.push(box(THREE,parent,item.id+'-rail-'+side,{x:x+side*(d.width/2-.15),y:y+1.0,z},.18,1.5,d.depth,0x52636a));
      made.push(box(THREE,parent,item.id+'-rail-front-'+side,{x:x+side*d.width*.25,y:y+1.0,z:z+d.depth/2-.12},d.width*.5,.12,.18,0x52636a));
    }
  } else if(style==='trailhead') {
    made.push(box(THREE,parent,item.id+'-post',{x,y:y+d.height/2,z},.28,d.height,.28,0x59412b));
    made.push(box(THREE,parent,item.id+'-sign',{x,y:y+d.height*.72,z:z+.22},d.width,.65,.22,0xb58b4c));
    made.push(box(THREE,parent,item.id+'-base',{x,y:y+.12,z},1.5,.24,.9,0x77765b));
  }
  return made;
}
function addTree(THREE,parent,item) {
  const {x,y,z}=item.position, d=item.dimensions, color=PALETTE[item.material]??PALETTE.deciduous;
  const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.22,.34,d.height*.38,7),material(THREE,0x59412b));
  trunk.name=item.id+'-trunk'; place(trunk,{x,y:y+d.height*.19,z}); parent.add(trunk);
  const crown=new THREE.Mesh(new THREE.ConeGeometry(Math.max(d.width,d.depth)*.72,d.height*.78,8),material(THREE,color));
  crown.name=item.id+'-crown'; place(crown,{x,y:y+d.height*.58,z}); parent.add(crown);
  return [trunk,crown];
}
export function createEstatesIslandRenderer({THREE,scene,manifest,onInteract=()=>{},roadArt=null}={}) {
  assertThree(THREE);
  if (!scene || typeof scene.add!=='function' || typeof scene.remove!=='function') throw new TypeError('Three.js scene with add/remove is required');
  if (typeof onInteract!=='function') throw new TypeError('onInteract must be a function');
  const root=new THREE.Group(); root.name='burn-city-estates-island';
  const objects=new Map(),ownershipBoundaries=[];
  const add=(id,obj)=>{objects.set(id,obj);root.add(obj);return obj;};
  const source=manifest;
  if (!source || !Array.isArray(source.objects)) throw new TypeError('island scene manifest is required');
  for (const item of source.objects) {
    const p=item.position, d=item.dimensions;
    let made=[];
    switch(item.kind) {
      case 'terrain': {
        const geo=new THREE.CircleGeometry(Math.min(d.width,d.depth)/2,96);
        const mesh=new THREE.Mesh(geo,material(THREE,PALETTE.grass));
        mesh.name=item.id; place(mesh,p); mesh.rotation.x=-Math.PI/2; mesh.scale.set(d.width/Math.min(d.width,d.depth),d.depth/Math.min(d.width,d.depth),1); root.add(mesh); made=[mesh]; break;
      }
      case 'water': {
        const m=new THREE.Mesh(new THREE.RingGeometry(d.width*.32,d.width*.5,128),material(THREE,PALETTE['lake-water'],{roughness:.28,metalness:.08}));
        m.name=item.id; place(m,p); m.rotation.x=-Math.PI/2; m.scale.set(1,d.depth/d.width,1); root.add(m); made=[m]; break;
      }
      case 'shoreline': {
        // The rock ring overlaps the grass ellipse (r 139-150 at the north and
        // south ends, where the bridge lands); both sat at y=0 and z-fought.
        // Lift it 2 cm with a polygon offset so the rocks win consistently.
        const m=ring(THREE,root,item.id,{...p,y:p.y+.02},d.innerRadius,d.outerRadius,PALETTE['rock-and-reeds']);
        if(m.material&&'polygonOffset' in m.material){m.material.polygonOffset=true;m.material.polygonOffsetFactor=-1;m.material.polygonOffsetUnits=-1;}
        made=[m]; break;
      }
      case 'road':
      case 'footpath':
      case 'bridge':
      case 'dock': {
        // Explicit orientation wins. Legacy bridge/dock descriptors without one keep the X-axis default.
        const horizontal=item.orientation ? item.orientation==='x' : item.kind==='bridge' || item.kind==='dock';
        // Convention: width is across the route; length is along it.
        // X-oriented routes put length on X, Z-oriented routes put length on Z.
        const width=d.width??5, length=d.length??d.depth??8, height=d.height??.2;
        made=[box(THREE,root,item.id,p,horizontal?length:width,height,horizontal?width:length,PALETTE[item.material]??0x777777)];
        if(roadArt)installEstatesRoadArt(made[0].material,roadArt.U,estatesRoadArtProfile(item.id),roadArt);
        if(item.kind==='bridge') {
          for (const side of [-1,1]) made.push(box(THREE,root,item.id+'-rail-'+side,{x:p.x+(horizontal?0:side*(width/2-.25)),y:p.y+height/2+.45,z:p.z+(horizontal?side*(width/2-.25):0)},horizontal?length:.35,.8,horizontal?.35:length,0x4c4d4d));
        }
        break;
      }
      case 'street-light':
      case 'mailbox':
      case 'street-sign':
      case 'waste-bin':
        // Instanced public details are rendered together below to avoid
        // hundreds of independent mesh draw calls on mobile.
        made=[];break;
      case 'property-lot': {
        const w=d.width,dep=d.depth;
        const boundary=lotBorder(THREE,w,dep);
        boundary.name=item.id+'-boundary'; place(boundary,{x:p.x,y:boundary.isLineSegments?p.y+.08:BORDER_Y,z:p.z}); root.add(boundary); made.push(boundary);
        ownershipBoundaries.push({propertyId:item.propertyId,mesh:boundary});
        break;
      }
      case 'tree': made=addTree(THREE,root,item); break;
      case 'landmark': made=addLandmark(THREE,root,item); break;
      case 'entrance-trigger': {
        const mesh=new THREE.Mesh(new THREE.CylinderGeometry(d.radius,d.radius,d.height,24,1,true),material(THREE,PALETTE['interaction-volume'],{transparent:true,opacity:.12}));
        mesh.name=item.id; place(mesh,{x:p.x,y:p.y+d.height/2,z:p.z}); root.add(mesh); made=[mesh];
        mesh.userData={destinationId:item.destinationId,requiresExplicitConfirmation:true,interact:()=>onInteract(item)}; break;
      }
      default:
        made=[box(THREE,root,item.id,p,d.width??2,d.height??1,d.depth??2,PALETTE[item.material]??0x888888)];
    }
    objects.set(item.id,made);
  }
  const neighborhood=createEstateNeighborhoodDecor({THREE,parent:root,manifest:source});
  const houseRoot=new THREE.Group();houseRoot.name='estates-property-architecture';root.add(houseRoot);
  const lots=source.objects.filter(item=>item.kind==='property-lot'&&item.buildingFootprint);
  const lotDressing=createEstateLotDressing({THREE,parent:root,lots,low:estatesLowGraphics()});
  const ownerMarkers=createEstateOwnerMarkers({THREE,parent:root,lots});
  const boundaries=new Map(lots.map(item=>[item.id,objects.get(item.id)]));
  const tycoonDecor=createEstateTycoonDecor({THREE,parent:root,lots});
  // CC BY authored models are progressive enhancement: primitives render
  // immediately and are swapped once (and only if) every file loads.
  const upgradeModels=typeof window!=='undefined'&&typeof fetch==='function'
    ?loadEstateUpgradeModels(THREE).then(m=>{if(!disposed)tycoonDecor.setModels?.(m);return m;},()=>new Map())
    :Promise.resolve(new Map());
  let disposed=false,appearanceKey=null,lastAppearance=[],ownedMap=new Map(),upgradeMap=new Map(),yardLevelMap=new Map();
  function applyYardPresentation(){
    const owned=new Set(ownedMap.keys());
    lotDressing.setPresentation?.({owned,upgrades:upgradeMap,levels:yardLevelMap});
    ownerMarkers.setOwners?.([...ownedMap.entries()].map(([propertyId,v])=>({propertyId,owner:v.owner})),{upgradeIdsByLot:upgradeMap});
  }
  function setOwnership(properties=[]){
    if(disposed)return false;
    const next=new Map();
    for(const p of Array.isArray(properties)?properties:[]){
      if(typeof p?.propertyId==='string'&&isPublicEstateOwner(p.owner))next.set(p.propertyId,{owner:p.owner,tag:estateOwnerTag(p.owner)});
    }
    const owned=new Set(next.keys());
    const changed=[...owned].join(',')!==[...ownedMap.keys()].join(',')||[...owned].some(id=>ownedMap.get(id)?.owner!==next.get(id)?.owner);
    ownedMap=next;
    for(const {propertyId,mesh} of ownershipBoundaries){
      const purchased=typeof propertyId==='string'&&owned.has(propertyId);
      mesh.material.color.set(purchased?0x4a9fff:PALETTE['lot-boundary']);mesh.material.emissive?.set?.(purchased?0x4a9fff:PALETTE['lot-boundary']);mesh.userData.owned=purchased;
    }
    applyYardPresentation();
    if(changed){appearanceKey=null;setAppearance(lastAppearance);}
    return true;
  }
  function setAppearance(properties=[]){
    if(disposed)return false;
    lastAppearance=Array.isArray(properties)?properties:[];
    const settings=new Map(lastAppearance.filter(p=>typeof p?.propertyId==='string').map(p=>[p.propertyId,p]));
    const visual=lots.map(l=>{const p=settings.get(l.propertyId)||{},style=estateFreeStyle(p);
      const level=Number.isInteger(p.level)&&p.level>=0&&p.level<=5?p.level:0;
      const own=ownedMap.get(l.propertyId);
      return {...l,prestigeLevel:level,...style,owned:!!own,ownerTag:own?.tag||''};});
    const key=visual.map(v=>[v.prestigeLevel,v.architecture,v.palette,v.owned?'1':'0'].join(':')).join(',');
    if(key===appearanceKey)return false;
    appearanceKey=key;
    const geometries=new Set(),materials=new Set();
    houseRoot.traverse?.(node=>{if(node.geometry)geometries.add(node.geometry);if(node.material)materials.add(node.material);});
    for(const geometry of geometries)geometry.dispose?.();for(const mat of materials)disposeEstateSurfaceMaterial(mat);
    for(const child of [...houseRoot.children])houseRoot.remove(child);
    const houses=renderEstateHouses(THREE,houseRoot,visual);
    for(const [id,meshes] of houses)objects.set(id,[...boundaries.get(id),...meshes]);
    return true;
  }
  setAppearance();
  applyYardPresentation();
  scene.add(root);
  return Object.freeze({
    root,
    setAppearance,
    setNight:night=>setEstateHouseNight(houseRoot,night),
    setOwnership,
    get neighborhood(){return neighborhood;},
    setUpgrades:properties=>{
      const result=tycoonDecor.setUpgrades(properties);
      upgradeMap=new Map((Array.isArray(properties)?properties:[]).filter(p=>p?.propertyId).map(p=>[p.propertyId,Array.isArray(p.unlockedItemIds)?p.unlockedItemIds:[]]));
      applyYardPresentation();
      return result;
    },
    // Use confirmed server appearance records, never a local purchase preview.
    setYardLevels:properties=>{
      if(disposed)return false;
      yardLevelMap=new Map((Array.isArray(properties)?properties:[]).filter(p=>typeof p?.propertyId==='string').map(p=>[p.propertyId,p.level]));
      return lotDressing.setPresentation({levels:yardLevelMap});
    },
    setYardUpgradeMoves:tycoonDecor.setYardUpgradeMoves,
    previewUpgrade:tycoonDecor.previewUpgrade,
    clearUpgradePreview:tycoonDecor.clearUpgradePreview,
    tickUpgrades:dt=>tycoonDecor.tick?.(dt),
    upgradeModels,
    getObject(id){return objects.get(id)??null;},
    get objectCount(){return objects.size;},
    dispose(){
      if(disposed)return false;
      disposed=true; tycoonDecor.dispose(); ownerMarkers.dispose(); lotDressing.dispose(); scene.remove(root);
      root.traverse?.(node=>{
        node.geometry?.dispose?.();
        if(Array.isArray(node.material)) node.material.forEach(disposeEstateSurfaceMaterial); else disposeEstateSurfaceMaterial(node.material);
      });
      objects.clear(); return true;
    }
  });
}
