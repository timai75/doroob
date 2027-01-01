const RAD = Math.PI / 180;
export const $ = (s, r = document) => r.querySelector(s);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const hav = (a, b) => { const x = Math.sin((b[1] - a[1]) * RAD / 2) ** 2 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin((b[0] - a[0]) * RAD / 2) ** 2; return 12742017.6 * Math.asin(Math.sqrt(x)); };
export const bearing = (a, b) => (Math.atan2((b[0] - a[0]) * Math.cos((a[1] + b[1]) / 2 * RAD), b[1] - a[1]) / RAD + 360) % 360;
export const dirName = b => ['شمال', 'شمال شرق', 'شرق', 'جنوب شرق', 'جنوب', 'جنوب غرب', 'غرب', 'شمال غرب'][Math.round(b / 45) % 8];
export const km = m => m < 950 ? `${Math.max(0, Math.round(m / 10) * 10)} م` : m < 9950 ? `${(m / 1000).toFixed(1)} كم` : `${Math.round(m / 1000).toLocaleString('en')} كم`;
export const dur = s => { const m = Math.max(1, Math.round(s / 60)), h = Math.floor(m / 60); return h ? `${h} س${m % 60 ? ` ${m % 60} د` : ''}` : `${m} د`; };
export const clock = d => `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${d.getHours() < 12 ? 'ص' : 'م'}`;
export const dec = p => `${p[1].toFixed(5)}, ${p[0].toFixed(5)}`;
export const decTxt = p => `\u200E${dec(p)}\u200E`; // داخل نص عربي: يمنع ظهور خط الطول قبل خط العرض
export const dms = p => [[p[1], 'N', 'S'], [p[0], 'E', 'W']].map(([v, a, b]) => { let s = Math.round(Math.abs(v) * 36000); return `${Math.floor(s / 36000)}°${String(Math.floor(s / 600) % 60).padStart(2, '0')}'${((s % 600) / 10).toFixed(1).padStart(4, '0')}"${v < 0 ? b : a}`; }).join(' ');
export const norm = t => t.toLowerCase().replace(/[ً-ْـٰ]/g, '').replace(/[إأآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export function parseCoords(q) {
  q = q.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, ''); // علامات اتجاه من نص منسوخ
  q = q.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/٫/g, '.').replace(/،/g, ',');
  let a, b, m = q.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) || q.match(/[?&](?:q|query|ll|destination)=(-?\d+\.?\d*),\s*(-?\d+\.?\d*)/) || q.match(/^\s*(-?\d{1,2}(?:\.\d+)?)\s*°?\s*[NnشE]?\s*[,\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*°?\s*[EeقN]?\s*$/);
  if (m) { a = +m[1]; b = +m[2]; }
  else {
    const p = [...q.matchAll(/(\d{1,3})\s*°\s*(\d{1,2})\s*['′’]\s*(?:(\d{1,2}(?:\.\d+)?)\s*(?:"|″|”|''))?\s*([NSEWشجقغ])?/gi)];
    if (p.length !== 2) return null;
    [a, b] = p.map(x => +x[1] + x[2] / 60 + (+x[3] || 0) / 3600); if (/[EWقغ]/i.test(p[0][4] || '')) [a, b] = [b, a];
  }
  if (a > 33 && b < 33) [a, b] = [b, a]; // المملكة: العرض 16-33 والطول 34-56
  return Math.abs(a) <= 90 && Math.abs(b) <= 180 ? [b, a] : null;
}
export function sun([lon, lat], date = new Date()) { // شروق وغروب، خوارزمية NOAA المختصرة
  const start = Date.UTC(date.getFullYear(), 0, 0), n = Math.floor((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - start) / 864e5), g = 2 * Math.PI / 365 * (n - 1);
  const eq = 229.18 * (.000075 + .001868 * Math.cos(g) - .032077 * Math.sin(g) - .014615 * Math.cos(2 * g) - .040849 * Math.sin(2 * g));
  const d = .006918 - .399912 * Math.cos(g) + .070257 * Math.sin(g) - .006758 * Math.cos(2 * g) + .000907 * Math.sin(2 * g) - .002697 * Math.cos(3 * g) + .00148 * Math.sin(3 * g);
  const ha = Math.acos(Math.cos(90.833 * RAD) / (Math.cos(lat * RAD) * Math.cos(d)) - Math.tan(lat * RAD) * Math.tan(d)) / RAD;
  const at = m => new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) + (m + 180) * 6e4); // توقيت الرياض +3
  const f = x => { const h = x.getUTCHours(); return `${h % 12 || 12}:${String(x.getUTCMinutes()).padStart(2, '0')} ${h < 12 ? 'ص' : 'م'}`; };
  return { rise: f(at(720 - 4 * (lon + ha) - eq)), set: f(at(720 - 4 * (lon - ha) - eq)) };
}
// تخزين محلي: IndexedDB مع نسخة في الذاكرة
let db; const mem = {};
const store = mode => db.transaction('kv', mode).objectStore('kv');
export const KV = {
  async open() {
    try {
      db = await new Promise((ok, no) => { const r = indexedDB.open('doroob', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
      await new Promise((ok, no) => { const r = store('readonly').openCursor(); r.onsuccess = () => { const c = r.result; if (c) { mem[c.key] = c.value; c.continue(); } else ok(); }; r.onerror = no; });
    } catch { db = null; }
  },
  get: (k, d) => mem[k] ?? d,
  set(k, v) { mem[k] = v; try { db && store('readwrite').put(v, k); } catch { /* التخزين غير متاح: تبقى في الذاكرة */ } },
};
export function gpx(name, coords, wps = []) { // coords: [lon,lat,ele?,time?]
  const pt = (t, p, x = '') => `<${t} lat="${p[1]}" lon="${p[0]}">${p[2] != null ? `<ele>${p[2]}</ele>` : ''}${p[3] ? `<time>${new Date(p[3]).toISOString()}</time>` : ''}${x}</${t}>`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Masalik Al Bar" xmlns="http://www.topografix.com/GPX/1/1">\n${wps.map(w => pt('wpt', w.p, `<name>${esc(w.name)}</name>`)).join('\n')}\n${coords.length ? `<trk><name>${esc(name)}</name><trkseg>\n${coords.map(p => pt('trkpt', p)).join('\n')}\n</trkseg></trk>` : ''}\n</gpx>`;
}
export function parseTrack(text) {
  const x = new DOMParser().parseFromString(text, 'application/xml'); if (x.querySelector('parsererror')) throw new Error('الملف غير صالح');
  const all = t => [...x.getElementsByTagNameNS('*', t)], nm = e => [...e.children].find(c => c.localName === 'name')?.textContent.trim();
  const P = e => { const el = [...e.children].find(c => c.localName === 'ele'), t = [...e.children].find(c => c.localName === 'time'); return [+e.getAttribute('lon'), +e.getAttribute('lat'), el ? +el.textContent : null, t ? Date.parse(t.textContent) : null]; };
  const tracks = [], points = [], ok = p => isFinite(p[0]) && isFinite(p[1]);
  for (const t of [...all('trk'), ...all('rte')]) { const c = [...t.getElementsByTagNameNS('*', t.localName === 'trk' ? 'trkpt' : 'rtept')].map(P).filter(ok); if (c.length > 1) tracks.push({ name: nm(t) || 'مسار مستورد', coords: c }); }
  for (const w of all('wpt')) points.push({ name: nm(w) || 'نقطة', p: P(w).slice(0, 2) });
  for (const m of all('Placemark')) { // KML
    const co = s => s.trim().split(/\s+/).map(q => q.split(',').map(Number)).filter(ok);
    for (const l of m.getElementsByTagNameNS('*', 'LineString')) { const c = co(l.getElementsByTagNameNS('*', 'coordinates')[0]?.textContent ?? ''); if (c.length > 1) tracks.push({ name: nm(m) || 'مسار مستورد', coords: c }); }
    for (const l of m.getElementsByTagNameNS('*', 'Point')) { const c = co(l.getElementsByTagNameNS('*', 'coordinates')[0]?.textContent ?? ''); if (c[0]) points.push({ name: nm(m) || 'نقطة', p: c[0].slice(0, 2) }); }
  }
  return { tracks, points: points.filter(w => ok(w.p)) };
}
