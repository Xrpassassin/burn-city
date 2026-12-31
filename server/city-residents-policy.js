'use strict';
// Release only the two existing named, checked shared residents and their
// in-memory AION routine on the actual public XRPL citywide host. The citywide
// admission remains with city-wanted; other rooms/local previews stay opt-in.
// Explicit feature flags (including a deliberate '0') always prevail.
const choose=(env,key,fallback)=>env[key]===undefined?fallback:env[key]==='1';
const legacyPreview=env=>['CITY_SHARED_RESIDENT_OFFICER','CITY_SHARED_RESIDENT_SOCIAL',
  'CITY_SHARED_RESIDENT_DECISIONS','CITY_SHARED_RESIDENT_HELP','CITY_SHARED_TRAFFIC']
  .some(key=>env[key]==='1');
function namedResidentPolicy(room,citywide,env=process.env){
  if(room!=='xrpl'||citywide!==true)return {residents:false,routine:false,civic:false};
  const production=env.FLY_APP_NAME==='burn-city-game';
  // Preserve explicitly configured older previews' authored timing unless
  // their operator separately enables the new routine. No implicit officer,
  // social pair, courier, or persistence roll-out.
  const legacy=legacyPreview(env);
  const residents=choose(env,'CITY_SHARED_RESIDENT',production);
  const routine=residents&&choose(env,'CITY_SHARED_RESIDENT_ROUTINE',
    production&&!legacy&&env.NPC_SHARED_MEMORY!=='0');
  const civic=choose(env,'CITY_CIVIC_SIM',production&&routine);
  return {residents,routine,civic};
}
// The existing bounded executive reaction needs both the accepted routine
// and civic event bridge. Default only on the ordinary public named-resident
// path; explicit legacy fixture flags still work and explicit 0 rolls back.
function namedResidentWithdrawalPolicy(room,citywide,env=process.env){
  const plan=namedResidentPolicy(room,citywide,env);
  return plan.residents&&plan.routine&&plan.civic&&choose(env,'CITY_SHARED_RESIDENT_WITHDRAWAL',
    env.FLY_APP_NAME==='burn-city-game'&&!legacyPreview(env)&&env.NPC_SHARED_MEMORY!=='0');
}
module.exports={namedResidentPolicy,namedResidentWithdrawalPolicy};
