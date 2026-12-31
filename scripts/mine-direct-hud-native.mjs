// Actual default/rollback renderer and edge-control layout. No gameplay state
// is injected. Baseline and candidate screenshots use the identical hub pose.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {chromium} from 'playwright';
import {readClassicLayout,assertClassicLayout} from './mine-classic-layout.mjs';
const base=new URL(process.argv[2]||'http://127.0.0.1:8381').origin,prior=process.argv[3]?new URL(process.argv[3]).origin:null,shots=process.env.MINE_HUD_SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const sizes=[['desktop',960,640,false],['desktop-narrow',760,560,false],['portrait-small',320,568,true],['portrait',390,844,true],['portrait-wide',412,915,true],['landscape-narrow',500,320,true],['landscape',568,320,true],['landscape-wide',844,390,true]];
const expected=['sell','upgrade','rise','lower','dig','surface','city-return','control-mode'];
const overlap=(a,b)=>Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)>.5&&Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)>.5;
const collect=page=>page.evaluate(()=>{
 const rect=e=>{const r=e.getBoundingClientRect();return {id:e.id,x:r.x,y:r.y,w:r.width,h:r.height,hit:e.disabled||e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),clip:e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+1};};
 const view=rect(document.getElementById('view')),ret=document.querySelector('.reticle').getBoundingClientRect();
 const center={x:ret.x+ret.width/2,y:ret.y+ret.height/2};
 return {view,center,centerHit:document.elementFromPoint(center.x,center.y)?.id,controls:[...document.querySelectorAll('button,#city-return')].filter(e=>e.getClientRects().length).map(rect),chrome:[...document.querySelectorAll('.title,.readouts,#tool,#location,#target,#message,#control-hint')].filter(e=>e.getClientRects().length).map(rect),scroll:[document.documentElement.scrollWidth,document.documentElement.scrollHeight],state:window.__mineDebug.snapshot()};
});
function assertDirect(info,w,h,touch,label,reduced){
 assert.equal(info.state.controls,'direct');assert.equal(info.centerHit,'world',label+' clear center aim');
 assert.ok(info.view.w>=w-2&&info.view.h>=h-2,label+' actual cave fills display: '+JSON.stringify(info.view));
 assert.ok(info.scroll[0]<=w+1&&info.scroll[1]<=h+1,label+' no viewport overflow');
 assert.deepEqual([...info.controls.map(r=>r.id)].sort(),[...expected,...(touch?['stick']:[])].sort(),label+' all direct controls remain available');
 for(const r of info.controls){assert.ok(r.w>=43.9&&r.h>=43.9&&r.x>=-1&&r.y>=-1&&r.x+r.w<=w+1&&r.y+r.h<=h+1&&r.hit&&!r.clip,label+' direct control '+JSON.stringify(r));assert.ok(!overlap(r,{x:info.center.x-24,y:info.center.y-24,w:48,h:48}),label+' aim not covered '+r.id);}
 for(const id of ['dig','surface',...(touch?['stick']:[])]){const r=info.controls.find(x=>x.id===id);assert.ok(r.y>h*.36,label+' bottom-edge control '+JSON.stringify(r));}
 for(let i=0;i<info.controls.length;i++)for(let j=i+1;j<info.controls.length;j++)assert.ok(!overlap(info.controls[i],info.controls[j]),label+' no control overlap '+info.controls[i].id+'/'+info.controls[j].id);
 for(const r of info.chrome){assert.ok(r.x>=-1&&r.y>=-1&&r.x+r.w<=w+1&&r.y+r.h<=h+1&&!r.clip,label+' readable status '+JSON.stringify(r));assert.ok(!overlap(r,{x:info.center.x-20,y:info.center.y-20,w:40,h:40}),label+' status not covering aim '+r.id);for(const b of info.controls)assert.ok(!overlap(r,b),label+' HUD and action target not overlapping '+r.id+'/'+b.id);}
 if(reduced){assert.ok(info.state.pickaxe&&info.state.pickaxe.pose.reach===0);}
 assert.deepEqual(info.state.pos,{x:0,d:2,z:0});assert.equal(info.state.edits,0);assert.equal(info.state.bag,0);
}
async function sample(origin,label,w,h,touch,mode,reduced=false){
 const ctx=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:1,isMobile:touch,hasTouch:touch,reducedMotion:reduced?'reduce':'no-preference',serviceWorkers:'block'});await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
 const page=await ctx.newPage(),faults=[];page.on('pageerror',e=>faults.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|THREE.WebGLProgram.*error/i.test(m.text()))faults.push(m.text());});
 try{await page.goto(origin+'/mine/?debug=1'+(mode==='classic'?'&controls=classic':''),{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.__mineDebug?.snapshot().draws>0&&window.__mineDebug.snapshot().frames>2);const info=await collect(page);
  if(mode==='classic'){const r=await readClassicLayout(page);assertClassicLayout(r,w,h,label+' classic');info.classic=r.controls.map(({id,x,y,w,h})=>({id,x,y,w,h}));}
  if(shots&&['desktop','portrait','landscape'].some(n=>label===n+'-before'||label===n+'-after'))await page.screenshot({path:`${shots}/${label}-${mode}.png`,timeout:90000});
  assert.deepEqual(faults,[]);return info;
 }finally{await ctx.close();}
}
try{for(const [name,w,h,touch] of sizes){
 const after=await sample(base,name+'-after',w,h,touch,'direct');assertDirect(after,w,h,touch,name,false);
 let old=null;if(prior&&['desktop','portrait','landscape'].includes(name)){
  old=await sample(prior,name+'-before',w,h,touch,'direct');assert.deepEqual(after.state.world,old.state.world);assert.deepEqual(after.state.target,old.state.target);assert.equal(after.state.edits,old.state.edits);assert.ok(after.view.w*after.view.h>old.view.w*old.view.h*1.12,'meaningful actual viewport gain');
  const beforeClassic=await sample(prior,name+'-before',w,h,touch,'classic'),afterClassic=await sample(base,name+'-after',w,h,touch,'classic');assert.deepEqual(afterClassic.classic,beforeClassic.classic,name+' exact classic control rectangles');assert.deepEqual(afterClassic.state.eye,beforeClassic.state.eye);assert.deepEqual(afterClassic.state.target,beforeClassic.state.target);
 }
 console.log(name,JSON.stringify({before:old&&{view:old.view,center:old.center},after:{view:after.view,center:after.center,controls:after.controls,chrome:after.chrome},classicExact:!!old}));
}const reduced=await sample(base,'portrait-reduced-motion',390,844,true,'direct',true);assertDirect(reduced,390,844,true,'reduced motion',true);console.log('FULLSCREEN DIRECT HUD PASS: all 8 viewports, reduced motion, actual hit targets and center aim; matched classic rollback rectangles.');}finally{await browser.close();}
