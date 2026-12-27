// Render real existing token/rail assets at identical frozen camera/time.
// Uses the repository's explicit locktest fixture for verified gold (never
// claims a fresh ledger verification); ordinary default test uses no fixture.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {chromium} from 'playwright';
import {cityBloomThreshold} from '../client/js/city-bloom-clarity.mjs';
const base=new URL(process.argv[2]||'http://127.0.0.1:8383').origin,shots=process.env.SEMANTIC_SHOTS;if(shots)mkdirSync(shots,{recursive:true});
const snapshots=new Map(['/data.js','/launchpad.js','/burned.js'].map(p=>[p,readFileSync(new URL('../client'+p,import.meta.url))]));
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
try{for(const [name,w,h,mobile,q,byte] of [['desktop',960,640,false,'medium',false],['phone',390,844,true,'low',true]].filter(x=>!process.env.SEMANTIC_DEVICE||process.env.SEMANTIC_DEVICE===x[0])){
 const ctx=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();if(snapshots.has(u.pathname))return r.fulfill({status:200,contentType:'application/javascript',body:snapshots.get(u.pathname)});if(u.pathname.startsWith('/api/'))return r.fulfill({status:404,json:{}});return r.continue()});
 await ctx.routeWebSocket('**/*',ws=>ws.close());
 await ctx.addInitScript(()=>{let seed=0x73e5a1;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return(seed>>>0)/4294967296;};});
 const p=await ctx.newPage(),faults=[];p.on('pageerror',e=>faults.push(e.message));p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS/.test(m.text()))faults.push(m.text())});
 try{
  const params=new URLSearchParams({q,synccompile:'1',live:'0',noaegis:'1',noguide:'1',shot:'1',debug:'1',weather:'clear',tod:'1',locktest:'1'});if(byte)params.set('rt','byte');
  await p.goto(base+'/?'+params,{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>window.__ready&&window.__cityScene==='xrpl'&&window.__cityProps?.ready&&window.__cityLife?.ready&&window.__buildings2?.ready&&window.__fishWorld&&window.__boatWorld&&window.__info?.calls>0&&window.__city.bridges.some(b=>b.verifiedGoldShare===1)&&document.querySelector('#loader.done')&&getComputedStyle(document.getElementById('loader')).visibility==='hidden',null,{timeout:180000});
  for(const day of [1,.32,.08]){
   await p.evaluate(d=>document.getElementById('tod').value=d,day);
   await p.waitForFunction(({d,th})=>window.__city.U.day.value===d&&Math.abs(window.__city.bloom.threshold-th)<1e-7,{d:day,th:cityBloomThreshold(day)});
   const result=await p.evaluate(async({day,save,mobile})=>{
    const THREE=await import('three'),c=window.__city,bloom=c.bloom,g=c.R.getContext(),canvas=c.R.domElement,W=g.drawingBufferWidth,H=g.drawingBufferHeight;
    const old={threshold:bloom.threshold,cam:c.C.position.clone(),target:c.orbit.target.clone()},images=[],targets=[];
    const bridges=c.bridges.filter(b=>!b.minor&&b.group.visible&&b.r>0&&b.actCol);
    const gold=bridges.find(b=>b.verifiedGoldShare===1),blue=bridges.filter(b=>!b.verifiedGoldShare).sort((a,b)=>a.act-b.act)[0],red=bridges.filter(b=>!b.verifiedGoldShare).sort((a,b)=>b.act-a.act)[0];
    if(!gold||!blue||!red||blue.act>=.35||red.act<=.75)throw Error('missing visible real rail hue case');
    const rgb=(a,i)=>[a[i],a[i+1],a[i+2]],lum=p=>.2126*p[0]+.7152*p[1]+.0722*p[2];
    const score=(p,h)=>h==='gold'?Math.min(p[0]-p[1],p[1]-p[2]):h==='red'?p[0]-Math.max(p[1],p[2]):p[2]-p[0];
    const avg=a=>a.reduce((z,p)=>z.map((x,i)=>x+p[i]),[0,0,0]).map(x=>x/a.length);
    const read=threshold=>{bloom.threshold=threshold;c.R.info.reset();c.comp.render();const pixels=new Uint8Array(W*H*4);g.readPixels(0,0,W,H,g.RGBA,g.UNSIGNED_BYTE,pixels);g.finish();return {pixels,actual:bloom.highPassUniforms.luminosityThreshold.value,draws:c.R.info.render.calls,tris:c.R.info.render.triangles};};
    const screen=v=>{const p=v.clone().project(c.C);return [(p.x+1)*W/2,(p.y+1)*H/2];};
    function record(label,hue,points,background,meta){
     const A=read(.5);if(save)images.push([label+'-before',canvas.toDataURL('image/jpeg',.86).split(',')[1]]);
     const B=read(old.threshold);if(save)images.push([label+'-after',canvas.toDataURL('image/jpeg',.86).split(',')[1]]);
     const loc=(x,y)=>4*(Math.floor(y)*W+Math.floor(x));
     // Pick strongly semantic pixels from the BASELINE, not the candidate.
     // Coordinates lie in actual projected core/shell, excluding outer halo.
     const coords=[...new Set(points.filter(([x,y])=>x>1&&x<W-1&&y>1&&y<H-1).map(([x,y])=>loc(x,y)))];
     const sorted=coords.map(i=>[i,score(rgb(A.pixels,i),hue)]).sort((a,b)=>b[1]-a[1]);
     const best=sorted.slice(0,Math.min(20,Math.max(5,Math.floor(sorted.length*.14)))).map(x=>x[0]);
     const a=avg(best.map(i=>rgb(A.pixels,i))),b=avg(best.map(i=>rgb(B.pixels,i)));
     const bg=[...new Set(background.filter(([x,y])=>x>1&&x<W-1&&y>1&&y<H-1).map(([x,y])=>loc(x,y)))],abg=avg(bg.map(i=>rgb(A.pixels,i))),bbg=avg(bg.map(i=>rgb(B.pixels,i)));
     const delta=best.reduce((sum,i)=>sum+Math.abs(lum(rgb(A.pixels,i))-lum(rgb(B.pixels,i))),0)/best.length;
     targets.push({label,hue,meta,coords:coords.length,coreSamples:best.length,baseline:a,candidate:b,bgBaseline:abg,bgCandidate:bbg,scoreA:score(a,hue),scoreB:score(b,hue),separationA:score(a,hue)-score(abg,hue),separationB:score(b,hue)-score(bbg,hue),lumaA:lum(a),lumaB:lum(b),delta,drawA:A.draws,drawB:B.draws,triA:A.tris,triB:B.tris,threshold:A.actual,afterThreshold:B.actual});
    }
    try{
     for(const [label,hue,b] of [['LP-gold','gold',gold],['quiet-blue','blue',blue],['active-red','red',red]]){
      const point=b.curve.getPoint(.5),tangent=b.curve.getTangent(.5),side=new THREE.Vector3(-tangent.z,0,tangent.x).normalize();
      const distance=Math.max(7,b.r*9);
      // Camera views actual existing tube side at its midpoint; never change
      // its material, animation, picking, geometry, or the surrounding scene.
      c.orbit.autoRotate=false;c.orbit.target.copy(point);c.C.position.copy(point).addScaledVector(side,distance).add(new THREE.Vector3(0,b.r*.7,0));c.orbit.update();c.C.updateMatrixWorld(true);
      const view=c.C.position.clone().sub(point).normalize(),cross=tangent.clone().cross(view).normalize();
      const points=[],bg=[];
      for(const f of [.46,.48,.50,.52,.54]){
       const center=b.curve.getPoint(f),rad=b.r;
       for(let i=-6;i<=6;i++){const factor=label==='LP-gold'?.20:.8;points.push(screen(center.clone().addScaledVector(cross,rad*factor*i/6)));}
       for(const off of [-1.8,-1.5,1.5,1.8])bg.push(screen(center.clone().addScaledVector(cross,rad*off)));
      }
      // Include small pixel neighborhoods on the tube only, not the halo.
      const expanded=points.flatMap(([x,y])=>[[x,y],[x-1,y],[x+1,y],[x,y-1],[x,y+1]]);
      const meta={pair:b.p.a+'/'+b.p.b,id:b.p.amm,act:b.act,actColor:b.actCol.getHexString(),materialColor:b.solid.material.color.getHexString(),verifiedShare:b.verifiedGoldShare||0,r:b.r,camera:c.C.position.toArray(),target:point.toArray(),pick:c.pick.includes(b.solid)&&b.solid.userData.pool===b.p};
      record(label,hue,expanded,bg,meta);
      // The moving core clock changes actual semantic hue at streak peaks.
      // Keep the original live sample above and add matched worst-phase
      // readbacks of the real glass, same camera, geometry, thresholds and
      // actual production opacity envelope. Restore both values synchronously.
      if(mobile&&day===1&&label==='active-red'){
       const time=c.U.t.value,op=b.core.material.uniforms.op.value;
       try{
        for(const phase of [0,1,2,4,7,10]){
         c.U.t.value=phase;
         const k=b.act,sp=.6+4.4*k*k;
         b.core.material.opacity=(b.minor?.3:.35+.65*b.Lv)*(.55+.45*(.5+.5*Math.sin(phase*sp+b.r*7)));
         record(label+'-phase-'+phase,hue,expanded,bg,{...meta,phase});
        }
       }finally{c.U.t.value=time;b.core.material.uniforms.op.value=op;}
       if(c.U.t.value!==time||b.core.material.uniforms.op.value!==op)throw Error('semantic phase state not restored');
      }
     }
     for(const [label,hue] of [['BURN','red'],['IMM','blue']]){
      const n=c.N[label],h=n.top||n.h,p=n.pos.clone().setY(h*.72),out=n.pos.clone().setY(0).normalize();
      c.orbit.target.copy(p);c.C.position.copy(p).addScaledVector(out,Math.max(25,n.w*6)).add(new THREE.Vector3(0,h*.12,0));c.orbit.update();c.C.updateMatrixWorld(true);
      const points=[],bg=[];
      // Sample real tower face and crown in the central rectangle. The
      // baseline hue selects actual fire/ice-colored core pixels.
      for(let y=.28;y<=.82;y+=.018)for(let x=.31;x<=.69;x+=.018)points.push([W*x,H*y]);
      for(let y=.35;y<=.7;y+=.05)for(const x of [.12,.17,.83,.88])bg.push([W*x,H*y]);
      record(label,hue,points,bg,{token:n.name,color:n.col.getHexString(),camera:c.C.position.toArray(),target:p.toArray(),pick:c.pick.includes(n.hit)&&n.hit.userData.node===n});
     }
     return {day,targets,images,goldShares:[...new Set(c.S.getObjectByName('AMM verified permanent LP gold core').geometry.attributes.gShare.array)],allPools:c.bridges.map(b=>[b.p.amm,b.actCol.getHexString(),b.solid.material.color.getHexString(),b.verifiedGoldShare||0])};
    }finally{bloom.threshold=old.threshold;c.C.position.copy(old.cam);c.orbit.target.copy(old.target);c.orbit.update();c.C.updateMatrixWorld(true);c.comp.render();}
   },{day,mobile,save:!!shots&&day===1&&name==='phone'});
   for(const [label,data] of result.images)writeFileSync(shots+'/'+name+'-'+day+'-'+label+'.jpg',Buffer.from(data,'base64'));delete result.images;
   console.log('semantic',name,day,JSON.stringify(result));
   assert.ok(result.goldShares.includes(1)&&result.goldShares.includes(0),'explicit verified/unverified fixture both remain');
   for(const t of result.targets){assert.ok(t.meta.pick&&t.coords>15&&t.coreSamples>=5);assert.equal(t.drawA,t.drawB);assert.equal(t.triA,t.triB);assert.equal(t.threshold,.5);assert.ok(Math.abs(t.afterThreshold-cityBloomThreshold(day))<1e-7);
    // Classification is on actual core/shell pixels, not white bloom.
    assert.ok(t.scoreA>12&&t.scoreB>12,t.label+' actual semantic core hue visible before and after');
    assert.ok(t.scoreB>=t.scoreA*.65,t.label+' actual semantic saturation retained');
    assert.ok(t.lumaB>=t.lumaA*.65,t.label+' actual core not lost');
    assert.ok(t.separationB>=t.separationA-14,t.label+' actual hue separation from adjacent surroundings retained');
    if(day===.08)assert.equal(t.delta,0,'night exact same actual semantic pixels');
   }
  }
  assert.deepEqual(faults,[]);
 }finally{await ctx.close();}
}}finally{await browser.close();}
