'use strict';
// Synthetic Wallet City report for tests and local smokes. Every wallet address is generated from
// fixed bytes (no real holder); only the public BURN/IMM issuer+currency pins (already in client/data.js) are real.
const {encodeAccountID}=require('ripple-address-codec');
const W=i=>encodeAccountID(Buffer.alloc(20,0x40+i));
const tx=i=>'https://xrpscan.com/tx/'+(i.toString(16).padStart(2,'0')).repeat(32).toUpperCase();
const MARKER='synthetic-wallet-city-marker-7f3a';
function syntheticReport({ledger=101000,asOf='2026-12-05T18:00:00Z'}={}){
  const BURN=['rwgNTwrsZKPe7xYCy4emjFAYpgnuioHSkd','4255524E00000000000000000000000000000000'];
  const IMM=['rH1znLFaK7wtmDGRSu4WPEqHCuofuJHdHP','IMM'];
  return {as_of:asOf,ledger_index:ledger,ledger_hash:'C'.repeat(64),refresh_source:'validated_hourly',
    markets:{
      BURN:{movement_only:true,issuer:BURN[0],currency:BURN[1],first_ledger:ledger-900,last_ledger:ledger,wallets_scanned:4,wallet_histories_complete:4,observed_transfers:3,
        leaders:[{key:W(1),label:MARKER+' alpha',balance:'125000000'},{key:W(2),label:'Synthetic bravo',balance:'5000'},{key:W(3),label:'Synthetic charlie',balance:'42'}]},
      IMM:{movement_only:true,issuer:IMM[0],currency:IMM[1],first_ledger:ledger-2000,last_ledger:ledger-1100,wallets_scanned:2,wallet_histories_complete:2,observed_transfers:1,
        leaders:[{key:W(2),label:'Synthetic bravo',balance:'900'},{key:W(6),label:'Synthetic foxtrot',balance:'77'}]},
      IMG:{leaders:[{key:W(4),label:'Synthetic delta'},{key:W(5),label:'Synthetic echo'}]},
    },
    edges:[
      {market:'BURN',kind:'XRP transfer',source:W(1),destination:W(2),source_name:'s1',destination_name:'s2',amount:'250.5',unit:'XRP',receipt:tx(1),detail:'Validated 2026-12-05T17:10:00.000Z · not verified sale proceeds'},
      {market:'BURN',kind:'XRP transfer',source:W(2),destination:W(3),source_name:'s2',destination_name:'s3',amount:'12',unit:'XRP',receipt:tx(2),detail:'Validated 2026-12-05T17:20:00.000Z'},
      {market:'BURN',kind:'Token transfer',source:W(1),destination:W(3),source_name:'s1',destination_name:'s3',amount:'1000000',unit:'BURN',receipt:tx(3),detail:'Validated 2026-12-05T17:30:00.000Z'},
      {market:'BURN',kind:'Activation',source:W(3),destination:W(7),source_name:'s3',destination_name:'s7',amount:'1.5',unit:'XRP',receipt:tx(4),detail:'Validated 2026-12-05T17:40:00.000Z'},
      {market:'IMM',kind:'Token transfer',source:W(2),destination:W(6),source_name:'s2',destination_name:'s6',amount:'31',unit:'IMM',receipt:tx(5),detail:'Validated 2026-12-04T09:00:00.000Z'},
      {market:'IMG',kind:'Activation',source:W(4),destination:W(5),source_name:'s4',destination_name:'s5',xrp:20,receipt:tx(6)},
    ]};
}
module.exports={syntheticReport,W,MARKER};
