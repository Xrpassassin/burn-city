'use strict';
// Preview only: one existing named resident, one shared room route, no damage/reward state.
// Only the room’s validated INFAMOUS interaction can change reaction state. Re-use the authoritative city footprint.
const { layout, mapped, cityBlocked } = require('./city-blockers');
const ID='calloway', X0=-9, X1=-6, Z=54, LEG=3750, REST=2300, PERIOD=2*(LEG+REST), REACTION_MS=3500;
const p=(x,z=Z)=>({x,y:0,z});
function checkedRoute({map=mapped,blocked=cityBlocked}={}) {
  for(let x=X0;x<=X1;x+=.25) for(const dx of [-.35,0,.35]) for(const dz of [-.35,0,.35])
    if(!map(p(x+dx,Z+dz)))return false;
  return ![-.35,0,.35].some(dz=>blocked(p(X0,Z+dz),p(X1,Z+dz)));
}
function makeResidents(mark,{view=layout,map=mapped,blocked=cityBlocked,now=Date.now()}={}) {
  let rows=[],version=null,valid=false,key='',revision=0,t=now,paused=0,reaction=null;
  const started=now;
  function tick(at) {
    t=Math.max(t,at);
    const v=view().v;
    if(v!==version){valid=checkedRoute({map,blocked});version=v;}
    if(reaction && t>=reaction.until){paused+=reaction.until-reaction.at;reaction=null;}
    let row=null;
    if(valid){
      const phase=((reaction?reaction.at:t)-started-paused)%PERIOD,forward=phase<LEG+REST,leg=forward?phase:phase-LEG-REST;
      const k=Math.min(1,leg/LEG);
      const x=Math.round((forward?X0+(X1-X0)*k:X1-(X1-X0)*k)*10)/10;
      row=[ID,x,0,Z,reaction?reaction.yaw:forward?Math.PI/2:-Math.PI/2,reaction?0:leg<LEG?1:0];
    }
    const next=JSON.stringify([row,!!reaction]);
    if(next!==key){key=next;rows=row?[[...row,++revision,reaction?'startled':'normal']]:[];mark();}
  }
  function confront(id,pos,at) {
    tick(at);
    const r=rows[0];
    if(id!==ID||!r||reaction||!pos||![pos.x,pos.y,pos.z].every(Number.isFinite)||!map(pos)||Math.abs(pos.y-r[2])>.7||Math.hypot(pos.x-r[1],pos.z-r[3])>2.4||blocked(pos,{x:r[1],y:r[2],z:r[3]}))return false;
    reaction={at:t,until:t+REACTION_MS,yaw:Math.atan2(pos.x-r[1],pos.z-r[3])};
    tick(t);return true;
  }
  tick(now);
  return {tick,confront,snapshot:()=>rows.map(r=>r.slice())};
}
module.exports={makeResidents,checkedRoute};
