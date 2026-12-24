// Native city Graphics settings regression. Run against an isolated preview server.
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const {chromium}=createRequire((process.env.PLAYWRIGHT_DIR||process.cwd())+'/node_modules/')('playwright');
const base=(process.argv[2]||'http://127.0.0.1:8497').replace(/\/$/,'');
const out=process.argv[3];if(out)fs.mkdirSync(out,{recursive:true});
const browser=await chromium.launch({headless:true,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']});
try{
for(const [name,w,h,mobile] of [['portrait',375,667,true],['landscape',568,320,true],['desktop',960,640,false]]){
 if(process.env.GM_GRAPHICS_VIEWPORTS&&!process.env.GM_GRAPHICS_VIEWPORTS.split(',').includes(name))continue;
 const context=await browser.newContext({viewport:{width:w,height:h},hasTouch:mobile,isMobile:mobile,deviceScaleFactor:1,serviceWorkers:'block'});
 await context.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const url=base+'/?q=low&synccompile=1&live=0&noaegis=1&noguide=1&skybox=0&space=0&shot=1&debug=1';
 const act=async l=>{if(mobile)await l.tap();else await l.click()};
 const shot=async suffix=>{if(out)await page.screenshot({path:out+'/'+name+'-'+suffix+'.png',timeout:60000})};
 const ready=()=>page.waitForFunction(()=>window.__bcMenu&&window.__ready&&document.querySelector('#loader.done'),null,{timeout:90000});
 const open=async()=>{await act(page.locator('#bcMenuGear'));await act(page.locator('#gmTab-graphics'));await page.waitForFunction(()=>document.querySelector('#bcGameMenu.vis #gmPane-graphics:not([hidden])'))};
 const state=()=>page.evaluate(()=>({selected:document.querySelector('#quality').value, pending:document.querySelector('[data-id=quality]').classList.contains('pending'),current:document.querySelector('.gm-quality-live').textContent,stored:localStorage.getItem('bc_quality')}));
 const geometry=()=>page.evaluate(()=>{
  const pane=document.querySelector('#gmPane-graphics'),body=pane.closest('.gm-body'),r=body.getBoundingClientRect();
  const cols=[...pane.querySelectorAll('button,select,input')].filter(e=>e.getClientRects().length).map(e=>{const b=e.getBoundingClientRect();return {id:e.id||e.textContent.trim(),x:b.left,y:b.top,w:b.width,h:b.height,right:b.right,bottom:b.bottom}});
  return {cols,body:{left:r.left,right:r.right,w:body.clientWidth,scroll:body.scrollWidth},counts:['quality','minor','dof','shakeOpt','qInfo'].map(id=>document.querySelectorAll('#'+id).length)};
 });
 try{
  await page.goto(url,{waitUntil:'domcontentloaded'});await ready();await open();
  assert.equal((await state()).current,'Current: Low');await shot('normal');
  const previous=page.getByRole('button',{name:'Previous Graphics quality'}),next=page.getByRole('button',{name:'Next Graphics quality'});
  await act(next);assert.deepEqual(await state(),{selected:'medium',pending:true,current:'Current: Low',stored:null});
  await shot('pending');
  const g=await geometry();assert.deepEqual(g.counts,[1,1,1,1,1]);
  assert.ok(g.body.scroll<=g.body.w+1,JSON.stringify(g));
  for(const a of g.cols){assert.ok(a.w>=44&&a.h>=44&&a.x>=g.body.left-.5&&a.right<=g.body.right+.5,JSON.stringify(a));}
  for(let i=0;i<g.cols.length;i++)for(let j=i+1;j<g.cols.length;j++){const a=g.cols[i],b=g.cols[j];assert.ok(Math.min(a.right,b.right)-Math.max(a.x,b.x)<1||Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y)<1,JSON.stringify([a,b]));}
  await act(page.getByRole('button',{name:'Close settings'}));await page.waitForFunction(()=>!window.__bcMenu.isOpen());await open();assert.equal((await state()).selected,'low');assert.equal((await state()).pending,false);
  if(mobile){
   // Native touch on real controls: each visual extra remains reachable by scrolling.
   for(const id of ['minor','dof','shakeOpt']){const l=page.locator('#'+id),v=await l.isChecked();await act(l);assert.equal(await l.isChecked(),!v);await act(l);assert.equal(await l.isChecked(),v);}
  }else{
   // Native select sends change but remains pending until Apply. Keyboard row
   // navigation then reaches the original camera and visual toggles.
   await page.locator('#quality').selectOption('medium');assert.equal((await state()).pending,true);assert.equal((await state()).stored,null);
   await page.keyboard.press('Escape');await open();assert.equal((await state()).selected,'low');
   await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowDown');
   assert.equal(await page.evaluate(()=>window.__bcMenu.sel()),'dof');
   const d=await page.locator('#dof').isChecked();await page.keyboard.press('Enter');assert.equal(await page.locator('#dof').isChecked(),!d);
   await page.keyboard.press('e');assert.equal(await page.evaluate(()=>window.__bcMenu.tab()),'audio');
   await page.keyboard.press('q');assert.equal(await page.evaluate(()=>window.__bcMenu.tab()),'graphics');
  }
  if(name!=='portrait'){
   await act(previous);assert.equal((await state()).selected,'auto');assert.equal((await state()).pending,true);
   const nav=page.waitForURL(u=>!u.searchParams.has('q'),{timeout:60000});
   if(mobile)await act(page.getByRole('button',{name:'Apply',exact:true}));
   else {const reset=page.getByRole('button',{name:'Reset this tab to defaults'});await act(reset);await act(reset);}
   await nav;await ready();
   assert.equal(await page.evaluate(()=>localStorage.getItem('bc_quality')),'auto');
   assert.equal(await page.locator('#quality').inputValue(),'auto');
  }
  assert.deepEqual(errors,[]);console.log(name,'graphics controls, touch targets, pending/discard, navigation',name==='portrait'?'no reload required':'real reload verified',JSON.stringify(g));
 }finally{await context.close();}
}
}finally{await browser.close();}
