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
  const client={p,c,touch,wire,wanted,sent,poses,errors,timeline,socketOpens:0,socketCloses:0};clients.push(client);
  const mark=(event,detail={})=>{timeline.push({at:Date.now(),event,...detail});if(timeline.length>30)timeline.shift();};
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|THREE.WebGLProgram.*error|^citylife /i.test(m.text()))errors.push(m.text());});
  p.on('websocket',ws=>{
    if(new URL(ws.url()).searchParams.get('mode')!=='city')return;
    client.socketOpens++;mark('socket-open');ws.on('close',()=>{client.socketCloses++;mark('socket-close');});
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

async function captureVisiblePrecinct(client,expected,captureLabel=expected){
  const p=client.p;
  // Actual world-space placard projected onto the existing WebGL canvas.
  // Camera is now authentically foregrounded by precinctCrop. The phone has
  // an existing bounded retry for transient foreground bands. Desktop may
  // only retry a uniformly compositor-clear dark image (hosted #51995256823).
  // A nonblank wrong-ink desktop frame still fails immediately.
  const attempts=[],deadline=Date.now()+10000,maxCaptures=6;
  const stem=shots?shots+'/station-'+(client.touch?'phone':'desktop')+'-'+captureLabel:null;
  for(let attempt=0;attempt<maxCaptures;attempt++){
    // Foreground only: wait for a real new completed render and correct GPU
    // atlas upload, then capture that camera. Shader clock is diagnostic only,
    // not a presentation fence. Background RAF did not advance
    // reliably on the original hosted runner and is not used here.
    const previous=await p.evaluate(()=>({frame:window.__city.R.info.render.frame,time:window.__city.U.t.value}));
    await p.waitForFunction(previous=>{
      const c=window.__city,tex=window.__cityLife?.signMat?.map;
      return document.visibilityState==='visible'&&c.R.info.render.frame>previous.frame&&
        c.R.info.render.calls>0&&!c.R.getContext().isContextLost()&&tex&&c.R.properties.get(tex).__version===tex.version;
    },previous,{timeout:Math.max(1,deadline-Date.now())});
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
      return {x,y,width:right-x,height:bottom-y,frame:c.R.info.render.frame,time:c.U.t.value,visibility:document.visibilityState};
    });
    assert.ok(clip,'actual station subline projects visibly to the camera');
    assert.ok(clip.frame>previous.frame&&clip.visibility==='visible','foreground actual city render advanced before projection');
    // Full screenshot and measured crop must be from the SAME compositor
    // frame. Previously a crop and subsequent screenshot could show different
    // transient foreground effects, obscuring the actual reason for failure.
    const bytes=await p.screenshot();
    const {ink,crop,clearFrame}=await p.evaluate(async({b64,clip})=>{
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
      // Test an expanded station façade region from this exact compositor
      // screenshot, not the canvas buffer or sign texture. Include the title
      // and background around the subline. A genuine rendered dark façade
      // is not clear: every single pixel here must be the same dark colour.
      const top=Math.max(0,clip.y-2*clip.height),bottom=Math.min(im.height,clip.y+3*clip.height);
      const scene=document.createElement('canvas');scene.width=clip.width;scene.height=bottom-top;
      const sg=scene.getContext('2d',{willReadFrequently:true});
      sg.drawImage(im,clip.x,top,clip.width,bottom-top,0,0,clip.width,bottom-top);
      const full=sg.getImageData(0,0,scene.width,scene.height).data;
      const first=Array.from(full.slice(0,4));
      let uniform=first[0]<16&&first[1]<16&&first[2]<20&&first[3]===255;
      for(let i=4;uniform&&i<full.length;i+=4)uniform=full[i]===first[0]&&full[i+1]===first[1]&&full[i+2]===first[2]&&full[i+3]===255;
      // Also require a broad unobstructed central scene probe to be the same
      // clear colour. A dark placard ROI with real city geometry elsewhere
      // is an ordinary incorrect screenshot, never a clear-frame retry.
      const sx=Math.floor(im.width*.25),sy=Math.floor(im.height*.19),
        sw=Math.floor(im.width*.5),sh=Math.floor(im.height*.60);
      const broad=document.createElement('canvas');broad.width=sw;broad.height=sh;
      const bg=broad.getContext('2d',{willReadFrequently:true});bg.drawImage(im,sx,sy,sw,sh,0,0,sw,sh);
      const visibleScene=bg.getImageData(0,0,sw,sh).data;
      for(let i=0;uniform&&i<visibleScene.length;i+=4)uniform=visibleScene[i]===first[0]&&visibleScene[i+1]===first[1]&&visibleScene[i+2]===first[2]&&visibleScene[i+3]===255;
      const clearFrame={uniformDark:uniform,pixels:(full.length+visibleScene.length)/4,rgba:first};
      return {ink:{amber,mint,centerAmber,centerMint,width:clip.width,height:clip.height},crop:canvas.toDataURL('image/png').split(',')[1],clearFrame};
    },{b64:bytes.toString('base64'),clip});
    const key=expected==='calm'?'mint':'amber',centerKey=expected==='calm'?'centerMint':'centerAmber';
    attempts.push({clip,ink,clearFrame});
    // Retain the original visible-ink threshold, and require the status text
    // in the middle of the placard rather than a colored border or HUD.
    const visible=ink[key]>3&&ink[centerKey]>3;
    if(stem){
      const name=visible?stem:stem+'-obscured-'+(attempt+1);
      writeFileSync(name+'.png',bytes);writeFileSync(name+'-crop.png',Buffer.from(crop,'base64'));
    }
    if(visible)return {clip,ink,attempts:attempts.length,clearFrames:attempts.filter(a=>a.clearFrame.uniformDark).length};
    if(!client.touch&&!clearFrame.uniformDark)break;
    if(Date.now()>=deadline)break;
  }
  assert.fail('actual station screenshot contains expected status ink '+JSON.stringify({expected,attempts}));
}

// Foreground capture must not silently discard either player's actual city
// socket. Each capture retains exact WebSocket object identity, no new
// socket-open/close, no Wanted action sent, no active/pose change. Record
// visibility/focus before, while photographing, and after restoring actor.
async function precinctCrop(client,expected,captureLabel=expected){
  const preserved=await Promise.all(clients.map(async c=>({client:c,handle:await c.p.evaluateHandle(()=>window.__cityNet?.ws),opens:c.socketOpens,closes:c.socketCloses,sent:c.sent.length})));
  const snapshot=async stage=>{
    const state=await Promise.all(preserved.map(async item=>{
      const s=await item.client.p.evaluate(ws=>({same:!!ws&&window.__cityNet?.ws===ws,ready:ws?.readyState,
        visibility:document.visibilityState,focused:document.hasFocus(),active:window.__cityWanted?.active,
        pose:window.__city.P.pos.toArray(),layoutV:window.__cityWanted?.layoutV}),item.handle);
      return {...s,touch:item.client.touch,opens:item.client.socketOpens,closes:item.client.socketCloses,sent:item.client.sent.length,
        revision:item.client.wire.at(-1)?.civic?.revision};
    }));
    console.log('civic capture focus',JSON.stringify({captureLabel,stage,state}));
    for(let i=0;i<state.length;i++){const s=state[i],saved=preserved[i];
      assert.ok(s.same&&s.ready===1,'foreground capture both exact original native city sockets remain open');
      assert.equal(s.opens,saved.opens,'foreground capture opened no replacement session');assert.equal(s.closes,saved.closes,'foreground capture closed no player session');
      assert.equal(s.sent,saved.sent,'foreground capture sent no Wanted action');
    }
    return state;
  };
  const compare=(before,after)=>{for(let i=0;i<before.length;i++){
    assert.equal(after[i].active,before[i].active,'foreground capture preserves actual Wanted phase');
    assert.equal(after[i].layoutV,before[i].layoutV,'foreground capture preserves actual layout admission');
    assert.ok(distance(after[i].pose,before[i].pose)<.25,'foreground capture preserves player location');
  }};
  try{
    const before=await snapshot('before');
    await client.p.bringToFront();
    const foreground=await snapshot('foreground');compare(before,foreground);
    assert.equal(foreground[preserved.findIndex(item=>item.client===client)].visibility,'visible','photographed page is authentically visible');
    const result=await captureVisiblePrecinct(client,expected,captureLabel);
    compare(before,await snapshot('presented'));
    // Existing native actor remains the interacting page following observer
    // photographs; a phone photograph already belongs to that actor.
    if(client!==clients[0])await clients[0].p.bringToFront();
    compare(before,await snapshot('restored'));
    return result;
  }finally{await Promise.all(preserved.map(item=>item.handle.dispose()));}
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

// Visit the actual placed precinct with the same public Explore deep link
// players use. No synthetic game packet, mocked history, or direct modal call.
async function visitChronicle(client,point,yaw,expected){
  const p=client.p,wireAt=client.wire.length;
  const pos=[point.x,point.z,yaw+Math.PI].join(',');
  await p.goto(origin+'/?'+new URLSearchParams({...bootFlags,mode:'explore',pos}),{waitUntil:'domcontentloaded',timeout});
  await p.bringToFront();
  await p.waitForFunction(()=>window.__ready&&window.__cityLife?.counts?.drawCalls>0&&window.__cityLife?.police&&window.__cityWanted?.citywide&&!window.__cityWanted.active&&window.__citySharedResidents?.some(r=>r[0]==='dex')&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout});
  await p.waitForFunction(()=>window.__city.P.onGround&&window.__city.P.near?.label==='Read City Pulse · Precinct 1'&&document.getElementById('prompt').textContent.includes('Read City Pulse'),null,{timeout:30000});
  const before=await p.evaluate(()=>window.__city.P.pos.toArray());
  assert.ok(Math.hypot(before[0]-point.x,before[2]-point.z)<1,'public Explore arrival at existing precinct frontage');
  const welcome=client.wire.slice(wireAt).find(m=>m.t==='w'&&m.civic?.revision===expected.revision);
  assert.ok(welcome,'fresh actual civic welcome for precinct visit');
  const sentAt=client.sent.length;
  if(client.touch)await p.locator('#tUse').tap();
  else await p.keyboard.press('e');
  const dialog=p.getByRole('dialog',{name:'City Pulse',exact:true});
  await dialog.waitFor();
  await p.waitForFunction(rev=>document.getElementById('civic-chronicle')?.dataset.revision===String(rev),expected.revision,{timeout:30000});
  return {client,dialog,before,sentAt};
}
async function chronicleLayout(client){
  return client.p.evaluate(()=>{
    const dialog=document.getElementById('civic-chronicle'),close=dialog.querySelector('button'),content=dialog.querySelector('.civic-content');
    const a=dialog.getBoundingClientRect(),b=close.getBoundingClientRect();
    const overlaps=[];
    for(const control of document.querySelectorAll('#joy,#tUse,#tJump,#tRun')){
      const r=control.getBoundingClientRect(),style=getComputedStyle(control);
      if(r.width&&r.height&&style.visibility!=='hidden'&&style.display!=='none'&&a.left<r.right-.5&&a.right>r.left+.5&&a.top<r.bottom-.5&&a.bottom>r.top+.5)overlaps.push(control.id);
    }
    return {viewport:[innerWidth,innerHeight],dialog:[a.x,a.y,a.right,a.bottom],close:[b.width,b.height],
      closeHit:document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)===close,scroll:[content.clientWidth,content.scrollWidth],
      active:window.__cityWanted.active,locked:!!window.__exploreLock?.(),overlaps};
  });
}
// The visible rows (not the projection object) must match actual wire events.
async function readChronicle(opened,expected){
  const {client}=opened,p=client.p;
  await p.waitForFunction(rev=>document.getElementById('civic-chronicle')?.dataset.revision===String(rev),expected.revision,{timeout:30000});
  const shown=await p.evaluate(()=>{
    const d=document.getElementById('civic-chronicle');
    return {revision:Number(d.dataset.revision),lastSeq:Number(d.dataset.lastSeq),state:d.dataset.historyState,
      preview:d.querySelector('.civic-kicker').textContent,
      districts:[...d.querySelectorAll('[data-district][data-condition]')].map(e=>[e.dataset.district,e.dataset.condition,e.textContent]),
      rows:[...d.querySelectorAll('li[data-event-id]')].map(e=>({id:e.dataset.eventId,seq:Number(e.dataset.seq),kind:e.dataset.kind,district:e.dataset.district,time:e.querySelector('time').dateTime,title:e.querySelector('strong').textContent,reason:e.querySelector('p').textContent})),
      text:d.innerText};
  });
  assert.equal(shown.state,'live');assert.match(shown.preview,/Preview/);assert.equal(shown.revision,expected.revision);assert.equal(shown.lastSeq,expected.lastSeq);
  assert.deepEqual(shown.rows.map(({title,reason,...e})=>e),expected.history.slice().reverse().map(e=>({id:e.id,seq:e.seq,kind:e.kind,district:e.district,time:new Date(e.at).toISOString()})));
  assert.deepEqual(shown.districts.map(([id,state])=>[id,state]),expected.districts.map(d=>[d.id,d.condition]));
  for(const d of expected.districts)assert.ok(shown.districts.find(x=>x[0]===d.id)?.[2].includes('Sim strain '+d.strain+'/100'));
  const incident=shown.rows.find(e=>e.kind==='resident-confront');
  const recovery=shown.rows.find(e=>e.kind==='district-calm');
  assert.equal(incident.title,'Resident confrontation · Dex');
  assert.match(incident.reason,/accepted by the city/);
  assert.equal(recovery.title,'District recovered');
  assert.ok(recovery.reason.includes('event #'+incident.seq),'actual causal event explicitly identified');
  assert.match(shown.text,/Last recorded recovery/);assert.match(shown.text,/Read-only/);
  const layout=await chronicleLayout(client);
  assert.ok(layout.dialog[0]>=0&&layout.dialog[1]>=0&&layout.dialog[2]<=layout.viewport[0]+1&&layout.dialog[3]<=layout.viewport[1]+1,'modal inside native viewport '+JSON.stringify(layout));
  assert.ok(layout.close.every(n=>n>=44)&&layout.closeHit,'real reachable Close button');
  assert.ok(layout.scroll[1]<=layout.scroll[0]+1,'no horizontally overflowing content');
  assert.equal(layout.active,false);assert.equal(layout.locked,true);
  return {shown,layout};
}
async function closeChronicle(opened){
  const {client,dialog,before,sentAt}=opened,p=client.p;
  await press(client,p.getByRole('button',{name:'Close City Pulse'}));
  await dialog.waitFor({state:'detached'});
  await p.waitForFunction(()=>!window.__exploreLock?.()&&window.__city.P.near?.label==='Read City Pulse · Precinct 1',null,{timeout:30000});
  const after=await p.evaluate(()=>window.__city.P.pos.toArray());
  assert.ok(distance(before,after)<.05&&Math.abs(before[1]-after[1])<.05,'reading and closing preserves actual street pose');
  assert.equal(client.sent.length,sentAt,'read-only interaction sent no Wanted game action');
  return after;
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
  // Separate visible mobile view after recovery. The original straight-on
  // 12m camera was over the street, and foreground city effects could sweep
  // across its entire narrow phone viewport (actual failure screenshots).
  // Frame the same sign from ABOVE its existing 9m station apron instead:
  // no changes to scene, effects, HUD, atlas, pixel thresholds or city state.
  // The camera remains roughly 12m from the placard, with the road behind it.
  const phoneCam=[tx-8.3*Math.sin(yaw),14.8,tz-8.3*Math.cos(yaw),tx,6.1,tz].join(',');
  const previousWire=actor.wire.length;
  await actor.p.goto(origin+'/?'+new URLSearchParams({...bootFlags,cam:phoneCam,shot:'1'}),{waitUntil:'domcontentloaded',timeout});
  await actor.p.bringToFront();
  await actor.p.waitForFunction(()=>window.__ready&&window.__cityLife?.ready&&window.__cityLife?.police&&window.__citySharedResidents?.some(r=>r[0]==='dex')&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout});
  await untilAtlas(actor,'calm',true);
  const phoneStation=await take(actor);
  assert.equal(phoneStation.version,phoneStation.uploaded,'visible phone GPU upload observed');
  assert.equal(phoneStation.line.hash,before[0].line.hash,'same calm atlas on mobile actual station view');
  assert.deepEqual(phoneStation.station,before[0].station,'same physical station after native camera navigation');
  assert.ok(actor.wire.slice(previousWire).some(m=>m.t==='w'&&m.civic?.districts?.some(d=>d.id===DIST&&d.condition==='calm')),'actual new welcome on phone');
  const mobileCrop=await precinctCrop(actor,'calm');

  // Read the actual accepted incident and recovery on two real clients at
  // Precinct 1 itself, after all original sign/render/authority checks above.
  const currentWelcome=actor.wire.slice(previousWire).find(m=>m.t==='w'&&m.civic?.history?.some(e=>e.kind==='district-calm'));
  assert.ok(currentWelcome,'actual current welcome has recorded district recovery');
  const expected=currentWelcome.civic;
  assert.ok(expected.history.some(e=>e.kind==='resident-confront'&&e.target==='dex'&&e.seq===reported.lastSeq));
  assert.ok(expected.history.some(e=>e.kind==='district-calm'&&e.cause==='event:'+reported.lastSeq));
  const point=await actor.p.evaluate(async()=>{
    const {civicBulletinPoint}=await import('/js/civic-precinct-chronicle.mjs');
    return civicBulletinPoint(window.__cityLife.police);
  });
  assert.ok(point);
  // Stagger shader compilation as in the original two-client fixture.
  async function withFrozen(client,callback){
    const dev=await client.c.newCDPSession(client.p);
    await dev.send('Page.setWebLifecycleState',{state:'frozen'});
    try{return await callback();}finally{await dev.send('Page.setWebLifecycleState',{state:'active'});await dev.detach();}
  }
  const desk=await withFrozen(actor,()=>visitChronicle(observer,point,yaw,expected));
  const desktopChronicle=await readChronicle(desk,expected);
  // Native keyboard gameplay input while the modal is open cannot move actor.
  await observer.p.keyboard.down('w');await delay(400);await observer.p.keyboard.up('w');
  assert.ok(distance(desk.before,await observer.p.evaluate(()=>window.__city.P.pos.toArray()))<.05);
  if(shots)await observer.p.screenshot({path:shots+'/chronicle-desktop.png'});
  const phone=await withFrozen(observer,()=>visitChronicle(actor,point,yaw,expected));
  const phoneChronicle=await readChronicle(phone,expected);
  const {text:mobileText,...mobileRows}=phoneChronicle.shown,{text:desktopText,...desktopRows}=desktopChronicle.shown;
  assert.deepEqual(mobileRows,desktopRows,'both actual native clients see the exact same authoritative chronology');
  if(shots)await actor.p.screenshot({path:shots+'/chronicle-phone.png'});
  await actor.p.setViewportSize({width:568,height:320});
  const landscapeChronicle=await readChronicle(phone,expected);
  assert.deepEqual(landscapeChronicle.layout.overlaps,[],'short-landscape panel stays between thumb controls');
  if(shots)await actor.p.screenshot({path:shots+'/chronicle-landscape.png'});
  await actor.p.setViewportSize({width:320,height:568});
  // Native browser offline event must clear visible history, not leave a
  // plausible old list. Existing channel owns the reconnect lifecycle.
  const dev=await actor.c.newCDPSession(actor.p);
  try{
    await dev.send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0,connectionType:'none'});
    await actor.p.waitForFunction(()=>navigator.onLine===false&&document.getElementById('civic-chronicle')?.dataset.historyState==='unavailable',null,{timeout:30000});
    const unavailable=await actor.p.evaluate(()=>{const d=document.getElementById('civic-chronicle');return {rows:d.querySelectorAll('li[data-event-id]').length,revision:d.dataset.revision,text:d.innerText};});
    assert.equal(unavailable.rows,0);assert.equal(unavailable.revision,undefined);assert.match(unavailable.text,/City history unavailable/);
    assert.doesNotMatch(unavailable.text,/Resident confrontation|District recovered/);
    if(shots)await actor.p.screenshot({path:shots+'/chronicle-phone-unavailable.png'});
    await closeChronicle(phone);
  }finally{
    await dev.send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1,connectionType:'ethernet'});
    await dev.detach();
  }
  // A disconnected phone must not change the still-connected observer history.
  await readChronicle(desk,expected);await closeChronicle(desk);
  assert.deepEqual(actor.errors,[]);assert.deepEqual(observer.errors,[]);
  console.log('native shared civic precinct',JSON.stringify({before,after,recovered,calmCrop,stirredCrop,recoveredCrop,phoneStation,mobileCrop,revision:reported.revision,seq:reported.lastSeq,desktopChronicle,phoneChronicle,landscapeChronicle}));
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
