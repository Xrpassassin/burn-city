// Collection identity is issuer and taxon, not a metadata name or avatar selection.
const FIREKEEPER=Object.freeze({issuer:'rKZmQq3gMCNmV6th3wZPhfqgZ3815vUmiV',taxon:1});
const COLS=Object.freeze({
 [FIREKEEPER.issuer+':'+FIREKEEPER.taxon]:{key:'fk',name:'Firekeepers'}, // xrp.cafe/collection/burn-the-sacred-20
 'rKZmQq3gMCNmV6th3wZPhfqgZ3815vUmiV:589':{key:'589',name:'589 Protocol'},
 'rXYdhW4ZHdzt27VuHJgNwbD1aJjcKZJ9M:0':{key:'racc',name:'RACC'},
});
module.exports={COLS,FIREKEEPER};
