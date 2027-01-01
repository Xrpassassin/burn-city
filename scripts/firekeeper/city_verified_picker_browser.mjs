// Real isolated server, session auth, ledger inventory scan, picker, presence,
// city renderer. The only simulated external system is an isolated loopback
// XRPL account_nfts response; no mainnet address, key, transfer or settlement.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {WebSocketServer} from 'ws';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,copyFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const id='0008C350CBA4A5AF2A8012786865E81067D054E55EB87419AB7EBCCB05B9542F';
const issuer='rKZmQq3gMCNmV6th3wZPhfqgZ3815vUmiV',otherId=id.slice(0,-1)+'0';
const owner='raaaaaaaaaaaaaaaaaaaaaaaaaaaaa',guest='rbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',visitor='rccccccccccccccccccccccccccccc';
const dir=mkdtempSync(join(tmpdir(),'firekeeper-verified-picker-')),out=process.env.FIREKEEPER_SHOTS;
assert.ok(out);mkdirSync(out,{recursive:true});mkdirSync(join(dir,'nft'),{recursive:true});
for(const [i,name] of [[id,'The Burned Knight'],[otherId,'Another Firekeeper']]){
 writeFileSync(join(dir,'nft',i+'.json'),JSON.stringify({schema:2,id:i,key:'fk',col:'Firekeepers',name,num:'1/1',traits:[],img:'/nftimg/'+i+'.webp',pal:{bg:'#231410',top:'#314f29',face:'#201c17',body:'#526842',acc:'#dd6424'}}));
 // Real existing gallery reference is enough for picker. No metadata network.
 copyFileSync('client/assets/pyretheum-gallery/firekeepers-9.webp',join(dir,'nft',i+'.jpg'));
}
const ledger=new WebSocketServer({host:'127.0.0.1',port:0});await once(ledger,'listening');
let holder=true;const scans=[];
ledger.on('connection',ws=>ws.on('message',raw=>{
 const m=JSON.parse(raw);const row=i=>({Issuer:issuer,NFTokenTaxon:1,NFTokenID:i,URI:'',nft_serial:1});
 let result={};
 if(m.command==='account_nfts'){scans.push({acct:m.account,holder});result={account_nfts:m.account===owner&&holder?[row(id)]:m.account===guest?[row(otherId)]:[]};}
 if(m.command==='server_info')result={info:{build_version:'2.4.0',server_state:'full',validated_ledger:{seq:200000,age:0}}};
 ws.send(JSON.stringify({id:m.id,type:'response',status:'success',result}));
}));
const env={...process.env,DATA_DIR:dir,PORT:'0',DRY_RUN:'true',BURN_JOB_IN_SERVER:'false',XRPL_NETWORK:'testnet',XRPL_WSS:'ws://127.0.0.1:1',NFT_WSS:'ws://127.0.0.1:'+ledger.address().port,ECO_NO_WS:'1',MARKET_HOLOGRAM:'0',LOGOS:'0',MEMES_CIRCLE:'0',MEMES_PROMOTE:'0',LAUNCHPAD_LIVE:'0',AMM_LOCK:'0',CITY_INFAMOUS:'1',CITY_INFAMOUS_STREETS:'1',CITY_INFAMOUS_PULSE:'1'};
const worker=spawn(process.execPath,['-e',`
 const oldFetch=globalThis.fetch;globalThis.fetch=(input,init)=>{const u=new URL(typeof input==='string'?input:input.url||input.href);return u.hostname==='127.0.0.1'?oldFetch(input,init):Promise.reject(new Error('fixture external network disabled'));};
 const Pay=require('./server/payments'),{server}=require('./server/server'),auth=require('./server/auth-sessions');
 const [owner,guest,visitor]=process.argv.slice(1);const sign=acct=>{const {sid,exp}=auth.create(acct,{trusted:true});return Pay.sign({acct,sid,exp,tr:1});};
 const ready=()=>process.send({port:server.address().port,tokens:{owner:sign(owner),guest:sign(guest),visitor:sign(visitor)}});
 if(server.listening)ready();else server.once('listening',ready);
`,owner,guest,visitor],{env,stdio:['ignore','inherit','inherit','ipc']});
const browsers=[],clients=[],records=[];let origin;
const args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows'];
const wait=120000,compat=process.env.FIREKEEPER_COMPAT==='1',handOnly=process.env.FIREKEEPER_COMPAT==='hand',rollbackOnly=process.env.FIREKEEPER_COMPAT==='rollback',inspectMode=process.env.FIREKEEPER_COMPAT?.startsWith('inspect-');
async function open(tag,touch,token,acct,pos,presentationFlag=null,spoof=false){
 const b=await chromium.launch({args});browsers.push(b);
 const c=await b.newContext({viewport:touch?{width:390,height:844}:{width:960,height:640},hasTouch:touch,isMobile:touch,deviceScaleFactor:.6,serviceWorkers:'block'});
 await c.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),s=>s.close());
 await c.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
 const armorRequests=[],selectionWrites=[];let farRequests=0,releaseFar,farGate=new Promise(r=>releaseFar=r);
 if(compat&&tag==='desktop-observer')await c.route('**/burned-knight-local-far.glb',async r=>{farRequests++;if(farRequests===1)await farGate;return r.continue();});
 if(token||spoof)await c.addInitScript(({token,acct,spoof,id})=>{if(token){localStorage.bcToken=token;localStorage.bcAcct=acct;}if(spoof)localStorage.bcNft=JSON.stringify({id,key:'fk',name:'forged',pal:{},metaVersion:2});},{token,acct,spoof,id});
 const p=await c.newPage(),receipts=[],errors=[],poses=[],responses=[];let snapshot=null;
 p.on('request',r=>{const path=new URL(r.url()).pathname;if(/\/burned-knight-local-(near|far)\.glb$/.test(path))armorRequests.push(path);if(r.method()!=='GET'&&(path==='/api/nft/select'||path.startsWith('/api/wardrobe')))selectionWrites.push(path);});
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|THREE.WebGLProgram.*error/i.test(m.text()))errors.push(m.text());});
 p.on('response',r=>{if(/^\/api\/nft\/(mine|select)$/.test(new URL(r.url()).pathname))responses.push([r.status(),new URL(r.url()).pathname]);});
 p.on('websocket',ws=>{if(new URL(ws.url()).searchParams.get('mode')!=='city')return;ws.on('framereceived',({payload})=>{try{const m=JSON.parse(payload);if(['n','w','cv'].includes(m.t))receipts.push(m);if(m.t==='s')snapshot=m;}catch{}});ws.on('framesent',({payload})=>{try{const m=JSON.parse(payload);if(m.t==='p'){poses.push(m);if(poses.length>100)poses.shift();}}catch{}});});
 const client={tag,touch,b,c,p,receipts,errors,poses,responses,armorRequests,selectionWrites,releaseFar,get farRequests(){return farRequests;},get latestSnapshot(){return snapshot;}};clients.push(client);
 const query=new URLSearchParams({mode:'explore',pos,q:'low',noguide:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',skybox:'0',space:'0',spacegame:'0',gof:'0',spacemmo:'0',citysrv:origin,traffic:'1'});if(presentationFlag!==null)query.set('firekeeper',presentationFlag);
 await p.goto(origin+'/?'+query,{waitUntil:'domcontentloaded',timeout:wait});
 assert.equal(new URL(p.url()).searchParams.get('firekeeper'),presentationFlag,'actual entry URL retains intended flag (null means ordinary)');
 await p.waitForFunction(()=>window.__ready&&window.__city?.avatar&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:wait});
 const deadline=Date.now()+wait;while(Date.now()<deadline&&!receipts.some(r=>r.t==='w'))await new Promise(r=>setTimeout(r,200));assert.ok(receipts.some(r=>r.t==='w'),'actual city welcome '+tag+' '+JSON.stringify(errors));return client;
}
const press=(c,l)=>c.touch?l.tap():l.click();
async function picker(c){
 await c.p.keyboard.press('Digit1');
 await c.p.waitForFunction(()=>window.__city.getMode()==='orbit');
 await press(c,c.p.getByRole('button',{name:'City chat'}));
 await c.p.locator('.cnft').waitFor({state:'visible',timeout:wait});
 await press(c,c.p.locator('.cnft'));await c.p.getByRole('dialog',{name:'Choose your NFT character'}).waitFor();
}
const modelState=(arg)=>{const q=window.__city,root=arg?.peer?window.__peers.get(arg.peer)?.nc:q.avatar.userData.nftCharacter;if(!root)return null;
 const visual=root.getObjectByName('firekeeper-burned-knight-visual');
 const mesh=visual?.getObjectByProperty('isSkinnedMesh',true);
 if(mesh&&mesh.userData.firekeeperTestDraws===undefined){mesh.userData.firekeeperTestDraws=0;const prev=mesh.onAfterRender;mesh.onAfterRender=function(...a){prev?.apply(this,a);mesh.userData.firekeeperTestDraws++;};}
 return {representation:root.userData.representation,nftId:root.userData.nftId,ready:root.userData.defaultAvatar.ready,lod:root.userData.defaultAvatar.lod,
  effect:root.userData.defaultAvatar.effect,weights:root.userData.defaultAvatar.weights,visible:root.visible,avatarVisible:q.avatar.visible,
  triangles:mesh?.geometry.index.count/3||0,draws:mesh?.userData.firekeeperTestDraws||0,modelVisible:visual?.visible,
  actualHand:mesh?.skeleton.bones.find(x=>x.name.replace(/[._]/g,'')==='handL')?.getWorldPosition(q.P.pos.clone()).toArray(),
  handLocal:visual&&mesh?visual.worldToLocal(mesh.skeleton.bones.find(x=>x.name.replace(/[._]/g,'')==='handL').getWorldPosition(q.P.pos.clone())).toArray():null,
  position:q.P.pos.toArray(),specialMount:!!root.userData.firekeeperTick};};
async function state(c,peer){return c.p.evaluate(modelState,{peer});}
async function until(c,peer,condition){
 const deadline=Date.now()+wait;let last;while(Date.now()<deadline){last=await state(c,peer);if(condition(last))return last;await new Promise(r=>setTimeout(r,150));}throw Error(c.tag+' state timeout: '+JSON.stringify(last));
}
async function settingsPick(c,name,{absentKnight=false}={}){
 const before=await c.p.evaluate(()=>({p:window.__city.P.pos.toArray(),mode:window.__city.getMode()}));
 assert.equal(before.mode,'explore');
 await press(c,c.p.locator('#bcMenuGear'));await press(c,c.p.getByRole('tab',{name:'Account',exact:true}));
 const entry=c.p.locator('#nftAvatarOpen');await entry.scrollIntoViewIfNeeded();await press(c,entry);
 const dialog=c.p.getByRole('dialog',{name:'Choose your NFT character'});await dialog.waitFor({state:'visible',timeout:wait});
 const layout=await c.p.evaluate(()=>{const w=document.querySelector('#nftPick .np'),r=w.getBoundingClientRect();return {lock:!!window.__exploreLock?.(),x:r.x,y:r.y,right:r.right,bottom:r.bottom,w:innerWidth,h:innerHeight};});
 assert.ok(layout.lock&&layout.x>=0&&layout.y>=0&&layout.right<=layout.w+1&&layout.bottom<=layout.h+1,'picker onscreen and owns movement lock');
 await c.p.screenshot({path:out+'/picker-'+c.tag+'.png'});
 if(absentKnight){await dialog.locator('.grid').getByText(/No RACC|Another Firekeeper/).waitFor({state:'visible',timeout:wait});assert.equal(await dialog.locator('.c').filter({hasText:'The Burned Knight'}).count(),0,'no exact armored choice in actual inventory');}
 const button=name===null?dialog.getByRole('button',{name:'Use default character'}):dialog.locator('.c').filter({hasText:name});await button.waitFor({state:'visible',timeout:wait});
 await press(c,button);
 if(name)await dialog.locator('.c.on').filter({hasText:name}).waitFor({state:'visible',timeout:wait});
 await press(c,dialog.getByRole('button',{name:'Close'}));await c.p.waitForFunction(()=>!document.querySelector('#nftPick')&&!window.__exploreLock?.());
 const after=await c.p.evaluate(()=>({p:window.__city.P.pos.toArray(),mode:window.__city.getMode()}));
 assert.equal(after.mode,before.mode);assert.ok(Math.hypot(...after.p.map((x,i)=>x-before.p[i]))<.05,'same world position while selecting in settings');
 return {before,after,layout};
}
async function compatibility(meta){
 const a=await open('phone-owner',true,meta.tokens.owner,owner,'72,5.85,0');
 const picker=await settingsPick(a,'The Burned Knight');
 const selfId=a.receipts.filter(r=>r.t==='w').at(-1).id;
 const local=await until(a,null,x=>x?.representation==='burned-knight-verified'&&x.triangles===9992&&x.draws>0&&x.effect?.enabled);
 console.log('phone settings actual exact owner',local,picker);
 await a.p.screenshot({path:out+'/settings-phone-owner.png'});
 const o=await open('desktop-observer',false,meta.tokens.guest,guest,'40,5.85,-1.57079632679',null,true);
 const peer=await until(o,selfId,x=>x?.representation==='burned-knight-verified'&&x.triangles===9992&&x.draws>0&&x.effect?.enabled);
 const sibling=await settingsPick(o,'Another Firekeeper',{absentKnight:true});
 const legacy=await until(o,null,x=>x?.representation==='collection-placeholder'&&x.nftId===otherId);
 assert.equal(legacy.specialMount,false,'other Firekeeper remains existing generic avatar');
 console.log('desktop settings actual sibling',sibling,legacy.representation);
 await o.p.screenshot({path:out+'/settings-desktop-peer.png'});
 // Canonical curb-1 at x72,z3.85, approached via ordinary original city
 // spawn/query. No debug teleport, no fake lease/socket event.
 await a.p.bringToFront();
 await a.p.waitForFunction(()=>window.__traffic?.loaners?.label?.startsWith('Take ')&&document.getElementById('prompt').textContent.includes('Take '),null,{timeout:wait});
 const approachDeadline=Date.now()+wait;while(Date.now()<approachDeadline&&!o.latestSnapshot?.p?.some(r=>r[0]===selfId&&r[9]==='w'&&Math.abs(r[3]-72)<1.7&&r[5]-3.85>1.02&&r[5]-3.85<3.25))await new Promise(r=>setTimeout(r,150));
 assert.ok(o.latestSnapshot?.p?.some(r=>r[0]===selfId&&r[9]==='w'&&Math.abs(r[3]-72)<1.7&&r[5]-3.85>1.02&&r[5]-3.85<3.25),'actual observer saw fresh canonical walking approach');
 const use=a.p.locator('#tUse');await press(a,use);
 await a.p.waitForFunction(()=>document.getElementById('prompt').textContent.includes('Confirm take'),null,{timeout:wait});
 assert.equal(await a.p.evaluate(()=>window.__cityWanted.active),false);
 await press(a,use);
 await a.p.waitForFunction(()=>window.__traffic?.loaners?.label?.startsWith('Exit ')&&window.__cityWanted.active&&!window.__city.avatar.visible&&window.__city.S.children.filter(x=>x.name.startsWith('Firekeeper')).length===0,null,{timeout:wait});
 const seated=await a.p.evaluate(()=>({vehicle:window.__traffic.loaners.label,visible:window.__city.avatar.visible,effectObjects:window.__city.S.children.filter(x=>x.name.startsWith('Firekeeper')).length,active:window.__cityWanted.active}));
 console.log('existing seat hides special/effect',seated);
 await a.p.screenshot({path:out+'/seat-phone-fallback.png'});
 await press(a,use);await a.p.waitForFunction(()=>!window.__traffic.loaners.active&&window.__city.avatar.visible,null,{timeout:wait});
 const exited=await until(a,null,x=>x?.representation==='burned-knight-verified'&&x.avatarVisible&&x.effect?.enabled&&x.draws>0);
 await press(a,a.p.getByRole('button',{name:'Stand down',exact:true}));await a.p.waitForFunction(()=>!window.__cityWanted.active,null,{timeout:wait});
 console.log('real seat exit restored special',exited.actualHand);
 // Move observer backward along city street. Camera stays looking at
 // the owner; delayed authentic far GLB response cannot overwrite a
 // newer near request. Owner remains stationary outside PvP.
 const dist=()=>o.p.evaluate(i=>{const p=window.__peers.get(i);return p?window.__city.C.position.distanceTo(p.g.position):null;},selfId);
 const move=async(key,target)=>{await o.p.bringToFront();await o.p.keyboard.down('Shift');await o.p.keyboard.down(key);try{const deadline=Date.now()+wait;let d;while(Date.now()<deadline){d=await dist();if(target(d))return d;await new Promise(r=>setTimeout(r,150));}throw Error('real movement distance timeout '+d);}finally{await o.p.keyboard.up(key);await o.p.keyboard.up('Shift');}};
 const away=await move('s',d=>d>43&&d<110);
 const gateDeadline=Date.now()+15000;while(!o.farRequests&&Date.now()<gateDeadline)await new Promise(r=>setTimeout(r,100));
 assert.ok(o.farRequests>0,'actual renderer requested far GLB');
 const back=await move('w',d=>d<34);const beforeRelease=await until(o,selfId,x=>x?.lod==='near'&&x.triangles===9992&&x.effect?.enabled);
 o.releaseFar();await new Promise(r=>setTimeout(r,1000));
 const afterRelease=await state(o,selfId);assert.equal(afterRelease.lod,'near');assert.equal(afterRelease.triangles,9992);assert.ok(afterRelease.effect?.enabled,'stale delayed far result did not replace near');
 const awaySecond=await move('s',d=>d>43&&d<110);
 const far=await until(o,selfId,x=>x?.lod==='far'&&x.triangles===3826&&x.draws>0&&!x.effect);
 await o.p.screenshot({path:out+'/peer-far-native.png'});
 const backSecond=await move('w',d=>d<34);
 const restored=await until(o,selfId,x=>x?.lod==='near'&&x.triangles===9992&&x.draws>0&&x.effect?.enabled);
 await o.p.screenshot({path:out+'/peer-near-restored.png'});
 await a.c.close();
 await o.p.waitForFunction(i=>!window.__peers.get(i)&&window.__city.S.children.filter(x=>x.name.startsWith('Firekeeper')).length===0,selfId,{timeout:wait});
 assert.deepEqual(a.errors,[]);assert.deepEqual(o.errors,[]);
 const result={picker,sibling,local,peer,legacy,seated,exited,away,back,beforeRelease,afterRelease,awaySecond,far,backSecond,restored,disconnectClean:true,errors:a.errors.concat(o.errors)};
 writeFileSync(out+'/compatibility-result.json',JSON.stringify(result,null,2));console.log(JSON.stringify({picker,sibling,seated,away,back,awaySecond,backSecond,farTriangles:far.triangles,disconnectClean:true}));
}
async function rollbackCompatibility(meta){
 // Independent browser groups share one real server and one loopback IP.
 // The production limiter counts a rolling 30 requests per 60 seconds,
 // including startup APIs unrelated to NFT ownership. Once all browsers
 // in a group close, let that window expire before admitting the next
 // group. Preserve server state, sessions, actual requests and every
 // rollback assertion; the owner/observer pair remains simultaneous.
 const coolDown=()=>new Promise(resolve=>setTimeout(resolve,61000));
 // Isolated nonholder and different-token holders must never download the
 // approved model. Do not keep an eligible player present in these rooms.
 const noHolder=await open('no-holder-desktop',false,meta.tokens.visitor,visitor,'104,5,0',null,true);
 await settingsPick(noHolder,null,{absentKnight:true});
 assert.equal(await state(noHolder,null),null);
 assert.deepEqual(noHolder.armorRequests,[]);
 await noHolder.b.close();
 await coolDown();
 const sibling=await open('sibling-phone',true,meta.tokens.guest,guest,'104,5,0');
 await settingsPick(sibling,'Another Firekeeper',{absentKnight:true});
 const siblingNormal=await until(sibling,null,x=>x?.nftId===otherId&&x.representation==='collection-placeholder'&&x.ready);
 assert.equal(siblingNormal.specialMount,false);assert.equal(siblingNormal.triangles,0);
 assert.deepEqual(sibling.armorRequests,[]);
 // Real reload with explicit rollback; token/server selection stays intact.
 const rollback=async c=>{const u=new URL(c.p.url());u.searchParams.set('firekeeper','0');await c.p.goto(u.href,{waitUntil:'domcontentloaded',timeout:wait});await c.p.waitForFunction(()=>window.__ready&&window.__city?.avatar&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:wait});assert.equal(new URL(c.p.url()).searchParams.get('firekeeper'),'0');};
 await rollback(sibling);
 const siblingOff=await until(sibling,null,x=>x?.nftId===otherId&&x.representation==='collection-placeholder'&&x.ready);
 assert.equal(siblingOff.specialMount,false);assert.equal(siblingOff.triangles,0);assert.deepEqual(sibling.armorRequests,[]);
 await sibling.b.close();
 await coolDown();
 const a=await open('holder-rollback-desktop',false,meta.tokens.owner,owner,'104,5,0','0');
 const picker=await settingsPick(a,'The Burned Knight');
 const selfId=a.receipts.filter(r=>r.t==='w').at(-1).id;
 const legacy=await until(a,null,x=>x?.nftId===id&&x.representation==='collection-placeholder'&&x.ready);
 const deadline=Date.now()+wait;while(Date.now()<deadline&&!a.receipts.some(r=>r.t==='n'&&r.m?.[selfId]?.id===id))await new Promise(r=>setTimeout(r,150));
 assert.ok(a.receipts.some(r=>r.t==='n'&&r.m?.[selfId]?.id===id),'explicit off keeps real exact holder selection');
 assert.equal(legacy.specialMount,false);assert.equal(legacy.triangles,0);assert.deepEqual(a.armorRequests,[]);
 await a.p.screenshot({path:out+'/holder-rollback-desktop.png'});
 const o=await open('observer-rollback-phone',true,meta.tokens.visitor,visitor,'104,2.3,3.14159265','0');
 const peer=await until(o,selfId,x=>x?.nftId===id&&x.representation==='collection-placeholder'&&x.ready);
 assert.equal(peer.specialMount,false);assert.equal(await state(o,null),null);
 assert.deepEqual(o.armorRequests,[]);await o.p.screenshot({path:out+'/peer-rollback-phone.png'});
 await o.b.close();await a.b.close();
 await coolDown();
 const phone=await open('holder-rollback-phone',true,meta.tokens.owner,owner,'104,5,0','0');
 const phoneLegacy=await until(phone,null,x=>x?.nftId===id&&x.representation==='collection-placeholder'&&x.ready);
 assert.equal(phoneLegacy.specialMount,false);assert.equal(phoneLegacy.triangles,0);assert.deepEqual(phone.armorRequests,[]);
 await phone.p.screenshot({path:out+'/holder-rollback-phone.png'});
 for(const c of clients)assert.deepEqual(c.errors,[]);
 const result={siblingNormal,siblingOff,picker,legacy,peer,phoneLegacy,requestCounts:clients.map(c=>[c.tag,c.armorRequests.length]),errors:clients.flatMap(c=>c.errors)};
 writeFileSync(out+'/rollback-result.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}
async function inspectCompatibility(meta){
 const touch=process.env.FIREKEEPER_COMPAT==='inspect-phone';
 const a=await open('inspect-holder',touch,meta.tokens.owner,owner,'104,5,0');
 await settingsPick(a,'The Burned Knight');
 await until(a,null,q=>q?.representation==='burned-knight-verified'&&q.triangles===9992&&q.draws>0&&q.effect?.enabled);
 const selected=await a.p.evaluate(()=>JSON.parse(localStorage.bcNft).id);
 const originalPosition=await a.p.evaluate(()=>window.__city.P.pos.toArray());
 const initialWrites=a.selectionWrites.length,initialRequests=a.armorRequests.length;
 assert.equal(selected,id);assert.ok(initialRequests>=1);
 const dialog=c=>c.p.getByRole('dialog',{name:'Wardrobe'});
 const inspectButton=c=>dialog(c).getByRole('button',{name:'Inspect selected Firekeeper',exact:true});
 const openWardrobe=async c=>{
  await press(c,c.p.locator('#bcMenuGear'));await press(c,c.p.getByRole('tab',{name:'Account',exact:true}));
  await press(c,c.p.getByRole('button',{name:'Wardrobe',exact:true}));await dialog(c).waitFor();
  await c.p.waitForFunction(()=>{const d=document.querySelector('#bcWardrobe'),v=d?.querySelector('canvas');return v&&!v.hidden&&v.dataset.previewModel&&v.dataset.previewModel!=='burned-knight-inspection';},null,{timeout:wait});
 };
 const closeWardrobe=async c=>{
  await press(c,dialog(c).getByRole('button',{name:'Close',exact:true}));await c.p.waitForFunction(()=>!document.querySelector('#bcWardrobe')&&!window.__exploreLock?.(),null,{timeout:wait});
 };
 const measure=async(c,expectInspection)=>{
  const v=dialog(c).locator('canvas');
  await c.p.waitForFunction(expected=>{const t=document.querySelector('#bcWardrobe canvas');return t&&!t.hidden&&(t.dataset.previewModel==='burned-knight-inspection')===expected;},expectInspection,{timeout:wait});
  const sample=await v.evaluate(t=>{
   const px=t.getContext('2d').getImageData(0,0,t.width,t.height).data;
   let hash=2166136261,opaque=0;const colors=new Set();
   for(let i=0;i<px.length;i+=4){for(let k=0;k<3;k++)hash=Math.imul(hash^px[i+k],16777619);if(px[i+3]>0)opaque++;if(i%24===0)colors.add(px[i]+','+px[i+1]+','+px[i+2]);}
   return {hash,colors:colors.size,opaque,w:t.width,h:t.height,angle:Number(t.dataset.angle),view:t.dataset.view,triangles:Number(t.dataset.previewTriangles)||0};
  });
  assert.ok(sample.colors>40&&sample.opaque>sample.w*sample.h*.95&&Math.max(sample.w,sample.h)<=385,'actual bounded canvas render');
  assert.equal(sample.triangles,expectInspection?9992:0);
  return sample;
 };
 await openWardrobe(a);const ordinary=await measure(a,false);
 assert.equal(a.armorRequests.length,initialRequests,'no armor request until explicit inspect (already loaded in world)');
 assert.ok(await a.p.evaluate(()=>window.__exploreLock?.()));
 await inspectButton(a).waitFor({state:'visible'});
 const layout=await a.p.evaluate(()=>{
  const d=document.querySelector('#bcWardrobe'),s=d.querySelector('.wardrobe-stage').getBoundingClientRect(),b=d.querySelector('.wardrobe-nft-inspect').getBoundingClientRect(),r=d.querySelector('.wardrobe-controls').getBoundingClientRect();
  return {stage:[s.x,s.y,s.right,s.bottom],button:[b.x,b.y,b.right,b.bottom],panel:[r.x,r.y,r.right,r.bottom],w:innerWidth,h:innerHeight};
 });
 assert.ok(layout.stage[0]>=0&&layout.stage[1]>=0&&layout.stage[2]<=layout.w+1&&layout.stage[3]<=layout.h+1);
 assert.ok(layout.button[3]-layout.button[1]>=43&&layout.button[0]>=layout.panel[0]&&layout.button[1]>=layout.panel[1]&&layout.button[2]<=layout.panel[2]+1,'tap target fully in controls');
 await press(a,inspectButton(a));const full=await measure(a,true);
 assert.equal(full.view,'full');assert.equal(full.angle,0);assert.notEqual(full.hash,ordinary.hash);
 await a.p.screenshot({path:out+'/inspection-full.png'});
 await press(a,dialog(a).getByRole('button',{name:'Face view',exact:true}));
 await a.p.waitForFunction(()=>document.querySelector('#bcWardrobe canvas').dataset.view==='face');
 const face=await measure(a,true);assert.notEqual(face.hash,full.hash);
 await a.p.screenshot({path:out+'/inspection-face.png'});
 await press(a,dialog(a).getByRole('button',{name:'Rotate character right'}));
 await a.p.waitForFunction(()=>Number(document.querySelector('#bcWardrobe canvas').dataset.angle)>.4);
 const rotated=await measure(a,true);assert.notEqual(rotated.hash,face.hash);
 const rect=await dialog(a).locator('.wardrobe-stage').boundingBox(),x=rect.x+rect.width*.55,y=rect.y+rect.height*.55;
 if(touch){
  const touchEvent=await a.c.newCDPSession(a.p);await touchEvent.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
  try{await touchEvent.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-40,y}]});}
  finally{await touchEvent.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await touchEvent.detach();}
 }else{await a.p.mouse.move(x,y);await a.p.mouse.down();try{await a.p.mouse.move(x-40,y,{steps:4});}finally{await a.p.mouse.up();}}
 await a.p.waitForFunction(angle=>Math.abs(Number(document.querySelector('#bcWardrobe canvas').dataset.angle)-angle)>.2,rotated.angle);
 const dragged=await measure(a,true);assert.notEqual(dragged.hash,rotated.hash);
 await a.p.screenshot({path:out+'/inspection-rotated.png'});
 // Existing bounded one-shot render: no perpetual canvas readback while idle.
 const idleDraws=await a.p.evaluate(async()=>{
  const canvas=document.querySelector('#bcWardrobe canvas'),context=canvas.getContext('2d');
  await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  const old=context.putImageData;let count=0;context.putImageData=function(...x){count++;return old.apply(this,x);};
  await new Promise(r=>setTimeout(r,750));context.putImageData=old;return count;
 });
 assert.equal(idleDraws,0,'inspection stage must not continuously read back pixels');
 assert.equal(a.armorRequests.length,initialRequests,'inspection reuses existing cached near asset, no repeat GLB request');
 await closeWardrobe(a);
 assert.equal((await state(a,null)).nftId,id);assert.equal(a.selectionWrites.length,initialWrites);
 const after=await a.p.evaluate(()=>window.__city.P.pos.toArray());assert.ok(Math.hypot(...after.map((n,i)=>n-originalPosition[i]))<.05);
 await openWardrobe(a);await measure(a,false);await press(a,inspectButton(a));await measure(a,true);
 holder=false;
 const revoked=await a.p.evaluate(async()=>{const r=await fetch('/api/nft/mine',{headers:{authorization:'Bearer '+localStorage.bcToken}});return r.json();});
 assert.equal(revoked.selected,null);
 await a.p.waitForFunction(()=>window.__canInspectBurnedKnight?.()===false&&!window.__city.avatar.userData.nftCharacter,null,{timeout:wait});
 await inspectButton(a).waitFor({state:'hidden',timeout:wait});const fallback=await measure(a,false);
 assert.equal(a.armorRequests.length,initialRequests);assert.equal(a.selectionWrites.length,initialWrites);
 await a.p.screenshot({path:out+'/inspection-revoked.png'});
 await closeWardrobe(a);assert.deepEqual(a.errors,[]);await a.b.close();
 // Independent desktop sibling and explicit rollback negatives; no eligible
 // peer or local rig is still present. These are actual settings screens.
 const negatives=[];
 if(!touch){
  const s=await open('inspect-sibling',false,meta.tokens.guest,guest,'104,5,0',null,true);
  await settingsPick(s,'Another Firekeeper',{absentKnight:true});
  await until(s,null,q=>q?.nftId===otherId&&q.representation==='collection-placeholder'&&q.ready);
  await openWardrobe(s);assert.equal(await inspectButton(s).count(),0);await measure(s,false);assert.deepEqual(s.armorRequests,[]);await closeWardrobe(s);await s.b.close();negatives.push('sibling');
  holder=true;
  const off=await open('inspect-explicit-rollback',false,meta.tokens.owner,owner,'104,5,0','0');
  await settingsPick(off,'The Burned Knight');await until(off,null,q=>q?.nftId===id&&q.representation==='collection-placeholder'&&q.ready);
  await openWardrobe(off);assert.equal(await inspectButton(off).count(),0);await measure(off,false);assert.deepEqual(off.armorRequests,[]);await closeWardrobe(off);await off.b.close();negatives.push('rollback');
  for(const c of clients)assert.deepEqual(c.errors,[]);
 }
 const result={touch,ordinary,full,face,rotated,dragged,idleDraws,initialRequests,initialWrites,layout,after,fallback,negatives,errors:a.errors};
 writeFileSync(out+'/inspection-result.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}
async function handCompatibility(meta){
 const a=await open('phone-hand-owner',true,meta.tokens.owner,owner,'2.8,55.8,-0.82');
 const picker=await settingsPick(a,'The Burned Knight');
 const local=await until(a,null,x=>x?.representation==='burned-knight-verified'&&x.triangles===9992&&x.draws>0&&x.effect?.enabled);
 await press(a,a.p.locator('#bcMenuGear'));await press(a,a.p.getByRole('tab',{name:'Destinations',exact:true}));
 const entry=a.p.locator('[data-city-action="infamous"]');await entry.scrollIntoViewIfNeeded();await press(a,entry);
 await a.p.getByRole('dialog',{name:'Start INFAMOUS'}).waitFor();await press(a,a.p.getByRole('button',{name:'Become INFAMOUS',exact:true}));
 await a.p.waitForFunction(()=>window.__cityWanted.active,null,{timeout:wait});
 // Native practice Attack with no rival target: observe actual rendered
 // right hand/upperarm on special rig. No new hit or damage semantics.
 await a.p.evaluate(()=>{const r=window.__city.avatar.userData.nftCharacter.getObjectByName('firekeeper-burned-knight-visual'),m=r.getObjectByProperty('isSkinnedMesh',true),arm=m.skeleton.bones.find(b=>b.name.replace(/[._]/g,'')==='upperarmR'),wrist=m.skeleton.bones.find(b=>b.name.replace(/[._]/g,'')==='handR');window.__firekeeperAttackSamples=[];const before=m.onAfterRender; m.onAfterRender=function(...args){before?.apply(this,args);window.__firekeeperAttackSamples.push({kind:window.__cityWanted.combat.state().kind,q:arm.quaternion.toArray(),hand:r.worldToLocal(wrist.getWorldPosition(window.__city.P.pos.clone())).toArray()});if(window.__firekeeperAttackSamples.length>150)window.__firekeeperAttackSamples.shift();};});
 await a.p.waitForFunction(()=>window.__firekeeperAttackSamples.length>1);
 const attack=a.p.getByRole('button',{name:'Attack',exact:true});
 await attack.evaluate(b=>{window.__firekeeperAttackInput=[];b.addEventListener('pointerdown',e=>window.__firekeeperAttackInput.push({trusted:e.isTrusted,disabled:b.disabled,kind:window.__cityWanted.combat.state().kind}));});
 for(let i=0;i<3;i++){
   await press(a,attack);await new Promise(r=>setTimeout(r,700));
   if(await a.p.evaluate(()=>window.__firekeeperAttackSamples.some(x=>x.kind==='melee')))break;
 }
 const attackInput=await a.p.evaluate(()=>window.__firekeeperAttackInput);
 console.log('actual attack input',attackInput);
 assert.ok(attackInput.some(x=>x.trusted&&!x.disabled&&x.kind==='melee'),'actual practice attack input began');
 await a.p.waitForFunction(()=>window.__firekeeperAttackSamples.some(x=>x.kind==='melee'),null,{timeout:15000});
 const attacks=await a.p.evaluate(()=>window.__firekeeperAttackSamples.slice());
 const idle=attacks.find(x=>!x.kind),swing=attacks.find(x=>x.kind==='melee'&&Math.hypot(...x.q.map((v,i)=>v-idle.q[i]))>.04);
 assert.ok(idle&&swing,'actual rendered special right upperarm changes under existing practice attack');
 await a.p.screenshot({path:out+'/attack-phone-hand.png'});

 await press(a,a.p.getByRole('button',{name:'Stand down',exact:true}));await a.p.waitForFunction(()=>!window.__cityWanted.active,null,{timeout:wait});
 assert.deepEqual(a.errors,[]);const result={picker,local,idle,swing,attackInput,errors:a.errors};
 writeFileSync(out+'/hand-result.json',JSON.stringify(result,null,2));console.log(JSON.stringify({picker,hand:swing.hand,attackInput}));
}
try {
 const meta=await Promise.race([once(worker,'message').then(([m])=>m),new Promise((_,rej)=>setTimeout(()=>rej(Error('server timeout')),25000))]);
 origin='http://127.0.0.1:'+meta.port;
 // Only actual local game/ledger traffic; this test must not run unrelated
 // scheduled remote token-logo or market enrichment across long playtests.
 const logos=await (await fetch(origin+'/api/logos')).json();
 const chart=await fetch(origin+'/api/market-hologram?city=xrpl');
 assert.equal(logos.enabled,false);assert.equal(chart.status,404);
 console.log('local background enrichment disabled',logos.enabled,chart.status);
 if(compat){await compatibility(meta);}else if(handOnly){await handCompatibility(meta);}else if(rollbackOnly){await rollbackCompatibility(meta);}else if(inspectMode){await inspectCompatibility(meta);}else{
 console.log('fixture ready');const a=await open('owner',false,meta.tokens.owner,owner,'104,5,0');
 console.log('owner ready',a.receipts.map(x=>x.t),a.responses);await a.p.bringToFront();await picker(a);console.log('picker open');
 const button=a.p.locator('#nftPick .c').filter({hasText:'The Burned Knight'});await button.waitFor({state:'visible',timeout:wait});await press(a,button);await a.p.locator('#nftPick .c.on').filter({hasText:'The Burned Knight'}).waitFor({state:'visible',timeout:wait});
 await press(a,a.p.getByRole('dialog',{name:'Choose your NFT character'}).getByRole('button',{name:'Close'}));
 const originalSelf=a.receipts.find(r=>r.t==='w')?.id;assert.ok(originalSelf);
 const initialDeadline=Date.now()+wait;while(Date.now()<initialDeadline&&!a.receipts.some(r=>r.t==='n'&&r.m?.[originalSelf]?.id===id))await new Promise(r=>setTimeout(r,200));
 assert.ok(a.receipts.some(r=>r.t==='n'&&r.m?.[originalSelf]?.id===id),'server accepted actual selected NFT from picker');
 // Ordinary reload of the original Explore URL: server selection persists,
 // new socket must receive its own verified self receipt before special mount.
 const beforeWelcomes=a.receipts.filter(r=>r.t==='w').length;
 await a.p.reload({waitUntil:'domcontentloaded',timeout:wait});
 await a.p.waitForFunction(()=>window.__ready&&window.__city?.avatar&&window.__city.getMode()==='explore'&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:wait});
 const deadlineWelcome=Date.now()+wait;while(Date.now()<deadlineWelcome&&a.receipts.filter(r=>r.t==='w').length<=beforeWelcomes)await new Promise(r=>setTimeout(r,200));
 const selfId=a.receipts.filter(r=>r.t==='w').at(-1)?.id;assert.ok(selfId&&a.receipts.filter(r=>r.t==='w').length>beforeWelcomes,'actual new authenticated city welcome');
 console.log('selected real picker');const first=await until(a,null,x=>x?.representation==='burned-knight-verified'&&x.triangles===9992&&x.draws>0&&x.effect?.enabled);
 assert.equal(first.nftId,id);assert.ok(first.effect?.enabled);
 await a.p.mouse.move(480,320);await a.p.mouse.wheel(0,-600);await new Promise(r=>setTimeout(r,500));await a.p.screenshot({path:out+'/owner-native.png'});
 // Existing first-person toggle is unchanged: world body/effects disappear,
 // then the same approved look returns without another selection.
 await a.p.keyboard.press('v');await a.p.waitForFunction(()=>window.__city.P.fp&&!window.__city.avatar.visible&&window.__city.S.children.filter(x=>x.name.startsWith('Firekeeper')).length===0,null,{timeout:wait});
 const fpHidden=await a.p.evaluate(()=>({fp:window.__city.P.fp,visible:window.__city.avatar.visible,effectObjects:window.__city.S.children.filter(x=>x.name.startsWith('Firekeeper')).length}));
 await a.p.keyboard.press('v');const fpRestored=await until(a,null,x=>x?.representation==='burned-knight-verified'&&x.avatarVisible&&x.effect?.enabled&&x.draws>first.draws);
 const o=await open('phone-peer',true,meta.tokens.guest,guest,'104,2.3,3.14159265',null,true);console.log('peer ready',o.receipts.map(x=>x.t),o.responses);
 console.log('actual owner render',first);const peer=await until(o,selfId,x=>x?.representation==='burned-knight-verified'&&x.triangles===9992&&x.draws>0&&x.effect?.enabled);
 console.log('actual peer render',peer);assert.ok(peer.effect?.enabled);assert.ok(o.receipts.some(r=>r.t==='n'&&r.m?.[selfId]?.id===id));
 assert.equal(await state(o,null),null,'forged cached exact look cannot mount without server receipt');
 const denied=await o.p.evaluate(async id=>{const r=await fetch('/api/nft/select',{method:'POST',headers:{authorization:'Bearer '+localStorage.bcToken,'content-type':'application/json'},body:JSON.stringify({id})});return r.json();},id);
 assert.equal(denied.error,'not_owner');
 await o.p.screenshot({path:out+'/peer-phone-native.png'});
 const idle=await state(a,null);await a.p.bringToFront();await a.p.keyboard.down('w');
 const walking=await until(a,null,x=>x?.weights&&(x.weights.Walk+x.weights.Run+x.weights.Sprint)>.2&&x.effect?.enabled);
 await a.p.screenshot({path:out+'/owner-walk-native.png'});await a.p.screenshot({path:out+'/owner-walk-next-native.png'});await a.p.keyboard.down('Shift');const running=await until(a,null,x=>x?.weights&&(x.weights.Run+x.weights.Sprint)>.2);
 await a.p.screenshot({path:out+'/owner-run-native.png'});await a.p.keyboard.up('w');await a.p.keyboard.up('Shift');
 assert.ok(Array.isArray(idle.handLocal)&&Array.isArray(walking.handLocal)&&Math.hypot(...walking.handLocal.map((v,i)=>v-idle.handLocal[i]))>.005,'actual local-space hand movement, not translation');
 await a.p.screenshot({path:out+'/owner-motion-native.png'});
 // Actual server ledger scan fails ownership; refresh real REST, then existing
 // server broadcasts revoke on its ordinary selection refresh, no test packet.
 holder=false;
 const revoked=await a.p.evaluate(async()=>{const r=await fetch('/api/nft/mine',{headers:{authorization:'Bearer '+localStorage.bcToken}});return r.json();});
 assert.equal(revoked.selected,null);assert.equal(revoked.nfts.length,0);
 // City broadcasts ownership re-verification on its existing periodic path.
 const deadline=Date.now()+wait;while(Date.now()<deadline&&!o.receipts.some(r=>r.t==='n'&&Object.prototype.hasOwnProperty.call(r.m||{},selfId)&&r.m[selfId]===null))await new Promise(r=>setTimeout(r,250));
 assert.ok(o.receipts.some(r=>r.t==='n'&&Object.prototype.hasOwnProperty.call(r.m||{},selfId)&&r.m[selfId]===null),'real server revoke receipt');
 await a.p.waitForFunction(()=>!window.__city.avatar.userData.nftCharacter,null,{timeout:wait});
 await o.p.waitForFunction(i=>!window.__peers.get(i)?.nc,selfId,{timeout:wait});
 assert.equal(await a.p.evaluate(()=>window.__city.S.children.filter(x=>x.name.startsWith('Firekeeper')).length),0);
 assert.equal(await o.p.evaluate(()=>window.__city.S.children.filter(x=>x.name.startsWith('Firekeeper')).length),0);
 assert.ok(scans.some(s=>s.acct===owner&&s.holder)&&scans.some(s=>s.acct===owner&&!s.holder));
 assert.deepEqual(a.errors,[]);assert.deepEqual(o.errors,[]);
 records.push({first,fpHidden,fpRestored,peer,idle,walking,running,revoked,denied,scans,ownerReceipts:a.receipts.filter(r=>r.t==='n'),peerReceipts:o.receipts.filter(r=>r.t==='n'),errors:a.errors.concat(o.errors)});
 writeFileSync(out+'/verified-picker-result.json',JSON.stringify(records,null,2));console.log(JSON.stringify({first,peer,walking,running,revoked,denied,scans}));
 }
}catch(error){for(const c of clients){console.error(c.tag,'diagnostic',c.errors,c.responses,c.receipts.map(r=>r.t));try{await c.p.screenshot({path:out+'/'+c.tag+'-failure.png',timeout:10000});}catch{}}throw error;}finally{for(const b of browsers)await b.close();worker.kill();await Promise.race([once(worker,'exit'),new Promise(r=>setTimeout(r,5000))]);for(const ws of ledger.clients)ws.terminate();ledger.close();}
