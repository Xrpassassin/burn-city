// Opt-in waterfront finish for the existing fishing and boat piers. This
// only paints the existing geometry; deck support and boating authority stay
// in their current systems. No texture, new mesh, light or extra draw.
export function emberHarborEnabled(query, city) {
  return city === 'xrpl' && query.get('embervista') === '1' && query.get('emberharbor') === '1';
}

const PLANKS = [0x998368,0x8c785f,0x9b856a,0x84715a,0xa08c70,0x90795d,0x917e67];
const PILE=0x4d4135, EDGE=0x665544;
export function paintDockTimber(three, geo, role, index=0) {
  const base=new three.Color(role==='plank'?PLANKS[index%PLANKS.length]:role==='pile'?PILE:EDGE);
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
