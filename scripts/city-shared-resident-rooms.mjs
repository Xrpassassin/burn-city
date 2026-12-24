import assert from 'node:assert/strict';
import WebSocket from 'ws';
const [origin,mode]=process.argv.slice(2);assert.ok(origin&&['on','off'].includes(mode));
for(const key of ['xrpl','solana','sui']){
  const want=key==='xrpl'&&mode==='on';
  const ws=new WebSocket(origin.replace(/^http/,'ws')+'/?mode=city&city='+key);
  try{
    await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('No room snapshot '+key)),8000);
      ws.on('error',reject);
      ws.on('message',raw=>{
        try{
          const m=JSON.parse(raw);
          if(m.t==='w'||m.t==='s'){
            assert.equal(m.room,key);assert.equal(Object.hasOwn(m,'residents'),want);
            if(want){assert.deepEqual(m.residents.map(r=>r[0]),['calloway','dex']);assert.ok(m.residents.every(r=>r.length===8&&r[6]>0));}
          }
          if(m.t==='w') ws.send(JSON.stringify({t:'p',x:19,y:0,z:58,r:0,md:'w'}));
          if(m.t==='s'&&m.p.some(r=>r[3]===19&&r[5]===58)){clearTimeout(timer);resolve();}
        }catch(e){clearTimeout(timer);reject(e);}
      });
    });
  }finally{ws.close();}
}
console.log('Shared resident '+mode+': XRPL gate and SOL/SUI isolation verified.');
