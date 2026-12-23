// Standalone preview only. Availability here is a fixture, never sale stock.
import {BULK_MAX} from './estates-bulk-cart.mjs';
import {planCedarFootprint} from './estates-expansion-dev-areas.mjs';

export function previewCedarRequest(expansion,issuedDemoIds,quantity){
 const surveyedIds=expansion.properties.filter(p=>p.tier==='trailer').map(p=>p.id);
 const issued=new Set(issuedDemoIds);
 const availableIds=surveyedIds.filter(id=>!issued.has(id));
 const counts={surveyed:surveyedIds.length,unissued:availableIds.length};
 if(!Number.isSafeInteger(quantity)||quantity<1||quantity>BULK_MAX)return {...counts,status:'invalid'};
 const proposal=planCedarFootprint({expansion,availableIds,quantity});
 return {...counts,requested:quantity,status:proposal.ok?'fits':'unavailable'};
}

export function describeCedarRequest(report,locale=new Intl.NumberFormat('en-US')){
 const fmt=value=>locale.format(value);
 const capacity=fmt(report.surveyed)+' surveyed · '+fmt(report.unissued)+' unissued in this demo.';
 if(report.status==='invalid')return capacity+' Enter a whole number from 1 to '+BULK_MAX+'.';
 const request=fmt(report.requested)+' requested.';
 return request+' '+capacity+(report.status==='fits'?
  ' One connected footprint fits.':' No connected footprint fits; no partial plan is shown.');
}
