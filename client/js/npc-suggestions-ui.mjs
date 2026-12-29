import { npcSuggestionReport, npcSuggestionMarkdown } from './npc-suggestions.mjs';

// Keep all evidence as text, never treat a resident's proposal as HTML or a
// command. The original Markdown/JSON exports still use the original report.
const STYLES=`
#npcSuggestions{box-sizing:border-box;width:min(680px,calc(100vw - 16px));height:min(720px,calc(100dvh - 16px));max-height:calc(100dvh - 16px);margin:auto;padding:0;border:1px solid #8d795f;border-radius:14px;background:#151a21;color:#f3e8d6;overflow:hidden;font:14px/1.4 system-ui,-apple-system,sans-serif;letter-spacing:normal;box-shadow:0 16px 72px #000a;text-align:left}
#npcSuggestions:not([open]){display:none}
#npcSuggestions[open]{display:flex;flex-direction:column}
#npcSuggestions::backdrop{background:#070a0bbb}
#npcSuggestions *,#npcSuggestions *::before,#npcSuggestions *::after{box-sizing:border-box}
#npcSuggestions .ni-header{flex:none;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 14px;border-bottom:1px solid #3d3b38;background:#1b2027}
#npcSuggestions .ni-heading{min-width:0}
#npcSuggestions .ni-kicker{margin:0;color:#d6ab69;font-size:11px;letter-spacing:.14em;text-transform:uppercase;font-weight:700}
#npcSuggestions h2{margin:1px 0 0;color:#f5e9d4;font-size:23px;line-height:1.15;font-weight:750;letter-spacing:normal}
#npcSuggestions button{appearance:none;margin:0;min-width:0;min-height:44px;line-height:1.25;padding:7px 8px;font:650 12px/1.25 system-ui,-apple-system,sans-serif;white-space:normal;overflow-wrap:anywhere;border:1px solid #575149;border-radius:8px;background:#20262d;color:#f4eadb;touch-action:manipulation;cursor:pointer}
#npcSuggestions button:disabled{opacity:.48;cursor:default}
#npcSuggestions button:focus-visible,#npcSuggestions summary:focus-visible,#npcSuggestions textarea:focus-visible,#npcSuggestions .ni-main:focus-visible{outline:2px solid #fdc981;outline-offset:2px}
#npcSuggestions .ni-close{flex:none;padding:9px 15px;min-width:60px}
#npcSuggestions .ni-main{min-height:0;min-width:0;flex:1;overflow:auto;overscroll-behavior:contain;touch-action:pan-y;-webkit-overflow-scrolling:touch;padding:12px 14px 16px;scrollbar-gutter:stable;scrollbar-width:thin;scrollbar-color:#71604c #151a21}
#npcSuggestions .ni-meta{display:flex;flex-direction:column;gap:3px;margin-bottom:10px}
#npcSuggestions .ni-status{margin:0;color:#f3e8d6;font-weight:700;font-size:15px;line-height:1.3}
#npcSuggestions .ni-scope{margin:0;color:#aab6be;font-size:12px;line-height:1.3;overflow-wrap:anywhere}
#npcSuggestions .ni-policy{display:inline-block;margin:2px 0 0;color:#d6ab69;font-size:12px;line-height:1.3}
#npcSuggestions .ni-notice:not(:empty){margin:5px 0 0;color:#bddccf;font-size:12px}
#npcSuggestions .ni-list{display:grid;gap:10px;min-width:0}
#npcSuggestions .ni-card{min-width:0;border:1px solid #45433f;border-left:3px solid #c99455;background:#222930;border-radius:9px;padding:12px;color:#f3e8d6;overflow-wrap:anywhere}
#npcSuggestions .ni-card-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px}
#npcSuggestions .ni-person{display:flex;align-items:center;gap:8px;min-width:0}
#npcSuggestions .ni-initial{flex:none;display:grid;place-items:center;background:#34342f;color:#e6b879;border:1px solid #6f5a40;border-radius:50%;height:36px;width:36px;font-weight:750}
#npcSuggestions .ni-name{margin:0;color:#f4e8d6;font-weight:700;font-size:14px;line-height:1.2}
#npcSuggestions .ni-role{margin:2px 0 0;color:#aab6be;font-size:12px;line-height:1.2}
#npcSuggestions .ni-category{max-width:100%;color:#e8bd85;border:1px solid #685641;background:#2b2a27;border-radius:6px;padding:4px 7px;font-size:11px;font-weight:700;text-transform:capitalize}
#npcSuggestions .ni-request{font-size:16px;line-height:1.35;margin:0 0 7px;color:#fff4e3;font-weight:650}
#npcSuggestions .ni-reason{font-size:13px;line-height:1.4;color:#d0d6d8;margin:0 0 8px}
#npcSuggestions .ni-location{margin:0 0 4px;color:#aab6be;font-size:11px}
#npcSuggestions details{min-width:0}
#npcSuggestions summary{min-height:44px;display:list-item;align-content:center;padding:9px 0;color:#d8b37f;cursor:pointer;font-size:12px;font-weight:700;touch-action:manipulation}
#npcSuggestions .ni-card details{border-top:1px solid #41464a}
#npcSuggestions .ni-detail{margin:0 0 8px;padding:8px 0 2px;color:#d0d6d8;font-size:13px;overflow-wrap:anywhere}
#npcSuggestions .ni-detail h4{margin:0 0 4px;color:#e9d8bd;font-size:12px;text-transform:none}
#npcSuggestions .ni-detail ul{margin:0 0 12px;padding-left:20px}
#npcSuggestions .ni-detail li{margin:4px 0}
#npcSuggestions .ni-card-note{color:#aab6be;font-size:12px;margin:0}
#npcSuggestions .ni-placeholder{border:1px dashed #5f5c55;padding:18px 14px;border-radius:9px;background:#1b2229;color:#d5d8d6}
#npcSuggestions .ni-placeholder h3{font-size:15px;line-height:1.3;margin:0 0 5px;color:#f4eadb}
#npcSuggestions .ni-placeholder p{margin:0;font-size:13px}
#npcSuggestions .ni-raw{margin-top:8px}
#npcSuggestions textarea{display:block;resize:vertical;width:100%;min-height:100px;height:220px;max-height:40dvh;background:#0d1116;color:#f4ede3;border:1px solid #545956;border-radius:7px;padding:9px;font:12px/1.5 ui-monospace,monospace;user-select:text;-webkit-user-select:text}
#npcSuggestions .ni-actions{flex:none;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;border-top:1px solid #3d3b38;padding:9px 12px;background:#1b2027}
#npcSuggestions .ni-copy{background:#bd8650;color:#16130f;border-color:#efbd83;font-weight:750}
@media(min-width:500px){#npcSuggestions .ni-actions{grid-template-columns:repeat(4,minmax(0,1fr))}}
@media(max-height:420px){
 #npcSuggestions .ni-header{padding:5px 10px}#npcSuggestions .ni-heading{display:flex;align-items:center;gap:10px}#npcSuggestions .ni-kicker{display:none}#npcSuggestions h2{font-size:20px;margin:0}
 #npcSuggestions .ni-main{padding:7px 10px 10px}#npcSuggestions .ni-actions{padding:5px 8px}
 #npcSuggestions .ni-card{padding:9px}#npcSuggestions .ni-card-head{margin-bottom:5px}#npcSuggestions .ni-meta{margin-bottom:6px;gap:1px}
 #npcSuggestions .ni-initial{width:30px;height:30px}#npcSuggestions .ni-request{font-size:15px;margin-bottom:4px}
}
`;
const node=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=String(text);return el;};
const safeText=value=>typeof value==='string'?value:typeof value==='number'&&Number.isFinite(value)?String(value):'';
const displayTime=at=>typeof at==='number'&&Number.isFinite(at)&&Math.abs(at)<=8640000000000000?new Date(at).toISOString():safeText(at);
const list=(parent,title,values)=>{
  if(!values.length)return;
  parent.append(node('h4',null,title));const ul=node('ul');for(const value of values)ul.append(node('li',null,value));parent.append(ul);
};
function evidenceLine(e) {
  const event=[safeText(e?.kind),safeText(e?.place),displayTime(e?.at)].filter(Boolean).join(' · ');
  const metrics=['caught','missed','late'].filter(k=>Number.isFinite(e?.[k])).map(k=>k+': '+e[k]);
  return [event,...metrics,safeText(e?.replay)?'Replay: '+e.replay:''].filter(Boolean).join(' · ');
}
// Render only supplied facts. Absence of evidence never becomes a made-up
// badge, score, identity, status, or independent corroboration claim.
export function renderNpcSuggestionCards(container,suggestions) {
  container.replaceChildren();
  for(const idea of suggestions){
    const name=safeText(idea?.npc?.name),role=safeText(idea?.npc?.role),npcId=safeText(idea?.npc?.id),category=safeText(idea?.category);
    const card=node('article','ni-card');const categoryHeader=node('div','ni-card-head');const person=node('div','ni-person');
    if(name){const initial=node('span','ni-initial',Array.from(name.trim())[0]?.toUpperCase()||'?');initial.setAttribute('aria-hidden','true');person.append(initial);}
    const identity=node('div');identity.append(node('h3','ni-name',name||npcId||'Unnamed NPC'),node('p','ni-role',[role,npcId&&npcId!==name?npcId:''].filter(Boolean).join(' · ')));person.append(identity);categoryHeader.append(person);
    if(category)categoryHeader.append(node('span','ni-category',category.replace(/-/g,' ')));
    card.append(categoryHeader,node('p','ni-request',safeText(idea?.request)));
    if(safeText(idea?.reason))card.append(node('p','ni-reason',idea.reason));
    if(safeText(idea?.place))card.append(node('p','ni-location','Location: '+idea.place));
    const evidence=Array.isArray(idea?.evidence)?idea.evidence.map(evidenceLine).filter(Boolean):[];
    const files=Array.isArray(idea?.suggestedFiles)?idea.suggestedFiles.map(safeText).filter(Boolean):[];
    const checks=Array.isArray(idea?.acceptanceChecks)?idea.acceptanceChecks.map(safeText).filter(Boolean):[];
    const details=node('details');details.append(node('summary',null,evidence.length?'Evidence & review checks · '+evidence.length+' records':'Evidence & review checks'));
    const detail=node('div','ni-detail');list(detail,'Recorded observations',evidence);list(detail,'Relevant files',files);list(detail,'Acceptance checks',checks);
    const status=safeText(idea?.status);if(status)detail.append(node('p','ni-card-note','Report status: '+status));
    details.append(detail);card.append(details);container.append(card);
  }
}
export function mountNpcSuggestions(button,getMinds,{getReport=null}={}) {
  if(!button)return;
  let dialog=null,report=null,area=null,status=null,scope=null,notice=null,body=null,cards=null,raw=null,refreshSeq=0;
  const exportButtons=[];
  const setExports=disabled=>{for(const b of exportButtons)b.disabled=disabled;};
  const placeholder=(title,copy)=>{const state=node('div','ni-placeholder');state.append(node('h3',null,title),node('p',null,copy));cards.replaceChildren(state);};
  const clear=(state,label)=>{
    report=null;area.value='';scope.textContent='';notice.textContent='';raw.open=false;raw.hidden=true;
    status.textContent=label;dialog.dataset.reportState=state;cards.setAttribute('aria-busy',String(state==='loading'));setExports(true);body.scrollTop=0;
  };
  const refresh=async()=>{
    const seq=++refreshSeq;clear('loading','Loading NPC ideas…');
    placeholder('Collecting observations','Requesting the current report.');
    try{
      const next=getReport?await getReport():npcSuggestionReport(getMinds());
      if(seq!==refreshSeq||!dialog.open)return;
      if(!next||!Array.isArray(next.suggestions)||typeof next.scope!=='string')throw Error('invalid report');
      const markdown=npcSuggestionMarkdown(next); // unchanged, original export format
      report=next;area.value=markdown;scope.textContent=next.scope;
      const count=report.suggestions.length;status.textContent=count+' '+(count===1?'suggestion':'suggestions');
      dialog.dataset.reportState=count?'ready':'empty';raw.hidden=false;
      if(count)renderNpcSuggestionCards(cards,report.suggestions);
      else placeholder('No evidence-backed suggestions yet','NPCs need more actual experiences before proposing changes.');
      cards.setAttribute('aria-busy','false');setExports(false);
    }catch{
      if(seq!==refreshSeq||!dialog.open)return;
      clear('offline','NPC ideas unavailable');
      placeholder('Could not load the report','Try Refresh when the server is reachable. No new report is available to export.');
    }
  };
  const download=(text,type,name)=>{const url=URL.createObjectURL(new Blob([text],{type}));const a=node('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);};
  button.addEventListener('click',()=>{
    if(!dialog){
      if(!document.getElementById('npcSuggestionsStyle')){const css=node('style');css.id='npcSuggestionsStyle';css.textContent=STYLES;document.head.append(css);}
      dialog=node('dialog');dialog.id='npcSuggestions';dialog.setAttribute('aria-labelledby','npcSuggestionsTitle');
      const header=node('header','ni-header'),heading=node('div','ni-heading'),title=node('h2',null,'NPC ideas');
      heading.append(node('p','ni-kicker','Citizen feedback'),title);title.id='npcSuggestionsTitle';
      const close=node('button','ni-close','Close');close.type='button';close.addEventListener('click',()=>dialog.close());header.append(heading,close);dialog.append(header);
      body=node('div','ni-main');body.tabIndex=0;body.setAttribute('role','region');body.setAttribute('aria-label','NPC ideas report');const meta=node('div','ni-meta');
      status=node('p','ni-status');status.setAttribute('role','status');scope=node('p','ni-scope');
      notice=node('p','ni-notice');notice.setAttribute('role','status');
      meta.append(status,scope,node('p','ni-policy','Review only · Validate suggestions before deployment.'),notice);body.append(meta);
      cards=node('div','ni-list');body.append(cards);
      raw=node('details','ni-raw');raw.hidden=true;raw.append(node('summary',null,'View original Markdown'));area=node('textarea');
      area.readOnly=true;area.setAttribute('aria-label','NPC suggestions for your coding assistant');raw.append(area);body.append(raw);dialog.append(body);
      const row=node('div','ni-actions');dialog.append(row);
      const action=(label,fn,cls='ni-action',isExport=false)=>{const b=node('button',cls,label);b.type='button';b.addEventListener('click',fn);row.append(b);if(isExport)exportButtons.push(b);};
      action('Refresh',refresh);
      action('Copy for coding AI',async()=>{if(!report)return;const current=report,text=area.value;try{await navigator.clipboard.writeText(text);if(report===current)notice.textContent='Copied the original report.';}catch{if(report!==current)return;raw.open=true;area.focus();area.select();notice.textContent='Select and copy the report, or use Download Markdown.';}},'ni-action ni-copy',true);
      action('Download Markdown',()=>{if(report)download(area.value,'text/markdown;charset=utf-8','burn-city-npc-suggestions.md');},'ni-action',true);
      action('Download JSON',()=>{if(report)download(JSON.stringify(report,null,2),'application/json','burn-city-npc-suggestions.json');},'ni-action',true);
      document.body.append(dialog);
      dialog.addEventListener('keydown',e=>e.stopPropagation());dialog.addEventListener('keyup',e=>e.stopPropagation());
      dialog.addEventListener('close',()=>{refreshSeq++;report=null;setExports(true);window.__bcMenu?.repositionGear?.();const returnTo=button.getClientRects().length?button:document.getElementById('bcMenuGear');returnTo?.focus({preventScroll:true});});
    }
    const keys=window.__city?.input?.keys;if(keys)for(const key of Object.keys(keys))keys[key]=0;
    if(!dialog.open)dialog.showModal();refresh();
  });
}
