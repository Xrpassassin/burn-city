import './raccoon-companion.mjs';
import './chicken-companion.mjs';
import { chickenWire } from './chicken-companion.mjs';
import { peerChickenFlock } from './chicken-companion-core.mjs';
import { companionWire, raccoonsShown } from './raccoon-companion.mjs';
import { peerCompanionOn } from './raccoon-companion-core.mjs';
import { makeCityWanted } from './city-wanted.mjs';
import { makeNpcTakedown } from './npc-takedown.mjs';
import { sharedResidentReceipt, sharedSocialReceipt, sharedSocialRows } from './citizens-core.mjs';
import {sharedHelpPresentation} from './shared-help-presentation.mjs';
import { sharedTrafficReceipt } from './city-shared-traffic-core.mjs';
import { civicPrecinctChannel } from './civic-precinct-channel.mjs';
import {readPublicEconomy,readPublicMartStock} from './city-npc-economy-core.mjs';
import {readPublicMartLocker,lockerAdvance} from './city-aion-field-locker-core.mjs';
import { makeCurbClaimBudget,curbDriveHeartbeatReady } from './city-curb-confirm.mjs';
import { enabledPlanet, universeRoutes } from './planet-entry-policy.mjs';
import { chainCity } from './chain-city.mjs';
// Burn City: interactive city layer.
// 1) Recent burns on the tower card (read-only ledger query, on demand, cached).
// 2) Online players as light markers with name tags (game server ?mode=city presence channel).
// 3) City chat panel + speech bubbles (signed-in XAMAN accounts post; stored + moderated by the social backend).
// No keys, no signing, no custody: trades open on xrpburn.com in the user's own wallet.
import * as THREE from 'three';
import {isFirekeeperAvatarReceipt,firekeeperSelfProof,firekeeperPresentationEnabled,firekeeperInspectionReady} from './firekeeper-player-look.mjs';
import { buildNftChar, disposeNftChar } from './nftchar.js';
import * as NftPick from './nftpick.js';
import { droneGeo } from './drone.js';
import { NFT_PLAYER_AVATARS_ENABLED } from './experience-avatar-policy.mjs';
import { buildPlayerWalker, poseWalker, setWalkerModel, setWalkerBodyHidden } from './walker.js';
import { getPlayerModel, modelToWire, modelFromWire, playerModelOr } from './player-model-choice.mjs';
import { trustedServer } from './trusted-server.mjs';   // ?citysrv= only via the shared allowlist (sends the bearer token)
import { pingCityVisit } from './visit-stats.mjs';
const Q=new URLSearchParams(location.search);
const SRV=trustedServer(Q.get('citysrv'));
const requestedCity=Q.get('city');
const cityRoom=chainCity(requestedCity)&&enabledPlanet(requestedCity,await universeRoutes())?requestedCity:'xrpl';
window.__cityRoom=cityRoom;
const firekeeperPreview=firekeeperPresentationEnabled(cityRoom,Q.get('firekeeper'));
const civicRequested=Q.get('civicsim')==='1'&&cityRoom==='xrpl';
if(civicRequested)civicPrecinctChannel.start(cityRoom,null);
const WS=SRV.replace(/^http/,'ws')+'/?mode=city'+(cityRoom==='xrpl'?'':'&city='+encodeURIComponent(cityRoom));
const $=id=>document.getElementById(id);
const el=(t,c,txt)=>{const e=document.createElement(t);if(c)e.className=c;if(txt!=null)e.textContent=txt;return e};
const ago=ms=>{const s=Math.max(1,(Date.now()-ms)/1e3|0);return s<60?s+'s':s<3600?(s/60|0)+'m':s<86400?(s/3600|0)+'h':(s/86400|0)+'d'};
const short=v=>v>=1e9?(v/1e9).toFixed(2)+'B':v>=1e6?(v/1e6).toFixed(2)+'M':v>=1e3?(v/1e3).toFixed(1)+'k':(+v).toFixed(v<10?2:0);

// ---------- 1) recent burns ----------
const burnCache=new Map();
async function recentBurns(iss,cur){const c=burnCache.get(iss);if(c&&Date.now()-c.t<120e3)return c.v;
  const body=JSON.stringify({method:'account_tx',params:[{account:iss,limit:200,ledger_index_min:-1,ledger_index_max:-1,forward:false}]});
  let r;for(const u of ['https://xrplcluster.com/','https://s1.ripple.com:51234/']){try{r=await (await fetch(u,{method:'POST',headers:{'content-type':'application/json'},body,signal:AbortSignal.timeout?AbortSignal.timeout(9000):undefined})).json();if(r&&r.result&&r.result.transactions)break}catch(e){r=null}}
  if(!r||!r.result||!r.result.transactions)throw new Error('ledger');
  const v=[];for(const t of r.result.transactions){const tx=t.tx||t.tx_json,m=t.meta;if(!tx||!m||m.TransactionResult!=='tesSUCCESS'||tx.TransactionType!=='Payment'||tx.Destination!==iss)continue;
    const a=m.delivered_amount||tx.Amount;if(!a||typeof a!=='object'||a.issuer!==iss||a.currency!==cur)continue;
    v.push({amt:+a.value,when:(tx.date+946684800)*1e3,hash:tx.hash||t.hash,from:tx.Account});if(v.length>=5)break}
  burnCache.set(iss,{t:Date.now(),v});return v}
window.__onCard=async box=>{const l=box.querySelector('.rbl');if(!l)return;const {iss,cur,tok}=l.dataset;
  try{const v=await recentBurns(iss,cur);if(!l.isConnected)return;l.replaceChildren();
    if(!v.length){l.append(el('span','dim','No burns in the latest 200 issuer transactions.'));return}
    for(const b of v){const a=el('a','rbi');a.href='https://livenet.xrpl.org/transactions/'+b.hash;a.target='_blank';a.rel='noopener';
      a.append(el('b',null,'🔥 '+short(b.amt)+' '+tok),el('span','dim',b.from.slice(0,6)+'…'),el('span','dim',ago(b.when)+' ago'));l.append(a)}}
  catch(e){if(l.isConnected){l.replaceChildren(el('span','dim','Ledger busy, try again in a moment.'))}}};

// ---------- 2+3) presence + chat ----------
const W=()=>window.__city;
const MOB=matchMedia('(pointer:coarse)').matches||/Mobi|Android|iPhone|iPad/.test(navigator.userAgent);
const token=()=>{try{return localStorage.bcToken||''}catch(e){return ''}};
const PAL=[0x3cf3ff,0xff8a2a,0xb06bff,0x4dff9a,0xffd23c,0xff5ab4,0x5aa0ff,0xff4d4d];
const colOf=s=>{let h=0;for(const ch of String(s))h=(h*31+ch.charCodeAt(0))|0;return PAL[Math.abs(h)%PAL.length]};
// Existing per-socket ingress remains server-owned. Count only actual sends
// locally so a single curb intent can reserve its fresh ground pose + claim.
const curbClaimBudget=makeCurbClaimBudget();
function sendCityPacket(o){if(!ws||ws.readyState!==1)return false;ws.send(JSON.stringify(o));curbClaimBudget.note(performance.now());return true;}
window.__citySend=o=>{
  if(!ws||ws.readyState!==1)return false;
  // A touch event can arrive after a long frame. Refresh the truthful
  // presence before explicit street consent, marshal challenge or curb claim on this same
  // socket; the server still validates walking freshness and the lease.
  const curbClaim=o.t==='cv'&&(o.op==='claim'||o.op==='claim-active');
  if(curbClaim){
    if(!curbClaimBudget.allows(2,performance.now())||!sendPos(performance.now(),true))return false;
  }else if(o.t==='civic-support'||o.t==='cj'||(o.t==='wanted'&&['street-start','challenge'].includes(o.op)))sendPos(performance.now(),true);
  if(o.t==='wanted'&&o.op==='leave')window.__traffic?.loaners?.noteLeaveIntent?.();
  return sendCityPacket(o);
};
let firekeeperWelcomeId=0,firekeeperSocketToken="";
let ws=null,myId=0,canChat=false,online=0,retry=0,lastSend=0,lastPos='',unread=0,open=false;
const peers=new Map();const cityWanted=makeCityWanted({world:W, peers,self:()=>myId,send:o=>window.__citySend(o)});window.__peers=peers;const npcKo=window.__npcTakedown=makeNpcTakedown({world:W,self:()=>myId,send:o=>window.__citySend(o)});let onMsg=null;if(/[?&]debug=1/.test(location.search))window.__cityMsg=m=>onMsg&&onMsg({data:JSON.stringify(m)});const layer=el('div');layer.id='ptags';document.body.append(layer);
let geo=null;const mats=new Map();
const CAP=MOB?24:120;let IB=null;
function inst(){if(IB)return IB;const C=W(),g=droneGeo();const mk=(geo,mat)=>{const m=new THREE.InstancedMesh(geo,mat,CAP);m.userData.peer=1;m.count=0;m.frustumCulled=false;m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);C.S.add(m);return m};
  IB={body:mk(g.body,new THREE.MeshBasicMaterial({color:0xffffff})),rot:mk(g.rot,new THREE.MeshBasicMaterial({color:0xaab0c0,transparent:true,opacity:.6})),
   glow:mk(new THREE.CircleGeometry(1.8,14).rotateX(-Math.PI/2).translate(0,-.3,0),new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.6,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}))};return IB}
// remote walker: simple figure in the visitor's colour (verified NFT holders show their NFT character instead)
// Smoothed ground speed of a remote walker (m/s) from its interpolated position, so its
// Gas Mask Guy steps in time and switches to Run when the player is sprinting.
// dt-based exponential smoothing (~0.1 s), so it reads the same at 20 or 120 fps.
function peerSpeed(p,now){const x=p.g.position.x,z=p.g.position.z,q=p.sq;if(q&&q.t===now)return p.gs||0;p.sq={x,z,t:now};if(!q||now-q.t<=0)return p.gs||0;
 const dt=(now-q.t)/1000,raw=Math.hypot(x-q.x,z-q.z)/dt;if(raw<40)p.gs=(p.gs||0)+(raw-(p.gs||0))*(1-Math.exp(-dt/.1));return p.gs||0;}
function walkLook(p){
  if(p.cv){if(p.nc)p.nc.visible=false;if(p.wk)p.wk.visible=false;p.mv=false;return;}
  const walk=p.md==='w'||p.md==='b';if(p.nc&&p.nc.userData.avatarSkin?.model!==playerModelOr(p.pm))setNft(p);   // NFT look rides on their chosen body (mage by default)
  if(walk&&!p.nc&&NFT_PLAYER_AVATARS_ENABLED&&nfts.has(p.id)&&W().C.position.distanceToSquared(p.g.position)<85*85)setNft(p);if(p.nc&&(!walk||W().C.position.distanceToSquared(p.g.position)>120*120))setNft(p);if(walk&&!p.nc&&!p.wk){const c=p.g.userData.color,k=(p.name||p.id||'').toString().split('').reduce((a,ch)=>a+ch.charCodeAt(0),0),g=buildPlayerWalker({suit:new THREE.Color(0x1a2030).lerp(c,.35).getHex(),accent:c.getHex(),skin:k%5,lite:!!(W()&&(W().MOBILE||W().TIER==='low')),model:p.pm});p.g.add(g);p.wk=g;p.wph=Math.random()*6}
  if(p.wk&&p.pm&&p.wk.userData.avatarSkin?.model!==p.pm)setWalkerModel(p.wk,p.pm);   // their Settings > Player choice (presence pm)
  if(p.wk){p.wk.visible=walk&&!p.nc;if(p.wk.visible){const dx=p.tx-p.g.position.x,dz=p.tz-p.g.position.z,mv=Math.abs(dx)+Math.abs(dz)>.05;p.mv=mv;if(p.em==='moonwalk')p.wk.rotation.y=p.r;else if(mv)p.wk.rotation.y=Math.atan2(-dx,-dz);const now=performance.now();p.wph+=mv?(now-(p.wl||now))/1000*9:0;p.wl=now;p.wk.userData.defaultAvatar?.setLod?.(W().C.position.distanceToSquared(p.g.position)>40*40);const sp=peerSpeed(p,now);poseWalker(p.wk,p.wph,mv?.8:0,now/1000,p.md==='w'&&sp>7.5,sp,!!p.j,p.em==='moonwalk'?'Moonwalk':null);p.wk.position.y=p.md==='b'?.3:0}}
  if(p.nc)p.nc.visible=walk;}
function mkMarker(color){const g=new THREE.Group();g.userData.peer=1;g.userData.color=new THREE.Color(color);g.userData.core=new THREE.Object3D();W().S.add(g);return g}
const _m4=new THREE.Matrix4(),_q4=new THREE.Quaternion(),_s4=new THREE.Vector3(1,1,1),_y4=new THREE.Vector3(0,1,0),_dk=new THREE.Color(0x2a3040);
const GOLD=new THREE.Color(0xffb020);
// holder flair (server-verified BURN tier, bit 4 = OG): tint/scale the existing drone glow; walkers get one instanced feet glow (1 draw call), off on Low quality
const FLC=[null,new THREE.Color(0xff7a1a),new THREE.Color(0xff3d6e),new THREE.Color(0xffd75a)],FLB=['','🔥','💎','🐋'],FLN=['','BURN holder','Big BURN holder','BURN whale'];const flLow=()=>W()&&W().TIER==='low';
let FI=null;function flInst(){if(FI)return FI;FI=new THREE.InstancedMesh(new THREE.RingGeometry(.35,1.15,20).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.55,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}),CAP);FI.count=0;FI.userData.peer=1;FI.frustumCulled=false;FI.instanceMatrix.setUsage(THREE.DynamicDrawUsage);W().S.add(FI);return FI}
function setFlair(p,f){f=f|0;if(p.flt===f)return;p.flt=f;let b=p.tag.querySelector('.pfl');const t=f&3,og=f&4;if(!t&&!og){if(b)b.remove();return}if(!b){b=el('span','pfl');p.tag.querySelector('.pn').prepend(b)}b.textContent=(og?'OG ':'')+FLB[t];b.title=[og?'Long-time player':'',FLN[t]].filter(Boolean).join(' · ');b.dataset.t=t}
const _fs=new THREE.Vector3();function drawInst(t){const I=inst();let n=0;const cam=W().C.position,list=[...peers.values()];if(list.length>CAP)list.sort((a,b)=>a.g.position.distanceToSquared(cam)-b.g.position.distanceToSquared(cam));
  const RM=window.__peerRealm;for(const p of list){if(n>=CAP)break;if(p.md==='w'||p.md==='b'||p.sh||(RM&&!RM(p.tx,p.tz))){continue}const P=p.g.position;_q4.setFromAxisAngle(_y4,p.r||0);_m4.compose(_v.set(P.x,P.y+2.4+Math.sin(t*2+p.id)*.25,P.z),_q4,_s4);
    I.body.setMatrixAt(n,_m4);I.body.setColorAt(n,_dk.clone().lerp(p.g.userData.color,.35));{const ft=(p.flt&3)&&!flLow()?p.flt&3:0;if(ft){_m4.compose(_v,_q4,_fs.setScalar(1+ft*.18+Math.sin(t*3+p.id)*.06))}I.glow.setMatrixAt(n,_m4);I.glow.setColorAt(n,ft?FLC[ft]:p.k?GOLD:p.g.userData.color);if(ft)_m4.compose(_v,_q4,_s4)}
    _q4.setFromAxisAngle(_y4,(p.r||0)+t*25);_m4.compose(_v,_q4,_s4);I.rot.setMatrixAt(n,_m4);n++}
  if(!flLow()){const F=flInst();let m=0;for(const p of list){if(m>=CAP)break;const ft=p.flt&3;if(!ft||!(p.md==='w'||p.md==='b')||!p.mv)continue;const P=p.g.position,sc=.8+ft*.15+Math.sin(t*6+p.id)*.08;_q4.setFromAxisAngle(_y4,t*1.5);_m4.compose(_v.set(P.x,P.y+.06,P.z),_q4,_fs.setScalar(sc));F.setMatrixAt(m,_m4);F.setColorAt(m,FLC[ft]);m++}F.count=m;F.instanceMatrix.needsUpdate=true;if(F.instanceColor)F.instanceColor.needsUpdate=true}else if(FI)FI.count=0;
  for(const k in I){I[k].count=n;I[k].instanceMatrix.needsUpdate=true;if(I[k].instanceColor)I[k].instanceColor.needsUpdate=true}}
function upsert(id,name,guest,x,y,z,r){if(id===myId||!W()||!W().S)return;let p=peers.get(id);
  if(!p){const color=colOf(name);const tag=el('div','ptag');tag.style.setProperty('--c','#'+color.toString(16).padStart(6,'0'));const nm=el('span','pn',guest?'visitor':'✓ '+(/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(name)?name.slice(0,5)+'…'+name.slice(-4):name.length>14?name.slice(0,13)+'…':name));tag.append(nm);layer.append(tag);
    p={id,name,g:mkMarker(color),tag,bub:null,bubT:0,tx:x,ty:y,tz:z};p.g.position.set(x,y,z);peers.set(id,p);setNft(p)}
  if(Math.hypot(x-p.tx,z-p.tz)>(p.sh?400:60))p.g.position.set(x,y,z);   // teleport (The Wilds deep gate): snap instead of gliding across the map
  p.tx=x;p.ty=y;p.tz=z;p.r=r;p.seen=Date.now()}
const nfts=new Map();   // peer id -> verified NFT character look (server only sends it for the wallet that owns it)
let activeNftModels=0;const nftModelCap=()=>W()&&(W().MOBILE||W().TIER==='low')?4:8;
function setNft(p){if(!NFT_PLAYER_AVATARS_ENABLED)return;const n=nfts.get(p.id)||null,c=W(),active=(p.md==='w'||p.md==='b')&&c.C.position.distanceToSquared(p.g.position)<120*120;if(!n||!active){if(p.nc){disposeNftChar(p.nc);p.nc=null;activeNftModels=Math.max(0,activeNftModels-1)}p.g.userData.core.visible=true;return}if((p.nc&&p.nc.userData.nftId)===n.id&&p.nc.userData.avatarSkin?.model===playerModelOr(p.pm))return;if(p.nc){disposeNftChar(p.nc);p.nc=null;activeNftModels=Math.max(0,activeNftModels-1)}if(activeNftModels>=nftModelCap()){p.nftDeferred=true;p.g.userData.core.visible=true;return}p.nftDeferred=false;p.g.userData.core.visible=false;try{p.nc=buildNftChar(n,{srv:SRV,card:true,lite:!!(c&&(c.MOBILE||c.TIER==='low')),firekeeperVerified:firekeeperPreview&&isFirekeeperAvatarReceipt(n),scene:c.S,model:playerModelOr(p.pm)});p.g.add(p.nc);activeNftModels++}catch(e){p.nc=null;p.g.userData.core.visible=true}}
function drop(id){nfts.delete(id);const p=peers.get(id);if(!p)return;p.wk?.userData.defaultAvatar?.dispose();if(p.nc){disposeNftChar(p.nc);activeNftModels=Math.max(0,activeNftModels-1)}if(p.boat)window.__boat.removeBoat(p.boat);W().S.remove(p.g);p.tag.remove();peers.delete(id)}
const cut=t=>t.length>80?t.slice(0,79)+'…':t;let selfBub=null,selfT=0;
function bubble(pid,text){if(pid===myId){if(!selfBub){selfBub=el('div','pbub pself');document.body.append(selfBub)}selfBub.textContent=cut(text);selfBub.classList.remove('out');selfBub.style.display='';selfT=Date.now()+5000;return}
  const p=peers.get(pid);if(!p)return;if(!p.bub){p.bub=el('div','pbub');p.tag.prepend(p.bub)}p.bub.textContent=cut(text);p.bub.classList.remove('out');p.bubT=Date.now()+5000}

// chat panel
const panel=el('div');panel.id='cityChat';panel.innerHTML='<button class="cch" aria-expanded="false" aria-label="City chat"><span class="cic">💬</span><span class="cdot"></span><span class="ctl">City chat</span><span class="cn"></span><span class="cun" hidden></span><span class="car">▴</span></button><div class="cbody"><div class="clog" role="log" aria-live="polite"></div><div class="cfoot"></div></div>';
document.body.append(panel);
const log=panel.querySelector('.clog'),foot=panel.querySelector('.cfoot'),head=panel.querySelector('.cch');
function setOpen(v){open=v;panel.classList.toggle('open',v);head.setAttribute('aria-expanded',v);if(v){unread=0;badge();log.scrollTop=log.scrollHeight}}
head.onclick=()=>setOpen(!open);
// auto-hide during tour, replay, first-person modes and burn-alert sweeps; restore afterwards (state kept)
setInterval(()=>{const c=W();if(!c)return;const hide=c.getMode()!=='orbit'||c.isTour()||document.body.classList.contains('replay')||!!document.querySelector('.alertPill:not([hidden])');panel.classList.toggle('autohide',hide)},400);
addEventListener('pointerdown',e=>{if(open&&!panel.contains(e.target)&&e.target.closest&&!e.target.closest('#info'))setOpen(false)},true);
function badge(){const b=panel.querySelector('.cun');b.hidden=!unread;b.textContent=unread>9?'9+':unread;panel.querySelector('.cn').textContent=online?`· ${online} online`:'· offline'}
const hidden=new Set(JSON.parse(localStorage.bcHidden||'[]'));
function addMsg(m,live){if(hidden.has(m.acct))return;const row=el('div','cm');row.dataset.id=m.id;
  const n=el('b',null,m.name);n.style.color='#'+colOf(m.name).toString(16).padStart(6,'0');row.append(n,el('span','ct',m.b),el('i','dim',ago(m.ts)));
  if(token()&&m.acct){const rep=el('button','crep','⚑');rep.title='Report & hide';rep.setAttribute('aria-label','Report message');rep.onclick=async()=>{rep.disabled=true;
      try{await fetch(SRV+'/social/report',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token()},body:JSON.stringify({kind:'chat',id:m.id,reason:'city chat'})})}catch(e){}
      hidden.add(m.acct);localStorage.bcHidden=JSON.stringify([...hidden].slice(-200));log.querySelectorAll('.cm').forEach(r=>r._acct===m.acct&&r.remove());toast('Reported. You won\'t see this player\'s messages.')};row.append(rep)}
  row._acct=m.acct;log.append(row);while(log.children.length>60)log.firstChild.remove();
  if(live){if(!open){unread++;badge()}if(log.scrollHeight-log.scrollTop-log.clientHeight<120)log.scrollTop=log.scrollHeight}}
function toast(t){const d=el('div','ctoast',t);panel.append(d);setTimeout(()=>d.remove(),3200)}
function renderFoot(){foot.replaceChildren();
  if(canChat){const f=el('form','cform'),i=el('input');i.maxLength=140;i.placeholder='Say something to the city…';i.setAttribute('aria-label','Chat message');i.enterKeyHint='send';
    const b=el('button',null,'Send');f.append(i,b);f.onsubmit=e=>{e.preventDefault();let t=i.value.trim();if(!t||!ws||ws.readyState!==1)return;while(new Blob([t]).size>400)t=t.slice(0,-1);sendCityPacket({t:'c',b:t});i.value=''};
    i.addEventListener('keydown',e=>e.stopPropagation());i.addEventListener('keyup',e=>e.stopPropagation());foot.append(f);foot.append(pickBtn)}
  else{const a=el('a','csign','Sign in with XAMAN to chat');a.href='social/';foot.append(a,el('div','dim cnote','Guests can watch. Be kind: messages are moderated.'))}}
renderFoot();

function applyWantedSnapshot(m){
  if(cityWanted.citywide&&cityWanted.active&&Array.isArray(m.wanted)&&!m.wanted.some(r=>r[0]===myId)){
    const me=m.p.find(r=>r[0]===myId);
    if(me)window.__traffic?.loaners?.cancelWantedHandoff?.({x:me[3],y:me[4],z:me[5]});
  }
  cityWanted.snapshot(m.wanted,m.wch);
}
// Clear the row on connectivity loss, not the last confirmed resident capability.
const clearAionEconomy=()=>{delete window.__cityAionEconomy;delete window.__cityAionMartStock;delete window.__cityAionMartLocker;delete window.__cityAionMartLockerRequired;};
const setAionEconomy=(economy,stock,locker)=>{
  const prior=window.__cityAionMartLocker,owned=readPublicMartStock(stock,economy),placed=locker===undefined?null:readPublicMartLocker(locker,owned,economy);
  window.__cityAionEconomy=economy;
  if(locker!==undefined)window.__cityAionMartLockerRequired=true;
  // A missing/corrupt or regressed known distribution must not display a
  // legacy carried bag. An old server without the optional field unchanged.
  if(owned&&(!window.__cityAionMartLockerRequired||placed&&(!prior||placed.revision>=prior.revision))){window.__cityAionMartStock=owned;if(placed)window.__cityAionMartLocker=placed;else delete window.__cityAionMartLocker;}
  else {delete window.__cityAionMartStock;delete window.__cityAionMartLocker;}
};
function connect(){if(ws||document.hidden||window.__estatesCityPresencePaused)return;firekeeperWelcomeId=0;clearAionEconomy();window.__citySharedResidents=null;sharedHelpPresentation.reset();window.__citySharedSocialAwaitWelcome=true;window.__cityMovingTraffic=null;window.__cityMovingTrafficAwaitWelcome=true;/* new session: ids restart after a server restart, so forget every old id->NFT mapping and marker */for(const id of [...peers.keys()])drop(id);nfts.clear();const t=token();firekeeperSocketToken=t;try{ws=new WebSocket(WS+(t?'&token='+encodeURIComponent(t):''))}catch(e){return later()}
  // A new socket must receive its own welcome before publishing resident rows.
  // Old socket callbacks cannot restore a row after a reconnect or pause.
  const residentSocket=ws;let residentWelcomed=false;curbClaimBudget.reset();
  civicPrecinctChannel.start(cityRoom,residentSocket);
  const publishResident=(m,welcome=false)=>{
    if(residentSocket!==ws||(!welcome&&!residentWelcomed))return;
    if(welcome){
      residentWelcomed=true;clearAionEconomy();
      if(cityRoom==='xrpl'&&m.room==='xrpl'&&navigator.onLine!==false&&!document.hidden){
        const economy=readPublicEconomy(m.aionEconomy);if(economy)setAionEconomy(economy,m.aionMartStock,m.aionMartLocker);
      }
    }
    const next=sharedResidentReceipt(window.__citySharedResidentEnabled,m.residents,welcome,navigator.onLine);
    window.__citySharedResidentEnabled=next.enabled;
    window.__citySharedSocialEnabled=sharedSocialReceipt(window.__citySharedSocialEnabled,m.residentSocial,welcome,navigator.onLine);
    if(welcome)window.__citySharedSocialAwaitWelcome=navigator.onLine===false;
    // The social pair is a separate negotiated preview. An offline stale
    // socket cannot repaint it before its own fresh online XRPL welcome.
    window.__citySharedResidents=sharedSocialRows(next.rows,window.__citySharedSocialAwaitWelcome);
    sharedHelpPresentation.offer(window.__citySharedResidents,performance.now(),{enabled:window.__citySharedSocialEnabled===true,welcome});
    // This visual-only traffic capability requires a fresh welcome after
    // offline, even if Chromium retained the old WebSocket OPEN.
    if(welcome)window.__cityMovingTrafficAwaitWelcome=navigator.onLine===false;
    if(!window.__cityMovingTrafficAwaitWelcome){
      const moving=sharedTrafficReceipt(window.__cityMovingTrafficEnabled,window.__cityMovingTraffic,m.movingTraffic,welcome,navigator.onLine);
      window.__cityMovingTrafficEnabled=moving.enabled;window.__cityMovingTraffic=moving.row;
    }
  };
  ws.onopen=()=>{retry=0;panel.classList.add('on')};
  ws.onmessage=onMsg=e=>{let m;try{m=JSON.parse(e.data)}catch(x){return}
    if(residentSocket===ws&&!document.hidden&&!window.__estatesCityPresencePaused&&(m?.t==='w'||m?.t==='civic'))civicPrecinctChannel.accept(residentSocket,m,navigator.onLine!==false);
    if(m.t==='w'){publishResident(m,true);myId=m.id;if(residentSocket===ws)window.__cityCurbCars={enabled:m.curbVehicles===true,self:myId,rows:Array.isArray(m.cv)?m.cv:[],receivedAt:performance.now(),seatReady:navigator.onLine!==false&&Array.isArray(m.cv),seatAwaitWelcome:navigator.onLine===false};if(m.curbVehicles)dispatchEvent(new Event('bc-curb-vehicles'));cityWanted.welcome(m.wantedPreview,m.wantedCitywide,m.fightLayout);npcKo.welcome(m.npcKo);if(residentSocket===ws){window.__cityCarjack={enabled:m.carjack===true,rows:Array.isArray(m.cj)?m.cj:[]};window.__carjack?.welcome(window.__cityCarjack.rows)}if(m.room)window.__cityRoom=m.room;canChat=m.canChat;firekeeperWelcomeId=myId;if(firekeeperPreview)applyMine();window.__myName=m.name||'';window.__jetOK=!!m.jet;if(m.name){window.__myColor=colOf(m.name);dispatchEvent(new CustomEvent('bc-mycolor',{detail:window.__myColor}))}log.replaceChildren();(m.msgs||[]).forEach(x=>addMsg({...x},false));renderFoot();log.scrollTop=log.scrollHeight}
    else if(m.t==='s'){publishResident(m);if(residentSocket===ws&&Array.isArray(m.cj)&&window.__cityCarjack){window.__cityCarjack={...window.__cityCarjack,rows:m.cj};window.__carjack?.rows(m.cj)}if(residentSocket===ws&&residentWelcomed&&window.__cityCurbCars?.enabled&&navigator.onLine!==false)window.__cityCurbCars={...window.__cityCurbCars,rows:Array.isArray(m.cv)?m.cv:[],receivedAt:performance.now(),seatReady:window.__cityCurbCars.seatAwaitWelcome!==true&&Array.isArray(m.cv)};if(m.room)window.__cityRoom=m.room;online=m.n;badge();const ids=new Set();for(const [id,name,guest,x,y,z,r,b,k,md,j,fs,fl,bt,pm,sh] of m.p){ids.add(id);upsert(id,name,guest,x,y,z,r);const q=peers.get(id);if(q){q.cv=Array.isArray(m.cv)&&m.cv.some(v=>v[1]===id)||Array.isArray(m.cj)&&m.cj.some(v=>v[1]===id);q.sh=Array.isArray(sh)&&(sh.length===6||sh.length===7)?sh:null;   /* Space Fleet: ship state [x,y,z,yaw,pitch,pad(,hull)] (space-fleet.mjs draws it) */q.em=m.emotes?.[id]||null;q.rc=peerCompanionOn(m.rc,id);q.rn=Math.max(0,Math.min(5,(m.rn&&typeof m.rn==='object'?m.rn[id]:0)|0));q.cc=peerChickenFlock(m.cc,id);q.pm=modelFromWire(pm);q.b=b;q.bt=bt||'skiff';q.k=k;q.md=md||(b?'b':'f');q.j=j;q.fs=fs||0;setFlair(q,fl)}}for(const id of [...peers.keys()])if(!ids.has(id))drop(id);applyWantedSnapshot(m)}
    else if(m.t==='aion-economy'){
      if(residentSocket===ws&&residentWelcomed&&cityRoom==='xrpl'&&m.room==='xrpl'&&!document.hidden&&navigator.onLine!==false&&window.__cityAionEconomy){
        const economy=readPublicEconomy(m.aionEconomy);
        if(economy&&economy.state.revision>window.__cityAionEconomy.state.revision)setAionEconomy(economy,m.aionMartStock,m.aionMartLocker);
        else if(economy&&economy.state.revision===window.__cityAionEconomy.state.revision){
          const stock=readPublicMartStock(m.aionMartStock,economy),locker=readPublicMartLocker(m.aionMartLocker,stock,economy);
          if(lockerAdvance(window.__cityAionMartLocker,locker,window.__cityAionEconomy,economy,window.__cityAionMartStock,stock))window.__cityAionMartLocker=locker;
        }
      }
    }
    else if(m.t==='civic-support-result'){if(residentSocket===ws&&residentWelcomed&&!document.hidden&&navigator.onLine!==false)window.__npcCivicSupportReply?.(m);}
    else if(m.t==='cv'){window.__traffic?.loaners?.reply(m)}
    else if(m.t==='wanted'){
      if(m.id===myId&&m.active===false&&cityWanted.citywide)window.__traffic?.loaners?.cancelWantedHandoff?.(m.pos);
      cityWanted.event(m);
    }
    else if(m.t==='wanted-kit'){cityWanted.kitEvent(m)}
    else if(m.t==='wanted-nade'){cityWanted.nadeEvent(m)}
    else if(m.t==='wanted-shot'){cityWanted.shotEvent(m)}
    else if(m.t==='nko'){npcKo.event(m)}
    else if(m.t==='cj'){window.__carjack?.event(m)}
    else if(m.t==='wanted-correct'){cityWanted.correct(m)}
    else if(m.t==='wanted-dialog'){cityWanted.dialog(m)}
    else if(m.t==='c'){addMsg(m,true);bubble(m.pid,m.b)}
    else if(m.t==='dock'){window.__cityDock?.(m)}   // Space Fleet docking-port replies (server/space-fleet.js)
    else if(m.t==='fc'){dispatchEvent(new CustomEvent('bc-peer-catch',{detail:m}))}
    else if(m.t==='ab'){dispatchEvent(new CustomEvent('bc-aegis',{detail:m}))}   // AEGIS Response Ops: a peer holding / stabilizing a beacon (aegis.js)
    else if(m.t==='sl'){window.__starlineSeen?.(m)}   // another player's personal Starline pod leaving or arriving
    else if(m.t==='ammx'){dispatchEvent(new CustomEvent('bc-amm-trades',{detail:m}))}   // nearby AMM tube traffic relayed by the server (server/amm-nearby-watch.js)
    else if(m.t==='n'){for(const k in m.m){if(m.m[k])nfts.set(+k,m.m[k]);else nfts.delete(+k);const p=peers.get(+k);if(p)setNft(p);if(firekeeperPreview&&+k===myId)applyMine()}}
    else if(m.t==='e'){if(m.e==='city_full')retry=5;}if(m.t==='e')toast(m.e==='message_removed'?'Message removed (violates chat rules).':m.e==='muted'?'You are muted for a while.':m.e==='slow_down'?'Slow down a little.':m.e==='banned'?'This account can\'t chat.':m.e==='city_full'?'City is full right now.':'Sign in with XAMAN to chat.')};
  ws.onclose=()=>{civicPrecinctChannel.suspend(residentSocket);clearAionEconomy();window.__citySharedResidents=null;sharedHelpPresentation.reset();window.__citySharedSocialAwaitWelcome=true;window.__cityMovingTraffic=null;window.__cityMovingTrafficAwaitWelcome=true;window.__cityCurbCars=null;cityWanted.close();npcKo.close();window.__cityCarjack=null;window.__carjack?.close();ws=null;online=0;badge();for(const id of [...peers.keys()])drop(id);if(firekeeperPreview)applyMine();if(firekeeperPreview)applyMine();later()};ws.onerror=()=>{}}
// Mobile network loss can be reported before the socket close handshake.
addEventListener('offline',()=>{civicPrecinctChannel.suspend(ws);clearAionEconomy();window.__citySharedResidents=null;sharedHelpPresentation.reset();window.__citySharedSocialAwaitWelcome=true;window.__cityMovingTraffic=null;window.__cityMovingTrafficAwaitWelcome=true;if(window.__cityCurbCars?.enabled)window.__cityCurbCars={...window.__cityCurbCars,seatReady:false,seatAwaitWelcome:true};});
// A retained OPEN socket may never receive another welcome after the network
// returns. Confirmed moving-traffic or social, or a requested civic preview, can need this
// resync; use the existing close/retry lifecycle, not an independently opened socket.
addEventListener('online',()=>{
  const socialNeedsWelcome=window.__citySharedSocialEnabled===true&&window.__citySharedSocialAwaitWelcome===true;
  const seatNeedsWelcome=window.__cityCurbCars?.enabled===true&&window.__cityCurbCars.seatAwaitWelcome===true&&!window.__traffic?.loaners?.active;
  if((!civicPrecinctChannel.needsWelcome&&!socialNeedsWelcome&&!seatNeedsWelcome&&(window.__cityMovingTrafficEnabled!==true||!window.__cityMovingTrafficAwaitWelcome))||document.hidden||window.__estatesCityPresencePaused)return;
  if(ws?.readyState===WebSocket.OPEN)ws.close(1000,'shared traffic resync');
  else if(!ws)connect();
});
function later(){if(document.hidden)return;setTimeout(connect,Math.min(30e3,2e3*2**Math.min(retry++,4)))}
document.addEventListener('visibilitychange',()=>{if(document.hidden){civicPrecinctChannel.suspend(ws);clearAionEconomy();window.__citySharedResidents=null;sharedHelpPresentation.reset();window.__citySharedSocialAwaitWelcome=true;window.__cityMovingTraffic=null;window.__cityMovingTrafficAwaitWelcome=true;window.__cityCurbCars=null;cityWanted.close();npcKo.close();window.__cityCarjack=null;window.__carjack?.close();if(ws){ws.onclose=null;ws.close();ws=null;for(const id of [...peers.keys()])drop(id);if(firekeeperPreview)applyMine()}}else connect()});
addEventListener('pagehide',()=>{civicPrecinctChannel.suspend(ws);clearAionEconomy();window.__citySharedResidents=null;sharedHelpPresentation.reset();window.__citySharedSocialAwaitWelcome=true;window.__cityMovingTraffic=null;window.__cityMovingTrafficAwaitWelcome=true;try{if(ws){ws.onclose=null;ws.close();ws=null;if(firekeeperPreview)applyMine()}}catch(e){}});

// my position (few updates on phones)
const _v=new THREE.Vector3(),_d=new THREE.Vector3();
function myPos(){const c=W(),m=c.getMode();if(m==='explore')return [c.P.pos.x,c.P.pos.y,c.P.pos.z];if(m==='fly'){const d=c.drone&&c.drone();const q=d&&d.visible?d.position:c.C.position;return [q.x,q.y-2.4,q.z]}return [c.C.position.x,Math.max(0,c.C.position.y-2.4),c.C.position.z]}
window.__cityWanted=cityWanted;
function sendPos(now,urgent=false){const loaners=window.__traffic?.loaners,cv=loaners?.publicDrive;if(cityWanted.active&&!cityWanted.citywide||!ws||ws.readyState!==1||(!urgent&&(now-lastSend<250||(loaners?.pendingClaimQueued&&!curbClaimBudget.allows(3,performance.now())))))return false;const hold=window.__citySpace?.isInfamousIntercept?.()?cityWanted.streetPose:null,sh=hold?null:window.__fleetShip?.()||null,p=(hold?[hold.x,hold.y,hold.z]:sh?sh.slice(0,3):loaners?.pendingOrigin??myPos()).map(v=>Math.round(v*10)/10),c=W();c.C.getWorldDirection(_d);const em=window.__moonwalk?.active&&c.getMode()==='explore'?'moonwalk':'',r=em?c.avatar.rotation.y:Math.round(Math.atan2(_d.x,_d.z)*100)/100,bt=window.__boat&&window.__boat.active?1:0,boatId=(bt&&window.__boat.cur?.id)||(window.__boat?.getSelectedBoat?.().id)||'skiff',sk=localStorage.bcDroneSkin==='drone_burncoin'?1:0,md=hold?'w':sh?'f':bt?'b':c.getMode()==='explore'?'w':'f',jt=!hold&&window.__jetThrust?1:0,pm=modelToWire(getPlayerModel()),k=p.join()+r+bt+boatId+sk+md+jt+pm+em+companionWire()+chickenWire()+(sh?sh.join():'')+(cv?cv.join():'');
  // Keep the existing presence heartbeat comfortably inside Wanted’s 6.5s idle limit.
  const pursuing=cityWanted.active&&cityWanted.citywide,layoutV=cityWanted.citywide&&Number.isInteger(cityWanted.layoutV)?cityWanted.layoutV:undefined;
  if(!urgent&&k===lastPos&&now-lastSend<(pursuing||cv||window.__traffic?.loaners?.acceptsPublic()?1000:5000))return false;lastPos=k;lastSend=now;return sendCityPacket({t:'p',x:p[0],y:p[1],z:p[2],r,b:bt,bt:boatId,k:sk,md,j:jt,pm,...(em?{em}:{}),...(sh?{sh}:{}),...(cv?{cv}:{}),...(layoutV!=null?{layoutV}:{}),...(companionWire()?{rc:1}:{}),...(raccoonsShown()>1?{rn:raccoonsShown()}:{}),...(chickenWire()?{cc:1}:{})})}

// The same truthful position sender also runs from a bounded wall-clock
// check while the actual foreground public lease is still valid. No extra
// packet when normal rendering is keeping the existing pose cadence.
function curbDriveHeartbeat(){
 const loaners=window.__traffic?.loaners,id=loaners?.publicHeartbeatId;
 if(!id||document.hidden||navigator.onLine===false||ws?.readyState!==1)return;
 const now=performance.now(),c=W();
 if(curbDriveHeartbeatReady({
   visible:!document.hidden&&document.visibilityState==='visible',online:navigator.onLine,
   socketReady:ws?.readyState===1,accessible:!!c&&c.getMode()==='explore'&&!window.__estatesCityPresencePaused&&!window.__jetThrust&&!window.__fleetShip?.(),
   wanted:cityWanted.citywide&&cityWanted.curbClaimReady,room:window.__cityRoom,
   snapshot:window.__cityCurbCars,self:myId,id,pose:loaners?.publicDrive,
   lastSend,budget:curbClaimBudget.allows(1,now)
 },now))sendPos(now);
}
let fr=0,lastLoop=0,lastCivicPoll=0;function loop(now){requestAnimationFrame(loop);
  if(civicRequested&&now>=lastCivicPoll){lastCivicPoll=now+1000;civicPrecinctChannel.poll();}
  const c=W();const ldt=lastLoop?Math.min(.25,Math.max(0,(now-lastLoop)/1000)):1/60;lastLoop=now;if(!c||!peers.size&&!ws){return}fr++;sendPos(now);cityWanted.update(now);if(!peers.size){if(IB)for(const k in IB)IB[k].count=0;return}drawInst(now/1000);
  if(selfBub&&c.P&&c.P.pos){if(selfT&&Date.now()>selfT){selfBub.classList.add('out');selfT=0;setTimeout(()=>{if(!selfT)selfBub.style.display='none'},450)}if(selfBub.style.display!=='none'){_v.set(c.P.pos.x,c.P.pos.y+(c.getMode&&c.getMode()==='walk'?3.2:5),c.P.pos.z);_v.project(c.C);selfBub.style.transform=`translate3d(${((_v.x+1)/2*innerWidth).toFixed(1)}px,${((1-_v.y)/2*innerHeight).toFixed(1)}px,0) translate(-50%,-100%)`;selfBub.style.visibility=_v.z<1?'':'hidden'}}
  // Peer position smoothing per second, not per frame (same feel as the old .12/.18 at 60 fps).
  const k=1-Math.exp(-ldt*(MOB?7.7:11.9)),w=innerWidth,h=innerHeight,doTags=!MOB||fr%2===0,t=now/1000;
  if(firekeeperPreview&&myNft?.userData.firekeeperTick&&token()!==firekeeperSocketToken)applyMine();
  myNft?.userData.firekeeperTick?.();
  const RM=window.__peerRealm;   // The Wilds deep area is its own realm (off-map coords): only draw peers in the same realm as me
  for(const p of peers.values()){if(RM){const same=RM(p.tx,p.tz);p.g.visible=same;if(!same){p.nc?.userData.firekeeperTick?.();if(p.boat)p.boat.visible=false;if(p.tag.style.display!=='none')p.tag.style.display='none';if(p.bub)p.bub.style.display='none';continue}}p.g.position.x+=(p.tx-p.g.position.x)*k;p.g.position.y+=(p.ty-p.g.position.y)*k;p.g.position.z+=(p.tz-p.g.position.z)*k;p.g.userData.core.position.y=2.2+Math.sin(t*2+p.id)*.25;if((p.b||p.boat)&&window.__boat)window.__boat.peer(p);walkLook(p);p.nc?.userData.firekeeperTick?.();if(p.j&&!p.fl){p.fl=new THREE.Mesh(new THREE.ConeGeometry(.16,1,8).rotateX(Math.PI).translate(0,.4,.25),new THREE.MeshBasicMaterial({color:0xff7a1f,transparent:true,opacity:.85,blending:THREE.AdditiveBlending,depthWrite:false}));p.g.add(p.fl)}if(p.fl){p.fl.visible=!!p.j;if(p.j)p.fl.scale.y=.7+Math.random()*.6}if(p.nc&&p.nc.visible){const mv=Math.abs(p.tx-p.g.position.x)+Math.abs(p.tz-p.g.position.z)>.05;if(p.em==='moonwalk')p.nc.rotation.y=p.r+Math.PI;else if(mv)p.nc.rotation.y=Math.atan2(p.tx-p.g.position.x,p.tz-p.g.position.z);p.nc.userData.defaultAvatar?.setLod?.(W().C.position.distanceToSquared(p.g.position)>40*40);{const sp=peerSpeed(p,performance.now());p.nc.userData.anim(t+p.id,mv,false,sp>7.5,sp,!!p.j,false,p.em==='moonwalk'?'Moonwalk':null)}}
    if(p.bub&&p.bubT&&Date.now()>p.bubT){p.bub.classList.add('out');p.bubT=0;const b=p.bub;setTimeout(()=>{if(b.classList.contains('out')){b.remove();if(p.bub===b)p.bub=null}},400)}
    if(!doTags)continue;_v.copy(p.g.position);_v.y+=5;const dist=c.C.position.distanceTo(_v);_v.project(c.C);if(p.bub){const me=c.P&&c.P.pos,far=me?Math.hypot(p.g.position.x-me.x,p.g.position.z-me.z)>70:dist>70;p.bub.style.display=far?'none':''}
    const vis=_v.z<1&&Math.abs(_v.x)<1.1&&Math.abs(_v.y)<1.1&&dist<(p.bub?900:450);
    if(!vis){if(p.tag.style.display!=='none')p.tag.style.display='none';continue}if(p.tag.style.display)p.tag.style.display='';
    p.tag.style.transform=`translate3d(${((_v.x+1)/2*w).toFixed(1)}px,${((1-_v.y)/2*h).toFixed(1)}px,0) translate(-50%,-100%) scale(${Math.max(.75,Math.min(1,160/dist)).toFixed(2)})`}}
if(/[?&]debug=1/.test(location.search))window.__cityChat={bubble,upsert,peers,me:()=>myId};
(function boot(){if(!window.__ready||!W())return setTimeout(boot,500);setTimeout(()=>{connect();pingCityVisit({server:SRV,token:token()});requestAnimationFrame(loop);if(window.__cityScene==='xrpl')setInterval(curbDriveHeartbeat,500)},MOB?1500:400)})();
window.__cityNet={peers,get ws(){return ws},open:setOpen,setPaused(paused){
  window.__estatesCityPresencePaused=Boolean(paused);
  if(paused){civicPrecinctChannel.suspend(ws);clearAionEconomy();window.__citySharedResidents=null;sharedHelpPresentation.reset();window.__citySharedSocialAwaitWelcome=true;window.__cityMovingTraffic=null;window.__cityMovingTrafficAwaitWelcome=true;window.__cityCurbCars=null;cityWanted.close();npcKo.close();window.__cityCarjack=null;window.__carjack?.close();if(ws){ws.onopen=null;ws.onclose=null;ws.onmessage=null;ws.close();ws=null;}online=0;badge();for(const id of [...peers.keys()])drop(id);if(firekeeperPreview)applyMine();if(IB)for(const k in IB)IB[k].count=0;}
  else {lastPos='';lastSend=0;connect();}
}};
// ---------- NFT characters (RACC / Firekeepers / 589 Protocol holders) ----------
const pickBtn=el('button','cnft','🎭 Play as my NFT');pickBtn.hidden=true;pickBtn.type='button';
if(NFT_PLAYER_AVATARS_ENABLED){
  NftPick.mount(SRV,{button:pickBtn});
  // Same authenticated picker, now reachable on foot and touch via existing
  // Settings > Account alongside Wardrobe. No alternate selection path.
  const settings=document.getElementById('secSettings');if(cityRoom==='xrpl'&&settings){
    const row=el('div','row'),label=el('b',null,'NFT character'),button=el('button',null,'Choose NFT character');
    button.type='button';button.id='nftAvatarOpen';button.setAttribute('aria-label','Choose NFT character');
    button.onclick=()=>{
      if(window.__traffic?.loaners?.active||window.__boat?.active||window.__skate?.active||window.__jetThrust||window.__fleetShip?.()){
        window.__bcToast?.('Exit your vehicle before changing NFT character.');return;
      }
      void NftPick.open(SRV);
    };row.append(label,button);settings.append(row);
  }
}
let myNft=null;
const currentFirekeeperProof=n=>firekeeperSelfProof({preview:firekeeperPreview,authenticated:canChat,connected:ws?.readyState===1,selfId:myId,welcomeId:firekeeperWelcomeId,token:token(),socketToken:firekeeperSocketToken,picker:n,receipt:nfts.get(myId)});
// Read-only local presentation capability. The wardrobe never receives the
// token or receipt and cannot select, equip or validate NFTs independently.
window.__canInspectBurnedKnight=()=>firekeeperInspectionReady(currentFirekeeperProof(NftPick.current()),myNft);
// Local NFT look: exactly one body. The NFT look is built on the player's own model (the Hover Mage unless
// they opted into Gas Mask Guy) and the walker's body (model + primitive rig) is hidden underneath it.
// orig.kids = the avatar's own attachments (shadow, ring, jetpack box), never the body or a model node.
function applyMine(){if(!NFT_PLAYER_AVATARS_ENABLED)return;const c=W(),av=c&&c.avatar;if(!av)return setTimeout(applyMine,800);let n=NftPick.current();const body=av.userData.avatarBody||[];
  // The special appearance needs the current authenticated city server's self
  // receipt, never merely a cached picker value. Disconnect/revoke shows default.
  const verified=currentFirekeeperProof(n);
  if(firekeeperPreview&&isFirekeeperAvatarReceipt(n)){n=verified?nfts.get(myId):null;}
  if(verified&&myNft?.userData.firekeeperTick&&myNft.userData.avatarSkin?.model===playerModelOr(av.userData.avatarSkin?.model))return;
  if(!av.userData.orig)av.userData.orig={legs:av.userData.legs,arms:av.userData.arms,kids:[...av.children].filter(k=>!body.includes(k)&&k.name!=='gas-mask-guy'&&k.name!=='folk-avatar'&&k.name!=='fire-wolf-avatar'&&k.name!=='hover-mage'&&k.name!=='hover-mage-aura'&&k.name!=='nft-portrait-card'&&k.name!=='nft-portrait-frame'&&!/^burn-city-nft-/.test(k.name))};
  if(myNft){disposeNftChar(myNft);myNft=null}av.userData.nftCharacter=null;const o=av.userData.orig;
  if(n){try{myNft=buildNftChar(n,{srv:SRV,card:true,lite:!!(c&&(c.MOBILE||c.TIER==='low')),firekeeperVerified:verified,scene:c.S,model:av.userData.avatarSkin?.model});myNft.rotation.y=Math.PI;av.add(myNft);setWalkerBodyHidden(av,true);o.kids.forEach(k=>{if(!k.isLight)k.visible=false});av.userData.legs=myNft.userData.legs;av.userData.arms=myNft.userData.arms;av.userData.nftCharacter=myNft;return}catch(e){}}
  o.kids.forEach(k=>k.visible=k.userData.hideFor!==av.userData.avatarSkin?.model);setWalkerBodyHidden(av,false);av.userData.legs=o.legs;av.userData.arms=o.arms}   // hideFor: the jetpack box stays off on the Hover Mage
addEventListener('bc-player-model',applyMine);   // Settings > Player switched the body: rebuild the NFT look on it
addEventListener('bc-nft',()=>{applyMine();if(ws&&ws.readyState===1)sendCityPacket({t:'nft'})});
(function waitAv(){if(!window.__ready||!W())return setTimeout(waitAv,600);applyMine()})();

