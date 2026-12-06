import { addCargo, getShipStats, ITEMS } from './pilot-market.mjs';
import { spaceDirection } from '../js/space-roam-core.mjs';

const cap = (x, min, max) => Math.max(min, Math.min(max, Number.isFinite(x) ? x : 0));
const profiles = Object.freeze({
  iron: { force: .64, time: 8.1, floor: .57, core: false },
  cobalt: { force: .88, time: 10.4, floor: .48, core: true },
  iridium: { force: 1.14, time: 12.8, floor: .40, core: true }
});
export function drillAligned(f, site) {
  const x=site.x-f.x,y=site.y-f.y,z=site.z-f.z, range=Math.hypot(x,y,z);
  if(range<.001)return true;
  const facing=spaceDirection(f.yaw,f.pitch);
  return (x*facing.x+y*facing.y+z*facing.z)/range>=.89;
}
export function startDrill(ore, units, tool=1, crew=0, seed=0) {
  if(!Object.hasOwn(profiles,ore)||!Number.isInteger(units)||units<1||!(tool>0))return null;
  return {ore,units,tool:cap(tool,1,4),crew:cap(crew,0,.65),seed:cap(seed,0,2000),t:0,x:0,y:0,vx:0,vy:0,
    depth:0,integrity:1,radius:.82,loose:0,core:false,status:'cutting',strain:0};
}
export function stepDrill(s, input, delta) {
  if(!s||s.status!=='cutting'||!Number.isFinite(delta)||delta<=0)return s;
  const dt=Math.min(delta,.06),p=profiles[s.ore],t=s.t+dt;
  const force=p.force*(.75+.77*s.depth)/(1+(s.tool-1)*.23+s.crew*.34);
  // Rotating inclusions and two interference beats: deterministic, playable with one thumb.
  const phase=s.seed+t*(2.14+.7*s.depth);
  const dx=(Math.cos(phase)*.55+Math.sin(t*.73+s.seed*1.3)*.78)*force;
  const dy=(Math.sin(phase*1.12)*.6+Math.cos(t*.86+s.seed*.61)*.75)*force;
  const ix=cap(input?.x,-1,1),iy=cap(input?.y,-1,1);
  const drag=Math.exp(-dt*(2.1+(s.tool-1)*.16));
  let vx=(s.vx+dt*(ix*3.1+dx))*drag,vy=(s.vy+dt*(iy*3.1+dy))*drag;
  let x=cap(s.x+vx*dt,-1.27,1.27),y=cap(s.y+vy*dt,-1.27,1.27);
  if(Math.abs(x)>=1.27)vx=0;if(Math.abs(y)>=1.27)vy=0;
  const radius=.82-(.82-p.floor)*s.depth+(s.tool-1)*.028;
  const error=Math.hypot(x,y);
  const outside=error>radius;
  const strain=cap(s.strain+dt*(outside ? 1.8 : -1.24),0,1);
  const integrity=cap(s.integrity-dt*(outside ? (.27+Math.min(.7,(error-radius)*.53))*(1-.17*s.crew) : 0),0,1);
  const quality=outside ? 0 : .62+.38*cap(1-error/radius,0,1);
  const depth=cap(s.depth+dt*quality*(1+(s.tool-1)*.20+s.crew*.28)/p.time,0,1);
  const status=integrity<=0?'fracture':depth>=1?'complete':'cutting';
  // Ore is loose until retracted or completed. Fractures cost only this attempt.
  const loose=status==='fracture'?0:Math.min(s.units,Math.floor(depth*s.units+1e-7));
  const core=status==='complete'&&p.core&&integrity>=.38;
  return {...s,t,x,y,vx,vy,depth,integrity,radius,loose,core,status,strain};
}

export function stowableOre(market, ore) {
  const hold=getShipStats(market),volume=ITEMS[ore]?.volume;
  return volume ? Math.max(0,Math.floor((hold.cargoLimit-hold.cargoUsed)/volume)) : 0;
}
export function settleDrill(s, market) {
  if(s.status==='fracture')return {market,ore:0,core:false,spent:s.units};
  const number=Math.min(s.loose,stowableOre(market,s.ore));
  const load=number>0?addCargo(market,s.ore,number):null;
  let next=load?.ok ? load.state : market;
  const core=s.core?addCargo(next,'intact-core',1):null;
  if(core?.ok)next=core.state;
  const ore=load?.ok?number:0;
  return {market:next,ore,core:!!core?.ok,spent:s.status==='complete'?s.units:ore};
}
