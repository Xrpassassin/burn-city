// Exercise the real Stand down button without fast-forwarding the room clock or
// manufacturing an acknowledgment. Only the first leave packet is delayed/lost.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base=process.argv[2]||'http://127.0.0.1:8382',dest=base.replace(/^http/,'ws');
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 for(const [width,height,touch] of [[960,640,false],[375,667,true],[568,320,true]]){
  const viewport={width,height};
  const context=await browser.newContext({viewport,isMobile:touch,hasTouch:touch,serviceWorkers:'block'});
  let tries=0,server,self,first,ack,positions=0,pulses=0;
  // Keep a bounded trace of actual input and room state for intermittent CI
  // renderer or WebSocket stalls. This is diagnostic only, not a fake ack.
  const wire=[];
  const traceWire=(dir,m)=>{wire.push({at:Date.now(),dir,m});if(wire.length>180)wire.shift()};
  await context.routeWebSocket(/.*/,sock=>{
   const url=new URL(sock.url());
   if(url.origin!==dest)return sock.close();
   const upstream=sock.connectToServer();
   if(url.searchParams.get('mode')!=='city')return;
   server=upstream;
   sock.onMessage(raw=>{
    const m=JSON.parse(String(raw));
    if(m.t==='p'){positions++;traceWire('pose',{x:m.x,y:m.y,z:m.z,md:m.md,b:m.b,j:m.j,ship:!!m.sh});}
    if(m.t==='wanted')traceWire('send',m);
    if(m.t==='wanted'&&m.op==='leave'){
     tries++;
     if(tries===1){first=raw;return;}
    }
    upstream.send(raw);
   });
   upstream.onMessage(raw=>{
    const m=JSON.parse(String(raw));
    if(m.t==='w')self=m.id;
    if(m.t==='wanted'&&m.id===self){traceWire('recv',m);if(m.active&&m.why==='pulse')pulses++;}
    if(m.t==='s'&&self!=null)traceWire('snapshot',{own:(m.wanted||[]).find(row=>row[0]===self)||null});
    if(m.t==='wanted'&&m.id===self&&!m.active&&m.why==='leave')ack=m;
    sock.send(raw);
   });
  });
  await context.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const click=b=>touch?b.tap():b.click();
  const layout=async state=>{
   if(!touch)return;
   const result=await page.evaluate(()=>{
    const panel=document.querySelector('.bc-wanted-panel');
    const status=panel.querySelector('.bc-wanted-status');
    const buttons=[...panel.querySelectorAll('button')].filter(e=>!e.hidden);
    const place=e=>e.getBoundingClientRect();
    const vis=e=>e&&e.getClientRects().length&&getComputedStyle(e).visibility==='visible'&&getComputedStyle(e).pointerEvents!=='none';
    const targets=[document.querySelector('#joy'),document.querySelector('#tUse'),document.querySelector('#bcMenuGear'),document.querySelector('#gearBtn'),document.querySelector('.bc-wanted-strike')].filter(vis);
    const inter=(a,b)=>a.left<b.right-.5&&a.right>b.left+.5&&a.top<b.bottom-.5&&a.bottom>b.top+.5;
    const check=[panel,...buttons.filter(e=>!e.classList.contains('bc-wanted-strike'))];
    const problems=[];
    for(const t of targets){
     const r=place(t),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
     if(!t.contains(hit))problems.push(t.id||t.textContent+' blocked');
     for(const q of check)if(q!==t&&inter(place(q),r))problems.push((q===panel?'panel':q.textContent)+' overlaps '+(t.id||t.textContent));
    }
    const [gear,drop]=['Gear','Stand down'].map(n=>buttons.find(e=>e.textContent===n||e.getAttribute('aria-label')===n));
    if(!gear||!drop||inter(place(gear),place(drop)))problems.push('Gear and stand-down overlap');
    if(place(status).width<20||place(status).height<7)problems.push('status hidden or clipped');
    return {controls:targets.map(e=>e.id||e.textContent), problems};
   });
   assert.ok(['joy','tUse','Fire'].every(n=>result.controls.includes(n)),state+' controls missing '+JSON.stringify(result));
   assert.deepEqual(result.problems,[],state+' layout '+width+'×'+height+' '+JSON.stringify(result));
   console.log(width+'×'+height+' '+state+': '+result.controls.join(', ')+' unobstructed');
  };
  try{
   await page.goto(base+'/?'+new URLSearchParams({mode:'explore',pos:'3,56,0',q:'low',noguide:'1',citysrv:base}),{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.__cityWanted?.citywide&&window.__city?.P?.onGround&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:90000});
   await click(page.getByRole('button',{name:'Speak to Marshal Vale'}));
   await click(page.getByRole('button',{name:'Defy the marshal · opt into PvP'}));
   await page.getByRole('progressbar',{name:'Shield'}).waitFor();
   await page.evaluate(()=>{
    const status=document.querySelector('.bc-wanted-status'),trace=window.__standTrace=[];
    const record=why=>{
      trace.push({why,at:Date.now(),t:performance.now(),status:status.textContent,
        active:window.__cityWanted.active,mode:window.__burnMode(),pos:window.__city.P.pos.toArray()});
      if(trace.length>140)trace.shift();
    };
    new MutationObserver(()=>record('status')).observe(status,{subtree:true,childList:true,characterData:true});
    let last=performance.now();
    const frame=now=>{if(now-last>900)record('frame gap '+Math.round(now-last)+'ms');last=now;requestAnimationFrame(frame)};
    requestAnimationFrame(frame);record('initial');
   });
   if(touch){
    await click(page.getByRole('button',{name:'Gear',exact:true}));
    await click(page.getByRole('button',{name:'Pulse sidearm',exact:true}));
    await page.getByRole('button',{name:'Fire',exact:true}).waitFor();
   }
   const actor=()=>page.evaluate(()=>window.__city.P.pos.toArray());
   const before=await actor(), oldPoses=positions;
   const drop=page.getByRole('button',{name:'Stand down',exact:true});
   if(touch)await click(drop);else {await drop.focus();await page.keyboard.press('Enter');}
   const status=page.locator('.bc-wanted-status');
   await status.getByText('Standing down… awaiting patrol',{exact:true}).waitFor();
   assert.equal(await drop.isDisabled(),true,'pending control is disabled');
   assert.equal(await drop.getAttribute('aria-busy'),'true');
   assert.equal(await drop.textContent(),'Waiting…');
   await layout('pending');
   assert.equal(await page.evaluate(()=>window.__cityWanted.active),true,'never shows passive before authority');
   const b=await drop.boundingBox();assert.ok(b);
   const x=b.x+b.width/2,y=b.y+b.height/2;
   if(touch)await page.touchscreen.tap(x,y);else {await page.mouse.click(x,y);await page.keyboard.press('Enter');}
   assert.equal(tries,1,'second natural press sends no duplicate leave');
   try{await status.getByText('Still Wanted · tap Stand down to retry.',{exact:true}).waitFor();}
   catch(error){
     console.error('Stand-down retry status not observed',
       JSON.stringify({width,height,tries,positions,wire,errors,
         state:await page.evaluate(()=>({trace:window.__standTrace,
           active:window.__cityWanted.active,status:document.querySelector('.bc-wanted-status').textContent,at:Date.now()})).catch(()=>null)}));
     throw error;
   }
   assert.ok(await drop.isEnabled(),'unanswered request permits explicit retry');
   assert.equal(await drop.getAttribute('aria-busy'),null);
   assert.equal(await page.evaluate(()=>window.__cityWanted.active),true);
   assert.equal(tries,1,'no automatic resend when the retry affordance appears');
   await layout('retry');
   // The retry instruction must survive real patrol traffic, not just flash
   // on screen before a pulse overwrites it. Keep the first leave withheld.
   const priorPulses=pulses;
   const gaugeTotal=()=>document.querySelector('progress[aria-label="Health"]').value+
      document.querySelector('progress[aria-label="Shield"]').value;
   const priorTotal=await page.evaluate(gaugeTotal);
   const deadline=Date.now()+20000;
   while(pulses===priorPulses&&Date.now()<deadline)await page.waitForTimeout(100);
   assert.ok(pulses>priorPulses,'real patrol pulse arrived after retry was visible');
   // Verify the real pulse reached the rendered HUD, not merely the socket.
   await page.waitForFunction(total=>document.querySelector('progress[aria-label="Health"]').value+
      document.querySelector('progress[aria-label="Shield"]').value<total,priorTotal,{timeout:15000});
   assert.equal(await status.textContent(),'Still Wanted · tap Stand down to retry.');
   assert.ok(await drop.isEnabled(),'retry remains enabled after patrol pulse');
   assert.equal(await page.evaluate(()=>window.__cityWanted.active),true,'pulse did not clear Wanted');
   assert.equal(tries,1,'patrol traffic never resends a leave');
   console.log(width+'×'+height+' persistent retry survived real patrol pulse');
   if(touch)await click(drop);else server.send(first);
   await page.waitForFunction(()=>!window.__cityWanted.active);
   assert.equal(tries,touch?2:1);
   assert.ok(ack,'actual server explicitly acknowledged leave, not clear/caught/disconnect');
   assert.ok(positions>oldPoses,'ordinary real presence continues while waiting');
   const after=await actor();
   assert.ok(Math.hypot(before[0]-after[0],before[2]-after[2])<.25,'no movement on confirmation');
   assert.deepEqual(errors,[]);
   console.log(touch?'phone: lost request → still Wanted → explicit retry → confirmed leave':'desktop: keyboard leave; duplicates blocked; retry visible; late genuine confirmation with no resend');
  }finally{await context.close();}
 }
}finally{await browser.close();}
