export const TRACKS=Object.freeze({
  speed:Object.freeze({name:'Deck Dash',skill:'Running',beats:[2,3.2,4.55,5.72,6.97,8.1,9.33,10.45]}),
  swimming:Object.freeze({name:'Canal Current',skill:'Swimming',beats:[1.8,3.1,4.88,6.1,7.72,9.55,10.9,12.4]}),
  flying:Object.freeze({name:'Gull’s Gap',skill:'Flying',beats:[2.19,3.9,5.08,6.72,8.25,9.44,11.1,12.9]}),
  climbing:Object.freeze({name:'Cargo Net',skill:'Climbing',beats:[2.25,3.68,4.98,6.4,8.1,9.56,10.92,12.65]}),
  agility:Object.freeze({name:'Crate Slalom',skill:'Agility',beats:[2,2.92,4.48,5.33,6.95,7.83,9.45,10.32]}),
  stamina:Object.freeze({name:'Long Haul',skill:'Stamina',beats:[2,3.65,5.3,6.95,8.6,10.25,11.9,13.55,15.2,16.85]}),
});
const keys=Object.keys(TRACKS);
const JUMP=.70;
const actionLength=id=>id==='swimming'?.38:id==='flying'?1.05:id==='climbing'?.85:JUMP;
const cap=(n,min,max)=>Math.min(max,Math.max(min,n));
export const trainingStats = source => Object.fromEntries(keys.map(k=>{
  const n=source?.[k];
  return [k,Number.isInteger(n)?cap(n,0,24):0];
}));
export function combinedTraining(earned, paid){
  const a=trainingStats(earned),b=trainingStats(paid);
  return Object.fromEntries(keys.map(k=>[k,cap(a[k]+b[k],0,24)]));
}
export const trainingLevel = (xp,key) => Math.floor((trainingStats(xp)[key]??0)/8);
export function newRun(id) {
  if(!Object.hasOwn(TRACKS,id))throw new RangeError('Unknown training lane');
  return {id,time:0,jumped:-3,cleared:0,hits:0,index:0,done:false};
}
export function jumpRun(run) {
  return run&&!run.done&&run.time-run.jumped>=actionLength(run.id) ? {...run,jumped:run.time}:run;
}
export function jumpHeight(run, at=run.time) {
  const t=cap((at-run.jumped)/actionLength(run.id),0,1);
  return 4*t*(1-t);
}
export function tickTraining(run, seconds) {
  if(run.done)return run;
  const next={...run,time:run.time+cap(Number.isFinite(seconds)?seconds:0,0,.12)}, beats=TRACKS[run.id].beats;
  while(next.index<beats.length&&next.time>=beats[next.index]){
    if(jumpHeight(next,beats[next.index])>=(run.id==='swimming'?.76:run.id==='flying'?.69:run.id==='climbing'?.72:.52))next.cleared++;
    else next.hits++;
    next.index++;
  }
  next.done=next.time>=beats.at(-1)+.58;
  return next;
}
export function awardTraining(xp, finishedRun) {
  const clean=trainingStats(xp);
  if(!finishedRun?.done||!Object.hasOwn(TRACKS,finishedRun.id))return clean;
  const earned=Number.isInteger(finishedRun.cleared)?cap(finishedRun.cleared,0,TRACKS[finishedRun.id].beats.length):0;
  clean[finishedRun.id]=cap(clean[finishedRun.id]+earned,0,24);
  return clean;
}

// Only the local practice bird opts in. No ranked result, wallet or purchase
// reads browser training data.
export function withTraining(bird,xp) {
  return {...bird,stats:{...bird.stats,speed:bird.stats.speed+trainingLevel(xp,'speed'),
    stamina:bird.stats.stamina+trainingLevel(xp,'stamina')},
    practiceEvasion:trainingLevel(xp,'agility')*.035};
}
