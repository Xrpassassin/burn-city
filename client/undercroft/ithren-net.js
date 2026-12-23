// Dawnmere presence: join an isolated ithren shard after the tutorial, relay
// folk look / gear / animation, show nearby peers, cheap chat bubbles, reconnect.
// Progression stays in localStorage; this module never writes the save.
const RK = 'bcIthrenResume';
const SEND_MS = 100;   // 10 Hz, matches the server tick
const BUBBLE_MS = 4000;

function wsUrl(resume) {
  const host = location.hostname;
  const http = /fly\.dev$|localhost$|^127\.0\.0\.1$/.test(host) ? location.origin : 'https://burn-city-game.fly.dev';
  const u = new URL(http);
  u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
  u.pathname = '/';
  u.search = '';
  u.hash = '';
  u.searchParams.set('mode', 'ithren');
  if (resume) u.searchParams.set('resume', resume);
  return u.toString();
}

function gearOf(G, R) {
  const H = G.save && G.save.hero;
  if (!H || !R) return { w: '', a: '', s: '' };
  const w = R.equipped(H, 'weapon');
  const a = R.equipped(H, 'armor');
  const s = R.equipped(H, 'shield');
  return { w: w && w.id || '', a: a && a.id || '', s: s && s.id || '' };
}

function lookOf(G) {
  const H = G.save && G.save.hero, look = (H && H.look) || {};
  return { sex: look.sex === 'f' ? 'f' : 'm', skin: look.skin | 0, hair: look.hair | 0, hairCol: look.hairCol | 0, race: H && H.race || 'human' };
}

function hud() {
  let e = document.getElementById('ithrenPeers');
  if (!e) { e = document.createElement('div'); e.id = 'ithrenPeers'; document.body.appendChild(e); }
  return e;
}

export const IthrenNet = {
  ws: null,
  me: 0,
  rk: '',
  room: 0,
  n: 1,
  peers: new Map(),   // id -> { actor, tx,ty,tz,tyaw, lookKey, gearKey, name, say, sayUntil, last }
  sendAt: 0,
  retry: 0,
  closed: false,
  ctx: null,
  sharedFoes: false,
  combatReady: false,

  connect(ctx) {
    this.disconnect();
    this.closed = false;
    this.ctx = ctx;
    this.peers = new Map();
    this.retry = 0;
    this._open(sessionStorage.getItem(RK) || '');
    const G = ctx.G;
    G.ithren = this;
    G.ithrenSay = t => this.say(t);
    this._bindChat();
  },

  _open(resume) {
    if (this.closed||this.ws) return;
    let ws;
    try { ws = new WebSocket(this._url = wsUrl(resume)); }
    catch (e) { this._schedule(); return; }
    this.ws = ws;
    ws.addEventListener('open', () => { if(this.ws!==ws)return; this.retry = 0; this.sendAt = 0; this._send(true); });
    ws.addEventListener('message', ev => { try { if(this.ws===ws)this._onMsg(JSON.parse(ev.data)); } catch (e) { /* ignore */ } });
    ws.addEventListener('close', ev => {
      if (this.ws !== ws) return; this.ws = null; this.combatReady=false;
      if (this.closed) return;
      if (ev && ev.code === 4003) return;   // ranked refused — never retry
      this._schedule();
    });
    ws.addEventListener('error', () => { /* close handler retries */ });
  },

  _schedule() {
    if (this.closed || this.retry > 8) return;
    const wait = Math.min(8000, 800 * Math.pow(1.6, this.retry++));
    setTimeout(() => this._open(sessionStorage.getItem(RK) || this.rk || ''), wait);
  },

  _onMsg(m) {
    if (!m || m.t !== 'ithren') return;
    if (m.e === 'init') {
      const G=this.ctx?.G;
      if(this.room!==m.room||this.me!==m.me||this.rk!==m.rk)G?.sharedEnemies?.clear();
      this.me = m.me; this.rk = m.rk; this.room = m.room;
      this.combatReady=m.combat===1&&G?.worldCoopEnabled===true&&!/[?&]sharedfoes=0(&|$)/.test(location.search);   // ?sharedfoes=0 = local foes only
      if(this.combatReady&&!this.sharedFoes){this.sharedFoes=true;G.beginSharedEnemies();}
      this._send(true);
      if (m.rk) sessionStorage.setItem(RK, m.rk);
      return;
    }
    if (m.e === 'snap') {
      this.n = m.n || 1;
      this._syncPeers(m.peers || []);
      if(this.combatReady&&Array.isArray(m.foes))this.ctx.G.sharedEnemies?.sync(m.foes);
    }else if(this.combatReady&&m.e==='foe_kill')this.ctx.G.sharedEnemies?.award(m);
    else if(this.combatReady&&m.e==='foe_hit')this.ctx.G.sharedEnemyHit?.(m);
    else if(this.combatReady&&m.e==='foe_strike')this.ctx.G.sharedEnemyStrike?.(m);
  },

  _send(force) {
    const ws = this.ws, ctx = this.ctx, G = ctx && ctx.G, P = G && G.player;
    if (!ws || ws.readyState !== 1 || !P) return;
    const now = performance.now();
    if (!force && now - this.sendAt < SEND_MS) return;
    this.sendAt = now;
    const msg = {
      t: 'st',
      x: +P.x.toFixed(2), y: +(P.y || 0).toFixed(2), z: +P.z.toFixed(2),
      yaw: +P.yaw.toFixed(3),
      a: (P.actor && P.actor.curName) || (P.state === 'run' || P.moving ? 'Walk' : 'Idle'),
      n: (G.save && G.save.hero && G.save.hero.name) || '',
      look: lookOf(G),
      g: gearOf(G, ctx.R),
      ...(this.combatReady&&!G.deep?.inside&&G.realm==='world'&&{coop:1,alive:P.alive===true})
    };
    try { ws.send(JSON.stringify(msg)); } catch (e) { /* drop */ }
  },

  hitFoe(e, h) {
    if(!this.combatReady||this.ctx?.G?.deep?.inside||this.ws?.readyState!==1)return false;
    const kind=h.netKind||h.kind;
    try {this.ws.send(JSON.stringify({t:'foe_hit',id:e.netId,gen:e.netGen,kind,damage:h.amt}));return true;} catch{return false;}
  },

  say(text) {
    const t = String(text || '').trim().slice(0, 80);
    if (!t || !this.ws || this.ws.readyState !== 1) return false;
    try { this.ws.send(JSON.stringify({ t: 'say', m: t })); return true; } catch (e) { return false; }
  },

  _bindChat() {
    if (this._chatBound) return;
    this._chatBound = true;
    const open = () => {
      let el = document.getElementById('ithrenChat');
      if (!el) {
        el = document.createElement('input');
        el.id = 'ithrenChat'; el.type = 'text'; el.maxLength = 80;
        el.autocomplete = 'off'; el.placeholder = 'Say…';
        document.body.appendChild(el);
        el.addEventListener('keydown', e => {
          if (e.key === 'Enter') { this.say(el.value); el.value = ''; el.classList.remove('on'); el.blur(); e.preventDefault(); }
          if (e.key === 'Escape') { el.classList.remove('on'); el.blur(); e.preventDefault(); }
        });
        el.addEventListener('blur', () => el.classList.remove('on'));
      }
      el.classList.add('on'); el.focus();
    };
    window.addEventListener('keydown', e => {
      if (e.key !== 'Enter' && e.key !== '/') return;
      if (e.target && /input|textarea/i.test(e.target.tagName)) return;
      if (this.ctx && this.ctx.G && (this.ctx.G.modal || this.ctx.G.dialog)) return;   // loot / dialogue / menu own Enter
      if (this.ctx && this.ctx.G && this.ctx.G.realm === 'world') { e.preventDefault(); open(); }
    });
  },

  _key(look, g) { return JSON.stringify(look || {}) + '|' + JSON.stringify(g || {}); },

  _syncPeers(list) {
    const ctx = this.ctx, seen = new Set();
    for (const p of list) {
      if (!p || p.id === this.me) continue;
      seen.add(p.id);
      let rec = this.peers.get(p.id);
      if (!rec) { rec = { id: p.id, actor: null }; this.peers.set(p.id, rec); }
      rec.tx = p.x; rec.ty = p.y; rec.tz = p.z; rec.tyaw = p.yaw;
      rec.name = p.name || 'Wanderer';
      rec.anim = p.a || 'Idle';
      rec.say = p.say || '';
      if (p.say) rec.sayUntil = performance.now() + BUBBLE_MS;
      rec.last = performance.now();
      const key = this._key(p.look, p.g);
      if (!rec.actor || rec.lookKey !== key) {
        this._rebuild(rec, p, ctx);
        rec.lookKey = key;
      }
    }
    for (const [id, rec] of this.peers) {
      if (!seen.has(id)) { this._drop(rec, ctx); this.peers.delete(id); }
    }
  },

  _rebuild(rec, p, ctx) {
    const { G, Hero, Rig, R, scene } = ctx;
    if (!G.folk || !Hero) return;
    if (rec.actor) { scene.remove(rec.actor.root); rec.actor.dispose && rec.actor.dispose(); rec.actor = null; }
    try {
      const armor = (p.g && p.g.a) || 'ragged_robe';
      const look = { ...(p.look || {}), race: (p.look && p.look.race) || 'human', armor };
      const a = new Hero(G.folk, look);
      const W = (p.g && p.g.w && R.ITEMS[p.g.w]) || R.ITEMS.rusty_blade || R.ITEMS.iron_axe;
      const two = W && R.TWO_HANDED && R.TWO_HANDED[W.kind];
      const shD = !two && p.g && p.g.s && R.ITEMS[p.g.s];
      if (Rig && G.arsenal && W) {
        a.rig = new Rig(a, G.arsenal, { kind: W.kind || 'one', model: W.model || 'sword', shield: shD ? shD.model : null, tint: W.glow || 0, quiver: W.ammo === 'arrows' });
      }
      a.play(p.a || 'Idle');
      a.root.position.set(p.x, p.y || 0, p.z);
      a.root.rotation.y = p.yaw || 0;
      scene.add(a.root);
      rec.actor = a;
    } catch (err) { console.warn('ithren peer', err); }
  },

  _drop(rec, ctx) {
    if (rec && rec.actor && ctx && ctx.scene) {
      ctx.scene.remove(rec.actor.root);
      rec.actor.dispose && rec.actor.dispose();
      rec.actor = null;
    }
  },

  tick(dt, G) {
    if (this.closed) return;
    this._send(false);
    const ctx = this.ctx, vale = G.vale, now = performance.now();
    for (const rec of this.peers.values()) {
      const a = rec.actor; if (!a) continue;
      const k = 1 - Math.pow(.001, Math.max(0, dt));
      a.root.position.x += (rec.tx - a.root.position.x) * k;
      a.root.position.z += (rec.tz - a.root.position.z) * k;
      let y = rec.ty;
      // A sleeper's y is the mattress. Everyone else stays on the ground.
      const lying = rec.anim === 'HartRest';
      if (!lying && vale && vale.heightAt) y = vale.heightAt(a.root.position.x, a.root.position.z);
      a.restK = lying ? 1 : null;
      a.root.position.y += (y - a.root.position.y) * k;
      a.root.rotation.y = rec.tyaw;
      if (rec.anim && a.curName !== rec.anim) { try { a.play(rec.anim, { fade: .12 }); } catch (e) { /* clip may be missing */ } }
      if (a.update) a.update(dt);
      if (a.rig && a.rig.update) a.rig.update(dt);
    }
    this._paint(G, ctx && ctx.project, now);
  },

  _paint(G, project, now) {
    const root = hud();
    const bits = [];
    if (this.n > 1) bits.push(`<div class="ithren-count">${this.n} wanderers in Dawnmere</div>`);
    for (const rec of this.peers.values()) {
      if (!rec.actor) continue;
      const p = rec.actor.root.position;
      const scr = project ? project(p.x, p.y + 1.85, p.z) : null;
      if (!scr) continue;
      bits.push(`<div class="nm" style="left:${scr.x.toFixed(1)}px;top:${scr.y.toFixed(1)}px">${esc(rec.name)}
        ${rec.say && rec.sayUntil > now ? `<div class="bub">${esc(rec.say)}</div>` : ''}</div>`);
    }
    root.innerHTML = bits.join('');
  },

  disconnect() {
    this.closed = true;this.sharedFoes=false;this.combatReady=false;
    this.ctx?.G?.sharedEnemies?.clear();
    try { if (this.ws) this.ws.close(); } catch (e) { /* */ }
    this.ws = null;
    const ctx = this.ctx;
    if (ctx) for (const rec of this.peers.values()) this._drop(rec, ctx);
    this.peers.clear();
    const el = document.getElementById('ithrenPeers'); if (el) el.remove();
  }
};

function esc(s) {
  return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
