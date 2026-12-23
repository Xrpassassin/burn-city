// Opt-in waterfront finish for the existing fishing and boat piers. This
// paint treatment does not change geometry; deck support and boating authority
// stay in their current systems. The separately gated rail shape below shares
// the original mesh and material. No texture, new mesh, light or extra draw.
export function emberHarborEnabled(query, city) {
  return city === 'xrpl' && query.get('embervista') === '1' && query.get('emberharbor') === '1';
}

const PLANKS = [0x998368,0x8c785f,0x9b856a,0x84715a,0xa08c70,0x90795d,0x917e67];
const PILE=0x4d4135, EDGE=0x665544, RAIL=0x75828a;
export function paintDockTimber(three, geo, role, index=0) {
  const base=new three.Color(role==='plank'?PLANKS[index%PLANKS.length]:role==='pile'?PILE:role==='rail'?RAIL:EDGE);
  const p=geo.getAttribute('position'), n=geo.getAttribute('normal');
  const color=new Float32Array(p.count*3);
  for(let i=0;i<p.count;i++){
    // Top surfaces fade in the sun; sheltered sides and undersides read darker.
    const y=n.getY(i), shade=y>.5?1.02:y<-.5?.60:role==='plank'?.79:.87;
    color[i*3]=base.r*shade;color[i*3+1]=base.g*shade;color[i*3+2]=base.b*shade;
  }
  geo.setAttribute('color',new three.BufferAttribute(color,3));
  return geo;
}


// Staged fishing-pier edge replacement. Keep the existing rail's exact
// envelope; no object occupies new deck, lake or boat-access space.
export function emberPierRailsEnabled(query, city) {
  return emberHarborEnabled(query,city) && query.get('emberpierrails') === '1';
}
export function fishingPierEdgeParts(enabled) {
  if(!enabled)return [[.15,.9,22,-2.05,1.6,10,'edge'],[.15,.9,22,2.05,1.6,10,'edge']];
  const pieces=[];
  for(const x of [-2.05,2.05]){
    // Full-height wood uprights spaced ~2.43m along the existing edge,
    // and two understated marine-gray continuous hand/knee rails.
    for(let i=0;i<10;i++)pieces.push([.15,.9,.16,x,1.6,-.92+i*21.84/9,'edge']);
    pieces.push([.13,.11,22,x,1.995,10,'rail'],[.10,.09,22,x,1.47,10,'rail']);
  }
  return pieces;
}
