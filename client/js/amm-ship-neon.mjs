// Existing pool event classes only. Green represents an observable validated
// self-payment touching an AMM, NOT proof of a bot, profit or malicious intent.
export const LEGACY_SHIP_PALETTE=Object.freeze({swap:0x9fe8ff,big:0xff8a2a,route:0xc77dff,arb:0xffc64a,whale:0xfff6c8});
export const NEON_SHIP_PALETTE=Object.freeze({swap:0x3ceaff,big:0xffad39,route:0xa876ff,arb:0x21ff65,whale:0xfff6db});
export const shipNeonEnabled=q=>q.get('tx-neon')!=='0';
export const selfPaymentLoop=e=>e?.arb===true&&e?.kind==='Payment';
// A single known leg establishes the direction on this exact pool. If neither
// is known, or known legs contradict, the event is real but its path cannot be
// drawn directionally. No invented movement or inferred trader intent.
export function shipDirection(e,p){
 if(typeof p?.a!=='string'||typeof p?.b!=='string'||p.a===p.b)return null;
 const f=e?.from===p.a?true:e?.from===p.b?false:null;
 const t=e?.to===p.b?true:e?.to===p.a?false:null;
 return f===null?t:t===null?f:f===t?f:null;
}
// The live client supplies an explicit estimate flag; relay/replay records
// can omit it. Non-XRP pairs then use the existing estimated equivalent.
export function shipEstimated(e,p){return e?.estimate===true||(e?.estimate==null&&typeof p?.a==='string'&&typeof p?.b==='string'&&p.a!=='XRP'&&p.b!=='XRP');}

export const shipIsWhale=e=>!!(e&&e.pool&&e.xrp>=Math.max(500,(e.pool.tvl_xrp||0)*.03));
export const shipLegacyClass=(e,tradeMin,wh=shipIsWhale(e))=>wh?'whale':e.arb?'arb':e.hops>1?'route':e.xrp>=tradeMin?'big':'swap';
export const shipVisualClass=(e,tradeMin,neon,wh=shipIsWhale(e))=>{
 if(!neon)return shipLegacyClass(e,tradeMin,wh);
 return selfPaymentLoop(e)?'arb':wh?'whale':e.hops>1?'route':e.xrp>=tradeMin?'big':'swap';
};
export const shipNaturalScale=xrp=>Math.min(4,Math.max(.45,.45+.55*Math.log10(1+xrp)));
export const shipWhaleScale=(sc,wh)=>wh?Math.min(5,sc*1.4):sc;
export const SHIP_EMISSION=0.65;
export const LOOP_LABEL='Self-payment loop · possible arbitrage';
export const LOOP_NOTE='Observed loop: payment returns to the sender. Self-payment through an AMM may be arbitrage; it does not establish profit or automated trading.';
// Same standard material, same instance color and authored vertex trim, same
// existing draw and bloom pipeline. No added mesh, texture, light or pass.
export function installShipNeon(material,enabled){
 if(!enabled)return material;
 material.onBeforeCompile=shader=>{
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\n attribute float shipAccent;\n varying float vShipAccent;').replace('#include <begin_vertex>','#include <begin_vertex>\n vShipAccent = shipAccent;');
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\n varying float vShipAccent;').replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * vShipAccent * '+SHIP_EMISSION.toFixed(2)+';');
 };
 material.customProgramCacheKey=()=> 'amm-ship-neon-v2';
 return material;
}
