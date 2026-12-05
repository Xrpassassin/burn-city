// Ithren: Dawnmere Vale: Electron main process. Serves the web build from an app:// origin (fetch, module workers and
// localStorage need a real, secure origin; file:// gives neither), keeps window prefs, and offers an optional Steam bridge.
'use strict';
const { app, BrowserWindow, protocol, ipcMain, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const steam = require('./steam.cjs');

const ROOT = path.join(__dirname, 'web');
const PREFS = () => path.join(app.getPath('userData'), 'window.json');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.cjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.wasm': 'application/wasm', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg' };

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);
app.commandLine.appendSwitch('ignore-gpu-blocklist');                 // WebGL on older but capable GPUs
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
if (steam.wanted()) { app.commandLine.appendSwitch('in-process-gpu'); app.commandLine.appendSwitch('disable-direct-composition'); }   // Steam overlay
app.setName('Ithren Dawnmere Vale');

function readPrefs() { try { return JSON.parse(fs.readFileSync(PREFS(), 'utf8')); } catch (e) { return { w: 1600, h: 900, full: false }; } }
function writePrefs(p) { try { fs.mkdirSync(path.dirname(PREFS()), { recursive: true }); fs.writeFileSync(PREFS(), JSON.stringify(p)); } catch (e) { } }

function createWindow() {
  const p = readPrefs();
  const win = new BrowserWindow({ width: p.w || 1600, height: p.h || 900, minWidth: 960, minHeight: 540, fullscreen: !!p.full, backgroundColor: '#07060a', title: 'Ithren: Dawnmere Vale', autoHideMenuBar: true, show: false,
    icon: path.join(ROOT, 'undercroft', 'shell', 'icon-512.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: false } });
  Menu.setApplicationMenu(null);
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://')) e.preventDefault(); });
  const q = process.argv.find(a => a.startsWith('--dv-query='));
  win.loadURL('app://dawnmere/undercroft/index.html' + (q ? '?' + q.slice(11) : ''));
  ipcMain.removeAllListeners();
  ipcMain.on('dv:full', (e, on) => { win.setFullScreen(!!on); writePrefs({ ...readPrefs(), full: !!on }); });
  ipcMain.on('dv:size', (e, w, h) => { if (win.isFullScreen()) win.setFullScreen(false); win.setSize(w | 0, h | 0); win.center(); writePrefs({ ...readPrefs(), w: w | 0, h: h | 0, full: false }); });
  ipcMain.on('dv:quit', () => app.quit());
  ipcMain.on('dv:ach', (e, id) => steam.achievement(String(id)));
  return win;
}

app.whenReady().then(() => {
  protocol.handle('app', async req => {
    const u = new URL(req.url); let rel = decodeURIComponent(u.pathname); if (rel.endsWith('/')) rel += 'index.html';
    const f = path.normalize(path.join(ROOT, rel));
    if (!f.startsWith(ROOT + path.sep)) return new Response('forbidden', { status: 403 });
    try { const body = await fs.promises.readFile(f); return new Response(body, { headers: { 'content-type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-cache' } }); }
    catch (e) { return new Response('not found', { status: 404 }); }
  });
  steam.init();
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => app.quit());
