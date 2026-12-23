// Static traffic fixtures serve assets over HTTP and intentionally do not run a
// city authority. HTTP request routing does not cover WebSocket upgrades:
// without this fence the client defaults to the live city and its welcome
// frame can mount room-owned curb cars inside a private-garage test.
export async function isolateStaticTrafficContext(context){
 await context.routeWebSocket('**/*',socket=>socket.close());
}

// Preserve assertion failures while exposing the distinction between traffic boot,
// fleet asset loading, incomplete garage bays and a rejected native seat input.
// Bounded test-only log; no simulation mutations and no output on success.
export async function trafficDiagnostic(page) {
 const history=[];
 const record=(phase,detail)=>{history.push({at:Date.now(),phase,detail:String(detail).slice(0,420)});if(history.length>35)history.shift();};
 page.on('pageerror',e=>record('pageerror',e.stack||e.message));
 page.on('console',m=>{if((m.type()==='error'||m.type()==='warning'||m.type()==='warn'||/Vehicle preview unavailable/.test(m.text()))&&!/^Failed to load resource:.*(?:404|ERR_FAILED)/.test(m.text()))record(m.type(),m.text());});
 page.on('requestfailed',r=>{const u=new URL(r.url());if(u.origin===new URL(page.url()).origin&&/\/js\/|\/assets\/traffic\//.test(u.pathname))record('requestfailed',u.pathname+' '+r.failure()?.errorText);});
 page.on('response',r=>{if(r.status()>=400&&/\/js\/|\/assets\/traffic\//.test(new URL(r.url()).pathname))record('response',new URL(r.url()).pathname+' '+r.status());});
 await page.addInitScript(()=>{
  const ring=[];
  window.__trafficInputDiag=ring;
  const describe=e=>e instanceof Element?{tag:e.tagName,id:e.id,cls:String(e.className||'').slice(0,100)}:null;
  for(const kind of ['keydown','keyup','pointerdown','pointerup','click']){
    document.addEventListener(kind,e=>{
      if(kind.startsWith('key')?e.code!=='KeyE':!document.querySelector('#tUse')?.contains(e.target))return;
      if(!window.__traffic)return;
      const t=window.__traffic,c=window.__city,l=t.loaners,q=l?.cars?.[0],p=c?.P?.pos;
      ring.push({at:performance.now(),type:kind,trusted:e.isTrusted,target:describe(e.target),focus:describe(document.activeElement),defaultPrevented:e.defaultPrevented,
       label:l?.label,active:l?.active,mode:c?.getMode?.(),onGround:c?.P?.onGround,player:p&&[p.x,p.y,p.z],prompt:document.getElementById('prompt')?.textContent,
       car:q&&[q.x,q.z,q.yaw,q.spec?.width,q.spec?.len],
       solid:q?(c?.colliders||[]).filter(v=>v.r>0&&v.h>.22&&Math.hypot(v.x-q.x,v.z-q.z)<v.r+5).slice(0,22).map(v=>[v.x,v.z,v.r,v.h]):null,
       nearby:q?t.sim?.().cars.filter(v=>v.on&&Math.hypot(v.x-q.x,v.z-q.z)<8).slice(0,12).map(v=>[v.x,v.z,v.hx,v.hz,v.T?.w,v.len,v.v]):null});
      if(ring.length>12)ring.shift();
    },{capture:true,passive:true});
  }
 });
 return async(error,label)=>{
  let state,timer;
  try{
    state=await Promise.race([page.evaluate(()=>{
      const t=window.__traffic,c=window.__city,l=t?.loaners,q=l?.cars?.[0];
      const id=document.getElementById('prompt'),use=document.getElementById('tUse');
      const pos=c?.P?.pos,r=use?.getBoundingClientRect();
      const nearby=q?(c?.colliders||[]).filter(v=>v.r>0&&v.h>.22&&Math.hypot(v.x-q.x,v.z-q.z)<v.r+8).slice(0,25).map(v=>({x:v.x,z:v.z,r:v.r,h:v.h})):null;
      const moving=q?t.sim?.().cars.filter(v=>v.on&&Math.hypot(v.x-q.x,v.z-q.z)<10).slice(0,12).map(v=>({x:v.x,z:v.z,hx:v.hx,hz:v.hz,w:v.T?.w,len:v.len,v:v.v})):null;
      const touchHit=r&&document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
      const moduleTiming=performance.getEntriesByType('resource').filter(v=>/\/(?:traffic[^/]*\.mjs|city-loaner[^/]*\.mjs|city-seat-scene\.mjs|street-fleet\.bin)(?:\?|$)/.test(v.name)).slice(-20).map(v=>({path:new URL(v.name).pathname,start:Math.round(v.startTime),duration:Math.round(v.duration)}));
      return {elapsed:Math.round(performance.now()),moduleTiming,ready:window.__ready,traffic:t&&{ready:t.ready,on:t.on,error:t.error,stats:t.stats?.()},cityLife:window.__cityLife?.ready, memesReady:window.__memesCircle?.ready,boulevardReady:window.__boulevard?.ready,
      garage:!!l,carCount:l?.cars?.length,cars:l?.cars?.slice(0,8).map(v=>({name:v.spec?.name,x:v.x,z:v.z,yaw:v.yaw,on:v.on})),carActive:l?.active,label:l?.label,
      streetCount:c?.streets?.length,colliderCount:c?.colliders?.length,mode:c?.getMode?.(),onGround:c?.P?.onGround,player:pos&&{x:pos.x,y:pos.y,z:pos.z},
      hud:document.querySelector('#city-loaner-status')?.textContent,prompt:id?.textContent,promptVisible:id&&getComputedStyle(id).display,
      openDialogs:[...document.querySelectorAll('dialog[open]')].map(e=>e.id||e.className),npcChat:!!window.__npcChatOpen,
      use:{rect:r&&[r.x,r.y,r.width,r.height],hit:touchHit?.id||touchHit?.tagName},nearby,moving,inputHistory:window.__trafficInputDiag};
    }),new Promise(resolve=>{timer=setTimeout(()=>resolve('diagnostic timeout'),2500);})]);
  }catch(e){state={error:String(e)};}finally{clearTimeout(timer);}
  console.error('TRAFFIC_DIAGNOSTIC '+JSON.stringify({test:label,url:page.url(),error:String(error),state,history}));
 };
}
