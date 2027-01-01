import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const base=new URL(process.argv[2]).origin,out=process.env.GHOST_SHOTS;assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);fs.mkdirSync(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.ESTATES_CHROMIUM,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{for(const [label,w,h,touch,q,reducedMotion] of [['desktop',960,640,false,'medium','no-preference'],['phone',390,844,true,'low','no-preference'],['landscape-reduced',568,320,true,'low','reduce']]){
 const ctx=await browser.newContext({viewport:{width:w,height:h},hasTouch:touch,isMobile:touch,reducedMotion,serviceWorkers:'block'}),errors=[],writes=[];
 await ctx.route('**/*',r=>{const req=r.request(),u=new URL(req.url());if(u.origin!==base)return r.abort();if(req.method()!=='GET'){writes.push(u.pathname);return r.abort();}return r.continue();});await ctx.routeWebSocket('**/*',s=>s.close());
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))errors.push(m.text());});
 const result={label,errors,writes};const cdp=touch?await ctx.newCDPSession(page):null;
 const click=async s=>{const el=page.locator(s);if(touch)await el.tap({timeout:10000});else await el.click({timeout:10000});};
 const frames=n=>page.evaluate(async count=>{const a=[];for(let i=0;i<count;i++){await new Promise(requestAnimationFrame);const s=__cityGhost.getState();a.push({p:__city.P.pos.toArray(),g:s.ghostPos,open:s.open,visible:s.ghostVisible,mode:s.mode,camera:__city.C.position.toArray()});}return a;},n);
 const walk=async(key,ox,oy,n)=>{if(touch){const r=await page.locator('#joy').boundingBox();assert.ok(r);const x=r.x+r.width/2,y=r.y+r.height/2;assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,{x,y}),'joy');await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+ox,y:y+oy,id:1}]});}else await page.keyboard.down(key);
  try{return await frames(n);}finally{if(touch)await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});else await page.keyboard.up(key);}};
 const flat=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
 const metrics=a=>{const dist=a.map(f=>flat(f.g,f.p)),movement=flat(a.at(-1).p,a[0].p),trail=[];
  for(let i=12;i<a.length;i++){const f=a[i],p=a[i-10].p,dx=f.p[0]-p[0],dz=f.p[2]-p[2],l=Math.hypot(dx,dz);if(l>.1)trail.push(((f.g[0]-f.p[0])*dx+(f.g[2]-f.p[2])*dz)/l);}
  return {movement,min:Math.min(...dist),max:Math.max(...dist),trailing:trail.filter(x=>x<-.1).length,measured:trail.length,cameraMin:Math.min(...a.map(f=>Math.hypot(f.g[0]-f.camera[0],f.g[1]-f.camera[1],f.g[2]-f.camera[2])))};};
 try{
  const flags=new URLSearchParams({q,synccompile:'1',noenv:'1',planetary:'1',city:'xrpl',traffic:'1',citysrv:base,mode:'explore',view:'street',live:'0',noaegis:'1',noguide:'1',skybox:'0',space:'0',shot:'1',debug:'1',notrack:'1',weather:'clear',tod:'.85'});
  await page.goto(base+'/?'+flags,{waitUntil:'commit'});
  await page.waitForFunction(()=>window.__ready&&window.__cityGhost&&__cityGhost.getState().ghostVisible&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:180000});
  await frames(30);const first=await walk('w',0,-32,100),second=await walk('d',32,0,100);
  const settle=await frames(85);result.forward=metrics(first);result.turn=metrics(second);result.settle=metrics(settle);
  for(const [a,m] of [[first,result.forward],[second,result.turn]]){assert.ok(a.every(f=>f.visible&&!f.open&&f.mode==='explore'));assert.ok(m.movement>1.5,JSON.stringify(m));assert.ok(m.min>=.80&&m.max<=4.51,JSON.stringify(m));assert.ok(m.measured>10&&m.trailing/m.measured>.65,JSON.stringify(m));assert.ok(m.cameraMin>.35);}
  assert.ok(flat(settle.at(-1).g,settle.at(-1).p)<1.55);
  await page.screenshot({path:out+'/'+label+'-following.png'});
  await click('#ghostBtn');await frames(45);assert.equal(await page.evaluate(()=>__cityGhost.getState().open),true);
  await click('#ghClose');await frames(50);assert.ok(await page.evaluate(()=>!__cityGhost.getState().open&&__cityGhost.getState().ghostVisible));
  result.raw={first,second,settle};
  assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);
  console.log(label,JSON.stringify({forward:result.forward,turn:result.turn,settle:result.settle,errors,writes}));
 }catch(e){result.error=String(e);console.log('FAIL',label,JSON.stringify({error:result.error,forward:result.forward,turn:result.turn,errors,writes}));throw e;}
 finally{fs.writeFileSync(out+'/'+label+'.json',JSON.stringify(result,null,2));await ctx.close();}
}}finally{await browser.close();}
