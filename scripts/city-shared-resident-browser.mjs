// Native two-player verification. Flag on only on the isolated preview server.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const origin=process.argv[2]||'http://127.0.0.1:8382';
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const players=[];
async function open(touch){
  const c=await browser.newContext({viewport:touch?{width:390,height:844}:{width:960,height:640},hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
  await c.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),socket=>socket.close());
  await c.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  const p=await c.newPage(), frames=new Map(), errors=[];
  p.on('pageerror',err=>errors.push(err.message));
  p.on('websocket',ws=>{
    if(new URL(ws.url()).searchParams.get('mode')!=='city')return;
    ws.on('framereceived',({payload})=>{try{const m=JSON.parse(payload),r=m.residents?.find(r=>r[0]==='calloway');if(r)frames.set(r[6],r);}catch{}});
  });
  players.push({c,p,touch,frames,errors});
  await p.goto(origin+'/?'+new URLSearchParams({mode:'explore',pos:'-7.5,55.2,0',q:'low',noguide:'1',citysrv:origin}),{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>window.__cityCitizens?.ready&&Array.isArray(window.__citySharedResidents)&&window.__citySharedResidents.length===1&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:120000});
}
async function read(p){
  return p.evaluate(()=>{
    const group=window.__cityCitizens.agents.filter(a=>a.named?.id==='calloway'),a=group[0],r=window.__citySharedResidents?.[0];
    return {count:group.length,hidden:a?.hidden,revision:a?.sharedResidentRevision,slot:!!a?.slot,xyz:[a?.x,a?.y,a?.z],root:a?.slot?.root.position.toArray(),row:r,player:window.__city.P.pos.toArray(),label:window.__city.P.near?.label};
  });
}
try{
  await open(false);await open(true);
  for(const {p,c,touch} of players){
    const sample=await p.waitForFunction(()=>{
      const a=window.__cityCitizens.agents.find(a=>a.named?.id==='calloway'),r=window.__citySharedResidents?.[0];
      if(!a?.slot||!a.slot.root.visible||a.hidden||a.sharedResidentRevision!==r?.[6]||Math.hypot(a.x-r[1],a.z-r[3])>=.5)return false;
      return {row:r,revision:a.sharedResidentRevision,xyz:[a.x,a.y,a.z],root:a.slot.root.position.toArray(),count:window.__cityCitizens.agents.filter(a=>a.named?.id==='calloway').length};
    },null,{timeout:60000});
    const s=await sample.jsonValue();assert.equal(s.count,1);
    assert.equal(s.revision,s.row[6]);assert.ok(Math.hypot(s.xyz[0]-s.row[1],s.xyz[2]-s.row[3])<.5);
    assert.ok(Math.hypot(s.root[0]-s.xyz[0],s.root[2]-s.xyz[2])<.15);
    console.log(JSON.stringify({touch,...s}));
    await p.waitForFunction(()=>window.__city.P.near?.label==='Talk to Mr. Calloway',null,{timeout:60000});
    const before=(await read(p)).player;
    if(touch)await p.locator('#tUse').tap();else await p.keyboard.press('KeyE');
    const sheet=p.getByRole('dialog',{name:'Chat with a citizen'});
    await sheet.waitFor();assert.match(await sheet.innerText(),/Mr\. Calloway/);
    const after=(await read(p)).player;assert.ok(Math.hypot(before[0]-after[0],before[2]-after[2])<.15,'dialogue keeps player in place');
    if(process.env.RESIDENT_SHOTS)await p.screenshot({path:process.env.RESIDENT_SHOTS+'/'+(touch?'phone':'desktop')+'.png'});
    const close=sheet.getByRole('button',{name:'Close chat'});if(touch)await close.tap();else await close.click();
    await sheet.waitFor({state:'hidden'});
    const closed=(await read(p)).player;assert.ok(Math.hypot(before[0]-closed[0],before[2]-closed[2])<.15,'closing dialogue does not move player');
    const moved=async()=>{try{await p.waitForFunction(o=>Math.hypot(window.__city.P.pos.x-o[0],window.__city.P.pos.z-o[2])>.55,closed,{timeout:30000});}catch(e){console.log('movement diagnostic',JSON.stringify(await p.evaluate(()=>({pos:window.__city.P.pos.toArray(),lock:window.__exploreLock?.(),mode:window.__city.getMode(),chat:window.__npcChatOpen,focus:document.activeElement?.outerHTML?.slice(0,150),joy:window.__city.input?.joy,keys:window.__city.input?.keys}))));throw e;}};
    if(touch){
      const joy=await p.locator('#joy').boundingBox();assert.ok(joy);
      const x=joy.x+joy.width/2,y=joy.y+joy.height/2;
      assert.equal(await p.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,{x,y}),'joy');
      const cdp=await c.newCDPSession(p);
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
      try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-34,y}]});await moved();}
      finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
    }else{await p.keyboard.down('KeyA');try{await moved();}finally{await p.keyboard.up('KeyA');}}
  }
  const common=[...players[0].frames.keys()].filter(k=>players[1].frames.has(k));
  assert.ok(common.length>2,'two actual browsers received overlapping shared revisions');
  for(const k of common)assert.deepEqual(players[0].frames.get(k),players[1].frames.get(k));
  assert.ok(new Set(common.map(k=>players[0].frames.get(k)[1])).size>1,'shared route actually moves');
  for(const p of players)assert.deepEqual(p.errors,[]);
  console.log('Same existing Calloway, matching server room revisions: '+common.length+'; desktop and phone real dialogue, movement recovered, no duplicate or teleport.');
}finally{await browser.close();}
