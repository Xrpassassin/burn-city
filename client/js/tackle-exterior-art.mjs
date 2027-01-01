// Original lakeside timber and standing-seam roof finish. Existing walls
// and roof meshes only: no textures, geometry, lights, placement, or tick.
export const TACKLE_EXTERIOR=Object.freeze({course:.24,boardLength:2.6,roofSeam:.65,dayMix:.68});
export const tackleExteriorEnabled=(query,city,id)=>city==='xrpl'&&id==='tackle'&&query.get('tacklefinish')!=='0';
// This material-only Tudor storefront never changes the original shop shell.
export const tackleVillageEnabled=(query,city,id)=>tackleExteriorEnabled(query,city,id)&&query.get('tacklevillage')!=='0';
export const TACKLE_VILLAGE=Object.freeze({course:.30,block:.74,plinth:1.12,bay:1.48,timberHalf:.075});
export function villageStoneCell(u,y){const row=Math.floor(y/TACKLE_VILLAGE.course),x=u/TACKLE_VILLAGE.block+((row%2+2)%2)*.5;return {row,col:Math.floor(x),u:x-Math.floor(x),v:y/TACKLE_VILLAGE.course-row};}
export function villageExteriorFace(x,y,z,nx,ny,nz){return y>=0&&Math.abs(ny)<.5&&((Math.abs(nx)>.5&&Math.abs(x)>4.48)||(Math.abs(nz)>.5&&Math.abs(z)>3.48));}
export function paintTackleSign(ctx,label,village=false){
 ctx.fillStyle=village?'#203b32':'#172e2a';ctx.fillRect(0,0,512,104);ctx.strokeStyle=village?'#c7ab6d':'#887755';ctx.lineWidth=village?4:3;ctx.strokeRect(4,4,504,96);
 if(village){ctx.lineWidth=1.4;ctx.strokeRect(10,10,492,84);}
 ctx.fillStyle=village?'#d9c69b':'#b6ab84';ctx.font=village?'600 18px Georgia,serif':'600 19px system-ui,sans-serif';ctx.textAlign='center';ctx.fillText('LAKESIDE OUTFITTERS',256,29,480);
 ctx.fillStyle=village?'#f5ead2':'#d4d5b8';ctx.font=village?'700 43px Georgia,serif':'800 44px system-ui,sans-serif';ctx.fillText(label,256,77,488);
}
export function tackleClapboardCell(x,y){
 const row=Math.floor(y/TACKLE_EXTERIOR.course),u=x/TACKLE_EXTERIOR.boardLength+((row%2+2)%2)*.5,v=y/TACKLE_EXTERIOR.course;
 return {row,col:Math.floor(u),u:u-Math.floor(u),v:v-Math.floor(v)};
}
export function tackleRoofSeam(x){
 const u=x/TACKLE_EXTERIOR.roofSeam,f=u-Math.floor(u);
 return Math.min(f,1-f)*TACKLE_EXTERIOR.roofSeam;
}
export function tackleDaylightMix(day,storm){
 const t=Math.max(0,Math.min(1,(day-.12)/(.74-.12)));
 return t*t*(3-2*t)*(1-.65*Math.max(0,Math.min(1,storm)))*TACKLE_EXTERIOR.dayMix;
}
export function applyTackleExterior(material,U,role,{village=false}={}){
 if(!['wall','roof'].includes(role)||!Number.isFinite(U?.day?.value)||!Number.isFinite(U?.storm?.value))return false;
 const enabled={value:1};
 material.userData.tackleFinish=enabled;
 const villageFinish={value:village?1:0};material.userData.tackleVillage=villageFinish;
 material.customProgramCacheKey=()=>`bc-tackle-exterior-v2-${role}`;
 material.onBeforeCompile=shader=>{
  shader.uniforms.bcTackleDay=U.day;shader.uniforms.bcTackleStorm=U.storm;shader.uniforms.bcTackleFinish=enabled;shader.uniforms.bcTackleVillage=villageFinish;
  shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
varying vec3 vBcTackleP,vBcTackleN;`).replace('#include <begin_vertex>',`#include <begin_vertex>
vBcTackleP=position;vBcTackleN=normal;`);
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
uniform float bcTackleDay,bcTackleStorm,bcTackleFinish,bcTackleVillage;
varying vec3 vBcTackleP,vBcTackleN;
float bcTackleHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}`)
   .replace('#include <color_fragment>',`#include <color_fragment>
float bcWallU=abs(vBcTackleN.x)>.5?vBcTackleP.z:vBcTackleP.x;
float bcTackleAA=max(fwidth(bcWallU),fwidth(vBcTackleP.y));
float bcRoofAA=max(fwidth(vBcTackleP.x),fwidth(vBcTackleP.z));
if(bcTackleFinish>.5){
 ${role==='wall'?`
 float bcFace=1.-step(.5,abs(vBcTackleN.y));
 float bcDetail=(1.-smoothstep(.065,.26,bcTackleAA))*bcFace;
 vec2 bcBoard=vec2(bcWallU/2.6,vBcTackleP.y/.24);
 bcBoard.x+=.5*mod(floor(bcBoard.y),2.);
 vec2 bcEdge=min(fract(bcBoard),1.-fract(bcBoard));
 float bcLap=(1.-smoothstep(.005,.015+bcTackleAA*.35,bcEdge.y*.24))*bcDetail;
 float bcEnd=(1.-smoothstep(.003,.010+bcTackleAA*.35,bcEdge.x*2.6))*bcDetail;
 float bcBevel=(smoothstep(.013,.023,fract(bcBoard.y)*.24)-smoothstep(.023,.045,fract(bcBoard.y)*.24))*bcDetail;
 float bcBoardTone=(bcTackleHash(floor(bcBoard))-.5)*.10*bcDetail;
 float bcGrain=(bcTackleHash(floor(vec2(bcWallU*7.,vBcTackleP.y*82.)))-.5)*.035*bcDetail*(1.-smoothstep(.012,.045,bcTackleAA));
 diffuseColor.rgb*=1.+bcBoardTone+bcGrain-.35*bcLap-.18*bcEnd+.07*bcBevel;
 // Only the real outside face of each solid wall; inner stock-room walls
 // retain the existing timber treatment. No painted fake window or door.
 bool bcOutside=abs(vBcTackleN.y)<.5&&((abs(vBcTackleN.x)>.5&&abs(vBcTackleP.x)>4.48)||(abs(vBcTackleN.z)>.5&&abs(vBcTackleP.z)>3.48));
 if(bcTackleVillage>.5&&bcOutside){
   float ux=bcWallU,yy=vBcTackleP.y,detail=1.-smoothstep(.07,.34,bcTackleAA);
   vec2 stone=vec2(ux/.74,yy/.30);stone.x+=.5*mod(floor(stone.y),2.);
   vec2 seam=min(fract(stone),1.-fract(stone))*vec2(.74,.30);
   float mortar=(1.-smoothstep(.007,.019+bcTackleAA*.22,min(seam.x,seam.y)))*detail;
   float block=(bcTackleHash(floor(stone))-.5)*.20*detail;
   float speck=(bcTackleHash(floor(vec2(ux,yy)*73.))-.5)*.047*detail*(1.-smoothstep(.018,.055,bcTackleAA));
   float bevel=(smoothstep(.012,.027,seam.y)-smoothstep(.027,.055,seam.y))*detail;
   vec3 ashlar=mix(vec3(.39,.34,.27)*(1.+block+speck+.11*bevel),vec3(.205,.183,.151),mortar*.92);
   float grain=(bcTackleHash(floor(vec2(ux*24.,yy*5.)))-.5)*.12*detail;
   vec3 plaster=vec3(.68,.585,.448)*(1.+speck*.48);
   float xBay=fract((ux+.74)/1.48)*1.48-.74;
   float vertical=min(abs(xBay),min(abs(abs(ux)-4.19),abs(abs(ux)-3.19)));
   float horizontal=min(abs(yy-1.12),min(abs(yy-3.02),abs(yy-4.35)));
   float brace=abs(abs(xBay)-clamp((yy-1.18)/1.80,0.,1.)*.72)*.93;
   float gable=abs(abs(xBay)-clamp((4.35-yy)/1.33,0.,1.)*.72)*.88;
   float diagonal=min(yy>1.22&&yy<2.99?brace:9.,yy>3.09&&yy<4.30?gable:9.);
   float beam=min(min(vertical,horizontal),diagonal);
   float timber=(1.-smoothstep(.064,.087+bcTackleAA*.25,beam))*detail;
   float edge=(smoothstep(.052,.064,beam)-smoothstep(.064,.085,beam))*detail;
   vec3 oak=vec3(.067,.042,.025)*(1.+grain+.23*edge);
   vec3 village=mix(yy<1.12?ashlar:plaster,oak,timber);
   diffuseColor.rgb=village;
 }`:`
 float bcTop=step(.5,vBcTackleN.y);
 float bcDetail=(1.-smoothstep(.06,.28,bcRoofAA))*bcTop;
 float bcPanel=vBcTackleP.x/.65;
 float bcEdge=min(fract(bcPanel),1.-fract(bcPanel))*.65;
 float bcSeam=(1.-smoothstep(.008,.023+bcRoofAA*.35,bcEdge))*bcDetail;
 float bcBevel=(smoothstep(.018,.029,bcEdge)-smoothstep(.029,.049,bcEdge))*bcDetail;
 float bcPanelTone=(bcTackleHash(vec2(floor(bcPanel),1.))-.5)*.085*bcDetail;
 diffuseColor.rgb*=1.+bcPanelTone-.38*bcSeam+.18*bcBevel;
 if(bcTackleVillage>.5)diffuseColor.rgb*=vec3(.70,.73,.79);`}
}`)
   .replace('#include <opaque_fragment>',`
if(bcTackleFinish>.5){
 float bcDayMix=smoothstep(.12,.74,bcTackleDay)*(1.-.65*clamp(bcTackleStorm,0.,1.))*.68;
 vec3 bcTackleN=inverseTransformDirection(normal,viewMatrix);
 float bcKey=max(0.,dot(bcTackleN,normalize(vec3(.35,.86,-.25))));
 vec3 bcNatural=diffuseColor.rgb*(.49+.32*bcKey)*vec3(1.02,.99,.94);
 outgoingLight=mix(outgoingLight,bcNatural,bcDayMix);
}
#include <opaque_fragment>`);
 };
 return true;
}

// The already-present solid marine siding fields are in the stock batch.
// Refinish only their exposed face; interior retains every authored vertex
// color, with the same restrained neutral daylight grade as the wall finish.
// Stock, floor, counter, fixtures and geometry stay exactly as before. No
// texture, light, new draw or opening.
export function applyTackleVillagePanels(material,U,village){
 if(!Number.isFinite(U?.day?.value)||!Number.isFinite(U?.storm?.value))return false;
 const enabled={value:village?1:0};material.userData.tackleVillagePanels=enabled;
 material.customProgramCacheKey=()=> 'bc-tackle-village-panels-v1';
 material.onBeforeCompile=shader=>{
  shader.uniforms.bcVillagePanels=enabled;shader.uniforms.bcVillagePanelDay=U.day;shader.uniforms.bcVillagePanelStorm=U.storm;
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vVillagePanelP,vVillagePanelN;').replace('#include <begin_vertex>','#include <begin_vertex>\nvVillagePanelP=position;vVillagePanelN=normal;');
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
  uniform float bcVillagePanels,bcVillagePanelDay,bcVillagePanelStorm;
  varying vec3 vVillagePanelP,vVillagePanelN;
  float villagePanelHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}`)
  .replace('#include <color_fragment>',`#include <color_fragment>
  bool villagePanel=bcVillagePanels>.5&&vVillagePanelP.z>3.50&&abs(vVillagePanelP.x)>1.25&&vVillagePanelP.y>.25&&vVillagePanelP.y<3.01;
  if(villagePanel){
   float u=vVillagePanelP.x,y=vVillagePanelP.y,aa=max(fwidth(u),fwidth(y)),detail=1.-smoothstep(.08,.32,aa);
   float row=floor(y/.30),cell=u/.74+.5*mod(row,2.);
   vec2 seam=min(fract(vec2(cell,y/.30)),1.-fract(vec2(cell,y/.30)))*vec2(.74,.30);
   float mortar=(1.-smoothstep(.007,.019+aa*.22,min(seam.x,seam.y)))*detail;
   float tone=(villagePanelHash(vec2(floor(cell),row))-.5)*.16*detail;
   vec3 stone=mix(vec3(.39,.34,.27)*(1.+tone),vec3(.205,.183,.151),mortar*.92);
   float grain=(villagePanelHash(floor(vec2(u*54.,y*5.)))-.5)*.14*detail*(1.-smoothstep(.018,.06,aa));
   float board= (villagePanelHash(vec2(floor((u+.215)/.43),19.))-.5)*.14;
   vec3 timber=vec3(.234,.126,.063)*(1.+grain+board);
   bool rail=y>=2.81||y>.33&&y<.45||abs(abs(u)-1.38)<.065||abs(abs(u)-4.02)<.065;
   diffuseColor.rgb=rail?vec3(.083,.047,.025):y<1.12?stone:timber;
  }`)
  .replace('#include <opaque_fragment>',`if(bcVillagePanels>.5){
   float light=smoothstep(.12,.74,bcVillagePanelDay);float key=max(0.,dot(inverseTransformDirection(normal,viewMatrix),normalize(vec3(.35,.86,-.25))));
   vec3 natural=diffuseColor.rgb*(.49+.32*key)*vec3(1.02,.99,.94);
   float weight=villagePanel?.84:.68;
   outgoingLight=mix(outgoingLight,natural,light*weight*(1.-.50*clamp(bcVillagePanelStorm,0.,1.)));
  }
  #include <opaque_fragment>`);
 };return true;
}

// Existing wall lantern cubes read as amber glass in a dark metal frame.
// Only the two exterior lamps: the same batch's interior ceiling lamp is
// deliberately excluded. Material shading only, not a real added light.
export function applyTackleVillageLanterns(material,U,village){
 if(!Number.isFinite(U?.day?.value))return false;
 const enabled={value:village?1:0};material.userData.tackleVillageLanterns=enabled;
 material.customProgramCacheKey=()=> 'bc-tackle-village-lantern-v1';
 material.onBeforeCompile=shader=>{
  shader.uniforms.bcVillageLanterns=enabled;shader.uniforms.bcVillageLanternDay=U.day;
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vVillageLampP,vVillageLampN;').replace('#include <begin_vertex>','#include <begin_vertex>\nvVillageLampP=position;vVillageLampN=normal;');
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform float bcVillageLanterns,bcVillageLanternDay;\nvarying vec3 vVillageLampP,vVillageLampN;')
  .replace('#include <opaque_fragment>',`if(bcVillageLanterns>.5&&vVillageLampP.z>3.45&&abs(vVillageLampP.x)>1.25&&vVillageLampP.y>2.04&&vVillageLampP.y<2.50){
    vec3 lp=vec3(abs(vVillageLampP.x)-1.45,vVillageLampP.y-2.27,vVillageLampP.z-3.58);
    float paneU=abs(vVillageLampN.x)>.5?lp.z:lp.x;
    float edge=min(.102-abs(paneU),.183-abs(lp.y));
    float aa=max(fwidth(paneU),fwidth(lp.y));
    float glass=smoothstep(.014,.030+aa*.20,edge)*(1.-step(.5,abs(vVillageLampN.y)));
    float midBar=1.-smoothstep(.006,.014+aa*.2,abs(lp.y));glass*=1.-midBar;
    float daylight=smoothstep(.10,.75,bcVillageLanternDay);
    vec3 iron=vec3(.031,.024,.018)*(.65+.35*daylight);
    vec3 amber=mix(vec3(.73,.32,.084),vec3(.48,.235,.07),daylight);
    outgoingLight=mix(iron,amber,glass);
   }\n#include <opaque_fragment>`);
 };return true;
}
