import { op, why } from '../space/gof-net.mjs';
import { canRequestOrbitReturn, orbitStorage, requestOrbitReturn } from '../space/orbit-return.mjs';

const ERR = {outpost_not_controlled:'Your faction no longer controls this outpost.',outpost_visit_expired:'Landing clearance expired. Return to orbit and request a new visit.',outpost_changed:'The outpost changed. Review the current upgrade or price.',mine_empty:'The mine is empty. Let it run a little longer.'};
export function mountOutpostPanel({sector,name,visit,orbit,draw=()=>{}}){
 const section=document.createElement('div');section.id='cqOutpost';
 section.style.cssText='position:fixed;inset:0;z-index:30;display:grid;place-items:center;padding:16px;background:#090e1b91;overflow:auto;touch-action:pan-y';
 const card=document.createElement('section');card.className='card';card.style.cssText+=';max-height:min(86svh,650px);touch-action:pan-y';
 card.setAttribute('aria-label','Surface outpost');
 card.innerHTML='<h1></h1><p class="note">Shared faction facilities · spend in-game credits only.</p><p role="status" aria-live="polite"></p><div class="cq-outpost-services"></div><div class="cq-outpost-exit"></div>';
 card.querySelector('h1').textContent=name+' · Surface outpost';
 const status=card.querySelector('[role=status]'),services=card.querySelector('.cq-outpost-services'),exit=card.querySelector('.cq-outpost-exit');
 const action=(title,handle,disabled=false)=>{const b=document.createElement('button');b.type='button';b.textContent=title;b.disabled=disabled;b.onclick=handle;return b;};
 const sectionFor=(title,desc)=>{const wrap=document.createElement('section');const h=document.createElement('h2'),p=document.createElement('p');h.textContent=title;p.textContent=desc;wrap.append(h,p);services.append(wrap);return wrap;};
 let busy=false;
 async function send(request,showResult){
  if(busy)return;busy=true;
  for(const b of services.querySelectorAll('button'))b.disabled=true;
  const r=await op({sector,visit,...request});busy=false;
  if(r.outpost){render(r.outpost);draw(r.outpost);}
  else if(!r.ok)services.replaceChildren();
  status.textContent=r.ok?(showResult?.(r)??''):(ERR[r.reason]||why(r.reason));
 }
 function render(v){
  services.replaceChildren();
  const top=document.createElement('p');top.textContent=v.credits.toLocaleString()+' credits · '+Math.max(0,v.cargoFree)+' cargo space free';services.append(top);
  const post=sectionFor('Trading post · Level '+v.post,'New stock opens as your faction improves the market.');
  if(v.postCost)post.append(action('Upgrade trading post · '+v.postCost+' credits',()=>send({op:'outpost-upgrade',facility:'post',level:v.post},()=> 'Trading post upgraded.'),v.credits<v.postCost));
  const goods=document.createElement('div');goods.className='row';
  for(const good of v.goods)goods.append(action(good.name+' · '+good.unit+' cr',()=>send({op:'outpost-buy',good:good.id,qty:1,unit:good.unit},()=>good.name+' loaded.'),v.credits<good.unit));
  post.append(goods);
  const mine=sectionFor('Local mine · Level '+v.mine,`${v.ore} of ${v.oreCap} ore stocked · produces ${v.orePerCycle} every ${v.cycleMinutes} min.`);
  mine.append(action('Load ore into ship',()=>send({op:'outpost-load'},r=>r.ore+' ore loaded.'),!v.ore||v.cargoFree<=0));
  if(v.mineCost)mine.append(action('Upgrade mine · '+v.mineCost+' credits',()=>send({op:'outpost-upgrade',facility:'mine',level:v.mine},()=> 'Local mine upgraded.'),v.credits<v.mineCost));
  mine.append(action('Refresh stock',()=>send({op:'outpost-status'})));
 }
 exit.append(action('Return to Orbit',async()=>{
  if(busy)return;
  let accepted=false;try{accepted=requestOrbitReturn(orbitStorage(),orbit,sector);}catch{}
  if(!accepted){status.textContent='Orbit link unavailable. Use Back to City to launch again.';return;}
  await op({op:'outpost-leave',sector,visit});
  const url=new URL('../',location.href);url.searchParams.set('orbitReturn',orbit);location.replace(url.href);
 },!canRequestOrbitReturn(orbitStorage(),orbit,sector)));
 const home=document.createElement('a');home.href='../';home.textContent='Back to City';exit.append(home);
 section.append(card);document.body.append(section);
 status.textContent='Checking landing clearance…';
 void send({op:'outpost-status'});
}
