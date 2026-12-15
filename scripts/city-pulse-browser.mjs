import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import WebSocket from 'ws';

const origin=process.argv[2]||'http://127.0.0.1:8385';
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const mobile=process.env.PULSE_DESKTOP!=='1';
const ctx=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:960,height:700},hasTouch:mobile,isMobile:mobile,serviceWorkers:'block'});
await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
const page=await ctx.newPage();
const received=[];
page.on('websocket',ws=>ws.on('framereceived',({payload})=>{try {
  const m=JSON.parse(payload);if(m.t==='wanted'||m.t==='wanted-kit'||m.t==='w')received.push(m);
}catch{}}));
const peer=new WebSocket(origin.replace(/^http/,'ws')+'/?mode=city');
let rivalId,layoutV;
const send=o=>peer.readyState===1&&peer.send(JSON.stringify(o));
const pose=()=>send({t:'p',x:0,y:0,z:54,r:0,md:'w',...(Number.isInteger(layoutV)?{layoutV}:{})});
peer.on('message',data=>{const m=JSON.parse(data);if(m.t==='w'){rivalId=m.id;layoutV=m.fightLayout?.v;pose();}});
const heartbeat=setInterval(pose,650);
const act=async name=>{const b=page.getByRole('button',{name,exact:true});if(mobile)await b.tap();else await b.click();};
async function until(fn){
 for(let i=0;i<120;i++){if(fn())return;await new Promise(r=>setTimeout(r,90));}
 assert.fail('server did not confirm requested state '+JSON.stringify(received.slice(-8)));
}
try {
 await page.goto(origin+'/?'+new URLSearchParams({mode:'explore',pos:'-3,54,0',q:'low',noguide:'1',citysrv:origin}),{waitUntil:'domcontentloaded'});
 await page.getByRole('button',{name:'Speak to Marshal Vale'}).waitFor({timeout:90000});
 await act('Speak to Marshal Vale');
 await act('Defy the marshal · opt into PvP');
 await until(()=>rivalId&&received.some(m=>m.t==='wanted-kit'&&m.event==='ready'));
 await act('Gear');await act('Pulse sidearm');
 const fire=page.getByRole('button',{name:'Fire',exact:true});
 await fire.waitFor();
 assert.equal(await fire.isDisabled(),true,'passive peer is not an eligible opponent');
 await page.waitForFunction(()=>window.__city.S.getObjectByName('infamous-pulse-view')?.visible,null,{timeout:18000});
 send({t:'wanted',op:'street-start',layoutV});
 await until(()=>received.some(m=>m.id===rivalId&&m.why==='street-start'));
 await act('Fire');
 await until(()=>received.some(m=>m.t==='wanted-kit'&&m.event==='fired'&&m.rounds===5)&&received.some(m=>m.id===rivalId&&m.why==='strike'&&m.shield===38));
 await act('Reload');
 await until(()=>received.some(m=>m.t==='wanted-kit'&&m.event==='reloading'));
 await until(()=>received.some(m=>m.t==='wanted-kit'&&m.event==='loaded'&&m.rounds===6&&m.reserve===11));
 await act('Stand down');
 await page.waitForFunction(()=>!window.__cityWanted.active&&!window.__city.S.getObjectByName('infamous-pulse-view')?.visible);
 console.log((mobile?'Mobile touch':'Desktop')+': equipped existing Pulse model, denied passive target, accepted rival strike, reload resolved on server, weapon hidden on Stand down.');
}finally{clearInterval(heartbeat);peer.close();await browser.close();}
