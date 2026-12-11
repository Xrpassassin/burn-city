// The environment reads the room and power state already owned by the Zombies map.
import * as THREE from './vendor/three.module.min.js';
import {planZombiesRoomDressing} from './zombies-room-dressing-plan.mjs';

const messages = Object.freeze({
 spawn: ['EVACUATION POINT', 'LAST LIFT DID NOT RETURN'],
 corridor: ['SERVICE ACCESS', 'MANUAL RELEASE ONLY'],
 lab: ['CONTAINMENT', 'ALL SAMPLES ACCOUNTED FOR: NO'],
 cold: ['COLD STORAGE', 'DO NOT OPEN ON RED'],
 generator: ['ELECTRICAL', 'RESTORE MAINS BEFORE TRANSFER'],
 control: ['SHIFT CONTROL', 'RELAY 04 NOT RESPONDING'],
 furnace: ['THERMAL LINE', 'KILN PURGE ABORTED'],
 loading: ['FREIGHT HANDOFF', 'NONESSENTIAL CARGO LEFT BEHIND'],
 courtyard: ['ASSEMBLY YARD', 'WAIT FOR ALL CLEAR'],
 industrial: ['MAINTENANCE', 'KEEP THIS BAY CLEAR']
});
export function planIncidentSites(layout, low = false) {
 const sites = [];
 const seen = new Set();
 for (const s of planZombiesRoomDressing(layout, {low})) {
  if (seen.has(s.zone)) continue;
  sites.push(s); seen.add(s.zone);
  if (sites.length >= (low ? 8 : 14)) break;
 }
 return sites;
}

export function incidentPlaqueCopy(layout, site) {
 const zoneAt = point => point ? layout.grid?.[Math.floor(point.z/layout.cell+layout.gh/2)]?.[Math.floor(point.x/layout.cell+layout.gw/2)] : -1;
 const powerZone=zoneAt(layout.power), forgeZone=zoneAt(layout.forge);
 const roomName = zone => (layout.zones?.[zone]?.n || '').toUpperCase();
 if (site.zone===0) {
  const route=roomName(powerZone) || roomName(forgeZone);
  return ['EVACUATION POINT', route ? (powerZone>=0?'POWER / ':'FORGE / ')+route : messages.spawn[1]];
 }
 if (site.zone===powerZone) return ['MAINS CONTROL', 'RESTORE POWER FOR PERKS + FORGE'];
 if (site.zone===forgeZone) return ['INFERNO FORGE', 'WEAPON UPGRADE STATION'];
 if (layout.kind==='cosmodrome' && /telemetry/i.test(layout.zones?.[site.zone]?.n||'')) return ['TELEMETRY', 'RELAY 04 NOT RESPONDING'];
 return messages[site.theme] || messages.industrial;
}

// Original writing. Keep the clue and directions readable; only the least
// gameplay-critical placard site becomes paint on the existing wall.
export function planIncidentGraffiti(layout, sites) {
 const safe = sites.filter(s=>s.zone!==0 && incidentPlaqueCopy(layout,s)[0]!=='MAINS CONTROL' &&
  incidentPlaqueCopy(layout,s)[0]!=='INFERNO FORGE' && incidentPlaqueCopy(layout,s)[0]!=='TELEMETRY');
 const site = safe.find(s=>s.theme==='industrial'||s.theme==='loading'||s.theme==='corridor') || safe[0];
 if(!site) return null;
 if(layout.kind==='classic') return {site,lines:['THEY HEARD','THE GENERATOR.']};
 if(layout.kind==='cosmodrome') return {site,lines:['IF THE MOON RELAY ANSWERS,','WE HAVE A WAY OUT.']};
 return {site,lines:site.hash%2 ? ['IF THEY KNOCK,','DO NOT ANSWER.'] : ['BOARDS BUY TIME.','THEY DO NOT BUY SILENCE.']};
}

function stencil(ctx,x,y,lines,seed) {
 ctx.save();
 ctx.translate(x+22,y+27);
 ctx.rotate((seed%2 ? -1 : 1)*.028);
 ctx.fillStyle='#d6caba';
 ctx.font='900 27px sans-serif';
 ctx.fillText(lines[0],0,29,211);
 ctx.font='900 17px sans-serif';
 ctx.fillText(lines[1],4,55,205);
 // Chip away at the lettering instead of painting a matching rectangle on the wall.
 ctx.globalCompositeOperation='destination-out';
 for(let j=0;j<135;j++) {
  const px=(seed+j*103)%208, py=(seed+j*71)%53;
  ctx.fillRect(px,9+py,1+j%4,1+(j%3===0));
 }
 ctx.restore();
}

function plaqueAtlas(sites, layout, cosmo) {
 const cv = document.createElement('canvas');
 cv.width = 512; cv.height = 1024;
 const ctx = cv.getContext('2d');
 const graffiti = planIncidentGraffiti(layout,sites);
 sites.forEach((s, i) => {
  const x=(i%2)*256, y=Math.floor(i/2)*128;
  if(s===graffiti?.site) { stencil(ctx,x,y,graffiti.lines,s.hash); return; }
  const [title,note] = incidentPlaqueCopy(layout,s);
  ctx.fillStyle='#252931'; ctx.fillRect(x,y,256,128);
  ctx.fillStyle='#676359'; ctx.fillRect(x+4,y+4,248,120);
  ctx.fillStyle=cosmo?'#292e33':'#33322d'; ctx.fillRect(x+7,y+7,242,114);
  ctx.fillStyle=cosmo?'#94babc':'#d4ad68'; ctx.fillRect(x+12,y+14,4,96);
  ctx.fillStyle='#c1c6bd'; ctx.font='bold 10px monospace';
  ctx.fillText((cosmo?'ASHEN':'REFINERY')+' / '+String(s.zone+1).padStart(2,'0'),23+x,29+y);
  ctx.fillStyle='#e4ded0'; ctx.font='bold 19px sans-serif'; ctx.fillText(title,23+x,60+y,211);
  ctx.fillStyle='#bcb398'; ctx.font='bold 10px monospace'; ctx.fillText(note,23+x,84+y,213);
  for (let j=0;j<18;j++) {
   const px=(s.hash+j*113)%228, py=(s.hash+j*37)%98;
   ctx.fillStyle='rgba(22,21,19,.26)'; ctx.fillRect(x+12+px,y+13+py,2+(j%4),1);
  }
  ctx.fillStyle='#96918b';
  for (const [px,py] of [[8,8],[246,8],[8,116],[246,116]]) {ctx.beginPath();ctx.arc(x+px,y+py,2,0,2*Math.PI);ctx.fill();}
 });
 const map = new THREE.CanvasTexture(cv);
 map.colorSpace=THREE.SRGBColorSpace;
 return map;
}

export function addZombiesIncidentAtmosphere(root, layout, {low=false,g=x=>x,basic=(c,o)=>new THREE.MeshBasicMaterial({color:c,...o})}={}) {
 const sites=planIncidentSites(layout,low);
 if (!sites.length || typeof document==='undefined') return {update(){},dispose(){},stats:()=>({sites:0,drawCalls:0,power:0})};
 const cosmo=layout.kind==='cosmodrome';
 const map=plaqueAtlas(sites,layout,cosmo);
 const p=[], uv=[], floor=[], tint=[];
 for (const [i,s] of sites.entries()) {
  const nx=Math.sin(s.yaw), nz=Math.cos(s.yaw), tx=nz, tz=-nx;
  const x=s.x+nx*.023, z=s.z+nz*.023;
  const left=(i%2)*.5+1/512, right=left+.5-2/512,
   upper=1-Math.floor(i/2)/8-1/1024, lower=upper-1/8+2/1024;
  for(const [u,v,uu,vv] of [[-1,0,left,lower],[1,0,right,lower],[1,1,right,upper],[-1,0,left,lower],[1,1,right,upper],[-1,1,left,upper]]) {
   p.push(x+u*tx*.89,.34+v*.60,z+u*tz*.89); uv.push(uu,vv);
  }
  // A shallow practical lamp bounce: black-to-transparent falloff without
  // a new dynamic light, post-processing pass, particle system or collider.
  const fx=s.x+nx*.97, fz=s.z+nz*.97;
  const segments=low?6:10;
  for (let k=0;k<segments;k++){
   floor.push(fx,.027,fz);
   tint.push(1,1,1,s.theme==='corridor'?.83:.66);
   for (const a of [k,k+1]){
    const angle=a/segments*2*Math.PI;
    floor.push(fx+Math.sin(angle)*.84,.027,fz+Math.cos(angle)*.84);
    tint.push(1,1,1,0);
   }
  }
 }
 const pg=g(new THREE.BufferGeometry()); pg.setAttribute('position',new THREE.Float32BufferAttribute(p,3)); pg.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
 const sign=new THREE.Mesh(pg,basic(0xffffff,{map,alphaTest:.42})); sign.name='zombies-incident-placards'; root.add(sign);
 const fg=g(new THREE.BufferGeometry()); fg.setAttribute('position',new THREE.Float32BufferAttribute(floor,3)); fg.setAttribute('color',new THREE.Float32BufferAttribute(tint,4));
 const fm=basic(0xffffff,{vertexColors:true,transparent:true,depthWrite:false,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-2});
 const wash=new THREE.Mesh(fg,fm); wash.name='zombies-incident-practical-pools'; root.add(wash);
 const alarm=new THREE.Color(cosmo?0xd56b39:0xb84828), mains=new THREE.Color(cosmo?0x75b6c7:0x96a779);
 let power=-1;
 function update(dt, on) {
  const target=on?1:0;
  if(power<0)power=target;
  if(Math.abs(target-power)>.002)power+=(target-power)*Math.min(1,Math.max(0,dt)*4);
  else power=target;
  fm.color.copy(alarm).lerp(mains,power);
  fm.opacity=.15+power*.13;
 }
 update(0,!layout.power);
 return {update,dispose:()=>map.dispose(),stats:()=>({sites:sites.length,drawCalls:2,power})};
}
