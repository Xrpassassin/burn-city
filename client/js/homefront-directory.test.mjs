// Execute the actual small directory adapter against isolated state permutations.
// Native in-city Playwright verification is still required before release.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';
const read=name=>readFileSync(new URL(name,import.meta.url),'utf8');
const app=read('./app.js'), menu=read('./movement-games-menu.js'), airport=read('./airport.js');
const start=app.indexOf('function homefrontDirectoryGate(){'), end=app.indexOf('window.__launchGolfPractice=',start);
assert.ok(start>0&&end>start);
const adapter=app.slice(start,end);
const hit={position:{x:-130,z:-535},userData:{kind:'experience',experienceId:'zombies',returnTo:'airport',returnX:-136,returnZ:-535}};
function fixture(){
 const calls=[];
 const window={__airport:{ready:true},__walkTo:(x,z,face)=>{calls.push(['walk',x,z,face.x,face.z]);return true}};
 const context={window,planet:null,LEGACY_AVAILABILITY:{homefront:true},pick:[{userData:{kind:'experience',experienceId:'light-cycles'}},hit],
  mode:'orbit',P:{onGround:false},cityRevealed:()=>true,tlOn:()=>false,privateCityLayer:{active:false},chickenRunActive:()=>false,
  JET:{on:false,fly:false},WEB:{a:false,mom:{lengthSq:()=>0}},document:{querySelector:()=>null},showInfo:u=>calls.push(['open',u]),
  dispatchEvent:()=>{},Event:class{}};
 vm.runInNewContext(adapter,context);
 return {window,context,calls,api:window.__homefrontDirectory};
}
test('public Homefront uses canonical airport gate pose and confirmation sheet, not direct navigation',()=>{
 const {api,calls}=fixture();
 assert.equal(api.available,true);
 assert.equal(api.open(),true);
 assert.deepEqual(calls,[['walk',-136,-535,-130,-535],['open',hit.userData]]);
 assert.doesNotMatch(adapter,/location\.|EXPERIENCE_REGISTRY.enter|sessionStorage|fetch\(/);
 assert.match(airport,/experienceId: 'zombies'.*returnTo: 'airport', returnX: -136, returnZ: -535/);
});
for(const [label,alter] of [
 ['server disabled',({context})=>context.LEGACY_AVAILABILITY.homefront=false],
 ['airport not ready',({window})=>window.__airport.ready=false],
 ['airport missing',({window})=>delete window.__airport],
 ['canonical gate not present',({context})=>context.pick=[]],
 ['other chain',({context})=>context.planet={id:'sui'}],
])test('hidden and no arrival: '+label,()=>{
 const f=fixture();alter(f);
 assert.equal(f.api.available,false);assert.equal(f.api.open(),false);assert.deepEqual(f.calls,[]);
});
for(const [label,alter] of [
 ['loading',({context})=>context.cityRevealed=()=>false],
 ['flying view',({context})=>context.mode='fly'],
 ['airborne explorer',({context})=>context.mode='explore'],
 ['wanted',({window})=>window.__cityWanted={active:true,canLeaveForPractice:true}],
 ['wanted cooldown/dialog',({window})=>window.__cityWanted={active:false,canLeaveForPractice:false}],
 ['timeline',({context})=>context.tlOn=()=>true],
 ['private world',({context})=>context.privateCityLayer.active=true],
 ['chicken race',({context})=>context.chickenRunActive=()=>true],
 ['estates',({window})=>window.__estatesIslandLive={active:true}],
 ['estate interior',({window})=>window.__estateInteriorId='estate'],
 ['tower interior',({window})=>window.__burnTowerOpen=true],
 ['undercroft',({window})=>window.__undercroft={active:true}],
 ['explore lock',({window})=>window.__exploreLock=()=>true],
 ['wilds',({window})=>window.__wildsTravelLocked=()=>true],
 ['boat',({window})=>window.__boat={active:true}],
 ['skate',({window})=>window.__skate={active:true}],
 ['loaner',({window})=>window.__traffic={loaners:{active:true}}],
 ['ship',({window})=>window.__fleetShip=()=>true],
 ['jetpack thrust',({window})=>window.__jetThrust=true],
 ['jetpack active',({context})=>context.JET.on=true],
 ['jetpack flight',({context})=>context.JET.fly=true],
 ['web attached',({context})=>context.WEB.a=true],
 ['web momentum',({context})=>context.WEB.mom.lengthSq=()=>.02],
 ['conversation',({window})=>window.__npcChatOpen=true],
 ['dialog',({context})=>context.document.querySelector=()=>({})],
 ['space transit',({window})=>window.__citySpace={state:()=>({stage:'space'})}],
 ['walk rejected',({window})=>window.__walkTo=()=>false]
])test('visible but refuses transit: '+label,()=>{
 const f=fixture();alter(f);assert.equal(f.api.available,true);
 assert.equal(f.api.open(),false);assert.deepEqual(f.calls,[]);
});
test('grounded explorer uses the same gate',()=>{
 const f=fixture();f.context.mode='explore';f.context.P.onGround=true;
 assert.equal(f.api.open(),true);assert.equal(f.calls.length,2);
});
test('directory card inserted only when available, no duplicate, supports current Settings directory',()=>{
 const section=menu.slice(menu.indexOf('let homefrontEntry=null;'),menu.indexOf('function loadCovers(){'));
 assert.ok(section.includes('syncHomefrontEntry'));
 const rows=[];
 const window={};
 const C={window,settingsDirectory:true,document:{createElement:()=>({
  className:'',classList:{add(v){this.added=v}},dataset:{},remove(){rows.splice(rows.indexOf(this),1)}
 })},gamesPanel:{querySelector:()=>({after(el){rows.push(el)}})},addEventListener:()=>{}};
 vm.runInNewContext(section,C);
 assert.equal(rows.length,0);
 window.__homefrontDirectory={available:true};
 vm.runInNewContext('syncHomefrontEntry();syncHomefrontEntry()',C);
 assert.equal(rows.length,1);
 assert.equal(rows[0].dataset.game,'homefront');
 assert.equal(rows[0].dataset.kind,'destination');
 assert.equal(rows[0].dataset.id,'homefront');
 assert.equal(rows[0].classList.added,'gm-row');
 assert.match(rows[0].innerHTML,/confirm your flight there/);
 window.__homefrontDirectory.available=false;
 vm.runInNewContext('syncHomefrontEntry()',C);
 assert.equal(rows.length,0);
 assert.match(menu,/if\(key==='homefront'\)\{\s*if\(!window.__homefrontDirectory\?\.open\(\)\)/);
 // There are three signals, all using existing page/runtime availability data.
 assert.equal((app.match(/dispatchEvent\(new Event\('bc:homefront-directory'\)\)/g)||[]).length,2);
 assert.match(airport,/A.ready = true;\s*dispatchEvent\(new Event\('bc:homefront-directory'\)\)/);
});
