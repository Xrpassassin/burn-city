// INFAMOUS HUD on phones: the panel and its buttons must never cover a mobile control
// (joystick, jump/run/use, Board/Web gear, menus, wallet chip, vehicle controls), in portrait and landscape.
// Also checks that touches on the panel's empty area pass through to the game.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const base=process.argv[2]||process.env.CITY_URL||'http://127.0.0.1:8382';
const shots=process.env.SHOTS||'';
if(shots)mkdirSync(shots,{recursive:true});
const devices=[['iPhone SE',375,667],['iPhone 13/14',390,844],['Android large',412,915]];
const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
let failures=0;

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
    for(const e of document.body.querySelectorAll('button,a,input,select,[role=button],#joy,#knob,#touch>*,[data-mobile-controls] button')){
      if(e.closest('.bc-wanted-panel')||e.matches(skip)||e.closest('[hidden]'))continue;
      if(!visible(e)||getComputedStyle(e).pointerEvents==='none')continue;
      controls.push({name:name(e),box:box(e)});
    }
    const hit=r=>{const inter=(a,b)=>a.x<b.x+b.w-0.5&&b.x<a.x+a.w-0.5&&a.y<b.y+b.h-0.5&&b.y<a.y+a.h-0.5;return inter;};
    const overlaps=[]; const inter=hit();
    for(const p of parts) for(const c of controls) if(inter(p.box,c.box)) overlaps.push(p.name+' overlaps '+c.name+' '+JSON.stringify([p.box,c.box].map(b=>[b.x,b.y,b.w,b.h].map(Math.round))));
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
    const buttons=panelShown?[...panel.querySelectorAll('button')].filter(b=>!b.hidden&&visible(b)).map(b=>b.textContent.trim()):[];
    return {panelShown,active:panel?.dataset.active,overlaps,covered,through,buttons,controls:controls.map(c=>c.name)};
  });
}

try{
  for(const [dev,w,h] of devices) for(const orient of ['portrait','landscape']){
    const [width,height]=orient==='portrait'?[w,h]:[h,w];
    const label=dev+' '+orient+' '+width+'x'+height;
    const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width,height},hasTouch:true,isMobile:true,deviceScaleFactor:2});
    await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
    const page=await ctx.newPage();
    const errors=[]; page.on('pageerror',e=>errors.push(e.message));
    try{
      await page.goto(base+'/?'+new URLSearchParams({mode:'explore',pos:'-104,-5,0',q:'low',noguide:'1',citysrv:base}),{waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>window.__cityWanted?.citywide&&window.__city?.P?.onGround,null,{timeout:120000});
      const press=l=>l.tap();
      const settings=page.getByRole('button',{name:'Settings',exact:true});
      if(await settings.isVisible()){ await press(settings); await press(page.getByRole('tab',{name:'Destinations',exact:true})); }
      else await press(page.getByRole('button',{name:'Movement and games',exact:true}));
      await press(page.locator('[data-city-action="infamous"]'));
      await page.getByRole('dialog',{name:'Start INFAMOUS'}).waitFor();
      await press(page.getByRole('button',{name:'Become INFAMOUS',exact:true}));
      await page.waitForFunction(()=>window.__cityWanted.active,null,{timeout:15000});
      await page.waitForTimeout(3500);
      const states=[];
      states.push(['wanted',await measure(page)]);
      // Feedback line shown (patrol message) makes the panel taller for a moment.
      await page.waitForTimeout(300);
      if(shots&&dev==='iPhone 13/14') await page.screenshot({path:shots+'/infamous-mobile-'+orient+'.png'});
      // Rotate the phone while wanted.
      const [rw,rh]=orient==='portrait'?[h,w]:[w,h];
      await page.setViewportSize({width:rw,height:rh});
      await page.waitForTimeout(5000);
      states.push(['wanted after rotate',await measure(page)]);
      const problems=[];
      for(const [state,m] of states){
        if(!m.panelShown||m.active!=='true') problems.push(state+': INFAMOUS panel not shown as wanted');
        if(!m.buttons.includes('Stand down')||!m.buttons.some(b=>/Attack|Fire/.test(b))) problems.push(state+': fight buttons missing '+JSON.stringify(m.buttons));
        for(const k of ['overlaps','covered','through']) for(const p of m[k]) problems.push(state+': '+p);
      }
      if(problems.length){failures++;console.log('FAIL '+label+'\n  '+problems.join('\n  '));}
      else console.log('ok   '+label+' · buttons '+JSON.stringify(states[0][1].buttons)+' · controls checked '+states[0][1].controls.length);
    }catch(e){failures++;console.log('FAIL '+label+': '+e.message+(errors.length?' | '+errors.join(' | '):''));}
    await ctx.close();
  }
}finally{await browser.close();}
if(failures){console.log(failures+' viewport(s) failed');process.exit(1);}
console.log('INFAMOUS mobile HUD stays clear of every mobile control');
