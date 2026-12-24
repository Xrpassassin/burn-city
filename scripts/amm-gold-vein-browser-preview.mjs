// Isolated real-game WebGL test: locktest is a synthetic verified LP fixture.
// Never connects a user wallet, performs XRPL writes or updates production.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const requirePlaywright=createRequire((process.env.PLAYWRIGHT_DIR||process.cwd())+'/package.json');
const {chromium,webkit}=requirePlaywright('playwright');
const engine=process.env.AMM_BROWSER==='webkit'?webkit:chromium;
const output=process.env.AMM_PREVIEW_OUTPUT||'amm-gold-vein-preview-output';
await mkdir(output,{recursive:true});
const browser=await engine.launch({headless:true,args:process.env.AMM_BROWSER==='webkit'?[]:['--enable-webgl','--use-gl=angle','--use-angle=swiftshader']});
const issues=[],facts=[];
try{
 for(const v of [
  {name:'desktop',viewport:{width:1440,height:900},mobile:false},
  {name:'mobile',viewport:{width:390,height:844},mobile:true}
 ]){
  const context=await browser.newContext({viewport:v.viewport,isMobile:v.mobile,hasTouch:v.mobile,deviceScaleFactor:1});
  const page=await context.newPage();
  page.on('pageerror',e=>issues.push(v.name+': '+e.message));
  page.on('console',m=>{if(m.type()==='error'&&/THREE.WebGLProgram|Shader Error|VALIDATE_STATUS|FRAGMENT|VERTEX_SHADER/i.test(m.text()))issues.push(v.name+': '+m.text());});
  // Clear weather isolates AMM material/shape QA from transient rainbow rays.
  // The game's documented noguide and shot flags prevent a delayed first-run
  // guide from opening AFTER the screenshot is taken. No production UI hidden.
  await page.goto('http://127.0.0.1:8080/?debug=1&locktest=1&noguide=1&shot=1&weather=clear',{waitUntil:'domcontentloaded',timeout:45000});
  // A created shader mesh is not evidence that the city is visible. Require
  // the rendered world AND computed loader visibility in the same startup poll.
  // On software WebGL a second polling command can be delayed even after the
  // first result has a hidden loader. Keep the original 90s startup budget.
  await page.waitForFunction(()=>{
    const loader=document.getElementById('loader');
    return window.__ready===true&&window.__ammGold?.mesh?.geometry?.attributes?.gShare&&
      window.__swirl?.n>0&&window.__ammLock?.test&&loader?.classList.contains('done')&&
      getComputedStyle(loader).visibility==='hidden';
  },null,{timeout:90000,polling:100});
  // Browser QA may exercise Skip when the guide is explicitly opened. In
  // automated screenshots the supported noguide=1 flag makes it stay closed.
  const skip=page.getByRole('button',{name:'Skip',exact:true});
  if(await skip.count())await skip.first().click({timeout:8000});
  await page.waitForFunction(()=>![...document.querySelectorAll('button')].some(x=>
    x.textContent?.trim()==='Skip'&&x.getBoundingClientRect().width>0&&getComputedStyle(x).visibility!=='hidden'),null,{timeout:8000});
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await page.waitForTimeout(1000);
  const state=await page.evaluate(()=>{
   const gold=window.__ammGold.mesh,values=gold.geometry.getAttribute('gShare').array,
    fades=gold.geometry.getAttribute('gFade')?.array;
   const shareSet=new Set();
   for(let i=0;i<values.length;i++)shareSet.add(Math.round(values[i]*1000)/1000);
   let fadeMin=Infinity,fadeMax=-Infinity;
   if(fades)for(let i=0;i<fades.length;i++){const v=fades[i];if(v<fadeMin)fadeMin=v;if(v>fadeMax)fadeMax=v;}
   return {goldSegments:window.__ammGold.segments,goldType:gold.type,shareValues:[...shareSet],
    goldVeins:window.__swirl.veins?.length,spirals:window.__swirl.n,
    expectedSpirals:window.__swirl.expected,missingSpirals:window.__swirl.missing,
    poolCount:window.__city?.bridges?.length,
    minorPools:window.__city?.bridges?.filter(b=>b.minor)?.length,
    minorSpirals:window.__swirl.minor,
    towerCounts:window.__swirl.perTower,
    lockDraws:window.__ammLock.draws(),
    tailFade:fades?{min:fadeMin,max:fadeMax}:null,
    ringFree:window.__ammLock.objs?.every(m=>m.geometry?.type!=='TorusGeometry')??false,
    bodyColor:window.__swirl.paths?.[0]?.b?.actCol?.getHexString?.(),
    canvas:document.querySelectorAll('canvas').length,
    loaderHidden:getComputedStyle(document.getElementById('loader')).visibility==='hidden',
    tutorialSkipVisible:[...document.querySelectorAll('button')].some(x=>x.textContent?.trim()==='Skip'&&x.getBoundingClientRect().width>0)};
  });
  assert(state.spirals>0,'actual tower spirals must exist');
  assert.equal(state.missingSpirals,0,'NO pool may be dropped at either endpoint');
  assert.equal(state.spirals,state.expectedSpirals,'every AMM must wrap both of its towers');
  assert.equal(state.spirals,state.poolCount*2,'every currently visualized pool has both endpoints');
  assert.equal(state.minorSpirals,state.minorPools*2,'minor AMM pools must also wrap both towers');
  assert(Object.entries(state.towerCounts).every(([,c])=>c.expected===c.actual),
    'busy towers must not silently cap their spiral count');
  assert(state.goldSegments>=state.spirals,'continuous gold tubes include rail + tower sections');
  assert(state.shareValues.some(x=>x>.8),'verified 90.5% / 100% lock fixtures create a substantial solid core');
  assert(state.shareValues.includes(0),'unverified and zero-lock pools have zero gold');
  assert.equal(state.lockDraws,2,'lock halos were removed without touching token singularities');
  assert(state.ringFree,'AMM lock renderer contains no torus halo geometry');
  assert(state.canvas>0,'real world WebGL canvas renders');
  assert(state.tailFade?.min===0&&state.tailFade?.max===1,'solid gold veins must fade away smoothly at the tower face');
  assert(state.loaderHidden&&!state.tutorialSkipVisible,'actual scene must be unobscured before screenshot');
  await page.screenshot({path:output+'/'+process.env.AMM_BROWSER+'-'+v.name+'.png',fullPage:false});
  // Close-up of a synthetic high-verified-lock tower junction: inspect whether
  // the colored shell and the shaded gold inner core remain continuous as the
  // stream turns down toward the facade. This is a camera-only QA operation.
  const junction=await page.evaluate(()=>{
    const path=window.__swirl?.paths?.find(p=>p.b?.verifiedGoldShare>.8);
    const city=window.__city;
    if(!path||!city?.orbit||!city?.C)return null;
    const p0=path.cv.getPointAt(.08),p1=path.cv.getPointAt(.52);
    const focus=p0.clone().lerp(p1,.43);
    const dx=focus.x-path.cx,dz=focus.z-path.cz,len=Math.hypot(dx,dz)||1;
    city.orbit.autoRotate=false;city.orbit.enableDamping=false;
    city.orbit.target.copy(focus);
    city.C.position.set(focus.x+dx/len*19+6,focus.y+11,focus.z+dz/len*19+6);
    city.orbit.update();
    return {pool:path.b.p.a+'/'+path.b.p.b,lockedShare:path.b.verifiedGoldShare};
  });
  assert(junction?.lockedShare>.8,'must be able to focus the verified-gold tower joint');
  await page.waitForTimeout(500);
  await page.screenshot({path:output+'/'+process.env.AMM_BROWSER+'-'+v.name+'-tower-closeup.png',fullPage:false});
  // The highest-degree tower is the regression target for the old 3/6 cap.
  const busy=await page.evaluate(()=>{
    const city=window.__city,all=window.__swirl.paths||[];
    const entries=Object.entries(window.__swirl.perTower).sort((a,b)=>b[1].expected-a[1].expected);
    const [name,tally]=entries[0]||[],tower=city.N[name];
    if(!tower)return null;
    const paths=all.filter(P=>name===(P.end?P.b.p.b:P.b.p.a));
    const target=paths[0]?.cv?.getPointAt(.28);
    const focus=target?target.clone():tower.pos.clone().setY(tower.h*.5);
    city.orbit.autoRotate=false;city.orbit.enableDamping=false;
    city.orbit.target.copy(focus);
    city.C.position.set(focus.x+32,focus.y+18,focus.z+28);
    city.orbit.update();
    return {tower:name,expected:tally.expected,actual:paths.length};
  });
  assert(busy?.expected>6,'fixture must exercise a tower that exceeds the former six-spiral cap');
  assert.equal(busy.actual,busy.expected);
  await page.waitForTimeout(400);
  await page.screenshot({path:output+'/'+process.env.AMM_BROWSER+'-'+v.name+'-crowded-tower.png',fullPage:false});
  facts.push({viewport:v.name,...state,closeup:junction,busy});
  await context.close();
 }
 assert.equal(issues.length,0,'no WebGL shader compilation errors: '+issues.join(' | ').slice(0,6000));
 console.log(JSON.stringify({browser:process.env.AMM_BROWSER,results:facts,shaderErrors:issues},null,2));
 await writeFile(output+'/'+process.env.AMM_BROWSER+'-qa.json',JSON.stringify({results:facts,issues},null,2));
}finally{await browser.close();}
