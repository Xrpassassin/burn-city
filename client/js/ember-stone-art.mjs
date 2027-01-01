// Original staggered sandstone ashlar for the Ember Bar's existing masonry.
export const EMBER_STONE_SIZE=256;
export const emberStoneEnabled=query=>query.get('emberstone')!=='0';
const mod=(n,p)=>(n%p+p)%p;
function hash(x,y,s){
 let n=Math.imul(x+91,0x45d9f3b)^Math.imul(y+73,0x119de1f3)^Math.imul(s+17,0x27d4eb2d);
 n=Math.imul(n^(n>>>16),0x45d9f3b);
 return ((n^(n>>>16))>>>0)/4294967295;
}
// Continuous periodic mineral variation, with fine independent granular flecks.
// Four even courses and two stones per course, half-bonded on alternate rows.
function noise(x,y,step,s){
 const p=EMBER_STONE_SIZE/step,ax=Math.floor(x/step),ay=Math.floor(y/step);
 const fx=x/step-ax,fy=y/step-ay,u=fx*fx*(3-2*fx),v=fy*fy*(3-2*fy);
 const a=hash(mod(ax,p),mod(ay,p),s),b=hash(mod(ax+1,p),mod(ay,p),s);
 const c=hash(mod(ax,p),mod(ay+1,p),s),d=hash(mod(ax+1,p),mod(ay+1,p),s);
 return a+(b-a)*u+(c-a+(d-c-b+a)*u)*v;
}
export function emberStonePixel(x,y){
 x=mod(x,256);y=mod(y,256);
 const row=Math.floor(y/64),u=mod(x+row%2*64,256),col=Math.floor(u/128),sx=u%128,sy=y%64;
 const edge=Math.min(sx+.5,127.5-sx,sy+.5,63.5-sy);
 const grain=(noise(x,y,16,1)-.5)*12+(noise(x,y,4,2)-.5)*8+(hash(x,y,3)-.5)*9;
 const shade=(hash(col,row,4)-.5)*15;
 if(edge<1.25){const tone=65+grain*.48;return [tone+5,tone+2,tone-3,255].map(Math.round);}
 const relief=edge<3.25?(sx<3||sy<3?8:-13):0;
 const mineral=138+shade+grain+relief;
 const stain=(noise(x,y,32,5)-.5)*8;
 return [mineral+9+stain,mineral+3+stain*.4,mineral-7-stain*.3,255].map(Math.round);
}
export function emberStoneBytes(){
 const bytes=new Uint8ClampedArray(256*256*4);
 for(let y=0;y<256;y++)for(let x=0;x<256;x++)bytes.set(emberStonePixel(x,y),(y*256+x)*4);
 return bytes;
}
export function paintEmberStone(ctx){
 const data=ctx.createImageData(256,256);data.data.set(emberStoneBytes());ctx.putImageData(data,0,0);
}
// Exact old renderer, retained for rollback and A/B tests. Its original RNG
// calls are unchanged, preserving the other authored texture sequence.
export function paintEmberStoneLegacy(g,w,h,rnd){
 g.fillStyle='#17130f';g.fillRect(0,0,w,h);
 for(let r=0;r<4;r++)for(let k=0;k<4;k++){
  const v=52+rnd()*30|0;g.fillStyle=`rgb(${v},${v*.92|0},${v*.84|0})`;
  g.fillRect(k*64+(r%2)*32+3,r*64+3,58,58);
 }
}

// The city's cobalt diffuse light reads neutral stone as violet. This
// daylight-only local response restores the authored mineral palette without
// adding emission, lights, textures or changing any other material.
export function emberStoneDaylightMix(day,storm){
 const t=Math.max(0,Math.min(1,(day-.12)/(.74-.12)));
 return t*t*(3-2*t)*(1-.65*Math.max(0,Math.min(1,storm)))*.72;
}
export function applyEmberStoneDaylight(material,U){
 if(!Number.isFinite(U?.day?.value)||!Number.isFinite(U?.storm?.value))return false;
 const grade={value:1};
 material.userData.emberStoneGrade=grade;
 material.customProgramCacheKey=()=>'bc-ember-stone-daylight-v1';
 material.onBeforeCompile=shader=>{
  shader.uniforms.bcEmberStoneDay=U.day;shader.uniforms.bcEmberStoneStorm=U.storm;shader.uniforms.bcEmberStoneGrade=grade;
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform float bcEmberStoneDay;\nuniform float bcEmberStoneStorm;\nuniform float bcEmberStoneGrade;')
   .replace('#include <opaque_fragment>',`
    float bcStoneMix=smoothstep(.12,.74,bcEmberStoneDay)*(1.-.65*clamp(bcEmberStoneStorm,0.,1.))*.72*bcEmberStoneGrade;
    vec3 bcStoneN=inverseTransformDirection(normal,viewMatrix);
    float bcStoneKey=max(0.,dot(bcStoneN,normalize(vec3(.35,.86,-.25))));
    vec3 bcStoneDiffuse=diffuseColor.rgb*(.42+.34*bcStoneKey)*vec3(1.02,.99,.95);
    outgoingLight=mix(outgoingLight,bcStoneDiffuse,bcStoneMix);
    #include <opaque_fragment>`);
 };
 return true;
}
