import { npcSuggestionReport, npcSuggestionMarkdown } from './npc-suggestions.mjs';
export function mountNpcSuggestions(button, getMinds, {getReport=null}={}) {
  if(!button)return;
  let dialog=null,report=null,area=null,message=null,refreshSeq=0;const exportButtons=[];
  const refresh=async()=>{
    const seq=++refreshSeq;message.textContent='Loading NPC ideas…';for(const b of exportButtons)b.disabled=true;
    try{const next=getReport?await getReport():npcSuggestionReport(getMinds());if(seq!==refreshSeq)return;report=next;area.value=npcSuggestionMarkdown(report);message.textContent=report.suggestions.length+' suggestions · '+report.scope;}
    catch{if(seq!==refreshSeq)return;report=null;area.value='';message.textContent='Could not load shared NPC ideas. Try Refresh when the server is reachable.';}
    finally{if(seq===refreshSeq)for(const b of exportButtons)b.disabled=!report;}
  };
  const download=(text,type,name)=>{const url=URL.createObjectURL(new Blob([text],{type}));const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);};
  button.addEventListener('click',()=>{
    if(!dialog){
      dialog=document.createElement('dialog');dialog.id='npcSuggestions';dialog.setAttribute('aria-labelledby','npcSuggestionsTitle');dialog.style.cssText='box-sizing:border-box;width:min(700px,94vw);max-height:85dvh;overflow:auto;background:#151922;color:#f4ede3;border:1px solid #bf854e;border-radius:14px;padding:18px;';
      const heading=document.createElement('h2');heading.id='npcSuggestionsTitle';heading.textContent='NPC ideas';dialog.append(heading);
      message=document.createElement('p');dialog.append(message);
      area=document.createElement('textarea');area.readOnly=true;area.setAttribute('aria-label','NPC suggestions for your coding assistant');area.style.cssText='box-sizing:border-box;width:100%;height:42dvh;resize:vertical;background:#090c12;color:#f4ede3;padding:12px;font:13px/1.5 monospace;';dialog.append(area);
      const row=document.createElement('div');row.style.cssText='display:flex;flex-wrap:wrap;gap:8px;margin-top:12px;';dialog.append(row);
      const action=(label,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.style.cssText='min-height:44px;padding:9px 14px;touch-action:manipulation;';b.addEventListener('click',fn);row.append(b);if(label.startsWith('Copy')||label.startsWith('Download'))exportButtons.push(b);};
      action('Refresh',refresh);
      action('Copy for coding AI',async()=>{try{await navigator.clipboard.writeText(area.value);message.textContent='Copied. Paste the report into your coding AI.';}catch{area.focus();area.select();message.textContent='Select and copy the report, or download it below.';}});
      action('Download Markdown',()=>download(area.value,'text/markdown;charset=utf-8','burn-city-npc-suggestions.md'));
      action('Download JSON',()=>download(JSON.stringify(report,null,2),'application/json','burn-city-npc-suggestions.json'));
      action('Close',()=>dialog.close());document.body.append(dialog);
      dialog.addEventListener('keydown',e=>e.stopPropagation());dialog.addEventListener('keyup',e=>e.stopPropagation());
      dialog.addEventListener('close',()=>button.focus());
    }
    const keys=window.__city?.input?.keys;if(keys)for(const key of Object.keys(keys))keys[key]=0;
    refresh();if(!dialog.open)dialog.showModal();
  });
}
