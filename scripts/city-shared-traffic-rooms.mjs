import assert from 'node:assert/strict';
import WebSocket from 'ws';
import {SHARED_TRAFFIC,sharedTrafficRow} from '../client/js/city-shared-traffic-core.mjs';
const [origin,mode]=process.argv.slice(2);assert.ok(origin&&['on','off','contact'].includes(mode));
for(const key of ['xrpl','solana','sui']){
  const want=key==='xrpl'&&mode!=='off',ws=new WebSocket(origin.replace(/^http/,'ws')+'/?mode=city&city='+key);
  try{
    await new Promise((resolve,reject)=>{
      let first=null,denied=!want,snapshot=false;
      const timer=setTimeout(()=>reject(Error('No room snapshot '+key)),12000);
      const done=()=>{if(snapshot&&denied){clearTimeout(timer);resolve();}};
      ws.on('error',reject);
      ws.on('message',raw=>{
        try{
          const m=JSON.parse(raw);
          if(m.t==='w'||m.t==='s'){
            assert.equal(m.room,key);assert.equal(Object.hasOwn(m,'movingTraffic'),want);assert.equal(Object.hasOwn(m,'movingTrafficAt'),false,'legacy/rollback do not publish base row clock');
            if(want){
              const row=sharedTrafficRow(m.movingTraffic);assert.ok(row);assert.equal(row.length,mode==='contact'?6:5);if(mode==='contact')assert.equal(row[5],'rolling');
              assert.ok(Buffer.byteLength(JSON.stringify({movingTraffic:m.movingTraffic}))<100);
              if(!first)first=row;
              if(m.t==='s'&&row[4]>first[4]&&Math.hypot(row[1]-first[1],row[2]-first[2])>.25)snapshot=true;
              assert.ok(!m.cv?.some(v=>v[0]===SHARED_TRAFFIC.id),'moving identity never enters curb fleet');
            }
            if(key==='xrpl')assert.deepEqual(m.residents.map(r=>r[0]),['calloway','dex'],'other shared residents unchanged');
            else assert.equal(Object.hasOwn(m,'residents'),false);
          }
          if(m.t==='w'){
            ws.send(JSON.stringify({t:'p',x:0,y:0,z:48,r:0,md:'w'}));
            if(want){assert.equal(m.curbVehicles,true);ws.send(JSON.stringify({t:'cv',op:'claim',id:SHARED_TRAFFIC.id}));}
          }
          if(m.t==='wanted')assert.notEqual(m.active,true,'moving car cannot trigger theft or Wanted');
          if(m.t==='cv'&&m.id===SHARED_TRAFFIC.id){assert.equal(m.op,'denied');denied=true;}
          if(!want&&m.t==='s'&&m.p.some(r=>r[3]===0&&r[5]===48))snapshot=true;
          done();
        }catch(e){clearTimeout(timer);reject(e);}
      });
    });
  }finally{ws.close();}
}
console.log('Moving traffic '+mode+': XRPL-only capability, dedicated unclaimable identity, existing residents and SOL/SUI isolation verified.');
