import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {incidentPlaqueCopy,planIncidentSites,planIncidentGraffiti} from './zombies-map-incident.mjs';
const require=createRequire(import.meta.url);
const {Room}=require('../../server/game');
const Cod=require('../../server/cod');
let checked=0;
for(const name of ['refinery','cosmodrome','procedural'])for(let i=0;i<(name==='procedural'?20:1);i++){
 const room=new Room('incident-'+name+i,'zombie',name==='refinery'?'refinery':null);
 if(name==='cosmodrome')room.mapId='cosmodrome';
 if(name==='procedural')room.seedT=i+9827;
 room.reset(); Cod.bind(room);
 const layout=Cod.layout(), snapshot=JSON.stringify(layout); checked++;
 for(const low of [false,true]){
  const sites=planIncidentSites(layout,low);
  assert.ok(sites.length>0&&sites.length<=(low?8:14));
  assert.equal(sites.length,new Set(sites.map(s=>s.zone)).size);
  assert.deepEqual(sites,planIncidentSites(layout,low));
  for(const s of sites){
   assert.equal(layout.grid[s.r][s.c],s.zone,'sign is mounted within its assigned room');
   assert.equal(layout.grid[s.r+s.dr][s.c+s.dc],-1,'sign attaches to a real wall');
  }
  const paint=planIncidentGraffiti(layout,sites);
  if(paint) {
   assert.ok(sites.includes(paint.site),'no extra wall mounting point');
   assert.notEqual(paint.site.zone,0,'always keep spawn directions');
   assert.ok(!['MAINS CONTROL','INFERNO FORGE','TELEMETRY'].includes(incidentPlaqueCopy(layout,paint.site)[0]),'leave important room markers intact');
   assert.deepEqual(paint,planIncidentGraffiti(layout,sites),'stable graffiti placement and copy');
  }
  const fallback=layout.power||layout.forge;
  const zone=layout.grid[Math.floor(fallback.z/layout.cell+layout.gh/2)][Math.floor(fallback.x/layout.cell+layout.gw/2)];
  const note=incidentPlaqueCopy(layout,{zone:0,theme:'spawn'})[1];
  assert.equal(note,(layout.power?'POWER / ':'FORGE / ')+layout.zones[zone].n.toUpperCase(),'spawn plaque calls out a real station room');
 }
 assert.equal(JSON.stringify(layout),snapshot,'scenery does not mutate collision, routes or stations');
}
console.log('Original Zombies incident dressing: '+checked+' layouts, both budgets, stable real-wall mounting and station signs');
