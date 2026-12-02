// Every multiplayer mode carries each player's body choice + verified NFT look (server/player-look.js).
// Two local clients per mode see each other's look: city presence, Zombies/arena, the Homefront Graveyard
// (shared world, party members), Estates Island presence, plus a live Settings > Player switch and old clients
// (no field = the basic human base). The NFT look is server-derived: Nft.charFor is stubbed for two wallets here,
// exactly like a recently verified ledger owner. Local only, no real keys.
const fs = require('fs'), path = require('path'), os = require('os'), xrpl = require('xrpl');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'bclook-'));
Object.assign(process.env, { DATA_DIR: DIR, PORT: '0', TOKEN_SECRET: 'looksecret', XRPL_WSS: 'ws://127.0.0.1:1', TREASURY_ADDRESS: xrpl.Wallet.generate().classicAddress, DRY_RUN: 'true', BURN_JOB_IN_SERVER: 'false' });
const Nft = require('../server/nft'), Pay = require('../server/payments'), PlayerLook = require('../server/player-look');
const A = xrpl.Wallet.generate().classicAddress, B = xrpl.Wallet.generate().classicAddress, C = xrpl.Wallet.generate().classicAddress;
for (const account of [A, B]) Pay.sdb.prepare('INSERT INTO owned VALUES(?,?,?,?)').run(account, 'character_ashenborn', 'test', Date.now());
const FK = 'A'.repeat(60) + '0F11', N589 = 'B'.repeat(60) + '0589';
const chars = { [A]: { id: N589, key: '589', col: '589 Protocol', name: '589 #7', num: 7, img: '/nftimg/' + N589 + '.webp', pal: {}, traits: [], t: [] },
  [B]: { id: FK, key: 'fk', col: 'Firekeepers', name: 'Firekeeper #3', num: 3, img: '/nftimg/' + FK + '.webp', pal: {}, traits: [], t: [] } };
Nft.charFor = acct => chars[acct] || null;   // verified owners (the real one needs a mainnet scan + IPFS)
Nft.publicChar = id => Object.values(chars).find(n => n.id === String(id).toUpperCase()) || null;
const Srv = require('../server/server'), WS = require('ws');
const tok = acct => Pay.sign({ acct, exp: Date.now() + 3600e3 });
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? '  PASS ' : '  FAIL ') + m); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 5000, every = 20) => { const end = Date.now() + ms; for (;;) { const v = fn(); if (v || Date.now() >= end) return v || undefined; await wait(every); } };
const open = (url, ip) => { const w = new WS(url, { headers: { 'fly-client-ip': ip } }); w.msgs = []; w.on('message', d => { try { w.msgs.push(JSON.parse(d)); } catch (e) { } }); return w; };

(async () => {
  const port = await new Promise(r => Srv.server.listening ? r(Srv.server.address().port) : Srv.server.on('listening', () => r(Srv.server.address().port)));
  const base = 'http://127.0.0.1:' + port;
  const http = async (method, p, { acct, body, ip = '10.7.0.1', pm } = {}) => {
    const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', 'fly-client-ip': ip, ...(pm ? { 'x-bc-pm': pm } : {}), ...(acct ? { authorization: 'Bearer ' + tok(acct) } : {}) }, body: body ? JSON.stringify(body) : undefined });
    let data = null; try { data = await r.json(); } catch { } return { status: r.status, data };
  };

  console.log('Allow-list (server/player-look.js)');
  ok(PlayerLook.cleanPm('g') === 'h' && PlayerLook.cleanPm('m') === 'm', 'the retired wire maps to human and the owner wire can be checked');
  ok(['zz', '', null, undefined, { g: 1 }, 'hover-mage', 'G'].every(v => PlayerLook.cleanPm(v) === 'h'), 'junk / unknown ids -> the basic human default');
  ok(PlayerLook.publicLook({ pm: 'm' }) === null, 'the default body with no NFT sends no field at all (old-client shape)');
  ok(JSON.stringify(PlayerLook.publicLook({ pm: 'ash', acct: B })) === JSON.stringify({ pm: 'ash', nft: { c: 'fk', i: FK } }), 'pm + server-derived NFT ref {c,i}');
  ok(PlayerLook.publicLook({ pm: 'ash', acct: 'guest_abc' })?.nft === undefined, 'guest identities never carry an NFT');
  ok(PlayerLook.nftRef({ key: 'evil', id: FK }) === null && PlayerLook.nftRef({ key: 'fk', id: 'xyz' }) === null, 'NFT refs only for allow-listed collections + 64-hex ids');

  console.log('Public NFT art for a presence ref');
  { const r = await http('GET', '/api/nft/look/' + FK); ok(r.status === 200 && r.data?.nft?.id === FK && r.data.nft.key === 'fk', 'GET /api/nft/look/<worn id> -> the public character'); }
  { const r = await http('GET', '/api/nft/look/' + 'C'.repeat(64)); ok(r.status === 404, 'a token nobody wears -> 404 (no general metadata proxy)'); }

  console.log('City presence: body + NFT, live switch');
  { const a = open('ws://127.0.0.1:' + port + '/?mode=city&token=' + encodeURIComponent(tok(A)), '10.7.1.1'), b = open('ws://127.0.0.1:' + port + '/?mode=city', '10.7.1.2');
    await until(() => a.msgs.some(m => m.t === 'w') && b.msgs.some(m => m.t === 'w'));
    const idA = a.msgs.find(m => m.t === 'w').id, idB = b.msgs.find(m => m.t === 'w').id;
    a.send(JSON.stringify({ t: 'p', x: 1, y: 0, z: 2, r: 0, md: 'w', pm: 'ash' })); b.send(JSON.stringify({ t: 'p', x: 3, y: 0, z: 2, r: 0, md: 'w' }));
    const row = (w, id) => { const s = [...w.msgs].reverse().find(m => m.t === 's' && m.p.some(p => p[0] === id)); return s && s.p.find(p => p[0] === id); };
    const rA = await until(() => row(b, idA)), rB = await until(() => row(a, idB));
    ok(rA?.[14] === 'ash', 'B sees A as Ashenborn (pm ash)');
    ok(rB?.[14] === 'h', 'A sees B (old client, no pm) as the basic human (h)');
    const nA = await until(() => b.msgs.find(m => m.t === 'n' && m.m?.[idA]));
    ok(nA?.m[idA]?.id === N589, "B gets A's verified NFT look (t:n)");
    a.send(JSON.stringify({ t: 'p', x: 1.2, y: 0, z: 2, r: 0, md: 'w', pm: 'zz' }));
    ok(!!await until(() => { const r = row(b, idA); return r && r[14] === 'h'; }), 'A switches (junk -> basic human) and B sees h on the next snapshot');
    a.close(); b.close(); }

  console.log('Zombies/arena: roster look');
  { const z1 = open('ws://127.0.0.1:' + port + '/?mode=zombie&name=lookA&look=&pm=ash&token=' + encodeURIComponent(tok(A)), '10.7.2.1');
    await until(() => z1.msgs.some(m => m.t === 'init'));
    const z2 = open('ws://127.0.0.1:' + port + '/?mode=zombie&name=lookB&look=&pm=q', '10.7.2.2');
    const i2 = await until(() => z2.msgs.find(m => m.t === 'init')), i1 = z1.msgs.find(m => m.t === 'init');
    const look = (init, id) => ((init?.roster || []).find(r => r[0] === id) || [])[2] || null;
    const lA = look(i2, i1?.me);
    ok(lA?.pm === 'ash' && lA?.nft?.id === N589, 'second player sees the first one\'s body (ash) + NFT');
    ok(!('pm' in (look(i2, i2?.me) || {})), 'junk pm (q) -> no look.pm (basic human)');
    z1.close(); z2.close(); }

  console.log('Homefront Graveyard: party members see each other\'s look');
  { const e1 = await http('POST', '/api/homefront/world/enter', { acct: A, body: {}, ip: '10.7.3.1', pm: 'ash' });
    const e2 = await http('POST', '/api/homefront/world/enter?pm=m', { acct: B, body: {}, ip: '10.7.3.2' });
    ok(e1.status === 200 && e2.status === 200, 'both enter the shared world');
    const pc = await http('POST', '/api/homefront/world/party/create?pm=ash', { acct: A, body: {}, ip: '10.7.3.1' });
    const code = pc.data?.party?.code;
    const pj = await http('POST', '/api/homefront/world/party/join?pm=m', { acct: B, body: { code }, ip: '10.7.3.2' });
    ok(!!code && pj.status === 200, 'B joins A\'s party (party members are always visible)');
    let vB = await http('GET', '/api/homefront/world?pm=m', { acct: B, ip: '10.7.3.2' });
    const others = d => (d?.players || []).filter(p => p.label !== 'You');
    const seenA = others(vB.data)[0];
    ok(seenA?.look?.pm === 'ash' && seenA.look.nft?.c === '589' && seenA.look.nft.i === N589, 'B sees A as Ashenborn wearing the 589 NFT');
    let vA = await http('GET', '/api/homefront/world', { acct: A, ip: '10.7.3.1', pm: 'ash' });
    const seenB = others(vA.data)[0];
    ok(seenB?.look && !('pm' in seenB.look) && seenB.look.nft?.c === 'fk', 'A sees B as the basic human (no pm) wearing the Firekeepers NFT');
    ok(vA.data?.self?.look?.pm === 'ash', 'self carries the same look');
    await http('GET', '/api/homefront/world?pm=m', { acct: A, ip: '10.7.3.1' });   // Settings > Player switch back to the basic human
    vB = await http('GET', '/api/homefront/world?pm=m', { acct: B, ip: '10.7.3.2' });
    ok(others(vB.data)[0]?.look && !('pm' in others(vB.data)[0].look), 'A switches to the basic human -> B sees it on the next poll');
    await http('POST', '/api/homefront/world/move-input', { acct: A, body: {}, ip: '10.7.3.1' });   // steering stream sends no pm: look kept
    vB = await http('GET', '/api/homefront/world?pm=m', { acct: B, ip: '10.7.3.2' });
    ok(others(vB.data)[0]?.look?.nft?.c === '589', 'requests without ?pm (old clients, steering) leave the remembered look alone');
    const e3 = await http('POST', '/api/homefront/world/enter', { acct: C, body: {}, ip: '10.7.3.3' });
    ok(e3.status === 200 && !('look' in (e3.data?.self || {})), 'an old client (no ?pm) has no look field -> the basic human'); }

  console.log('Estates Island presence: lk on join + live switch');
  { const lease = async (id, ip) => (await http('POST', '/api/estates/instance/enter', { body: { clientId: id }, ip })).data?.leaseToken;
    const la = await lease('client-look-a-0001', '10.7.4.1'), lb = await lease('client-look-b-0001', '10.7.4.2');
    ok(!!la && !!lb, 'two island leases');
    const ea = open('ws://127.0.0.1:' + port + '/?mode=estates&lease=' + la + '&pm=ash&token=' + encodeURIComponent(tok(B)), '10.7.4.1');
    await until(() => ea.msgs.some(m => m.t === 'w'));
    ea.send(JSON.stringify({ t: 'p', x: 1, y: 0, z: 1, r: 0 }));
    await wait(120);
    const eb = open('ws://127.0.0.1:' + port + '/?mode=estates&lease=' + lb, '10.7.4.2');   // old client: no pm, no token
    const wB = await until(() => eb.msgs.find(m => m.t === 'w'));
    const peerA = (wB?.peers || [])[0];
    ok(peerA?.lk?.pm === 'ash' && peerA.lk.nft?.c === 'fk', 'the joining client sees the existing peer as Ashenborn + Firekeepers NFT');
    eb.send(JSON.stringify({ t: 'p', x: 3, y: 0, z: 1, r: 0 }));
    const jB = await until(() => ea.msgs.find(m => m.t === 'j'));
    ok(jB && !('lk' in jB), 'the old client joins with no lk -> the basic human');
    await wait(350);
    ea.send(JSON.stringify({ t: 'lk', pm: 'm' }));
    const k1 = await until(() => eb.msgs.find(m => m.t === 'k'));
    ok(k1?.id === peerA.id && k1.lk && !('pm' in k1.lk) && k1.lk.nft?.c === 'fk', 'A switches to the basic human live -> B gets {t:k} with the NFT kept');
    await wait(350);
    ea.send(JSON.stringify({ t: 'lk', pm: 'ash' }));
    const k2 = await until(() => eb.msgs.filter(m => m.t === 'k')[1]);
    ok(k2?.lk?.pm === 'ash', 'and back to Ashenborn');
    eb.msgs.length = 0; ea.send(JSON.stringify({ t: 'lk', pm: 'ash' })); await wait(400);
    ok(!eb.msgs.some(m => m.t === 'k'), 'an unchanged look is not re-broadcast');
    ea.close(); eb.close(); }

  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
