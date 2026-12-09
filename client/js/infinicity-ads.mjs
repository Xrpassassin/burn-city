// One local skyline feeds the planes, airship and boards. Paid slots remain separate.
export const ADVERTISING_URL = './advertise.html';
export const PLACEMENT = Object.freeze({ kind:'ad-slot', label:'Advertise in Infinicity' });
const skylineUrl = new URL('../assets/infinicity/skyline.svg', import.meta.url);
let image, waiting = [];
export function useSkyline(callback) {
  if (image?.complete && image.naturalWidth) { callback(image); return; }
  if (image?.complete) return;  // Text-only fallback is already visible.
  waiting.push(callback);
  if (image) return;
  image = new Image();
  image.decoding = 'async';
  image.onload = () => { const pending = waiting; waiting = []; for (const show of pending) show(image); };
  image.onerror = () => { waiting = []; };
  image.src = skylineUrl.href;
}

export function paintPlacement(ctx, width, height, { skyline, label = 'YOUR PROJECT HERE' } = {}) {
  const panoramic = width / height >= 3, unit = height / 256;
  ctx.save();
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  const shade = ctx.createLinearGradient(0, 0, width, 0);
  shade.addColorStop(0, '#090d21'); shade.addColorStop(1, '#2b1e49');
  ctx.fillStyle = shade; ctx.fillRect(0, 0, width, height);
  if (skyline) {
    const w = skyline.naturalWidth, h = skyline.naturalHeight;
    const croppedW = Math.min(w, h * width / height), croppedH = Math.min(h, w * height / width);
    ctx.drawImage(skyline, (w - croppedW) * .65, (h - croppedH) * .68, croppedW, croppedH, 0, 0, width, height);
    const veil = ctx.createLinearGradient(0, 0, width, 0);
    veil.addColorStop(0, '#070b1be8'); veil.addColorStop(.58, '#070b1b8c'); veil.addColorStop(1, '#090f2220');
    ctx.fillStyle = veil; ctx.fillRect(0, 0, width, height);
  }
  ctx.fillStyle = '#89fff1'; ctx.fillRect(14 * unit, 18 * unit, 4 * unit, height - 36 * unit);
  const x = 32 * unit, max = width - 55 * unit;
  ctx.font = `750 ${panoramic ? 29 : 24}px system-ui, sans-serif`;
  ctx.fillText('INFINICITY  /  AD SPACE', x, 61 * unit, max);
  ctx.fillStyle = '#fff8ef';
  ctx.font = `900 ${panoramic ? 94 : 55}px system-ui, sans-serif`;
  ctx.fillText(label, x, 157 * unit, max);
  ctx.fillStyle = '#bafff8'; ctx.font = `750 ${panoramic ? 32 : 24}px system-ui, sans-serif`;
  ctx.fillText('ADVERTISE IN INFINICITY', x, 220 * unit, max);
  ctx.restore();
}
