import {mountEstateBulkPreview} from './estates-bulk-preview-ui.mjs';
import {EXPANSION_DISTRICTS} from './estates-expansion-layout.mjs';

const districts=new Map(EXPANSION_DISTRICTS.map(d=>[d.tier,d.label]));
/** The standalone demo's plan is explicitly a simulation, not the listing catalog. */
export function mountEstatesExpansionBulkDemo(host,plan){
 if(!host||plan?.catalog?.saleStatus!=='expansion_preview_not_for_sale')return null;
 const {properties,tiers}=plan.catalog;
 const lots=properties.map(p=>({...p,district:p.tier==='trailer'&&!p.layout?'Existing trailer lots':districts.get(p.tier)||p.tier,released:true}));
 const view=mountEstateBulkPreview(host,{lots,tiers});
 const heading=host.querySelector('h2'),note=heading?.nextElementSibling;
 if(note)note.textContent='Simulated inventory only. Nothing is for sale here, and no lots or payments can be reserved.';
 return view;
}
if(new URLSearchParams(location.search).get('preview')==='1'){
 document.addEventListener('estate-expansion-preview-plan',e=>{
  mountEstatesExpansionBulkDemo(document.getElementById('estate-bulk-preview'),e.detail?.plan);
 });
}
