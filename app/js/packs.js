// قراءة حزم البلاطات (خرائط متجهة + ارتفاعات) وتقديمها لـ MapLibre عبر بروتوكول dr://
export const TILE = 256;
let manifest = null;
const open = new Map();            // اسم الحزمة -> Promise<{buf, index}>
const MAX_OPEN = 28;

export async function loadManifest() {
  const r = await fetch('data/manifest.json');
  if (!r.ok) throw new Error('manifest ' + r.status);
  return (manifest = await r.json());
}
export const getManifest = () => manifest;

function packName(k, z, x, y) {
  if (z <= 7) return `${k}-0`;
  const p = z <= 9 ? 6 : 7;
  return `${k}-${p}-${x >> (z - p)}-${y >> (z - p)}`;
}
function openPack(name) {
  let p = open.get(name);
  if (p) { open.delete(name); open.set(name, p); return p; }
  p = fetch(`packs/${name}.bin`).then(async r => {
    if (!r.ok) throw new Error(`${name} ${r.status}`);
    const buf = await r.arrayBuffer(), v = new DataView(buf), n = v.getUint32(0, true), index = new Map();
    for (let i = 0, o = 4; i < n; i++, o += 20)
      index.set(`${v.getUint32(o, true)}/${v.getUint32(o + 4, true)}/${v.getUint32(o + 8, true)}`, [v.getUint32(o + 12, true), v.getUint32(o + 16, true)]);
    return { buf, index };
  });
  p.catch(() => open.delete(name));
  open.set(name, p);
  if (open.size > MAX_OPEN) open.delete(open.keys().next().value);
  return p;
}
async function raw(k, z, x, y) {
  const name = packName(k, z, x, y);
  if (!manifest.packs[name]) return null;
  const { buf, index } = await openPack(name), e = index.get(`${z}/${x}/${y}`);
  return e ? buf.slice(e[0], e[0] + e[1]) : null;
}
export async function inflate(buf) {
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
}
let flat;
function flatTile() {
  return flat ??= new Promise(res => {
    const c = document.createElement('canvas'); c.width = c.height = TILE;
    const g = c.getContext('2d'); g.fillStyle = 'rgb(128,0,0)'; g.fillRect(0, 0, TILE, TILE);
    c.toBlob(b => res(b.arrayBuffer()), 'image/png');
  });
}
export function registerProtocols(ml) {
  ml.addProtocol('dr', async ({ url }) => {
    const [k, z, x, y] = url.slice(5).split('/').map((s, i) => i ? +s : s);
    const b = await raw(k, z, x, y);
    if (k === 'd') return { data: b ?? (await flatTile()).slice(0) };
    return { data: b ? await inflate(b) : new ArrayBuffer(0) };
  });
  ml.addProtocol('glyph', async ({ url }) => {
    const [font, range] = url.slice(8).split('/'), a = +range.split('-')[0];
    if (![0, 256, 1536, 1792, 8192, 64256, 64512, 65024].includes(a)) return { data: new ArrayBuffer(0) };
    const r = await fetch(`vendor/fonts/${font}-${a}.bin`);
    if (!r.ok) throw new Error('glyph ' + r.status);
    return { data: await r.arrayBuffer() };
  });
}

// الارتفاع من نفس بلاطات التضاريس
const demCache = new Map();
function demTile(z, x, y) {
  const k = `${z}/${x}/${y}`;
  let p = demCache.get(k);
  if (!p) {
    p = raw('d', z, x, y).then(async b => {
      if (!b) return null;
      const bmp = await createImageBitmap(new Blob([b], { type: 'image/webp' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
      const c = document.createElement('canvas'); c.width = c.height = TILE;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0);
      return g.getImageData(0, 0, TILE, TILE).data;
    });
    p.catch(() => demCache.delete(k));
    demCache.set(k, p);
    if (demCache.size > 80) demCache.delete(demCache.keys().next().value);
  }
  return p;
}
export async function elevation(lon, lat, z = 10) {
  const n = 2 ** z * TILE, X = (lon + 180) / 360 * n, s = Math.sin(lat * Math.PI / 180);
  const Y = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n, x = Math.floor(X), y = Math.floor(Y);
  const d = await demTile(z, x >> 8, y >> 8);
  if (!d) return null;
  const i = ((y & 255) * TILE + (x & 255)) * 4;
  return d[i] * 256 + d[i + 1] - 32768;
}
