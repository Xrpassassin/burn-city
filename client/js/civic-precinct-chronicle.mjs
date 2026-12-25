// AION City Pulse: read-only projection of the existing trusted civic wire.
// No game actions, network calls, storage, player identity or financial data.
import { CIVIC_BRIEF_SCOPE, CIVIC_BRIEF_TTL } from './civic-precinct-brief.mjs';

const DISTRICTS=Object.freeze({'civic-plaza':'Civic plaza','ring-road':'Ring road'});
const CONDITIONS=Object.freeze({calm:'Calm',stirred:'Uneasy',busy:'Tense'});
const RESIDENTS=Object.freeze({dex:'Dex',calloway:'Mr. Calloway'});
const UNAVAILABLE=Object.freeze({available:false});
const HISTORY_LIMIT=32,MAX_DATE=8640000000000000;
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const integer=(n,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const keys=(o,names)=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===names.length&&names.every(k=>own(o,k));
const stamp=n=>integer(n,0,MAX_DATE);
const eventId=(id,max)=>typeof id==='string'&&/^event:[1-9]\d*$/.test(id)&&integer(Number(id.slice(6)),1,max);
const conditionOf=n=>n===0?'calm':n<24?'stirred':'busy';
const clockText=n=>new Date(n).toISOString().replace('T',' ').replace(/\.\d{3}Z$/,' UTC');

// Validate every retained record against the server's closed event schema.
// Never display raw chat, labels, IDs or arbitrary content from a packet.
export function projectCivicChronicle(room,snapshot){
  if(room!==CIVIC_BRIEF_SCOPE.room||
    !keys(snapshot,['version','lastSeq','revision','updatedAt','districts','history'])||
    snapshot.version!==1||!integer(snapshot.lastSeq)||!integer(snapshot.revision,snapshot.lastSeq)||
    !stamp(snapshot.updatedAt)||!Array.isArray(snapshot.districts)||snapshot.districts.length!==2||
    !Array.isArray(snapshot.history)||snapshot.history.length>HISTORY_LIMIT||
    (snapshot.lastSeq===0)!==(snapshot.history.length===0)||
    (snapshot.lastSeq===0)!==(snapshot.revision===0))return null;
  const {lastSeq,revision,updatedAt,history}=snapshot;
  const rows=[],events=new Map(),ids=new Set();let lastAt=-1,lastIncident=0;
  for(const e of history){
    if(!keys(e,['id','seq','at','kind','target','district','cause'])||
      !integer(e.seq,1,lastSeq)||!stamp(e.at)||e.at>updatedAt||e.at<lastAt||
      typeof e.district!=='string'||!own(DISTRICTS,e.district)||ids.has(e.id))return null;
    let title,reason,subject=null;
    if(e.kind==='district-calm'){
      if(e.id!==`recovery:${e.district}:${e.seq}`||e.target!==null||e.cause!==`event:${e.seq}`)return null;
      const retained=history.find(h=>h?.id===e.cause);
      const cause=events.get(e.cause);
      if(retained&&(!cause||cause.district!==e.district||cause.at>=e.at))return null;
      title='District recovered';
      reason=`District strain returned to calm following event #${e.seq}`+(cause?'': ' (earlier event no longer retained)')+'.';
    }else{
      if(e.id!==`event:${e.seq}`||e.seq<=lastIncident||(e.kind==='resident-support'?!eventId(e.cause,e.seq-1):e.cause!==null))return null;
      if(e.kind==='resident-confront'&&e.district==='civic-plaza'&&typeof e.target==='string'&&own(RESIDENTS,e.target)){
        title='Resident confrontation';subject=RESIDENTS[e.target];
        reason='An in-game INFAMOUS confrontation was accepted by the city.';
      }else if(e.kind==='resident-support'&&e.district==='civic-plaza'&&typeof e.target==='string'&&own(RESIDENTS,e.target)){
        const source=history.find(h=>h?.id===e.cause),validated=events.get(e.cause),sourceSeq=Number(e.cause.slice(6));
        if((source&&(!validated||source.kind!=='resident-confront'||source.target!==e.target||source.district!==e.district||source.at>=e.at))||history.some(h=>h?.district===e.district&&h.kind!=='district-calm'&&h.seq>sourceSeq&&h.seq<e.seq))return null;
        title='Resident checked on';subject=RESIDENTS[e.target];
        reason=`A peaceful check-in for event #${sourceSeq} reduced plaza strain by 4`+(source?'':' (earlier event no longer retained)')+'.';
      }else if(e.kind==='courier-stop'&&e.district==='ring-road'&&e.target==='xrp-courier-1'){
        title='Courier stopped';subject='City courier';
        reason='An in-game roadside contact was accepted by the city.';
      }else return null;
      events.set(e.id,e);lastIncident=e.seq;
    }
    ids.add(e.id);lastAt=e.at;
    rows.push(Object.freeze({id:e.id,seq:e.seq,kind:e.kind,title,subject,reason,target:e.target,causeSeq:e.cause?Number(e.cause.slice(6)):null,district:e.district,districtName:DISTRICTS[e.district],at:e.at,atText:clockText(e.at)}));
  }
  if(lastSeq&&!rows.some(e=>e.seq===lastSeq))return null;
  const districts=[];
  for(const id of Object.keys(DISTRICTS)){
    const match=snapshot.districts.filter(d=>d?.id===id);
    if(match.length!==1)return null;
    const d=match[0];
    if(!keys(d,['id','strain','condition','cause'])||!integer(d.strain,0,100)||
      d.condition!==conditionOf(d.strain)||(d.strain===0?d.cause!==null:!eventId(d.cause,lastSeq)))return null;
    if(d.cause){
      const e=events.get(d.cause);
      if(e&&e.district!==id)return null;
      if(history.some(h=>h.district===id&&((h.kind!=='district-calm'&&h.seq>Number(d.cause.slice(6)))||h.cause===d.cause)))return null;
    }
    districts.push(Object.freeze({id,name:DISTRICTS[id],condition:d.condition,label:CONDITIONS[d.condition],strain:d.strain,causeSeq:d.cause?Number(d.cause.slice(6)):null}));
  }
  return Object.freeze({available:true,lastSeq,revision,updatedAt,updatedText:clockText(updatedAt),
    districts:Object.freeze(districts),rows:Object.freeze(rows.reverse())});
}

// A support offer is derived only from the exact current shared chronicle,
// never from a local chat or user-supplied history. The server revalidates it.
export function civicSupportOffer(view,npc,{passive=true}={}){
  if(passive!==true||!view?.available||!own(RESIDENTS,npc))return null;
  const district=view.districts.find(d=>d.id==='civic-plaza'),latest=view.rows.find(e=>e.district==='civic-plaza'&&e.kind!=='district-calm');
  if(!district||!latest||latest.target!==npc)return null;
  if(latest.kind==='resident-support')return {kind:'settled',causeSeq:latest.causeSeq,seq:latest.seq};
  if(latest.kind==='resident-confront'&&district.causeSeq===latest.seq&&district.strain>=8)return {kind:'offer',causeSeq:latest.seq};
  return null;
}

// Current room/socket acceptance is owned by civic-precinct-channel. This
// separate receipt validates full history without changing the legacy sign's
// narrow projection. Same-revision conflicting/malformed histories cannot
// renew freshness. Only a new trusted socket generation resets the revision.
export function makeCivicChronicle(){
  let accepted=null,signature='',receivedAt=-Infinity,lastNow=-1,current=UNAVAILABLE;
  const listeners=new Set();
  function publish(next){
    if(next===current)return;
    current=next;for(const fn of listeners)try{fn(current);}catch{/* Optional UI cannot interrupt city transport. */}
  }
  function refresh(now){
    if(!integer(now)||now<lastNow)return current;
    lastNow=now;
    publish(accepted&&now-receivedAt<CIVIC_BRIEF_TTL?accepted:UNAVAILABLE);
    return current;
  }
  function invalidate(){receivedAt=-Infinity;publish(UNAVAILABLE);}
  return Object.freeze({
    ingest(room,snapshot,now){
      if(!integer(now)||now<lastNow)return false;
      const next=projectCivicChronicle(room,snapshot);
      if(!next){lastNow=now;invalidate();return false;}
      const nextSignature=JSON.stringify(next);
      if(accepted&&(next.revision<accepted.revision||next.lastSeq<accepted.lastSeq||next.updatedAt<accepted.updatedAt||
        (next.revision===accepted.revision&&signature!==nextSignature))){refresh(now);return false;}
      if(!accepted||next.revision!==accepted.revision){accepted=next;signature=nextSignature;}
      receivedAt=now;refresh(now);return true;
    },
    read:refresh,invalidate,
    clear(){accepted=null;signature='';receivedAt=-Infinity;lastNow=-1;publish(UNAVAILABLE);},
    subscribe(fn){
      if(typeof fn!=='function')return ()=>{};
      listeners.add(fn);try{fn(current);}catch{}
      return ()=>listeners.delete(fn);
    }
  });
}

// The frontage belongs to the real placed police station. Slightly offset
// from its existing NPC schedule point to avoid competing for the same prompt.
export function civicBulletinPoint(station){
  const {door,yaw}=station||{};
  if(!door||![door.x,door.z,yaw].every(Number.isFinite))return null;
  return {x:door.x+Math.cos(yaw)*3.5+Math.sin(yaw),z:door.z-Math.sin(yaw)*3.5+Math.cos(yaw)};
}
export function civicBulletinDistance(point,p,{enabled,scene,room,mode,grounded,blocked}={}){
  if(!enabled||scene!=='xrpl'||room!=='xrpl'||mode!=='explore'||!grounded||blocked||!point||!p||
    ![p.x,p.y,p.z].every(Number.isFinite)||Math.abs(p.y)>.45)return null;
  const d=Math.hypot(p.x-point.x,p.z-point.z);
  return d<=4.5?d:null;
}

const DIALOG_ID='civic-chronicle',STYLE_ID='civic-chronicle-style';
const CSS=`
#civic-chronicle{box-sizing:border-box;width:min(520px,calc(100vw - 20px));max-width:none;max-height:calc(100dvh - 20px - env(safe-area-inset-top) - env(safe-area-inset-bottom));padding:0;overflow:hidden;border:1px solid #62798f;border-radius:16px;background:#121b28;color:#eef2f5;font:14px/1.45 system-ui,sans-serif;box-shadow:0 20px 60px #0009;color-scheme:dark}
#civic-chronicle[open]{display:flex;flex-direction:column}
#civic-chronicle::backdrop{background:#040810a8}
#civic-chronicle *{box-sizing:border-box}
#civic-chronicle [hidden]{display:none!important}
@media(min-width:540px) and (orientation:landscape) and (max-height:420px){#civic-chronicle{width:min(420px,calc(100vw - 334px - env(safe-area-inset-left) - env(safe-area-inset-right)));margin-left:calc(150px + env(safe-area-inset-left));margin-right:auto;max-height:calc(100dvh - 16px)}}
#civic-chronicle header{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:12px;border-bottom:1px solid #394959;flex-shrink:0}
#civic-chronicle h2,#civic-chronicle h3,#civic-chronicle p{margin:0}
#civic-chronicle h2{font-size:18px;line-height:1.2;color:#eaf4ff}
#civic-chronicle .civic-kicker{display:block;font-size:11px;letter-spacing:.07em;color:#a9c1d4;text-transform:uppercase}
#civic-chronicle button{font:700 14px system-ui;min-width:64px;min-height:44px;padding:8px 10px;border:1px solid #66869d;border-radius:10px;background:#20354b;color:#fff;touch-action:manipulation}
#civic-chronicle button:focus-visible{outline:2px solid #a9ddc5;outline-offset:2px}
#civic-chronicle .civic-content{min-height:0;overflow:auto;overscroll-behavior:contain;padding:12px;display:grid;gap:12px}
#civic-chronicle .civic-status{font-size:12px;color:#b7c6d3;overflow-wrap:anywhere}
#civic-chronicle .civic-districts{display:grid;grid-template-columns:repeat(auto-fit,minmax(115px,1fr));gap:8px}
#civic-chronicle .civic-district{border:1px solid #394d60;border-radius:10px;background:#172433;padding:9px;min-width:0}
#civic-chronicle .civic-district strong{display:block;font-size:15px;color:#a9ddc5}
#civic-chronicle .civic-district[data-condition="stirred"] strong{color:#ffd690}
#civic-chronicle .civic-district[data-condition="busy"] strong{color:#b7dbfc}
#civic-chronicle .civic-district small{display:block;color:#b9cad7;overflow-wrap:anywhere}
#civic-chronicle h3{font-size:14px;color:#eaf4ff}
#civic-chronicle ol{list-style:none;padding:0;margin:0;display:grid;gap:8px}
#civic-chronicle li{border-left:3px solid #7398b7;border-radius:7px;background:#1b2837;padding:9px;overflow-wrap:anywhere}
#civic-chronicle li[data-kind="district-calm"]{border-color:#a9ddc5}
#civic-chronicle li strong{display:block;color:#f1f5f9}
#civic-chronicle li .civic-meta{display:block;font-size:11px;color:#b0c6d9;line-height:1.5}
#civic-chronicle li p{margin-top:4px;color:#e0e7ed;font-size:13px}
#civic-chronicle .civic-note{font-size:11px;color:#a9bac8}
`;
const node=(tag,text,cls)=>{const o=document.createElement(tag);if(text!==undefined)o.textContent=text;if(cls)o.className=cls;return o;};
function ensureStyle(){
  if(document.getElementById(STYLE_ID))return;
  const s=node('style',CSS);s.id=STYLE_ID;document.head.append(s);
}
function openDialog(city,channel){
  if(document.querySelector('dialog[open]'))return false;
  ensureStyle();
  const dialog=node('dialog');dialog.id=DIALOG_ID;dialog.setAttribute('aria-labelledby','civic-chronicle-title');
  const header=node('header'),heading=node('div'),kicker=node('span','Precinct 1 · Preview','civic-kicker'),title=node('h2','City Pulse');
  title.id='civic-chronicle-title';heading.append(kicker,title);
  const close=node('button','Close');close.type='button';close.setAttribute('aria-label','Close City Pulse');close.autofocus=true;
  close.addEventListener('click',()=>dialog.close());header.append(heading,close);
  const content=node('div',undefined,'civic-content'),status=node('p',undefined,'civic-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const districts=node('div',undefined,'civic-districts'),historyTitle=node('h3','Recent city events'),history=node('ol');
  const empty=node('p'),lastRecovery=node('p',undefined,'civic-status'),note=node('p','Fictional shared-city preview · last 32 retained records, within the current simulation. Read-only; no market or wallet activity.','civic-note');
  districts.setAttribute('aria-label','Current district conditions');history.setAttribute('aria-label','Recent city events');
  content.append(status,districts,lastRecovery,historyTitle,history,empty,note);dialog.append(header,content);document.body.append(dialog);
  function render(view){
    const scroll=content.scrollTop;
    districts.replaceChildren();history.replaceChildren();
    dialog.dataset.historyState=view.available?'live':'unavailable';
    if(!view.available){
      delete dialog.dataset.revision;delete dialog.dataset.lastSeq;
      status.textContent='City history unavailable. A current shared BURN City snapshot is required.';
      historyTitle.hidden=true;districts.hidden=true;history.hidden=true;empty.hidden=true;lastRecovery.hidden=true;lastRecovery.textContent='';
      return;
    }
    dialog.dataset.revision=String(view.revision);dialog.dataset.lastSeq=String(view.lastSeq);
    status.textContent=`Current shared record · Event #${view.lastSeq} · Revision ${view.revision} · ${view.updatedText}`;
    historyTitle.hidden=false;historyTitle.textContent='Recent city events · '+view.rows.length;districts.hidden=false;history.hidden=false;empty.hidden=view.rows.length!==0;
    const recovery=view.rows.find(e=>e.kind==='district-calm');lastRecovery.hidden=!recovery;
    lastRecovery.textContent=recovery?('Last recorded recovery · '+recovery.districtName+' · #'+recovery.seq+' · '+recovery.atText):'';
    empty.textContent='No accepted civic events have been recorded in this simulation yet.';
    for(const d of view.districts){
      const card=node('div',undefined,'civic-district');card.dataset.district=d.id;card.dataset.condition=d.condition;
      card.append(node('span',d.name),node('strong',d.label),node('small',`Sim strain ${d.strain}/100`),node('small',d.causeSeq===null?'No active civic cause':`Active cause · Event #${d.causeSeq}`));
      districts.append(card);
    }
    for(const e of view.rows){
      const row=node('li');row.dataset.eventId=e.id;row.dataset.kind=e.kind;row.dataset.district=e.district;row.dataset.seq=String(e.seq);
      const time=node('time',e.atText);time.dateTime=new Date(e.at).toISOString();
      const meta=node('span',undefined,'civic-meta');meta.append(document.createTextNode(e.districtName+` · #${e.seq} · `),time);
      row.append(node('strong',e.title+(e.subject?' · '+e.subject:'')),meta,node('p',e.reason));history.append(row);
    }
    content.scrollTop=scroll;
  }
  const clearInput=()=>{
    for(const k of Object.keys(city.input?.keys||{}))city.input.keys[k]=0;
    for(const k of Object.keys(city.input?.tb||{}))city.input.tb[k]=0;
    if(city.input?.joy){city.input.joy.x=0;city.input.joy.y=0;city.input.joy.id=null;}
  };
  dialog.showModal();
  const previous=window.__exploreLock,lock=()=>dialog.open||!!previous?.();window.__exploreLock=lock;clearInput();
  for(const type of ['keydown','keypress','keyup'])dialog.addEventListener(type,e=>e.stopPropagation());
  const unsubscribe=channel.subscribeChronicle(render);
  dialog.addEventListener('close',()=>{
    unsubscribe();clearInput();
    if(window.__exploreLock===lock)window.__exploreLock=previous;
    dialog.remove();
  },{once:true});
  return true;
}

// No persistent HUD; use BURN City's existing proximity + native E/USE route.
export function mountCivicChronicle({city,station,channel,enabled}){
  const point=civicBulletinPoint(station);
  if(!point||!enabled||window.__cityScene!=='xrpl')return false;
  const blocked=()=>!!(document.hidden||window.__cityPaused||window.__cityWanted?.active||
    window.__burnTowerOpen||window.__estatesIslandLive?.active||window.__undercroft?.active||
    window.__traffic?.loaners?.active||window.__fleetShip?.()||window.__wildsTravelLocked?.()||(window.__citySpace?.state?.()?.stage||'parked')!=='parked'||window.__boat?.active||window.__skate?.active||
    window.__jet?.on||window.__web?.WEB?.on||window.__exploreLock?.()||window.__npcChatOpen||
    window.__bcMenu?.isOpen?.()||document.querySelector('dialog[open]'));
  const distance=p=>civicBulletinDistance(point,p,{enabled,scene:window.__cityScene,room:window.__cityRoom,
    mode:city.getMode?.(),grounded:city.P?.onGround,blocked:blocked()});
  (window.__interactors ||= []).push(p=>{
    const d=distance(p);if(d===null)return null;
    return {d:Math.max(0,d-.8),label:'Read City Pulse · Precinct 1',act:()=>{
      if(distance(city.P?.pos)!==null)openDialog(city,channel);
    }};
  });
  return true;
}
