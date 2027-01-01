// Homefront: Zombie War — Roblox-Tycoon base upgrade pads + Fallout 4 Workshop free-placement builder.
import * as THREE from 'three';
import { getTerrainHeight } from './homefront-war-world.mjs';

export const TYCOON_PADS = {
  extractor: { name: 'SCRAP EXTRACTOR', costs: [35, 70, 120] },
  generator: { name: 'POWER GENERATOR', costs: [45, 85, 140] },
  armory: { name: 'ARMORY & AMMO PRESS', costs: [40, 80, 130] },
  medbay: { name: 'MED BAY & HYDROPONICS', costs: [40, 80, 130] },
  watchtower: { name: 'WATCHTOWER & PERIMETER GRID', costs: [50, 95, 150] },
  vehicle: { name: 'VEHICLE ASSEMBLY PAD', costs: [55, 100, 160] },
};

export const WORKSHOP_CATALOG = [
  { id: 'barricade', label: 'Wood Barricade', cost: 18, cat: 'WALLS & DEFENSES' },
  { id: 'scrapwall', label: 'Scrap Metal Wall', cost: 28, cat: 'WALLS & DEFENSES' },
  { id: 'bunkerwall', label: 'Concrete Bunker Wall', cost: 42, cat: 'WALLS & DEFENSES' },
  { id: 'gate', label: 'Fortified Gate', cost: 45, cat: 'WALLS & DEFENSES' },
  { id: 'watchplatform', label: 'Watchtower Platform', cost: 50, cat: 'WALLS & DEFENSES' },
  { id: 'sandbag', label: 'Sandbag Emplacement', cost: 25, cat: 'WALLS & DEFENSES' },
  { id: 'turret', label: 'Auto-Turret', cost: 75, cat: 'TURRETS & POWER' },
  { id: 'floodlight', label: 'Floodlight Pole', cost: 35, cat: 'TURRETS & POWER' },
  { id: 'wire', label: 'Barbed Wire Strip', cost: 20, cat: 'TURRETS & POWER' },
  { id: 'stashbox', label: 'Supply Crate / Stash Box', cost: 22, cat: 'CAMP & UTILITY' },
  { id: 'workbench', label: 'Ammo Workbench', cost: 55, cat: 'CAMP & UTILITY' },
  { id: 'garden', label: 'Garden Plot', cost: 40, cat: 'CAMP & UTILITY' },
  { id: 'campfire', label: 'Campfire / Burn Barrel', cost: 16, cat: 'CAMP & UTILITY' },
  { id: 'floor', label: 'Wooden Floor / Foundation', cost: 12, cat: 'CAMP & UTILITY' },
];

const WALL_TYPES = new Set(['barricade', 'scrapwall', 'bunkerwall', 'sandbag', 'gate', 'wire']);

export class TycoonWorkshop {
  constructor(app) {
    this.app = app;
    this.active = false;
    this.itemIdx = 0;
    this.rot = 0;
    this.snap = true;
    this.moving = null;
    this.dwell = new Map();
    this.dwellLock = new Set();
    this.floats = [];
    this._buildDom();
  }

  get mats() { return this.app.war?.stockpiles?.frontMaterials ?? 0; }

  myPlot() {
    const app = this.app;
    const plots = app.war?.plots || [];
    const owned = plots.find(p => p.ownerKey && p.ownerKey === app.ownerKey);
    if (owned) return owned;
    const id = app.war?.settlement?.activePlotId;
    return id ? plots.find(p => p.id === id && !p.ownerKey) || null : null;
  }

  insideOwnPlot(margin = 0) {
    const pl = this.myPlot();
    if (!pl || !this.app.deployed) return false;
    return Math.hypot(pl.x - this.app.pos.x, pl.z - this.app.pos.z) <= pl.radius - margin;
  }

  syncFromWar() {
    const app = this.app;
    const pl = this.myPlot();
    const st = app.war?.settlement || {};
    if (!pl) { app.world.syncTycoon(null); return; }
    app.world.syncTycoon(pl, st.tycoonUpgrades || {}, st.tycoonCollector || 0, this.mats);
  }

  _buildDom() {
    if (typeof document === 'undefined') return;
    const strip = document.createElement('div');
    strip.id = 'hf-workshop';
    strip.hidden = true;
    strip.innerHTML = '<div id="hf-ws-head"><span id="hf-ws-title">WORKSHOP</span><span id="hf-ws-passive" hidden>PASSIVE · SAFE TO BUILD</span><span id="hf-ws-status"></span></div><div id="hf-ws-chips"></div><div id="hf-ws-actions"></div>';
    document.body.appendChild(strip);
    const chips = strip.querySelector('#hf-ws-chips');
    let lastCat = '';
    WORKSHOP_CATALOG.forEach((it, i) => {
      if (it.cat !== lastCat) {
        const c = document.createElement('span');
        c.className = 'hf-ws-cat';
        c.textContent = it.cat;
        chips.appendChild(c);
        lastCat = it.cat;
      }
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'hf-ws-chip';
      b.dataset.idx = String(i);
      b.innerHTML = '<span>' + (i < 9 ? (i + 1) + ' · ' : '') + it.label.replace(/&/g, '&amp;') + '</span><small>' + it.cost + ' MAT</small>';
      b.addEventListener('click', e => { e.stopPropagation(); this.selectItem(i); });
      chips.appendChild(b);
    });
    const acts = strip.querySelector('#hf-ws-actions');
    const mk = (id, label, fn) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'hf-ws-act';
      b.id = id;
      b.textContent = label;
      b.addEventListener('click', e => { e.stopPropagation(); e.preventDefault(); fn(); });
      acts.appendChild(b);
    };
    mk('hf-ws-place', 'PLACE', () => this.primary());
    mk('hf-ws-rotate', 'ROTATE', () => this.rotate(1));
    mk('hf-ws-snap', 'SNAP', () => this.toggleSnap());
    mk('hf-ws-move', 'MOVE', () => this.pickUp());
    mk('hf-ws-scrap', 'SCRAP', () => this.scrap());
    mk('hf-ws-exit', 'EXIT', () => this.setActive(false));

    const pill = document.createElement('button');
    pill.type = 'button';
    pill.id = 'hf-build-pill';
    pill.hidden = true;
    pill.setAttribute('aria-label', 'Build');
    pill.addEventListener('pointerdown', e => e.stopPropagation());
    pill.addEventListener('touchstart', e => e.stopPropagation(), { passive: true });
    pill.addEventListener('click', e => { e.stopPropagation(); this.toggle(); });
    document.body.appendChild(pill);
    this.strip = strip;
    this.pill = pill;
  }

  toggle() { this.setActive(!this.active); }

  blockedByMode() {
    const app = this.app;
    if (app.droneActive) return 'drone';
    if (app.inTruck || app.activeVehicleId || app.onArtillery) return 'vehicle';
    return '';
  }

  isPassive() {
    const app = this.app;
    return !!(this.active && this.passive && app.deployed && !this.blockedByMode() && this.insideOwnPlot());
  }

  _sendMode(reason = '') {
    const app = this.app;
    this.modeSeq = (this.modeSeq || 0) + 1;
    if (!app.ws || app.ws.readyState !== 1) return;
    if (this.active) app._sendBuildPosition?.();
    app.ws.send(JSON.stringify({
      t: 'workshop_mode', active: !!this.active, seq: this.modeSeq,
      mode: this.blockedByMode(), reason,
    }));
  }

  onServerMode(m) {
    const app = this.app;
    if (m.id !== app.myId) {
      if (!this.remoteBuilding) this.remoteBuilding = new Map();
      if (m.active) this.remoteBuilding.set(m.id, true);
      else this.remoteBuilding.delete(m.id);
      const rp = app.remotePlayers?.get(m.id);
      if (rp) app._setRemoteBuilding?.(rp, !!m.active);
      return;
    }
    if (m.seq && m.seq !== this.modeSeq) return;
    this.passive = !!(m.active && this.active && this.insideOwnPlot() && !this.blockedByMode());
    if (!m.active && this.active) {
      // The server ended or rejected protection; leave Workshop Mode too.
      this.active = false;
      this.moving = null;
      app.world.setHologram(false);
      app.world.setWorkshopHighlight(null);
      if (m.reason === 'outside_own_plot') app.toast('WORKSHOP: STAND INSIDE YOUR OWN HOMEFRONT PLOT TO BUILD');
    }
    this._syncDom();
    app.touch?.sync?.();
  }

  reconnect() {
    this.passive = false;
    this.remoteBuilding?.clear();
    if (this.active) this._sendMode();
    this._syncDom();
  }

  exitFor(reason) {
    if (this.active) this.setActive(false, reason);
  }

  setActive(on, reason = '') {
    const app = this.app;
    if (on && !this.insideOwnPlot()) {
      app.toast('WORKSHOP: STAND INSIDE YOUR OWN HOMEFRONT PLOT TO BUILD');
      return;
    }
    if (on && (this.blockedByMode() || app.downed)) {
      app.toast('WORKSHOP: EXIT YOUR VEHICLE OR RECON DRONE TO BUILD');
      return;
    }
    const changed = this.active !== !!on;
    this.active = !!on;
    this.passive = false;
    app.buildingPassive = false;
    app.mouseDown = false;
    app.adsDown = false;
    app.autoFireLocked = false;
    app._autoFireShotTarget = null;
    if (app.touch?.state) {
      app.touch.state.fire = false;
      app.touch.state.ads = false;
      document.getElementById('hf-t-fire')?.classList.remove('on');
      document.getElementById('hf-t-ads')?.classList.remove('on');
    }
    app._closeTac?.();
    if (!this.active) {
      this.moving = null;
      app.world.setHologram(false);
      app.world.setWorkshopHighlight(null);
    } else {
      app.toolActive = false;
      if (document.pointerLockElement) { try { document.exitPointerLock(); } catch {} }
      const it = WORKSHOP_CATALOG[this.itemIdx];
      if (!app.touch?.enabled) app.toast('WORKSHOP MODE · ' + it.label.toUpperCase() + ' · [1-9] CHOOSE · [R/Q] ROTATE · [G] SNAP · [X] SCRAP · [M] MOVE · [B] EXIT', 2200);
    }
    if (changed) this._sendMode(reason);
    this._syncDom();
    app.touch?.sync?.();
  }

  selectItem(i) {
    this.itemIdx = (i + WORKSHOP_CATALOG.length) % WORKSHOP_CATALOG.length;
    this.moving = null;
    this._syncDom();
  }

  cycleItem(dir) { this.selectItem(this.itemIdx + dir); }

  rotate(dir = 1) {
    const step = this.snap ? Math.PI / 4 : Math.PI / 12;
    this.rot = (this.rot + dir * step) % (Math.PI * 2);
    this.app.toast('ROTATION ' + Math.round(((this.rot * 180 / Math.PI) + 360) % 360) + '°', 900);
  }

  toggleSnap() {
    this.snap = !this.snap;
    this.app.toast(this.snap ? 'SNAP: GRID / WALL SNAP' : 'SNAP: FREE PLACEMENT', 1200);
    this._syncDom();
  }

  onKey(e) {
    const app = this.app;
    if (!app.deployed) return false;
    if (e.code === 'KeyB') {
      if (this.active || (this.insideOwnPlot() && !this.blockedByMode())) {
        if (!e.repeat) this.toggle();
        return true;
      }
      return false;
    }
    if (!this.active) return false;
    if (/^Digit[1-9]$/.test(e.code)) { this.selectItem(Number(e.code.slice(5)) - 1); return true; }
    if (e.code === 'KeyR' || e.code === 'KeyQ') { this.rotate(e.code === 'KeyQ' ? -1 : 1); return true; }
    if (e.code === 'KeyG') { this.toggleSnap(); return true; }
    if (e.code === 'KeyX') { this.scrap(); return true; }
    if (e.code === 'KeyM') { this.pickUp(); return true; }
    if (e.code === 'Escape') { this.setActive(false); return true; }
    if (e.code === 'Tab') return true;
    return false;
  }

  _localOf(pl, x, z) {
    const rx = x - pl.x, rz = z - pl.z;
    const c = Math.cos(-(pl.yaw || 0)), s = Math.sin(-(pl.yaw || 0));
    return { dx: rx * c - rz * s, dz: rx * s + rz * c };
  }

  _worldOf(pl, dx, dz) {
    const c = Math.cos(pl.yaw || 0), s = Math.sin(pl.yaw || 0);
    return { x: pl.x + dx * c - dz * s, z: pl.z + dx * s + dz * c };
  }

  ghostSpot() {
    const app = this.app;
    const pl = this.myPlot();
    const fwd = new THREE.Vector3(-Math.sin(app.yaw), 0, -Math.cos(app.yaw));
    let x = app.pos.x + fwd.x * 4.5;
    let z = app.pos.z + fwd.z * 4.5;
    let rotY = app.yaw + this.rot;
    const item = this.moving ? this.moving.type : WORKSHOP_CATALOG[this.itemIdx].id;
    if (pl && this.snap) {
      const l = this._localOf(pl, x, z);
      let snapped = false;
      if (WALL_TYPES.has(item)) {
        let best = null, bd = 2.6;
        for (const f of (app.war?.fortifications || [])) {
          if (f.plotId !== pl.id || !WALL_TYPES.has(f.type) || (this.moving && f.id === this.moving.id)) continue;
          const d = Math.hypot(f.x - x, f.z - z);
          if (d < bd) { bd = d; best = f; }
        }
        if (best) {
          const side = ((x - best.x) * Math.cos(best.rotY || 0) - (z - best.z) * Math.sin(best.rotY || 0)) >= 0 ? 1 : -1;
          x = best.x + Math.cos(best.rotY || 0) * 3.05 * side;
          z = best.z - Math.sin(best.rotY || 0) * 3.05 * side;
          rotY = (best.rotY || 0) + this.rot;
          snapped = true;
        }
      }
      if (!snapped) {
        const w = this._worldOf(pl, Math.round(l.dx), Math.round(l.dz));
        x = w.x; z = w.z;
        rotY = (pl.yaw || 0) + Math.round(this.rot / (Math.PI / 4)) * (Math.PI / 4) + Math.round((app.yaw - (pl.yaw || 0)) / (Math.PI / 4)) * (Math.PI / 4);
      }
    }
    return { x, z, rotY, item, plot: pl };
  }

  validity(spot) {
    const app = this.app;
    const pl = spot.plot;
    if (!pl) return { ok: false, reason: 'NO PLOT' };
    if (Math.hypot(spot.x - pl.x, spot.z - pl.z) > pl.radius - 1.0) return { ok: false, reason: 'OUTSIDE PLOT' };
    const item = spot.item;
    if (item !== 'floor') {
      for (const f of (app.war?.fortifications || [])) {
        if (f.plotId !== pl.id || f.type === 'floor') continue;
        if (this.moving && f.id === this.moving.id) continue;
        if ((f.ownerKey || f.owner) !== app.ownerKey) continue;
        if (Math.hypot(f.x - spot.x, f.z - spot.z) < 1.5) return { ok: false, reason: 'OVERLAPPING' };
      }
      for (const pad of app.world.tycoonPadWorldPositions()) {
        if (Math.hypot(pad.x - spot.x, pad.z - spot.z) < 1.8) return { ok: false, reason: 'ON TYCOON PAD' };
      }
    }
    if (!this.moving) {
      const cost = WORKSHOP_CATALOG.find(c => c.id === item)?.cost ?? 0;
      if (this.mats < cost) return { ok: false, reason: 'NEED ' + cost + ' MAT' };
    }
    return { ok: true, reason: this.moving ? 'MOVE HERE' : 'READY' };
  }

  primary() {
    if (!this.active) return;
    const spot = this.ghostSpot();
    const v = this.validity(spot);
    if (!v.ok) { this.app.toast('CANNOT PLACE: ' + v.reason); return; }
    if (this.moving) {
      const id = this.moving.id;
      this.moving = null;
      this._act({ type: 'workshop_move', fortId: id, x: +spot.x.toFixed(2), z: +spot.z.toFixed(2), rotY: +spot.rotY.toFixed(3), owner: this.app.ownerKey });
      this.app.audio.hammer?.();
      this.app.toast('MOVED ' + spot.item.toUpperCase());
      return;
    }
    const def = WORKSHOP_CATALOG[this.itemIdx];
    this._act({ type: 'workshop_place', item: def.id, x: +spot.x.toFixed(2), z: +spot.z.toFixed(2), rotY: +spot.rotY.toFixed(3), owner: this.app.ownerKey, cls: this.app.cls });
    this.app.audio.hammer?.();
    this.app._spawnParticles(new THREE.Vector3(spot.x, getTerrainHeight(spot.x, spot.z) + 0.8, spot.z), 0x6dff9a, 14, 3.5);
    this.app.toast('PLACED ' + def.label.toUpperCase() + ' (-' + def.cost + ' MAT)');
  }

  _aimedOwned() {
    const app = this.app;
    const pl = this.myPlot();
    const f = app._findAimedFortification(7.5);
    if (!f || !pl) return null;
    if ((f.ownerKey || f.owner) !== app.ownerKey || f.plotId !== pl.id) return null;
    return f;
  }

  pickUp() {
    if (!this.active) return;
    if (this.moving) { this.moving = null; this.app.toast('MOVE CANCELLED'); return; }
    const f = this._aimedOwned();
    if (!f) { this.app.toast('AIM AT ONE OF YOUR PLACED OBJECTS TO MOVE IT'); return; }
    this.moving = f;
    this.app.toast('MOVING ' + f.type.toUpperCase() + ' · AIM & PLACE TO SET IT DOWN');
  }

  scrap() {
    if (!this.active) return;
    if (this.moving) { this.moving = null; }
    const f = this._aimedOwned();
    if (!f) { this.app.toast('AIM AT ONE OF YOUR PLACED OBJECTS TO SCRAP IT'); return; }
    this._act({ type: 'workshop_scrap', fortId: f.id, owner: this.app.ownerKey }, res => {
      if (res?.ok) {
        this.app.toast('SCRAPPED ' + f.type.toUpperCase() + ' · +' + res.refund + ' MAT (75% REFUND)');
        this.app._spawnParticles(new THREE.Vector3(f.x, getTerrainHeight(f.x, f.z) + 0.8, f.z), 0xffb02e, 16, 4);
        if (this.app.war) {
          this.app.war.fortifications = this.app.war.fortifications.filter(x => x.id !== f.id);
          this.app.world.syncFortifications(this.app.war.fortifications);
        }
      }
    });
  }

  _act(a, cb) {
    const app = this.app;
    if (app.ws && app.ws.readyState === 1) {
      if (!this.pending) this.pending = new Map();
      const reqId = 'tw-' + Date.now().toString(36) + '-' + (this.reqSeq = (this.reqSeq || 0) + 1);
      const raw = JSON.stringify({ t: 'act', reqId, a });
      if (raw.length < 512) {
        this.pending.set(reqId, cb || null);
        app.ws.send(raw);
        setTimeout(() => this.pending.delete(reqId), 10000);
        setTimeout(() => this._refresh(), 220);
        return;
      }
    }
    fetch('/api/homefront/war/action', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(a) })
      .then(r => r.json()).then(res => { if (res && !res.ok) app.toast('FAILED: ' + String(res.error || '').toUpperCase()); this._refresh(() => cb && cb(res)); })
      .catch(() => {});
  }

  _refresh(cb) {
    const app = this.app;
    fetch('/api/homefront/war/state?owner=' + encodeURIComponent(app.ownerKey), { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null)
      .then(data => { if (data) app._applyWarSnapshot(data); if (cb) cb(null); })
      .catch(() => {});
  }

  _nearPad() {
    const pads = this.app.world.tycoonPadWorldPositions();
    let best = null, bd = 1.9;
    for (const p of pads) {
      const d = Math.hypot(p.x - this.app.pos.x, p.z - this.app.pos.z);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  tryPadInteract() {
    if (!this.app.deployed || this.active) return false;
    const pad = this._nearPad();
    if (!pad) return false;
    this.activatePad(pad.id);
    return true;
  }

  activatePad(id) {
    const app = this.app;
    const st = app.war?.settlement || {};
    if (id === 'collector') {
      const amt = Math.floor(st.tycoonCollector || 0);
      if (!(st.tycoonUpgrades?.extractor > 0)) { app.toast('BUILD THE SCRAP EXTRACTOR FIRST'); return; }
      if (amt <= 0) { app.toast('COLLECTOR BIN EMPTY — EXTRACTOR IS WORKING'); return; }
      this._act({ type: 'tycoon_collect', owner: app.ownerKey }, () => {});
      const pos = app.world.tycoonPadWorldPositions().find(p => p.id === 'collector');
      if (pos) this._float(pos.x, pos.z, '+' + amt + ' MAT', '#7dff9f');
      app.audio.upgrade?.();
      app.toast('COLLECTED +' + amt + ' MAT');
      return;
    }
    const def = TYCOON_PADS[id];
    if (!def) return;
    const tier = st.tycoonUpgrades?.[id] || 0;
    if (tier >= 3) { app.toast(def.name + ' IS MAX LEVEL'); return; }
    const cost = def.costs[tier];
    if (this.mats < cost) { app.toast('NEED ' + cost + ' MAT FOR ' + def.name + ' (HAVE ' + this.mats + ')'); return; }
    this._act({ type: 'tycoon_buy', pad: id, owner: app.ownerKey });
    const pos = app.world.tycoonPadWorldPositions().find(p => p.id === id);
    if (pos) {
      app._spawnParticles(new THREE.Vector3(pos.x, getTerrainHeight(pos.x, pos.z) + 1.0, pos.z), 0xffc24a, 26, 5);
      this._float(pos.x, pos.z, def.name + ' LV ' + (tier + 1), '#ffd27a');
    }
    app.audio.upgrade?.();
    app.toast(def.name + ' → LV ' + (tier + 1) + ' (-' + cost + ' MAT)');
  }

  _float(x, z, text, color) {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 128;
    const ctx = c.getContext('2d');
    ctx.font = 'bold 64px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(0,0,0,0.7)';
    ctx.strokeText(text, 256, 84, 500);
    ctx.fillStyle = color;
    ctx.fillText(text, 256, 84, 500);
    const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    spr.scale.set(4.2, 1.05, 1);
    spr.position.set(x, getTerrainHeight(x, z) + 2.6, z);
    this.app.scene.add(spr);
    this.floats.push({ spr, life: 1.8 });
  }

  update(dt) {
    const app = this.app;
    if (!app.deployed) {
      if (this.active) this.setActive(false, 'exit');
      if (this.pill) this.pill.hidden = true;
      return;
    }
    if (this.active) {
      if (!this.insideOwnPlot()) this.setActive(false, 'left_plot');
      else if (this.blockedByMode()) this.setActive(false, this.blockedByMode());
      else if (app.downed) this.setActive(false, 'downed');
    }
    const wallNow = performance.now();
    const dwellDt = this.lastUpdateAt ? Math.min(1, Math.max(0, (wallNow - this.lastUpdateAt) / 1000)) : 0;
    this.lastUpdateAt = wallNow;
    // Step-on purchase / collect with short dwell confirmation
    if (!this.active) {
      const pad = this._nearPad();
      for (const k of [...this.dwell.keys()]) if (!pad || pad.id !== k) { this.dwell.delete(k); this.dwellLock.delete(k); }
      if (pad && !this.dwellLock.has(pad.id)) {
        const t = (this.dwell.get(pad.id) || 0) + dwellDt;
        this.dwell.set(pad.id, t);
        if (t >= 0.65) {
          this.dwellLock.add(pad.id);
          const st = app.war?.settlement || {};
          if (pad.id === 'collector') {
            if ((st.tycoonCollector || 0) >= 1 && st.tycoonUpgrades?.extractor > 0) this.activatePad(pad.id);
          } else {
            const tier = st.tycoonUpgrades?.[pad.id] || 0;
            if (tier < 3 && this.mats >= TYCOON_PADS[pad.id].costs[tier]) this.activatePad(pad.id);
          }
        }
      }
    } else if (!this.insideOwnPlot(0)) {
      // wandered out: keep mode but ghost turns red via validity
    }

    if (this.active) {
      const spot = this.ghostSpot();
      const v = this.validity(spot);
      app.world.setHologram(true, spot.item, spot.x, spot.z, spot.rotY, v.ok, v.ok ? 0x4dff7a : 0xff4d4d);
      const aimed = this.moving ? null : this._aimedOwned();
      app.world.setWorkshopHighlight(this.moving || aimed);
      this._status = v.reason;
    }

    // Owner benefits while near Med Bay and Armory
    const ups = app.war?.settlement?.tycoonUpgrades || {};
    for (const pad of app.world.tycoonPadWorldPositions()) {
      const d = Math.hypot(pad.x - app.pos.x, pad.z - app.pos.z);
      if (d > 5) continue;
      const tier = ups[pad.id] || 0;
      if (pad.id === 'medbay' && tier > 0 && app.hp > 0) {
        app.hp = Math.min(app.maxHp || 100, app.hp + dt * 4 * tier);
        app.food = Math.min(100, (app.food || 0) + dt * tier);
        app.water = Math.min(100, (app.water || 0) + dt * tier);
      } else if (pad.id === 'armory' && tier > 0) {
        this.armoryTimer = (this.armoryTimer || 0) + dt;
        if (this.armoryTimer >= 1) {
          this.armoryTimer = 0;
          const current = Number(app.reserve) || 0;
          if (current < 200) {
            const bonus = Math.min(200 - current, 3 * tier);
            app.reserve = current + bonus;
          }
        }
      }
    }

    for (const f of this.floats) {
      f.life -= dt;
      f.spr.position.y += dt * 0.9;
      f.spr.material.opacity = Math.max(0, Math.min(1, f.life / 0.8));
      if (f.life <= 0) app.scene.remove(f.spr);
    }
    this.floats = this.floats.filter(f => f.life > 0);
    this._syncDom();
  }

  _syncDom() {
    if (!this.strip) return;
    const app = this.app;
    const inPlot = this.insideOwnPlot();
    if (this.active && !app.deployed) {
      this.active = false;
      this.passive = false;
      this.moving = null;
      app.world.setHologram(false);
      app.world.setWorkshopHighlight(null);
      this._sendMode('exit');
    }
    this.strip.hidden = !this.active;
    document.body.classList.toggle('hf-workshop-on', this.active);
    app.buildingPassive = this.isPassive();
    if (this.pill) {
      this.pill.hidden = !(inPlot && !this.active && app.deployed && !app.campOpen && !this.blockedByMode());
      const touch = !!app.touch?.enabled || document.documentElement.classList.contains('hf-touch-on');
      const label = touch ? 'touch' : 'desktop';
      if (this.pill.dataset.label !== label) {
        this.pill.dataset.label = label;
        this.pill.innerHTML = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m14.5 5.5 4-4 4 4-4 4"/><path d="m12 4 5 5-3 3-5-5z"/><path d="m11.5 9.5-8 8a1.8 1.8 0 0 0 2.5 2.5l8-8"/></svg><span>BUILD</span>' + (touch ? '' : '<kbd>B</kbd>');
      }
    }
    const passiveEl = this.strip.querySelector('#hf-ws-passive');
    if (passiveEl) passiveEl.hidden = !app.buildingPassive;
    if (!this.active) return;
    const sel = this.moving ? this.moving.type : WORKSHOP_CATALOG[this.itemIdx].id;
    this.strip.querySelectorAll('.hf-ws-chip').forEach(b => b.classList.toggle('sel', !this.moving && Number(b.dataset.idx) === this.itemIdx));
    const title = this.strip.querySelector('#hf-ws-title');
    title.textContent = this.moving ? 'WORKSHOP · MOVING ' + this.moving.type.toUpperCase() : 'WORKSHOP · ' + WORKSHOP_CATALOG[this.itemIdx].label.toUpperCase();
    const status = this.strip.querySelector('#hf-ws-status');
    status.textContent = (this._status || '') + ' · ' + this.mats + ' MAT · ' + (this.snap ? 'SNAP ON' : 'FREE');
    status.classList.toggle('bad', !!this._status && this._status !== 'READY' && this._status !== 'MOVE HERE');
    const snapBtn = this.strip.querySelector('#hf-ws-snap');
    if (snapBtn) snapBtn.textContent = this.snap ? 'SNAP ON' : 'SNAP OFF';
    void sel;
  }
}
