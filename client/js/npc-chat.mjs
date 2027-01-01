// Talk to City NPCs: tap/click a citizen (or press E / Tap-here next to one) to open a compact chat sheet.
// Replies come from POST /api/npcs/chat (server/npc-chat.mjs: Gemini free tier / Anthropic when configured, AION-memory fallback
// otherwise). Kill switches: ?npcchat=0 here, NPC_CHAT=0 on the server. Test hook: ?npcchattest=1 or ?debug=1.
import { citizenChatActivity, citizenWalkupDistance, sharedResidentChatAvailable, sharedResidentRow } from './citizens-core.mjs';
import { civicPrecinctChannel } from './civic-precinct-channel.mjs';
import { civicSupportOffer } from './civic-precinct-chronicle.mjs';
import { creditsPreviewAvailable } from './city-credits-core.mjs';
import { addCinderMarket, cinderMarketAvailable } from './npc-cinder-enterprise.mjs';
import { npcAffectChatLabel } from './npc-affect.mjs';
import { getSharedPsychStore, recordPlayerAction, advanceForgiveness, greetingForNpc, buildPsychContextLine, isApologyText, isPositiveChatText } from './npc-psychology-core.mjs';

const Q = new URLSearchParams(location.search);
let creditsPreview;
const VOICE_ENABLED=Q.get('npcvoice')!=='0', STARTERS_ENABLED=Q.get('npcstarters')!=='0';
const OFF = Q.get('npcchat') === '0', EVENTS_OFF = Q.get('npcevents') === '0';
const TEXT_MAX = 280, HISTORY_MAX = 6;
// Ordinary conversation is passive-only. Keep the prompt/picker and opener in
// agreement so a disabled conversation cannot claim the city's USE interaction.
const conversationAvailable = () => !OFF && !window.__cityWanted?.active;
let base = '', tokenOf = () => { try { return localStorage.getItem('bcToken') || ''; } catch { return ''; } };
let sheet = null, current = null, busy = false, histories = new Map();
let sharedPaused=false, sharedPauseStatus; const interruptedDrafts=new Map();
let confrontation, confrontationButton, confrontationStatus, confrontationBackOff, warned=false;
let civicView=null,supportBox,supportButton,supportStatus,supportKey='',supportPending=null,supportResult=null;
const state = { open: false, npc: null, sent: 0, lastReply: null, lastAi: null };
let voicePlayback=null,voiceInit=null,voiceEpoch=0;
function stopNpcVoice(){if(!VOICE_ENABLED)return;voiceEpoch++;voicePlayback?.cancel();}
// The current rendered subtitle and exact conversation object are the authority.
// No replayed history, stale reply, active INFAMOUS, or hidden actor can speak.
function voiceVisible(npc){return window.__cityScene==='xrpl'&&!document.hidden&&document.hasFocus()&&!document.querySelector('#bcGameMenu.on,#bcGameMenu.vis')&&state.open&&current===npc&&!sharedPaused&&!npc.agent?.hidden&&conversationAvailable()&&sharedResidentChatAvailable(npc.id,npc.agent,window.__citySharedResidents,window.__citySharedResidentEnabled,window.__citySharedSocialEnabled);}
async function speakNpcReply(npc,reply){
 if(!VOICE_ENABLED||!voiceVisible(npc)||window.__city?.soundOn?.()!==true)return;
 const epoch=++voiceEpoch;
 try{
  voiceInit??=Promise.all([import('./npc-voice-playback.mjs'),import('./npc-voice-reviewed.mjs')]).then(([m,pack])=>m.createNpcVoicePlayback({rows:pack.REVIEWED_NPC_VOICE_ROWS,city:()=>window.__city,visible:()=>state.open&&!sharedPaused&&conversationAvailable()}));
  voicePlayback=await voiceInit;
  if(epoch===voiceEpoch&&voiceVisible(npc)&&window.__city?.soundOn?.()===true)await voicePlayback?.speak(npc.id,reply,()=>voiceVisible(npc));
 }catch{/* Existing subtitle is already rendered. Audio must never block chat. */}
}


// Visual attention follows the exact actor selected by the open dialog.
export function activeNpcChatAgent() { return state.open && !sharedPaused ? current?.agent ?? null : null; }

function guestId() {
  try {
    let g = localStorage.getItem('bc_npc_guest');
    if (!/^[A-Za-z0-9_-]{8,40}$/.test(g || '')) { const a = new Uint8Array(12); crypto.getRandomValues(a); g = 'g' + [...a].map(b => b.toString(36).padStart(2, '0')).join('').slice(0, 20); localStorage.setItem('bc_npc_guest', g); }
    return g;
  } catch { return undefined; }
}
const roleLabel = r => ({ gang: 'Cinder Crew', officer: 'Officer', cop: 'Police', fire: 'Firefighter', medic: 'Medic', resident: 'Resident', shopper: 'Shopper', traveler: 'Traveler', driver: 'Driver', pilot: 'Pilot', pirate: 'Pirate', bartender: 'Bartender', guide: 'Ledger guide', warden: 'Warden', scribe: 'Scribe' }[r] || (r ? r[0].toUpperCase() + r.slice(1) : 'Citizen'));

// ---------- who can be talked to ----------
function candidates() {
  const out = [], agents = window.__cityCitizens?.agents || [];
  for (const a of agents) {
    if (a.hidden || a.sharedResidentState==='startled' || !Number.isFinite(a.x)) continue;
    const id = a.mind?.profile?.id || a.named?.id; if (!id || !sharedResidentChatAvailable(id,a,window.__citySharedResidents,window.__citySharedResidentEnabled,window.__citySharedSocialEnabled)) continue;
    out.push({ id, name: a.mind?.profile?.name || a.named?.name || 'Citizen', role: a.mind?.profile?.role || 'resident', x: a.x, y: a.y || 0, z: a.z, agent: a });
  }
  for (const f of window.__npcChatSources || []) { try { for (const c of f() || []) if (c && c.id && Number.isFinite(c.x) && sharedResidentChatAvailable(c.id,c.agent,window.__citySharedResidents,window.__citySharedResidentEnabled,window.__citySharedSocialEnabled)) out.push(c); } catch { /* optional module */ } }
  return out;
}
// Screen-space pick: nearest NPC under the pointer, within a radius scaled by its on-screen height.
export function pickNpcAt(cx, cy, touch = false) {
  const city = window.__city, C = city?.C; if (!C) return null;
  const v = C.position.clone(), t = C.position.clone(), W = innerWidth, H = innerHeight;
  let best = null, bs = Infinity;
  for (const c of candidates()) {
    const dist = Math.hypot(c.x - C.position.x, (c.y + 1) - C.position.y, c.z - C.position.z); if (dist > 48) continue;
    v.set(c.x, c.y + 0.95, c.z).project(C); if (v.z > 1 || v.z < -1) continue;
    t.set(c.x, c.y + 1.85, c.z).project(C);
    const sx = (v.x + 1) / 2 * W, sy = (1 - v.y) / 2 * H, hpx = Math.abs((t.y - v.y) / 2 * H) * 2;
    const r = Math.max(touch ? 30 : 18, Math.min(90, hpx * 0.55)), d = Math.hypot(cx - sx, cy - sy);
    if (d < r && d / r < bs) { bs = d / r; best = c; }
  }
  return best;
}
const WALKUP_REACH=2.2;
function nearestNpc(p, max = WALKUP_REACH) {
  const ground=window.__city?.P?.onGround;
  if(ground!==true)return null;
  let best = null, bd = max;
  for (const c of candidates()) { const d = citizenWalkupDistance(c,p,ground); if (d < bd) { bd = d; best = c; } }
  return best ? { npc: best, d: bd } : null;
}
function openWalkupNpc(target) {
  if(state.open||!conversationAvailable())return false;
  const player=window.__city?.P;
  if(player?.onGround!==true)return false;
  // USE may arrive between the last contextual lookup and the next frame.
  // Re-resolve the exact displayed citizen; never retarget to a new neighbor.
  const live=candidates().find(c=>c.id===target.id&&c.agent===target.agent);
  return !!live&&citizenWalkupDistance(live,player.pos,player.onGround)<WALKUP_REACH&&openNpcChat(live);
}

// ---------- UI ----------
// Use the city’s bundled Barlow 600 face for all chat text, not system-only typography.
const CSS = `#npcChat{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(env(safe-area-inset-bottom,0px) + 10px + var(--npcc-kb,0px));z-index:70;width:min(420px,calc(100vw - 16px));max-height:min(52vh,360px);display:flex;flex-direction:column;background:rgba(12,10,16,.94);border:1px solid #ff9b4a88;border-radius:14px;box-shadow:0 8px 30px #000a;color:#fff;font:600 14px/1.35 "Barlow",system-ui,sans-serif;overflow-y:auto;overscroll-behavior:contain;touch-action:manipulation}
#npcChat[hidden]{display:none}
/* A visible chat owns its bounds immediately; do not let the floating
   Settings gear slide across a newly opened native conversation control. */
html:has(#npcChat:not([hidden])) #bcMenuGear{transition:none!important}
#npcChat .npcc-head{display:flex;align-items:center;gap:8px;padding:8px 8px 6px 12px;border-bottom:1px solid #ffffff1a}
#npcChat .npcc-who{flex:1;min-width:0}#npcChat .npcc-who b{display:block;font-weight:600;font-size:15px;color:#ffe2b8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#npcChat .npcc-who small{display:block;font-size:12px;color:#d9d4cf;overflow-wrap:anywhere}
#npcChat .npcc-affect{display:block;font-size:12px;color:#ffd2a2;line-height:1.2;margin-top:3px}#npcChat .npcc-affect[hidden]{display:none}
#npcChat .npcc-x{flex:none;width:44px;height:44px;border-radius:9px;border:1px solid #ffffff2a;background:#ffffff10;color:#fff;font-size:16px;cursor:pointer}
#npcChat .npcc-cinder{background:#24160e;border:1px solid #a8673d;border-radius:9px;margin:1px 0 6px;padding:0 9px;color:#ffe0c0}
#npcChat .npcc-cinder summary{min-height:44px;align-content:center;font-weight:700;cursor:pointer}
#npcChat .npcc-cinder p{font-size:12px;margin:0 0 6px}
#npcChat .npcc-cinder ul{list-style:none;margin:0;padding:0}
#npcChat .npcc-cinder li{border-top:1px solid #a8673d66;padding:6px 0}
#npcChat .npcc-cinder li span{display:block;color:#dfbfaa;font-size:12px}
#npcChat .npcc-credits{background:#181522;border-color:var(--bc-ember,#a8673d);color:#faf4ff}
#npcChat .npcc-credits>summary{color:var(--bc-ember-hot,#ffbd73)}
#npcChat .npcc-credits button{display:block;width:100%;min-height:44px;margin:4px 0;border:1px solid var(--bc-ember,#ab7954);border-radius:7px;background:#252234;color:inherit;text-align:left;padding:5px 9px;cursor:pointer}
#npcChat .npcc-credits button[hidden]{display:none}
#npcChat .npcc-credits button:focus-visible{outline:2px solid var(--bc-ember-hot,#ffbd73);outline-offset:1px}
#npcChat .npcc-credits [role=status]{min-height:1.3em;margin:7px 0}
#npcChat .npcc-log{flex:1;min-height:64px;overflow-y:auto;padding:8px 10px;display:flex;flex-direction:column;gap:6px;-webkit-overflow-scrolling:touch}
#npcChat .npcc-m{max-width:84%;padding:6px 9px;border-radius:11px;word-wrap:break-word;white-space:pre-wrap}
#npcChat .npcc-m.me{align-self:flex-end;background:#ff7a1a33;border:1px solid #ff7a1a66}
#npcChat .npcc-m.npc{align-self:flex-start;background:#ffffff12;border:1px solid #ffffff22}
#npcChat .npcc-ev{display:inline-block;margin-left:6px;padding:0 6px;border-radius:6px;font:600 11px/16px "Barlow",system-ui,sans-serif;color:#1a0d00;background:#ffd24a;vertical-align:1px;white-space:nowrap}
#npcChat .npcc-m.sys{align-self:center;font-size:12px;color:#d9d4cf;background:none;border:0;padding:2px}
/* A quiet, one-row invitation inside the empty conversation, not another HUD. */
#npcChat .npcc-starters{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;flex:none}
#npcChat .npcc-starters[hidden]{display:none}
#npcChat .npcc-starters button{min-height:44px;min-width:0;border-radius:8px;padding:4px 8px;border:1px solid #ffbd7350;background:#ffbd7312;color:#ffe3bf;font:600 13px/1.2 "Barlow",system-ui,sans-serif;cursor:pointer;text-align:center;overflow-wrap:anywhere;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
#npcChat .npcc-starters button:focus-visible{outline:2px solid #ffbd73;outline-offset:1px}
#npcChat .npcc-starters button:disabled{cursor:default;opacity:.42}
#npcChat .npcc-typing span{display:inline-block;width:6px;height:6px;margin:0 2px;border-radius:50%;background:#ffe2b8;opacity:.3;animation:npcc-dot 1s infinite}
#npcChat .npcc-typing span:nth-child(2){animation-delay:.15s}#npcChat .npcc-typing span:nth-child(3){animation-delay:.3s}
@keyframes npcc-dot{50%{opacity:1;transform:translateY(-2px)}}
#npcChat .npcc-confront{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:6px 8px;border-top:1px solid #ffffff1a}
#npcChat .npcc-confront[hidden],#npcChat .npcc-confront button[hidden]{display:none}
#npcChat .npcc-confront-hint,#npcChat .npcc-confront [role=status]{flex:1 0 100%;font-size:12px;color:#e5e0d8}
#npcChat .npcc-confront [role=status]{color:#ffd196}
#npcChat .npcc-confront .npcc-backoff{border-color:#ffffff50;color:#f0e6d8;background:#ffffff0a}
#npcChat .npcc-confront button:focus-visible{outline:2px solid #ffbd73;outline-offset:1px}
#npcChat .npcc-confront button{min-height:44px;max-width:100%;font:600 13px/1.2 "Barlow",system-ui,sans-serif;color:#ffe0c0;background:#281811;border:1px solid #a8673d;border-radius:8px;padding:4px 9px}
#npcChat .npcc-confront [role=status]:empty{display:none}
#npcChat .npcc-support{margin:4px 10px 0;padding:6px 9px;border:1px solid #79c4a46b;border-radius:8px;background:#14261f;color:#d9f6e6;font:600 12px/1.4 Barlow,system-ui,sans-serif}
#npcChat .npcc-support[hidden],#npcChat .npcc-support button[hidden]{display:none}
#npcChat .npcc-support button{width:100%;min-height:44px;border:1px solid #79c4a4;border-radius:8px;background:#244938;color:#f2fff7;font:600 14px/1.2 Barlow,system-ui,sans-serif;cursor:pointer}
#npcChat .npcc-support button:focus-visible{outline:2px solid #9ce2bd;outline-offset:2px}
#npcChat .npcc-support [role=status]{margin-top:4px}
#npcChat .npcc-support [role=status]:empty{display:none}
#npcChat form{display:flex;gap:6px;padding:8px;border-top:1px solid #ffffff1a}
#npcChat input{flex:1;min-width:0;height:44px;border-radius:10px;border:1px solid #ffffff2a;background:#0008;color:#fff;padding:0 10px;font:600 16px/1.25 "Barlow",system-ui,sans-serif}
#npcChat button[type=submit]{flex:none;height:44px;padding:0 14px;border-radius:10px;border:1px solid #ff7a1a;background:#ff7a1a;color:#1a0d00;font:600 14px/1.25 "Barlow",system-ui,sans-serif;cursor:pointer}
#npcChat button[disabled]{opacity:.5}
#npcChat .npcc-shared-pause{margin:4px 10px 0;padding:6px 9px;border:1px solid #a8673d;border-radius:8px;background:#2b1c17;color:#ffe2b8;font-size:12px;line-height:1.3}
#npcChat .npcc-shared-pause[hidden]{display:none}
#npcChat[data-shared-paused="true"] .npcc-form input:disabled,#npcChat[data-shared-paused="true"] .npcc-form button:disabled{opacity:.75}
#npcChat .npcc-foot{font-size:11px;color:#d1c8c0;text-align:center;padding:0 8px 6px}
@media (max-height:600px){#npcChat{max-height:min(70dvh,340px)}#npcChat .npcc-credits{background:#181522;border-color:var(--bc-ember,#a8673d);color:#faf4ff}
#npcChat .npcc-credits>summary{color:var(--bc-ember-hot,#ffbd73)}
#npcChat .npcc-credits button{display:block;width:100%;min-height:44px;margin:4px 0;border:1px solid var(--bc-ember,#ab7954);border-radius:7px;background:#252234;color:inherit;text-align:left;padding:5px 9px;cursor:pointer}
#npcChat .npcc-credits button[hidden]{display:none}
#npcChat .npcc-credits button:focus-visible{outline:2px solid var(--bc-ember-hot,#ffbd73);outline-offset:1px}
#npcChat .npcc-credits [role=status]{min-height:1.3em;margin:7px 0}
#npcChat .npcc-log{min-height:48px}
#npcChat .npcc-log:has(.npcc-starters:not([hidden])){padding-block:4px;gap:4px}}`;

function build() {
  if (sheet) return sheet;
  const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
  sheet = document.createElement('div'); sheet.id = 'npcChat'; sheet.hidden = true; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-label', 'Chat with a citizen'); sheet.setAttribute('data-gm-avoid','');
  sheet.innerHTML = '<div class="npcc-head"><div class="npcc-who"><b></b><small></small><span class="npcc-affect" role="status" hidden></span></div><button type="button" class="npcc-x" aria-label="Close chat">✕</button></div><div class="npcc-log" aria-live="polite"></div><form class="npcc-form" autocomplete="off"><input type="text" maxlength="280" enterkeyhint="send" placeholder="Say something…" aria-label="Message"><button type="submit">Send</button></form><div class="npcc-foot">AI-voiced citizens · don\'t share personal info</div>';
  confrontation=document.createElement('div');confrontation.className='npcc-confront';confrontation.hidden=true;
  const confrontationHint=document.createElement('div');confrontationHint.className='npcc-confront-hint';
  confrontationHint.textContent='Chat stays passive. Only confirming INFAMOUS opts into PvP.';
  confrontationStatus=document.createElement('div');confrontationStatus.setAttribute('role','status');
  confrontationButton=document.createElement('button');confrontationButton.type='button';
  confrontationBackOff=document.createElement('button');confrontationBackOff.type='button';confrontationBackOff.className='npcc-backoff';
  confrontationBackOff.textContent='Back off · stay passive';confrontationBackOff.hidden=true;
  confrontationBackOff.onclick=closeNpcChat;
  confrontation.append(confrontationHint,confrontationStatus,confrontationButton,confrontationBackOff);
  const formNode=sheet.querySelector('form');sheet.insertBefore(confrontation,formNode);
  supportBox=document.createElement('div');supportBox.className='npcc-support';supportBox.hidden=true;
  supportButton=document.createElement('button');supportButton.type='button';
  supportStatus=document.createElement('div');supportStatus.setAttribute('role','status');
  supportBox.append(supportButton,supportStatus);sheet.insertBefore(supportBox,confrontation);
  supportButton.onclick=()=>{
    const offer=civicSupportOffer(civicView,current?.id,{passive:window.__cityWanted?.active===false});
    if(!offer||offer.kind!=='offer'||!supportEligible()||supportPending)return;
    const layoutV=window.__cityWanted?.layoutV;if(!Number.isInteger(layoutV))return;
    const pending={npc:current.id,causeSeq:offer.causeSeq,opened:current};supportPending=pending;supportResult=null;renderSupport();
    window.__citySend?.({t:'civic-support',npc:pending.npc,causeSeq:pending.causeSeq,layoutV});
    setTimeout(()=>{if(supportPending!==pending)return;supportPending=null;supportResult={npc:pending.npc,causeSeq:pending.causeSeq,text:'No city confirmation. You may check again if still needed.'};renderSupport()},8000);
  };
  sharedPauseStatus=document.createElement('div');sharedPauseStatus.className='npcc-shared-pause';
  sharedPauseStatus.setAttribute('role','status');sharedPauseStatus.hidden=true;sheet.insertBefore(sharedPauseStatus,formNode);
  confrontationButton.onclick=()=>{
    if(!current||!currentSharedChatReady())return;
    if(!window.__cityWanted?.provoke(current,warned)) resetConfrontation('Move closer to this citizen to continue.');
  };
  document.body.append(sheet);
  const input = sheet.querySelector('input'), form = sheet.querySelector('form');
  // Keys typed here never reach the game (WASD/E/Q/H/V shortcuts); Esc closes.
  for (const ev of ['keydown', 'keyup', 'keypress']) sheet.addEventListener(ev, e => {
    if (!state.open) return;
    if (ev === 'keydown' && e.key === 'Escape') { e.preventDefault(); closeNpcChat(); }
    e.stopPropagation();
  });
  for (const ev of ['pointerdown', 'pointerup', 'touchstart', 'wheel']) sheet.addEventListener(ev, e => e.stopPropagation(), { passive: true });
  sheet.querySelector('.npcc-x').addEventListener('click', () => closeNpcChat());
  form.addEventListener('submit', e => { e.preventDefault(); send(input.value); });
  input.addEventListener('focus', releaseKeys);
  input.addEventListener('input', updateStarterState);
  addEventListener('keydown', e => { if (state.open && e.key === 'Escape') closeNpcChat(); });
  const vv = window.visualViewport;
  if (vv) { const fit = () => { const kb = Math.max(0, innerHeight - vv.height - vv.offsetTop), value=kb>40?kb+'px':'0px'; if(sheet.style.getPropertyValue('--npcc-kb')!==value){sheet.style.setProperty('--npcc-kb',value);if(state.open)repositionChatGear();} }; vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit); }
  return sheet;
}
// Use the existing HUD placement controller rather than changing the
// Settings action or the stacking of unrelated game panels. Run before the
// next paint, on dialog/layout changes, and again after the sheet closes.
function repositionChatGear(){window.__bcMenu?.repositionGear?.();}
function releaseKeys() {   // stop any held movement key so the player doesn't keep walking while typing
  for (const code of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'Space', 'KeyC', 'ControlLeft']) dispatchEvent(new KeyboardEvent('keyup', { code }));
}
function line(cls, text, ev = null) {
  const log = sheet.querySelector('.npcc-log'), d = document.createElement('div');
  d.className = 'npcc-m ' + cls; d.textContent = text;
  if (ev) { const t = document.createElement('span'); t.className = 'npcc-ev'; t.textContent = '⚡ Event'; t.title = ev; d.append(t); d.dataset.ev = ev; }
  log.append(d); log.scrollTop = log.scrollHeight; return d;
}
function chatActivity(npc){
  return citizenChatActivity(npc?.id,npc?.agent,window.__citySharedResidents,window.__citySharedResidentEnabled,window.__citySharedSocialEnabled);
}
function renderBio(){
  if(!current||!sheet)return false;
  const profile=current.agent?.mind?.profile;
  const detail=[profile?.job||roleLabel(current.role),profile?.hobby&&'Hobby: '+profile.hobby,chatActivity(current)].filter(Boolean).join(' · ');
  const bio=sheet.querySelector('.npcc-who small');
  if(bio.textContent===detail)return false;
  bio.textContent=detail;bio.title=detail;return true;
}
// Use only the selected citizen's authored profile/activity and existing
// accepted affect display. These are editable conversation drafts, never
// assertions about the NPC, world events, or automatic API/audio requests.
function starterChoices(npc) {
  const a=npc?.agent,profile=a?.mind?.profile,activity=String(chatActivity(npc));
  const mood=npcAffectChatLabel(a);
  const first=['Mood: Frightened','Mood: Uneasy'].includes(mood)?['Check in','Are you doing all right?']:
    mood==='Mood: Angry'?['Ask about space','Would you like some space?']:
    activity.startsWith('On shift:')?['Ask about their day','How is your shift going?']:
    activity==='Getting breakfast'?['Say good morning','How is your morning going?']:
    activity==='Home for the evening'?['Ask about their day','How was your day?']:
    ['Say hello','How is your day going?'];
  const second=['Mood: Frightened','Mood: Uneasy','Mood: Angry'].includes(mood)?['Ask what happened','What happened?']:
    profile?.hobby&&activity===profile.hobby?['Ask about interests','What do you like to do in your free time?']:
    profile?.job?['Ask about work','What is your work like?']:
    profile?.hobby?['Ask about interests','What do you like to do in your free time?']:
    ['Ask about the city','What is happening around the city today?'];
  return [first,second];
}
function updateStarterState(){
  const row=sheet?.querySelector('.npcc-starters');if(!row)return;
  row.hidden=!state.open||sharedPaused||!conversationAvailable();
  const disabled=row.hidden||busy||!!sheet.querySelector('input').value.trim();
  for(const btn of row.children)btn.disabled=disabled;
}
function renderStarters(){
  if(!STARTERS_ENABLED||!state.open||!current)return;
  const log=sheet.querySelector('.npcc-log');
  let row=log.querySelector('.npcc-starters');
  if((histories.get(current.id)||[]).length){row?.remove();return;}
  const choices=starterChoices(current),key=JSON.stringify(choices);
  if(!row){row=document.createElement('div');row.className='npcc-starters';row.setAttribute('role','group');row.setAttribute('aria-label','Conversation starters');log.append(row);}
  if(row.dataset.key!==key){
    row.dataset.key=key;row.replaceChildren();
    const opened=current;
    for(const [label,text] of choices){
      const b=document.createElement('button');b.type='button';b.textContent=label;
      b.onclick=()=>{
        // Revalidate the exact actor at native action time, including shared
        // packets that arrived just before the render tick. Preserve any draft.
        if(!state.open||current!==opened||!conversationAvailable()||busy||!currentSharedChatReady())return;
        const input=sheet.querySelector('input');if(input.disabled||input.value.trim())return;
        input.value=text;updateStarterState();
        // The player chooses Send separately. On a phone, do not pop open
        // the software keyboard just for preparing an editable greeting.
        if(!matchMedia('(pointer:coarse)').matches)input.focus({preventScroll:true});
      };
      row.append(b);
    }
  }
  updateStarterState();
}
function render() {
  const log = sheet.querySelector('.npcc-log'); log.textContent = '';
  const h = histories.get(current.id) || [];
  if (!h.length) {
    line('sys', `You walk up to ${current.name}.`);
    try {
      const psych = getSharedPsychStore();
      const place = window.__city?.P?.district || current.agent?.place || 'plaza';
      const g = greetingForNpc(psych, current.id, { role: current.role, place, rumors: current.agent?.rumors, now: Date.now() });
      if (g?.text) line('npc', g.text);
    } catch { /* optional psychology greeting */ }
  }
  if (cinderMarketAvailable(window.__cityScene, Q.get('cinder-market'), current.id)) addCinderMarket(log);
  if(creditsPreviewAvailable(window.__cityScene,Q.get('city-credits'),current.id)){
    const mount=document.createElement('div');log.append(mount);
    (creditsPreview ??= import('./city-credits-preview.mjs')).then(({addCreditsPreview})=>{
      if(mount.isConnected&&current?.id==='nia')addCreditsPreview(mount);
    }).catch(()=>{if(mount.isConnected)mount.textContent='City Credits rehearsal unavailable.';});
  }
  for (const m of h) line(m.role === 'user' ? 'me' : 'npc', m.text, m.ev || null);
}
function supportAvailability(){
  if(!state.open||!current||window.__cityWanted?.active!==false||!conversationAvailable())return 'Check-ins are passive only.';
  if(!navigator.onLine||document.hidden)return 'Wait for the city connection.';
  const city=window.__city,pos=city?.P?.pos,row=sharedResidentRow(window.__citySharedResidents,current.id),a=current.agent;
  if(sharedPaused||row?.[7]==='startled')return `Wait for ${current.name} to recover before checking in.`;
  if(!row||!a?.authorityBound||a.hidden||!Number.isInteger(window.__cityWanted.layoutV))return 'Wait for the shared city to reconnect.';
  if(row[7]!=='normal')return `${current.name} is busy for a moment.`;
  if(city?.getMode()!=='explore'||!city.P.onGround||!pos||Math.abs(pos.y-row[2])>.7)return 'Stand on the ground beside this citizen.';
  if(Math.hypot(pos.x-row[1],pos.z-row[3])>=2.2||Math.hypot(pos.x-a.x,pos.z-a.z)>=2.2)return `Move closer to ${current.name} to check in.`;
  return '';
}
function supportEligible(){return supportAvailability()==='';}
function renderSupport(){
  if(!supportBox)return;
  const passive=window.__cityWanted?.active===false;
  const offer=civicSupportOffer(civicView,current?.id,{passive}),pending=supportPending?.opened===current&&supportPending;
  const result=supportResult?.npc===current?.id&&(!offer||supportResult.causeSeq===offer.causeSeq)&&supportResult;
  const unavailable=offer?.kind==='offer'?supportAvailability():'';
  const enabled=offer?.kind==='offer'&&!unavailable&&!pending;
  const settled=offer?.kind==='settled';
  const text=settled?`Already checked on · City Pulse event #${offer.seq}.`:pending?'Waiting for the city to confirm…':unavailable||result?.text||'';
  const hidden=!passive||!state.open||!current||!civicView?.available||(!offer&&!pending&&!result);
  const label=offer?.kind==='offer'?`Check on ${current.name}`:'';
  const key=JSON.stringify([hidden,label,enabled,settled,text]);if(key===supportKey)return;supportKey=key;
  supportBox.hidden=hidden;supportButton.hidden=!label;supportButton.textContent=label;supportButton.disabled=!enabled;supportStatus.textContent=text;
}
// The shared resident animation tick already supplies this exact selected
// actor. No polling or independent mood calculation; text changes only when
// an accepted sample changes. A paused chat has its own authoritative notice.
function renderAffect(){
  const el=sheet?.querySelector('.npcc-affect');if(!el)return;
  const label=state.open&&!sharedPaused?npcAffectChatLabel(current?.agent):'';
  const changed=el.textContent!==label;
  if(changed)el.textContent=label;
  if(el.hidden!==!label)el.hidden=!label;
  if(changed){renderStarters();if(state.open)repositionChatGear();}
}
function resetConfrontation(text='') {
  warned=false;
  confrontationButton.textContent='Provoke this citizen';
  confrontationStatus.textContent=text;
  confrontationBackOff.hidden=true;
}
export function openNpcChat(npc) {
  if (!conversationAvailable() || !npc?.id || npc.agent?.sharedResidentState==='startled' || !sharedResidentChatAvailable(npc.id,npc.agent,window.__citySharedResidents,window.__citySharedResidentEnabled,window.__citySharedSocialEnabled)) return false;
  build();
  stopNpcVoice();
  // A second canvas pick can reopen the same conversation while composing.
  if(state.open&&current&&(sharedPaused||current.id===npc.id)){
    const draft=sheet.querySelector('input').value;
    if(draft)interruptedDrafts.set(current.id,draft);
  }
  current = { id: npc.id, name: npc.name || 'Citizen', role: npc.role, agent: npc.agent };
  sheet.querySelector('.npcc-who b').textContent = current.name;
  renderBio();
  try { window.__stationEvents?.close?.(); window.__flightRelease?.(); } catch { /* optional modules */ }
  resetConfrontation();
  confrontation.hidden=!window.__cityWanted?.canProvoke(current);
  render(); sheet.hidden = false; state.open = true; state.npc = current.id; window.__npcChatOpen = true; releaseKeys();
  const input = sheet.querySelector('input');
  sharedPaused=false;sheet.dataset.sharedPaused='false';sharedPauseStatus.hidden=true;sharedPauseStatus.textContent='';
  input.disabled=false;sheet.querySelector('button[type=submit]').disabled=busy;
  input.value=interruptedDrafts.get(current.id)||'';interruptedDrafts.delete(current.id);
  supportPending=null;supportResult=null;renderSupport();renderAffect();renderStarters();repositionChatGear();
  // Desktop: focus straight away. Touch: let the player tap the field so the keyboard doesn't jump over the city.
  const opened = current;
  if (!matchMedia('(pointer:coarse)').matches) setTimeout(() => {
    if (state.open && current === opened && !sharedPaused) input.focus({ preventScroll: true });
  }, 30);
  return true;
}
export function closeNpcChat({preserveDraft=false}={}) {
  if (!sheet || sheet.hidden) return;
  stopNpcVoice();
  if(current&&(preserveDraft||sharedPaused)){
    const draft=sheet.querySelector('input').value;
    if(draft)interruptedDrafts.set(current.id,draft);
  }
  sharedPaused=false;
  state.open = false; window.__npcChatOpen = false; current = null;supportPending=null;supportResult=null;renderSupport();renderAffect();
  // A clicked close/back-off button can retain focus until the next paint.
  // Release any dialogue control synchronously so the very next native key
  // reaches the city rather than disappearing into a hidden chat sheet.
  const focused = document.activeElement;
  if (sheet.contains(focused)) focused.blur();
  sheet.hidden = true;repositionChatGear();
}
// Only the exact resident with an existing shared room row can interrupt this
// conversation. Keep the already-entered text, stop the local gaze overlay,
// and never accept another chat/provoke action until the normal row returns.
export function syncSharedNpcChat(agent,row) {
  if(!state.open||!current||current.agent!==agent)return;
  if(!row){closeNpcChat({preserveDraft:true});return;}
  const available=sharedResidentChatAvailable(current.id,agent,window.__citySharedResidents,window.__citySharedResidentEnabled,window.__citySharedSocialEnabled);
  const pause=!available;
  if(sharedPaused===pause){if(renderBio()){renderStarters();repositionChatGear();}renderSupport();renderAffect();return;}
  if(pause)stopNpcVoice();
  sharedPaused=pause;sheet.dataset.sharedPaused=String(pause);
  const input=sheet.querySelector('input');
  input.disabled=pause;sheet.querySelector('button[type=submit]').disabled=pause||busy;
  sharedPauseStatus.textContent=pause?current.name+' was startled. Conversation paused · your draft is kept.':'';
  sharedPauseStatus.hidden=!pause;
  resetConfrontation();
  confrontation.hidden=pause||!window.__cityWanted?.canProvoke(current);
  if(pause&&sheet.contains(document.activeElement))document.activeElement.blur();renderBio();renderSupport();renderAffect();renderStarters();repositionChatGear();
}
// The room packet can arrive before the next citizen animation frame. Check
// the same validated availability again at native submit/provoke time.
function currentSharedChatReady(){
  if(!current)return false;
  if(!sharedResidentChatAvailable(current.id,current.agent,window.__citySharedResidents,window.__citySharedResidentEnabled,window.__citySharedSocialEnabled)){
    syncSharedNpcChat(current.agent,sharedResidentRow(window.__citySharedResidents,current.id));
    return false;
  }
  return !sharedPaused;
}
async function send(raw) {
  const text = String(raw || '').trim().slice(0, TEXT_MAX); if (!text || busy || !current || !currentSharedChatReady()) return;
  stopNpcVoice();
  const npc = current, input = sheet.querySelector('input'), btn = sheet.querySelector('button[type=submit]');
  const h = histories.get(npc.id) || []; histories.set(npc.id, h);
  const history = h.slice(-HISTORY_MAX).map(m => ({ role: m.role, text: m.text }));
  h.push({ role: 'user', text }); if (h.length > 12) h.splice(0, h.length - 12);
  if (h.length === 1) { sheet.querySelector('.npcc-m.sys')?.remove(); sheet.querySelector('.npcc-starters')?.remove(); }
  line('me', text); input.value = ''; busy = true; btn.disabled = true; state.sent++;
  const typing = line('npc npcc-typing', ''); typing.innerHTML = '<span></span><span></span><span></span>'; typing.setAttribute('aria-label', npc.name + ' is typing');
  let reply = null, ai = false, data = null, localPsychReply = null;
  try {
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 16000), tok = tokenOf();
    const psych = getSharedPsychStore();
    const place = window.__city?.P?.district || npc.agent?.place || 'plaza';
    try {
      const hadGrudge = psych.getNpc(npc.id)?.grudge;
      if (hadGrudge && hadGrudge.stage !== 'forgiven') {
        const step = advanceForgiveness(psych, npc.id, { text, now: Date.now() });
        if (step.changed && step.line) localPsychReply = step.line;
      } else if (isPositiveChatText(text)) {
        recordPlayerAction(psych, { npcId: npc.id, npcName: npc.name, kind: 'check_in', place, now: Date.now() });
      } else if (!isApologyText(text)) {
        recordPlayerAction(psych, { npcId: npc.id, npcName: npc.name, kind: 'greeting', place, now: Date.now() });
      }
    } catch { /* optional psychology update */ }
    const psychLine = buildPsychContextLine(psych, npc.id, { role: npc.role, place, rumors: npc.agent?.rumors, now: Date.now() });
    const r = await fetch(base + '/api/npcs/chat', { method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error', signal: ctl.signal,
      headers: { 'content-type': 'application/json', ...(tok ? { authorization: 'Bearer ' + tok } : {}) }, body: JSON.stringify({ npcId: npc.id, text, history, guest: guestId(), ...(psychLine ? { ctx: { psych: psychLine } } : {}), ...(EVENTS_OFF ? { events: false } : {}) }) });
    clearTimeout(to);
    const j = await r.json().catch(() => null);
    if (r.ok && j && typeof j.reply === 'string') { reply = j.reply.slice(0, 500); ai = !!j.ai; data = j; }
    else if (j?.error === 'npc_chat_disabled') reply = `${npc.name} nods, but isn't up for talking right now.`;
  } catch { /* offline / timeout */ }
  typing.remove(); busy = false; btn.disabled = sharedPaused;updateStarterState();
  if (!reply) reply = localPsychReply || `${npc.name} seems distracted. Try again in a moment.`;
  // conversation-driven events (client/js/station-events.mjs validates + logs them): the line gets a visible tag
  let ev = null;
  for (const f of window.__npcChatOnReply || []) { try { const t = f({ npc, data, text }); if (t) ev = t; } catch { /* optional module */ } }
  if (current?.id === npc.id) line('npc', reply, ev);
  // Caption comes first; voice admission is asynchronous and never changes it.
  if(VOICE_ENABLED&&current===npc)void speakNpcReply(npc,reply);
  h.push({ role: 'npc', text: reply, ...(ev ? { ev } : {}) }); state.lastReply = reply; state.lastAi = ai; state.lastEvent = ev; state.lastTone = data?.tone || null;
  if (npc.agent?.bub) {
    // A reply already delivered to the open sheet should not reappear as a
    // truncated ambient recap on close. Keep the normal speech delay and
    // the existing late-reply behavior when that conversation has closed.
    if ((state.open && current?.id === npc.id)||!sharedResidentChatAvailable(npc.id,npc.agent,window.__citySharedResidents,window.__citySharedResidentEnabled,window.__citySharedSocialEnabled)) {
      npc.agent.bub.classList.remove('on'); npc.agent.hideAt = 0;
    } else {
      npc.agent.bub.textContent = reply.length > 90 ? reply.slice(0, 88) + '…' : reply;
      npc.agent.bub.classList.add('on'); npc.agent.hideAt = performance.now() + 6000;
    }
    npc.agent.next = performance.now() + 12000;
  }
  if (current?.id === npc.id && !sharedPaused && !matchMedia('(pointer:coarse)').matches) input.focus({ preventScroll: true });
}

// ---------- hooks into app.js ----------
export function startNpcChat({ server = '', token } = {}) {
  if (OFF || window.__npcChatStarted) return;
  window.__npcWantedReply = m => {
    if(!state.open)return;
    if(m.kind==='joined'){closeNpcChat();return;}
    if(m.npc!==current?.id||confrontation.hidden)return;
    if(m.kind==='warning'){
      warned=true;
      confrontationStatus.textContent=current.name+': “Back off, or I’m calling the patrol.”';
      confrontationButton.textContent='Push your luck · opt into PvP';
      confrontationBackOff.hidden=false;
    }else if(m.kind==='outside')resetConfrontation('INFAMOUS is only available on the open streets.');
    else if(m.kind==='expired')resetConfrontation('The confrontation ended. Start again if you want.');
    else if(m.kind==='full')resetConfrontation('Every patrol slot is full. Try again when one opens.');
  };
  if(Q.get('civicsim')==='1'){
    civicPrecinctChannel.subscribeChronicle(view=>{civicView=view;renderSupport()});
    window.__npcCivicSupportReply=m=>{
      const pending=supportPending;if(!pending||pending.opened!==current||m.npc!==pending.npc||m.causeSeq!==pending.causeSeq)return;
      supportPending=null;supportResult={npc:pending.npc,causeSeq:pending.causeSeq,text:Number.isSafeInteger(m.seq)&&m.seq>pending.causeSeq?`Check-in accepted · City Pulse event #${m.seq}.`:'Not accepted. The shared record may have changed.'};renderSupport();
    };
  }
  window.__npcChatStarted = true; base = server || ''; if (token) tokenOf = token;
  window.__npcPsych = getSharedPsychStore();
  // Protect the lazy-import window too: mute or focus loss invalidates even a
  // not-yet-created voice session. No voice initializer runs when the rollback flag is set.
  if(VOICE_ENABLED){
    const mute=()=>{if(window.__city?.soundOn?.()!==true)stopNpcVoice();};
    const sound=document.getElementById('audio');if(sound)new MutationObserver(mute).observe(sound,{attributes:true,attributeFilter:['aria-pressed','data-sound-status']});
    document.addEventListener('visibilitychange',()=>{if(document.hidden)stopNpcVoice();});
    addEventListener('blur',stopNpcVoice);addEventListener('pagehide',stopNpcVoice);
    // Settings emits this synchronously before its two animation frames. Stop
    // now rather than letting a short cue play behind the opening menu.
    addEventListener('bc:navigation-open',e=>{if(e.detail?.id==='settings')stopNpcVoice();});
  }
  // app.js pointerup calls this before tower/sign picking; true = handled.
  window.__npcChatPick = e => { if (!conversationAvailable() || (state.open && e.target !== window.__city?.R?.domElement)) return false; const c = pickNpcAt(e.clientX, e.clientY, e.pointerType === 'touch'); return c ? openNpcChat(c) : false; };
  // Walking right up to someone offers "Talk to …" on the E / Tap-here prompt.
  (window.__nearHooks = window.__nearHooks || []).push((p, bd) => { if (state.open || !conversationAvailable()) return null; const n = nearestNpc(p); return n && n.d < bd ? { label: 'Talk to ' + n.npc.name, act: () => openWalkupNpc(n.npc) } : null; });
  if (Q.get('npcchattest') === '1' || Q.get('debug') === '1') window.__npcChat = { open: openNpcChat, close: closeNpcChat, pick: pickNpcAt, candidates, send: t => send(t), state };
}
