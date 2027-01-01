// Burn City game-style Settings menu (sw bc-v298-settings-menu).
// A full-screen "terminal" in the spirit of Fallout / Skyrim / KOTOR, in Burn City's ember-on-coal look:
// category tabs (side on desktop, top strip on phones), big rows with a one-line description, a selected-row
// highlight, keyboard + gamepad navigation, Reset to defaults per tab, and the world paused + dimmed behind it.
//
// It does NOT re-implement any setting. It ADOPTS the existing controls (#weather, #tod, #todCycle, #quality,
// #minor, #dof, #shakeOpt, fx2's #f_* toggles, aegis' #aegisToggle, #playerModel, #tlOpen, #npcSuggestionsOpen):
// the same elements, ids, handlers and localStorage keys move into the menu rows. Rows that other modules
// append to #secSettings later (and do not know about) are adopted whole into Game > More.
// Toolbar functions (sound, music, guide, wallet and rewards) are proxied: the row clicks the real button.
//
// Open: the HUD "Settings" summary, ⋯ > Settings (#hzSettings), the weather chip, Esc in Orbit when nothing
// else is open, "⚙ Settings" in the Explore/Fly pause menu, gamepad Start.
// Keys while open: ↑/↓ select · ←/→ change · Enter/Space activate · Q/E, PgUp/PgDn or [ ] switch tab · Esc close.
// Gamepad: d-pad / left stick, A activate, B back, LB/RB tabs, Start close.
// Kill switch: ?menu=classic (old in-HUD <details> Settings untouched). Test hook: window.__bcMenu.

import { SPACE_ACTIONS, SPACE_SETTINGS_EVENT, spaceSettings, resetSpaceSettings, changeSpaceSettings, bindSpaceKey, keyNames } from './space-control-settings.mjs';

if (typeof document !== 'undefined') import('./bc-session.js').catch(() => {});   // wallet sign-in sessions on every game page: legacy-token sign-out notice, "Trust this browser?", closed-browser sign-out
const Q = new URLSearchParams(globalThis.location?.search || '');
const CLASSIC = Q.get('menu') === 'classic';
const $ = id => document.getElementById(id);

// Pointerup is not the end of a touch activation: the browser can deliver
// touchend and its compatible click later. Keep placement latched until then.
export function createGearPressLatch(){
  let token=null,phase='idle';
  const matches=id=>phase!=='idle'&&token===id;
  return {
    begin(id){if(id==null||phase!=='idle')return false;token=id;phase='pressed';return true},
    up(id){if(!matches(id)||phase!=='pressed')return false;phase='awaiting';return true},
    matches,
    get active(){return phase!=='idle'},
    get awaiting(){return phase==='awaiting'},
    release(){if(phase==='idle')return false;token=null;phase='idle';return true}
  };
}

export const TABS = [
  ['destinations', 'Destinations', 'M12 22a10 10 0 100-20 10 10 0 000 20zM16 8l-2 6-6 2 2-6z'],
  ['game', 'Game', 'M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z'],
  ['graphics', 'Graphics', 'M3 5h18v12H3zM8 21h8M12 17v4'],
  ['audio', 'Audio', 'M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 010 7M19 6a8.5 8.5 0 010 12'],
  ['controls', 'Controls', 'M6 11h4M8 9v4M15 12h.01M18 10h.01M7 6h10a5 5 0 015 5v2a5 5 0 01-5 5H7a5 5 0 01-5-5v-2a5 5 0 015-5z'],
  ['space', 'Space', 'M12 3c4 0 6 4 6 8l-2 3v5l-4-2-4 2v-5l-2-3c0-4 2-8 6-8zM12 8v3M10 20l2 2 2-2'],
  ['account', 'Account', 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0'],
  ['help', 'Help', 'M12 21a9 9 0 100-18 9 9 0 000 18zM9.5 9a2.5 2.5 0 015 .5c0 1.5-2.5 2-2.5 3.5M12 17h.01'],
];

// Known settings: id → where it goes and what it says. def = reset value (undefined = the HTML default).
export const SPEC = [
  { id: 'weather', tab: 'game', group: 'World', title: 'Weather', desc: 'Auto lets the sky follow the market; or pin a look.', kind: 'select' },
  { id: 'tod', tab: 'game', group: 'World', title: 'Time of day', desc: 'Drag from night to noon. Moving it pauses real Phoenix time.', kind: 'range' },
  { id: 'todCycle', tab: 'game', group: 'World', title: 'Day/night cycle', desc: 'Let the sun sweep through the day on its own.', kind: 'toggle' },
  { id: 'f_realtime', tab: 'game', group: 'World', title: 'Real Phoenix day/night', desc: 'The sky matches the time in Phoenix (UTC−7).', kind: 'toggle', def: true },
  { id: 'f_weather', tab: 'game', group: 'World', title: 'Market weather', desc: 'Storms on red days, sun and rainbows on green ones.', kind: 'toggle', def: true },
  { id: 'f_alerts', tab: 'game', group: 'City life', title: 'Burn alerts', desc: 'Camera sweep and a sound when a big burn hits the ledger.', kind: 'toggle', def: true },
  { id: 'f_whale', tab: 'game', group: 'City life', title: 'Whale buy flares', desc: 'Flares rise over a tower on a big buy.', kind: 'toggle', def: true },
  { id: 'f_recap', tab: 'game', group: 'City life', title: 'Daily city recap', desc: 'A short card with what changed since your last visit.', kind: 'toggle', def: true },
  { id: 'aegisToggle', tab: 'game', group: 'City life', title: 'Live AEGIS feed', desc: 'City watch cams, command table, response ops and ticker.', kind: 'toggle', def: true, status: 'aegisStatus' },
  { id: 'tlOpen', tab: 'game', group: 'History', title: 'Replay city history', desc: 'Watch the city get built, day by day.', kind: 'action', label: 'Replay' },
  { id: 'quality', tab: 'graphics', group: 'Display', title: 'Graphics quality', desc: 'Choose a preset for this device.', kind: 'select', commit: true, status: 'qInfo' },
  { id: 'minor', tab: 'graphics', group: 'World detail', title: 'Minor pools', desc: 'Draw the small AMM bridges too. Off is faster.', kind: 'toggle', def: () => window.__city?.TIER !== 'low' },
  { id: 'dof', tab: 'graphics', group: 'Camera comfort', title: 'Depth of field', desc: 'Soft focus on the distance, cinematic but heavier.', kind: 'toggle' },
  { id: 'shakeOpt', tab: 'graphics', group: 'Camera comfort', title: 'Burn shake', desc: 'Shake the camera when a big burn lands.', kind: 'toggle' },
  { id: 'audio', tab: 'audio', group: 'City ambience', title: 'City sound', desc: 'Wind, thunder, burn crackle and chimes.', kind: 'proxyToggle', def: false, state: () => $('audio')?.getAttribute('aria-pressed') === 'true' || !!window.__city?.audio?.().on },
  { id: 'musicBtn', tab: 'audio', group: 'Music', title: 'BURN music', desc: 'Independent playback, streamed only when you press play.', kind: 'proxy', label: 'Open player' },
  { id: 'playerModel', tab: 'account', group: 'Player', title: 'Wardrobe', desc: 'Pick your body and outfit; other players see it too.', kind: 'action', label: 'Open' },
  { id: 'nftAvatarOpen', tab: 'account', group: 'Player', title: 'NFT character', desc: 'Choose an NFT your connected XRPL wallet owns.', kind: 'action', label: 'Choose' },
  { id: 'f_bag', tab: 'account', group: 'Wallet', title: 'Highlight my holdings', desc: 'Glow the towers of tokens your wallet holds.', kind: 'toggle', def: true },
  { id: 'bcDevicesOpen', tab: 'account', group: 'Wallet', title: 'Signed-in devices', desc: 'Where your wallet is signed in; trust or sign out any device.', kind: 'action', label: 'Manage' },
  { id: 'bcWalletChip', tab: 'account', group: 'Wallet', title: 'Wallet', desc: 'Connect or view your XRPL wallet (read-only in the city).', kind: 'proxy', label: 'Open' },
  { id: 'rChip', tab: 'account', group: 'Rewards', title: 'Streak & rewards', desc: 'Visit streak, daily challenge and hidden coins.', kind: 'proxy', label: 'Open' },
  { id: 'guideBtn', tab: 'help', group: 'Guide', title: 'How to read the city', desc: 'Towers, bridges, fire and weather explained in six cards.', kind: 'proxy', label: 'Open' },
  { id: 'copyLink', tab: 'help', group: 'Share', title: 'Copy link to this view', desc: 'Share exactly where you are looking.', kind: 'proxy', label: 'Copy' },
  { id: 'npcSuggestionsOpen', tab: 'help', group: 'Feedback', title: 'NPC ideas · coding feedback', desc: 'Read what the citizens want built next.', kind: 'action', label: 'Open' },
];
const KEYS = [
  ['W A S D / arrows', 'Move (Explore) · pan (Orbit)'], ['Shift', 'Run'], ['Space', 'Jump · fly up'], ['E', 'Use · talk · enter'],
  ['B', 'Skateboard'], ['1 · 2 · 3 · 4', 'Orbit · Fly · Tour · Resume'], ['Esc', 'Settings (Orbit) · pause menu (Explore, Fly)'],
  ['Gamepad', 'Start opens Settings · A select · B back · LB/RB tabs'],
];
const byId = Object.fromEntries(SPEC.map(s => [s.id, s]));

const CSS = `
#bcGameMenu{
 --gm-accent:var(--bc-ember,#ff8b39);--gm-hot:var(--bc-ember-hot,#ff5b14);
 --gm-light:color-mix(in srgb,var(--gm-accent) 44%,white);
 --gm-edge:color-mix(in srgb,var(--gm-accent) 53%,transparent);
 --gm-glow:color-mix(in srgb,var(--gm-hot) 23%,transparent);
 --gm-soft:color-mix(in srgb,var(--gm-accent) 13%,transparent);position:fixed;inset:0;z-index:150;display:none;align-items:center;justify-content:center;
 padding:max(10px,env(safe-area-inset-top)) max(10px,env(safe-area-inset-right)) max(10px,env(safe-area-inset-bottom)) max(10px,env(safe-area-inset-left));
 background:radial-gradient(ellipse at center,rgba(8,6,4,.55) 0%,rgba(3,2,1,.86) 70%,rgba(0,0,0,.94) 100%);
 color:var(--bc-text,#f7f4f0);font:500 15px/1.3 var(--bc-font-ui,system-ui,sans-serif);opacity:0;transition:opacity .22s ease;overscroll-behavior:contain;touch-action:none}
#bcGameMenu.on{display:flex}
#bcGameMenu,#bcMenuGear{visibility:visible!important}#bcGameMenu.vis{opacity:1}
#bcGameMenu *{box-sizing:border-box}
#bcGameMenu .gm-frame{position:relative;display:grid;grid-template-columns:212px 1fr;grid-template-rows:auto 1fr auto;grid-template-areas:'head head' 'tabs body' 'foot foot';
 width:min(1000px,100%);height:min(660px,100%);min-height:0;overflow:hidden;border-radius:6px;
 background:linear-gradient(135deg,var(--bc-ember,#ff8b39) 0 10px,transparent 10.5px) top left/22px 22px no-repeat,linear-gradient(315deg,var(--bc-ember,#ff8b39) 0 10px,transparent 10.5px) bottom right/22px 22px no-repeat,
  linear-gradient(180deg,color-mix(in srgb,var(--gm-accent) 7%,#18151a),#0a090d);
 box-shadow:0 0 0 1px rgba(255,139,57,.42),0 0 0 3px rgba(0,0,0,.7),0 0 60px var(--gm-glow),inset 0 0 80px rgba(0,0,0,.55);
 transform:translateY(10px) scale(.985);transition:transform .26s cubic-bezier(.2,.8,.2,1)}
#bcGameMenu.vis .gm-frame{transform:none}
#bcGameMenu .gm-frame::before{content:'';position:absolute;inset:0;pointer-events:none;z-index:3;
 background:repeating-linear-gradient(180deg,rgba(255,170,90,.035) 0 1px,transparent 1px 3px);mix-blend-mode:screen}
#bcGameMenu .gm-frame::after{content:'';position:absolute;inset:0;pointer-events:none;z-index:3;box-shadow:inset 0 0 120px rgba(0,0,0,.6)}
#bcGameMenu .gm-head{grid-area:head;display:flex;align-items:center;gap:10px;padding:10px 10px 10px 18px;border-bottom:1px solid var(--gm-edge);
 background:linear-gradient(90deg,var(--gm-soft),transparent 60%)}
#bcGameMenu .gm-title{flex:1;min-width:0;font:800 24px/1 var(--bc-font-display,sans-serif);letter-spacing:.14em;text-transform:uppercase;color:var(--gm-light);text-shadow:0 0 14px var(--gm-glow);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#bcGameMenu .gm-title small{font:700 11px var(--bc-font-display,sans-serif);letter-spacing:.2em;color:var(--bc-ember,#ff8b39);margin-left:10px;opacity:.85}
#bcGameMenu button{font:inherit;color:inherit;cursor:pointer}
#bcGameMenu .gm-hbtn{min-width:44px;min-height:44px;padding:0 14px;border-radius:4px;border:1px solid rgba(255,139,57,.45);background:rgba(30,20,14,.85);
 font:700 14px var(--bc-font-display,sans-serif);letter-spacing:.1em;text-transform:uppercase;color:#ffd7a8;display:inline-flex;align-items:center;justify-content:center;gap:6px}
#bcGameMenu .gm-hbtn:hover,#bcGameMenu .gm-hbtn:focus-visible{background:rgba(255,120,40,.25);outline:none;box-shadow:0 0 0 2px rgba(255,197,77,.6)}
#bcGameMenu .gm-hbtn[hidden]{display:none}
#bcGameMenu .gm-reset.arm{background:#ff5b14;color:#fff;border-color:#ffc54d}
#bcGameMenu .gm-x{padding:0;font-size:22px}
#bcGameMenu .gm-tabs{grid-area:tabs;display:flex;flex-direction:column;gap:4px;padding:12px 8px 12px 10px;overflow:auto;border-right:1px solid var(--gm-edge);min-height:0}
#bcGameMenu .gm-tab{position:relative;display:flex;align-items:center;gap:10px;min-height:48px;padding:0 12px;border:0;border-radius:3px;background:transparent;text-align:left;
 font:800 17px var(--bc-font-display,sans-serif);letter-spacing:.12em;text-transform:uppercase;color:color-mix(in srgb,var(--gm-light) 82%,#77707d);flex:none}
#bcGameMenu .gm-tab,#bcGameMenu .gm-tab *{transition:none!important}
#bcGameMenu .gm-tab svg{width:20px;height:20px;flex:none;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
#bcGameMenu .gm-tab:hover{color:var(--gm-light);background:var(--gm-soft)}
#bcGameMenu .gm-tab[aria-selected=true]{color:#101017;background:linear-gradient(90deg,var(--gm-light),color-mix(in srgb,var(--gm-accent) 72%,white) 80%);box-shadow:0 0 18px var(--gm-glow)}
#bcGameMenu .gm-tab:focus-visible{outline:2px solid #ffc54d;outline-offset:1px}
#bcGameMenu .gm-body{grid-area:body;overflow-y:auto;overflow-x:hidden;min-height:0;padding:8px 14px 18px;overscroll-behavior:contain;touch-action:pan-y;scrollbar-width:thin;scrollbar-color:var(--gm-accent) transparent}
#bcGameMenu .gm-pane[hidden],#bcGameMenu .gm-tab[hidden]{display:none}
#bcGameMenu .gm-space-status{color:#ffd79a;min-height:22px;margin:4px 0 0;font-size:12px}
#bcGameMenu .gm-space-status:empty{display:none}
#bcGameMenu button[data-space-bind][aria-pressed=true]{outline:2px solid #ffc54d;outline-offset:-2px}
#bcGameMenu .gm-grp{margin:14px 4px 6px;font:800 12px var(--bc-font-display,sans-serif);letter-spacing:.24em;text-transform:uppercase;color:var(--bc-ember,#ff8b39);display:flex;align-items:center;gap:10px}
#bcGameMenu .gm-grp::after{content:'';flex:1;height:1px;background:linear-gradient(90deg,rgba(255,139,57,.45),transparent)}
#bcGameMenu .gm-row{position:relative;display:flex;align-items:center;gap:14px;min-height:60px;padding:8px 12px 8px 22px;margin:2px 0;border-radius:3px;
 border:1px solid transparent;background:rgba(255,255,255,.015);cursor:pointer;transition:background .12s,border-color .12s;-webkit-tap-highlight-color:transparent;outline:none}
#bcGameMenu .gm-row::before{content:'';position:absolute;left:8px;top:50%;width:0;height:0;border:6px solid transparent;border-left:7px solid var(--gm-light);transform:translateY(-50%) scaleX(0);transition:transform .14s}
#bcGameMenu .gm-row.sel{background:linear-gradient(90deg,var(--gm-soft),transparent);border-color:var(--gm-edge);box-shadow:inset 3px 0 0 var(--gm-light)}
#bcGameMenu .gm-row.sel::before{transform:translateY(-50%) scaleX(1)}
#bcGameMenu .gm-row:focus,#bcGameMenu .gm-row:focus-visible{outline:none!important}
#bcGameMenu .gm-row.info{cursor:default;min-height:44px}
#bcGameMenu .gm-txt{flex:1;min-width:0}
#bcGameMenu .gm-txt b{display:block;font:700 18px/1.15 var(--bc-font-display,sans-serif);letter-spacing:.05em;color:#ffe6c7}
#bcGameMenu .gm-txt small{display:block;margin-top:3px;font-size:13px;line-height:1.3;color:rgba(230,215,200,.72)}
#bcGameMenu .gm-txt small .gm-st{display:block;color:#ffc54d;margin-top:2px}
#bcGameMenu .gm-ctl{flex:none;display:flex;align-items:center;gap:6px;max-width:58%}
#bcGameMenu .gm-ctl kbd{font:700 13px var(--bc-font-mono,monospace);color:#ffd7a8;background:rgba(255,139,57,.12);border:1px solid rgba(255,139,57,.4);border-radius:3px;padding:4px 8px;white-space:nowrap}
/* toggle switch (the real checkbox, restyled) */
#bcGameMenu input[type=checkbox]{appearance:none;-webkit-appearance:none;position:relative;width:64px;height:32px;margin:0;border-radius:2px;cursor:pointer;flex:none;
 background:#16110d;border:1px solid rgba(255,139,57,.45);box-shadow:inset 0 2px 6px rgba(0,0,0,.6)}
#bcGameMenu input[type=checkbox]::before{content:'OFF';position:absolute;right:7px;top:50%;transform:translateY(-50%);font:800 11px var(--bc-font-display,sans-serif);letter-spacing:.12em;color:rgba(255,215,168,.5)}
#bcGameMenu input[type=checkbox]::after{content:'';position:absolute;left:3px;top:3px;width:24px;height:24px;border-radius:1px;background:linear-gradient(180deg,#5b4a3d,#3a2e25);transition:left .16s,background .16s}
#bcGameMenu input[type=checkbox]:checked{background:linear-gradient(180deg,var(--gm-light),var(--gm-accent));border-color:var(--gm-light);box-shadow:0 0 12px var(--gm-glow)}
#bcGameMenu input[type=checkbox]:checked::before{content:'ON';left:9px;right:auto;color:#2a1104}
#bcGameMenu input[type=checkbox]:checked::after{left:35px;background:linear-gradient(180deg,#fff2dc,#ffc54d)}
#bcGameMenu input[type=checkbox]:focus-visible{outline:2px solid #7ce2ff;outline-offset:2px}
/* slider */
#bcGameMenu input[type=range]{appearance:none;-webkit-appearance:none;width:200px;max-width:100%;height:44px;background:transparent;margin:0;cursor:pointer;--p:0%}
#bcGameMenu input[type=range]::-webkit-slider-runnable-track{height:8px;border-radius:1px;background:linear-gradient(90deg,var(--gm-accent) 0 var(--p),#2a211b var(--p));border:1px solid rgba(255,139,57,.45)}
#bcGameMenu input[type=range]::-moz-range-track{height:8px;background:#2a211b;border:1px solid rgba(255,139,57,.45)}
#bcGameMenu input[type=range]::-moz-range-progress{height:8px;background:var(--gm-accent)}
#bcGameMenu input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:20px;height:26px;margin-top:-10px;border-radius:2px;background:linear-gradient(180deg,#fff2dc,#ffc54d);border:2px solid #2a1104;box-shadow:0 0 10px rgba(255,140,40,.7)}
#bcGameMenu input[type=range]::-moz-range-thumb{width:18px;height:24px;border-radius:2px;background:#ffc54d;border:2px solid #2a1104}
#bcGameMenu .gm-val{min-width:46px;text-align:right;font:700 15px var(--bc-font-data,sans-serif);font-variant-numeric:tabular-nums;color:#ffc54d}
/* select picker: ‹ native select › */
#bcGameMenu select{appearance:none;-webkit-appearance:none;min-height:44px;min-width:150px;max-width:220px;padding:0 12px;border-radius:2px;text-align:center;text-align-last:center;
 font:700 16px var(--bc-font-display,sans-serif);letter-spacing:.06em;color:#ffe6c7;background:#16110d;border:1px solid rgba(255,139,57,.45);cursor:pointer}
#bcGameMenu select option{background:#16110d;color:#ffe6c7}
#bcGameMenu .gm-step{width:44px;height:44px;border-radius:2px;border:1px solid rgba(255,139,57,.45);background:rgba(30,20,14,.85);font:800 20px var(--bc-font-display,sans-serif);color:#ffc54d;flex:none;padding:0}
#bcGameMenu .gm-step:hover{background:rgba(255,120,40,.25)}
#bcGameMenu .gm-apply{display:none}#bcGameMenu .gm-row.pending .gm-apply{display:inline-flex}
/* action buttons (moved originals + proxies) */
#bcGameMenu .gm-ctl>button:not(.gm-step),#bcGameMenu .gm-act{min-height:44px;min-width:96px;padding:0 18px;border-radius:2px;border:1px solid #ffc54d;background:linear-gradient(180deg,#ffb054,#ff8b39 46%,#ff5b14);
 color:#2a1104;font:800 15px var(--bc-font-display,sans-serif);letter-spacing:.1em;text-transform:uppercase;box-shadow:0 2px 0 #b8380a;white-space:nowrap;max-width:100%;overflow:hidden;text-overflow:ellipsis}
#bcGameMenu .gm-raw{display:block;cursor:default}
#bcGameMenu .gm-raw label{display:flex;align-items:center;gap:10px;min-height:44px}
#bcGameMenu .gm-legend{padding:6px 10px 4px 22px;font-size:13px;line-height:1.4;color:rgba(230,215,200,.82)}
#bcGameMenu .gm-legend>div{margin:4px 0}#bcGameMenu .gm-legend i{display:inline-block;width:14px;height:8px;margin-right:6px;vertical-align:middle;border-radius:1px}
#bcGameMenu .gm-legend i.dash{background:none;border-top:2px dashed}#bcGameMenu .gm-legend .actLeg{display:flex;align-items:center;gap:6px}
#bcGameMenu .gm-legend .actLeg i{flex:1;height:6px;background:linear-gradient(90deg,#2f7bff,#9a4bff,#ff8a2a,#ff3d14)}
#bcGameMenu .gm-legend a{color:#ffc54d}
#bcGameMenu .gm-foot{grid-area:foot;display:flex;align-items:center;gap:16px;flex-wrap:wrap;padding:8px 18px;border-top:1px solid var(--gm-edge);
 font:700 12px var(--bc-font-display,sans-serif);letter-spacing:.12em;text-transform:uppercase;color:rgba(255,215,168,.6)}
#bcGameMenu .gm-foot kbd{font:700 11px var(--bc-font-mono,monospace);color:#2a1104;background:#ffc54d;border-radius:2px;padding:2px 6px;margin-right:5px}
/* phones / narrow: top tab strip, stacked rows */
@media (max-width:700px){
 #bcGameMenu{padding:max(6px,env(safe-area-inset-top)) max(6px,env(safe-area-inset-right)) max(6px,env(safe-area-inset-bottom)) max(6px,env(safe-area-inset-left))}
 #bcGameMenu .gm-frame{grid-template-columns:1fr;grid-template-rows:auto auto 1fr;grid-template-areas:'head' 'tabs' 'body';height:100%}
 #bcGameMenu .gm-head{padding:6px 6px 6px 12px;gap:6px}#bcGameMenu .gm-title{font-size:20px}#bcGameMenu .gm-title small{display:none}
 #bcGameMenu .gm-tabs{flex-direction:row;gap:4px;padding:6px;border-right:0;border-bottom:1px solid var(--gm-edge);overflow-x:auto;overflow-y:hidden;scrollbar-width:none;touch-action:pan-x}
 #bcGameMenu .gm-tabs::-webkit-scrollbar{display:none}
 #bcGameMenu .gm-tab{min-height:44px;padding:0 12px;font-size:15px;gap:6px}
 #bcGameMenu .gm-foot{display:none}
 #bcGameMenu .gm-body{padding:4px 8px 14px}
 #bcGameMenu .gm-row{flex-wrap:wrap;gap:6px 10px;padding:8px 8px 8px 20px}
 #bcGameMenu .gm-ctl{max-width:100%}
 #bcGameMenu .gm-row:has(select,input[type=range]) .gm-ctl{flex:1 1 100%;justify-content:flex-end}
 #bcGameMenu .gm-row:has(input[type=range]) input[type=range]{flex:1;width:auto}
 #bcGameMenu .gm-row:has(select) select{flex:1;max-width:none;min-width:0}
}
@media (max-width:380px){#bcGameMenu .gm-reset span{display:none}#bcGameMenu .gm-txt b{font-size:17px}}
/* short landscape phones: side tabs as icons, no footer */
@media (max-height:480px) and (min-width:560px){
 #bcGameMenu .gm-frame{grid-template-columns:64px 1fr;grid-template-rows:auto 1fr;grid-template-areas:'head head' 'tabs body';height:100%}
 #bcGameMenu .gm-head{padding:4px 6px 4px 14px}#bcGameMenu .gm-title{font-size:20px}
 #bcGameMenu .gm-tabs{flex-direction:column;padding:6px;border-right:1px solid var(--gm-edge);border-bottom:0;overflow-y:auto;overflow-x:hidden;touch-action:pan-y}
 #bcGameMenu .gm-tab{justify-content:center;padding:0;min-height:44px}#bcGameMenu .gm-tab span{display:none}
 #bcGameMenu .gm-foot{display:none}
 #bcGameMenu .gm-row{flex-wrap:nowrap}#bcGameMenu .gm-row:has(select,input[type=range]) .gm-ctl{flex:none}
}

/* Graphics: a dedicated display console. Keep the original controls and their
   keyboard/gamepad row order; lower-priority visual extras stay discoverable. */
#bcGameMenu #gmPane-graphics .gm-grp{margin:14px 0 7px;letter-spacing:.15em;color:var(--gm-light)}
#bcGameMenu #gmPane-graphics .gm-grp:first-child{margin-top:5px}
#bcGameMenu #gmPane-graphics [data-id=quality]{display:grid;grid-template-columns:minmax(0,1fr);gap:9px;padding:15px 16px 13px;border:1px solid var(--gm-edge);border-radius:8px;background:radial-gradient(ellipse at top right,var(--gm-soft),transparent 65%),linear-gradient(135deg,#252226,#141419);overflow:hidden}
#bcGameMenu #gmPane-graphics [data-id=quality].sel{box-shadow:inset 3px 0 0 var(--gm-light),0 4px 14px #0005}
#bcGameMenu #gmPane-graphics .gm-row::before{display:none}
#bcGameMenu #gmPane-graphics [data-id=quality] .gm-txt b{font-size:23px;letter-spacing:.045em}
#bcGameMenu #gmPane-graphics [data-id=quality] .gm-ctl{display:grid;grid-template-columns:44px minmax(0,1fr) 44px;gap:6px;max-width:none;width:100%}
#bcGameMenu #gmPane-graphics #quality{width:100%;min-width:0;max-width:none;min-height:48px;font-size:18px;border-radius:4px;border-color:var(--gm-edge);background:#100f15}
#bcGameMenu #gmPane-graphics [data-id=quality] .gm-step{height:48px;border-radius:4px;border-color:var(--gm-edge)}
#bcGameMenu #gmPane-graphics [data-id=quality] .gm-apply{grid-column:1/-1;min-height:44px;align-items:center;justify-content:center;border-radius:4px;background:var(--gm-light);border-color:var(--gm-light);color:#141217;box-shadow:none}
#bcGameMenu #gmPane-graphics .gm-quality-meta{display:flex;flex-wrap:wrap;align-items:center;gap:5px 10px;margin-top:8px;color:#e1d9d5;font-size:13px;line-height:1.35}
#bcGameMenu #gmPane-graphics .gm-quality-live{font-weight:700;letter-spacing:.03em;border:1px solid var(--gm-edge);border-radius:3px;padding:3px 8px;color:var(--gm-light);background:#111017}
#bcGameMenu #gmPane-graphics .gm-quality-help{color:#c9bfbe;min-height:17px}
#bcGameMenu #gmPane-graphics [data-id=quality].pending .gm-quality-help{color:var(--gm-light)}
#bcGameMenu #gmPane-graphics .gm-row:not([data-id=quality]){min-height:64px;border-radius:6px;background:#ffffff06;padding:7px 10px 7px 16px}
#bcGameMenu #gmPane-graphics .gm-row:not([data-id=quality]).sel{background:var(--gm-soft)}
#bcGameMenu #gmPane-graphics input[type=checkbox]{height:44px;width:76px;border-radius:5px;border-color:var(--gm-edge)}
#bcGameMenu #gmPane-graphics input[type=checkbox]::after{height:34px;width:32px;top:4px;left:4px;border-radius:3px}
#bcGameMenu #gmPane-graphics input[type=checkbox]:checked::after{left:39px;background:#fff0dd}
#bcGameMenu #gmPane-graphics input[type=checkbox]:checked::before{left:10px}
@media(max-height:480px) and (min-width:560px){
 #bcGameMenu #gmPane-graphics [data-id=quality]{padding:9px 12px;gap:6px}
 #bcGameMenu #gmPane-graphics [data-id=quality] .gm-txt b{font-size:21px}
 #bcGameMenu #gmPane-graphics .gm-quality-meta{margin-top:4px}
}


/* Audio is a two-channel console, not a fake volume meter. The original
   city sound and music-player controls remain the only actions. */
#bcGameMenu #gmPane-audio .gm-grp{margin:15px 0 6px;color:var(--gm-light);letter-spacing:.14em}
#bcGameMenu #gmPane-audio .gm-row{display:grid;grid-template-columns:minmax(0,1fr);gap:10px;padding:13px;border:1px solid var(--gm-edge);border-radius:8px;background:linear-gradient(145deg,var(--gm-soft),transparent 70%),#17151b;min-height:164px;align-content:start}
#bcGameMenu #gmPane-audio .gm-row::before{display:none}
#bcGameMenu #gmPane-audio .gm-row.sel{box-shadow:inset 3px 0 0 var(--gm-light),0 4px 14px #0005}
#bcGameMenu #gmPane-audio .gm-txt b{display:flex;align-items:center;gap:8px;font-size:21px;letter-spacing:.04em}
#bcGameMenu #gmPane-audio .gm-txt b svg{width:22px;height:22px;flex:none;fill:none;stroke:var(--gm-light);stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
#bcGameMenu #gmPane-audio .gm-audio-state{display:inline-block;margin-top:9px;padding:3px 8px;border:1px solid var(--gm-edge);border-radius:4px;background:#101017;color:var(--gm-light);font-size:13px;font-weight:800}
#bcGameMenu #gmPane-audio .gm-audio-note{display:block;margin-top:4px;color:#c9bfbe;font-size:12px;line-height:1.25;min-height:15px}
#bcGameMenu #gmPane-audio .gm-row[data-audio-state=unavailable] .gm-audio-note{color:var(--gm-light)}
#bcGameMenu #gmPane-audio .gm-ctl{width:100%;max-width:none;justify-content:flex-end}
#bcGameMenu #gmPane-audio input[type=checkbox]{height:44px;width:76px;border-radius:5px;border-color:var(--gm-edge)}
#bcGameMenu #gmPane-audio input[type=checkbox]::after{height:34px;width:32px;top:4px;left:4px;border-radius:3px}
#bcGameMenu #gmPane-audio input[type=checkbox]:checked::after{left:39px;background:#fff0dd}
#bcGameMenu #gmPane-audio input[type=checkbox]:checked::before{left:10px}
#bcGameMenu #gmPane-audio [data-audio-state=starting] input::before{content:'…';right:10px}
#bcGameMenu #gmPane-audio [data-proxy=musicBtn]{width:100%;min-width:0;min-height:44px;display:flex;align-items:center;justify-content:center;border-radius:4px;color:#141217;background:var(--gm-light);border-color:var(--gm-light);box-shadow:none;letter-spacing:.06em}
@media(min-width:701px), (min-width:560px) and (max-height:480px){
 #bcGameMenu #gmPane-audio:not([hidden]){display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 12px;align-content:start}
 #bcGameMenu #gmPane-audio> :nth-child(1){grid-area:1/1}
 #bcGameMenu #gmPane-audio> :nth-child(2){grid-area:2/1}
 #bcGameMenu #gmPane-audio> :nth-child(3){grid-area:1/2}
 #bcGameMenu #gmPane-audio> :nth-child(4){grid-area:2/2}
 #bcGameMenu #gmPane-audio .gm-row{height:100%}
}
@media(min-width:560px) and (max-height:480px){
 #bcGameMenu #gmPane-audio .gm-grp{margin-top:7px}
 #bcGameMenu #gmPane-audio .gm-row{padding:9px;gap:7px;min-height:172px}
 #bcGameMenu #gmPane-audio .gm-txt b{font-size:18px}
 #bcGameMenu #gmPane-audio .gm-audio-state{margin-top:5px}
}

@media (prefers-reduced-motion:reduce){#bcGameMenu,#bcGameMenu .gm-frame{transition:none}}
#secSettings.gm-adopted>:not(summary){display:none!important}
#bcMenuGear{position:fixed;z-index:90;left:0;top:0;width:44px;height:44px;padding:0;margin:0;border-radius:50%;display:flex;align-items:center;justify-content:center;
 color:#ffc54d;background:radial-gradient(circle at 50% 40%,rgba(48,30,18,.86),rgba(12,9,7,.86));border:1px solid rgba(255,170,90,.55);
 box-shadow:0 0 0 2px rgba(0,0,0,.55),0 0 14px rgba(255,107,26,.28);cursor:pointer;opacity:.82;transition:opacity .15s,transform .15s;-webkit-tap-highlight-color:transparent;touch-action:manipulation;pointer-events:auto}
#bcMenuGear:hover,#bcMenuGear:focus-visible{opacity:1;transform:scale(1.06);outline:none;box-shadow:0 0 0 2px #ffc54d,0 0 18px rgba(255,140,40,.55)}
#bcMenuGear svg{pointer-events:none;width:24px;height:24px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
#bcMenuGear[hidden]{display:none}
#bcMenuGear.gm-tucked{opacity:0;pointer-events:none}
#vMenu [data-gm]{border-color:#ffc54d!important}
`;

const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;

function boot() {
  if (CLASSIC || window.__bcMenu) return;
  const sec = $('secSettings'), LITE = !sec;   // LITE: game pages without the City's settings (Zombies, Undercroft, Eternal Grind, …)
  const st = document.createElement('style'); st.id = 'bcGameMenuCss'; st.textContent = CSS; document.head.append(st);
  const root = document.createElement('div'); root.id = 'bcGameMenu'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Settings'); root.hidden = false;
  root.innerHTML = `<div class="gm-frame"><div class="gm-head"><div class="gm-title" id="gmTitle">Settings<small>BURN CITY · TERMINAL</small></div>
<button type="button" class="gm-hbtn gm-reset" id="gmReset" aria-label="Reset this tab to defaults">↺ <span>Reset</span></button><button type="button" class="gm-hbtn gm-x" id="gmClose" aria-label="Close settings">✕</button></div>
<div class="gm-tabs" role="tablist" aria-label="Settings categories">${TABS.map(([k, n, d]) => `<button type="button" role="tab" class="gm-tab" id="gmTab-${k}" data-tab="${k}" aria-label="${n}" aria-controls="gmPane-${k}" aria-selected="false" tabindex="-1">${svg(d)}<span>${n}</span></button>`).join('')}</div>
<div class="gm-body">${TABS.map(([k, n]) => `<section class="gm-pane" id="gmPane-${k}" role="tabpanel" aria-labelledby="gmTab-${k}" data-tab="${k}" hidden></section>`).join('')}</div>
<div class="gm-foot"><span><kbd>↑↓</kbd>Select</span><span><kbd>←→</kbd>Change</span><span><kbd>Enter</kbd><span data-gm-activate>Toggle</span></span><span><kbd>Q/E</kbd>Tab</span><span><kbd>Esc</kbd>Back</span></div></div>`;
  // one host for menu + gear: modes that hide every direct child of <body> (the tower: visibility:hidden on body.in-tower>*) hide the host, the children opt back in
  const host = document.createElement('div'); host.id = 'bcMenuHost'; document.body.append(host); host.append(root);
  const pane = k => root.querySelector(`#gmPane-${k}`), groups = new Map();
  const groupEl = (tab, g) => {
    const key = tab + '|' + g; if (groups.has(key)) return groups.get(key);
    const h = document.createElement('div'); h.className = 'gm-grp'; h.textContent = g; h.setAttribute('role', 'presentation');
    const box = document.createElement('div'); box.className = 'gm-gbox'; box.dataset.group = g;
    pane(tab).append(h, box); groups.set(key, box); return box;
  };
  // fixed group order per tab, so rows adopted late land in the right place
  for (const s of SPEC) groupEl(s.tab, s.group);
  const rowFor = new Map();
  const applying = new WeakSet();
  const qualityHint = { auto: 'Automatic recommendation for this device.', low: 'Less visual detail for a lighter workload.', medium: 'Balanced visual detail and performance.', high: 'More detail; heavier on your device.' };
  function paintQuality(s) {
    const el = $(s.id), r = rowFor.get(s.id); if (!el || !r) return;
    const applied = s.applied ?? el.value, pending = el.value !== applied;
    r.classList.toggle('pending', pending);
    const current = r.querySelector('.gm-quality-live'), help = r.querySelector('.gm-quality-help');
    if (current) current.textContent = 'Current: ' + (Array.from(el.options).find(o => o.value === applied)?.textContent || applied);
    if (help) help.textContent = (qualityHint[el.value] || '') + (pending ? ' Apply to reload the city.' : '');
  }
  const mkRow = (s, ctlNodes, asLabel) => {
    const r = document.createElement(asLabel ? 'label' : 'div'); r.className = 'gm-row'; r.dataset.id = s.id; r.dataset.kind = s.kind; r.tabIndex = -1;
    const t = document.createElement('div'); t.className = 'gm-txt'; t.innerHTML = '<b></b><small></small>'; t.querySelector('b').textContent = s.title; t.querySelector('small').textContent = s.desc;
    const c = document.createElement('div'); c.className = 'gm-ctl'; c.append(...ctlNodes); r.append(t, c);
    return r;
  };
  const place = (s, r) => {
    const box = groupEl(s.tab, s.group), order = SPEC.filter(x => x.tab === s.tab && x.group === s.group).map(x => x.id);
    const i = order.indexOf(s.id), next = [...box.children].find(el => order.indexOf(el.dataset.id) > i);
    box.insertBefore(r, next || null); rowFor.set(s.id, r);
  };
  const statusOf = s => { const e = s.status && $(s.status); if (!e) return; e.classList.add('gm-st'); e.style.cssText = ''; rowFor.get(s.id)?.querySelector('.gm-txt small')?.append(e); };
  const fill = r => { const i = r.querySelector('input[type=range]'); if (!i) return; const p = (i.value - i.min) / ((i.max - i.min) || 1) * 100; i.style.setProperty('--p', p + '%'); const v = r.querySelector('.gm-val'); if (v) v.textContent = i.id === 'tod' ? todLabel(+i.value) : (i.id==='spaceSensitivity'?i.value:Math.round(p)) + '%'; };
  const todLabel = v => { const h = 12 * v; return v <= 0.001 ? 'Night' : `${Math.floor(h) % 12 || 12}:${String(Math.round((h % 1) * 60) % 60).padStart(2, '0')}${h < 12 ? ' am' : ' pm'}`; };

  function adopt(s) {
    if (rowFor.has(s.id)) return;
    const el = $(s.id); if (!el) return;
    if (s.kind === 'toggle') { place(s, mkRow(s, [el], true)); el.setAttribute('aria-label', s.title); }
    else if (s.kind === 'range') {
      const v = document.createElement('span'); v.className = 'gm-val'; const r = mkRow(s, [el, v]); place(s, r);
      el.addEventListener('input', () => fill(r)); fill(r);
    } else if (s.kind === 'select') {
      const a = document.createElement('button'), b = document.createElement('button'); a.type = b.type = 'button'; a.className = b.className = 'gm-step'; a.textContent = '‹'; b.textContent = '›';
      a.setAttribute('aria-label', 'Previous ' + s.title); b.setAttribute('aria-label', 'Next ' + s.title); a.tabIndex = b.tabIndex = -1;
      const nodes = [a, el, b];
      if (s.commit) { const ap = document.createElement('button'); ap.type = 'button'; ap.className = 'gm-act gm-apply'; ap.textContent = 'Apply'; ap.onclick = e => { e.preventDefault(); commit(s); }; nodes.push(ap); }
      const r = mkRow(s, nodes); place(s, r);
      if (s.commit) {
        const meta = document.createElement('div'); meta.className = 'gm-quality-meta';
        meta.innerHTML = '<span class="gm-quality-live"></span><span class="gm-quality-help" id="gmQualityHint" role="status"></span>';
        r.querySelector('.gm-txt').append(meta); el.setAttribute('aria-describedby', 'gmQualityHint');
        // The original native select is retained. Changing it is a draft until
        // the same Apply path used by arrows/key/gamepad commits the change.
        el.addEventListener('change', e => {
          if (!isOpen || applying.has(el)) return;
          e.stopImmediatePropagation(); paintQuality(s);
        }, true);
        paintQuality(s);
      }
      a.onclick = e => { e.preventDefault(); step(s, -1); }; b.onclick = e => { e.preventDefault(); step(s, 1); };
    } else if (s.kind === 'action') { if (!el.getAttribute('aria-label')) el.setAttribute('aria-label', el.textContent.trim()); if (s.label) el.textContent = s.label; place(s, mkRow(s, [el])); el.addEventListener('click', () => close({ instant: true, keepWorld: false }), true); }
    statusOf(s);
  }
  // Audio status is a view of the existing controls, never a second mixer.
  function paintAudio(s) {
    const real=$(s.id),r=rowFor.get(s.id); if(!real||!r)return;
    const state=r.querySelector('.gm-audio-state'),note=r.querySelector('.gm-audio-note');if(!state||!note)return;
    if(s.id==='audio'){
      const on=s.state(),status=real.dataset.soundStatus||(on?'on':'off'),cb=$('gm_audio');
      r.dataset.audioState=status; if(cb){cb.checked=on;cb.setAttribute('aria-busy',String(status==='starting'))}
      state.textContent=status==='starting'?'Starting…':on?'On':'Off · muted';
      note.textContent=status==='unavailable'?'Could not start. Tap to try again.':status==='starting'?'Tap again to cancel.':status==='awaiting'?'Saved on · awaiting interaction.':on?'City ambience enabled.':'City ambience is silent.';
    }else{
      const player=window.__cityMusic,on=typeof player?.playing==='function'?!!player.playing():real.classList.contains('on');r.dataset.audioState=on?'on':'off';
      state.textContent=on?'Playing':'Not playing';note.textContent='Music has its own playback controls.';
    }
  }
  function decorateAudio(s,r,control) {
    if(s.tab!=='audio')return;
    const icon=s.id==='audio'?'M4 9v6h4l5 4V5L8 9zM17 8a6 6 0 010 8':'M9 18V5l11-2v13M9 18a3 3 0 11-6 0 3 3 0 016 0M20 16a3 3 0 11-6 0 3 3 0 016 0';
    r.querySelector('.gm-txt b').insertAdjacentHTML('afterbegin',svg(icon));
    const status=document.createElement('span');status.className='gm-audio-state';status.id='gmAudioState-'+s.id;status.setAttribute('role','status');
    const note=document.createElement('small');note.className='gm-audio-note';note.id='gmAudioNote-'+s.id;
    r.querySelector('.gm-txt').append(status,note);
    control.setAttribute('aria-describedby',status.id+' '+note.id);
    const real=$(s.id);if(real)new MutationObserver(()=>paintAudio(s)).observe(real,{attributes:true,attributeFilter:['aria-pressed','data-sound-status','class']});
    paintAudio(s);
  }
  // proxies: the real button stays where it is; this row clicks it
  function proxy(s) {
    if (rowFor.has(s.id)) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'gm-act'; b.tabIndex = -1; b.dataset.proxy = s.id;
    if (s.kind === 'proxyToggle') {
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.id = 'gm_' + s.id; cb.setAttribute('aria-label', s.title); cb.checked = s.state();
      cb.onchange = () => { if (s.state() !== cb.checked) $(s.id)?.click(); setTimeout(() => { cb.checked = s.state(); if(s.tab==='audio')paintAudio(s); }, 50); };
      const r=mkRow(s,[cb],true);place(s,r);decorateAudio(s,r,cb);return;
    }
    b.textContent = s.label || 'Open'; b.onclick = () => { const t = $(s.id); if (!t) return; close({ instant: true }); setTimeout(() => t.click(), 30); };
    const r=mkRow(s,[b]);place(s,r);decorateAudio(s,r,b);
  }
  // unknown rows other modules add to #secSettings: adopt the whole row into Game > More
  function adoptRaw(row) {
    if (row.tagName === 'SUMMARY' || row.dataset.gmSkip) return;
    const known = [...row.querySelectorAll('[id]')].filter(e => byId[e.id]);
    if (known.length) { row.dataset.gmSkip = '1'; return; }
    if (!row.querySelector('input,select,button,a')) return;
    row.dataset.gmSkip = '1'; row.classList.add('gm-row', 'gm-raw'); row.tabIndex = -1; row.dataset.kind = 'raw';
    groupEl('game', 'More').append(row);
  }
  const scan = () => {
    if (LITE) { hideEmptyTabs(); return; }
    for (const s of SPEC) { if (s.kind.startsWith('proxy')) { if ($(s.id)) proxy(s); } else adopt(s); }
    for (const row of [...sec.children]) adoptRaw(row);
    for (const [, box] of groups) { const h = box.previousElementSibling; if (h) h.hidden = !box.children.length; }
    syncSec(); hideEmptyTabs();
  };
  const hideEmptyTabs = () => { for (const box of root.querySelectorAll('.gm-gbox')) { const h = box.previousElementSibling; if (h) h.hidden = !box.children.length; } for (const [k] of TABS) { const t = root.querySelector('#gmTab-' + k); if (t) t.hidden = !pane(k).querySelector('.gm-row'); } };
  const syncSec = () => sec.classList.add('gm-adopted');
  // Controls tab: key reference; Help tab: the city legend
  { const box = groupEl('controls', 'Keys');
    for (const [k, d] of KEYS) { const r = document.createElement('div'); r.className = 'gm-row info'; r.dataset.kind = 'info'; r.innerHTML = '<div class="gm-txt"><b></b></div><div class="gm-ctl"><kbd></kbd></div>'; r.querySelector('b').textContent = d; r.querySelector('kbd').textContent = k; box.append(r); }
    if (LITE) {
      const home = new URL('../', import.meta.url).href, a = document.createElement('a'); a.href = home; a.className = 'gm-act'; a.textContent = 'Go'; a.style.cssText = 'display:inline-flex;align-items:center;text-decoration:none';
      groupEl('game', 'Travel').append(mkRow({ id: 'gmHome', title: 'Back to Burn City', desc: 'Leave this game and return to the city.', kind: 'link' }, [a]));
      const kb = groupEl('controls', 'Keys'); kb.textContent = '';
      for (const [k, d] of [['Esc · ⚙', 'Settings (when the game is not using Esc)'], ['Gamepad Start', 'Open or close Settings'], ['Game controls', 'Shown on screen by each game']]) { const r = document.createElement('div'); r.className = 'gm-row info'; r.dataset.kind = 'info'; r.innerHTML = '<div class="gm-txt"><b></b></div><div class="gm-ctl"><kbd></kbd></div>'; r.querySelector('b').textContent = d; r.querySelector('kbd').textContent = k; kb.append(r); }
    }
    const lg = document.querySelector('#secLegend .legend');
    if (lg) { const g = groupEl('help', 'Legend'), c = document.createElement('div'); c.className = 'gm-legend'; c.innerHTML = lg.innerHTML; g.append(c); }
    const cr = groupEl('help', 'About'), a = document.createElement('a'); a.href = new URL('../city-credits.html', import.meta.url).href; a.className = 'gm-act'; a.textContent = 'Credits'; a.style.cssText = 'display:inline-flex;align-items:center;text-decoration:none';
    cr.append(mkRow({ id: 'gmCredits', title: 'Credits & licences', desc: 'Models, music, icons and data sources.', kind: 'link' }, [a]));
  }
  let captureSpace=null;
  const spaceKeyButtons=new Map();
  let spaceStatus=null, syncSpace=()=>{};
  function clearSpaceCapture(note=''){
    if(captureSpace)spaceKeyButtons.get(captureSpace)?.setAttribute('aria-pressed','false');
    captureSpace=null;if(spaceStatus)spaceStatus.textContent=note;
    syncSpace();
  }
  function handleSpaceCapture(e){
    if(!captureSpace)return false;
    if(e.key==='Tab'){clearSpaceCapture();return false;}
    e.preventDefault();e.stopImmediatePropagation();
    if(e.key==='Escape'||e.key==='Backspace'){clearSpaceCapture('Key change canceled.');return true;}
    if(e.repeat)return true;
    if(e.altKey||e.ctrlKey||e.metaKey){spaceStatus.textContent='Use a single key without Ctrl, Alt or Command.';return true;}
    const action=captureSpace,r=bindSpaceKey(action,e.code);
    if(!r.ok){spaceStatus.textContent=r.conflict?'That key is already used by '+SPACE_ACTIONS[r.conflict].label+'.':'That key is reserved. Try a letter, number, arrow, Shift or Space.';return true;}
    clearSpaceCapture(SPACE_ACTIONS[action].label+' now uses '+keyNames(action)+'.');
    return true;
  }
  if(!LITE){
    const controls=groupEl('space','Flight controls'),binds=groupEl('space','Keyboard bindings');
    const title=(id,label,help,kind)=>({id,title:label,desc:help,kind});
    const toggle=(id,label,help,field)=>{
      const e=document.createElement('input');e.id=id;e.type='checkbox';e.setAttribute('aria-label',label);
      e.addEventListener('change',()=>changeSpaceSettings({[field]:e.checked}));
      controls.append(mkRow(title(id,label,help,'toggle'),[e],true));return e;
    };
    const sense=document.createElement('input');sense.type='range';sense.id='spaceSensitivity';sense.min='50';sense.max='150';sense.step='5';
    sense.setAttribute('aria-label','Space steering sensitivity');
    const readout=document.createElement('span');readout.className='gm-val';
    const senseRow=mkRow(title(sense.id,'Steering sensitivity','Changes mouse and touch-stick response. Keyboard steering is unchanged.','range'),[sense,readout]);
    sense.addEventListener('input',()=>changeSpaceSettings({sensitivity:+sense.value}));controls.append(senseRow);
    const invert=toggle('spaceInvert','Invert pitch','Reverse vertical mouse and touch-stick steering.','invert');
    const assist=toggle('spaceAssist','Steering aim assist','Nudge your ship toward a target while holding fire.','assist');
    spaceStatus=document.createElement('div');spaceStatus.className='gm-space-status';spaceStatus.setAttribute('role','status');spaceStatus.setAttribute('aria-live','polite');
    binds.append(spaceStatus);
    for(const [id,action] of Object.entries(SPACE_ACTIONS)){
      const button=document.createElement('button');button.type='button';button.className='gm-act';button.dataset.spaceBind=id;button.setAttribute('aria-pressed','false');
      button.addEventListener('click',()=>{
        clearSpaceCapture();
        captureSpace=id;button.setAttribute('aria-pressed','true');button.focus({preventScroll:true});
        button.closest('.gm-row').querySelector('.gm-txt').append(spaceStatus);
        spaceStatus.textContent='Press a key for '+action.label+'. Esc cancels.';syncSpace();
      });
      spaceKeyButtons.set(id,button);
      const help=id==='approach'?'Docking only. May reuse a flight-combat key.':'Rebind; Reset restores the default keys.';
      binds.append(mkRow(title('spaceBind-'+id,action.label,help,'action'),[button]));
    }
    syncSpace=()=>{
      const s=spaceSettings();
      sense.value=String(s.sensitivity);sense.setAttribute('aria-valuetext',s.sensitivity+'%');fill(senseRow);
      invert.checked=s.invert;assist.checked=s.assist;
      for(const [id,b] of spaceKeyButtons){
        const k=keyNames(id,s);
        b.textContent=captureSpace===id?'Press a key…':k;
        b.setAttribute('aria-label','Change '+SPACE_ACTIONS[id].label+' ('+k+')');
      }
    };
    syncSpace();addEventListener(SPACE_SETTINGS_EVENT,syncSpace);
  }
  scan();
  if (!LITE) {
    new MutationObserver(() => scan()).observe(sec, { childList: true, subtree: false });
    // toolbar buttons appear late (extras.js, wallet-chip, retain): re-scan a few times
    let tries = 0; const late = setInterval(() => { scan(); if (++tries > 20) clearInterval(late); }, 1500);
    sec.open = false;
  }

  // ---- the global entry: one small gear that stays on screen in every mode and slides to a free edge spot
  const gear = document.createElement('button'); gear.type = 'button'; gear.id = 'bcMenuGear'; gear.setAttribute('aria-label', 'Settings'); gear.title = 'Settings (Esc · Start)';
  gear.innerHTML = svg('M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 01-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 010-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 014 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 010 4h-.1a1.7 1.7 0 00-1.5 1z');
  gear.addEventListener('click', e => { e.stopPropagation(); try{open()}finally{finishGearPress(!gear.hidden)} });
  for (const ev of ['pointerdown', 'touchstart', 'mousedown']) gear.addEventListener(ev, e => e.stopPropagation(), { passive: true });   // never steer the camera / fire
  const gearPress=createGearPressLatch();let pressTimer=0,pressTransition='';
  function beginGearPress(id){
    if(gear.hidden||gear.classList.contains('gm-tucked')||!gearPress.begin(id))return;
    // The 150ms CSS slide may already have a pending destination. Freeze
    // the actual computed transform, not gearAt's intended future spot.
    const painted=getComputedStyle(gear).transform;
    pressTransition=gear.style.transition;gear.style.transition='none';gear.style.transform=painted;
    void gear.offsetWidth;
    // Recover from a lost release event, without an indefinitely pinned HUD.
    clearTimeout(pressTimer);pressTimer=setTimeout(()=>finishGearPress(true),10000);
  }
  function endGearPress(id){
    if(!gearPress.up(id))return;
    clearTimeout(pressTimer);
    // Touch browsers can deliver click after pointerup/touchend/capture loss.
    // No-click drag/long press must eventually allow normal placement again.
    pressTimer=setTimeout(()=>finishGearPress(true),650);
  }
  function finishGearPress(reposition=true){
    if(!gearPress.release())return;
    clearTimeout(pressTimer);pressTimer=0;
    if(reposition&&!gear.hidden)placeGear(true);
    // Commit the safe position while transitions are still disabled so a
    // newly appearing action control is not crossed after cancellation.
    void gear.offsetWidth;gear.style.transition=pressTransition;pressTransition='';
  }
  gear.addEventListener('pointerdown',e=>{if(e.isTrusted&&e.isPrimary!==false&&e.button===0)beginGearPress(e.pointerId)},{passive:true});
  addEventListener('pointerup',e=>{if(e.isTrusted)endGearPress(e.pointerId)},{capture:true,passive:true});
  addEventListener('pointercancel',e=>{if(e.isTrusted&&gearPress.matches(e.pointerId))finishGearPress(true)},{capture:true,passive:true});
  gear.addEventListener('lostpointercapture',e=>{if(gearPress.matches(e.pointerId)&&!gearPress.awaiting)finishGearPress(true)},{passive:true});
  if(!('PointerEvent' in window)){
    gear.addEventListener('touchstart',e=>{if(e.isTrusted&&e.touches.length===1)beginGearPress('touch:'+e.changedTouches[0].identifier)},{passive:true});
    addEventListener('touchend',e=>{for(const t of e.changedTouches)endGearPress('touch:'+t.identifier)},{capture:true,passive:true});
    addEventListener('touchcancel',e=>{for(const t of e.changedTouches)if(gearPress.matches('touch:'+t.identifier))finishGearPress(true)},{capture:true,passive:true});
    gear.addEventListener('mousedown',e=>{if(e.isTrusted&&e.button===0)beginGearPress('mouse')},{passive:true});
    addEventListener('mouseup',e=>{if(e.isTrusted)endGearPress('mouse')},{capture:true,passive:true});
  }
  // A cancelled native gesture may produce a click outside the gear. Let
  // that event target remain untouched, then release the placement latch.
  addEventListener('click',e=>{if(e.isTrusted&&gearPress.awaiting&&!gear.contains(e.target)&&(gearPress.matches(e.pointerId)||!('PointerEvent' in window)))finishGearPress(true)},{capture:true,passive:true});
  for(const name of ['blur','pagehide'])addEventListener(name,()=>finishGearPress(true));
  document.addEventListener('visibilitychange',()=>{if(document.hidden)finishGearPress(true)});
  host.append(gear);
  const sa = document.createElement('div'); sa.style.cssText = 'position:fixed;inset:0;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);pointer-events:none;visibility:hidden;z-index:-1'; document.body.append(sa);
  // candidate spots: the left/right edges between the corner HUD and the thumb controls, then the top/bottom middles
  const SPOTS = [['l', .5], ['r', .5], ['l', .42], ['r', .42], ['l', .58], ['r', .58], ['l', .34], ['r', .34], ['l', .66], ['r', .66], ['t', .3], ['t', .7], ['l', .26], ['r', .26], ['l', .74], ['r', .74]];
  const rectFor = ([side, f, yy]) => {
    const cs = getComputedStyle(sa), L = parseFloat(cs.paddingLeft) || 0, Rr = parseFloat(cs.paddingRight) || 0, T = parseFloat(cs.paddingTop) || 0, B = parseFloat(cs.paddingBottom) || 0, m = 6, w = 44;
    if (side === 'xy') return { x: Math.round(f === 0 ? L + 6 : f < 0 ? innerWidth - Rr - 50 : f), y: Math.round(Math.max(T + 6, Math.min(innerHeight - B - 50, innerHeight * yy))) };
    if (side === 't') return { x: Math.round(L + (innerWidth - L - Rr) * f - w / 2), y: Math.round(T + innerHeight * .2) };
    const y = Math.round(T + (innerHeight - T - B) * f - w / 2);
    return { x: side === 'l' ? L + m : innerWidth - Rr - m - w, y };
  };
  const ignorable = e => {
    if (!e || e === gear || e === document.body || e === document.documentElement || e.tagName === 'CANVAS' || root.contains(e)) return true;
    if (e.closest?.('#labels,#tip,#bcGameMenu,.sr-m')) return true;   // world-tracking labels (towers, space destinations) move with the camera
    const r = e.getBoundingClientRect(); return r.width * r.height > innerWidth * innerHeight * .5;   // full-screen layers (HUD roots, overlays' clear parts)
  };
  // HUD that may be pointer-events:none (invisible to elementsFromPoint) is checked by its box: the thumb stick, hint lanes, toasts…
  const AVOID = '#joy,#tbtns,#touch>*,#minimap,#hud,#btns,#status,#gearBar,#gearBar>*,#aegisNews,#banner,#prompt,#vHint,#recap,#cityChat,#rChip,#moreBtn,#bcWalletChip,#keysBtn,#help,#bcNotifyLane .toast,#vExit,.bc-wanted-panel,.bc-wanted-panel button,#bcSw .vit,#bcSw .feed,[data-gm-avoid]';   // #bcSw is pointer-events:none, so elementsFromPoint never sees its hull/credits corner
  const boxHit = p => { for (const e of document.querySelectorAll(AVOID)) { if (e === gear || root.contains(e)) continue; const r = e.getBoundingClientRect(); if (r.width < 3 || r.height < 3 || r.width * r.height > innerWidth * innerHeight * .5) continue;
    if (r.right > p.x - 2 && r.left < p.x + 46 && r.bottom > p.y - 2 && r.top < p.y + 46) { const cs = getComputedStyle(e); if (cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > .05) return e; } } return null; };
  // what an element actually draws: its box if it paints one (background, border, shadow, control, image), else only its text
  const paints = e => { if (/^(IMG|CANVAS|INPUT|SELECT|BUTTON|TEXTAREA|VIDEO|svg)$/i.test(e.tagName)) return true; const cs = getComputedStyle(e);
    return cs.backgroundImage !== 'none' || !/rgba\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor) || parseFloat(cs.borderTopWidth) + parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderBottomWidth) > 0 || cs.boxShadow !== 'none'; };
  const inkHit = (e, p) => { if (paints(e)) return true;
    for (const n of e.childNodes) if (n.nodeType === 3 && n.textContent.trim()) { const rg = document.createRange(); rg.selectNodeContents(n); for (const r of rg.getClientRects()) if (r.right > p.x && r.left < p.x + 44 && r.bottom > p.y && r.top < p.y + 44) return true; }
    return false; };
  const blocked = p => {
    const b = boxHit(p); if (b) return b;
    for (const fx of [1, 22, 43]) for (const fy of [1, 22, 43]) for (const e of document.elementsFromPoint(p.x + fx, p.y + fy)) { if (e === gear || gear.contains(e)) continue; if (!ignorable(e) && inkHit(e, p)) return e; }
    return null;
  };
  let gearAt = null, sweepWait = 0;
  const put = (sp, p, tag) => { gearAt = sp; gear.style.transform = `translate(${p.x}px,${p.y}px)`; gear.dataset.spot = tag; gear.classList.remove('gm-tucked'); };
  // a full-screen modal (the datapad, a terminal) is open: tuck the gear rather than sit on its map/canvas, which
  // elementsFromPoint treats as free space (canvases are ignorable)
  const modalOpen = () => { for (const e of document.querySelectorAll('[role=dialog]')) { if (root.contains(e) || e.hidden) continue; const r = e.getBoundingClientRect(); if (r.width * r.height > innerWidth * innerHeight * .5 && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden') return true; } return false; };
  function placeGear(force) {
    if (gear.hidden||gearPress.active) return;
    if (modalOpen()) { gear.classList.add('gm-tucked'); gear.dataset.spot = 'tucked'; return; }
    const cur = gearAt && rectFor(gearAt);
    if (!force && cur && !blocked(cur)) { gear.style.transform = `translate(${cur.x}px,${cur.y}px)`; gear.classList.remove('gm-tucked'); return; }
    for (const sp of SPOTS) { const p = rectFor(sp); if (!blocked(p)) { put(sp, p, sp.join('')); return; } }
    // crowded screen (landscape phones in Explore): sweep both edges, then the top and bottom bands, in 6 px steps
    if (!force&&performance.now() < sweepWait) return; sweepWait = performance.now() + 3000;   // a fruitless sweep waits 3 s before the next
    const H = innerHeight, Wd = innerWidth;
    for (const side of ['l', 'r']) for (let y = 8; y < H - 52; y += 6) { const sp = [side, (y + 22) / H], p = rectFor(sp); if (!blocked(p)) { put(sp, p, 'sweep-' + side); return; } }
    for (const sp of [['xy', 0, 0], ['xy', -1, 0], ['xy', 0, 1], ['xy', -1, 1]]) { const p = rectFor(sp); if (!blocked(p)) { put(sp, p, 'corner'); return; } }   // lobby pages: content fills the edges, corners stay free
    for (const yy of [.02, .9]) for (let x = 60; x < Wd - 104; x += 6) { const sp = ['xy', x, yy], p = rectFor(sp); if (!blocked(p)) { put(sp, p, 'sweep-band'); return; } }
    // nothing free (a full-screen panel such as the datapad is open): tuck the gear away rather than sit on it; Esc/Start still open Settings
    if (gearAt) { gear.classList.add('gm-tucked'); gear.dataset.spot = 'tucked'; }
    if (!gearAt) { gearAt = SPOTS[0]; const p = rectFor(gearAt); gear.style.transform = `translate(${p.x}px,${p.y}px)`; gear.dataset.spot = 'fallback'; }
  }
  placeGear(true); setInterval(() => placeGear(false), 400); addEventListener('resize', () => setTimeout(() => placeGear(true), 120));

  // ---- state + navigation
  let tab = 'game', sel = 0, isOpen = false, opener = null, paused = false, hideT = 0;
  const tabs = [...root.querySelectorAll('.gm-tab')];
  const rows = () => [...pane(tab).querySelectorAll('.gm-row')].filter(r => !r.closest('[hidden]') && (tab !== 'destinations' || r.getClientRects().length));
  const setTab = (k, focusTab) => {
    if(!tabs.some(t=>t.dataset.tab===k&&!t.hidden))return false;
    clearSpaceCapture();
    tab = k; sel = 0;
    root.querySelector('[data-gm-activate]').textContent = k === 'destinations' ? 'Open' : 'Toggle';
    for (const t of tabs) { const on = t.dataset.tab === k; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; }
    for (const p of root.querySelectorAll('.gm-pane')) p.hidden = p.dataset.tab !== k;
    root.querySelector('.gm-body').scrollTop = 0; disarm();
    resetBtn.hidden = k!=='space' && !SPEC.some(s => s.tab === k && rowFor.has(s.id) && /^(toggle|range|select|proxyToggle)$/.test(s.kind));
    const tb = tabs.find(t => t.dataset.tab === k); tb?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    if (isOpen && k === 'destinations') pane(k).dispatchEvent(new Event('bc:destinations-visible'));
    else document.dispatchEvent(new Event('bc:destinations-hidden'));
    if (focusTab) tb?.focus({ preventScroll: true }); else mark(true);
  };
  const mark = (focus) => {
    const rs = rows(); sel = Math.max(0, Math.min(sel, rs.length - 1));
    root.querySelectorAll('.gm-row.sel').forEach(r => r.classList.remove('sel'));
    const r = rs[sel]; if (!r) return; r.classList.add('sel');
    if (focus) { r.focus({ preventScroll: true }); r.scrollIntoView({ block: 'nearest' }); }
  };
  const ctrl = r => r && (r.matches('button,a') ? r : r.querySelector('select,input,button,a'));
  function step(s, d) {
    const el = $(s.id); if (!el) return; const n = el.options.length; if (!n) return;
    el.selectedIndex = (el.selectedIndex + d + n) % n;
    if (s.commit) { paintQuality(s); return; }
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function commit(s) { const el = $(s.id); if (!el) return; s.applied = el.value; paintQuality(s); applying.add(el); try { el.dispatchEvent(new Event('change', { bubbles: true })); } finally { applying.delete(el); } }
  function nudge(r, d) {
    const k = r.dataset.kind, c = ctrl(r); if (!c) return;
    if (k === 'select') step(byId[r.dataset.id], d);
    else if (k === 'range') { const st = (+c.max - +c.min) / 20; c.value = Math.max(+c.min, Math.min(+c.max, +c.value + d * st)); c.dispatchEvent(new Event('input', { bubbles: true })); c.dispatchEvent(new Event('change', { bubbles: true })); fill(r); }
    else if (k === 'toggle' || k === 'proxyToggle') {
      if(r.dataset.id==='audio'&&$('audio')?.dataset.soundStatus==='starting'){if(d<0)$('audio').click();return;}
      const want = d > 0; if (c.checked !== want) c.click();
    }
  }
  function activate(r) {
    const k = r.dataset.kind, c = ctrl(r); if (!c) return;
    if (k === 'select') { const s = byId[r.dataset.id]; if (s.commit && r.classList.contains('pending')) commit(s); else step(s, 1); }
    else if (k === 'range') nudge(r, +c.value >= +c.max ? -20 : 1);
    else c.click();
  }
  // ---- reset to defaults (per tab), two taps to confirm
  const resetBtn = root.querySelector('#gmReset'); let armT = 0;
  function disarm() { clearTimeout(armT); resetBtn.classList.remove('arm'); resetBtn.querySelector('span').textContent = 'Reset'; }
  function defaultOf(s, el) {
    if (s.def !== undefined) return typeof s.def === 'function' ? s.def() : s.def;
    if (el.type === 'checkbox') return el.defaultChecked;
    if (el.tagName === 'SELECT') { const o = [...el.options].find(o => o.defaultSelected) || el.options[0]; return o?.value; }
    return el.defaultValue;
  }
  function resetTab(k) {
    if(k==='space'&&!LITE){
      resetSpaceSettings();clearSpaceCapture('Space controls reset to defaults.');return [...Object.keys(SPACE_ACTIONS),'spaceSensitivity','spaceInvert','spaceAssist'];
    }
    const list = SPEC.filter(s => s.tab === k && (s.kind === 'toggle' || s.kind === 'range' || s.kind === 'select' || s.kind === 'proxyToggle'));
    list.sort((a, b) => (a.commit ? 1 : 0) - (b.commit ? 1 : 0));   // a reloading select (quality) goes last
    const changed = [];
    for (const s of list) {
      if (s.kind === 'proxyToggle') { const want = s.def; if (s.state() !== want || (s.id==='audio'&&$('audio')?.dataset.soundStatus==='starting')) { $(s.id)?.click(); changed.push(s.id); const cb = $('gm_' + s.id); if (cb) setTimeout(() => {cb.checked = s.state();if(s.tab==='audio')paintAudio(s);}, 50); } continue; }
      const el = $(s.id); if (!el) continue; const d = defaultOf(s, el);
      if (el.type === 'checkbox') { if (el.checked !== !!d) { el.checked = !!d; el.dispatchEvent(new Event('change', { bubbles: true })); changed.push(s.id); } }
      else if (s.commit) {
        const needCommit = String(s.applied ?? el.value) !== String(d);
        el.value = d;
        if (needCommit) { commit(s); changed.push(s.id); } else paintQuality(s);
      }
      else if (String(el.value) !== String(d)) {
        el.value = d; if (el.type === 'range') { el.dispatchEvent(new Event('input', { bubbles: true })); fill(rowFor.get(s.id)); }
        el.dispatchEvent(new Event('change', { bubbles: true })); changed.push(s.id);
      }
    }
    window.__bcToast?.(changed.length ? `${TABS.find(t => t[0] === k)[1]} reset to defaults` : 'Already on defaults', '#ffc54d', { key: 'gmreset', kind: 'hint', ttl: 2200 });
    return changed;
  }
  resetBtn.onclick = () => { if (!resetBtn.classList.contains('arm')) { resetBtn.classList.add('arm'); resetBtn.querySelector('span').textContent = 'Confirm'; armT = setTimeout(disarm, 3500); return; } disarm(); resetTab(tab); };

  // ---- open / close
  const hook = () => { if (isOpen && paused && !window.__cityPaused) window.__cityPaused = true; };
  // pushed at open time so it runs after the Wilds safety net (which clears __cityPaused every frame); removed on close
  const holdPause = on => { const L = (window.__preRender = window.__preRender || []), i = L.indexOf(hook); if (i >= 0) L.splice(i, 1); if (on) L.push(hook); };
  function open(opts = {}) {
    if (CLASSIC) return false;
    scan();
    const branding = root.querySelector('#gmTitle small');
    branding.textContent = (window.__chainCity?.label || 'BURN CITY').toUpperCase() + ' · TERMINAL';
    const spaced=!LITE&&/^(?:space|pilot|dock)$/.test(window.__citySpace?.state?.()?.stage||'');
    if (!isOpen) {
      window.__flightRelease?.();
      opener = document.activeElement; isOpen = true; clearTimeout(hideT);
      for (const s of SPEC) if (s.commit) { const el = $(s.id); if (el) { s.applied = el.value; paintQuality(s); } }
      for (const s of SPEC) {if (s.kind === 'proxyToggle') { const cb = $('gm_' + s.id); if (cb) cb.checked = s.state(); }if(s.tab==='audio')paintAudio(s);}
      root.querySelectorAll('.gm-row').forEach(r => r.querySelector('input[type=range]') && fill(r));
      if (document.pointerLockElement) document.exitPointerLock?.();
      paused = !LITE && !window.__cityPaused; if (paused) { window.__cityPaused = true; holdPause(true); }
      document.body.classList.add('gm-open'); gear.hidden = true; finishGearPress(false);
      root.classList.add('on');
      dispatchEvent(new CustomEvent('bc:navigation-open', { detail: { id: 'settings' } }));
      requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('vis')));
    }
    setTab(opts.tab || (spaced?'space':tab));
    if (opts.focus) { const i = rows().findIndex(r => r.dataset.id === opts.focus); if (i >= 0) { sel = i; mark(true); } }
    return true;
  }
  function close(opts = {}) {
    if (!isOpen) return false; isOpen = false; disarm();clearSpaceCapture();
    document.dispatchEvent(new Event('bc:destinations-hidden'));
    const sq = SPEC.find(s => s.commit && rowFor.get(s.id)?.classList.contains('pending'));
    if (sq) { const el = $(sq.id); if (el && sq.applied != null) el.value = sq.applied; paintQuality(sq); }   // un-applied quality pick is dropped
    holdPause(false); if (paused && window.__cityPaused) window.__cityPaused = false; paused = false;
    document.body.classList.remove('gm-open'); root.classList.remove('vis'); gear.hidden = false; placeGear(true);
    const done = () => { if (!isOpen) root.classList.remove('on'); };
    if (opts.instant) done(); else hideT = setTimeout(done, 230);
    if (!opts.instant && opener && opener.isConnected && opener !== document.body) try { opener.focus({ preventScroll: true }); } catch { }
    return true;
  }
  root.querySelector('#gmClose').onclick = () => close();
  root.addEventListener('pointerdown', e => { if (e.target === root) close(); });
  for (const t of tabs) t.addEventListener('click', () => setTab(t.dataset.tab));
  root.addEventListener('pointermove', e => { const r = e.target.closest?.('.gm-row'); if (!r || r.classList.contains('sel') || e.pointerType !== 'mouse') return; const i = rows().indexOf(r); if (i >= 0) { sel = i; mark(false); } });
  root.addEventListener('focusin', e => {
    const row=e.target.closest?.('[data-kind=destination],#gmPane-graphics .gm-row');
    if (!row) return;
    const i=rows().indexOf(row);
    if (i>=0 && i!==sel) { sel=i; mark(false); }
  });
  root.addEventListener('click', e => { const r = e.target.closest?.('.gm-row'); if (!r) return; const i = rows().indexOf(r); if (i >= 0) { sel = i; mark(false); }
    if (r.dataset.kind === 'action' || r.dataset.kind === 'proxy') { if (!e.target.closest('button,a')) ctrl(r)?.click(); } });
  // wheel/touch scroll stays inside the panel
  root.addEventListener('wheel', e => { if (!e.target.closest('.gm-body,.gm-tabs')) e.preventDefault(); }, { passive: false });

  // ---- keys (capture on window: nothing behind the menu sees them while it is open)
  const typing = () => { const a = document.activeElement; return a && (/INPUT|TEXTAREA/.test(a.tagName) && !/checkbox|range/.test(a.type) || a.isContentEditable); };
  const nothingCovering = () => {
    const c = window.__city?.R?.domElement; if (!c) return false;
    if (document.querySelector('#vMenu.on,#loader:not(.done)')) return false;
    const pts = [[.5, .5], [.3, .4], [.7, .6]];
    return pts.every(([x, y]) => { const e = document.elementFromPoint(innerWidth * x, innerHeight * y); return !e || e === c || e === document.body || e.id === 'labels' || e.closest?.('#labels'); });
  };
  // a game page: Esc opens Settings only when the game shows nothing in the middle of the screen (its own pause/menus win)
  const liteClear = () => [[.5, .5], [.35, .45], [.65, .55]].every(([x, y]) => { const e = document.elementFromPoint(innerWidth * x, innerHeight * y); return !e || e.tagName === 'CANVAS' || e === document.body || e === document.documentElement; });
  let escOk = false;
  addEventListener('keydown', e => {
    if (!isOpen) {
      if (e.key === 'Escape' && !typing()) escOk = LITE ? !document.pointerLockElement && liteClear() : window.__city?.getMode?.() === 'orbit' && nothingCovering();
      return;
    }
    if(handleSpaceCapture(e))return;
    if (e.key === 'Tab') { // keep focus inside the dialog
      const f = [...root.querySelectorAll('button,select,input,a,[tabindex="0"]')].filter(x => x.offsetParent); if (!f.length) return;
      const i = f.indexOf(document.activeElement); if (e.shiftKey && i <= 0 || !e.shiftKey && i === f.length - 1 || i < 0) { e.preventDefault(); (e.shiftKey ? f[f.length - 1] : f[0]).focus(); }
      e.stopPropagation(); return;
    }
    const k = e.key, inTabs = !!document.activeElement?.closest?.('.gm-tabs'), rs = rows(), r = rs[sel];
    let used = true;
    if (k === 'Escape' || k === 'Backspace' && !typing()) close();
    else if (k === 'ArrowDown') { if (inTabs) mark(true); else { sel = Math.min(rs.length - 1, sel + 1); mark(true); } }
    else if (k === 'ArrowUp') { if (!inTabs) { if (sel === 0) tabs.find(t => t.dataset.tab === tab)?.focus(); else { sel--; mark(true); } } }
    else if (k === 'ArrowLeft' || k === 'ArrowRight') { const d = k === 'ArrowLeft' ? -1 : 1; if (inTabs) cycleTab(d, true); else if (r) nudge(r, d); }
    else if (k === 'Enter' || k === ' ') { if (inTabs) mark(true); else if (r) activate(r); }
    else if (/^[qe\[\]]$/i.test(k) || k === 'PageUp' || k === 'PageDown') cycleTab(/^[q\[]$/i.test(k) || k === 'PageUp' ? -1 : 1);
    else if (k === 'Home') { sel = 0; mark(true); } else if (k === 'End') { sel = rs.length - 1; mark(true); }
    else used = !/^F\d+$/.test(k) && !(e.ctrlKey || e.metaKey);
    if (used) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  addEventListener('keydown', e => {   // bubble phase: Esc in Orbit with nothing else open opens Settings
    if (isOpen || e.key !== 'Escape' || !escOk) return; escOk = false;
    if (e.defaultPrevented || !LITE && window.__city?.getMode?.() !== 'orbit') return; open();
  });
  const cycleTab = (d, focusTab) => { const shown=tabs.filter(t=>!t.hidden),i=shown.findIndex(t=>t.dataset.tab===tab); if(shown.length)setTab(shown[(i+d+shown.length)%shown.length].dataset.tab,focusTab); };

  // ---- entry points: HUD summary, ⋯ > Settings, weather chip (capture, so their old handlers don't open the HUD drawer)
  document.addEventListener('click', e => {
    const t = e.target.closest?.('#secSettings>summary,#hzSettings,#wchip'); if (!t) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (t.id === 'hzSettings') { const m = $('more'); if (m?.classList.contains('open')) setTimeout(() => $('moreBtn')?.click(), 0); }
    open(t.id === 'wchip' ? { tab: 'game', focus: 'weather' } : {});
  }, true);
  // Explore/Fly pause menu gets a Settings button
  (function vm() {
    const mn = $('vMenu'); if (!mn) return setTimeout(vm, 800);
    if (mn.querySelector('[data-gm]')) return;
    const b = document.createElement('button'); b.type = 'button'; b.dataset.gm = '1'; b.textContent = '⚙ Settings';
    b.addEventListener('click', e => { e.stopPropagation(); mn.classList.remove('on'); open(); });
    const res = mn.querySelector('[data-v="resume"]'); (res?.parentElement || mn.firstElementChild || mn).insertBefore(b, res || null);
  })();

  // ---- gamepad (polled only while one is connected)
  let padRaf = 0, prev = [], rep = 0, axHold = 0;
  const poll = () => {
    padRaf = 0; const p = [...(navigator.getGamepads?.() || [])].find(Boolean); if (!p) return;
    const b = i => !!p.buttons[i]?.pressed, now = performance.now(), down = i => b(i) && !prev[i];
    if (down(9)) { isOpen ? close() : open(); }
    else if (isOpen) {
      if (down(1)) close();
      else if (down(0)) { const r = rows()[sel]; r && activate(r); }
      else if (down(4) || down(5)) cycleTab(down(4) ? -1 : 1);
      const ay = p.axes[1] || 0, ax = p.axes[0] || 0, dir = b(12) || ay < -.6 ? 'u' : b(13) || ay > .6 ? 'd' : b(14) || ax < -.6 ? 'l' : b(15) || ax > .6 ? 'r' : '';
      if (dir && (dir !== axHold || now > rep)) {
        rep = now + (dir === axHold ? 110 : 380); axHold = dir; const rs = rows();
        if (dir === 'u') { sel = Math.max(0, sel - 1); mark(true); } else if (dir === 'd') { sel = Math.min(rs.length - 1, sel + 1); mark(true); }
        else { const r = rs[sel]; r && nudge(r, dir === 'l' ? -1 : 1); }
      } else if (!dir) axHold = '';
    }
    prev = p.buttons.map(x => x.pressed); padRaf = requestAnimationFrame(poll);
  };
  addEventListener('gamepadconnected', () => { if (!padRaf) padRaf = requestAnimationFrame(poll); });
  if ([...(navigator.getGamepads?.() || [])].some(Boolean)) padRaf = requestAnimationFrame(poll);

  function mountDestinations(directory) {
    if (LITE || !directory) return false;
    const dest = pane('destinations');
    if (dest.childElementCount) return false;
    dest.append(directory);
    hideEmptyTabs();
    return true;
  }
  window.__bcMenu = { open, close, mountDestinations, repositionGear: () => placeGear(true), isOpen: () => isOpen, tab: () => tab, setTab, sel: () => rows()[sel]?.dataset.id, reset: resetTab, rows: () => rows().map(r => r.dataset.id), spec: SPEC, root };
}

if (!CLASSIC && typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true }); else boot(); }
