import { CATALOG, TARGETS, CREDITS_SAVE_KEY, createCreditsRehearsal, readCreditsSave } from './city-credits-core.mjs';

// Shared by city links on this origin. Never send the local save to a server.
let storage=null, last=null, diskOK=false;
try{
 storage=window.localStorage;
 last=storage.getItem(CREDITS_SAVE_KEY);
 diskOK=true;
}catch{storage=null;}
let rehearsal=createCreditsRehearsal(Math.random,readCreditsSave(last));
export function addCreditsPreview(parent,doc=document){
 const el=(tag,str)=>{const node=doc.createElement(tag);if(str)node.textContent=str;return node;};
 const root=el('details');root.className='npcc-cinder npcc-credits';
 const title=el('summary','City Credits · Salvage rehearsal');
 const note=el('p');
 const saveNotice=el('p');saveNotice.setAttribute('role','status');
 const balance=el('p');balance.dataset.creditsBalance='';
 const notice=el('p');notice.setAttribute('role','status');notice.dataset.creditsNotice='';
 const opponent=el('p');
 const actions=el('div');
 const shelf=el('details'), shelfTitle=el('summary','Outfitter & vehicle market');
 shelf.append(shelfTitle);
 const button=(where,label,fn)=>{
  const b=el('button',label);b.type='button';
  b.addEventListener('click',()=>{
   // A second tab may have newer progress. Never act on its old displayed balance.
   try{
    if(storage){
     const current=storage.getItem(CREDITS_SAVE_KEY);
     if(current!==last){
      last=current;rehearsal=createCreditsRehearsal(Math.random,readCreditsSave(last));
      saveNotice.textContent='Progress changed in another tab. Review it, then try again.';
      refresh();return;
     }
    }
   }catch{storage=null;diskOK=false;}
   const prior=JSON.stringify(rehearsal.save());
   fn();
   const next=JSON.stringify(rehearsal.save());
   if(prior!==next&&storage){
    try{storage.setItem(CREDITS_SAVE_KEY,next);last=next;}
    catch{storage=null;diskOK=false;}
   }
   saveNotice.textContent='';
   refresh();
  });where.append(b);return b;
 };
 const start=TARGETS.map(q=>button(actions,'Start: '+q.label,()=>rehearsal.start(q.id)));
 const loot=button(actions,'Collect dropped credits',()=>rehearsal.collect());
 const baton=button(actions,'Strike with training baton',()=>rehearsal.strike('baton'));
 const pulse=button(actions,'Fire pulse sidearm',()=>rehearsal.strike('pulse'));
 const carbine=button(actions,'Fire Ember carbine',()=>rehearsal.strike('carbine'));
 const headings={weapon:'Weapons',ammo:'Ammo',shield:'Energy shields',vehicle:'Vehicle showroom'};
 const sections={};
 const items=CATALOG.map(q=>{
  if(!sections[q.kind]){
   const section=sections[q.kind]=el('div');
   section.append(el('strong',headings[q.kind]));shelf.append(section);
  }
  return [q,button(sections[q.kind],q.label+' · '+q.price+' credits',()=>rehearsal.buy(q.id))];
 });
 function refresh(){
  note.textContent=(diskOK?'Practice progress is saved in this browser across cities.':'Browser storage unavailable. Progress lasts until reload.')+' It has no wallet value; showroom cars don’t spawn.';
  const s=rehearsal.state(), f=s.fight;
  balance.textContent=s.credits+' City Credits · '+s.ammo+' cells · Shield '+s.shield+' · '+s.earned+' earned';
  notice.textContent=s.notice;
  opponent.hidden=!f;
  opponent.textContent=f?'Drone integrity: '+f.hp+' · Your integrity: '+f.player:'';
  for(const b of start)b.disabled=!!f||s.pickup>0;
  loot.disabled=!s.pickup;loot.textContent=s.pickup?'Collect '+s.pickup+' City Credits':'Collect dropped credits';
  baton.disabled=!f;
  pulse.disabled=!f||!s.ammo;pulse.hidden=!s.inventory.includes('pulse');
  carbine.disabled=!f||!s.ammo;carbine.hidden=!s.inventory.includes('carbine');
  for(const [q,b] of items){
   const owned=(q.kind==='weapon'||q.kind==='vehicle')&&s.inventory.includes(q.id);
   b.disabled=owned||!!f||s.credits<q.price||(q.kind==='shield'&&s.shield===30);
   b.textContent=q.label+' · '+(owned?'Purchased':q.price+' credits');
  }
 }
 root.append(title,note,balance,saveNotice,opponent,actions,notice,shelf);parent.append(root);refresh();
}
