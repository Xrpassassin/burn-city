import assert from 'node:assert/strict';
import WebSocket from 'ws';
const [base,mode]=process.argv.slice(2);
assert.ok(base&&['on','off'].includes(mode));
async function verify(key,enabled){
  const url=base.replace(/^http/,'ws')+'/?mode=city'+(key!=='xrpl'?'&city='+key:'');
  const socket=new WebSocket(url);
  try {
    await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('No walking snapshot for '+key)),5000);
      socket.on('error',error=>{clearTimeout(timer);reject(error);});
      socket.on('message',raw=>{
        try{
          const msg=JSON.parse(raw);
          if(msg.t==='w'){
            assert.equal(msg.room,key);
            assert.equal(Boolean(msg.wantedPreview),enabled);
            // Verify ordinary passive position and room routing, even with XRPL publicly enabled.
            socket.send(JSON.stringify({t:'p',x:19,y:0,z:58,r:0,md:'w'}));
          }else if(msg.t==='s'&&msg.p.some(r=>r[3]===19&&r[4]===0&&r[5]===58)){
            assert.equal(msg.room,key);
            assert.equal(Object.hasOwn(msg,'wanted'),enabled);
            if(enabled)assert.deepEqual(msg.wanted,[]);
            clearTimeout(timer);resolve();
          }
        }catch(error){clearTimeout(timer);reject(error);}
      });
    });
  }finally{socket.close();}
}
for(const key of ['xrpl','solana','sui'])await verify(key,key==='xrpl'&&mode==='on');
console.log(mode+': XRPL eligibility, Solana/Sui isolation and passive positions verified');
