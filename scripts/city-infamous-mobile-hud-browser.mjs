// INFAMOUS HUD on phones: the panel and its buttons must never cover a mobile control
// (joystick, jump/run/use, Board/Web gear, menus, wallet chip, vehicle controls), in portrait and landscape.
// Also checks that touches on the panel's empty area pass through to the game.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { CITY_CURB_FLEET } from '../client/js/city-curb-fleet.mjs';
import { INFAMOUS_VEHICLES } from '../client/js/infamous-vehicle-catalog.mjs';

const base=process.argv[2]||process.env.CITY_URL||'http://127.0.0.1:8382';
const shots=process.env.SHOTS||'';
if(shots)mkdirSync(shots,{recursive:true});
const devices=[['iPhone SE',375,667],['iPhone 13/14',390,844],['Android large',412,915]];
const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
let failures=0;
const pickedDevices=devices.filter(d=>!process.env.HUD_DEVICE||d[0]===process.env.HUD_DEVICE),pickedOrientations=['portrait','landscape'].filter(o=>!process.env.HUD_ORIENTATION||o===process.env.HUD_ORIENTATION);
assert.ok(pickedDevices.length&&pickedOrientations.length,'valid requested HUD test viewport(s)');

async function measure(page){
  return page.evaluate(()=>{
    const visible=e=>{
      const r=e.getBoundingClientRect(); if(r.width<2||r.height<2)return false;
      for(let p=e;p;p=p.parentElement){const c=getComputedStyle(p); if(c.visibility==='hidden'||c.display==='none'||+c.opacity===0)return false;}
      return true;
    };
    const name=e=>e.tagName.toLowerCase()+(e.id?'#'+e.id:'')+(typeof e.className==='string'&&e.className.trim()?'.'+e.className.trim().split(/\s+/).join('.'):'');
    const box=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};};
    const panel=document.querySelector('.bc-wanted-panel');
    const panelShown=!!panel&&!panel.hidden&&visible(panel);
    const parts=[];
    if(panelShown){
      parts.push({name:'panel',box:box(panel)});
      for(const b of panel.querySelectorAll('button')) if(!b.hidden&&visible(b)) parts.push({name:'panel button "'+b.textContent.trim()+'"',box:box(b),button:b});
    }
    const controls=[];
    const skip='#labels,#labels *,#ptags,#ptags *,canvas,.bc-gear-wheel,.bc-gear-wheel *';
    for(const e of document.body.querySelectorAll('button,a,input,select,[role=button],#joy,#knob,#prompt,#bcNotifyLane .toast,#touch>*,[data-mobile-controls] button')){
      if(e.closest('.bc-wanted-panel')||e.matches(skip)||e.closest('[hidden]'))continue;
      if(!visible(e)||getComputedStyle(e).pointerEvents==='none')continue;
      controls.push({name:name(e),box:box(e)});
    }
    const inter=(a,b)=>a.x<b.x+b.w-0.5&&b.x<a.x+a.w-0.5&&a.y<b.y+b.h-0.5&&b.y<a.y+a.h-0.5;
    const overlaps=[];
    for(const p of parts) for(const c of controls) if(inter(p.box,c.box)) overlaps.push(p.name+' overlaps '+c.name+' '+JSON.stringify([p.box,c.box].map(b=>[b.x,b.y,b.w,b.h].map(Math.round))));
    const actions=parts.filter(p=>p.button);
    for(const [i,a] of actions.entries()) for(const b of actions.slice(i+1))
      if(inter(a.box,b.box)) overlaps.push(a.name+' overlaps '+b.name);
    // Panel buttons must receive their own taps (not be covered by another control).
    const covered=[];
    for(const b of panelShown?panel.querySelectorAll('button'):[]){
      if(b.hidden||!visible(b))continue;
      const r=b.getBoundingClientRect(), t=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
      if(!(t===b||b.contains(t))) covered.push('"'+b.textContent.trim()+'" covered by '+(t?name(t):'nothing'));
    }
    // Empty panel area must pass touches through to whatever is underneath (the game).
    const through=[];
    if(panelShown){
      const r=panel.getBoundingClientRect();
      const buttons=[...panel.querySelectorAll('button')].filter(b=>!b.hidden&&visible(b)).map(b=>b.getBoundingClientRect());
      const onButton=(x,y)=>buttons.some(b=>x>=b.left-2&&x<=b.right+2&&y>=b.top-2&&y<=b.bottom+2);
      for(const [fx,fy] of [[.5,.12],[.08,.12],[.92,.12],[.5,.5],[.04,.9],[.96,.9],[.5,.92]]){
        const x=r.x+r.width*fx,y=r.y+r.height*fy;
        if(onButton(x,y))continue;
        const t=document.elementFromPoint(x,y);
        if(t&&(t===panel||panel.contains(t))) through.push('panel catches touch at '+Math.round(x)+','+Math.round(y)+' ('+name(t)+')');
      }
      if(getComputedStyle(panel).pointerEvents!=='none') through.push('panel pointer-events is '+getComputedStyle(panel).pointerEvents);
    }
    // A visible button box is insufficient: the actual text must paint.
    const illegible=[];
    const readable=e=>{
      if(!e||!visible(e))return false;
      const walker=document.createTreeWalker(e,NodeFilter.SHOW_TEXT);
      let node;while((node=walker.nextNode())){
        if(!node.textContent.trim())continue;
        const range=document.createRange();range.selectNodeContents(node);
        const r=range.getBoundingClientRect();
        if(r.width<1||r.height<1)return false;
      }
      return !!e.textContent.trim();
    };
    if(panelShown&&panel.dataset.active==='true'){
      for(const e of panel.querySelectorAll('.bc-infamous-title,.bc-wanted-gauges label,.bc-wanted-status,button,.bc-wanted-ammo')){
        if(e.matches('button,.bc-wanted-ammo')&&!visible(e))continue;
        if(!readable(e))illegible.push(name(e)+': '+e.textContent.trim());
      }
    }
    const status=panel?.querySelector('.bc-wanted-status');
    const statusText=status?.textContent||'';
    const hudShape=panelShown?{
      panel:box(panel),area:box(panel).w*box(panel).h/(innerWidth*innerHeight),
      centerClear:!parts.some(p=>inter(p.box,{x:innerWidth/2-12,y:innerHeight/2-12,w:24,h:24})),
      edge:parseFloat(getComputedStyle(panel).borderInlineStartWidth),
      topBorder:parseFloat(getComputedStyle(panel).borderTopWidth),
      shadow:getComputedStyle(panel).boxShadow,
      reserved:window.__bcNotify?.reserved?.().some(a=>{const b=box(panel);return Math.abs(a.x-b.x)<.5&&Math.abs(a.y-b.y)<.5&&Math.abs(a.width-b.w)<.5&&Math.abs(a.height-b.h)<.5})||false,
      vitals:[...panel.querySelectorAll('.bc-wanted-gauges progress')].filter(visible).map(e=>({
        name:e.getAttribute('aria-label'),height:box(e).h,fill:getComputedStyle(e).getPropertyValue('--vital').trim()
      }))
    }:null;
    const buttons=panelShown?[...panel.querySelectorAll('button')].filter(b=>!b.hidden&&visible(b)).map(b=>b.textContent.trim()):[];
    const use=document.querySelector('#tUse');
    const useBox=use?.getBoundingClientRect();
    const useTarget=useBox&&document.elementFromPoint(useBox.x+useBox.width/2,useBox.y+useBox.height/2);
    const prompt=document.querySelector('#prompt'),promptBox=prompt?.getBoundingClientRect();
    const promptVisible=!!prompt&&visible(prompt),promptTarget=promptBox&&document.elementFromPoint(promptBox.x+promptBox.width/2,promptBox.y+promptBox.height/2);
    return {hudShape,promptVisible,promptTappable:promptVisible&&prompt.contains(promptTarget),useHot:use?.classList.contains('hot'),useTappable:!!use&&visible(use)&&use.contains(useTarget),panelShown,active:panel?.dataset.active,overlaps,covered,through,illegible,statusText,buttons,controls:controls.map(c=>c.name)};
  });
}

try{
  for(const [dev,w,h] of pickedDevices) for(const orient of pickedOrientations){
    const [width,height]=orient==='portrait'?[w,h]:[h,w];
    const label=dev+' '+orient+' '+width+'x'+height;
    const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width,height},hasTouch:true,isMobile:true,deviceScaleFactor:2});
    await ctx.routeWebSocket(url => url.origin !== base.replace(/^http/, 'ws'), socket => socket.close());
    await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
    const page=await ctx.newPage();
    const errors=[],curbClaims=[]; page.on('pageerror',e=>errors.push(e.message));
    page.on('websocket',ws=>ws.on('framesent',({payload})=>{try{const m=JSON.parse(payload);if(m.t==='cv'&&m.op.startsWith('claim'))curbClaims.push(m);}catch{}}));
    try{
      const bay=CITY_CURB_FLEET.find(b=>b.id==='curb-28');
      const curbX=bay.x+Math.cos(bay.yaw)*2.15,curbZ=bay.z-Math.sin(bay.yaw)*2.15;
      await page.goto(base+'/?'+new URLSearchParams({mode:'explore',pos:curbX+','+curbZ+',0',q:'low',noguide:'1',traffic:'1',citysrv:base}),{waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>window.__cityWanted?.citywide&&window.__city?.P?.onGround,null,{timeout:120000});
      const press=l=>l.tap();
      const settings=page.getByRole('button',{name:'Settings',exact:true});
      if(await settings.isVisible()){ await press(settings); await press(page.getByRole('tab',{name:'Destinations',exact:true})); }
      else await press(page.getByRole('button',{name:'Movement and games',exact:true}));
      await press(page.locator('[data-city-action="infamous"]'));
      await page.getByRole('dialog',{name:'Start INFAMOUS'}).waitFor();
      await press(page.getByRole('button',{name:'Become INFAMOUS',exact:true}));
      await page.waitForFunction(()=>window.__cityWanted.active,null,{timeout:15000});
      // The first patrol event can arrive after the local active flag. Wait for
      // the actual steady-state line instead of assuming a wall-clock delay.
      await page.waitForFunction(()=>document.querySelector('.bc-wanted-status')?.textContent==='Wanted · patrol pursuing',null,{timeout:15000});
      const initial=await measure(page);
      assert.ok(initial.buttons.includes('Attack'),'default Attack is visible');
      assert.deepEqual(initial.illegible,[],'default HUD must render its text');
      assert.match(initial.statusText,/patrol pursuing/i);
      await press(page.getByRole('button',{name:'Gear',exact:true}));
      const picker=page.getByRole('dialog',{name:'Wanted gear'});
      await picker.waitFor();
      const readGearLayout=()=>picker.evaluate(d=>{
        const bounds=d.getBoundingClientRect(),problems=[];
        const all=[...d.querySelectorAll('button')].filter(b=>!b.closest('[hidden]'));
        if(d.scrollHeight>d.clientHeight+2)problems.push('gear requires vertical scrolling');
        for(const b of all){
          const r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2,t=document.elementFromPoint(x,y);
          if(r.width<44||r.height<44)problems.push(b.textContent+' smaller than 44px');
          if(r.top<Math.max(0,bounds.top)||r.bottom>Math.min(innerHeight,bounds.bottom)+.5||r.left<Math.max(0,bounds.left)||r.right>Math.min(innerWidth,bounds.right)+.5)problems.push(b.textContent+' clipped');
          if(!b.disabled&&t!==b&&!b.contains(t))problems.push(b.textContent+' not tappable');
        }
        for(const [i,a] of all.entries())for(const b of all.slice(i+1)){
          const x=a.getBoundingClientRect(),y=b.getBoundingClientRect();
          if(x.left<y.right-.5&&y.left<x.right-.5&&x.top<y.bottom-.5&&y.top<x.bottom-.5)problems.push(a.textContent+' overlaps '+b.textContent);
        }
        const names=all.map(b=>b.getAttribute('aria-label')||b.textContent.trim());
        return {problems,names};
      });
      const gearLayout=await readGearLayout();
      assert.ok(gearLayout.names.includes('Weapons')&&gearLayout.names.includes('Vehicles'),'separate explicit gear tabs');
      assert.ok(gearLayout.names.some(n=>n.startsWith('Ammo pack'))&&gearLayout.names.some(n=>n.includes('body armor')),'all weapon kit actions shown');
      assert.deepEqual(gearLayout.problems,[],label+' full weapon layout fits and is tappable');
      const beforeVehicle=await page.evaluate(()=>window.__cityWanted.gearState());
      await press(picker.getByRole('tab',{name:'Vehicles',exact:true}));
      const vehicleLayout=await readGearLayout();
      assert.deepEqual(vehicleLayout.problems,[],label+' full vehicle layout fits and is tappable');
      assert.ok(INFAMOUS_VEHICLES.every(spec=>vehicleLayout.names.includes(spec.label)),'all existing preview choices stay visible');
      const selected=INFAMOUS_VEHICLES[1];
      await press(picker.getByRole('button',{name:selected.label,exact:true}));
      assert.equal(await page.evaluate(()=>window.__cityWanted.gearState().selectedVehicle),selected.sku,'native tab selection picks exact model');
      assert.equal(await page.evaluate(()=>window.__cityWanted.gearState().spawned),beforeVehicle.spawned,'selection alone cannot spawn');
      await press(picker.getByRole('tab',{name:'Weapons',exact:true}));
      if(shots&&dev==='iPhone SE') await page.screenshot({path:shots+'/infamous-gear-'+orient+'.png'});
      if(dev==='iPhone SE'&&orient==='landscape'){
        await press(picker.getByRole('button',{name:'Empty hands',exact:true}));
        const opener=page.getByRole('button',{name:'Gear',exact:true}),r=await opener.boundingBox(),pt={x:r.x+r.width/2,y:r.y+r.height/2,id:7};
        const cdp=await ctx.newCDPSession(page);
        try{
          await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[pt]});
          await picker.waitFor();
          await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...pt,y:pt.y-56}]});
          await picker.locator('button[data-drag-target]').filter({hasText:'Practice baton'}).waitFor();
          await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
          await picker.waitFor({state:'hidden'});
        }finally{await cdp.detach();}
        await press(opener);
        assert.equal(await picker.getByRole('button',{name:'Practice baton',exact:true}).getAttribute('aria-pressed'),'true','native directional drag still equips');
      }
      await press(page.getByRole('button',{name:'Pulse sidearm',exact:true}));
      await page.getByRole('button',{name:'Reload',exact:true}).waitFor();
      await page.waitForTimeout(3500);
      // Spawn beside an actual curb interaction so USE is hot when Fire is shown.
      await page.waitForFunction(id=>window.__traffic?.loaners?.cars.some(c=>c.publicId===id&&c.on),bay.id);
      await page.waitForFunction(()=>document.getElementById('prompt').textContent.includes('Take ')&&document.getElementById('tUse').classList.contains('hot'));
      const states=[],compactStates=[];
      states.push(['wanted',await measure(page)]);
      // Feedback line shown (patrol message) makes the panel taller for a moment.
      await page.waitForTimeout(300);
      if(shots&&dev==='iPhone 13/14') await page.screenshot({path:shots+'/infamous-mobile-'+orient+'.png'});
      // Rotate the phone while wanted.
      const [rw,rh]=orient==='portrait'?[h,w]:[w,h];
      await page.setViewportSize({width:rw,height:rh});
      await page.waitForTimeout(5000);
      states.push(['wanted after rotate',await measure(page)]);
      // The previous three handset sizes remain cold-entry tested above.
      // Exercise the smaller 320px and short 750×342 layouts on the SAME
      // active server-owned player, with actual responsive DOM/USE controls.
      if(dev==='iPhone 13/14'&&orient==='portrait'){
        for(const [ww,hh] of [[320,568],[750,342]]){
          await page.setViewportSize({width:ww,height:hh});
          await page.waitForTimeout(5000);
          const m=await measure(page);
          compactStates.push(['wanted compact '+ww+'×'+hh,m]);
          if(shots)await page.screenshot({path:shots+'/infamous-compact-'+ww+'x'+hh+'.png'});
          await press(page.getByRole('button',{name:'Gear',exact:true}));
          await picker.waitFor();
          const layouts=await readGearLayout();
          assert.ok(layouts.names.includes('Weapons')&&layouts.names.includes('Vehicles'),'compact real radial gear opens');
          assert.deepEqual(layouts.problems,[],'compact actual radial choices remain reachable '+ww+'×'+hh);
          await press(picker.getByRole('button',{name:'Pulse sidearm',exact:true}));
          await picker.waitFor({state:'hidden'});
          // The compact optic buttons must be live camera controls, not just
          // boxes that happen to miss the Web column. Tap/release natively.
          const priorSight=await page.evaluate(()=>window.__cityWanted.combat.sight);
          await press(page.locator('.bc-wanted-sight'));
          await page.waitForFunction(before=>window.__cityWanted.combat.sight!==before,priorSight);
          await press(page.locator('.bc-wanted-aim'));
          await page.waitForFunction(()=>window.__cityWanted.combat.manualAds);
          await press(page.locator('.bc-wanted-aim'));
          await page.waitForFunction(()=>!window.__cityWanted.combat.manualAds);
          await press(page.locator('.bc-wanted-strike'));
          await page.waitForFunction(()=>window.__cityWanted.combat.state().kind==='shot');
          if(ww===320){
            const joy=await page.locator('#joy').boundingBox(),before=await page.evaluate(()=>window.__city.P.pos.toArray());
            const j={x:joy.x+joy.width/2,y:joy.y+joy.height/2,id:33},cdp=await ctx.newCDPSession(page);
            try{
              await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[j]});
              await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...j,y:j.y+16}]});
              await page.waitForFunction(a=>window.__city.input.joy.id!==null&&Math.hypot(window.__city.P.pos.x-a[0],window.__city.P.pos.z-a[2])>.10,before,{timeout:12000});
            }finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}
            await page.waitForFunction(()=>window.__city.input.joy.id===null&&document.getElementById('tUse').classList.contains('hot'));
          }
        }
        await page.setViewportSize({width:rw,height:rh});
        await page.waitForTimeout(5000);
      }
      // Already opted in: one USE must directly claim the exact same car.
      await press(page.locator('#tUse'));
      await page.waitForFunction(()=>window.__traffic?.loaners?.label?.startsWith('Exit '));
      assert.deepEqual(curbClaims,[{t:'cv',op:'claim-active',id:bay.id}],label+' one action during the existing pursuit');
      await page.waitForTimeout(3000);
      states.push(['driving',await measure(page)]);
      await press(page.getByRole('button',{name:'Stand down',exact:true}));
      await page.waitForFunction(()=>!window.__cityWanted.active&&!window.__traffic?.loaners?.active);
      const problems=[];
      for(const [state,m] of [...states,...compactStates]){
        if(!m.panelShown||m.active!=='true') problems.push(state+': INFAMOUS panel not shown as wanted');
        // Seated controls intentionally omit inoperable combat actions; the
        // native re-entry regression separately proves selected gear returns on foot.
        const expectedDriving=m.buttons.length===1&&m.buttons[0]==='Stand down';
        const expectedFoot=m.buttons.includes('Stand down')&&m.buttons.includes('Reload')&&m.buttons.includes('Fire');
        if(!(state==='driving'?expectedDriving:expectedFoot)) problems.push(state+': unexpected fight buttons '+JSON.stringify(m.buttons));
        if(!m.useHot||!m.useTappable) problems.push(state+': contextual USE not tappable');
        if(m.promptVisible&&!m.promptTappable)problems.push(state+': context prompt covered');
        const shape=m.hudShape;
        if(!shape||!shape.centerClear||shape.area>.18||shape.edge!==2||shape.topBorder!==0||shape.shadow!=='none'||!shape.reserved)
          problems.push(state+': HUD should be compact, edge-mounted, and clear of centre '+JSON.stringify(shape));
        if(!shape||!shape.vitals.some(v=>v.name==='Health'&&v.fill==='#f4905b'&&v.height<=6.5)
          ||!shape.vitals.some(v=>v.name==='Shield'&&v.fill==='#75cbe4'&&v.height<=6.5))
          problems.push(state+': health/shield physical bar colors or size incorrect '+JSON.stringify(shape?.vitals));
        for(const id of ['#joy','#tJump','#tRun']) if(!m.controls.some(c=>c.startsWith('div'+id)||c.startsWith('button'+id))) problems.push(state+': missing '+id);
        for(const k of ['overlaps','covered','through','illegible']) for(const p of m[k]) problems.push(state+': '+p);
      }
      if(!/driving/i.test(states[2][1].statusText))problems.push('driving: no vehicle status: '+states[2][1].statusText);
      for(const error of errors)problems.push('page error: '+error);
      if(problems.length){failures++;console.log('FAIL '+label+'\n  '+problems.join('\n  '));}
      else console.log('ok   '+label+' · buttons '+JSON.stringify(states[0][1].buttons)+' · controls checked '+states[0][1].controls.length);
    }catch(e){failures++;console.log('FAIL '+label+': '+e.message+(errors.length?' | '+errors.join(' | '):''));}
    await ctx.close();
  }
}finally{await browser.close();}
if(failures){console.log(failures+' viewport(s) failed');process.exit(1);}
console.log('INFAMOUS mobile HUD stays clear of every mobile control');
