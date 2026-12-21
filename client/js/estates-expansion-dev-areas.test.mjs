import assert from 'node:assert/strict';
import {test} from 'node:test';
import {buildEstateExpansion} from './estates-expansion-layout.mjs';
import {planCedarExtension,planCedarFootprint,rehearseCedarExtension} from './estates-expansion-dev-areas.mjs';
import {describeCedarRequest,previewCedarRequest} from './estates-expansion-cedar-request.mjs';
const expansion=buildEstateExpansion({released:{trailer:160}});
const id=n=>'trailer-'+String(n).padStart(4,'0');
const left={id:'left',sponsor:'first-fixture',propertyIds:[id(11)]};
const right={id:'right',sponsor:'second-fixture',propertyIds:[id(13)]};
const review=(options={})=>rehearseCedarExtension({expansion,areas:[left,right],areaId:'left',actor:left.sponsor,
 verifiedSponsor:true,availableIds:[id(12),id(14),id(51)],requestedIds:[id(12)],...options});
test('adjoining areas remain independent; extension only adds the exact available lots',()=>{
 const next=review();
 assert.deepEqual(next,{ok:true,areaId:'left',additionalPropertyIds:[id(12)],totalParcels:2,previewOnly:true,purchaseRequired:true});
 assert.deepEqual(left.propertyIds,[id(11)]);
 assert.deepEqual(right.propertyIds,[id(13)]);
 assert.equal(review({requestedIds:[id(13)],availableIds:[id(13)]}).error,'area_already_claimed');
 assert.equal(review({areas:[left,{...right,propertyIds:[id(11)]}]}).error,'overlapping_areas');
 assert.equal(review({requestedIds:[id(12),id(14)]}).error,'extension_must_adjoin','a neighbor is not a bridge');
});
test('the sponsor can extend across a block edge, never around the checkout limit or availability',()=>{
 const area={...left,propertyIds:[id(11),id(12),id(13),id(14)]};
 assert.equal(review({areas:[area],requestedIds:[id(51)]}).ok,true);
 assert.equal(review({actor:right.sponsor}).error,'verified_sponsor_required');
 assert.equal(review({verifiedSponsor:false}).error,'verified_sponsor_required');
 assert.equal(review({requestedIds:[id(12)],availableIds:[]}).error,'parcel_unavailable');
 assert.equal(review({requestedIds:[id(12),id(12)]}).error,'invalid_extension');
 assert.equal(review({requestedIds:Array.from({length:151},(_,i)=>id(i+12))}).error,'invalid_extension');
 assert.equal(review({requestedIds:['public-road']}).error,'unknown_parcel');
});

test('proposes exact, disjoint connected 150 and 17 footprints around unavailable parcels',()=>{
 const larger=buildEstateExpansion({released:{trailer:250}});
 const availableIds=larger.properties.map(property=>property.id);
 const excludedIds=[id(11),id(12),id(53),id(65),id(177)];
 const first=planCedarFootprint({expansion:larger,availableIds,excludedIds,quantity:150});
 assert.equal(first.ok,true);
 assert.equal(first.previewOnly,true);
 assert.equal(first.propertyIds.length,150);
 assert.deepEqual(first,planCedarFootprint({expansion:larger,availableIds:[...availableIds].reverse(),excludedIds,quantity:150}));
 const occupied=[...excludedIds,...first.propertyIds];
 const second=planCedarFootprint({expansion:larger,availableIds,excludedIds:occupied,quantity:17});
 assert.equal(second.ok,true);
 assert.equal(second.propertyIds.length,17);
 for(const parcel of first.propertyIds)assert.ok(!excludedIds.includes(parcel));
 for(const parcel of second.propertyIds)assert.ok(!occupied.includes(parcel));
 for(const footprint of [first,second]){
  const [anchor,...requestedIds]=footprint.propertyIds;
  assert.equal(review({expansion:larger,areas:[{...left,propertyIds:[anchor]}],availableIds,requestedIds}).ok,true);
 }
 const positions=new Map(larger.blocks.flatMap(block=>block.lots.map(lot=>[lot.propertyId,lot.position])));
 for(const block of expansion.blocks)for(const lot of block.lots)assert.deepEqual(positions.get(lot.propertyId),lot.position);
});

test('never bridges a gap, a diagonal block boundary, or a legacy parcel',()=>{
 const larger=buildEstateExpansion({released:{trailer:180}});
 const plan=(availableIds,quantity)=>planCedarFootprint({expansion:larger,availableIds,quantity});
 const unavailable={ok:false,error:'insufficient_connected_parcels'};
 assert.deepEqual(plan([id(11),id(13),id(14)],3),unavailable);
 assert.deepEqual(plan([id(170),id(171)],2),unavailable);
 assert.deepEqual(plan([id(10),id(11)],2),unavailable);
 assert.deepEqual(plan([id(13),id(14)],2),{ok:true,propertyIds:[id(13),id(14)],previewOnly:true});
 assert.deepEqual(plan([id(11)],1),{ok:true,propertyIds:[id(11)],previewOnly:true});
 assert.equal(plan([id(11)],151).error,'invalid_footprint');
});

test('a refreshed snapshot cannot reuse a parcel from a stale proposal',()=>{
 const availableIds=[id(11),id(12),id(13)];
 const options={expansion,availableIds,quantity:2};
 const initial=planCedarFootprint(options);
 assert.deepEqual(initial.propertyIds,[id(11),id(12)]);
 assert.deepEqual(planCedarFootprint({...options,excludedIds:[id(11)]}).propertyIds,[id(12),id(13)]);
 assert.deepEqual(planCedarFootprint({...options,excludedIds:[id(12)]}),{ok:false,error:'insufficient_connected_parcels'});
 assert.deepEqual(availableIds,[id(11),id(12),id(13)]);
});

test('suggests exact nearest parcels and respects other projects even with stale availability',()=>{
 const availableIds=[id(11),id(12),id(13),id(14),id(15),id(16),id(17)];
 const options={expansion,areas:[left,right],areaId:left.id,actor:left.sponsor,verifiedSponsor:true,availableIds,quantity:3};
 const plan=planCedarExtension(options);
 assert.deepEqual(plan.additionalPropertyIds,[id(12),id(15),id(16)]);
 assert.deepEqual(plan,planCedarExtension({...options,availableIds:[...availableIds].reverse()}));
 assert.deepEqual(plan,review({availableIds,requestedIds:plan.additionalPropertyIds}));
 assert.equal(planCedarExtension({...options,availableIds:[id(12),id(13),id(14)]}).error,'insufficient_adjacent_parcels');
 assert.equal(planCedarExtension({...options,actor:right.sponsor}).error,'verified_sponsor_required');
 assert.equal(planCedarExtension({...options,quantity:151}).error,'invalid_extension');
});

test('an exhausted boundary can extend into new surveyed stock without moving existing lots',()=>{
 const original=buildEstateExpansion({released:{trailer:50}});
 const expanded=buildEstateExpansion({released:{trailer:90}});
 const area={...left,propertyIds:[id(14)]};
 const options={areas:[area],areaId:area.id,actor:area.sponsor,verifiedSponsor:true,availableIds:[id(51),id(52)],quantity:2};
 assert.equal(planCedarExtension({...options,expansion:original}).error,'insufficient_adjacent_parcels');
 const plan=planCedarExtension({...options,expansion:expanded});
 assert.deepEqual(plan.additionalPropertyIds,[id(51),id(52)]);
 const positions=new Map(expanded.blocks.flatMap(block=>block.lots.map(lot=>[lot.propertyId,lot.position])));
 for(const block of original.blocks)for(const lot of block.lots)assert.deepEqual(positions.get(lot.propertyId),lot.position);
});

test('revalidates every proposed extension parcel before accepting the exact set',()=>{
 const availableIds=[id(12),id(13),id(14),id(15),id(16),id(17)];
 const options={expansion,areas:[left,right],areaId:left.id,actor:left.sponsor,verifiedSponsor:true,availableIds,quantity:3};
 const proposal=planCedarExtension(options);
 assert.deepEqual(proposal.additionalPropertyIds,[id(12),id(15),id(16)]);
 const request={requestedIds:proposal.additionalPropertyIds};

 // A competing reservation made one of the proposed lots unavailable.
 const refreshedIds=availableIds.filter(parcel=>parcel!==id(15));
 assert.deepEqual(review({...request,availableIds:refreshedIds}),{ok:false,error:'parcel_unavailable'});
 const replacement=planCedarExtension({...options,availableIds:refreshedIds});
 assert.deepEqual(replacement.additionalPropertyIds,[id(12),id(16),id(17)]);
 assert.deepEqual(review({availableIds:refreshedIds,requestedIds:replacement.additionalPropertyIds}),replacement);

 // Even an old stock snapshot cannot override new exclusive area membership.
 const third={id:'third',sponsor:'third-fixture',propertyIds:[id(15)]};
 assert.deepEqual(review({...request,areas:[left,right,third],availableIds}),{ok:false,error:'area_already_claimed'});
 assert.deepEqual(left.propertyIds,[id(11)]);
 assert.deepEqual(proposal.additionalPropertyIds,[id(12),id(15),id(16)]);
});


test('Cedar preview distinguishes requested, surveyed, and unissued counts',()=>{
 const full=previewCedarRequest(expansion,[],150);
 assert.deepEqual(full,{surveyed:150,unissued:150,requested:150,status:'fits'});
 assert.equal(describeCedarRequest(full),'150 requested. 150 surveyed · 150 unissued in this demo. One connected footprint fits.');
 const issued=[id(11),id(11),'starter-0001','trailer-01'];
 assert.deepEqual(previewCedarRequest(expansion,issued,150),{surveyed:150,unissued:149,requested:150,status:'unavailable'});
 assert.equal(describeCedarRequest(previewCedarRequest(expansion,issued,151)),'150 surveyed · 149 unissued in this demo. Enter a whole number from 1 to 150.');
 assert.equal(previewCedarRequest(expansion,issued,NaN).status,'invalid');
});

test('Cedar preview explains why enough unissued parcels can still fail to fit',()=>{
 const unissued=new Set([id(11),id(12),id(14),id(18)]);
 const issued=expansion.properties.map(p=>p.id).filter(id=>!unissued.has(id));
 const report=previewCedarRequest(expansion,issued,3);
 assert.deepEqual(report,{surveyed:150,unissued:4,requested:3,status:'unavailable'});
 assert.match(describeCedarRequest(report),/no partial plan/i);
 assert.equal(previewCedarRequest(expansion,issued,2).status,'fits');
});
