// Optical presentation for the fictional INFAMOUS game only. The underlying
// perspective camera retains its own pose, FOV, near/far and quality settings.
// This module owns only a temporary projection zoom, not gameplay combat.
import { SIGHTS } from '../conquest/gunplay-core.mjs';
const RAD=Math.PI/180;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const finite=n=>Number.isFinite(n)&&n>0;
const close=(a,b)=>Math.abs(a-b)<1e-7;
const RAISE_MS=Object.freeze({iron:160,dot:190,acog:195,scope:220});
export const ADS_LOWER_MS=180;
export const scopedCitySight=id=>id==='acog'||id==='scope';
export const effectiveCityFov=(fov,zoom=1)=>2*Math.atan(Math.tan(fov*RAD/2)/zoom)/RAD;
export function citySightZoom(fov,baseZoom,id){
 if(!finite(fov)||fov>=180||!finite(baseZoom))return baseZoom;
 const target=SIGHTS[id]?.fov;
 if(!finite(target))return baseZoom;
 return Math.max(baseZoom,Math.tan(fov*RAD/2)/Math.tan(target*RAD/2));
}
const tween=value=>({from:value,to:value,start:0,duration:0});
function sample(t,now){
 if(!t.duration)return t.to;
 const u=clamp((now-t.start)/t.duration,0,1);
 return t.from+(t.to-t.from)*u*u*(3-2*u);
}
function retarget(t,to,now,duration){
 if(close(t.to,to))return t;
 return {from:sample(t,now),to,start:now,duration};
}
const perspective=c=>c?.isPerspectiveCamera===true&&finite(c.fov)&&c.fov<180&&finite(c.zoom)&&typeof c.updateProjectionMatrix==='function';
export function createCityOptics(){
 let camera=null,baseZoom=1,baseFov=0,applied=null,pose=tween(0),optical=tween(0),amount=0,lastAt=null;
 function release(){
  // Do not overwrite a different camera owner. Restore our own camera,
  // even if the caller has already switched to another perspective.
  if(camera&&close(camera.zoom,applied)&&!close(camera.zoom,baseZoom)){
   camera.zoom=baseZoom;camera.updateProjectionMatrix();
  }
  camera=null;applied=null;baseFov=0;baseZoom=1;pose=tween(0);optical=tween(0);amount=0;lastAt=null;
 }
 function step(c,want,sight,now,eligible=true){
  if(!eligible||!perspective(c)){release();return {amount:0,lost:false};}
  if(camera&&camera!==c)release();
  if(camera&&!close(camera.zoom,applied)){release();return {amount:0,lost:true};}
  if(!camera){
   if(!want)return {amount:0,lost:false};
   camera=c;baseZoom=c.zoom;baseFov=c.fov;applied=c.zoom;
  }
  const at=Number.isFinite(now)?Math.max(lastAt??now,now):lastAt??0;lastAt=at;
  const duration=want?(RAISE_MS[sight]??RAISE_MS.iron):ADS_LOWER_MS;
  pose=retarget(pose,want?1:0,at,duration);
  const targetZoom=want?citySightZoom(baseFov,baseZoom,sight):baseZoom;
  // Interpolate logarithmic apparent size for an evenly perceived optical
  // raise, including sight changes while already aimed; no overshoot/jump.
  optical=retarget(optical,Math.log(targetZoom/baseZoom),at,duration);
  amount=sample(pose,at);
  const zoom=baseZoom*Math.exp(sample(optical,at));
  if(!close(c.zoom,zoom)){c.zoom=zoom;c.updateProjectionMatrix();}
  applied=c.zoom;
  if(!want&&amount===0&&close(zoom,baseZoom))release();
  return {amount,lost:false};
 }
 return Object.freeze({step,release,get amount(){return amount;},
  lookScale(){return camera?clamp(baseZoom/camera.zoom,.12,1):1;},
  state(){return {active:!!camera,amount,zoom:camera?.zoom??null,baseZoom:camera?baseZoom:null};}});
}
