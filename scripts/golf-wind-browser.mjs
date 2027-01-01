import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir} from 'node:fs/promises';
const origin=new URL(process.argv[2]||'http://127.0.0.1:8382').origin;
const baseline=process.env.GOLF_WIND_BASELINE==='1',shots=process.env.GOLF_SHOTS;
if(shots)await mkdir(shots,{recursive:true});
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 for(const [width,height,touch] of [[960,640,false],[320,568,true],[568,320,true]]){
  const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
  await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
  const click=(l,o={})=>touch?l.tap(o):l.click(o);
  await p.goto(origin+'/golf/?round=5&debug=1',{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>{const v=window.__golfDebug?.();return v?.rig==='ready'&&v.renderCount>=5&&v.calls>7&&v.cameraError<.12&&v.state.phase==='ready'},null,{timeout:60000});
  const seen=new Set(),records=[];
  for(const f of [.04,.16,.29,.42,.55,.68,.81,.94]){
   const aim=p.locator('#aim'),box=await aim.boundingBox();
   // Actual trusted track click/tap, no DOM assignment or synthetic input.
   await click(aim,{position:{x:Math.max(1,box.width*f),y:box.height/2}});
   const read=await p.evaluate(()=>{
    const d=window.__golfDebug(),a=+document.querySelector('#aim').value;
    const ball=d.state.ball,pin=d.course.pin,angle=Math.atan2(pin.x-ball.x,pin.z-ball.z)+a*Math.PI/180;
    const w=d.state.wind,along=w.x*Math.sin(angle)+w.z*Math.cos(angle),across=w.x*Math.cos(angle)-w.z*Math.sin(angle);
    const speed=Math.hypot(w.x,w.z),threshold=Math.sin(Math.PI/8)*speed;
    const longitudinal=Math.abs(along)>=threshold?(along>0?'Tail':'Head'):null,lateral=Math.abs(across)>=threshold?(across>0?'right':'left'):null;
    const direction=longitudinal&&lateral?longitudinal+'/'+lateral:longitudinal?longitudinal+'wind':'Cross '+lateral;
    const expectedLong=[longitudinal?longitudinal.toLowerCase()+'wind':'',lateral?(lateral==='right'?'left-to-right':'right-to-left')+' crosswind':''].filter(Boolean).join(' and ');
    const cue=document.querySelector('#windCue'),r=cue.getBoundingClientRect(),field=document.querySelector('#field').getBoundingClientRect(),ballControl=document.querySelector('#trackball'),b=ballControl.getBoundingClientRect();
    return {a,along,across,direction,expectedLong,speed,label:document.querySelector('#windLabel').textContent,aria:cue.getAttribute('aria-label'),arrow:document.querySelector('#windArrow').style.transform,text:document.querySelector('#windSpeed').textContent,phase:d.state.phase,strokes:d.state.strokes,spin:document.querySelector('#spinMode').value,fit:r.left>=field.left&&r.right<=field.right+1&&r.top>=field.top&&r.bottom<=field.bottom+1,uncovered:[d.ball,d.head,...d.feet].every(q=>q.x<r.left||q.x>r.right||q.y<r.top||q.y>r.bottom),spinner:document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)===ballControl&&b.width>=82,scroll:document.documentElement.scrollWidth<=innerWidth+1&&document.documentElement.scrollHeight<=innerHeight+1};
   });
   // The render loop updates the cue on the next real frame, wait for actual arrow corresponding to aim.
   await p.waitForFunction(({a})=>{const d=window.__golfDebug(),ball=d.state.ball,pin=d.course.pin,w=d.state.wind,angle=Math.atan2(pin.x-ball.x,pin.z-ball.z)*180/Math.PI+a;return Math.abs(parseFloat(document.querySelector('#windArrow').style.transform.slice(7))-(Math.atan2(w.x,w.z)*180/Math.PI-angle))<.01},{a:read.a},{timeout:15000});
   const actual=await p.evaluate(()=>{
    const cue=document.querySelector('#windCue'),r=cue.getBoundingClientRect(),f=document.querySelector('#field').getBoundingClientRect(),d=window.__golfDebug(),b=document.querySelector('#trackball').getBoundingClientRect();
    return {label:document.querySelector('#windLabel').textContent,aria:cue.getAttribute('aria-label'),arrow:document.querySelector('#windArrow').style.transform,fit:r.left>=f.left&&r.right<=f.right+1&&r.top>=f.top&&r.bottom<=f.bottom+1,uncovered:[d.ball,d.head,...d.feet].every(q=>q.x<r.left||q.x>r.right||q.y<r.top||q.y>r.bottom),spinner:document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)?.id==='trackball',scroll:document.documentElement.scrollWidth<=innerWidth+1&&document.documentElement.scrollHeight<=innerHeight+1};
   });
   assert.equal(read.phase,'ready');assert.equal(read.strokes,0);assert.equal(read.spin,'neutral');assert.ok(read.fit&&read.uncovered&&read.spinner&&read.scroll,JSON.stringify(read));assert.match(read.text,/m\/s/);
   seen.add(read.direction);records.push({...read,...actual});
   if(baseline){assert.equal(actual.label,'Wind');assert.equal(actual.aria,'Wind '+read.text)}
   else {assert.equal(actual.label,read.direction);assert.equal(actual.aria,'Wind '+read.text+'; '+read.expectedLong+' relative to aim');assert.ok(actual.fit&&actual.uncovered&&actual.spinner&&actual.scroll,JSON.stringify(actual));assert.equal(await p.getByRole('img',{name:actual.aria,exact:true}).count(),1,'actual accessible cue role and name');}
  }
  assert.ok(seen.size>=5,JSON.stringify(records));
  assert.ok([...seen].some(d=>d.includes('Head'))&&[...seen].some(d=>d.includes('Tail'))&&[...seen].some(d=>d.includes('left'))&&[...seen].some(d=>d.includes('right')));
  if(shots)await p.screenshot({path:shots+'/'+(baseline?'before':'after')+'-'+width+'.png',timeout:90000});
  console.log(JSON.stringify({width,height,records,errors}));assert.deepEqual(errors,[]);
  await ctx.close();
 }
}finally{await browser.close()}
