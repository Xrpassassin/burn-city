import {nwCrossingRow,nwCrossingActivity} from './city-officer-nw-crossing-core.mjs';
import {martVisitRow,martVisitActivity} from './city-officer-mart-visit-core.mjs';
import {westCrossingRow,westCrossingActivity} from './city-officer-crossing-core.mjs';
// Pure (DOM/three-free) helpers for the City citizens: life-script validation, daily schedules,
// named-place resolution and near-LOD slot selection. Tested in citizens-core.test.mjs.
export const SCHEMA = 'burn-city-citizen/1';
export const PLACE_KINDS = ['spawn', 'police', 'fire', 'ems', 'power', 'shop', 'tower', 'airport'];
export const SHOP_IDS = ['mart', 'smoke', 'disp', 'coffee', 'arcade'];
const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const minutesOf = t => { const m = HHMM.exec(t || ''); return m ? +m[1] * 60 + +m[2] : NaN; };

export function validateCitizen(c, modelIds = null) {
  const e = [];
  if (!c || typeof c !== 'object') return ['not an object'];
  if (c.schema !== SCHEMA) e.push(`schema must be "${SCHEMA}"`);
  if (!/^[a-z0-9-]{2,40}$/.test(c.id || '')) e.push('id: 2-40 chars, lowercase letters, digits, dashes');
  if (typeof c.name !== 'string' || !c.name.trim() || c.name.length > 40) e.push('name: 1-40 chars');
  if (typeof c.modelId !== 'string' || (modelIds && !modelIds.includes(c.modelId))) e.push('modelId: must be one of the City citizen models');
  if (c.personality != null && (typeof c.personality !== 'string' || c.personality.length > 400)) e.push('personality: string up to 400 chars');
  if (!Array.isArray(c.schedule) || !c.schedule.length || c.schedule.length > 24) e.push('schedule: 1-24 entries');
  else c.schedule.forEach((s, i) => {
    if (Number.isNaN(minutesOf(s && s.time))) e.push(`schedule[${i}].time: "HH:MM" 24h`);
    if (!placeOk(s && s.place)) e.push(`schedule[${i}].place: unknown place "${s && s.place}"`);
    if (s && s.activity != null && (typeof s.activity !== 'string' || s.activity.length > 80)) e.push(`schedule[${i}].activity: string up to 80 chars`);
    if (s && s.say != null && (typeof s.say !== 'string' || s.say.length > 140)) e.push(`schedule[${i}].say: string up to 140 chars`);
  });
  if (c.dialogue != null && (!Array.isArray(c.dialogue) || c.dialogue.length > 30 || c.dialogue.some(l => typeof l !== 'string' || !l.trim() || l.length > 140))) e.push('dialogue: up to 30 lines, each 1-140 chars');
  return e;
}

export function placeOk(p) {
  if (typeof p !== 'string') return false;
  const [k, arg] = p.split(':');
  if (!PLACE_KINDS.includes(k)) return false;
  if (k === 'shop') return SHOP_IDS.includes(arg);
  if (k === 'airport') return (arg === 'west' || arg === 'east') && p === k + ':' + arg;
  if (k === 'tower') return /^[A-Za-z0-9$._-]{1,20}$/.test(arg || '');
  return arg === undefined;
}

// Entry active at `minutes` (0..1439): the latest entry whose time <= now, wrapping to yesterday's last.
export function activeEntry(schedule, minutes) {
  const s = [...schedule].sort((a, b) => minutesOf(a.time) - minutesOf(b.time));
  let cur = s[s.length - 1];
  for (const e of s) if (minutesOf(e.time) <= minutes) cur = e;
  return cur;
}

// world: { spawn:{x,z}, police/fire/ems:{door:{x,z}}, power:{x,z}, shops:[{id,door,yaw}], towers:[{name,pos:{x,z}}], colliders:[{x,z,r}] }
// Returns a standing point {x,z} or null when the place does not exist in this City build.
export function resolvePlace(place, w) {
  if (!placeOk(place) || !w) return null;
  const [k, arg] = place.split(':');
  if (k === 'spawn') return w.spawn ? { x: w.spawn.x, z: w.spawn.z } : null;
  if (k === 'police' || k === 'fire' || k === 'ems') { const o = w[k]; return o && o.door ? { x: o.door.x, z: o.door.z } : null; }
  if (k === 'airport') return w.airport?.[arg] ?? null;
  if (k === 'power') return w.power ? { x: w.power.x + 22, z: w.power.z + 22 } : null;
  if (k === 'shop') { const s = (w.shops || []).find(o => o.id === arg); return s ? { x: s.door.x - Math.sin(s.yaw) * 2.2, z: s.door.z - Math.cos(s.yaw) * 2.2 } : null; }
  if (k === 'tower') {
    const n = (w.towers || []).find(o => o.name && o.name.toUpperCase() === arg.toUpperCase() && o.pos); if (!n) return null;
    let r = 8; for (const c of w.colliders || []) if (c.r && Math.hypot(c.x - n.pos.x, c.z - n.pos.z) < 3) r = Math.max(r, c.r + 3);
    const sx = (w.spawn ? w.spawn.x : 0) - n.pos.x, sz = (w.spawn ? w.spawn.z : 0) - n.pos.z, d = Math.hypot(sx, sz) || 1;
    return { x: n.pos.x + sx / d * r, z: n.pos.z + sz / d * r };
  }
  return null;
}

// Pick up to k agents nearest to the camera inside radius; named citizens first. Returns array of agent indexes.
export function pickNear(agents, cx, cz, k, radius, visible = () => true, retain = false) {
  const c = [];
  for (let i = 0; i < agents.length; i++) {
    const a = agents[i]; if (a.hidden) continue;
    const d = Math.hypot(a.x - cx, a.z - cz), held = retain && a.slot;
    if (d > (held ? radius * 1.18 : radius) || (!held && !visible(a))) continue;
    c.push([d - (a.named || a.sharedSocial ? 1e4 : 0) - (held ? 2.2 : 0), i]);
  }
  c.sort((a, b) => a[0] - b[0]);
  return c.slice(0, k).map(x => x[1]);
}

export const BUDGET = {   // near (rigged) slots / near radius m / far cull radius m, per City quality tier
  low: { near: 4, nearR: 14, farR: 180 }, medium: { near: 6, nearR: 18, farR: 260 }, high: { near: 16, nearR: 30, farR: 300 },
  phoneHigh: { near: 8, nearR: 20, farR: 300 }
};
export const budgetFor = (tier, mobile) => mobile && tier === 'high' ? BUDGET.phoneHigh : (BUDGET[tier] || BUDGET.medium);

// Allocate the low-tier street walkers as a single budget, rather than
// rounding each road independently (which can create extra actors).
// Largest remainder maintains proportional coverage with stable street-order
// ties. Zero-length roads receive no walkers; canonical source indices stay
// contiguous so the paired social preview can reuse existing slots.
export function lowStreetWalkerCounts(lengths, cap=40) {
  const weights=lengths.map(n=>Number.isFinite(n)&&n>0?n:0);
  const total=weights.reduce((a,b)=>a+b,0);
  if(!total||!Number.isInteger(cap)||cap<=0)return weights.map(()=>0);
  const shares=weights.map(n=>cap*n/total),counts=shares.map(Math.floor);
  const rank=shares.map((n,i)=>({i,remainder:n-counts[i]})).sort((a,b)=>b.remainder-a.remainder||a.i-b.i);
  const left=cap-counts.reduce((a,b)=>a+b,0);
  for(let i=0;i<left;i++)counts[rank[i].i]++;
  return counts;
}

// Authority heading wins over a locally selected conversation gaze in both
// skinned and instanced LODs. A zero-valued conversation yaw is valid.
export function citizenRenderYaw(actor) {
  return actor.sharedSocial||['startled','observing','reassured','withdrawing'].includes(actor.sharedResidentState)||actor.named?.id===SHARED_OFFICER.id
    ? actor.yaw : (actor.chatYaw ?? actor.yaw);
}

// Keep the capability of the confirmed room even while its rows are absent.
// A browser offline event can arrive well before its native WebSocket closes;
// queued rows must not make the resident interactable during that gap.
export function sharedResidentReceipt(enabled, rows, welcome, online) {
  const hasRows=Array.isArray(rows);
  return {enabled:welcome?hasRows:hasRows?true:enabled, rows:online!==false&&hasRows?rows:null};
}

// A previously server-owned resident remains authoritative while its room
// connection is absent; a local fallback must never become interactive.
// Only a confirmed welcome without the capability returns it to local life.
export const SHARED_RESIDENT_IDS=Object.freeze(['calloway','dex']);
// This named municipal preview has no local fallback or conversation API.
// It is instantiated only when its real, validated server row first arrives.
export const SHARED_OFFICER=Object.freeze({id:'rowan-hale',name:'Officer Rowan Hale',modelId:'patrol-officer',faction:'Precinct 1'});
export const SHARED_SOCIAL_IDS=Object.freeze(['resident-19','resident-123']);
// Existing hub pedestrian plaza between the XRP ring roads. The previous
// z60 lane crossed live asphalt (radius 62, asphalt half-width 2.5m).
export const SHARED_SOCIAL_Z=54;
export const SHARED_SOCIAL_ROUTES=Object.freeze([
  Object.freeze({id:SHARED_SOCIAL_IDS[0],x0:7,z0:SHARED_SOCIAL_Z,x1:10,z1:SHARED_SOCIAL_Z}),
  Object.freeze({id:SHARED_SOCIAL_IDS[1],x0:15,z0:SHARED_SOCIAL_Z,x1:11.6,z1:SHARED_SOCIAL_Z})
]);
// The street renderer's asphalt spans ±2.5m. 0.70m allows for the
// pedestrian footprint plus sampling error; test every road, not just rings.
export function socialRouteOffAsphalt(route,streets){
  if(!Array.isArray(streets)||!streets.length)return false;
  const {x0,z0,x1,z1}=route,n=Math.ceil(Math.hypot(x1-x0,z1-z0)/.1);
  if(!Number.isFinite(n)||n<1)return false;
  for(let i=0;i<=n;i++){
    const x=x0+(x1-x0)*i/n,z=z0+(z1-z0)*i/n;
    for(const s of streets){
      let d;
      if(s.type==='ring')d=Math.abs(Math.hypot(x-s.c.x,z-s.c.z)-s.r);
      else if(s.type==='line'){
        const dx=s.b.x-s.a.x,dz=s.b.z-s.a.z;
        const t=Math.max(0,Math.min(1,((x-s.a.x)*dx+(z-s.a.z)*dz)/(dx*dx+dz*dz||1)));
        d=Math.hypot(x-s.a.x-dx*t,z-s.a.z-dz*t);
      }else continue;
      if(!Number.isFinite(d)||d<3.2)return false;
    }
  }
  return true;
}

const SOCIAL_STAGES=['breakfast','work','errands','social','rest'],SOCIAL_PHASES=['walking','idle','approach','meeting'];
function validSocialDecision(row){
  return row.length===13&&row[8]==='social'&&row[9]==='defer'&&Number.isSafeInteger(row[10])&&row[10]>0&&
    SHARED_SOCIAL_IDS.includes(row[11])&&row[12]===(row[0]===row[11]?'nearby-disturbance':'partner-deferred');
}
function validSocialHelp(row){
  return row.length===13&&row[0]==='resident-19'&&row[1]>=5.8&&row[1]<=8.5&&SOCIAL_STAGES.includes(row[8])&&
    ['help-approach','help-check','help-return'].includes(row[9])&&Number.isSafeInteger(row[10])&&row[10]>0&&
    row[11]==='dex'&&['nearby-distress','learned-help'].includes(row[12])&&
    (row[9]!=='help-check'||(row[5]===0&&row[1]===5.8));
}
// Reassign an existing cosmetic street-agent slot only while the server
// capability is confirmed. Select the same canonical crowd-model modulo on
// every graphics tier. There are never additional pedestrians or models.
export function socialResidentSlots(count,modelCount){
  if(!Number.isInteger(count)||count<21||!Number.isInteger(modelCount)||modelCount<1)return [];
  const rowan=count>123?123:Array.from({length:count},(_,i)=>count-1-i).find(i=>i!==19&&i%modelCount===123%modelCount);
  return Number.isInteger(rowan)?[[19,SHARED_SOCIAL_IDS[0]],[rowan,SHARED_SOCIAL_IDS[1]]]:[];
}
export function sharedSocialReceipt(enabled,flag,welcome,online){
  // Only a fresh confirmed welcome changes capability; offline retains it
  // but its validated resident rows are cleared by the ordinary receipt.
  return welcome?flag===true:enabled===true;
}
// Strip only these two optional rows while their native socket is awaiting
// welcome. The established residents and independent civic channel are
// unaffected by this presentation fence.
export function sharedSocialRows(rows,awaiting){
  return awaiting&&Array.isArray(rows)?rows.filter(r=>!SHARED_SOCIAL_IDS.includes(r?.[0])):rows;
}
// The renderer calls these only on a confirmed social-capability transition.
// Reusing a low-quality cosmetic slot must preserve its original local
// identity/route target. The canonical pair is rendered from shared rows,
// not fabricated local NPC records, until a confirmed flag-off receipt.
export function preserveSocialLocal(actor){
  if(!actor||actor.sharedSocialLocal)return;
  actor.sharedSocialLocal={n:actor.n?{...actor.n}:null,x:actor.x,y:actor.y,z:actor.z,yaw:actor.yaw,hidden:actor.hidden,init:actor.init,walkWeight:actor.walkWeight,v:actor.v,ph:actor.ph,still:actor.still};
}
export function restoreSocialLocal(actor){
  if(!actor?.sharedSocialLocal)return false;
  const local=actor.sharedSocialLocal;delete actor.sharedSocialLocal;
  Object.assign(actor,local);if(!local.n)delete actor.n;
  return true;
}
export function sharedResidentRequired(id, rows, enabled, socialEnabled=false) {
  return id===SHARED_OFFICER.id || SHARED_RESIDENT_IDS.includes(id) && (enabled===true || Array.isArray(rows)) ||
    SHARED_SOCIAL_IDS.includes(id) && socialEnabled===true;
}
export function sharedSocialPair(rows){
  const pair=SHARED_SOCIAL_IDS.map(id=>sharedResidentRow(rows,id));
  if(pair.some(r=>!r)||!Array.isArray(rows)||SHARED_SOCIAL_IDS.some(id=>rows.filter(r=>Array.isArray(r)&&r[0]===id).length!==1))return null;
  // The two approved routes occupy separate, fixed, checked plaza lanes.
  if(pair[0][1]<(validSocialHelp(pair[0])?5.8:7)||pair[0][1]>10||pair[1][1]<11.6||pair[1][1]>15||pair.some(r=>r[2]!==0||r[3]!==SHARED_SOCIAL_Z)||pair[1][1]-pair[0][1]<1.59)return null;
  const helping=pair.filter(validSocialHelp);
  if(helping.length&&(helping.length!==1||['defer','meeting','approach'].includes(pair[1][9])))return null;
  const deferred=pair.filter(r=>r[9]==='defer');
  if(deferred.length&&(deferred.length!==2||!pair.every(validSocialDecision)||pair[0][10]!==pair[1][10]||pair[0][11]!==pair[1][11]))return null;
  const meeting=pair.filter(r=>r[9]==='meeting');
  if(meeting.length&&(meeting.length!==2||pair.some(r=>r[8]!=='social'||r[5]!==0)||pair[0][1]!==10||pair[1][1]!==11.6))return null;
  return pair;
}
export function sharedSocialActivity(row,id){
  if(!row)return '';
  const other=id===SHARED_SOCIAL_IDS[0]?'Rowan':'Morgan';
  if(validSocialHelp(row))return {'help-approach':'Going to check on Dex','help-check':'Checking on Dex','help-return':'Returning to plaza'}[row[9]];
  if(row[9]==='defer'&&validSocialDecision(row))return row[12]==='nearby-disturbance'?'Taking space · plaza':'Giving '+other+' space';
  if(row[9]==='meeting')return 'Meeting '+other;
  if(row[9]==='approach')return 'Meeting '+other+' soon';
  return {work:'Plaza grounds shift',breakfast:'Before work · plaza',errands:'Off shift · plaza',social:'Off shift · plaza',rest:'Resting · plaza'}[row[8]]||'';
}
// Optional decision receipts are restricted to the two existing checked
// lanes. The label describes an actual goal, not a new city destination.
export function validSharedWithdrawal(row){
  return Array.isArray(row)&&row.length===11&&row[0]==='calloway'&&row[7]==='withdrawing'&&
    row.slice(1,5).every(Number.isFinite)&&row[1]>=-9&&row[1]<=-6&&row[2]===0&&row[3]===54&&
    (row[5]===0||row[5]===1)&&Number.isSafeInteger(row[6])&&row[6]>0&&Number.isSafeInteger(row[8])&&row[8]>0&&
    (row[9]===0||row[9]===1)&&row[10]==='recent-disturbance';
}
export function validSharedRoutine(row){
  return Array.isArray(row)&&(row[10]==='recent-disturbance'?row.length===12&&Number.isSafeInteger(row[11])&&row[11]>0:row.length===11)&&row[7]==='normal'&&row[8]==='aion-routine'&&row.slice(1,5).every(Number.isFinite)&&(row[5]===0||row[5]===1)&&Number.isSafeInteger(row[6])&&row[6]>0&&
    (row[9]===0||row[9]===1)&&['recent-disturbance','rest-need','route-interest','role-preference'].includes(row[10])&&row[2]===0&&
    (row[0]==='calloway'?row[1]>=-9&&row[1]<=-6&&row[3]===54:row[0]==='dex'&&row[1]===4&&row[3]>=54&&row[3]<=57.5);
}
// This is an actual accepted arrival at Dex's existing north plaza endpoint,
// not another simulated job/site. The server's ordinary routine stays sole authority.
export function dexSurveyReceipt(row){
  return validSharedRoutine(row)&&row[0]==='dex'&&row[5]===0&&row[9]===1&&row[10]==='role-preference'&&row[3]===57.5;
}
export function sharedRoutineActivity(row){
  if(!validSharedRoutine(row))return '';
  if(row[10]==='recent-disturbance')return row[5]?'Seeking a quieter spot':'Taking space after disturbance';
  if(row[10]==='rest-need')return 'Taking a breather';
  if(row[10]==='route-interest')return row[5]?'Stretching legs':'Looking around the plaza';
  return row[0]==='dex'?(row[9]===1?'Mapping the plaza':'Checking the trail start'):(row[9]===0?'Quiet moment downtown':'Walking downtown');
}
// The independent municipal choice stays on the existing ordinary beat.
export function validOfficerRoutine(row){
  return Array.isArray(row)&&row[0]===SHARED_OFFICER.id&&row[7]==='normal'&&row[8]==='aion-duty'&&row.slice(1,5).every(Number.isFinite)&&
    row[1]>=-3&&row[1]<=1&&row[2]===0&&row[3]===59&&(row[5]===0||row[5]===1)&&Number.isSafeInteger(row[6])&&row[6]>0&&
    (row[9]===0||row[9]===1)&&(row[10]==='civic-followup'?row.length===12&&Number.isSafeInteger(row[11])&&row[11]>0:row.length===11&&['civic-watch','rest-need'].includes(row[10]));
}
export function sharedOfficerActivity(row){
  if(westCrossingRow(row))return westCrossingActivity(row);
  if(martVisitRow(row))return martVisitActivity(row);
  if(nwCrossingRow(row))return nwCrossingActivity(row);
  if(!validOfficerRoutine(row))return '';
  if(row[10]==='civic-followup')return row[5]?'Checking the reported side':'Watching the reported side';
  if(row[10]==='rest-need')return row[5]?'Heading for a break':'Taking a duty break';
  return row[5]?'Walking the plaza beat':'Watching the plaza';
}
export function sharedResidentRow(rows, id) {
  if(!Array.isArray(rows))return null;
  return rows.find(r=>Array.isArray(r)&&r.length>=8&&r[0]===id&&r.slice(1,5).every(Number.isFinite)&&
    (r[5]===0||r[5]===1)&&Number.isInteger(r[6])&&r[6]>0&&(SHARED_SOCIAL_IDS.includes(id)?r[7]==='normal'&&((r.length===10&&SOCIAL_STAGES.includes(r[8])&&SOCIAL_PHASES.includes(r[9]))||validSocialDecision(r)||validSocialHelp(r)):(r[7]==='normal'&&(id===SHARED_OFFICER.id?r.length===8||validOfficerRoutine(r)||westCrossingRow(r)||martVisitRow(r)||nwCrossingRow(r):!SHARED_RESIDENT_IDS.includes(id)||r.length===8||validSharedRoutine(r)))||(id===SHARED_OFFICER.id?r[7]==='acknowledging'||(r[7]==='responding'&&r.length===10&&Number.isSafeInteger(r[8])&&r[8]>0&&['approach','check','return'].includes(r[9])&&r[5]===(r[9]==='check'?0:1)):r[7]==='startled'||validSharedWithdrawal(r)||(SHARED_RESIDENT_IDS.includes(id)&&['observing','reassured'].includes(r[7])&&(r.length===9||(id==='dex'&&r[7]==='reassured'&&r.length===11&&r[9]==='npc-help'&&r[10]==='resident-19'&&r[1]===4&&r[2]===0&&r[3]>=54&&r[3]<=55))&&Number.isSafeInteger(r[8])&&r[8]>0&&r[5]===0))))||null;
}
// Conversation details use the activity from the exact accepted visible actor.
// Do not replace a pending/shared actor with an unrelated local schedule.
export function citizenChatActivity(id, actor, rows, enabled, socialEnabled=false) {
  if (sharedResidentRequired(id,rows,enabled,socialEnabled)) {
    const row=sharedResidentRow(rows,id);
    return row&&actor?.authorityBound&&!actor.hidden&&actor.sharedResidentRevision===row[6]&&sharedResidentChatAvailable(id,actor,rows,enabled,socialEnabled)
      ? actor.sharedLifeActivity||'' : '';
  }
  return actor?.lifeTarget?.activity||actor?.entry?.activity||'';
}
export function sharedResidentInteractable(row){return ['normal','observing','reassured'].includes(row?.[7]);}
export function sharedResidentChatAvailable(id, actor, rows, enabled, socialEnabled=false) {
  if(socialEnabled===true&&(SHARED_SOCIAL_IDS.includes(id)||actor?.sharedSocialId))return false; // observation-only preview, no newly fabricated interaction
  if(id===SHARED_OFFICER.id)return false; // duty-only preview, no fabricated chat persona
  if(!sharedResidentRequired(id,rows,enabled))return true;
  const row=sharedResidentRow(rows,id);
  return !!(actor?.authorityBound&&!actor.hidden&&sharedResidentInteractable(row)&&actor.sharedResidentState!=='startled');
}

// The walk-up USE prompt is a ground-level interaction, not a screen pick.
// Keep the horizontal radius and vertical tolerance independent. A citizen on
// another floor (or a player passing overhead) must not mask someone in reach.
export function citizenWalkupDistance(citizen, player, onGround) {
  if (onGround !== true || !citizen || !player ||
      ![citizen.x,citizen.y,citizen.z,player.x,player.y,player.z].every(Number.isFinite) ||
      Math.abs(citizen.y-player.y) > .7) return Infinity;
  return Math.hypot(citizen.x-player.x,citizen.z-player.z);
}

// Presentation-only: a projected head anchor outside the real frustum has
// no on-screen label. Keep the caller's wider ambient-observation cadence
// independent of this paint decision.
export function ambientCitizenPaintable({x,y,z}) {
  return Number.isFinite(x)&&Number.isFinite(y)&&Number.isFinite(z)&&
    Math.abs(x)<1&&Math.abs(y)<1&&z>=-1&&z<1;
}
// CSS translate percent is intrinsic to the label box. Clamp horizontal
// screen position without measuring text, forcing layout or moving the
// actor. Vertical head anchoring and the original bubble offset stay exact.
export function ambientCitizenTransform(x,y,width) {
  return `translate(${x}px,${y}px) translate(clamp(${4-x}px,-50%,calc(${width-4-x}px - 100%)),-100%)`;
}
// Presentation-only positions for already measured quiet citizen labels.
// Every natural rect is retained when it has room. Fixed speech tags/bubbles
// reserve their exact rendered bounds. The finite, nearest-first placement
// search keeps all labels visible rather than hiding actors in a crowd.
export function layoutAmbientCitizenTags(items,width,height) {
  const gap=3,maxX=40,maxUp=64;
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const rect=(x,y,w,h)=>({left:clamp(x-w/2,4,Math.max(4,width-4-w)),top:y-h,w,h});
  const hits=(a,b)=>a.left < b.left+b.w+gap && a.left+a.w+gap > b.left &&
                    a.top < b.top+b.h+gap && a.top+a.h+gap > b.top;
  const valid=i=>Number.isFinite(i.x)&&Number.isFinite(i.y)&&Number.isFinite(i.w)&&Number.isFinite(i.h)&&i.w>0&&i.h>0;
  const prepared=items.filter(valid).map((i,index)=>({i,index,base:rect(i.x,i.y,i.w,i.h)}));
  const depth=i=>Number.isFinite(i.distance)?i.distance:Number.MAX_SAFE_INTEGER;
  const ordered=prepared.slice().sort((a,b)=>Number(!!b.i.fixed)-Number(!!a.i.fixed)||depth(a.i)-depth(b.i)||a.index-b.index);
  const placed=[],result=new Map();
  for(const {i,base} of ordered){
    let selected=base;
    if(!i.fixed&&placed.some(p=>hits(base,p))){
      const xs=[base.left],ys=[base.top];
      // Only nearby blockers can affect this bounded placement.
      for(const p of placed){
        if(p.left+p.w+gap<base.left-maxX||p.left>base.left+base.w+maxX+gap||
          p.top+p.h+gap<base.top-maxUp||p.top>base.top+base.h+gap)continue;
        xs.push(p.left-base.w-gap,p.left+p.w+gap);
        ys.push(p.top-base.h-gap);
      }
      const pick=(values,origin,valid)=>[...new Set(values)].filter(valid)
        .sort((a,b)=>Math.abs(a-origin)-Math.abs(b-origin)||a-b).slice(0,8);
      const lefts=pick(xs,base.left,x=>x>=4&&x+base.w<=width-4&&Math.abs(x-base.left)<=maxX);
      const tops=pick(ys,base.top,y=>y>=4&&base.top-y>=0&&base.top-y<=maxUp);
      let cost=Infinity;
      for(const left of lefts)for(const top of tops){
        const candidate={...base,left,top},score=Math.abs(left-base.left)+Math.abs(top-base.top)*1.3;
        if(score<cost&&!placed.some(p=>hits(candidate,p))){selected=candidate;cost=score;}
      }
    }
    // Preserve the exact projected anchor when no displacement is needed.
    const dx=selected.left-base.left,dy=selected.top-base.top;
    result.set(i.key,{x:dx?selected.left+base.w/2:i.x,y:i.y+dy,dx,dy});
    placed.push(selected);
    if(i.bubble&&Number.isFinite(i.bubble.w)&&Number.isFinite(i.bubble.h)&&i.bubble.w>0&&i.bubble.h>0)
      placed.push(rect(i.x,i.y-16,i.bubble.w,i.bubble.h));
  }
  return result;
}
