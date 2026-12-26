// Pure preview contracts: no mutation endpoints, credentials, or authority.
export const TOWER = Object.freeze({ footprint: 28, height: 94, deckY: 72, roomRadius: 12, entry: Object.freeze({x:0,z:19}), spawn: Object.freeze({x:0,z:9}) });
export const STATIONS = Object.freeze([
  {id:'city',name:'City operations',x:-7,z:-5,desc:'Game-server health and connected player totals.'},
  {id:'release',name:'Deployment integrity',x:7,z:-5,desc:'Reported runtime revision and deployment source.'},
  {id:'supervisor',name:'Prometheus',x:0,z:-7,desc:'Physical representation of the future supervisor. No AI connection yet.'},
  {id:'policy',name:'Authority boundary',x:7,z:5,desc:'Read-only until a separate authenticated control service is approved.'},
  {id:'proposals',name:'Citizen proposal desk',x:-7,z:5,desc:'Draft ideas for future city improvements. All submissions are untrusted; review is mandatory.'},
].map(Object.freeze));
export const OBSTACLES = Object.freeze([...STATIONS.map(s=>Object.freeze({x:s.x,z:s.z,r:1.55})),Object.freeze({x:0,z:0,r:3.1})]);
export const READ_ROUTES = Object.freeze(['/health','/api/deploy-version']);
export function stepPlayer(p,dx,dz,dt) {
  if (![p.x,p.z,dx,dz,dt].every(Number.isFinite)) return {...TOWER.spawn};
  const n=Math.hypot(dx,dz),scale= Math.min(Math.max(dt,0),.1)*4.2/Math.max(1,n);
  const legal=(x,z)=>Math.hypot(x,z)<=TOWER.roomRadius-.45 && OBSTACLES.every(o=>Math.hypot(x-o.x,z-o.z)>=o.r);
  let x=p.x,z=p.z;
  if(legal(x+dx*scale,z)) x+=dx*scale;
  if(legal(x,z+dz*scale)) z+=dz*scale;
  return {x,z};
}
export function nearbyStation(p,range=3.2) {
  return STATIONS.map(s=>({s,d:Math.hypot(p.x-s.x,p.z-s.z)})).sort((a,b)=>a.d-b.d).find(o=>o.d<=range)?.s??null;
}
const count=v=>Number.isSafeInteger(v)&&v>=0?v:null;
const str=v=>typeof v==='string'&&/^[a-zA-Z0-9._/-]{1,100}$/.test(v)?v:null;
export function normalizeHealth(v) {
  if(!v||v.ok!==true) return null;
  const rooms=count(v.rooms),players=count(v.players);
  return rooms===null||players===null?null:{rooms,players};
}
export function normalizeRelease(v) {
  if(!v||typeof v!=='object')return null;
  const source=str(v.source),commit=typeof v.commit==='string'&&/^[0-9a-f]{7,64}$/i.test(v.commit)?v.commit:null;
  return source||commit?{source,commit}:null;
}
export async function readTelemetry({fetcher=fetch,now=Date.now,timeoutMs=6000}={}) {
  const attempt=async(path,normalize)=>{
    const ctl=new AbortController(), timeout=setTimeout(()=>ctl.abort(),timeoutMs);
    try {
      const res=await fetcher(path,{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',signal:ctl.signal,headers:{accept:'application/json'}});
      if(!res.ok)return null;
      return normalize(await res.json());
    } catch{return null;} finally{clearTimeout(timeout);}
  };
  const [health,release]=await Promise.all([attempt(READ_ROUTES[0],normalizeHealth),attempt(READ_ROUTES[1],normalizeRelease)]);
  return {health,release,checkedAt:now()};
}

// Proposals are untrusted text, never instructions or code to execute.
// Drafts deliberately stay inside the local preview until authenticated intake exists.
export function proposalDraft(title,description) {
  const normalize=(s)=>typeof s==='string'?s.normalize('NFKC').replace(/[\u0000-\u001f\u007f-\u009f]/g,' ').trim():'';
  const t=normalize(title),d=normalize(description);
  if(t.length<4||t.length>80||d.length<15||d.length>1000) return null;
  return {title:t,description:d,status:'local-draft',requiresOwnerApproval:true,mayExecute:false};
}

export function normalizeNpcIdeas(v) {
  if(v?.schema!=='burn-city-npc-suggestions/1'||!Array.isArray(v.suggestions))return null;
  return v.suggestions.slice(0,20).flatMap(s=>{
    if(typeof s?.npc?.name!=='string'||typeof s?.request!=='string')return [];
    return [{name:s.npc.name.slice(0,60),request:s.request.slice(0,320)}];
  });
}
export async function readNpcIdeas(fetcher=fetch) {
  const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),6000);
  try{
    const r=await fetcher('/api/npcs/suggestions',{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',signal:ctl.signal,headers:{accept:'application/json'}});
    return r.ok?normalizeNpcIdeas(await r.json()):null;
  }catch{return null;}finally{clearTimeout(timer);}
}
