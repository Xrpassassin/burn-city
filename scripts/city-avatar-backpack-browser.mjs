// Real city guest avatars and equipment visibility, via native wardrobe/gear/movement UI.
// Network isolated; local mock welcome grants only simulated jet capability, never a wallet/payment.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync} from 'node:fs';
import {chromium} from 'playwright';
const base=new URL(process.argv[2]||'http://127.0.0.1:8382').origin;
const before=process.env.BACKPACK_BEFORE_APP?readFileSync(process.env.BACKPACK_BEFORE_APP):null;
const shots=process.env.SHOTS||'';if(shots)mkdirSync(shots,{recursive:true});
const data=new Map(['/data.js','/launchpad.js'].map(p=>[p,readFileSync(new URL('../client'+p,import.meta.url))]));
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const welcome=jet=>JSON.stringify({t:'w',id:1,name:'Test guest',canChat:false,jet,room:'xrpl',msgs:[]});
try{for(const [device,width,height,mobile] of [['desktop',960,640,false],['phone',390,844,true]]){
 for(const legacy of before?[true,false]:[false]){
  const ctx=await browser.newContext({viewport:{width,height},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,serviceWorkers:'block'});
  try{
   let citySocket;
   await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();
    if(legacy&&u.pathname==='/js/app.js')return r.fulfill({status:200,contentType:'application/javascript',body:before});
    if(data.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript',body:data.get(u.pathname)});
    if(u.pathname==='/api/wardrobe')return r.fulfill({status:200,json:{signedIn:false,owned:[],selected:'human',payments:false,emotes:[]}});
    if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue()});
   await ctx.routeWebSocket('**/*',ws=>{const u=new URL(ws.url());if(u.searchParams.get('mode')==='city'){citySocket=ws;ws.send(welcome(false));}else ws.close();});
   const page=await ctx.newPage(),faults=[];page.on('pageerror',e=>faults.push(e.message));page.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))faults.push(m.text())});
   await page.goto(base+'/?'+new URLSearchParams({mode:'explore',pos:'0,52,0',q:'low',live:'0',noguide:'1',noaegis:'1',skybox:'0',space:'0',weather:'clear',tod:'.55',shot:'1',synccompile:'1',citysrv:base}),{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.__ready&&window.__cityScene==='xrpl'&&window.__burnMode()==='explore'&&window.__city.avatar.userData.defaultAvatar?.ready&&window.__city.avatar.visible&&window.__city.P.onGround&&window.__jetOK===false&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,{timeout:180000});
   const press=l=>mobile?l.tap():l.click();
   const state=()=>page.evaluate(()=>{
    const c=window.__city,a=c.avatar,legacy=(a.userData.pack||[]).filter(x=>x.visible);
    const jet=a.children.find(x=>x.name==='city-jetpack'||x.isGroup&&x.children.filter(q=>q.geometry?.type==='ConeGeometry').length===2&&x.children.some(q=>q.userData.batched===2));
    const folk=a.getObjectByName('folk-avatar');let bodyMeshes=0;if(folk)folk.traverseVisible(o=>{if(o.isSkinnedMesh)bodyMeshes++});
    const fakeMeshes=a.children.filter(o=>o.isMesh&&o.geometry?.type==='BoxGeometry'&&Math.abs((o.geometry.parameters.width??0)-.32)<1e-6&&Math.abs((o.geometry.parameters.height??0)-.46)<1e-6).length;
    return {model:a.userData.avatarSkin.model,visible:!!folk?.visible,bodyMeshes,legacy:legacy.length,fakeMeshes,jetVisible:!!jet?.visible,jetParts:jet?.children.map(o=>({type:o.geometry?.type,visible:o.visible,batched:o.userData.batched||0})),equipped:window.__jet.on,avatarPosition:a.position.toArray(),yaw:a.rotation.y,view:c.C.position.toArray()};
   });
   const checkLook=async model=>{
    await page.waitForFunction(m=>window.__city.avatar.userData.avatarSkin.model===m&&window.__city.avatar.userData.defaultAvatar.ready&&window.__city.avatar.getObjectByName('folk-avatar')?.visible,model);
    const s=await state();assert.equal(s.model,model);assert.ok(s.visible&&s.bodyMeshes>2,'real skinned folk body');assert.equal(s.legacy,legacy?2:0);assert.equal(s.fakeMeshes,legacy?1:0);assert.equal(s.jetVisible,false);assert.equal(s.equipped,false);assert.ok(s.jetParts,'real jetpack group exists');
    assert.equal(s.jetParts.filter(x=>x.type==='ConeGeometry').length,2,'two flame meshes survive');
    assert.equal(s.jetParts.filter(x=>x.batched===2||x.type==='CylinderGeometry').reduce((n,x)=>n+(x.batched||1),0),2,'both nozzle cylinders survive static batching');return s;
   };
   const male=await checkLook('human');
   if(shots)await page.screenshot({path:shots+'/'+device+'-human-'+(legacy?'before':'after')+'.png'});
   await press(page.locator('#bcMenuGear'));await press(page.locator('#gmTab-account'));await press(page.locator('#playerModel'));
   await page.getByRole('dialog',{name:'Wardrobe'}).waitFor();
   await page.getByLabel('Body style').selectOption('f');await page.getByLabel('Skin tone').selectOption('2');
   await press(page.getByRole('button',{name:'Equip free look',exact:true}));
   await page.getByRole('button',{name:'Equipped',exact:true}).waitFor();
   await press(page.getByRole('button',{name:'Close',exact:true}));
   await page.locator('#bcWardrobe').waitFor({state:'detached'});
   const female=await checkLook('human-f-2');
   if(shots)await page.screenshot({path:shots+'/'+device+'-feminine-'+(legacy?'before':'after')+'.png'});
   if(!legacy){
    assert.ok(citySocket,'local simulated welcome reached the actual city client');
    assert.equal(await page.locator('#jetBtn').isVisible(),false,'guest cannot equip actual jetpack before simulated entitlement');
    citySocket.send(welcome(true));await page.waitForFunction(()=>window.__jetOK===true);await page.locator('#jetBtn').waitFor({state:'visible'});
    // Ownership alone must not render even the real jetpack; explicit equip is required.
    assert.equal((await state()).jetVisible,false);
    await press(page.locator('#jetBtn'));await page.waitForFunction(()=>window.__jet.on&&window.__city.avatar.getObjectByName('city-jetpack')?.visible);
    const equipped=await state();assert.equal(equipped.fakeMeshes,0);assert.equal(equipped.legacy,0);assert.ok(equipped.jetParts.filter(x=>x.type==='ConeGeometry').every(x=>!x.visible),'both thrusters off on ground');
    assert.ok(equipped.jetParts.filter(x=>x.batched===2||x.type==='CylinderGeometry').every(x=>x.visible),'visible physical nozzles while equipped');
    if(shots)await page.screenshot({path:shots+'/'+device+'-actual-jet-equipped.png'});
    const groundY=await page.evaluate(()=>window.__city.P.pos.y);
    const rising=()=>page.waitForFunction(y=>window.__jet.thr&&window.__city.P.pos.y>y+.25,groundY,{timeout:20000});
    if(mobile){
     const up=await page.locator('#tUp').boundingBox();assert.ok(up);const x=up.x+up.width/2,y=up.y+up.height/2;
     const cdp=await ctx.newCDPSession(page);await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});try{await rising();}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
    }else{await page.keyboard.down('Space');try{await rising();}finally{await page.keyboard.up('Space')}}
    const thrust=await state();
    assert.ok(thrust.jetParts.filter(x=>x.type==='ConeGeometry').every(x=>x.visible),'both flame meshes visible while actually airborne');
    assert.ok(thrust.jetParts.filter(x=>x.batched===2||x.type==='CylinderGeometry').every(x=>x.visible),'physical nozzles remain visible while thrusting');
    if(shots)await page.screenshot({path:shots+'/'+device+'-actual-jet-thrust.png'});
    await press(page.locator('#jetBtn'));await page.waitForFunction(()=>!window.__jet.on&&!window.__city.avatar.getObjectByName('city-jetpack')?.visible&&window.__city.P.onGround,null,{timeout:30000});
    const start=await page.evaluate(()=>window.__city.P.pos.toArray());
    if(mobile){
     const joy=await page.locator('#joy').boundingBox();assert.ok(joy);const x=joy.x+joy.width/2,y=joy.y+joy.height/2;assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('#joy')?.id,{x,y}),'joy');
     const cdp=await ctx.newCDPSession(page);await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});try{await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-34}]});await page.waitForFunction(p=>Math.hypot(window.__city.P.pos.x-p[0],window.__city.P.pos.z-p[2])>1.25,start,{timeout:30000});}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
    }else{await page.keyboard.down('KeyW');try{await page.waitForFunction(p=>Math.hypot(window.__city.P.pos.x-p[0],window.__city.P.pos.z-p[2])>1.25,start,{timeout:30000});}finally{await page.keyboard.up('KeyW')}}
    const moved=await checkLook('human-f-2');console.log('native movement',device,{start,end:moved.avatarPosition});
   }
   assert.deepEqual(faults,[]);console.log('avatar',device,legacy?'baseline':'candidate',{male,female});
  }finally{await ctx.close()}
 }
}}finally{await browser.close()}
