import { visitSharedWorld } from './planet-entry-policy.mjs';
import {mineCityEnabled} from '../mine/city-return.mjs';
import {golfCityEnabled} from '../golf/return.mjs';
// Unified Movement & Games hub.
// Replaces the separate Transport and Play popovers with one accessible, mobile-safe breakdown.
import { labelChainMenu } from './chain-city.mjs';
const Q=new URLSearchParams(location.search);
const coverRoot = new URL('../', import.meta.url);
const covers = {
 'vael-ithren':'dungeon/a/roots.jpg', 'chicken-run':'assets/game-covers/chicken-run.svg','chicken-academy':'assets/game-covers/chicken-run.svg',
 'space-rpg':'assets/game-covers/far-wake.svg', 'pirate-roost':'assets/game-covers/roost.svg',
 'golf-practice':'assets/game-covers/golf-practice.svg',
 arena:'dungeon/a/e/zombie.webp', fishing:'assets/game-covers/fishing.svg',
 undercroft:'dungeon/a/crypt.jpg', emberbar:'assets/game-covers/ember-bar.svg',
 wilds:'dungeon/a/forest.jpg', city:'og-image.jpg',
};
const ember = new URL('assets/game-covers/ember-edge.svg', coverRoot).href;
const style = document.createElement('style');
style.textContent = `
/* the opener lives in the #btns toolbar (before 🎮 Play / ⋯), so it never covers them; #bcMoveGamesWrap is only a fallback when #btns is missing */
#bcMoveGamesWrap{position:fixed;top:calc(env(safe-area-inset-top,0px) + 12px);right:calc(env(safe-area-inset-right,0px) + 12px);z-index:68}
#btns #bcMoveGamesOpen{background:rgba(12,10,13,.94);border:1px solid rgba(255,145,65,.6)}
#bcMoveGamesOpen .bc-mg-short{display:none}
#bcMoveGamesOpen{min-height:44px;padding:0 14px;border:1px solid rgba(255,145,65,.6);border-radius:11px;background:rgba(12,10,13,.94);color:#fff;font:700 13px/1 var(--f-mono,monospace);box-shadow:0 4px 18px #0007;white-space:nowrap}
#bcMoveGamesOpen .bc-mg-mark{color:#ff9b4a;margin-right:7px}
#bcMoveGamesPanel{position:fixed;inset:0;z-index:120;display:none;align-items:flex-start;justify-content:flex-end;padding:calc(env(safe-area-inset-top,0px) + 68px) calc(env(safe-area-inset-right,0px) + 12px) calc(env(safe-area-inset-bottom,0px) + 16px) calc(env(safe-area-inset-left,0px) + 12px);background:rgba(0,0,0,.34)}
#bcMoveGamesPanel.on{display:flex}
#bcMoveGamesPanel .bc-mg-card{width:min(420px,100%);max-height:calc(100dvh - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px) - 100px);overflow:auto;overscroll-behavior:contain;border:1px solid rgba(255,145,65,.42);border-radius:16px;background:rgba(11,11,17,.98);color:#f6efe9;box-shadow:0 18px 60px #000b;padding:16px}
#bcMoveGamesPanel .bc-mg-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:14px}
#bcMoveGamesPanel h2{font:800 18px/1.25 var(--f-mono,monospace);margin:0;color:#ffb16a}
#bcMoveGamesPanel .bc-mg-sub{margin:5px 0 0;color:#b9b2b0;font:12px/1.45 var(--f-ui,system-ui)}
#bcMoveGamesPanel .bc-mg-close{width:44px;min-width:44px;height:44px;padding:0;border-radius:50%;font-size:19px}
#bcMoveGamesPanel .bc-mg-lock{display:none;margin:12px 0 0;padding:10px 12px;border:1px solid #7dffb055;border-radius:11px;background:#7dffb00f;color:#d9f7e4;font:12px/1.45 var(--f-ui,system-ui)}
body.wl-travel #bcMoveGamesPanel .bc-mg-lock{display:block}
body.wl-travel #bcMoveGamesPanel [data-move=estates],body.wl-travel #bcMoveGamesPanel [data-move=orbit],body.wl-travel #bcMoveGamesPanel [data-move=fly],body.wl-travel #bcMoveGamesPanel [data-move=tour],body.wl-travel #bcMoveGamesPanel [data-move=boat],body.wl-travel #bcMoveGamesPanel [data-game]:not([data-game=arena]){display:none!important}
#bcMoveGamesPanel.no-wilds [data-game=wilds]{display:none}
#bcMoveGamesPanel .bc-mg-tabs{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:0 0 12px}
#bcMoveGamesPanel .bc-mg-tab{min-height:44px;border:1px solid #ffffff24;border-radius:10px;background:#ffffff08;color:#c8c0bc;font:800 12px/1.2 var(--f-mono,monospace)}
#bcMoveGamesPanel .bc-mg-tab[aria-selected=true]{background:#ff7a1a20;border-color:#ff9b4a;color:#ffbd84;box-shadow:inset 0 -2px #ff9b4a}
#bcMoveGamesPanel .bc-mg-section{margin-top:14px}
#bcMoveGamesPanel .bc-mg-section[hidden]{display:none!important}
#btns button[data-m=orbit],#btns button[data-m=explore],#btns .seg{display:none!important}
#bcMoveGamesPanel .bc-mg-section-title{display:flex;align-items:center;gap:8px;margin:0 0 8px;color:#e7d9d0;font:800 11px/1.2 var(--f-mono,monospace);letter-spacing:.12em;text-transform:uppercase}
#bcMoveGamesPanel .bc-mg-list{display:grid;grid-template-columns:1fr 1fr;gap:8px}
#bcMoveGamesPanel .bc-mg-entry{display:flex;align-items:flex-start;gap:10px;min-height:72px;width:100%;padding:11px;border:1px solid #ffffff1c;border-radius:11px;background:#ffffff08;color:#fff;text-align:left}
#bcMoveGamesPanel .bc-mg-entry:hover{background:#ff7a1a18;border-color:#ff9a4a99}
#bcMoveGamesPanel .bc-mg-icon{width:26px;flex:0 0 26px;text-align:center;font-size:21px;line-height:1.25}
#bcMoveGamesPanel .bc-mg-entry strong{display:block;font-size:13px;line-height:1.3}
#bcMoveGamesPanel .bc-mg-entry small{display:block;margin-top:4px;color:#b9b2b0;font:11px/1.4 var(--f-ui,system-ui)}
#bcMgGames{--rim:url("${ember}")}
#bcMoveGamesPanel .bc-mg-games [data-game]{display:grid;grid-template-columns:70px minmax(0,1fr);gap:10px;align-items:center;min-height:75px;padding:8px 9px!important;overflow:hidden;border:1px solid transparent!important;background:linear-gradient(151deg,#21191f,#121118 75%) padding-box,linear-gradient(153deg,#fdb66d,#b64a26 27%,#623338 60%,#ec7636) border-box!important;position:relative;isolation:isolate}
#bcMoveGamesPanel .bc-mg-games [data-game]::after{content:"";position:absolute;inset:auto 0 0;height:14px;pointer-events:none;background:var(--rim) center bottom/100% 100% no-repeat;opacity:.83;z-index:-1}
#bcMoveGamesPanel .bc-mg-games [data-game]:focus-visible{outline:2px solid #ffe6ae;outline-offset:2px}
#bcMoveGamesPanel .bc-mg-games [data-game]:hover{box-shadow:inset 0 0 0 1px #ffc67b88}
#bcMoveGamesPanel .bc-mg-cover{height:54px;width:100%;border-radius:5px;object-fit:cover;background:linear-gradient(150deg,#562d36,#192336);border:1px solid #ffc38638;box-sizing:border-box}
#bcMoveGamesPanel [data-game=homefront] .bc-mg-icon,#bcMoveGamesPanel [data-game=ember-mine] .bc-mg-icon,#bcMoveGamesPanel [data-game=pixel-arcade] .bc-mg-icon{display:grid;place-items:center;width:100%;height:54px;border-radius:5px;background:linear-gradient(150deg,#553b27,#222329);border:1px solid #ffc38638;box-sizing:border-box;font-size:28px;color:#ffd6a1}
#bcMoveGamesPanel [data-game=arena] .bc-mg-cover{object-fit:contain;background:linear-gradient(125deg,#283927,#101713)}
#bcMoveGamesPanel .bc-mg-games [data-game] small{color:#ddd0c9;line-height:1.3}
#bcMoveGamesPanel .bc-mg-foot{margin:12px 2px 0;color:#89888f;font:11px/1.45 var(--f-ui,system-ui)}
@media(max-width:520px){
 #bcMoveGamesWrap{right:calc(env(safe-area-inset-right,0px) + 10px);top:calc(env(safe-area-inset-top,0px) + 10px)}
 #bcMoveGamesOpen{min-width:44px;padding:0 10px;font-size:12px}
 #bcMoveGamesPanel{padding:calc(env(safe-area-inset-top,0px) + 62px) calc(env(safe-area-inset-right,0px) + 10px) calc(env(safe-area-inset-bottom,0px) + 10px) calc(env(safe-area-inset-left,0px) + 10px)}
 #bcMoveGamesPanel .bc-mg-card{padding:13px;max-height:calc(100dvh - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px) - 84px)}
 #bcMoveGamesPanel .bc-mg-list{grid-template-columns:1fr}
 #bcMoveGamesPanel .bc-mg-entry{min-height:60px}
}
/* phones (narrow portrait or short landscape): no room for the full label and both Play buttons beside ✕ Exit / ☰ View, so the opener reads 🎮 Games ▾ and the arena moves into the hub (Multiplayer arena entry) */
@media(max-width:520px),(max-height:500px){#bcMoveGamesOpen .bc-mg-long{display:none}#bcMoveGamesOpen .bc-mg-short{display:inline}#btns #playBtn{display:none!important}}
@media(min-width:521px){#bcMoveGamesPanel{padding-right:calc(env(safe-area-inset-right,0px) + 12px)}}
/* One directory in Settings. Native controls remain in the DOM for canonical handlers. */
body.bc-destinations-ready #playBtn,body.bc-destinations-ready #tour,
body.bc-destinations-ready #btns #estatesPreviewLink{display:none!important}
body.bc-destinations-ready #bcMoveGamesOpen{width:44px;min-width:44px;padding:0 10px;border-color:var(--bc-ember,#ff8b39)}
body.bc-destinations-ready #bcMoveGamesOpen .bc-mg-mark{margin:0!important;font-size:20px;color:var(--bc-ember,#ff8b39)}
body.bc-destinations-ready #bcMoveGamesOpen .bc-mg-long,
body.bc-destinations-ready #bcMoveGamesOpen .bc-mg-short{display:none!important}
#bcGameMenu #bcMoveGamesPanel.bc-destinations{display:block;position:static;inset:auto;background:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;z-index:auto;padding:0!important}
#bcMoveGamesPanel.bc-destinations .bc-mg-card{width:100%!important;max-height:none!important;overflow:visible;padding:3px 0 10px!important;border:0!important;border-radius:0!important;box-shadow:none!important;background:none!important;animation:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;display:block}
#bcMoveGamesPanel.bc-destinations .bc-mg-head,#bcMoveGamesPanel.bc-destinations .bc-mg-tabs{display:none}
#bcMoveGamesPanel.bc-destinations .bc-mg-games [data-game]{background:linear-gradient(151deg,#222124,#121118 75%) padding-box,linear-gradient(153deg,var(--gm-light),var(--gm-accent) 32%,#332d37 75%,var(--gm-edge)) border-box!important}
#bcMoveGamesPanel.bc-destinations .bc-mg-games [data-game]::after{background-color:var(--gm-accent);background-image:none;mask:var(--rim) center bottom/100% 100% no-repeat}
#bcMoveGamesPanel.bc-destinations .bc-mg-entry:focus-visible,#bcMoveGamesPanel.bc-destinations .bc-mg-entry.sel,#bcMoveGamesPanel.bc-destinations .bc-mg-foot a.sel{outline-color:var(--gm-light)}
#bcMoveGamesPanel.bc-destinations .bc-mg-mark svg,#bcMoveGamesOpen .bc-mg-mark svg{width:20px;height:20px;display:block;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linejoin:round}
#bcMoveGamesPanel.bc-destinations .bc-mg-entry{min-width:0}
#bcMoveGamesPanel.bc-destinations .bc-mg-entry.sel,#bcMoveGamesPanel.bc-destinations .bc-mg-entry:focus-visible{box-shadow:inset 0 0 0 2px var(--gm-light);outline-offset:-2px}
#bcMoveGamesPanel.bc-destinations .gm-row::before{display:none}
#bcMoveGamesPanel.bc-destinations .bc-mg-foot a{display:inline-flex;align-items:center;min-height:44px;padding:0 8px}
#bcMoveGamesPanel.bc-destinations .bc-mg-foot a.sel{box-shadow:inset 0 0 0 2px var(--gm-light)}
@media(max-width:380px){#bcMoveGamesPanel.bc-destinations .bc-mg-games [data-game]{grid-template-columns:58px minmax(0,1fr)}}
`;
document.head.appendChild(style);

const wrap = document.createElement('div');
wrap.id = 'bcMoveGamesWrap';
wrap.innerHTML = '<button id="bcMoveGamesOpen" type="button" aria-label="Movement and games" aria-haspopup="dialog" aria-expanded="false" aria-controls="bcMoveGamesPanel"><span class="bc-mg-mark" aria-hidden="true">⇄</span><span class="bc-mg-long">Movement &amp; Games ▾</span><span class="bc-mg-short" aria-hidden="true">Games ▾</span></button>';
const panel = document.createElement('div');
panel.id = 'bcMoveGamesPanel';
panel.setAttribute('role','dialog');
panel.setAttribute('aria-modal','true');
panel.setAttribute('aria-labelledby','bcMoveGamesTitle');
panel.innerHTML = `
 <section class="bc-mg-card" data-notify-inline>
  <header class="bc-mg-head"><div><h2 id="bcMoveGamesTitle">MOVEMENT &amp; GAMES</h2><p class="bc-mg-sub">Choose how to travel or what to play. Everything in one place.</p></div><button class="bc-mg-close" type="button" aria-label="Close menu">×</button></header>
  <div class="bc-mg-tabs" role="tablist" aria-label="Menu category">
   <button class="bc-mg-tab" id="bcMgMovementTab" type="button" role="tab" aria-controls="bcMgMovement" aria-selected="true">⌁ Movement</button>
   <button class="bc-mg-tab" id="bcMgGamesTab" type="button" role="tab" aria-controls="bcMgGames" aria-selected="false">🎮 Games</button>
  </div>
  <section class="bc-mg-section" id="bcMgMovement" role="tabpanel" aria-labelledby="bcMgMovementTab">
   <h3 class="bc-mg-section-title" id="bcMgMovementTitle">⌁ Movement &amp; View</h3>
   <div class="bc-mg-list">
    <button class="bc-mg-entry" type="button" data-move="orbit"><span class="bc-mg-icon">◎</span><span><strong>Orbit</strong><small>Rotate around the city overview</small></span></button>
    <button class="bc-mg-entry" type="button" data-move="explore"><span class="bc-mg-icon">🚶</span><span><strong>Explore on foot</strong><small>Walk, run, jump · scroll or pinch to zoom</small></span></button>
    <button class="bc-mg-entry" type="button" data-move="tour"><span class="bc-mg-icon">▶</span><span><strong>Guided tour</strong><small>Let the city tour guide the camera</small></span></button>
    <button class="bc-mg-entry" type="button" data-move="fly"><span class="bc-mg-icon">✈️</span><span><strong>Flight</strong><small class="bc-mg-flyhint">Free-fly above the city · WASD, Space up, C down</small></span></button>
    <button class="bc-mg-entry" type="button" data-city-action="universe" id="bcMgUniverse" hidden><span class="bc-mg-icon" aria-hidden="true">🪐</span><span><strong>BURN Universe</strong><small>Visit other chain cities and set your home</small></span></button>
    <button class="bc-mg-entry" type="button" data-move="boat"><span class="bc-mg-icon">⛵</span><span><strong>Lake boat</strong><small class="bc-mg-boathint">Takes you to the boat dock · board with E</small></span></button>
   </div>
  </section>
  <section class="bc-mg-section" id="bcMgCityActions" aria-labelledby="bcMgCityActionsTitle" hidden>
   <h3 class="bc-mg-section-title" id="bcMgCityActionsTitle">City activities</h3>
   <div class="bc-mg-list">
    <button class="bc-mg-entry" type="button" data-city-action="infamous"><span class="bc-mg-icon" aria-hidden="true">🔥</span><span><strong>INFAMOUS</strong><small>Start a pursuit from where you are</small></span></button>
   </div>
  </section>
  <p class="bc-mg-lock" role="note">🌲 You are in the Wilds: travel is on foot only. Walk back out through the gate for Orbit, Flight, Tour and the other games.</p>
  <section class="bc-mg-section bc-mg-games" id="bcMgGames" role="tabpanel" aria-labelledby="bcMgGamesTab" hidden>
   <h3 class="bc-mg-section-title" id="bcMgGamesTitle">🎮 Games &amp; Activities</h3>
   <div class="bc-mg-list">
    <button class="bc-mg-entry" type="button" data-game="vael-ithren"><span class="bc-mg-icon">🗡️</span><span><strong>Vael Ithren</strong><small>Fantasy RPG · create a hero and explore Dawnmere Vale</small></span></button>
    <button class="bc-mg-entry" type="button" data-game="chicken-run"><span class="bc-mg-icon">🐓</span><span><strong>Chicken Run</strong><small>Go to the waterfront track · race or watch from the stands</small></span></button>
    <button class="bc-mg-entry" type="button" data-game="space-rpg"><span class="bc-mg-icon">🚀</span><span><strong>The Far Wake</strong><small>Space RPG · trade, mine and build a crew</small></span></button>
    <button class="bc-mg-entry" type="button" data-game="chicken-academy"><span class="bc-mg-icon">🐥</span><span><strong>Chicken Academy</strong><small>Train your chicken · race leagues · shop for hats</small></span></button>
    <button class="bc-mg-entry" type="button" data-game="pirate-roost"><span class="bc-mg-icon">🏴‍☠️</span><span><strong>Pirate Ship · The Roost</strong><small>Board the ship · watch chicken exhibitions</small></span></button>
    <button class="bc-mg-entry" type="button" data-game="arena"><span class="bc-mg-icon">🧟</span><span><strong>Multiplayer arena</strong><small>Zombies, ranked and Tron · free to play</small></span></button>
    ${Q.get('golf')==='1'?'<button class="bc-mg-entry" type="button" data-game="golf-practice" hidden style="display:none"><span class="bc-mg-icon">⛳</span><span><strong>Ember Links · Golf '+(['1','4','5','6','7','8','9'].includes(Q.get('round'))?'Round':'Practice')+'</strong><small>Free original '+(Q.get('round')==='1'?'three-hole round':['4','5','6','7','8','9'].includes(Q.get('round'))?Q.get('round')+'-hole round':'par 3')+' · no tokens or payouts · on foot</small></span></button>':''}
    <button class="bc-mg-entry" type="button" data-game="fishing"><span class="bc-mg-icon">🎣</span><span><strong>Fishing</strong><small>Takes you to the end of the fishing dock · cast from there</small></span></button>
    <button class="bc-mg-entry" type="button" data-game="undercroft"><span class="bc-mg-icon">🕯️</span><span><strong>The Undercroft</strong><small>Travel to the Ember Crossroads stair · press E or tap Enter</small></span></button>
    <button class="bc-mg-entry" type="button" data-game="emberbar"><span class="bc-mg-icon">🍺</span><span><strong>The Ember Bar</strong><small>Takes you to the tavern door on the BURN ring road · press E or tap to go in</small></span></button>
    <button class="bc-mg-entry" type="button" data-game="wilds"><span class="bc-mg-icon">🌲</span><span><strong>The Wilds</strong><small>Takes you to the forest gate north of town · on foot only inside</small></span></button>
    <button class="bc-mg-entry" type="button" data-game="city"><span class="bc-mg-icon">🔥</span><span><strong>BURN City</strong><small>Return to the live 3D city world</small></span></button>
   </div>
   <p class="bc-mg-foot">This menu is the complete directory for travel and play. <a href="city-credits.html" target="_blank" rel="noopener" style="color:#ffbd84">City artists &amp; licenses</a></p>
  </section>
 </section>`;
if(mineCityEnabled(Q))panel.querySelector('#bcMgGames .bc-mg-list').insertAdjacentHTML('beforeend', '<button class="bc-mg-entry" type="button" data-game="ember-mine"><span class="bc-mg-icon" aria-hidden="true">⛏</span><span><strong>Ember Mine</strong><small>Free local practice · dig, sell ore, upgrade tools · return to your street. No payments.</small></span></button>');
const bar=document.getElementById('btns');
if(bar){const ob=wrap.firstElementChild;bar.insertBefore(ob,bar.querySelector('#playBtn,#moreBtn'));document.body.append(panel)}else document.body.append(wrap,panel);
labelChainMenu(window.__chainCity);
const opener=document.getElementById('bcMoveGamesOpen');
const closeButton=panel.querySelector('.bc-mg-close');
const movementTab=panel.querySelector('#bcMgMovementTab');
const gamesTab=panel.querySelector('#bcMgGamesTab');
const movementPanel=panel.querySelector('#bcMgMovement');
const gamesPanel=panel.querySelector('#bcMgGames');
const cityActions=panel.querySelector('#bcMgCityActions');
const golfEntry=gamesPanel.querySelector('[data-game="golf-practice"]');
function syncGolfEntry(){
 if(!golfEntry)return;
 const visible=window.__burnExperienceRegistry?.get('golf-practice')?.available===true&&golfCityEnabled(Q,window.__cityScene);
 golfEntry.hidden=!visible;golfEntry.style.display=visible?'':'none';
}
addEventListener('bc:golf-availability',syncGolfEntry);
syncGolfEntry();
function syncInfamousEntry(){
 const visible=window.__cityWanted?.citywide===true;
 cityActions.hidden=!visible;
 cityActions.style.display=visible?'':'none';
}
addEventListener('bc:wanted-availability',syncInfamousEntry);
// The Universe shortcut lives in this menu instead of floating over the touch/combat HUD.
const universeEntry=panel.querySelector('#bcMgUniverse');
function syncUniverseEntry(){
 const toggle=document.getElementById('universe-toggle');
 universeEntry.hidden=!toggle;
 universeEntry.style.display=toggle?'':'none';
}
if(universeEntry){
 syncUniverseEntry();
 new MutationObserver(syncUniverseEntry).observe(document.body,{childList:true});
}
syncInfamousEntry();
let settingsDirectory=false;
let arcadeEntry=null;
function syncArcadeEntry(){
 const guide=window.__cityProps?.arcadeGuide;
 if(guide?.available!==true){arcadeEntry?.remove();arcadeEntry=null;return;}
 if(!arcadeEntry){
  arcadeEntry=document.createElement('button');
  arcadeEntry.type='button';arcadeEntry.className='bc-mg-entry';arcadeEntry.dataset.game='pixel-arcade';
  arcadeEntry.innerHTML='<span class="bc-mg-icon" aria-hidden="true">🎮</span><span><strong>Pixel Arcade</strong><small></small></span>';
  if(settingsDirectory){arcadeEntry.classList.add('gm-row');arcadeEntry.dataset.kind='destination';arcadeEntry.dataset.id='pixel-arcade';}
  gamesPanel.querySelector('[data-game="arena"]').after(arcadeEntry);
 }
 arcadeEntry.setAttribute('aria-pressed',String(guide.active));
 arcadeEntry.querySelector('small').textContent=guide.active?'Waypoint set · tap to clear':'Free Ember Catcher · pin the cabinet on your city map';
}
addEventListener('bc:arcade-directory',syncArcadeEntry);
syncArcadeEntry();
let homefrontEntry=null;
function syncHomefrontEntry(){
 if(window.__homefrontDirectory?.available!==true){homefrontEntry?.remove();homefrontEntry=null;return}
 if(homefrontEntry)return;
 homefrontEntry=document.createElement('button');
 homefrontEntry.type='button';homefrontEntry.className='bc-mg-entry';homefrontEntry.dataset.game='homefront';
 homefrontEntry.innerHTML='<span class="bc-mg-icon" aria-hidden="true">🏚</span><span><strong>Homefront</strong><small>Go to the airport expedition desk · confirm your flight there</small></span>';
 if(settingsDirectory){homefrontEntry.classList.add('gm-row');homefrontEntry.dataset.kind='destination';homefrontEntry.dataset.id='homefront'}
 gamesPanel.querySelector('[data-game="arena"]').after(homefrontEntry);
}
addEventListener('bc:homefront-directory',syncHomefrontEntry);
syncHomefrontEntry();
function loadCovers(){
 for(const entry of gamesPanel.querySelectorAll('[data-game]')){
  const path=covers[entry.dataset.game], icon=entry.querySelector('.bc-mg-icon');
  if(!path||!icon||!entry.getClientRects().length)continue;
  const art=document.createElement('img');
  art.className='bc-mg-cover';
  art.alt='';
  art.decoding='async';
  art.width=70; art.height=54;
  art.addEventListener('error',()=>art.replaceWith(icon),{once:true});
  art.src=new URL(path,coverRoot).href;
  icon.replaceWith(art);
 }
}
function selectTab(which,focus=false){
 const games=which==='games';
 movementTab.setAttribute('aria-selected',String(!games));
 gamesTab.setAttribute('aria-selected',String(games));
 movementPanel.hidden=games;
 gamesPanel.hidden=!games;
 movementTab.tabIndex=games?-1:0;
 gamesTab.tabIndex=games?0:-1;
 if(games&&panel.classList.contains('on'))loadCovers();
 if(focus)(games?gamesTab:movementTab).focus();
}
movementTab.addEventListener('click',()=>selectTab('movement'));
gamesTab.addEventListener('click',()=>selectTab('games'));
[movementTab,gamesTab].forEach((tab,index)=>tab.addEventListener('keydown',e=>{
 if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();selectTab(index===0?'games':'movement',true)}
}));
if(Q.has('nowilds'))panel.classList.add('no-wilds');
const touch=()=>window.__city?!!window.__city.MOBILE:matchMedia('(pointer:coarse)').matches;
const locked=()=>!!(window.__wildsTravelLocked&&window.__wildsTravelLocked())||document.body.classList.contains('wl-travel');
// Hints go to a city toast (#help is rewritten by every mode change); #help is only a fallback before app.js is up.
const say=(t,mustAct)=>{if(window.__bcToast)window.__bcToast(t,'#ff9b4a',{priority:mustAct?'critical':'normal'});else{const h=document.querySelector('#help');if(h)h.textContent=t}};
const go=(k,cinematic=false)=>{if(cinematic&&window.__setBurnModeCinematic)window.__setBurnModeCinematic(k);else if(window.__setBurnMode)window.__setBurnMode(k)};
// "Take me there": Explore at a real world spot (the same anchors boat.js / fish.js / wilds-gate.js use), facing the thing.
const spots={
 boat:()=>{const f=window.__fishWorld,b=window.__boatWorld;if(!f||!b||!b.docks||!b.docks[0])return null;const d=f.dock.dir,p=b.docks[0].base;return{x:p.x+d.x*3,z:p.z+d.z*3,face:{x:p.x+d.x*12,z:p.z+d.z*12}}},
 fishing:()=>{const f=window.__fishWorld;if(!f)return null;const d=f.dock.dir,p=f.dock.base;return{x:p.x+d.x*16,z:p.z+d.z*16,face:{x:p.x+d.x*30,z:p.z+d.z*30}}},
 emberbar:()=>window.__emberBarBuilding&&window.__emberBarBuilding.ready?window.__emberBarBuilding.spot():null,
 undercroft:()=>window.__undercroft&&window.__undercroft.ready?window.__undercroft.spot():null,
 'pirate-roost':()=>window.__cityProps?.partyBarge?.roostArrival??null,
 'chicken-run':()=>{const track=window.__cityProps?.chickenWaterfront;if(!track)return null;return{...track.gate,face:track.venue}},
 wilds:async()=>{const g=(await import('./wilds-gate.js')).GATE;return{x:g.x,z:g.z-16,face:{x:g.x,z:g.z}}},
};
const MSG={
 boat:[()=>touch()?'⛵ Boat dock: walk up to a boat and tap 🚤 Board boat.':'⛵ Boat dock: walk up to a boat and press E (or click 🚤 Board boat).','⛵ Lake boat: head to the lake dock and board a boat with E / USE.'],
 fishing:[()=>touch()?'🎣 Fishing dock: tap 🎣 Fish to cast.':'🎣 Fishing dock: press F (or click 🎣 Fish) to cast.','🎣 Fishing: walk to the end of the lake dock or the shore, then cast.'],
 emberbar:[()=>touch()?'🍺 The Ember Bar: walk up to the door and tap to go in.':'🍺 The Ember Bar: walk up to the door and press E to go in.','🍺 The Ember Bar is on the BURN ring road, just south of BURN Tower.'],
 undercroft:[()=>touch()?'🕯️ The Undercroft: walk up the steps and tap Enter.':'🕯️ The Undercroft: walk up the steps and press E to go down.','🕯️ The Undercroft stair is in the open ground west of VEGAS.'],
 'pirate-roost':[()=>touch()?'🏴‍☠️ The Roost: tap Use to open exhibitions.':'🏴‍☠️ The Roost: press E to open exhibitions.','🏴‍☠️ Couldn’t board the pirate ship. Leave your boat or interior first, or try again once the city loads.'],
 'chicken-run':[()=>touch()?'🐓 Chicken Run: tap Use at the track sign.':'🐓 Chicken Run: press E at the track sign.','🐓 Chicken Run: the waterfront track isn’t ready yet. Try Games again in a moment.'],
 wilds:[()=>'🌲 The Wilds gate is just ahead: walk through it to enter the forest.','🌲 The Wilds: walk north of town to the forest gate.'],
};
async function travel(k){
 if(window.__estatesIslandLive?.active){say('Return to BURN City before using city travel.',true);return}
 if(locked()){say('🌲 In the Wilds you travel on foot. Walk back out through the gate first.',true);return}
 let s=null;try{s=await spots[k]()}catch(_){}
 const ok=!!(s&&window.__walkTo&&window.__walkTo(s.x,s.z,s.face));
 if(ok&&k==='undercroft'&&window.__undercroft&&window.__undercroft.face)window.__undercroft.face();
 if(!ok&&k!=='pirate-roost')go('explore');
 say(ok?MSG[k][0]():MSG[k][1]);
}
// Ghost uses the same named, source-owned travel points as this directory.
// Guard again after asynchronous resolution; no coordinates from chat text.
window.__ghostCityConcierge=Object.freeze({async open(id,allowed){
 if(typeof allowed!=='function'||!allowed()||locked()||window.__estatesIslandLive?.active)return false;
 if(id==='estates'){const a=document.getElementById('estatesPreviewLink');if(!a||new URL(a.href).origin!==location.origin||!new URL(a.href).pathname.endsWith('/estate-properties.html'))return false;a.click();return true;}
 if(id==='games'){open();return true;}
 if(id==='estates-visit'||id==='airport'){
   const c=window.__city,e=window.__estate,a=window.__airport;
   const p=id==='estates-visit'?e?.bridgeStart:a?.ready&&a.citizenPosts?.west;
   const face=id==='estates-visit'?e?.islandEntrance:p?{x:p.x,z:p.z-8}:null;
   if(!c||!p||![p.x,p.z].every(Number.isFinite)||!allowed())return false;
   const y=c.groundAt?.(p.x,p.z,99);
   if(!Number.isFinite(y)||y<0||y>1.5||c.colliders?.some(o=>o.r>0&&o.h>y+.35&&Math.hypot(o.x-p.x,o.z-p.z)<o.r+.7))return false;
   if(id==='estates-visit'&&(!Number.isFinite(window.__deckAt?.(p.x,p.z,99))||window.__estatesIslandLive==null))return false;
   if(id==='airport'&&e?.inLake?.(p.x,p.z))return false;
   if(!window.__walkTo?.(p.x,p.z,face))return false;
   say(id==='estates-visit'?'Estates bridge: walk to the gate to enter.':'Airport: choose a flight at its kiosk.');return true;
 }
 if(id==='golf'){const result=await window.__launchGolfPractice?.();return !!result?.ok;}
 if(id==='homefront')return !!window.__homefrontDirectory?.open();
 const chicken=id==='chicken-buy'||id==='chicken-upgrade',key=chicken?'pirate-roost':id;
 if(!['fishing','boat','emberbar','undercroft','pirate-roost','chicken-run'].includes(key))return false;
 const s=await spots[key]();
 if(!allowed()||locked()||!s||![s.x,s.z].every(Number.isFinite)||!window.__walkTo?.(s.x,s.z,s.face))return false;
 if(key==='undercroft')window.__undercroft?.face?.();
 if(chicken){
   const barge=window.__cityProps?.partyBarge;
   if(allowed()&&barge?.openFlockAt?.(window.__city?.P?.pos,id==='chicken-buy'?'buy':'upgrade'))return true;
   say('The Roost is here. Use the entrance and choose My flock to browse or upgrade.',true);return true;
 }
 say(MSG[key][0]());return true;
}});
const close=(focus=true)=>{panel.classList.remove('on');document.body.classList.remove('bcMenuOpen');opener.setAttribute('aria-expanded','false');if(focus)opener.focus()};
const open=()=>{
 if(window.__estatesIslandLive?.active)return;
 syncGolfEntry();syncHomefrontEntry();syncArcadeEntry();
 if(settingsDirectory)return window.__bcMenu?.open({tab:'destinations'});
 const fh=panel.querySelector('.bc-mg-flyhint');if(fh)fh.textContent=touch()?'Free-fly above the city · left stick, drag to look, ▲ / ▼':'Free-fly above the city · WASD, Space up, C down';
 const bh=panel.querySelector('.bc-mg-boathint');if(bh)bh.textContent=touch()?'Takes you to the boat dock · tap 🚤 Board boat':'Takes you to the boat dock · board with E';
 panel.classList.add('on');selectTab('games');document.body.classList.add('bcMenuOpen');opener.setAttribute('aria-expanded','true');
 dispatchEvent(new CustomEvent('bc:navigation-open',{detail:{id:'movement-games'}}));
 closeButton.focus()};
opener.addEventListener('click',()=>panel.classList.contains('on')?close():open());
// Top-level navigation overlays are mutually exclusive (also applies to the More menu).
addEventListener('bc:navigation-open',event=>{
 if(event.detail?.id!=='movement-games'&&panel.classList.contains('on'))close(false);
});
closeButton.addEventListener('click',()=>close());
// A modal must keep Tab focus inside its visible controls; hidden tabs and game
// entries are not part of the sequence. Escape is handled by the capture listener.
panel.addEventListener('keydown',event=>{
 if(event.key!=='Tab'||!panel.classList.contains('on'))return;
 const focusable=[...panel.querySelectorAll('button,a[href]')].filter(el=>
  !el.disabled&&el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden'&&el.tabIndex!==-1);
 if(!focusable.length){event.preventDefault();closeButton.focus();return}
 const first=focusable[0],last=focusable[focusable.length-1];
 if(event.shiftKey&&(document.activeElement===first||!panel.contains(document.activeElement))){event.preventDefault();last.focus()}
 else if(!event.shiftKey&&(document.activeElement===last||!panel.contains(document.activeElement))){event.preventDefault();first.focus()}
});
panel.addEventListener('click',e=>{
 if(e.target===panel){close();return}
 const move=e.target.closest('[data-move]');
 const game=e.target.closest('[data-game]');
 const action=e.target.closest('[data-city-action]');
 if(!move&&!game&&!action){
  if(settingsDirectory&&e.target.closest('.bc-mg-foot a')) window.__bcMenu?.close({instant:true});
  return;
 }
 const key=move?move.dataset.move:game?game.dataset.game:action.dataset.cityAction;
 if(window.__estatesIslandLive?.active){close(false);if(key==='city')window.__estatesIslandLive.returnToCity?.();else say('Return to BURN City before using city travel or games.',true);return}
 close(false);   // every entry closes the panel first, even when it is refused
 if(settingsDirectory)window.__bcMenu?.close({instant:true});
 if(key==='chicken-academy'){import('./chicken-academy.mjs').then(m=>m.openChickenAcademy()).catch(()=>say('Chicken Academy could not load. Try again.',true));return}
 if(key==='arena'){const pb=document.getElementById('playBtn');if(pb)pb.click();else location.href='arena/';return}
 if(locked()&&key!=='explore'){say(window.__undercroft&&window.__undercroft.active?'🕯️ In the Undercroft you travel on foot. Take the stair back up first.':'🌲 In the Wilds you travel on foot. Walk back out through the gate first.',true);return}
 if(key==='universe'){document.getElementById('universe-toggle')?.click();return}
 if(key==='pixel-arcade'){
  const guide=window.__cityProps?.arcadeGuide;
  if(guide?.active){guide.clear();say('Pixel Arcade waypoint cleared.');return;}
  const hint=guide?.pin();
  if(!hint){say('Pixel Arcade: Explore on foot in BURN City, outside a pursuit or vehicle, then mark your map.',true);return;}
  if(hint.distance<2)say('Pixel Arcade is nearby. Walk to the right-hand cabinet and '+(touch()?'tap USE.':'press E.'));
  else say('Pixel Arcade · '+hint.distance+'m '+hint.bearing+'. Walk toward the violet diamond on your map; use the right-hand cabinet.');
  return;
 }
 if(key==='homefront'){
  if(!window.__homefrontDirectory?.open())say('Homefront: leave your vehicle or pursuit, stand in BURN City and try again when the airport is ready.',true);
  return;
 }
 if(key==='ember-mine'){
  const registry=window.__burnExperienceRegistry;if(!registry?.get(key)?.available){say('Ember Mine is not ready.',true);return;}
  void registry.enter(key).then(result=>{if(!result.ok)say(result.error?.message||'Stand safely on foot in BURN City to enter Ember Mine.',true);});return;
 }
 if(key==='infamous'){
  if(!window.__cityWanted?.openStreetEntry?.())say(window.__cityWanted?.active?'You are already INFAMOUS. Use Stand down to end the pursuit.':'Stand on foot in BURN City to start INFAMOUS.',true);
  return;
 }
 if(key==='estates'){document.getElementById('estatesPreviewLink')?.click();return}
 if(key==='fly'||key==='orbit'||key==='explore'){go(key,true);return}
 if(key==='tour'){document.querySelector('#tour')?.click();return}
 if(key==='city'){go('orbit');return}
 if(key==='vael-ithren'){
  const href=window.__planetCity&&window.sharedRoomsFor?.(window.__planetCity)?.find(w=>w.id==='ithren')?.href;
  location.href=visitSharedWorld(href||'undercroft/?entry=vale',window.__planetCity,location.href);
  return;
 }
 if(key==='golf-practice'){
  Promise.resolve(window.__launchGolfPractice?.()).then(result=>{if(!result?.ok)say('Stand on ordinary city streets, outside any pursuit or vehicle, to enter golf practice.',true)});
  return;
 }
 if(key==='space-rpg'){
  if(window.__boat?.active||!window.__citySpace?.launch?.({destination:'free-flight'}))say('🚀 CB1 isn’t ready to depart. Leave your boat or try again once the city has loaded.',true);
  return;
 }
 if(spots[key])travel(key);
});
function mountSettingsDirectory(){
 const menu=window.__bcMenu;
 if(settingsDirectory||!menu?.mountDestinations?.(panel))return;
 settingsDirectory=true;
 panel.classList.add('bc-destinations');
 panel.removeAttribute('role');panel.removeAttribute('aria-modal');panel.removeAttribute('aria-labelledby');
 panel.querySelector('.bc-mg-tabs').hidden=true;
 panel.querySelector('.bc-mg-head').hidden=true;
 for(const section of [gamesPanel,movementPanel]){
  section.hidden=false; section.removeAttribute('role');
  section.setAttribute('aria-labelledby',section===gamesPanel?'bcMgGamesTitle':'bcMgMovementTitle');
 }
 movementPanel.before(gamesPanel);
 movementPanel.insertAdjacentHTML('afterend', `<section class="bc-mg-section" aria-labelledby="bcMgServicesTitle"><h3 id="bcMgServicesTitle" class="bc-mg-section-title">City services</h3><div class="bc-mg-list"><button class="bc-mg-entry" data-move="estates" type="button"><span class="bc-mg-icon" aria-hidden="true">🏡</span><span><strong>Estates</strong><small>Browse properties and owned homes.</small></span></button></div></section>`);
 for(const entry of panel.querySelectorAll('[data-game],[data-move],[data-city-action],.bc-mg-foot a')){
  entry.classList.add('gm-row');
  entry.dataset.kind='destination';
  entry.dataset.id=entry.dataset.game||entry.dataset.move||entry.dataset.cityAction||'city-credits';
  const icon=entry.querySelector('.bc-mg-icon');if(icon)icon.setAttribute('aria-hidden','true');
 }
 opener.setAttribute('aria-label','Destinations');opener.title='Destinations';
 opener.setAttribute('aria-controls','gmPane-destinations');
 opener.setAttribute('aria-expanded','false');
 opener.querySelector('.bc-mg-mark').innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m16 8-2 6-6 2 2-6z"/></svg>';
 document.body.classList.add('bc-destinations-ready');
 document.dispatchEvent(new Event('bc:destinations-mounted'));
 panel.parentElement.addEventListener('bc:destinations-visible',()=>{
  syncGolfEntry();syncHomefrontEntry();syncArcadeEntry();
  opener.setAttribute('aria-expanded','true');
  gamesPanel.hidden=false;movementPanel.hidden=false;
  const fh=panel.querySelector('.bc-mg-flyhint');
  if(fh)fh.textContent=touch()?'Free-fly above the city · left stick, drag to look, ▲ / ▼':'Free-fly above the city · WASD, Space up, C down';
  const bh=panel.querySelector('.bc-mg-boathint');
  if(bh)bh.textContent=touch()?'Takes you to the boat dock · tap 🚤 Board boat':'Takes you to the boat dock · board with E';
  loadCovers();
 });
 document.addEventListener('bc:destinations-hidden',()=>opener.setAttribute('aria-expanded','false'));
}
if(Q.get('menu')!=='classic'){
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mountSettingsDirectory,{once:true});
 else mountSettingsDirectory();
}
// capture phase: Esc closes the hub without also opening the city pause menu underneath
addEventListener('keydown',e=>{if(e.key==='Escape'&&panel.classList.contains('on')){e.stopImmediatePropagation();e.preventDefault();close()}},true);
addEventListener('pageshow',()=>close(false));
// Deep links use the same local scene and safe arrivals as the Games menu.
const arrivalGame=Q.get('game');
if(arrivalGame==='chicken-run'||arrivalGame==='pirate-roost'){
 const arrival=new URL(location.href);
 arrival.searchParams.delete('game');
 history.replaceState(history.state,'',arrival);
 let retries=0;
 const arrive=()=>{
  if(locked()||window.__estatesIslandLive?.active||++retries>=80||spots[arrivalGame]()&&window.__walkTo){
   void travel(arrivalGame);return;
  }
  setTimeout(arrive,250);
 };
 arrive();
}
if(Q.has('debug')||Q.has('hubtest'))window.__hub={open,close:()=>settingsDirectory?window.__bcMenu?.close():close(),travel,spots,locked};
