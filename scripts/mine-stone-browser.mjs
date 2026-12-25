// Compare real default and enhanced material at matching native poses.
// The complete mining mechanics test remains independent and unchanged.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {chromium} from 'playwright';
const base=new URL(process.argv[2]||'http://127.0.0.1:8381').origin,shots=process.env.MINE_SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH||undefined,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const wait=(page,fn,arg=null)=>page.waitForFunction(fn,arg,{timeout:12000,polling:100});
const snap=page=>page.evaluate(()=>window.__mineDebug.snapshot());
async function samples(page,bytes) {
 return page.evaluate(async b64=>{
  const im=new Image();im.src='data:image/png;base64,'+b64;await im.decode();
  const canvas=document.createElement('canvas');canvas.width=im.width;canvas.height=im.height;
  const c=canvas.getContext('2d');c.drawImage(im,0,0);
  const {data}=c.getImageData(Math.floor(im.width*.46),Math.floor(im.height*.36),Math.floor(im.width*.07),Math.floor(im.height*.11));
  let sum=0,sq=0,n=0;for(let i=0;i<data.length;i+=4){const l=data[i]*.2126+data[i+1]*.7152+data[i+2]*.0722;sum+=l;sq+=l*l;n++}
  return {mean:sum/n,sd:Math.sqrt(Math.max(0,sq/n-(sum/n)**2))};
 },bytes.toString('base64'));
}
try {
 for(const [name,width,height,mobile] of [['desktop',960,640,false],['phone',320,568,true]]){
  const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
  await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
  const page=await ctx.newPage(),faults=[];page.on('pageerror',e=>faults.push(e.message));page.on('console',m=>{if(/THREE.WebGLProgram|Shader Error|VALIDATE_STATUS/.test(m.text()))faults.push(m.text())});
  let baseline;
  for(const stone of [false,true]){
   await page.goto(base+'/mine/?debug=1'+(stone?'&stone=1':''),{waitUntil:'domcontentloaded'});
   await wait(page,()=>window.__mineDebug?.snapshot().frames>3&&window.__mineDebug.snapshot().draws>0);
   const s=await snap(page);
   const bytes=await page.locator('#world').screenshot();
   const art=await samples(page,bytes);
   if(shots)await page.screenshot({path:shots+'/'+name+'-rock-'+(stone?'stone':'original')+'.png'});
   if(!stone){baseline={s,art};continue;}
   for(const k of ['pos','target','faces','triangles','draws','meshChunks','loadedChunks','clear','hub','eye'])assert.deepEqual(s[k],baseline.s[k],name+' surface art must preserve '+k);
   assert.ok(art.sd>baseline.art.sd+1.5&&art.sd>2.5,'visible texture variation, not just dimming '+JSON.stringify({baseline:baseline.art,art}));
   assert.ok(art.mean>15&&art.mean<baseline.art.mean,'readable darker lighting '+JSON.stringify({baseline:baseline.art,art}));
   // Native digging changes actual topology exactly as before.
   if(mobile){const cdp=await ctx.newCDPSession(page),b=await page.locator('#dig').boundingBox();await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:b.x+b.width/2,y:b.y+b.height/2,id:0}]});await wait(page,()=>window.__mineDebug.snapshot().edits===1);await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}
   else{await page.locator('#world').click({position:{x:5,y:5}});await page.keyboard.down('Space');await wait(page,()=>window.__mineDebug.snapshot().edits===1);await page.keyboard.up('Space');}
   const dug=await snap(page);assert.equal(dug.faces,94);assert.equal(dug.triangles,188);assert.equal(dug.bag,3);assert.equal(dug.target,null);assert.ok(dug.clear);
   if(shots)await page.screenshot({path:shots+'/'+name+'-rock-dug.png'});
   console.log(name,'native stone comparison',JSON.stringify({baseline:baseline.art,stone:art,faces:s.faces,draws:s.draws,dug:dug.faces}));
  }
  assert.deepEqual(faults,[]);await ctx.close();
 }
} finally {await browser.close();}
