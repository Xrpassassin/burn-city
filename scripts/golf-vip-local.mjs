// Standalone test process. A private session store, ephemeral signer and
// synthetic inventory are used only by the local penthouse GET handler.
import {createServer} from 'node:http';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {createRequire} from 'node:module';
import {createPenthouse} from '../server/penthouse.mjs';
import assert from 'node:assert/strict';

export async function fixture(){
 process.env.DATA_DIR=mkdtempSync(join(tmpdir(),'golf-vip-'));
 process.env.TOKEN_SECRET=randomBytes(32).toString('hex');
 const require=createRequire(import.meta.url);
 const Pay=require('../server/payments'),sessions=require('../server/auth-sessions');
 const accounts={holder:'r'+'A'.repeat(32),guest:'r'+'B'.repeat(32)};
 function identity(role){
  const acct=accounts[role],{exp,sid}=sessions.create(acct);
  return {acct,token:Pay.sign({acct,exp,sid,tr:0})};
 }
 const ph=createPenthouse({holdings:async acct=>acct===accounts.holder?[{id:'A'.repeat(64),key:'fk'}]:[]});
 const path='/api/tower/penthouse';
 const server=createServer(async(req,res)=>{
  if(req.method!=='GET'||req.url!==path){res.writeHead(404).end();return}
  await ph.handle(req,res,new URL(req.url,'http://127.0.0.1'),{
   who:()=>Pay.checkToken((req.headers.authorization||'').replace(/^Bearer /,'')),
   json:(r,status,data)=>{
    console.log('penthouse GET',status,data.allowed,data.reason||data.error||data.nft?.key);
    r.writeHead(status,{'content-type':'application/json','cache-control':'no-store'}).end(JSON.stringify(data));
   }
  });
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const url='http://127.0.0.1:'+server.address().port+path;
 assert.equal((await fetch(url)).status,401);
 return {url,identity,close(){server.close();sessions.close();Pay.sdb.close()}};
}
