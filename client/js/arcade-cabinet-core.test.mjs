import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {arcadeApproach,arcadeCanOffer,arcadeDistance,ARCADE_USE_RADIUS,arcadeGuideReadout,drawArcadeGuide} from './arcade-cabinet-core.mjs';
import {layoutShops,shopPropFootprints} from './cityprops-core.mjs';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
for(const yaw of [0,.3,Math.PI/2,-Math.PI,2.3]){
  const layout=layoutShops([{id:'arcade',x:32,z:7,yaw}]),right=layout.arcade.at(-1),at=arcadeApproach(right);
  assert.equal(layout.arcade.length,3);assert.equal(arcadeDistance(at,{...at,y:0}),0);
  assert.equal(arcadeDistance(at,{...at,y:1}),Infinity);
  assert.equal(arcadeDistance(at,{...at,y:NaN}),Infinity);
  for(const p of shopPropFootprints(layout))assert.ok(Math.hypot(at.x-p.x,at.z-p.z)-ARCADE_USE_RADIUS>=p.r+.38);
  assert.ok(arcadeDistance(at,{x:at.x+.5,y:0,z:at.z})>ARCADE_USE_RADIUS);
}
const good={ready:true,scene:'xrpl',mode:'explore',grounded:true,passive:true,blocked:false};
assert.equal(arcadeCanOffer(good),true);
for(const [k,v] of Object.entries({ready:false,scene:'solana',mode:'fly',grounded:false,passive:false,blocked:true}))assert.equal(arcadeCanOffer({...good,[k]:v}),false);
assert.deepEqual(arcadeGuideReadout({x:0,z:-4},{x:0,z:0}),{distance:4,bearing:'N'});
for(const [x,z,bearing] of [[1,-1,'NE'],[1,0,'E'],[1,1,'SE'],[0,1,'S'],[-1,1,'SW'],[-1,0,'W'],[-1,-1,'NW']])
  assert.equal(arcadeGuideReadout({x,z},{x:0,z:0}).bearing,bearing);
assert.deepEqual(arcadeGuideReadout({x:4,z:3},{x:0,z:0}),{distance:5,bearing:'SE'});
assert.equal(arcadeGuideReadout({x:Infinity,z:0},{x:0,z:0}),null);
const draws=[],ctx={};for(const key of ['save','translate','beginPath','moveTo','lineTo','closePath','fill','stroke','fillRect','restore'])ctx[key]=(...args)=>draws.push([key,...args]);
drawArcadeGuide(ctx,.5,100,{x:120,z:-120});
assert.equal(draws[1][0],'translate');assert.ok(Math.abs(draws[1][1]*Math.SQRT2-38)<1e-6);assert.equal(draws[1][2],-draws[1][1]);assert.deepEqual(draws[0],['save']);assert.deepEqual(draws.at(-1),['restore']);
const count=draws.length;drawArcadeGuide(ctx,NaN,100,{x:120,z:-120});assert.equal(draws.length,count);
// Exercise the exact adapter without requiring GL models; native browser test
// independently checks real UI, unchanged pose and actual cart execution.
const source=readFileSync(new URL('./cityprops.mjs',import.meta.url),'utf8');
const adapter=source.slice(source.indexOf('  const cabinet=lay.arcade.at(-1)'),source.indexOf('  // --- pigeons:'));
assert.ok(adapter.includes('P.arcadeGuide=Object.freeze'));
const fixture=({scene='xrpl',query='',ready=true,lay=layoutShops([{id:'arcade',x:32,z:7,yaw:0}])}={})=>{
 const P={ready},at=arcadeApproach(lay.arcade.at(-1)),calls=[];
 const window={__ready:true,__cityScene:scene,__cityWanted:{canLeaveForPractice:true,active:false}};
 const c={P:{pos:{x:at?.x-2,y:0,z:at?.z},onGround:true},getMode:()=> 'explore'};
 const document={querySelector:()=>null},Q=new URLSearchParams(query);
 vm.runInNewContext(adapter,{window,document,Q,c,lay,P,arcadeApproach,arcadeCanOffer,arcadeDistance,ARCADE_USE_RADIUS,arcadeGuideReadout,drawArcadeGuide,
  dispatchEvent:e=>calls.push(e.type),Event:class{constructor(type){this.type=type}}});
 return {P,c,window,document,at,calls};
};
for(const options of [{query:'arcade=0'},{scene:'sui'},{lay:{arcade:[]}}]){
 const f=fixture(options);assert.equal(f.P.arcadeGuide,undefined);assert.equal(f.window.__interactors,undefined);
}
{
 const {P,c,window,at,calls}=fixture();
 assert.equal(P.arcadeGuide.available,true);assert.equal(P.arcadeGuide.active,false);
 const original={...c.P.pos};
 assert.deepEqual(P.arcadeGuide.pin(),{distance:2,bearing:'E'});
 assert.equal(P.arcadeGuide.active,true);assert.deepEqual(c.P.pos,original);assert.equal(window.__interactors[0](c.P.pos),null);
 const on=window.__interactors[0]({...at,y:0});assert.equal(on.label,'Play Ember Catcher');
 P.arcadeGuide.clear();assert.equal(P.arcadeGuide.active,false);P.arcadeGuide.clear();
 assert.deepEqual(calls,['bc:arcade-directory','bc:arcade-directory']);
}
for(const mutate of [
 f=>f.P.ready=false,f=>f.window.__ready=false,f=>f.c.getMode=()=> 'fly',f=>f.c.P.onGround=false,
 f=>f.window.__cityWanted.active=true,f=>f.window.__cityWanted.canLeaveForPractice=false,
 f=>f.c.privateLayer={active:true},f=>f.window.__wildsTravelLocked=()=>true,f=>f.window.__exploreLock=()=>true,
 f=>f.window.__estatesIslandLive={active:true},f=>f.window.__estateInteriorId='house',f=>f.window.__burnTowerOpen=true,
 f=>f.window.__boat={active:true},f=>f.window.__skate={active:true},f=>f.window.__traffic={loaners:{active:true}},
 f=>f.window.__fleetShip=()=>true,f=>f.window.__jet={on:true},f=>f.window.__jet={fly:true},
 f=>f.window.__web={WEB:{on:true}},f=>f.window.__npcChatOpen=true,f=>f.document.querySelector=()=>({}),
 f=>f.window.__citySpace={state:()=>({stage:'space'})}
]){
 const f=fixture();mutate(f);assert.equal(f.P.arcadeGuide.pin(),null);assert.equal(f.P.arcadeGuide.active,false);
 if(f.P.ready)assert.equal(f.window.__interactors[0]({...f.at,y:0}),null);
}
const vendor=new URL('../vendor/jsnes-3.1.0/jsnes.min.js',import.meta.url),rom=readFileSync(new URL('../arcade/ember-catcher.nes',import.meta.url));
assert.equal(hash(readFileSync(vendor)),'40ed877a459f65623587d40da179d361555276ec6997fa0c39f265017643c282');
assert.equal(hash(rom),'94422dcff5f9cd4747263d2d62357622ec10ac04fbec4c651d2fd7ae18452904');
assert.equal(rom.length,24592);assert.equal(rom.subarray(0,4).toString('hex'),'4e45531a');assert.equal(rom[4],1);assert.equal(rom[5],1);
const {NES,Controller}=createRequire(import.meta.url)(vendor.pathname);
function realGame(){
 let frame,frames=0;
 const nes=new NES({emulateSound:false,onFrame:r=>{frame=Uint32Array.from(r);frames++;}});
 nes.loadROM(rom.toString('latin1'));
 return {nes,get frame(){return frame;},get frames(){return frames},run:n=>{for(let i=0;i<n;i++)nes.frame();},press:k=>nes.buttonDown(1,Controller[k]),lift:k=>nes.buttonUp(1,Controller[k])};
}
const scorePixels=g=>{
 const f=g.frame,a=[];for(let y=40;y<48;y++)for(let x=80;x<96;x++)a.push(f[y*256+x]);return hash(Buffer.from(Uint32Array.from(a).buffer));
};
const g=realGame();g.run(12);
assert.equal(g.frame.length,61440);assert.equal(g.nes.cpu.mem[0],120);assert.equal(g.nes.cpu.mem[3],0);
const zero=scorePixels(g),frameBefore=hash(Buffer.from(g.frame.buffer));
g.run(68);assert.equal(g.nes.cpu.mem[3],1);assert.notEqual(zero,scorePixels(g));assert.notEqual(frameBefore,hash(Buffer.from(g.frame.buffer)));
g.press('BUTTON_RIGHT');g.run(15);g.lift('BUTTON_RIGHT');assert.ok(g.nes.cpu.mem[0]>140);
g.run(65);assert.equal(g.nes.cpu.mem[3],2);assert.ok(g.frames>140);
const fixed=g.nes.cpu.mem[0];g.run(15);assert.equal(g.nes.cpu.mem[0],fixed);
g.press('BUTTON_LEFT');g.run(100);g.lift('BUTTON_LEFT');assert.ok(g.nes.cpu.mem[0]>=8&&g.nes.cpu.mem[0]<=11);
g.run(200);assert.ok(g.nes.cpu.mem[6]>0);assert.ok(g.nes.cpu.mem[0]>=8&&g.nes.cpu.mem[0]<=11);
const replay=realGame();replay.run(80);assert.equal(replay.nes.cpu.mem[3],1);assert.equal(replay.nes.cpu.mem[0],120);
console.log('Arcade: exact licensed vendor + original ROM, 5 rotated placements, guards, actual NES frames, movement, two catches and miss, independent replay passed.');
