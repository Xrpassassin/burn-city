import assert from 'node:assert/strict';
import fs from 'node:fs';
const city = fs.readFileSync(new URL('./city.js', import.meta.url), 'utf8');
const avatar = fs.readFileSync(new URL('./nftchar.js', import.meta.url), 'utf8');
assert.match(city, /myNft=buildNftChar\(n,\{srv:SRV,card:true,lite:/, 'local NFT uses floating portrait');
assert.match(city, /p\.nc=buildNftChar\(n,\{srv:SRV,card:true,lite:/, 'peer NFT retains floating portrait');
assert.match(avatar, /if\(url&&opts\.card\)/, 'portrait remains optional for other game contexts');
assert.match(avatar, /new THREE\.Sprite\(/, 'portrait uses lightweight camera-facing sprite');
// The player's own body (model + primitive fallback rig) is hidden in one call under the NFT look; hiding a
// model no longer re-shows the primitive rig (walker.js setWalkerBodyHidden, bc-v223), so no order dependence.
assert.match(city, /av\.add\(myNft\);setWalkerBodyHidden\(av,true\);o\.kids\.forEach\(k=>\{if\(!k\.isLight\)k\.visible=false\}\)/, 'own NFT look hides the whole player body');
assert.doesNotMatch(city, /(myNft|p\.nc)\.scale\.setScalar\(\.9\)/, 'NFT holders are full player height, like everyone else');
assert.match(city, /p\.nc\.userData\.defaultAvatar\?\.setLod\?\.\(/, 'peer NFT body switches to the far LOD');
console.log('NFT portrait wiring checks passed');
