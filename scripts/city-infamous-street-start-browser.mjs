import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base=process.argv[2]||'http://127.0.0.1:8382';
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
  for(const [width,height,touch,pos] of [[960,700,false,'104,5,0'],[390,844,true,'-104,-5,0'],[568,320,true,'-104,-5,0']]){
    const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width,height},hasTouch:touch,isMobile:touch});
    await ctx.routeWebSocket(url => url.origin !== base.replace(/^http/, 'ws'), socket => socket.close());
    await ctx.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
    const page=await ctx.newPage();
    // The same city presence socket carries nearby AMM interest. An oversized
    // frame disconnects the player (and closes the opt-in dialog). Exercise
    // the real frame and server acknowledgement in the short landscape case.
    const monitorPoolWire=width===568;
    const poolWire={welcomes:0,closes:0,sent:[],accepted:[]};
    let ackResolve;
    const poolAck=new Promise(resolve=>{ackResolve=resolve;});
    if(monitorPoolWire)page.on('websocket',ws=>{
      if(!ws.url().startsWith(base.replace(/^http/,'ws')+'/?mode=city'))return;
      ws.on('close',()=>poolWire.closes++);
      ws.on('framesent',({payload})=>{
        const m=JSON.parse(payload);
        if(m.t==='ammn')poolWire.sent.push({bytes:Buffer.byteLength(payload),count:m.a.length});
      });
      ws.on('framereceived',({payload})=>{
        const m=JSON.parse(payload);
        if(m.t==='w')poolWire.welcomes++;
        if(m.t==='ammx'&&Number.isInteger(m.a)){
          poolWire.accepted.push(m.a);
          ackResolve();
        }
      });
    });
    const query=new URLSearchParams({mode:'explore',pos,q:'low',noguide:'1',citysrv:base});
    await page.goto(base+'/?'+query,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.__cityWanted?.citywide&&window.__city?.P?.onGround,null,{timeout:90000});
    const actor=()=>page.evaluate(()=>window.__city.P.pos.toArray());
    const press=locator=>touch?locator.tap():locator.click();
    const open=async ()=>{
      const settings=page.getByRole('button',{name:'Settings',exact:true});
      if(await settings.isVisible()){
        await press(settings);
        await press(page.getByRole('tab',{name:'Destinations',exact:true}));
      }else await press(page.getByRole('button',{name:'Movement and games',exact:true}));
      await press(page.locator('[data-city-action="infamous"]'));
      await page.getByRole('dialog',{name:'Start INFAMOUS'}).waitFor();
    };
    const start=await actor();
    assert.ok(Math.abs(start[0])>80,'well outside the Plaza');
    await open();
    await press(page.getByRole('button',{name:'Cancel',exact:true}));
    assert.equal(await page.evaluate(()=>window.__cityWanted.active),false);
    await open();
    await press(page.getByRole('button',{name:'Become INFAMOUS',exact:true}));
    await page.waitForFunction(()=>window.__cityWanted.active,null,{timeout:12000});
    const entered=await actor();
    assert.ok(Math.hypot(entered[0]-start[0],entered[2]-start[2])<.25,'same street position');
    await press(page.getByRole('button',{name:'Stand down',exact:true}));
    await page.waitForFunction(()=>!window.__cityWanted.active);
    const stood=await actor();
    assert.ok(Math.hypot(stood[0]-start[0],stood[2]-start[2])<.25,'stand down in place');
    if(touch){
      const box=await page.locator('#joy').boundingBox();
      assert.ok(box,'visible city movement stick');
      const x=Math.round(box.x+box.width/2),y=Math.round(box.y+box.height/2);
      assert.ok(await page.evaluate(({x,y})=>!!document.elementFromPoint(x,y)?.closest('#joy'),{x,y}),'city movement stick receives touch');
      const cdp=await ctx.newCDPSession(page);
      const stick=()=>page.evaluate(()=>({...window.__city.input.joy}));
      const send=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
      const hold=async (id)=>{
        await send('touchStart',[{id,x,y}]);
        await send('touchMove',[{id,x,y:y-35}]);
        await page.waitForFunction(id=>{const j=window.__city.input.joy;return j.id===id&&j.y<-.5},id,{timeout:5000});
      };
      try{
        await page.evaluate(()=>addEventListener('touchcancel',e=>{
          window.__streetTestCancel={trusted:e.isTrusted,ids:[...e.changedTouches].map(t=>t.identifier)};
        },{once:true}));
        await hold(1);
        await send('touchCancel',[]);
        assert.deepEqual(await page.evaluate(()=>window.__streetTestCancel),{trusted:true,ids:[1]},'native touchcancel reaches the released joystick finger');
        assert.deepEqual(await stick(),{x:0,y:0,id:null},'touchcancel clears the stick vector and owner');
        await hold(2);
        await send('touchEnd',[]);
        assert.deepEqual(await stick(),{x:0,y:0,id:null},'the next drag works and releases normally');
      }finally{await cdp.detach();}
    }
    if(monitorPoolWire){
      // Interest refresh is periodic (~20 seconds when standing still).
      // Wait only for an actual server ack if one hasn't been observed.
      let ackTimeout;
      try{
        await Promise.race([poolAck,new Promise((_,reject)=>{
          ackTimeout=setTimeout(()=>reject(new Error('No nearby pool acknowledgement: '+JSON.stringify(poolWire))),30000);
        })]);
      }finally{clearTimeout(ackTimeout);}
      const diagnostic=JSON.stringify(poolWire);
      assert.ok(poolWire.sent.length>0,'actual nearby pool interest frame: '+diagnostic);
      assert.ok(poolWire.sent.every(p=>p.bytes<=512&&p.count>0),'interest packet fits the city WebSocket: '+diagnostic);
      assert.ok(poolWire.accepted.some(n=>n>0&&n<=Math.max(...poolWire.sent.map(p=>p.count))),'real server accepts interest: '+diagnostic);
      assert.equal(poolWire.welcomes,1,'same authoritative city session through opt-in, leave and nearby interest: '+diagnostic);
      assert.equal(poolWire.closes,0,'nearby interest never disconnects city presence: '+diagnostic);
      assert.equal(await page.evaluate(()=>window.__cityWanted.active),false,'remains passive after real stand down');
      console.log('568×320: nearby interest fits 512-byte city socket and server acknowledges without disconnect',diagnostic);
    }
    console.log(`${width}×${height}: cancel stays passive, opted in and stood down in distant district without teleport`);
    await ctx.close();
  }
}finally{await browser.close();}
