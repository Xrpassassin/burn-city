// Isolated browser fixture of the real yard editor, with no wallet or server calls.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {once} from 'node:events';
import {createRequire} from 'node:module';
import {join} from 'node:path';
const require=createRequire(join(process.env.PLAYWRIGHT_DIR||process.cwd(),'package.json'));
const {chromium}=require('playwright');
const html=`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><title>Yard copy preview</title>
<script type="module">
import {mountEstateYardUI} from '/js/estates-yard-ui.mjs';
const full=new URLSearchParams(location.search).has('full'), cells=new Map();
for(let x=0;x<8;x++)for(let z=0;z<8;z++)cells.set(x+':'+z,{x,z,level:!full&&x===7?1:0});
const props=full?[...cells.values()].map(({x,z})=>({id:'full-'+x+'-'+z,kind:'block',x,z,rotation:0})):
 [{id:'yard-1',kind:'fence',x:1,z:1,rotation:90}];
window.observed={saves:[],preview:[]};
mountEstateYardUI({yard:{cells},initial:{version:1,level:0,revision:4,props},
  save:async draft=>{observed.saves.push(draft);return {...draft,revision:5}},
  onPreview:(ghost,props)=>observed.preview=[ghost,props],onClose:()=>observed.closed=true});
</script>`;
const modules=new Set(['estates-yard-ui.mjs','estates-yard-editor.mjs','estates-yard-assets.mjs','estates-yard-zones.mjs','estates-yard-props.mjs','estates-yard-grid.mjs','estates-home-door.mjs']);
const server=createServer(async(req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 if(path==='/'){res.setHeader('Content-Type','text/html');return res.end(html);}
 const module=path.slice(4);
 if(path.startsWith('/js/')&&modules.has(module)){
  res.setHeader('Content-Type','text/javascript');return res.end(await readFile(new URL('../client/js/'+module,import.meta.url)));}
 res.writeHead(404);res.end();
});
server.listen(0,'127.0.0.1');await once(server,'listening');
const base='http://127.0.0.1:'+server.address().port;
let browser;
try{
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 for(const [width,height,touch] of [[390,844,true],[568,320,true],[1100,720,false]]){
  const ctx=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,deviceScaleFactor:1,serviceWorkers:'block'});
  const page=await ctx.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))console.error(r.status(),r.url());});
  await page.goto(base);
  const dlg=page.getByRole('dialog',{name:'Edit yard'});await dlg.waitFor();
  const button=name=>dlg.getByRole('button',{name,exact:true});
  const press=async n=>touch?button(n).tap():button(n).click();
  const square=async(x,z)=>{
   const map=dlg.locator('canvas');await map.scrollIntoViewIfNeeded();const r=await map.boundingBox();
   const px=r.x+(x+.5)*r.width/8,py=r.y+(z+.5)*r.height/8;
   if(touch)await page.touchscreen.tap(px,py);else await page.mouse.click(px,py);
  };
  const observed=()=>page.evaluate(()=>window.observed);
  assert.equal(await button('Copy').isEnabled(),false);
  await square(1,1);
  assert.equal(await button('Copy').isEnabled(),true);
  await button('Copy').scrollIntoViewIfNeeded();
  const box=await button('Copy').boundingBox();assert(box.width>=44&&box.height>=44,JSON.stringify(box));
  await press('Copy');
  assert.match(await dlg.getByRole('status').textContent(),/preview your copy/i);
  assert.equal(await button('Place').isEnabled(),false);
  assert.equal(await button('Copy').isEnabled(),false);
  assert.equal(await button('Save yard').isEnabled(),false);
  assert.equal((await observed()).preview[0].rotation,90);
  await square(1,1);assert.equal(await button('Place').isEnabled(),false);
  await square(7,0);assert.equal(await button('Place').isEnabled(),false);
  await square(3,1);assert.equal(await button('Place').isEnabled(),true);
  assert.equal((await observed()).preview[1].length,1);
  await press('Place');
  const copied=(await observed()).preview[1][1];
  assert.deepEqual({...copied,id:'copy'}, {id:'copy',kind:'fence',x:3,z:1,rotation:90});
  assert.notEqual(copied.id,'yard-1');
  assert.equal((await observed()).saves.length,0);
  await press('Undo');assert.equal((await observed()).preview[1].length,1);
  await press('Redo');assert.equal((await observed()).preview[1].length,2);
  await square(3,1);await press('Copy');await square(5,1);await press('Cancel preview');
  assert.equal((await observed()).preview[1].length,2);
  await press('Save yard');await page.waitForFunction(()=>document.querySelector('[data-yard="notice"]')?.textContent==='Yard saved. Visitors can see it.');
  assert.equal((await observed()).saves.length,1);
  assert.equal((await observed()).saves[0].props.length,2);
  assert.deepEqual((await observed()).saves[0].props[1],copied);
  assert.equal(await dlg.evaluate(e=>e.scrollWidth<=e.clientWidth+1),true);
  await press('Close');assert.equal((await observed()).closed,true);
  assert.deepEqual(errors,[]);
  await page.goto(base+'/?full=1');
  await dlg.waitFor();await square(0,0);
  assert.equal(await button('Copy').isEnabled(),false);
  assert.match(await dlg.locator('[data-yard="info"]').textContent(),/64 \/ 64/);
  assert.match(await dlg.getByRole('status').textContent(),/remove a piece before copying/i);
  await ctx.close();
  console.log(width+'x'+height+': Copy preview, invalid cells, undo/redo, cancel, explicit local save and 64 limit passed');
 }
}finally{await browser?.close();await new Promise(r=>server.close(r));}
