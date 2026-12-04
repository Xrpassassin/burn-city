#!/usr/bin/env node
'use strict';
// Any coding assistant can fetch this data. The credential has read access only.
const {writeFileSync}=require('node:fs');
async function main(){
  const args=process.argv.slice(2),value=name=>{const at=args.indexOf(name);return at<0?null:args[at+1];};
  const base=new URL(value('--server')||'https://burn-city-game.fly.dev');
  if(!['http:','https:'].includes(base.protocol)||base.username||base.password||base.search||base.hash||!['','/'].includes(base.pathname)||!(['localhost','127.0.0.1','[::1]'].includes(base.hostname)||base.origin==='https://burn-city-game.fly.dev'))throw new Error('Use the BURN City server or a local development server.');
  const token=process.env.NPC_FEEDBACK_READ_TOKEN||'';if(token.length<24)throw new Error('Set NPC_FEEDBACK_READ_TOKEN to the server’s dedicated read credential.');
  const response=await fetch(base.origin+'/api/npcs/feedback',{headers:{'x-npc-feedback-token':token},redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw new Error('NPC feedback endpoint returned HTTP '+response.status);
  const report=await response.json();if(report.schema!=='burn-city-npc-suggestions/1'||!Array.isArray(report.suggestions))throw new Error('Unsupported NPC feedback format.');
  const {npcSuggestionMarkdown}=await import('../client/js/npc-suggestions.mjs');
  const text=args.includes('--json')?JSON.stringify(report,null,2)+'\n':npcSuggestionMarkdown(report)+'\n';
  const output=value('--output');if(output){writeFileSync(output,text,{mode:0o600});process.stdout.write('Saved NPC feedback report.\n');}else process.stdout.write(text);
}
main().catch(e=>{process.stderr.write('NPC feedback: '+e.message+'\n');process.exitCode=1;});
