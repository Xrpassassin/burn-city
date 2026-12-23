// Only issued title IDs belong here, never reservations or payment intents.
// No wallet details are needed. This helper does not decide title validity.
export function issuedEstateLotVisibility(ids){
 if(!Array.isArray(ids)||ids.length>5000||ids.some(id=>typeof id!=='string'||!/^[a-z]+-\d{4}$/.test(id)))
  throw new TypeError('Expected issued expansion lot IDs');
 const issued=new Set(ids);
 return id=>issued.has(id);
}
export function visibleEstateBlock(block,isVisible){
 const lots=block.lots.filter(lot=>isVisible(lot.propertyId));
 if(lots.length===block.lots.length)return block;
 const visible=new Set(lots.map(lot=>lot.propertyId));
 return {...block,lots,...(block.cedar&&{
  cedar:{...block.cedar,driveways:block.cedar.driveways.filter(d=>visible.has(d.propertyId))}
 })};
}
