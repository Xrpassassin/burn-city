import A from 'node:assert/strict';
export async function checkVehicleHud(p,{critical=false}={}){
 await p.waitForFunction(()=>{
  const el=document.getElementById('city-loaner-status');
  if(!el||el.hidden||getComputedStyle(el).visibility!=='visible')return false;
  const r=el.getBoundingClientRect();
  const selectors='#hud,#rChip,#btns button,#btns a,#status,#minimap,#bcWalletChip,#gearBar button,#bcMenuGear,#joy,#tbtns button,#keysBtn,#prompt,#cityChat,#universe-toggle,#aegisNews,#banner,#recap,#bcNotifyLane .toast,#toasts .toast,#cityToast>*,.bc-wanted-panel,#city-loaner-showroom';
  return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight&&getComputedStyle(el).pointerEvents==='none'&&
   [...document.querySelectorAll(selectors)].every(e=>{
    const q=e.getBoundingClientRect(),s=getComputedStyle(e);
    return e.hidden||s.display==='none'||s.visibility!=='visible'||+s.opacity===0||q.width===0||q.height===0||r.right<=q.left||r.left>=q.right||r.bottom<=q.top||r.top>=q.bottom;
   });
 },null,{timeout:15000});
 const label=await p.locator('#city-loaner-status').textContent();
 A.match(label,/\d+ km\/hCondition \d+%/);
 if(critical)A.match(label,/Critical|Disabled/);
 return label;
}
