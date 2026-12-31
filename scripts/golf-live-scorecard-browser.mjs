// Complete an actual hole through real native UI, continue the live round,
// and compare display against the unmodified physics/round receipts.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {ROUND_PLAN} from './golf-round-test-plan.mjs';
import {SWING_DURATION} from '../client/golf/physics.mjs';
const base=new URL(process.argv[2]||'http://127.0.0.1:8681').origin;
const baseline=process.env.GOLF_CARD_BASELINE==='1',view=process.env.GOLF_CARD_VIEW;
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 for(const [width,height,touch] of [[960,640,false],[390,844,true],[320,568,true],[568,320,true]].filter(([w,h])=>!view||view===w+'x'+h)){
  const ctx=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,deviceScaleFactor:1,serviceWorkers:'block'});
  await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
  await ctx.routeWebSocket(u=>u.origin!==base.replace(/^http/,'ws'),s=>s.close());
  const p=await ctx.newPage(),errors=[],bad=[];
  p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(/Shader Error|VALIDATE_STATUS|THREE.WebGLProgram.*error/i.test(m.text()))errors.push(m.text());});
  p.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))bad.push([r.status(),new URL(r.url()).pathname]);});
  const press=l=>touch?l.tap():l.click(),state=()=>p.evaluate(()=>window.__golfDebug());
  const wait=(fn,arg)=>p.waitForFunction(fn,arg,{timeout:120000,polling:'raf'});
  const action=id=>press(p.locator('#'+id));
  const snapshot=()=>p.evaluate(()=>{
    const box=e=>{if(!e)return null;const r=e.getBoundingClientRect();return {x:r.left,y:r.top,right:r.right,bottom:r.bottom,w:r.width,h:r.height,visible:!e.hidden&&r.width>0&&r.height>0&&getComputedStyle(e).visibility==='visible',hit:r.width>0&&e.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))}};
    const result=document.querySelector('#result'),toggle=document.querySelector('#roundCardToggle'),stats=document.querySelector('#stats'),field=document.querySelector('#field'),controls=document.querySelector('#controls');
    return {result:box(result),toggle:box(toggle),expanded:toggle?.getAttribute('aria-expanded')??null,disabled:toggle?.disabled??null,
      toggleText:toggle?.textContent??null,swing:box(document.querySelector('#swing')),scorecard:[...result.querySelectorAll('.round-scorecard span')].map(e=>({text:e.textContent,label:e.getAttribute('aria-label')})),
      field:box(field),controls:box(controls),stats:box(stats),total:document.querySelector('header h1 span').textContent,
      best:localStorage.getItem('bc-golf-round-ember-v1'),scroll:document.documentElement.scrollWidth>innerWidth||document.documentElement.scrollHeight>innerHeight+1,
      state:window.__golfDebug()};
  });
  const shot=async([club,aim,power,spin])=>{
   await p.locator('#club').selectOption(club);
   await p.locator('#fineAim').fill(String(aim));await p.locator('#fineAim').press('Tab');
   await p.locator('#finePower').fill(String(power));await p.locator('#finePower').press('Tab');
   if(club!=='putter')await p.locator('#spinMode').selectOption(spin);
   const before=(await state()).state.strokes;
   await action('swing');
   await wait(n=>__golfDebug().state.strokes>=n+1,before);
   await wait(()=>['ready','holed'].includes(__golfDebug().state.phase));
   const after=await state();assert.equal(after.state.strokes,before+1);return after;
  };
  try{
   await p.goto(base+'/golf/?round=1&debug=1',{waitUntil:'domcontentloaded'});
   await wait(()=>__golfDebug?.().rig==='ready'&&__golfDebug().renderCount>5&&__golfDebug().calls>7);
   await action('swingMode');
   for(const spec of ROUND_PLAN[0])await shot(spec);
   const holed=await snapshot();
   assert.equal(holed.state.state.phase,'holed');assert.deepEqual(holed.state.round.holes.map(h=>h.strokes),[2]);
   assert.equal(holed.scorecard[0].text,'H1 · 2');assert.ok(holed.result.visible);
   await action('restart');
   await wait(()=>__golfDebug().course.hole===2&&__golfDebug().state.phase==='ready'&&__golfDebug().state.strokes===0);
   await wait(t=>__golfDebug().state.swing===t,SWING_DURATION);
   const ready=await snapshot();assert.deepEqual(ready.state.round.holes.map(h=>h.strokes),[2]);assert.equal(ready.state.round.total,2);assert.equal(ready.best,null);assert.ok(!ready.result.visible);
   if(baseline){
    assert.equal(ready.toggle,null,'actual completed score absent from available round controls');
    console.log(width+'x'+height+' REPRODUCED scorecard inaccessible on actual second tee',JSON.stringify({completed:holed.scorecard,ready:{result:ready.result,toggle:ready.toggle,total:ready.total,round:ready.state.round}}));
   }else{
    assert.ok(ready.toggle?.visible&&ready.toggle?.hit&&ready.toggle.w>=44&&ready.toggle.h>=44&&!ready.disabled&&!ready.scroll);
    assert.equal(ready.expanded,'false');
    assert.equal(await p.locator('#roundCardToggle').evaluate(e=>e.parentElement.tagName),width===568?'HEADER':'DIV');
    await action('roundCardToggle');
    const open=await snapshot();assert.ok(open.result.visible&&!open.scroll&&open.swing.hit);assert.equal(open.expanded,'true');assert.match(open.toggleText,/Close card/);
    assert.deepEqual(open.scorecard.map(c=>c.text),['H1 · 2','H2 · 0','H3 · —']);
    assert.match(open.scorecard[1].label,/current hole/i);
    assert.ok(open.result.x>=open.field.x&&open.result.right<=open.field.right+1&&open.result.y>=open.field.y&&open.result.bottom<=open.field.bottom+1);
    assert.ok(open.result.bottom<=open.controls.y||open.result.right<=open.controls.x,'scorecard does not cover shot controls');
    assert.deepEqual(open.state.round,ready.state.round);assert.deepEqual(open.state.state,ready.state.state);assert.equal(open.best,null);
    if(width===390){
      // Rotate an actual live, open card. Keep its single DOM node, focus,
      // score and controls; verify the compact landscape header has room.
      const card=p.locator('#roundCardToggle'),node=await card.elementHandle();
      await card.focus();
      for(const [w,h,parent] of [[568,320,'HEADER'],[390,844,'DIV']]){
        await p.setViewportSize({width:w,height:h});
        await wait(tag=>document.querySelector('#roundCardToggle')?.parentElement.tagName===tag,parent);
        const rotated=await snapshot();
        assert.ok(rotated.toggle.visible&&rotated.toggle.hit&&rotated.toggle.w>=44&&rotated.toggle.h>=44&&!rotated.scroll);
        assert.ok(rotated.result.visible&&rotated.expanded==='true'&&rotated.swing.hit);
        assert.equal(await p.locator('#roundCardToggle').count(),1);assert.equal(await p.locator('#best').count(),1);
        assert.equal(await node.evaluate(e=>e===document.querySelector('#roundCardToggle')&&document.activeElement===e),true);
        assert.deepEqual(rotated.state.round,open.state.round);assert.deepEqual(rotated.scorecard,open.scorecard);
        const headerFits=await p.evaluate(()=>{
          const items=[...document.querySelector('header').children].map(e=>e.getBoundingClientRect());
          return items.every((r,i)=>r.left>=0&&r.right<=innerWidth+1&&r.height>=0&&(!i||r.left>=items[i-1].right-.1));
        });
        assert.ok(headerFits,'header children in bounds and nonoverlapping after rotation');
      }
      await node.dispose();
    }
    await action('roundCardToggle');assert.equal((await snapshot()).result.visible,false);
    await action('roundCardToggle');
    // Actual second-hole stroke; scorecard folds as soon as swing begins.
    const [club,aim,power,spin]=ROUND_PLAN[1][0];
    await p.locator('#club').selectOption(club);await p.locator('#fineAim').fill(String(aim));await p.locator('#fineAim').press('Tab');
    await p.locator('#finePower').fill(String(power));await p.locator('#finePower').press('Tab');await p.locator('#spinMode').selectOption(spin);
    await action('swing');await wait(()=>['swing','moving'].includes(__golfDebug().state.phase));
    const moving=await snapshot();assert.ok(!moving.result.visible&&moving.disabled&&moving.expanded==='false');
    await wait(()=>__golfDebug().state.phase==='ready'&&__golfDebug().state.strokes===1);
    await wait(t=>__golfDebug().state.swing===t,SWING_DURATION);
    const settled=await snapshot();assert.ok(!settled.result.visible&&!settled.disabled);assert.equal(settled.state.round.total,3);
    await action('roundCardToggle');
    const current=await snapshot();assert.deepEqual(current.scorecard.map(c=>c.text),['H1 · 2','H2 · 1','H3 · —']);assert.deepEqual(current.state.round.holes.map(h=>h.strokes),[2]);assert.equal(current.best,null);
    assert.deepEqual(current.state.round,settled.state.round);assert.deepEqual(current.state.state,settled.state.state);
    await action('roundCardToggle');
    console.log(width+'x'+height+' PASS actual per-hole strokes, no score mutation, hide during real stroke',JSON.stringify({holed:holed.scorecard,open:{rows:open.scorecard,round:open.state.round,field:open.field,card:open.result,toggle:open.toggle},moving:{phase:moving.state.state.phase,visible:moving.result.visible},current:{rows:current.scorecard,round:current.state.round},best:current.best}));
    // Single-hole practice remains unchanged, including the original Best tile.
    await p.goto(base+'/golf/?round=1&debug=1',{waitUntil:'domcontentloaded'});
    await wait(()=>__golfDebug?.().round?.index===0&&__golfDebug().renderCount>5);
    assert.equal(await p.locator('#roundCardToggle').count(),1);
    await p.locator('#roundFormat').selectOption('0');
    await wait(()=>__golfDebug?.().round===null&&__golfDebug().renderCount>5);
    assert.equal(await p.locator('#roundCardToggle').count(),0);assert.equal(await p.locator('#best').count(),1);
    assert.equal(await p.locator('#best').textContent(),'—');
    await p.locator('#roundFormat').selectOption('1');
    await wait(()=>__golfDebug?.().round?.index===0&&__golfDebug().renderCount>5);
    assert.equal(await p.locator('#roundCardToggle').count(),1);assert.equal(await p.locator('#best').count(),1);
   }
   assert.deepEqual(errors,[]);assert.deepEqual(bad,[]);
  }catch(e){console.log(width+'x'+height+' diagnostic',JSON.stringify(await snapshot().catch(()=>null)));throw e;}
  finally{await ctx.close();}
 }
}finally{await browser.close();}
