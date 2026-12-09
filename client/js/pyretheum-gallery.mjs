// Fixed catalog of public editions selected on XRP.cafe and checked on XRPL.
// Artwork is served locally; no marketplace polling, wallet requests or trading.
import * as THREE from 'three';
const ART = new URL('../assets/pyretheum-gallery/', import.meta.url);
export const GALLERIES = Object.freeze({
  protocol: Object.freeze({title:'589 Protocol Gallery', short:'589 PROTOCOL', slug:'burn-589-protocol', holderKey:'589', side:-1, level:0, accent:'#d9a15a'}),
  firekeepers: Object.freeze({title:'Hall of Firekeepers', short:'HALL OF FIREKEEPERS', slug:'burn-the-sacred-20', holderKey:'fk', side:1, level:0, accent:'#e0704a'}),
  racc: Object.freeze({title:'RACC Gallery', short:'RACC GALLERY', slug:'left-hand-savag3', holderKey:'racc', side:1, level:7, accent:'#b8b4c8'}),
});
export const roomAt = ({x,y,z}) => {
  if(z<0||z>8||Math.abs(x)<18.03||Math.abs(x)>28) return null;
  return Object.entries(GALLERIES).find(([,g])=>Math.abs(y-g.level)<2 && x*g.side>0)?.[0] || null;
};
export const collectionHref = g => 'https://xrp.cafe/collection/'+g.slug;
export const editionHref = id => /^[0-9A-F]{64}$/.test(id) ? 'https://xrp.cafe/nft/'+id : null;
export function artworkHref(file) { return /^(protocol|firekeepers|racc)-(?:[1-9]|1[0-2])\.webp$/.test(file) ? new URL(file,ART).href : null; }
export const galleryFrame = (side,i) => ({x:side*(19.25+(i%6)*1.45),north:i<6,span:1.23});
export const galleryOwnerLine = (entry,full=false) => entry?.state==='burned'?'Burned · no owner':
  entry?.state==='owned' && /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(entry.wallet)
    ? 'Owner · '+(full?entry.wallet:entry.wallet.slice(0,6)+'…'+entry.wallet.slice(-5))
    : 'Owner unavailable';
export function createExhibitTextures() {
  const loader = new THREE.TextureLoader(), frames = new Map();
  let room = null, ticket = 0;
  function add(key, material, row) { if(!frames.has(key)) frames.set(key,[]); frames.get(key).push({material,row}); }
  function select(key) {
    if(room===key)return;
    const session=++ticket;
    for(const {material} of frames.get(room)||[]) {
      if(material.map){ material.map.dispose(); material.map=null; material.needsUpdate=true; }
      material.color.setHex(0x44352f);
    }
    room=key;
    for(const {material,row} of frames.get(key)||[]) {
      const href=artworkHref(row.file); if(!href)continue;
      loader.loadAsync(href).then(tex=>{
        if(session!==ticket){tex.dispose();return;}
        tex.colorSpace=THREE.SRGBColorSpace;
        material.map=tex; material.color.setHex(0xffffff); material.needsUpdate=true;
      }).catch(()=>{});
    }
  }
  return {add,select,materialAt:(key,i)=>frames.get(key)?.[i]?.material,stats:()=>({room,textures:(frames.get(room)||[]).filter(f=>f.material.map).length})};
}
