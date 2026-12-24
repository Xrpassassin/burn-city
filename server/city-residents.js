'use strict';
// Preview only: two existing named residents, bounded shared room routes,
// no damage/reward state. Re-use the authoritative city footprint.
const { layout, mapped, cityBlocked } = require('./city-blockers');
const REACTION_MS=3500;
const ROUTES=Object.freeze([
  Object.freeze({id:'calloway',x0:-9,z0:54,x1:-6,z1:54,leg:3750,rest:2300}),
  // Dex is a city trekker: north/south on the opposite side of the spawn
  // plaza, with a different walking/rest rhythm, never over Calloway's route.
  Object.freeze({id:'dex',x0:4,z0:54,x1:4,z1:57.5,leg:4200,rest:1700})
]);
const p=(x,z)=>({x,y:0,z});
const lerp=(a,b,k)=>a+(b-a)*k;
function checkedRoute({route=ROUTES[0],map=mapped,blocked=cityBlocked}={}) {
  const {x0,z0,x1,z1}=route,dx=x1-x0,dz=z1-z0,len=Math.hypot(dx,dz);
  if(!len)return false;
  const steps=Math.ceil(len/.25);
  for(let i=0;i<=steps;i++) for(const ox of [-.35,0,.35]) for(const oz of [-.35,0,.35])
    if(!map(p(lerp(x0,x1,i/steps)+ox,lerp(z0,z1,i/steps)+oz)))return false;
  return ![-.35,0,.35].some(d=>blocked(p(x0-d*dz/len,z0+d*dx/len),p(x1-d*dz/len,z1+d*dx/len)));
}
function makeResidents(mark,{view=layout,map=mapped,blocked=cityBlocked,now=Date.now()}={}) {
  let version=null,revision=0,t=now;
  const started=now,actors=ROUTES.map(route=>({route,valid:false,key:'',row:null,paused:0,reaction:null}));
  function tick(at) {
    t=Math.max(t,at);
    const v=view().v, changed=v!==version;version=v;
    let dirty=false;
    for(const a of actors){
      const {route:r}=a;
      if(changed)a.valid=checkedRoute({route:r,map,blocked});
      if(a.reaction && t>=a.reaction.until){a.paused+=a.reaction.until-a.reaction.at;a.reaction=null;}
      let row=null;
      if(a.valid){
        const phase=((a.reaction?a.reaction.at:t)-started-a.paused)%(2*(r.leg+r.rest)),forward=phase<r.leg+r.rest,leg=forward?phase:phase-r.leg-r.rest;
        const k=Math.min(1,leg/r.leg),f=forward?k:1-k;
        const x=Math.round(lerp(r.x0,r.x1,f)*10)/10,z=Math.round(lerp(r.z0,r.z1,f)*10)/10;
        const yaw=forward?Math.atan2(r.x1-r.x0,r.z1-r.z0):Math.atan2(r.x0-r.x1,r.z0-r.z1);
        row=[r.id,x,0,z,a.reaction?a.reaction.yaw:yaw,a.reaction?0:leg<r.leg?1:0];
      }
      const next=JSON.stringify([row,!!a.reaction]);
      if(next!==a.key){a.key=next;a.row=row?[...row,++revision,a.reaction?'startled':'normal']:null;dirty=true;}
    }
    if(dirty)mark();
  }
  function confront(id,pos,at) {
    tick(at);
    const a=actors.find(a=>a.route.id===id),r=a?.row;
    if(!r||a.reaction||!pos||![pos.x,pos.y,pos.z].every(Number.isFinite)||!map(pos)||Math.abs(pos.y-r[2])>.7||Math.hypot(pos.x-r[1],pos.z-r[3])>2.4||blocked(pos,{x:r[1],y:r[2],z:r[3]}))return false;
    a.reaction={at:t,until:t+REACTION_MS,yaw:Math.atan2(pos.x-r[1],pos.z-r[3])};
    tick(t);return true;
  }
  tick(now);
  return {tick,confront,snapshot:()=>actors.filter(a=>a.row).map(a=>a.row.slice())};
}
module.exports={makeResidents,checkedRoute,ROUTES};
