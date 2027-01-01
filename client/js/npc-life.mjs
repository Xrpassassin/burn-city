// City NPC registry: shared server history, private account familiarity and offline fallback.
import { npcProfile, createNpcMind, learnNpc, saveNpcMind, npcRecall, LIFE_LIMITS } from './npc-life-core.mjs';
import { createNpcSharedSync } from './npc-shared-sync.mjs';
import { npcSuggestionReport, npcSuggestionMarkdown } from './npc-suggestions.mjs';
import { createNpcNavigation } from './npc-navigation.mjs';
const records = new Map(), sharedStates = new Map(), personal = new Map();
let sharedSync=null, sharedTimers=[];
const KEY = 'burn-city:aion:lives:v1';
let storage = null, saved = new Map(), dirty = false, timer = null;
if (typeof window !== 'undefined') {
  try { storage = window.localStorage; const raw = storage.getItem(KEY); if (raw && raw.length < 1500000) { const data = JSON.parse(raw); if (data?.v === 1 && Array.isArray(data.npcs)) saved = new Map(data.npcs.filter(r => Array.isArray(r) && r.length === 2).slice(-LIFE_LIMITS.records)); } } catch { /* Storage failure must not interrupt play. */ }
}
export function flushNpcLives() {
  if(timer){clearTimeout(timer);timer=null;}
  if (!dirty) return false;
  try { const all = new Map(saved); for (const [id,m] of records) if (m.revision || saved.has(id)) { all.delete(id); const snapshot=saveNpcMind(m);if(m._shared)snapshot.relationships=snapshot.relationships.filter(([other])=>other!=='local-player');all.set(id,snapshot); } const data = [...all].slice(-LIFE_LIMITS.records); let json=JSON.stringify({v:1,npcs:data}); while(json.length>1200000&&data.length){data.shift();json=JSON.stringify({v:1,npcs:data});} storage?.setItem(KEY,json); saved=new Map(data);dirty=false;return true; } catch { return false; }
}
function changed() { dirty=true;if(!timer&&typeof window!=='undefined')timer=setTimeout(()=>{timer=null;flushNpcLives();},15000); }
export function npcLife(id, metadata = {}) {
  if(records.has(id))return records.get(id);
  const p=npcProfile(id,metadata);if(!p)return null;
  if(records.size>=LIFE_LIMITS.records)return null;
  const m=createNpcMind(p,sharedSync?.state.mode==='shared'?sharedStates.get(id):saved.get(id));records.set(id,m);if(sharedSync?.state.mode==='shared')applyShared(m);return m;
}
export function npcObserve(m,kind,place,other=null,now=Date.now()) {
  if(sharedSync?.state.mode==='shared')return !!m&&sharedSync.observe(m.profile.id,kind,place,other);
  const ok=learnNpc(m,kind,place,now,other);if(ok)changed();return ok; }
export function npcGreeting(m,place) { sharedSync?.identity();npcObserve(m,'greeting',place,'local-player');return npcRecall(m,place); }
function applyShared(m){
  const revision=m.revision+1, next=createNpcMind(m.profile,sharedStates.get(m.profile.id));
  Object.assign(m,next,{revision,_shared:true});
  const familiar=personal.get(m.profile.id);if(familiar)m.relationships.set('local-player',familiar);
}
export function startSharedNpcLife({server,fetcher=fetch,token=()=>{try{return window.localStorage.getItem('bcToken')||'';}catch{return '';}}}={}) {
  if(sharedSync)return sharedSync;
  sharedSync=createNpcSharedSync({base:server,fetcher,token,
    onMode:mode=>{if(mode==='shared')for(const m of records.values())applyShared(m);},
    onWorld:rows=>{for(const row of rows){if(!row||!npcProfile(row.id)||!row.state||sharedStates.size>=LIFE_LIMITS.records&&!sharedStates.has(row.id))continue;sharedStates.set(row.id,row.state);const m=records.get(row.id);if(m)applyShared(m);}},
    onPersonal:rows=>{const before=new Map(personal);personal.clear();for(const row of rows)if(npcProfile(row.npc)&&Number.isInteger(row.familiar)&&row.familiar>=0&&row.familiar<=10)personal.set(row.npc,row.familiar);for(const m of records.values())if(before.get(m.profile.id)!==personal.get(m.profile.id)||!personal.has(m.profile.id)&&m.relationships.has('local-player')){if(sharedSync?.state.mode==='shared')applyShared(m);else{m.relationships.delete('local-player');if(personal.get(m.profile.id))m.relationships.set('local-player',personal.get(m.profile.id));m.revision++;}}},
    onReset:()=>{sharedStates.clear();for(const m of records.values())applyShared(m);}
  });
  const visible=()=>typeof document==='undefined'||!document.hidden;
  void sharedSync.sync();
  sharedTimers=[setInterval(()=>{if(visible())void sharedSync.sync();},30000),setInterval(()=>{if(visible())void sharedSync.flush();},16000),setInterval(()=>sharedSync.identity(),1000)];
  return sharedSync;
}
// Use the existing validated world clock; never fabricate shared affect from
// queued observations or local/offline memory. No new network calls.
export function acceptedNpcMemoryTime(){
  if(sharedSync?.state.mode!=='shared'||!Number.isFinite(sharedSync.state.clockOffset))return null;
  const t=Math.round(Date.now()+sharedSync.state.clockOffset);
  return Number.isSafeInteger(t)&&t>=0?t:null;
}
export function cityNpcMinutes(){
  if(sharedSync?.state.mode==='shared'){const utc=(Date.now()+(sharedSync.state.clockOffset||0))/60000-420;return ((utc%1440)+1440)%1440;}
  const d=new Date();return d.getHours()*60+d.getMinutes();
}
export async function npcIdeasReport(){
  if(sharedSync?.state.mode==='shared')return sharedSync.feedback();
  return npcSuggestionReport(records.values());
}
let navigation = null, pumpScheduled = false;
export function cityNpcNavigation() {
  if(!navigation) navigation=createNpcNavigation({colliders:()=>globalThis.window?.__city?.colliders||[],isForbidden:(x,z,r)=>{
    const w=globalThis.window;return !!(w?.__estate?.inLake?.(x,z,r) || w?.__waterUnsafe?.(x,z));
  }});return navigation;
}
export function pumpNpcRoutes() {
  if(pumpScheduled)return;
  if(typeof requestAnimationFrame!=='function'){cityNpcNavigation().pump(2);return;}
  pumpScheduled=true;requestAnimationFrame(()=>{pumpScheduled=false;if(!document.hidden&&!window.__cityPaused)cityNpcNavigation().pump(2);});
}
export function walkNpc(actor,target,dt,speed=1.3,now=performance.now()) {
  const nav=cityNpcNavigation();
  if(!actor.mind)return {x:actor.x,z:actor.z,yaw:0,status:'unreachable',retry:now+3000};
  if(!actor.navigation)actor.navigation=nav.agent(actor.mind.profile.id,actor.x,actor.z);
  const a=actor.navigation;
  // The renderer can have collision-constrained the previous proposed step.
  if (a.status === 'blocked' || Math.hypot(a.x-actor.x,a.z-actor.z)>.7) { a.x=actor.x;a.z=actor.z; }
  const changedTarget=!actor.destination||Math.hypot(target.x-actor.destination.x,target.z-actor.destination.z)>.15;
  if(changedTarget){actor.destination={x:target.x,z:target.z};nav.request(a,target,now);}
  else nav.retry(a,now);
  if(a.status==='moving'&&a.path?.[a.index]) {
    const p=a.path[a.index],d=Math.hypot(p.x-a.x,p.z-a.z)||1;
    const next={x:a.x+(p.x-a.x)/d*Math.min(d,.25),z:a.z+(p.z-a.z)/d*Math.min(d,.25)};
    if(globalThis.window?.__traffic?.canNpcStep?.(a.id,a,next)===false){a.x=actor.x;a.z=actor.z;actor.progressAt=now;return a;}
  }
  if(!actor.checkpoint){actor.checkpoint={x:actor.x,z:actor.z};actor.progressAt=now;}
  if(now-actor.progressAt>4000){
    if(a.status==='moving'&&Math.hypot(actor.x-actor.checkpoint.x,actor.z-actor.checkpoint.z)<.1){a.status='blocked';a.retry=now+1000+(actor.mind.profile.seed%1000);}
    actor.checkpoint={x:actor.x,z:actor.z};actor.progressAt=now;
  }
  nav.advance(a,dt,speed,now);
  return a;
}
if(typeof window!=='undefined') {
  window.addEventListener('pagehide',()=>{flushNpcLives();sharedSync?.stop();for(const timer of sharedTimers)clearInterval(timer);});
  window.addEventListener('pageshow',event=>{if(event.persisted&&sharedSync)location.reload();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)flushNpcLives();});
  window.__npcLife={records,shared:()=>sharedSync?.state||{mode:'local'},fetchSuggestions:npcIdeasReport,suggestions:()=>npcSuggestionReport(records.values()),exportSuggestions:()=>npcSuggestionMarkdown(npcSuggestionReport(records.values())),navigation:cityNpcNavigation,flush:flushNpcLives,stats:()=>({mode:sharedSync?.state.mode||'local',registered:records.size,persistent:saved.size,roles:[...new Set([...records.values()].map(m=>m.profile.role))],navigation:navigation?.stats})};
}
