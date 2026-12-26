// Existing city citizen rigs + AION observations, using a small authored
// waterfront walk. No network or renderer dependency in this route module.
import { chooseNpcPlace } from './npc-life-core.mjs';
import {BEACH_PEDESTRIAN} from './beach-vehicle-clearance.mjs';

export const BEACH_VISITORS=Object.freeze([
 Object.freeze({id:'beach-lyra',name:'Lyra Vale',modelId:'athletic-black',role:'traveler',personality:'Curious, friendly waterfront photographer who enjoys quiet shore walks.',activity:'Watching the waterfront',lane:-1.15,delay:0,speed:1.25,stops:[18,24],dialogue:['The towers look different from down here.','I like finding a quieter spot along the water.']}),
 Object.freeze({id:'beach-owen',name:'Owen Hart',modelId:'trekker',role:'traveler',personality:'Calm, patient trail walker who prefers a clear path and keeps an eye on the weather.',activity:'Enjoying the shoreline walk',lane:0,delay:2,speed:1.18,stops:[16,22],dialogue:['The walk down to the water is the best part.','A little room on the path makes the walk better.']}),
 Object.freeze({id:'beach-mira',name:'Mira Lane',modelId:'casual-w',role:'traveler',personality:'Warm, observant visitor who enjoys people-watching, fishing stories, and meeting neighbors.',activity:'Looking out across the lake',lane:1.15,delay:4,speed:1.3,stops:[19,24],dialogue:['Have you tried the fishing pier nearby?','I come down here to watch the boats.']})
]);
const {start:START,maxZ:END,halfWidth:HALF,minZ:MIN,radius:BODY}=BEACH_PEDESTRIAN, RETURN=56, DEPART=80, CYCLE=100;
const scalar=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const finite=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.z);
export function createBeachVisitorWorld({origin,dir,side,isDry=()=>true,colliders=[],clock=()=>0}){
 if(!finite(origin)||!finite(dir)||!finite(side)||Math.abs(Math.hypot(dir.x,dir.z)-1)>.01||Math.abs(Math.hypot(side.x,side.z)-1)>.01||Math.abs(dir.x*side.x+dir.z*side.z)>.01)return null;
 const point=(lane,z)=>({x:origin.x+side.x*lane+dir.x*z,z:origin.z+side.z*lane+dir.z*z});
 const local=p=>({x:(p.x-origin.x)*side.x+(p.z-origin.z)*side.z,z:(p.x-origin.x)*dir.x+(p.z-origin.z)*dir.z});
 const safe=p=>{
   if(!finite(p))return false;const q=local(p);
   return Math.abs(q.x)<=HALF&&q.z>=MIN&&q.z<=END&&isDry(p.x,p.z)&&!colliders.some(c=>c.r>0&&Math.hypot(p.x-c.x,p.z-c.z)<c.r+BODY);
 };
 const segment=(a,b)=>{if(!safe(b))return false;const d=scalar(a,b),n=Math.max(1,Math.ceil(d/.3));for(let i=0;i<=n;i++){const k=i/n;if(!safe({x:a.x+(b.x-a.x)*k,z:a.z+(b.z-a.z)*k}))return false;}return true;};
 const profiles=BEACH_VISITORS.filter(p=>segment(point(p.lane,START),point(p.lane,Math.min(...p.stops))));
 if(!profiles.length)return null;
 return {point,local,safe,segment,profiles,clock,yaw:Math.atan2(dir.x,dir.z),height:.12};
}
export function beachDestination(profile,mind,world,avoid=null){
 const choices=profile.stops.map((z,i)=>({id:'beach:'+profile.id+':'+i,...world.point(profile.lane,z),zAlong:z,activity:profile.activity}))
   .filter(p=>p.id!==avoid&&world.segment(world.point(profile.lane,START),p));
 return (mind&&chooseNpcPlace(mind,choices,'beach'))||choices[0]||null;
}
export function beachVisitPhase(seconds,profile){
 if(!Number.isFinite(seconds))return {cycle:0,stage:'away',phase:0};
 const cycle=Math.floor(seconds/CYCLE),phase=((seconds%CYCLE)+CYCLE)%CYCLE,arrival=20+profile.delay;
 return {cycle,phase,stage:phase<arrival||phase>=DEPART?'away':phase<RETURN?'visit':'return',arrival};
}

// Choose a goal from the actual bounded mind. A changed hazard can induce a
// detour, but every destination and step stays in the same pedestrian lane.
export function updateBeachVisitor(a,world,time,chat,observe=()=>{}){
 const profile=a.beach,phase=beachVisitPhase(time,profile),start=world.point(profile.lane,START);
 if(a.hidden){
   if(phase.stage!=='visit'||a.beachCycle===phase.cycle)return false;
   const target=beachDestination(profile,a.mind,world);if(!target)return false;
   const elapsed=Math.max(0,phase.phase-phase.arrival),z=START+Math.min(target.zAlong-START,elapsed*profile.speed);
   const p=world.point(profile.lane,z);
   a.x=p.x;a.z=p.z;a.y=world.height;a.yaw=world.yaw;a.init=true;a.ptx=undefined;a.ptz=undefined;a.v=0;
   a.hidden=false;a.beachCycle=phase.cycle;a.beachTarget=target;a.beachReturning=false;a.beachObserved=false;
 }
 if(phase.stage!=='visit'||a.beachCycle!==phase.cycle)a.beachReturning=true;
 // The existing AION perception layer reports witnessed incidents as lifeAvoid.
 // Retreat rather than selecting another viewpoint on the same exposed path.
 if(!a.beachReturning&&a.lifeAvoid===a.beachTarget?.id){a.lifeAvoid=null;a.beachReturning=true;}
 const goal=a.beachReturning?{id:'beach:arrival',...start,activity:'Heading back to the parking area'}:a.beachTarget;
 if(!goal)return false;
 // If authored geometry changes, never walk toward a now-invalid destination.
 // A blocked exterior route is observed and the next visit can choose a clearer stop.
 if(!a.beachReturning&&!world.safe(goal)){
   observe(a.mind,'blocked',goal.id);a.beachReturning=true;return updateBeachVisitor(a,world,time,chat,observe);
 }
 const d=scalar(a,goal);
 if(a.beachReturning&&d<.3&&a.v<.25&&!chat){a.hidden=true;a.walkWeight=0;a.arrived=false;a.v=0;return false;}
 a.lifeAnchor={id:goal.id,x:goal.x,z:goal.z};a.arrived=!a.beachReturning&&d<.4;
 a.lifeState=a.beachReturning?'Heading back to the parking area':a.arrived?profile.activity:'Walking to the beach';
 a.lifeTarget={...goal,activity:a.lifeState};
 if(a.arrived&&!a.beachObserved){
   a.beachObserved=true;observe(a.mind,'visit',goal.id);
 }
 // Chat pauses the route; ordinary citizen pose turns toward the player.
 a.n.x=chat?a.x:goal.x;a.n.z=chat?a.z:goal.z;
 a.n.yaw=chat?a.yaw:a.beachReturning?world.yaw+Math.PI:world.yaw;
 return true;
}
