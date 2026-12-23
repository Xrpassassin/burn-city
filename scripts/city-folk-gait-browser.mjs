import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import WebSocket from 'ws';
import {mkdirSync} from 'node:fs';

const shots=process.env.SHOTS||'';
if(shots)mkdirSync(shots,{recursive:true});
import { POST } from '../client/js/city-wanted-rules.mjs';
import { indexBoxes, isMapped, segmentBlocked } from '../client/js/city-layout-core.mjs';

const origin=process.argv[2]||'http://127.0.0.1:8382';
const round1=n=>Math.round(n*10)/10;
function readLayout(){
  return new Promise((resolve,reject)=>{
    const sock=new WebSocket(origin.replace(/^http/,'ws')+'/?mode=city');
    const timer=setTimeout(()=>{sock.close();reject(new Error('welcome layout missing'));},8000);
    sock.on('error',reject);
    sock.on('message',raw=>{
      let m;try{m=JSON.parse(raw.toString());}catch{return;}
      if(m.t!=='w'||!m.fightLayout)return;
      clearTimeout(timer);sock.close();resolve(m.fightLayout);
    });
  });
}
function walkStart(view){
  const layout={...view,index:indexBoxes(view.boxes)};
  const clear=p=>isMapped(layout,p)&&[[0.6,0],[-0.6,0],[0,0.6],[0,-0.6]].every(([dx,dz])=>isMapped(layout,{x:round1(p.x+dx),y:0,z:round1(p.z+dz)}));
  const found=[];
  for(let dx=-8;dx<=8;dx+=0.5)for(let dz=-8;dz<=8;dz+=0.5){
    if(Math.hypot(dx,dz)>POST.range-1)continue;
    const start={x:round1(POST.x+dx),y:0,z:round1(POST.z+dz)};
    if(start.x<=-2||!clear(start))continue;
    let blocked=false,prev=start;
    for(let step=1;step<=28;step++){
      const next={x:round1(start.x-step*0.5),y:0,z:start.z};
      if(!clear(next)||segmentBlocked(layout.index,prev,next)){blocked=true;break;}
      prev=next;
      if(prev.x<-8)break;
    }
    if(!blocked&&prev.x<-8)found.push(start);
  }
  found.sort((a,b)=>Math.abs(a.z-POST.z)-Math.abs(b.z-POST.z)||Math.abs(a.x+2)-Math.abs(b.x+2));
  if(found.length)return found[0];
  throw new Error('no open westward walk from the marshal');
}

const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
  const start=walkStart(await readLayout());
  for(const [width,height,mobile] of [[960,640,false],[390,844,true]]){
    const ctx=await browser.newContext({viewport:{width,height},hasTouch:mobile,isMobile:mobile,deviceScaleFactor:1,serviceWorkers:'block'});
    await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(origin+'/?'+new URLSearchParams({mode:'explore',pos:start.x+','+start.z+',0',q:'low',noguide:'1',synccompile:'1',citysrv:origin}),{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.__cityWanted?.citywide&&window.__city?.avatar?.userData?.defaultAvatar?.ready,null,{timeout:120000});
    const press=l=>mobile?l.tap():l.click();
    await press(page.getByRole('button',{name:'Speak to Marshal Vale'}));
    await press(page.getByRole('button',{name:'Defy the marshal · opt into PvP'}));
    await page.getByRole('progressbar',{name:'Shield'}).waitFor();
    await page.evaluate(async()=>{
      const {Hero}=await import('/undercroft/hero.js');
      const play=Hero.prototype.play;
      window.motionSamples=[];
      Hero.prototype.play=function(name,args){
        if(this.root.parent===window.__city.avatar&&window.motionSamples.length<1200){
          const a=window.__city.avatar;
          window.motionSamples.push({name,rate:args?.speed??1,speed:a.userData.groundSpeed??0,t:performance.now(),x:window.__city.P.pos.x,z:window.__city.P.pos.z,fade:this.poseBlend.duration,weights:[...this.poseBlend.active.keys()].map(a=>a.getEffectiveWeight())});
        }
        return play.call(this,name,args);
      };
    });
    await page.waitForTimeout(800);
    const before=await page.evaluate(()=>window.__city.P.pos.x);
    if(mobile){
      const cdp=await ctx.newCDPSession(page);const b=await page.locator('#joy').boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-40,y,id:1}]});
      await page.waitForFunction(x=>window.__city.P.pos.x<x-3,before,{timeout:20000});
      if(shots)await page.screenshot({path:shots+'/gait-'+width+'.png'});
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    }else{
      await page.keyboard.down('KeyA');
      await page.waitForFunction(x=>window.__city.P.pos.x<x-3,before,{timeout:20000});
      if(shots)await page.screenshot({path:shots+'/gait-'+width+'.png'});
      await page.keyboard.up('KeyA');
    }
    await page.waitForFunction(()=>window.motionSamples.some(s=>s.name==='Idle'&&s.x< -4),null,{timeout:15000});
    const out=await page.evaluate(()=>({samples:window.motionSamples,after:__city.P.pos.toArray(),model:__city.avatar.userData.avatarSkin.model}));
    const moving=out.samples.filter(s=>s.speed>3.5);
    assert(moving.length>=4,'actual gait samples missing');
    assert(moving.every(s=>s.name==='Running_A'&&s.rate>=.65&&s.rate<1.4),'5 m/s city movement must use natural jog, not sped-up walk: '+JSON.stringify(moving));
    assert.ok(Math.hypot(out.after[0]-start.x,out.after[2]-start.z)>3,'actual movement preserved');
    assert.deepEqual(errors,[]);
    assert(out.samples.some(s=>s.name==='Idle'),'idle missing');
    console.log(JSON.stringify({viewport:[width,height],model:out.model,moving: moving.slice(-12),idle:out.samples.filter(s=>s.name==='Idle').slice(-3),errors}));
    if(mobile){
      // Return east along the same clear street. A partial stick displacement
      // uses measured speed rather than the input's generic Walk label.
      const cdp=await ctx.newCDPSession(page),b=await page.locator('#joy').boundingBox();
      const x=b.x+b.width/2,y=b.y+b.height/2;
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});
      const analog=[];
      for(const [dx,min,max,clip] of [[16,1.45,1.75,'Walking_A'],[33,3.1,3.5,'Running_A'],[24,2.25,2.55,'Running_A'],[23,2.15,2.49,'Running_A'],[16,1.45,1.75,'Walking_A']]){
        const start=await page.evaluate(()=>({index:motionSamples.length,x:__city.P.pos.x}));
        await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+dx,y,id:1}]});
        await page.waitForFunction(({i,min,max})=>{
          const samples=motionSamples.slice(i).slice(-4);
          return samples.length===4&&samples.every(s=>s.speed>=min&&s.speed<=max);
        },{i:start.index,min,max},{timeout:20000});
        const samples=await page.evaluate(i=>motionSamples.slice(i),start.index);
        const settled=samples.slice(-4);
        const changes=samples.filter((s,i)=>i&&s.name!==samples[i-1].name);
        assert(settled.every(s=>s.name===clip),'stable analog gait: '+JSON.stringify({dx,clip,settled}));
        assert(changes.length<=1,'unexpected gait restart: '+JSON.stringify({dx,changes}));
        assert(samples.every(s=>Math.abs(s.weights.reduce((n,w)=>n+w,0)-1)<.01),'crossfade weight dropped or overlaid');
        assert(settled.at(-1).x>start.x,'analog movement should progress');
        analog.push({dx,clip,speed:settled.at(-1).speed,changes:changes.map(s=>s.name),distance:settled.at(-1).x-start.x});
      }
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await page.waitForFunction(()=>motionSamples.at(-1)?.name==='Idle',null,{timeout:15000});
      console.log(JSON.stringify({viewport:[width,height],analog}));
      assert.deepEqual(errors,[]);
    }
    const beforeStandDown=await page.evaluate(()=>window.__city.P.pos.toArray());
    await press(page.getByRole('button',{name:'Stand down',exact:true}));
    await page.waitForFunction(()=>!window.__cityWanted.active,null,{timeout:15000});
    const end=await page.evaluate(()=>window.__city.P.pos.toArray());
    assert.ok(Math.hypot(end[0]-beforeStandDown[0],end[2]-beforeStandDown[2])<.5,'standing down does not teleport');
    await ctx.close();
  }
}finally{await browser.close();}
