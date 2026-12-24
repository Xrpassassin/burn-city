// Native city entry and real gear selection, no simulated equip or server action.
import A from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdirSync} from 'node:fs';
const base=process.env.CITY_URL||'http://127.0.0.1:8382';
const shots=process.env.SHOTS||'';
if(shots)mkdirSync(shots,{recursive:true});
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 for(const [width,height,touch] of [[960,640,false],[390,844,true],[568,320,true]]){
  const context=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
  try{
   await context.routeWebSocket(url=>url.origin!==base.replace(/^http/,'ws'),socket=>socket.close());
   await context.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
   const page=await context.newPage(),errors=[],ops=[];
   page.on('pageerror',e=>errors.push(e.message));
   page.on('websocket',ws=>ws.on('framesent',({payload})=>{try{const m=JSON.parse(payload);if(m.t==='wanted')ops.push(m.op);}catch{}}));
   const query=new URLSearchParams({q:'low',noenv:'1',synccompile:'1',live:'0',noaegis:'1',noguide:'1',planetary:'1',skybox:'0',space:'0',mode:'explore',city:'xrpl',pos:'104,5,0',citysrv:base});
   await page.goto(base+'/?'+query,{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.__cityWanted?.citywide&&window.__city?.P?.onGround,null,{timeout:90000});
   const press=l=>touch?l.tap():l.click();
   const settings=page.getByRole('button',{name:'Settings',exact:true});
   if(await settings.isVisible()){await press(settings);await press(page.getByRole('tab',{name:'Destinations',exact:true}));}
   else await press(page.getByRole('button',{name:'Movement and games',exact:true}));
   await press(page.locator('[data-city-action="infamous"]'));
   await page.getByRole('dialog',{name:'Start INFAMOUS'}).waitFor();
   await press(page.getByRole('button',{name:'Become INFAMOUS',exact:true}));
   await page.waitForFunction(()=>window.__cityWanted.active&&document.querySelector('.bc-wanted-status')?.textContent==='Wanted · patrol pursuing',null,{timeout:20000});
   const opener=page.getByRole('button',{name:'Gear',exact:true});
   const picker=page.getByRole('dialog',{name:'Wanted gear'});
   const open=async()=>{
    if(touch)await press(opener);
    else{await page.keyboard.down('g');await picker.waitFor();await page.keyboard.up('g');}
    await picker.waitFor();
    await picker.getByRole('button',{name:'Pulse sidearm',exact:true}).waitFor();
   };
   await open();
   if(shots)await page.screenshot({path:shots+'/after-'+width+'x'+height+'.png'});
   // Circle is real DOM geometry, not a rectangular menu painted on a screen.
   const measure=()=>picker.evaluate(d=>{
    const ring=d.querySelector('.bc-gear-ring'),r=ring.getBoundingClientRect(),bounds=d.getBoundingClientRect();
    const buttons=[...d.querySelectorAll('button')].filter(b=>!b.closest('[hidden]'));
    const problems=[];
    if(Math.abs(r.width-r.height)>1)problems.push('ring is not circular');
    if(d.scrollHeight>d.clientHeight+2)problems.push('wheel scrolls vertically');
    if(getComputedStyle(d).backgroundColor!=='rgba(0, 0, 0, 0)')problems.push('opaque rectangular dialog');
    const backdrop=getComputedStyle(d,'::backdrop').backgroundColor;
    if(!backdrop.startsWith('rgba(')||parseFloat(backdrop.split(',').at(-1))>.25)problems.push('world dimmed too much '+backdrop);
    const sectors=d.querySelectorAll('.bc-gear-sector').length,slots=d.querySelectorAll('.bc-gear-weapon-slot').length;
    if(sectors!==slots||slots<2)problems.push('wrong circular sectors');
    for(const b of buttons){
     const r=b.getBoundingClientRect(),t=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
     if(r.width<44||r.height<44)problems.push('small '+b.getAttribute('aria-label'));
     if(r.left<bounds.left-.5||r.right>bounds.right+.5||r.top<bounds.top-.5||r.bottom>bounds.bottom+.5)problems.push('clipped '+b.getAttribute('aria-label'));
     if(!b.disabled&&t!==b&&!b.contains(t))problems.push('covered '+b.getAttribute('aria-label'));
    }
    for(const [i,a] of buttons.entries())for(const b of buttons.slice(i+1)){
     const x=a.getBoundingClientRect(),y=b.getBoundingClientRect();
     if(x.left<y.right-.5&&y.left<x.right-.5&&x.top<y.bottom-.5&&y.top<x.bottom-.5)
       problems.push('overlap '+a.textContent+' / '+b.textContent);
    }
    const canvas=[...document.querySelectorAll('canvas')].some(c=>{const r=c.getBoundingClientRect();return r.width>100&&r.height>100&&getComputedStyle(c).visibility==='visible';});
    if(!canvas)problems.push('live city not visible');
    return {problems,backdrop,ring:[r.width,r.height],sectors,slots,buttons:buttons.map(b=>b.getAttribute('aria-label')||b.textContent),center:d.querySelector('.bc-gear-center-name')?.textContent};
   });
   const initial=await measure();
   A.deepEqual(initial.problems,[],JSON.stringify(initial));
   A.ok(initial.buttons.some(s=>s.startsWith('Spawn vehicle:')),'vehicle action included on outer arc');
   A.ok(initial.buttons.some(s=>s.includes('body armor')),'armor action included on outer arc');
   A.ok(initial.buttons.some(s=>s.startsWith('Ammo pack')),'ammo action included on outer arc');
   const center=()=>picker.locator('.bc-gear-center-name').textContent();
   const info=()=>picker.locator('.bc-gear-center-detail').textContent();
   const chosen=name=>picker.getByRole('button',{name,exact:true}).getAttribute('aria-pressed');
   const waitCenter=name=>picker.locator('.bc-gear-center-name').filter({hasText:name}).waitFor();
   if(!touch){
    // Existing desktop G hold and arrow/Enter mapping still select the actual gear.
    const labels=await picker.locator('.bc-gear-weapon-slot').evaluateAll(bs=>bs.map(b=>b.getAttribute('aria-label')));
    for(let i=0;i<labels.length;i++){
     const label=await page.evaluate(()=>document.activeElement?.getAttribute('aria-label'));
     if(label==='Pulse sidearm')break;
     await page.keyboard.press('ArrowRight');
    }
    await waitCenter('Pulse sidearm');
    A.match(await info(),/6 \/ 12 charges/,'live server kit displayed in highlighted center');
    await page.keyboard.press('Enter');await picker.waitFor({state:'hidden'});
    await page.getByRole('button',{name:'Fire',exact:true}).waitFor();
    await open();A.equal(await chosen('Pulse sidearm'),'true');
    await picker.getByRole('button',{name:'Frag grenade',exact:true}).hover();await waitCenter('Frag grenade');
    A.match(await info(),/2 left/,'grenade count from actual kit');
    await page.keyboard.press('Escape');await picker.waitFor({state:'hidden'});
    await open();A.equal(await chosen('Pulse sidearm'),'true','Escape is a neutral cancel');
    // Existing kit action remains a real server resupply, rather than a false UI button.
    await press(picker.getByRole('button',{name:/^Ammo pack/}));
    await picker.waitFor({state:'hidden'});
    await page.waitForFunction(()=>document.querySelector('.bc-wanted-ammo')?.textContent.includes('6 / 24'),null,{timeout:15000});
    await open();await waitCenter('Pulse sidearm');A.match(await info(),/6 \/ 24 charges/,'center updates from real resupply');
    await press(picker.getByRole('button',{name:/^Spawn vehicle:/}));
    await picker.waitFor({state:'hidden'});
    await page.waitForFunction(()=>document.querySelector('.bc-wanted-status')?.textContent.includes('preview, purchases off'),null,{timeout:30000});
    await open();
    const withVehicle=await measure();A.deepEqual(withVehicle.problems,[],JSON.stringify(withVehicle));
    A.ok(withVehicle.buttons.includes('Remove preview vehicle'),'fourth outer action remains visible and tappable');
    await press(picker.getByRole('button',{name:'Remove preview vehicle',exact:true}));
    await picker.waitFor({state:'hidden'});await open();
    A.equal(await picker.getByRole('button',{name:'Remove preview vehicle',exact:true}).count(),0);
    await press(picker.getByRole('button',{name:'Close',exact:true}));await picker.waitFor({state:'hidden'});
   }else{
    await press(picker.getByRole('button',{name:'Empty hands',exact:true}));await picker.waitFor({state:'hidden'});
    const drag=async(cancel='')=>{
     const r=await opener.boundingBox(),pt={x:r.x+r.width/2,y:r.y+r.height/2,id:7};
     const cdp=await context.newCDPSession(page);
     try{
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[pt]});
      await picker.waitFor();
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...pt,y:pt.y-56}]});
      await picker.getByRole('button',{name:'Practice baton',exact:true}).and(picker.locator('[data-drag-target]')).waitFor();
      await waitCenter('Practice baton');A.match(await info(),/Melee/);
      if(cancel==='aux'){
       const a=await picker.getByRole('button',{name:/^Ammo pack/}).boundingBox();
       await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...pt,x:a.x+a.width/2,y:a.y+a.height/2}]});
      }
      if(cancel==='outside'){
       const far=[{x:pt.x+185,y:pt.y},{x:pt.x-185,y:pt.y},{x:pt.x,y:pt.y+185},{x:pt.x,y:pt.y-185}]
         .find(p=>p.x>0&&p.x<width&&p.y>0&&p.y<height);
       A.ok(far,'outside drag point in actual viewport');
       await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...pt,...far}]});
       await waitCenter('Release to cancel');
      }else if(cancel){
       await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[pt]});await waitCenter('Release to cancel');
      }
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await picker.waitFor({state:'hidden'});
     }finally{await cdp.detach();}
    };
    await drag();await open();A.equal(await chosen('Practice baton'),'true','actual native up drag equips baton');
    await press(picker.getByRole('button',{name:'Close',exact:true}));await picker.waitFor({state:'hidden'});
    // Real drag across an auxiliary action then back to neutral never consumes
    // the kit, and releasing outside the virtual radius also cancels.
    const originalPacks=await page.evaluate(()=>window.__cityWanted.gearState().gear.packs);
    const actionCount=ops.filter(op=>op==='gear-resupply'||op==='gear-armor-toggle').length;
    await drag('aux');await open();A.equal(await chosen('Practice baton'),'true','neutral release keeps selection');
    await press(picker.getByRole('button',{name:'Close',exact:true}));await picker.waitFor({state:'hidden'});
    await drag('outside');await open();A.equal(await chosen('Practice baton'),'true','outside release keeps selection');
    const amp=await picker.getByRole('button',{name:/^Ammo pack/}).boundingBox();
    const target=await picker.getByRole('button',{name:'Pulse sidearm',exact:true}).boundingBox();
    const cdp=await context.newCDPSession(page);
    try{
     await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:amp.x+amp.width/2,y:amp.y+amp.height/2,id:8}]});
     await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:target.x+target.width/2,y:target.y+target.height/2,id:8}]});
     await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    }finally{await cdp.detach();}
    A.ok(await picker.isVisible(),'dragging off a tap-only kit action does not activate or close');
    A.equal(await page.evaluate(()=>window.__cityWanted.gearState().gear.packs),originalPacks,'no ammo pack consumed by either gesture');
    A.equal(ops.filter(op=>op==='gear-resupply'||op==='gear-armor-toggle').length,actionCount,'no auxiliary action on drag');
    A.equal(await chosen('Practice baton'),'true');
    await press(picker.getByRole('button',{name:'Pulse sidearm',exact:true}));await picker.waitFor({state:'hidden'});
    await page.getByRole('button',{name:'Fire',exact:true}).waitFor();
    await open();await waitCenter('Pulse sidearm');A.match(await info(),/6 \/ 12 charges/);
    await press(picker.getByRole('button',{name:'Close',exact:true}));await picker.waitFor({state:'hidden'});
   }
   A.ok(await page.evaluate(()=>window.__cityWanted.active),'closing wheel does not stand down');
   A.ok(!errors.length,errors.join('\n'));
   console.log(JSON.stringify({width,height,touch,initial,active:true}));
  }finally{await context.close();}
 }
}finally{await browser.close();}
