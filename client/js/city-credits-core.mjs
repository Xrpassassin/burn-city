import { cityProfile } from './chain-city.mjs';

// A browser-only rehearsal. Never use these balances or outcomes for live ownership.
export const TARGETS = Object.freeze([
 Object.freeze({ id:'runner', label:'Scrap runner drone', hp:18, hit:6, drop:Object.freeze([4,8]) }),
 Object.freeze({ id:'guard', label:'Armored salvage drone', hp:36, hit:14, drop:Object.freeze([11,18]) })
]);
const item=(id,kind,label,price,quantity=1)=>Object.freeze({id,kind,label,price,quantity});
export const CATALOG = Object.freeze([
 item('pulse','weapon','Pulse sidearm',14), item('carbine','weapon','Ember carbine',32),
 item('cells','ammo','Energy cells × 12',5,12), item('shield','shield','Energy shield · 30 capacity',12),
 item('comet','vehicle','Comet hatchback',28), item('ember','vehicle','Ember sedan',40),
 item('mesa','vehicle','Mesa SUV',50), item('forge','vehicle','Forge pickup',60)
]);
export function creditsPreviewAvailable(scene,flag,npc) { return flag==='preview' && npc==='nia' && (scene==='xrpl' || !!cityProfile(scene)); }

export const CREDITS_SAVE_KEY='burn.city-credits.rehearsal.v1';
const max=1_000_000;
const integer=(n,high)=>Number.isSafeInteger(n)&&n>=0&&n<=high;
export function readCreditsSave(raw){
 if(typeof raw!=='string'||raw.length>2048)return null;
 try{
  const s=JSON.parse(raw);
  if(!s||s.v!==1||!integer(s.earned,max)||!integer(s.credits,s.earned)
     ||!integer(s.ammo,max)||!integer(s.shield,30)||!integer(s.pickup,18)
     ||!Array.isArray(s.inventory)||s.inventory.length>CATALOG.length)return null;
  const inventory=[...new Set(s.inventory)];
  if(inventory.length!==s.inventory.length||!inventory.every(id=>CATALOG.some(q=>q.id===id&&q.kind!=='ammo')))return null;
  return {v:1,earned:s.earned,credits:s.credits,ammo:s.ammo,shield:s.shield,pickup:s.pickup,inventory};
 }catch{return null;}
}

// Save only practice progress, not identity, credentials, or a running fight.
export function createCreditsRehearsal(random=Math.random,saved=null) {
 const goods=new Map((saved?.inventory??[]).map(id=>[id,true]));
 let credits=saved?.credits??0, earned=saved?.earned??0, ammo=saved?.ammo??0, shield=saved?.shield??0;
 let fight=null, pickup=saved?.pickup??0;
 let notice=pickup?'You have a pending salvage pickup.':'Choose a hostile drone to run the salvage drill.';
 const has=id=>goods.has(id);
 const getWeapon=id=>id==='pulse'&&has(id)?18:id==='carbine'&&has(id)?25:0;
 const tell=t=>(notice=t,{ok:false});
 return {
  save:()=>({v:1,earned,credits,ammo,shield,pickup,inventory:[...goods.keys()]}),
  state:()=>({earned,credits,ammo,shield,inventory:[...goods.keys()],fight:fight?{ ...fight }:null,pickup,notice}),
  start(id){
   if(fight||pickup) return tell('Finish the drill or collect the pending salvage first.');
   const target=TARGETS.find(q=>q.id===id);if(!target)return tell('Choose a marked training drone.');
   fight={id,hp:target.hp,player:40};notice=target.label+' is active.';
   return {ok:true};
  },
  strike(id){
   if(!fight)return tell('Start a salvage drill first.');
   if(id!=='baton'&&!getWeapon(id))return tell('Purchase that weapon first.');
   if(id!=='baton'&&ammo<1)return tell('No energy cells. Use the training baton.');
   const target=TARGETS.find(q=>q.id===fight.id);
   if(id!=='baton')ammo--;
   fight.hp=Math.max(0,fight.hp-(id==='baton'?9:getWeapon(id)));
   if(fight.hp===0){
    const [min,max]=target.drop, roll=random();
    pickup=min+Math.min(max-min,Math.floor(Math.max(0,Number.isFinite(roll)?roll:0)*(max-min+1)));
    fight=null;notice=target.label+' disabled. Pick up its '+pickup+' City Credits.';
    return {ok:true};
   }
   const absorbed=Math.min(target.hit,shield);shield-=absorbed;
   fight.player=Math.max(0,fight.player-target.hit+absorbed);
   if(fight.player===0){fight=null;notice='Drill lost. No credits dropped.';}
   else notice=target.label+' returned fire.'+(absorbed?' Your shield absorbed '+absorbed+'.':'');
   return {ok:true};
  },
  collect(){
   if(!pickup)return tell('No salvage to collect.');
   const gained=Math.min(pickup,max-earned);
   credits+=gained;earned+=gained;notice=gained?'Collected '+gained+' City Credits.':'Practice earning limit reached.';pickup=0;
   return {ok:true};
  },
  buy(id){
   if(fight)return tell('Finish the drill before shopping.');
   const spec=CATALOG.find(q=>q.id===id);
   if(!spec)return tell('Product unavailable.');
   if((spec.kind==='weapon'||spec.kind==='vehicle')&&has(id))return tell('Already purchased in this rehearsal.');
   if(spec.kind==='shield'&&shield===30)return tell('Shield is already at full capacity.');
   if(spec.kind==='ammo'&&ammo+spec.quantity>max)return tell('Energy cells are full.');
   if(credits<spec.price)return tell('Not enough City Credits.');
   credits-=spec.price;
   if(spec.kind==='ammo')ammo+=spec.quantity;
   else {goods.set(id,true);if(spec.kind==='shield')shield=30;}
   notice='Purchased '+spec.label+(spec.kind==='vehicle'?' in the showroom rehearsal.':'')+' for '+spec.price+' City Credits.';
   return {ok:true};
  }
 };
}
