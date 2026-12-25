// Actual two-client native XRPL civic preview. The actor uses the normal phone
// consent and interact controls; no game packets are created by this test.
// The observer uses the public orbit-camera link to frame the real station.
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {chromium} from 'playwright';
const origin=new URL(process.argv[2]||'http://127.0.0.1:8382').origin;
const shots=process.env.CIVIC_SHOTS;
if(shots)mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const contexts=[],clients=[];
const bootFlags={q:'low',noguide:'1',noenv:'1',synccompile:'1',live:'0',noaegis:'1',citysrv:origin,civicsim:'1'};
const DIST='civic-plaza', timeout=120000;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const press=({touch},locator)=>touch?locator.tap():locator.click();
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);

async function open(touch,params={}){
  const c=await browser.newContext({viewport:touch?{width:320,height:568}:{width:960,height:640},hasTouch:touch,isMobile:touch,deviceScaleFactor:1,serviceWorkers:'block'});
  contexts.push(c);
  await c.routeWebSocket(url=>url.origin!==origin.replace(/^http/,'ws'),socket=>socket.close());
  await c.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  const p=await c.newPage(),wire=[],wanted=[],sent=[],poses=[],errors=[],timeline=[];
  const client={p,c,touch,wire,wanted,sent,poses,errors,timeline};clients.push(client);
  const mark=(event,detail={})=>{timeline.push({at:Date.now(),event,...detail});if(timeline.length>30)timeline.shift();};
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|THREE.WebGLProgram.*error|^citylife /i.test(m.text()))errors.push(m.text());});
  p.on('websocket',ws=>{
    if(new URL(ws.url()).searchParams.get('mode')!=='city')return;
    mark('socket-open');ws.on('close',()=>mark('socket-close'));
    ws.on('framereceived',({payload})=>{try{
      const m=JSON.parse(payload);
      if(m.t==='w'||m.t==='civic'){wire.push(m);mark(m.t==='w'?'welcome':'civic',{room:m.room,hasCivic:!!m.civic,revision:m.civic?.revision,condition:m.civic?.districts?.find(d=>d.id===DIST)?.condition});}
      if(m.t==='wanted')wanted.push(m);
    }catch{}});
    ws.on('framesent',({payload})=>{try{
      const m=JSON.parse(payload);
      if(m.t==='wanted')sent.push(m);
      if(m.t==='p'){poses.push({...m,at:Date.now()});if(poses.length>20)poses.shift();}
    }catch{}});
  });
  mark('boot-start');await p.goto(origin+'/?'+new URLSearchParams({...bootFlags,...params}),{waitUntil:'domcontentloaded',timeout});
  await p.bringToFront();
  await p.waitForFunction(()=>window.__ready&&window.__cityCitizens?.ready&&window.__cityLife?.ready&&window.__cityLife?.police&&window.__citySharedResidents?.some(r=>r[0]==='dex')&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout});
  const complete=await p.evaluate(()=>({counts:window.__cityLife.counts,update:typeof window.__cityLife.update}));
  assert.ok(complete.counts?.drawCalls>0&&complete.update==='function','actual citylife build must finish '+JSON.stringify({complete,errors}));
  mark('boot-ready');return client;
}

// Exact sign texture used by existing scene meshes, not the internal helper.
// FNV hash of atlas pixels and sibling areas; classify bright text ink by RGB.
// The renderer's WebGL texture upload version must match the actual CanvasTexture.
function atlasRead(){
  const c=window.__city,L=window.__cityLife,tex=L.signMat.map,g=tex.image.getContext('2d');
  function region(x,y,w,h){
    const {data}=g.getImageData(x,y,w,h);let hash=2166136261,amber=0,mint=0;
    for(let i=0;i<data.length;i+=4){
      for(let j=0;j<4;j++)hash=Math.imul(hash^data[i+j],16777619);
      const [r,g,b]=[data[i],data[i+1],data[i+2]];
      if(r>170&&g>130&&r>g+12&&g>b+20)amber++;
      if(g>170&&b>140&&g>r+15&&g>b+12)mint++;
    }
    return {hash:hash>>>0,amber,mint};
  }
  const p=L.police,grp=c.S.getObjectByName('citylife'),meshes=grp.children.filter(m=>m.material===L.signMat);
  const stationSigns=meshes.filter(m=>{
    if(m.isInstancedMesh)return false;
    const a=m.geometry?.attributes?.uv;if(!a)return false;
    for(let i=0;i<a.count;i++)if(Math.abs(a.getX(i)-.25)<.00001&&Math.abs(a.getY(i)-(1-1428/2048))<.00001)return true;
    return false;
  });
  return {atlas:[tex.image.width,tex.image.height],line:region(524,1511,488,35),title:region(524,1440,488,68),fire:region(1036,1440,488,100),version:tex.version,uploaded:c.R.properties.get(tex).__version,draws:L.counts?.drawCalls??null,signMeshes:stationSigns.length,station:[p.x,p.z,p.yaw,p.w,p.d],active:window.__cityWanted.active,player:c.P.pos.toArray(),mode:c.getMode()};
}
const take=client=>client.p.evaluate(atlasRead);
const untilAtlas=(client,condition,requireUpload)=>client.p.waitForFunction(({condition,requireUpload})=>{
  // Verify real atlas pixels without changing any state. WebGL uploads are
  // lazy: require the upload whenever the actual precinct is framed, not
  // for the native interacting avatar whose camera can face elsewhere.
  const a=window.__cityLife?.signMat?.map;if(!a||(requireUpload&&a.version!==window.__city.R.properties.get(a).__version))return false;
  const d=a.image.getContext('2d').getImageData(524,1511,488,35).data;
  let amber=0,mint=0;
  for(let i=0;i<d.length;i+=4){const r=d[i],g=d[i+1],b=d[i+2];if(r>170&&g>130&&r>g+12&&g>b+20)amber++;if(g>170&&b>140&&g>r+15&&g>b+12)mint++;}
  return condition==='calm'?mint>50:amber>50;
},{condition,requireUpload},{timeout:45_000});
function readWire(client,condition){
  return client.wire.filter(m=>m.civic?.districts?.some(d=>d.id===DIST&&d.condition===condition)).map(m=>m.civic);
}
async function waitPair(actor,observer,condition){
  await Promise.all([untilAtlas(actor,condition,false),untilAtlas(observer,condition,true)]);
  const pair=await Promise.all([take(actor),take(observer)]);
  assert.equal(pair[0].line.hash,pair[1].line.hash,'identical actual uploaded atlas pixels');
  // Actor camera is on the plaza; observer camera is on the actual station.
  assert.equal(pair[1].version,pair[1].uploaded,'visible observer GPU upload observed');
  for(const state of pair){
    assert.ok(state.draws>0,'actual citylife build completed');
    assert.equal(state.signMeshes,1,'one original merged sign mesh contains precinct UV');
  }
  return pair;
}

async function precinctCrop(client,expected,captureLabel=expected){
  const p=client.p;
  // Actual world-space placard projected onto the existing WebGL canvas.
  // The native phone may have a passing translucent foreground band. Do not
  // change its HUD/scene or accept an atlas-only assertion: wait for an actual
  // readable presented frame, bounded to six captures / ten seconds.
  const attempts=[],deadline=Date.now()+10000,maxCaptures=client.touch?6:1;
  const stem=shots?shots+'/station-'+(client.touch?'phone':'desktop')+'-'+captureLabel:null;
  for(let attempt=0;attempt<maxCaptures;attempt++){
    if(client.touch)await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const clip=await p.evaluate(()=>{
      const c=window.__city,b=window.__cityLife.police,rect=c.R.domElement.getBoundingClientRect(),sn=Math.sin(b.yaw),cs=Math.cos(b.yaw),z=-b.d/2-.1;
      const points=[];
      for(const lx of [-7/2,7/2])for(const sy of [83,118]){
        const y=6.1+1.75/2-1.75*sy/128;
        const q=c.C.position.clone().set(b.x+lx*cs+z*sn,y,b.z-lx*sn+z*cs).project(c.C);
        points.push({x:rect.x+(q.x+1)*rect.width/2,y:rect.y+(1-q.y)*rect.height/2,z:q.z});
      }
      const x=Math.floor(Math.min(...points.map(q=>q.x))),y=Math.floor(Math.min(...points.map(q=>q.y))),right=Math.ceil(Math.max(...points.map(q=>q.x))),bottom=Math.ceil(Math.max(...points.map(q=>q.y)));
      if(points.some(q=>q.z>=1)||x<0||y<0||right>innerWidth||bottom>innerHeight||right-x<45||bottom-y<4)return null;
      return {x,y,width:right-x,height:bottom-y};
    });
    assert.ok(clip,'actual station subline projects visibly to the camera');
    // Full screenshot and measured crop must be from the SAME compositor
    // frame. Previously a crop and subsequent screenshot could show different
    // transient foreground effects, obscuring the actual reason for failure.
    const bytes=await p.screenshot();
    const {ink,crop}=await p.evaluate(async({b64,clip})=>{
      const im=new Image();im.src='data:image/png;base64,'+b64;await im.decode();
      if(im.width!==innerWidth||im.height!==innerHeight)throw Error('native screenshot viewport mismatch');
      const canvas=document.createElement('canvas');canvas.width=clip.width;canvas.height=clip.height;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      ctx.drawImage(im,clip.x,clip.y,clip.width,clip.height,0,0,clip.width,clip.height);
      const {data}=ctx.getImageData(0,0,clip.width,clip.height);let amber=0,mint=0,centerAmber=0,centerMint=0;
      for(let i=0;i<data.length;i+=4){
        const r=data[i],g=data[i+1],b=data[i+2],x=(i/4)%clip.width;
        const center=x>=clip.width*.15&&x<clip.width*.85;
        if(r>110&&g>80&&r>g+8&&g>b+12){amber++;if(center)centerAmber++;}
        if(g>105&&b>90&&g>r+8&&g>b+6){mint++;if(center)centerMint++;}
      }
      return {ink:{amber,mint,centerAmber,centerMint,width:clip.width,height:clip.height},crop:canvas.toDataURL('image/png').split(',')[1]};
    },{b64:bytes.toString('base64'),clip});
    const key=expected==='calm'?'mint':'amber',centerKey=expected==='calm'?'centerMint':'centerAmber';
    attempts.push({clip,ink});
    // Retain the original visible-ink threshold, and require the status text
    // in the middle of the placard rather than a colored border or HUD.
    const visible=ink[key]>3&&ink[centerKey]>3;
    if(stem){
      const name=visible?stem:stem+'-obscured-'+(attempt+1);
      writeFileSync(name+'.png',bytes);writeFileSync(name+'-crop.png',Buffer.from(crop,'base64'));
    }
    if(visible)return {clip,ink,attempts:attempts.length};
    if(Date.now()>=deadline)break;
  }
  assert.fail('actual station screenshot contains expected status ink '+JSON.stringify({expected,attempts}));
}

async function activate(actor){
  const {p}=actor; await p.bringToFront();
  const settings=p.getByRole('button',{name:'Settings',exact:true});
  if(await settings.isVisible()){await press(actor,settings);await press(actor,p.getByRole('tab',{name:'Destinations',exact:true}));}
  else await press(actor,p.getByRole('button',{name:'Movement and games',exact:true}));
  await press(actor,p.locator('[data-city-action="infamous"]'));
  await p.getByRole('dialog',{name:'Start INFAMOUS'}).waitFor();
  const deadline=Date.now()+15_000;
  while(Date.now()<deadline&&(!actor.poses.length||Date.now()-actor.poses.at(-1).at>1200||actor.poses.at(-1).md!=='w'))await delay(100);
  assert.ok(actor.poses.at(-1)?.md==='w'&&Date.now()-actor.poses.at(-1).at<=1200,'fresh native ground pose');
  await press(actor,p.getByRole('button',{name:'Become INFAMOUS',exact:true}));
  await p.waitForFunction(()=>window.__cityWanted.active,null,{timeout:30_000});
  await p.waitForFunction(()=>window.__city.P.near?.label==='Confront Dex',null,{timeout:60000});
}

try{
  const actor=await open(true,{mode:'explore',pos:'2.8,55.8,2.25'});
  await untilAtlas(actor,'calm',false);
  assert.ok(readWire(actor,'calm').length,'real civic welcome or heartbeat before atlas sample');
  const station=(await take(actor)).station,[x,z,yaw,,d]=station,tx=x-(d/2+.1)*Math.sin(yaw),tz=z-(d/2+.1)*Math.cos(yaw);
  const cam=[tx-12*Math.sin(yaw),6.9,tz-12*Math.cos(yaw),tx,6.1,tz].join(',');
  // Avoid simultaneous shader compilation on CI; both actual clients resume
  // before any shared game action, as the existing resident test does.
  const frozen=await actor.c.newCDPSession(actor.p);let observer;
  await frozen.send('Page.setWebLifecycleState',{state:'frozen'});
  try{observer=await open(false,{cam,shot:'1'});}finally{await frozen.send('Page.setWebLifecycleState',{state:'active'});await frozen.detach();}
  await actor.p.bringToFront();
  const before=await waitPair(actor,observer,'calm');
  assert.equal(before[0].active,false);assert.equal(before[1].active,false);
  assert.deepEqual(before[0].station,before[1].station,'same actual station');
  const calmCrop=await precinctCrop(observer,'calm');
  const sentBefore=actor.sent.filter(m=>m.op==='resident-confront').length,preSeq=Math.max(...readWire(actor,'calm').map(s=>s.lastSeq));
  assert.ok(Number.isSafeInteger(preSeq));
  await activate(actor);
  // Arming INFAMOUS alone is not a civic event.
  assert.equal((await take(observer)).active,false);
  assert.equal(readWire(actor,'stirred').length,0);
  const pairTask=waitPair(actor,observer,'stirred');
  await actor.p.locator('#tUse').tap();
  const after=await pairTask;
  const reported=readWire(actor,'stirred').find(s=>s.lastSeq>preSeq&&s.history?.some(e=>e.kind==='resident-confront'&&e.target==='dex'));
  assert.ok(reported,'actual accepted district event');
  assert.ok(readWire(observer,'stirred').some(s=>s.revision===reported.revision&&s.lastSeq===reported.lastSeq),'same server revision received by passive observer');
  assert.equal(actor.sent.filter(m=>m.op==='resident-confront').length,sentBefore+1);
  assert.equal(after[0].active,true);assert.equal(after[1].active,false);
  assert.ok(distance(before[0].player,after[0].player)<.25,'actor remains in original city position');
  for(let i=0;i<2;i++){
    assert.notEqual(after[i].line.hash,before[i].line.hash);
    assert.equal(after[i].title.hash,before[i].title.hash,'same sign title pixels');
    assert.equal(after[i].fire.hash,before[i].fire.hash,'neighbor sign atlas unaffected');
    assert.equal(after[i].draws,before[i].draws,'same citylife draw budget');
    assert.deepEqual(after[i].station,before[i].station,'same station geometry');
  }
  const stirredCrop=await precinctCrop(observer,'stirred');
  if(shots)await actor.p.screenshot({path:shots+'/phone-native-confront.png'});
  await press(actor,actor.p.getByRole('button',{name:'Stand down',exact:true}));
  await actor.p.waitForFunction(()=>!window.__cityWanted.active,null,{timeout:30000});
  const recovered=await waitPair(actor,observer,'calm');
  assert.equal(recovered[1].active,false);
  assert.equal(recovered[1].line.hash,before[1].line.hash,'original calm atlas restored by actual server recovery '+JSON.stringify({before:before[1].line,recovered:recovered[1].line}));
  const recoveredCrop=await precinctCrop(observer,'calm','recovered');
  // Separate visible mobile view: navigate the original phone actor only
  // after stand-down and recovery, using the same public orbit camera link.
  // This is a fresh real city session, not a forced GPU upload or a fake
  // texture. Keep both native clients' gameplay evidence above.
  const previousWire=actor.wire.length;
  await actor.p.goto(origin+'/?'+new URLSearchParams({...bootFlags,cam,shot:'1'}),{waitUntil:'domcontentloaded',timeout});
  await actor.p.bringToFront();
  await actor.p.waitForFunction(()=>window.__ready&&window.__cityLife?.ready&&window.__cityLife?.police&&window.__citySharedResidents?.some(r=>r[0]==='dex')&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout});
  await untilAtlas(actor,'calm',true);
  const phoneStation=await take(actor);
  assert.equal(phoneStation.version,phoneStation.uploaded,'visible phone GPU upload observed');
  assert.equal(phoneStation.line.hash,before[0].line.hash,'same calm atlas on mobile actual station view');
  assert.deepEqual(phoneStation.station,before[0].station,'same physical station after native camera navigation');
  assert.ok(actor.wire.slice(previousWire).some(m=>m.t==='w'&&m.civic?.districts?.some(d=>d.id===DIST&&d.condition==='calm')),'actual new welcome on phone');
  const mobileCrop=await precinctCrop(actor,'calm');
  assert.deepEqual(actor.errors,[]);assert.deepEqual(observer.errors,[]);
  console.log('native shared civic precinct',JSON.stringify({before,after,recovered,calmCrop,stirredCrop,recoveredCrop,phoneStation,mobileCrop,revision:reported.revision,seq:reported.lastSeq}));
}catch(error){
  // Real failure evidence precedes the error: keep last socket receipt/capability,
  // actual ready time and GPU version/pixel stats, plus screenshots even when
  // the first preflight fails. Never fabricate or resend a game event.
  for(const client of clients){
    let atlas=null,diagnostic=null;
    try{atlas=await take(client);}catch(e){diagnostic=String(e);}
    console.error('civic native diagnostic',JSON.stringify({touch:client.touch,at:Date.now(),timeline:client.timeline,atlas,diagnostic,errors:client.errors,wire:client.wire.slice(-3).map(m=>({t:m.t,room:m.room,hasCivic:!!m.civic,civic:m.civic}))}));
    if(shots)try{await client.p.screenshot({path:shots+'/civic-failed-'+(client.touch?'phone':'desktop')+'.png'});}catch{}
  }
  throw error;
}finally{for(const c of contexts)await c.close();await browser.close();}
