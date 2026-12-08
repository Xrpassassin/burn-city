import { trainingLevel } from './roost-training-core.mjs';

export const LANES = 4;
export const COURSE = Object.freeze([
  Object.freeze({skill:'speed', name:'Dirt straight', end:39, pace:7.8}),
  Object.freeze({skill:'swimming', name:'Tidewater canal', end:72, pace:5.9}),
  Object.freeze({skill:'flying', name:'Breakwater flight', end:109, pace:8.6}),
  Object.freeze({skill:'climbing', name:'Cargo-net climb', end:126, pace:4.4}),
  Object.freeze({skill:'speed', name:'Home straight', end:140, pace:7.8})
]);
export const FINISH=COURSE.at(-1).end;
export const segmentAt=p=>COURSE.find(s=>p<s.end)??COURSE.at(-1);
export const laneX=lane=>(1.5-lane)*1.65;
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
// These are persistent game-character identities, not randomly named bots
// or token-backed ownership. Their looks and specialties follow them between
// the public house race and a player's practice race.
export const NPC_RACE_BIRDS=Object.freeze([
  {key:'rusty',trainer:'Dockhand Nessa',name:'Rusty',style:'Early sprinter',strength:5,aggression:.27,sprint:.85,feathers:0xb65837,coat:0x344657,levels:{speed:2,swimming:0,flying:0,climbing:1}},
  {key:'skipper',trainer:'Ember Bartender',name:'Skipper',style:'Patient swimmer',strength:6,aggression:.18,sprint:.48,feathers:0xe5c08e,coat:0x693b34,levels:{speed:0,swimming:2,flying:1,climbing:0}},
  {key:'crowbar',trainer:'Blackbeard',name:'Crowbar',style:'Scrappy flyer',strength:8,aggression:.88,sprint:.58,feathers:0x51495a,coat:0x30303a,levels:{speed:0,swimming:0,flying:2,climbing:1}},
  {key:'mooncomb',trainer:'Lookout Rook',name:'Mooncomb',style:'Late closer',strength:5,aggression:.35,sprint:.34,feathers:0xe6e4df,coat:0x354b45,levels:{speed:1,swimming:1,flying:0,climbing:2}}
].map(entry=>Object.freeze({...entry,levels:Object.freeze(entry.levels)})));

export function newRace({bird, xp, manual=false, seed=1, house=false}={}) {
  const state={t:-3,manual:!house&&manual,house,originalSeed:seed>>>0||1,seed:seed>>>0||1,finish:[],events:[],birds:[]};
  const player={name:bird?.name||'Deckhand',style:manual?'Manual':'Autopilot',strength:clamp(Number(bird?.stats?.power)||5,1,12),aggression:.55,sprint:.55,
    levels:Object.fromEntries(['speed','swimming','flying','climbing','stamina'].map(k=>[k,trainingLevel(xp,k)]))};
  const first=Math.floor(random(state)*NPC_RACE_BIRDS.length);
  const roster=Array.from({length:house?LANES:LANES-1},(_,n)=>NPC_RACE_BIRDS[(first+n)%NPC_RACE_BIRDS.length]);
  state.birds=(house?roster:[player,...roster]).map((base,id)=>{
    const lane=(id+1)%LANES;
    return {...base,id,p:0,lane,x:laneX(lane),energy:1,boost:0,stun:0,cooldown:0,decisionAt:0,paceBias:base.trainer? .94+random(state)*.09:1,
      peckAt:-9,peckDir:0,finishedAt:null};
  });
  return state;
}
function random(s){
  s.seed=(Math.imul(s.seed,1664525)+1013904223)>>>0;
  return s.seed/4294967296;
}
function emit(s,event){s.events.push({...event,t:s.t});if(s.events.length>40)s.events.shift();}
function rival(s,b,side){
  return s.birds.filter(t=>t!==b&&t.finishedAt===null&&t.lane===b.lane+side&&
    Math.abs(t.x-b.x)>=.85&&Math.abs(t.x-b.x)<=2.15&&Math.abs(t.p-b.p)<=2.25)
    .sort((a,c)=>Math.abs(a.p-b.p)-Math.abs(c.p-b.p))[0];
}
function peck(s,b,side){
  if(b.cooldown>0||b.stun>0)return false;
  b.peckAt=s.t;b.peckDir=side;b.cooldown=1.65;
  const target=rival(s,b,side);
  if(!target){if(!s.house&&b.id===0)emit(s,{from:b.id,kind:'miss'});return false;}
  const margin=target.strength-b.strength;
  const counter=margin>0&&target.stun===0&&target.cooldown<.4&&random(s)<Math.min(.72,.25+margin*.075);
  if(counter){b.stun=Math.max(b.stun,.8);target.cooldown=1;target.peckAt=s.t;target.peckDir=-side;}
  else target.stun=Math.max(target.stun,.7);
  emit(s,{from:b.id,to:target.id,kind:counter?'counter':'peck'});
  return true;
}
function moveLane(b,side){b.lane=clamp(b.lane+side,0,LANES-1);}
function sprint(b){if(b.energy>=.28&&b.boost===0&&b.stun===0)b.boost=1.22;}
export function manualAction(s,action){
  const b=s.birds[0];
  if(!s.manual||s.t<0||b.finishedAt!==null)return false;
  switch(action){
    case 'left': moveLane(b,-1);return true;
    case 'right': moveLane(b,1);return true;
    case 'boost': sprint(b);return true;
    case 'peckLeft': return peck(s,b,-1);
    case 'peckRight': return peck(s,b,1);
    default:return false;
  }
}
function decide(s,b){
  if(s.t<b.decisionAt||b.stun>0)return;
  b.decisionAt=s.t+.3+random(s)*.4;
  const seg=segmentAt(b.p), level=b.levels[seg.skill]||0;
  const closing=b.p>109, early=b.p<35;
  const roll=random(s), aggressive=b.aggression*(closing?1.35:1);
  const neighbours=[-1,1].map(side=>[side,rival(s,b,side)]).filter(([,target])=>target)
    .sort(([,x],[,y])=>y.p-x.p);
  const attack=neighbours.find(([,t])=>t.p>=b.p-.7&&(b.strength+1>=t.strength||roll<aggressive*.24));
  if(attack&&b.cooldown===0&&roll<aggressive){peck(s,b,attack[0]);return;}
  if(neighbours.some(([,t])=>t.aggression>.7&&t.strength>b.strength)&&roll<.5){
    const safer=[-1,1].find(side=>b.lane+side>=0&&b.lane+side<LANES&&!rival(s,b,side));
    if(safer)moveLane(b,safer);
  }else if(!attack&&roll<aggressive*.19&&Math.abs(b.x-laneX(b.lane))<.2){
    const target=s.birds.filter(t=>t!==b&&t.finishedAt===null&&t.p>b.p&&t.p-b.p<4&&Math.abs(t.lane-b.lane)>=2).sort((a,c)=>a.p-c.p)[0];
    if(target)moveLane(b,Math.sign(target.lane-b.lane));
  }
  const earlyBias=b.style==='Early sprinter'?(early?.28:-.18):b.style==='Late closer'?(closing?.28:-.16):0;
  const swimmerBias=b.style==='Patient swimmer'?(seg.skill==='swimming'?.28:-.17):0;
  const paceChance=b.sprint*.35+earlyBias+swimmerBias+(closing?.23:0)+(level>=2?.10:0);
  if((closing||earlyBias>0||b.energy>.56)&&random(s)<paceChance)sprint(b);
}

export function tickRace(s,seconds){
  const dt=clamp(Number.isFinite(seconds)?seconds:0,0,.08);
  if(!dt||s.finish.length===s.birds.length)return s;
  const before=s.t;
  s.t+=dt;
  if(s.t<=0)return s;
  const step=s.t-Math.max(0,before);
  const arrivals=[];
  const live=s.birds.filter(b=>b.finishedAt===null);
  for(const b of live)for(const timer of ['boost','stun','cooldown'])b[timer]=Math.max(0,b[timer]-step);
  for(const b of live)if(!s.manual||b.id!==0)decide(s,b);
  for(const b of live){
    b.x+=(laneX(b.lane)-b.x)*(1-Math.exp(-11*step));
    const leg=segmentAt(b.p), stamina=b.levels.stamina||0, boosted=b.boost>0;
    const pace=leg.pace*b.paceBias*(1+(b.levels[leg.skill]||0)*.115)*
      (boosted?1.29:1)*(b.stun>0?.61:1)*(b.energy<.12?.90:1);
    b.energy=clamp(b.energy+step*(boosted?-.29+stamina*.025:.11+stamina*.02),0,1);
    const p=b.p+step*pace;
    if(p>=FINISH){b.finishedAt=s.t-(p-FINISH)/pace;arrivals.push(b);}
    b.p=Math.min(p,FINISH);
  }
  arrivals.sort((a,b)=>a.finishedAt-b.finishedAt||a.id-b.id);
  s.finish.push(...arrivals.map(b=>b.id));
  return s;
}
export function raceOrder(s){
  return [...s.finish,...s.birds.filter(b=>b.finishedAt===null).sort((a,b)=>b.p-a.p||a.id-b.id).map(b=>b.id)];
}
