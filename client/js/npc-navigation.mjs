// Collision-safe, incrementally budgeted A* using the already vendored Yuka heap (MIT).
// Routes belong to individual actors. No global leader, random shoves, or recovery teleports.
import { PriorityQueue } from '../vendor/yuka/build/yuka.module.js';
import { npcHash } from './npc-life-core.mjs';
const finite = p => p && Number.isFinite(p.x) && Number.isFinite(p.z);
const dist = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const key = (x,z) => x + ',' + z;
export function createNpcNavigation({ colliders = () => [], isForbidden = () => false, radius = .48, cellSize = 2, maxVisited = 7000 } = {}) {
  let buckets = new Map(), source = null, count = -1;
  const bucket = 16, pending = new Map();
  const stats = { searches: 0, expanded: 0, failed: 0, replans: 0, queued: 0 };
  function sync() {
    const all = colliders(); if (source === all && count === all.length) return;
    source = all; count = all.length; buckets = new Map();
    for (const c of all) { if (!finite(c) || !Number.isFinite(c.r) || c.r <= 0 || c.h === 0) continue;
      const r = c.r + radius;
      for (let x=Math.floor((c.x-r)/bucket);x<=Math.floor((c.x+r)/bucket);x++) for(let z=Math.floor((c.z-r)/bucket);z<=Math.floor((c.z+r)/bucket);z++) { const k=key(x,z); let b=buckets.get(k); if(!b)buckets.set(k,b=[]); b.push(c); }
    }
  }
  const around = (x,z) => buckets.get(key(Math.floor(x/bucket),Math.floor(z/bucket))) || [];
  function free(p) { if (!finite(p) || Math.abs(p.x)>10000 || Math.abs(p.z)>10000 || isForbidden(p.x,p.z,radius)) return false; for (const c of around(p.x,p.z)) if (dist(p,c)<c.r+radius) return false; return true; }
  function segment(a,b) {
    if (!finite(a)||!finite(b)) return false;
    const d=dist(a,b); if(d>6000)return false; const n=Math.max(1,Math.ceil(d/.65));
    const checked=new Set(),vx=b.x-a.x,vz=b.z-a.z,l2=vx*vx+vz*vz;
    for(let i=0;i<=n;i++){const t=i/n,p={x:a.x+vx*t,z:a.z+vz*t};if(!free(p))return false;
      for(const c of around(p.x,p.z)){if(checked.has(c))continue;checked.add(c);const u=l2?Math.max(0,Math.min(1,((c.x-a.x)*vx+(c.z-a.z)*vz)/l2)):0;if(Math.hypot(c.x-a.x-vx*u,c.z-a.z-vz*u)<c.r+radius)return false;}}
    return true;
  }
  function stand(p, seed=0, max=8) { if(!finite(p)) return null; if(free(p)) return {x:p.x,z:p.z}; for(let r=.5;r<=max;r+=.5)for(let j=0;j<16;j++){const a=j*Math.PI/8+(seed%17)*.09,q={x:p.x+Math.cos(a)*r,z:p.z+Math.sin(a)*r};if(free(q))return q;}return null; }
  function* search(start,goal,id) {
    if(!free(start)||!free(goal))return null;
    if(segment(start,goal))return [goal];
    const size=cellSize, sx=Math.round(start.x/size),sz=Math.round(start.z/size);
    const minX=Math.floor((Math.min(start.x,goal.x)-32)/size),maxX=Math.ceil((Math.max(start.x,goal.x)+32)/size),minZ=Math.floor((Math.min(start.z,goal.z)-32)/size),maxZ=Math.ceil((Math.max(start.z,goal.z)+32)/size);
    const open=new PriorityQueue((a,b)=>a.f-b.f||a.tie-b.tie),prev=new Map(),cost=new Map(),points=new Map(),closed=new Set();
    // Attach the exact starting position to nearby cells without cutting corners.
    for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++){const x=sx+dx,z=sz+dz,p={x:x*size,z:z*size},k=key(x,z);if(!segment(start,p))continue;cost.set(k,dist(start,p));prev.set(k,null);points.set(k,p);open.push({x,z,k,g:cost.get(k),f:cost.get(k)+dist(p,goal),tie:npcHash(id+k)});}
    let expanded=0;
    while(open.length&&expanded<maxVisited){const u=open.pop();if(closed.has(u.k))continue;closed.add(u.k);expanded++;stats.expanded++;const p=points.get(u.k);
      if(dist(p,goal)<size*2&&segment(p,goal)){const route=[goal];for(let k=u.k;k!==null;k=prev.get(k))route.push(points.get(k));route.reverse();return route;}
      for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++){if(!dx&&!dz)continue;const x=u.x+dx,z=u.z+dz,k=key(x,z);if(x<minX||x>maxX||z<minZ||z>maxZ||closed.has(k))continue;const q={x:x*size,z:z*size};if(!segment(p,q))continue;
        const g=u.g+dist(p,q)*(1+(npcHash(id+k)%21)/1000);if(g>=(cost.get(k)??Infinity))continue;cost.set(k,g);prev.set(k,u.k);points.set(k,q);open.push({x,z,k,g,f:g+dist(q,goal),tie:npcHash(id+k)});}
      if(expanded%64===0)yield;
    }return null;
  }
  function agent(id,x,z){return {id,x,z,yaw:0,path:null,index:0,goal:null,status:'idle',retry:0,version:0,waiting:0};}
  function request(a,target,now=0){sync();if(!finite(target))return false;if(a.goal&&dist(a.goal,target)<.15&&['queued','moving','arrived'].includes(a.status))return true;
    a.goal=stand(target,npcHash(a.id));a.path=null;a.index=0;a.version++;pending.delete(a.id);
    if(!a.goal){a.status='unreachable';a.retry=now+3000;stats.failed++;return false;}
    if(!free(a)){a.status='unreachable';a.retry=now+3000;return false;}
    a.status='queued';pending.set(a.id,{a,version:a.version,it:search({x:a.x,z:a.z},a.goal,a.id)});stats.searches++;stats.queued=pending.size;return true;
  }
  function pump(budgetMs=2,now=()=>performance.now()) {sync();const end=now()+budgetMs;let steps=0;
    // Give yielded jobs another turn only after the other queued actors.
    // Limit this pass to its original jobs so rotating a job cannot resume it
    // twice in one pump, even when fewer than eight actors are waiting.
    const initialSize=pending.size;
    for(const [id,job] of pending){
      if(steps>=initialSize||steps>=8||now()>end)break;
      const r=job.it.next();steps++;
      if(r.done){pending.delete(id);const a=job.a;if(a.version!==job.version)continue;a.path=r.value;a.status=r.value?'moving':'unreachable';if(!r.value)stats.failed++;}
      else {pending.delete(id);pending.set(id,job);}
    }
    stats.queued=pending.size;
  }
  function advance(a,dt,speed=1.3,now=0){sync();if(!Number.isFinite(dt)||dt<=0)return a;dt=Math.min(dt,.1);if(a.status!=='moving'||!a.path)return a;
    let remaining=Math.max(0,speed)*dt;
    while(a.index<a.path.length&&remaining>0){const p=a.path[a.index],d=dist(a,p);if(d<.03){a.index++;continue;}const step=Math.min(d,remaining),n={x:a.x+(p.x-a.x)/d*step,z:a.z+(p.z-a.z)/d*step};
      if(!segment(a,n)){a.status='blocked';a.path=null;a.retry=now+800+(npcHash(a.id)%700);stats.replans++;break;}
      a.yaw=Math.atan2(n.x-a.x,n.z-a.z);a.x=n.x;a.z=n.z;remaining-=step;if(step>=d-.001)a.index++;
    }
    if(a.path&&a.index===a.path.length)a.status='arrived';return a;
  }
  function retry(a,now){if(!['blocked','unreachable'].includes(a.status)||now<a.retry||!a.goal)return false;a.retry=now+5000;return request(a,a.goal,now);}
  function cancel(a){pending.delete(a.id);a.path=null;a.status='idle';a.goal=null;a.version++;}
  sync();return {agent,request,advance,pump,retry,cancel,free,stand,segment,stats,invalidate(){source=null;sync();}};
}
