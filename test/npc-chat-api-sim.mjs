// node test/npc-chat-api-sim.mjs — real server, no Anthropic key: /api/npcs/chat answers in character with ai:false.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';
import {once} from 'node:events';
const temp=mkdtempSync(join(tmpdir(),'npc-chat-'));
const socket=createServer().listen(0,'127.0.0.1');await once(socket,'listening');const port=socket.address().port;await new Promise(ok=>socket.close(ok));
const base='http://127.0.0.1:'+port;const env={...process.env,PORT:String(port),DATA_DIR:temp,DRY_RUN:'true',BURN_JOB_IN_SERVER:'false',LAUNCHPAD_LIVE:'0',LOGOS:'0'};delete env.ANTHROPIC_API_KEY;delete env.GEMINI_API_KEY;delete env.GeminiAPI;delete env.NPC_CHAT_PROVIDER;delete env.NPC_CHAT_MODEL;delete env.NPC_CHAT_DAILY_CAP;
const child=spawn(process.execPath,['server/server.js'],{env,stdio:['ignore','pipe','pipe']});let logs='';child.stdout.on('data',b=>logs+=b);child.stderr.on('data',b=>logs+=b);
const post=(o,h={})=>fetch(base+'/api/npcs/chat',{method:'POST',headers:{'content-type':'application/json','fly-client-ip':'10.0.0.1',...h},body:JSON.stringify(o)});
try{
  let ready=false;for(let i=0;i<300;i++){try{const r=await fetch(base+'/health');if(r.ok){ready=true;break;}}catch{}await new Promise(ok=>setTimeout(ok,100));}assert.ok(ready,'server starts');
  const st=await (await fetch(base+'/api/npcs/chat/status')).json();
  assert.equal(st.enabled,true);assert.equal(st.ai,false);assert.equal(st.provider,'gemini');assert.equal(st.model,'gemini-3.5-flash-lite');assert.equal(st.dailyCap,900);assert.equal(st.perMinute,12);assert.equal(st.cooldownS,0);
  assert.equal((await fetch(base+'/api/npcs/chat')).status,405);
  assert.equal((await post({npcId:'nobody-here',text:'hi'})).status,400);
  assert.equal((await post({npcId:'maya',text:'hi',evil:1})).status,400);
  const r=await post({npcId:'maya',text:'Hi Maya! My name is Sam, where is the coffee?',guest:'guest-sim-0001',history:[{role:'user',text:'hey'},{role:'npc',text:'Hello!'}]});
  assert.equal(r.status,200);const j=await r.json();
  assert.equal(j.ok,true);assert.equal(j.ai,false);assert.equal(j.reason,'no_key');assert.equal(j.npc.id,'maya');assert.ok(j.reply.length>3);assert.ok(j.learned>=2,'memories written');
  const crowd=await (await post({npcId:'resident-12',text:'nice day',guest:'guest-sim-0002'})).json();assert.equal(crowd.ai,false);assert.ok(crowd.npc.name.length>2);
  // the world feed still works alongside, and shows the chat-driven AION episode
  const w=await (await fetch(base+'/api/npcs/world?since=0')).json();assert.ok(w.npcs.some(n=>n.id==='maya'&&n.state.episodes.some(e=>e.place==='chat')),'chat updates AION shared memory');
  assert.ok(!/sk-ant|x-api-key/.test(logs),'no key material in logs');
  console.log('npc-chat HTTP: status, validation, no-key in-character fallback (ai:false), memory + AION episode passed');
}catch(e){console.error(logs.slice(-3000));throw e;}finally{child.kill('SIGTERM');await once(child,'exit');rmSync(temp,{recursive:true,force:true});}
