'use strict';
// Preview only: one existing named resident, one shared room route, no damage/reward state.
// No client packet can change these rows. Re-use the authoritative city footprint.
const { layout, mapped, cityBlocked } = require('./city-blockers');
const ID='calloway', X0=-9, X1=-6, Z=54, LEG=3750, REST=2300, PERIOD=2*(LEG+REST);
const p=(x,z=Z)=>({x,y:0,z});
function checkedRoute({map=mapped,blocked=cityBlocked}={}) {
  for(let x=X0;x<=X1;x+=.25) for(const dx of [-.35,0,.35]) for(const dz of [-.35,0,.35])
    if(!map(p(x+dx,Z+dz)))return false;
  return ![-.35,0,.35].some(dz=>blocked(p(X0,Z+dz),p(X1,Z+dz)));
}
function makeResidents(mark,{view=layout,map=mapped,blocked=cityBlocked,now=Date.now()}={}) {
  let rows=[],version=null,valid=false,key='',revision=0,t=now;
  const started=now;
  function tick(at) {
    t=Math.max(t,at);
    const v=view().v;
    if(v!==version){valid=checkedRoute({map,blocked});version=v;}
    let row=null;
    if(valid){
      const phase=(t-started)%PERIOD,forward=phase<LEG+REST,leg=forward?phase:phase-LEG-REST;
      const k=Math.min(1,leg/LEG);
      const x=Math.round((forward?X0+(X1-X0)*k:X1-(X1-X0)*k)*10)/10;
      row=[ID,x,0,Z,forward?Math.PI/2:-Math.PI/2,leg<LEG?1:0];
    }
    const next=JSON.stringify(row);
    if(next!==key){key=next;rows=row?[[...row,++revision]]:[];mark();}
  }
  tick(now);
  return {tick,snapshot:()=>rows.map(r=>r.slice())};
}
module.exports={makeResidents,checkedRoute};
