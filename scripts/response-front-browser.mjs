import assert from 'node:assert/strict';
import {readFileSync,mkdirSync} from 'node:fs';
import {chromium} from 'playwright';
const origin=new URL(process.argv[2]).origin;
assert.equal(new URL(origin).hostname,'127.0.0.1');
const shots=process.env.RESPONSE_SHOTS;assert.ok(shots);mkdirSync(shots,{recursive:true});
const src=readFileSync(new URL('../client/js/events.js',import.meta.url),'utf8');
// Exact pre-fascia runtime, restored only in the isolated browser fixture.
const baseline=src.replace(/\/\/ Static \+Z fascia[\s\S]*?(?=const MODELS =)/,'').replace(/, \.\.\.cabFront\((true|false)\)/g,'');
assert.notEqual(baseline,src);
const snapshots=new Map(['/data.js','/launchpad.js'].map(p=>[p,readFileSync(new URL('../client'+p,import.meta.url))]));
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 for(const touch of [false,true]){
  const label=touch?'phone':'desktop',prior=new Map();
  for(const enabled of [false,true]){
   const ctx=await browser.newContext({viewport:touch?{width:390,height:844}:{width:1024,height:680},deviceScaleFactor:1,hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
   try{
    await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();if(u.pathname==='/js/events.js'&&!enabled)return r.fulfill({contentType:'application/javascript',body:baseline});if(snapshots.has(u.pathname))return r.fulfill({contentType:'application/javascript',body:snapshots.get(u.pathname)});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue();});
    await ctx.routeWebSocket('**/*',s=>s.close());
    await ctx.addInitScript(()=>{let seed=0x936a77b1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296;}});
    const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
    p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|^citylife |^cityevents /i.test(m.text()))errors.push(m.text());});
    await p.goto(origin+'/?q=low&synccompile=1&live=0&noaegis=1&noguide=1&skybox=0&space=0&shot=1&debug=1&weather=clear&tod=.42',{waitUntil:'domcontentloaded',timeout:120000});
    await p.waitForFunction(()=>window.__ready&&window.__cityLife?.ready&&window.__cityLife.fire&&window.__cityLife.ems&&window.__cityEvents?.trigger&&getComputedStyle(document.querySelector('#loader')).visibility==='hidden',null,{timeout:180000});
    for(const kind of ['fire','ems']){
      const view=await p.evaluate(async ({kind,touch})=>{
        const T=await import('three'),c=window.__city,s=window.__cityLife[kind],b=s.bays[0],ev=c.S.getObjectByName('cityevents');
        const g=ev.children.find(v=>v.isGroup&&Math.hypot(v.position.x-b.x,v.position.z-b.z)<.01&&Math.abs(v.rotation.y-b.yaw)<.01);
        if(!g)throw Error('actual parked vehicle missing');
        const body=g.children[0];g.updateMatrixWorld(true);
        const local=(x,y,z)=>g.localToWorld(new T.Vector3(x,y,z));
        const fire=kind==='fire',nose=fire?4.5:3.11,y=fire?1.34:1.11,w=fire?2.4:2.1;
        const target=local(0,1.45,nose-.4),cam=local(touch?2.5:3.1,3.4,nose+6.8);
        c.orbit.autoRotate=false;c.orbit.target.copy(target);c.C.position.copy(cam);c.orbit.update();c.C.updateMatrixWorld(true);
        let draws=0;const old=body.onAfterRender;body.onAfterRender=function(...a){draws++;old?.apply(this,a);};
        await new Promise(resolve=>{let frames=0;const pre=window.__preRender||(window.__preRender=[]);const sample=()=>{if(++frames>4){pre.splice(pre.indexOf(sample),1);resolve();}};pre.push(sample);});
        body.onAfterRender=old;
        const r=c.R.domElement.getBoundingClientRect();
        const coords=(x,y,z)=>{const v=local(x,y,z).project(c.C);return [(v.x+1)*r.width/2+r.left,(1-v.y)*r.height/2+r.top];};
        const lamp=side=>coords(side*(w*.36-.045),y,nose+.025);
        const points=[lamp(-1),lamp(1),coords(0,y,nose+.026),coords(0,.64,nose+.027),coords(0,fire?2.42:1.77,(fire?4.5:3)+.019)];
        return {points,draws,children:g.children.length,triangles:body.geometry.attributes.position.count/3,position:g.position.toArray(),yaw:g.rotation.y,camera:c.C.position.toArray()};
      },{kind,touch});
      assert.ok(view.draws>0);assert.equal(view.children,3);
      assert.equal(view.triangles,kind==='fire'?(enabled?600:420):(enabled?400:220));
      const png=await p.screenshot({path:shots+'/'+label+'-'+kind+'-'+(enabled?'after':'before')+'.png'});
      const pixels=await p.evaluate(async ({base64,points})=>{
        const raw=Uint8Array.from(atob(base64),c=>c.charCodeAt(0)),bmp=await createImageBitmap(new Blob([raw],{type:'image/png'})),cv=document.createElement('canvas');
        cv.width=bmp.width;cv.height=bmp.height;const g=cv.getContext('2d');g.drawImage(bmp,0,0);bmp.close();
        return points.map(([x,y])=>{x=Math.round(x);y=Math.round(y);if(x<3||y<3||x>=cv.width-3||y>=cv.height-3)return null;const a=g.getImageData(x-1,y-1,3,3).data;return [0,1,2].map(k=>Math.round(Array.from({length:9},(_,i)=>a[4*i+k]).reduce((n,v)=>n+v,0)/9));});
      },{base64:png.toString('base64'),points:view.points});
      if(!enabled)prior.set(kind,{view,pixels});
      else{
        const b=prior.get(kind);assert.deepEqual(view.position,b.view.position);assert.equal(view.yaw,b.view.yaw);assert.deepEqual(view.camera,b.view.camera);
        assert.ok(pixels.every(Boolean)&&b.pixels.every(Boolean),JSON.stringify({view,pixels,prior:b}));
        const diff=pixels.map((a,i)=>a.reduce((n,v,j)=>n+Math.abs(v-b.pixels[i][j]),0));
        const lum=a=>.2126*a[0]+.7152*a[1]+.0722*a[2];
        console.log('actual rendered fascia',label,kind,JSON.stringify({view,pixels,prior:b.pixels,diff}));
        assert.ok(diff.filter(x=>x>25).length>=3,'at least three physical front features visibly changed');
        assert.ok(lum(pixels[0])>lum(pixels[2])+20&&lum(pixels[1])>lum(pixels[2])+20,'headlamps visibly distinct from dark grille');
      }
    }
    const dispatch=await p.evaluate(()=>{const e=window.__cityEvents;return{fire:e.trigger('fire','XRP'),med:e.trigger('medical'),units:e.active.filter(a=>['fire','medical'].includes(a.type)).map(a=>({type:a.type,home:[a.v.home.x,a.v.home.z],path:a.v.path?.length??0,state:a.v.state}))};});
    assert.ok(dispatch.fire&&dispatch.med&&dispatch.units.length===2&&dispatch.units.every(a=>a.path>1),JSON.stringify(dispatch));
    await p.waitForFunction(()=>window.__cityEvents.active.filter(a=>['fire','medical'].includes(a.type)).length===2&&window.__cityEvents.active.filter(a=>['fire','medical'].includes(a.type)).every(a=>Math.hypot(a.v.g.position.x-a.v.home.x,a.v.g.position.z-a.v.home.z)>1),null,{timeout:30000});
    console.log('actual emergency departure',label,enabled,JSON.stringify(dispatch));assert.deepEqual(errors,[]);
   }finally{await ctx.close();}
  }
 }
}finally{await browser.close();}
