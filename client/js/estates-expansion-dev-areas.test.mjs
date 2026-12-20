import assert from 'node:assert/strict';
import {test} from 'node:test';
import {buildEstateExpansion} from './estates-expansion-layout.mjs';
import {rehearseCedarExtension} from './estates-expansion-dev-areas.mjs';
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
