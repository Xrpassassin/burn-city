import { civilization } from './universe-catalog.mjs';

export const HOME_KEY='bc_universe_home_v1';
const ROOT='xrpl';
const LEGACY=['mode','pos','cam','view','replay','game','estate','walletcity','from'];
const previewable=c=>!!c&&(c.id===ROOT||c.pilot||c.waveTwo);

export function readHome(getStorage=()=>globalThis.localStorage){
 try {
  const city=civilization(getStorage()?.getItem(HOME_KEY));
  return previewable(city)?city.id:ROOT;
 } catch {return ROOT;}
}

export function saveHome(id,getStorage=()=>globalThis.localStorage){
 if(!previewable(civilization(id)))return false;
 try {
  const storage=getStorage();
  if(!storage)return false;
  if(id===ROOT)storage.removeItem(HOME_KEY);
  else storage.setItem(HOME_KEY,id);
  return true;
 } catch {return false;}
}

export function chooseUniverseEntry(query,{home=ROOT,restored=false}={}){
 const params=new URLSearchParams(query);
 const manual=params.get('universe')==='pilot', wave=params.get('universeWave')==='2';
 const explicit=params.has('city');
 const city=civilization(explicit?params.get('city'):home);
 // A share URL overrides preferences. Existing game returns and links to
 // specific BURN views still outrank the saved preference on this browser.
 if(explicit&&(!city||!previewable(city)))return {load:true,wave,city:null,notice:city?'This city isn’t open yet. You’re in BURN City.':'City not found. You’re in BURN City.'};
 const destination=city?.id!==ROOT&&previewable(city)&&(explicit||!restored&&!LEGACY.some(k=>params.has(k)))?city:null;
 return {load:manual||!!destination,wave:wave||!!destination?.waveTwo,city:destination?.id??null,notice:null};
}

export function cityShareUrl(locationHref,id){
 if(!civilization(id))return null;
 const u=new URL(locationHref);
 if(!['https:','http:'].includes(u.protocol))return null;
 u.search='';u.hash='';
 u.searchParams.set('city',id);
 return u.href;
}
