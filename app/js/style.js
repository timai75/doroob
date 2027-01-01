import { ICONS } from './icons.js';
export const KINDS = { // الاسم، اللون
  city: ['مدينة', '#5b4a42'], town: ['مدينة', '#5b4a42'], village: ['قرية', '#5b4a42'], hamlet: ['هجرة', '#5b4a42'],
  peak: ['جبل', '#7a5230'], wadi: ['وادي', '#2a7f98'], dune: ['نفود ورمال', '#c07a1c'], rawdah: ['روضة', '#4f8a2f'], cave: ['كهف / دحل', '#6b4a7a'], crater: ['فوهة', '#7a3030'],
  water: ['مورد ماء', '#1c7fb5'], dam: ['سد', '#1c7fb5'], island: ['جزيرة', '#2a7f98'], beach: ['شاطئ', '#c07a1c'], viewpoint: ['مطل', '#7a5230'], camp: ['موقع تخييم', '#4f8a2f'], reserve: ['محمية', '#4f8a2f'], trail: ['مسار', '#7a5230'],
  fuel: ['محطة وقود', '#c1272d'], hospital: ['مستشفى / مركز صحي', '#d1335b'], repair: ['ورشة سيارات', '#4c5866'], police: ['شرطة', '#23408e'], shop: ['تموينات', '#4c5866'], mosque: ['مسجد', '#1d7a66'],
  heritage: ['موقع تراثي', '#8a5a1f'], lodging: ['نُزل', '#6b4a7a'], airport: ['مطار', '#4c5866'], border: ['منفذ حدودي', '#23408e'], pin: ['نقطة على الخريطة', '#9b2335'], saved: ['مكان محفوظ', '#9b2335'],
};
const L = { land: '#f4ecdc', out: '#e4dfd6', sand: '#eed9ae', scrub: '#e1e3c1', wood: '#c3d6a4', wetland: '#d3dfcf', rock: '#dccdb8', farm: '#cfe1b1', town: '#e3dad0', industry: '#dcd6d2', park: '#c9e0ad', sea: '#a5d0dc', water: '#8cc3d4', wadi: '#4b9ab0', casing: '#b9a88d', motorway: '#e27b2c', trunk: '#ee9e4a', primary: '#f7c96f', secondary: '#ffffff', minor: '#ffffff', track: '#a4262c', rough: '#8a5a3a', ink: '#2b211d', halo: '#fbf6ec', wadiInk: '#1f6478', border: '#7d5a78', reserve: '#4f8a2f', military: '#7a2020', shade: '#5a3d22', light: '#fffaf0' };
const D = { land: '#2a2520', out: '#1d1a18', sand: '#3a3022', scrub: '#2d2f22', wood: '#2b3a22', wetland: '#28342f', rock: '#352e27', farm: '#2c3820', town: '#3a332e', industry: '#37322f', park: '#2c3b22', sea: '#122e38', water: '#184150', wadi: '#3a8197', casing: '#14110f', motorway: '#c9681f', trunk: '#b87934', primary: '#a08344', secondary: '#75695c', minor: '#5e544a', track: '#ff7a66', rough: '#c08a62', ink: '#f3e9dc', halo: '#1a1613', wadiInk: '#7cc4d8', border: '#a884a2', reserve: '#7dbb58', military: '#e07070', shade: '#000000', light: '#6b5d4d' };
const z = (...a) => ['interpolate', ['exponential', 1.5], ['zoom'], ...a];
const is = (p, ...v) => ['match', ['get', p], v, true, false];

export function makeStyle(base, opt) {
  const sat = base === 'sat', C = base === 'dark' || sat ? { ...D, ...(sat ? { halo: '#000000', ink: '#ffffff', track: '#ff5a48', wadi: '#7fd3ea' } : {}) } : L;
  const vis = b => ({ visibility: b ? 'visible' : 'none' }), S = { source: 'm' };
  const road = (id, cls, color, w, min = 4) => [
    { id: id + '-c', type: 'line', ...S, 'source-layer': 'road', minzoom: Math.max(min, 7), filter: is('c', ...cls), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': C.casing, 'line-width': z(...w.map((v, i) => i % 2 ? v + (i > 2 ? 2 : 1) : v)), 'line-opacity': sat ? .5 : 1 } },
    { id, type: 'line', ...S, 'source-layer': 'road', minzoom: min, filter: is('c', ...cls), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': color, 'line-width': z(...w), 'line-opacity': sat ? .8 : 1 } }];
  const txt = (color, w = 1.4) => ({ 'text-color': color, 'text-halo-color': C.halo, 'text-halo-width': w });
  const fill = (k, op = 1) => ({ id: 'cv-' + k, type: 'fill', ...S, 'source-layer': 'cover', filter: is('k', k), layout: vis(!sat), paint: { 'fill-color': C[k], 'fill-opacity': op, 'fill-antialias': false } });
  const sources = {
    m: { type: 'vector', tiles: ['dr://m/{z}/{x}/{y}'], minzoom: 4, maxzoom: 12, attribution: '© مساهمو OpenStreetMap، Overture Maps' },
    hs: { type: 'raster-dem', tiles: ['dr://d/{z}/{x}/{y}'], tileSize: 256, minzoom: 4, maxzoom: 10, encoding: 'terrarium', attribution: 'الارتفاعات: Mapzen/AWS Terrain Tiles' },
    dem: { type: 'raster-dem', tiles: ['dr://d/{z}/{x}/{y}'], tileSize: 256, minzoom: 4, maxzoom: 10, encoding: 'terrarium' },
  };
  sources.names = { type: 'geojson', data: { type: 'FeatureCollection', features: [['البحر الأحمر', 37.4, 21.6, 'w'], ['الخليج العربي', 51.2, 27.3, 'w'], ['الربع الخالي', 50.3, 20.2, 's'], ['النفود الكبير', 41.1, 28.5, 's'], ['الدهناء', 47.1, 26.0, 's']].map(([n, x, y, k]) => ({ type: 'Feature', properties: { n, k }, geometry: { type: 'Point', coordinates: [x, y] } })) } };
  if (sat) sources.sat = { type: 'raster', tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, maxzoom: 18, attribution: 'الصور: Esri، Maxar، Earthstar Geographics' };
  return {
    version: 8, sources, glyphs: 'glyph://{fontstack}/{range}',
    ...(opt.terrain ? { terrain: { source: 'dem', exaggeration: 1.6 } } : {}),
    sky: { 'sky-color': base === 'light' ? '#a9cfe0' : '#15202a', 'horizon-color': base === 'light' ? '#f3e6cf' : '#2a2520', 'fog-color': base === 'light' ? '#f3e6cf' : '#2a2520', 'sky-horizon-blend': .6, 'horizon-fog-blend': .6, 'fog-ground-blend': .9 },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': C.land } },
      ...(sat ? [{ id: 'sat', type: 'raster', source: 'sat' }] : []),
      ...['sand', 'scrub', 'rock', 'wetland', 'farm', 'park', 'wood', 'town', 'industry'].map(k => fill(k, k === 'sand' ? .85 : .9)),
      { id: 'shade', type: 'hillshade', source: 'hs', layout: vis(opt.shade && !sat), paint: { 'hillshade-exaggeration': ['interpolate', ['linear'], ['zoom'], 5, .35, 10, .5, 13, .35], 'hillshade-shadow-color': C.shade, 'hillshade-highlight-color': C.light, 'hillshade-accent-color': C.shade } },
      { id: 'mask', type: 'fill', ...S, 'source-layer': 'mask', layout: vis(!sat), paint: { 'fill-color': C.out } },
      { id: 'sea', type: 'fill', ...S, 'source-layer': 'water', filter: is('k', 'sea'), layout: vis(!sat), paint: { 'fill-color': C.sea } },
      { id: 'water', type: 'fill', ...S, 'source-layer': 'water', filter: is('k', 'water'), layout: vis(!sat), paint: { 'fill-color': C.water } },
      { id: 'zone', type: 'fill', ...S, 'source-layer': 'zone', layout: vis(opt.zones), paint: { 'fill-color': ['match', ['get', 'k'], 'military', C.military, C.reserve], 'fill-opacity': .1 } },
      { id: 'zone-l', type: 'line', ...S, 'source-layer': 'zone', layout: vis(opt.zones), paint: { 'line-color': ['match', ['get', 'k'], 'military', C.military, C.reserve], 'line-width': 1.4, 'line-dasharray': [4, 2], 'line-opacity': .7 } },
      { id: 'wadi', type: 'line', ...S, 'source-layer': 'wadi', minzoom: 7, layout: { ...vis(opt.wadi), 'line-cap': 'round' }, paint: { 'line-color': C.wadi, 'line-width': ['interpolate', ['linear'], ['zoom'], 7, .5, 10, ['match', ['get', 'k'], 'river', 1, .6], 14, ['match', ['get', 'k'], 'river', 2.6, 1.3]], 'line-opacity': .75 } },
      { id: 'power', type: 'line', ...S, 'source-layer': 'power', minzoom: 11, paint: { 'line-color': C.ink, 'line-width': .7, 'line-opacity': .35, 'line-dasharray': [8, 3] } },
      { id: 'region', type: 'line', ...S, 'source-layer': 'border', filter: is('k', 'region'), paint: { 'line-color': C.border, 'line-width': 1, 'line-dasharray': [5, 3], 'line-opacity': .5 } },
      { id: 'path', type: 'line', ...S, 'source-layer': 'road', minzoom: 11, filter: is('c', 'path'), paint: { 'line-color': C.track, 'line-width': 1.2, 'line-dasharray': [1, 2] } },
      ...road('street', ['street', 'service'], C.minor, [12, .6, 14, 3, 17, 10], 12),
      { id: 'minor-u', type: 'line', ...S, 'source-layer': 'road', minzoom: 9, filter: ['all', ['!', is('c', 'track', 'path', 'street', 'service')], is('s', 'u')], layout: { 'line-cap': 'round' }, paint: { 'line-color': C.rough, 'line-width': z(9, 1.6, 12, 3.6, 16, 10) } },
      ...road('minor', ['minor'], C.minor, [9, .5, 12, 1.8, 16, 9], 9),
      { id: 'track-h', type: 'line', ...S, 'source-layer': 'road', minzoom: 10, filter: is('c', 'track'), layout: vis(opt.tracks), paint: { 'line-color': C.halo, 'line-width': z(10, 2, 14, 5), 'line-opacity': .7 } },
      { id: 'track', type: 'line', ...S, 'source-layer': 'road', minzoom: 7, filter: is('c', 'track'), layout: vis(opt.tracks), paint: { 'line-color': C.track, 'line-width': z(8, .7, 11, 1.4, 14, 2.8, 17, 5), 'line-opacity': ['interpolate', ['linear'], ['zoom'], 7, .45, 10, .95], 'line-dasharray': ['step', ['zoom'], ['literal', [1, 0]], 11, ['literal', [4, 1.6]]] } },
      ...road('tertiary', ['tertiary'], C.secondary, [8, .5, 12, 2.4, 16, 12], 8),
      ...road('secondary', ['secondary'], C.secondary, [7, .6, 12, 3, 16, 14], 7),
      ...road('primary', ['primary'], C.primary, [6, .7, 12, 3.6, 16, 16], 6),
      ...road('trunk', ['trunk'], C.trunk, [5, .8, 12, 4.2, 16, 18], 5),
      ...road('motorway', ['motorway'], C.motorway, [4, .9, 12, 4.6, 16, 20], 4),
      { id: 'rail', type: 'line', ...S, 'source-layer': 'rail', minzoom: 8, paint: { 'line-color': C.ink, 'line-width': 1.4, 'line-dasharray': [3, 2], 'line-opacity': .55 } },
      { id: 'country', type: 'line', ...S, 'source-layer': 'border', filter: is('k', 'country'), layout: { 'line-join': 'round' }, paint: { 'line-color': C.border, 'line-width': ['case', ['has', 'sa'], 2.2, 1.1], 'line-opacity': .8 } },
      { id: 'wadi-t', type: 'symbol', ...S, 'source-layer': 'wadi', minzoom: 9, filter: ['has', 'n'], layout: { ...vis(opt.wadi), 'symbol-placement': 'line', 'text-field': ['get', 'n'], 'text-font': ['italic'], 'text-size': 13, 'symbol-spacing': 320 }, paint: txt(C.wadiInk) },
      { id: 'road-t', type: 'symbol', ...S, 'source-layer': 'road', minzoom: 10, filter: ['any', ['has', 'n'], ['has', 'ref']], layout: { 'symbol-placement': 'line', 'text-field': ['coalesce', ['get', 'n'], ['get', 'ref']], 'text-font': ['regular'], 'text-size': 12, 'symbol-spacing': 380 }, paint: txt(C.ink) },
      { id: 'zone-t', type: 'symbol', ...S, 'source-layer': 'zone', minzoom: 7, filter: ['has', 'n'], layout: { ...vis(opt.zones), 'text-field': ['get', 'n'], 'text-font': ['italic'], 'text-size': 13, 'text-max-width': 8 }, paint: txt(['match', ['get', 'k'], 'military', C.military, C.reserve]) },
      { id: 'poi', type: 'symbol', ...S, 'source-layer': 'poi', minzoom: 5, layout: { ...vis(opt.poi), 'icon-image': ['concat', 'k-', ['get', 'k']], 'icon-size': ['interpolate', ['linear'], ['zoom'], 8, .6, 13, .9], 'text-field': ['get', 'n'], 'text-font': ['regular'], 'text-size': 12.5, 'text-offset': [0, 1.05], 'text-anchor': 'top', 'text-optional': true, 'text-max-width': 8, 'symbol-sort-key': ['-', 0, ['get', 'r']], 'icon-padding': 6 }, paint: txt(C.ink) },
      { id: 'names', type: 'symbol', source: 'names', maxzoom: 7.5, layout: { 'text-field': ['get', 'n'], 'text-font': ['italic'], 'text-size': ['interpolate', ['linear'], ['zoom'], 4, 13, 7, 22] }, paint: { ...txt(['match', ['get', 'k'], 'w', C.wadiInk, base === 'light' ? '#8a6420' : '#e0bd80'], 1), 'text-halo-color': ['match', ['get', 'k'], 'w', C.sea, C.sand] } },
      { id: 'place', type: 'symbol', ...S, 'source-layer': 'place', layout: { 'text-field': ['get', 'n'], 'text-font': ['match', ['get', 'k'], ['city', 'town'], ['literal', ['bold']], ['literal', ['regular']]], 'text-size': ['interpolate', ['linear'], ['zoom'], 5, ['match', ['get', 'k'], 'city', 13, 11], 12, ['match', ['get', 'k'], 'city', 22, 'town', 18, 14]], 'text-max-width': 7, 'symbol-sort-key': ['-', 0, ['get', 'r']], 'text-padding': 4 }, paint: txt(C.ink, 1.8) },
    ],
  };
}
export function addImages(map) { // دبابيس المعالم
  for (const [k, [, color]] of Object.entries(KINDS)) {
    const id = 'k-' + k; if (map.hasImage(id)) continue;
    const s = 56, c = document.createElement('canvas'); c.width = c.height = s; const g = c.getContext('2d');
    g.beginPath(); g.arc(28, 28, 24, 0, 7); g.fillStyle = '#fff'; g.fill(); g.beginPath(); g.arc(28, 28, 21, 0, 7); g.fillStyle = color; g.fill();
    g.translate(14, 14); g.scale(28 / 24, 28 / 24); g.strokeStyle = '#fff'; g.lineWidth = 2.2; g.lineCap = g.lineJoin = 'round';
    const t = document.createElement('div'); t.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg">${ICONS[k] ?? ICONS.pin}</svg>`;
    for (const n of t.querySelectorAll('svg > *')) {
      const a = q => +n.getAttribute(q) || 0; let p;
      if (n.tagName === 'path') p = new Path2D(n.getAttribute('d'));
      else { p = new Path2D(); if (n.tagName === 'circle') p.arc(a('cx'), a('cy'), a('r'), 0, 7); else if (n.tagName === 'rect') p.roundRect(a('x'), a('y'), a('width'), a('height'), a('rx')); else if (n.tagName === 'line') { p.moveTo(a('x1'), a('y1')); p.lineTo(a('x2'), a('y2')); } else if (/poly/.test(n.tagName)) n.getAttribute('points').trim().split(/\s+/).map(q => q.split(',')).forEach(([x, y], i) => i ? p.lineTo(+x, +y) : p.moveTo(+x, +y)); }
      g.stroke(p);
    }
    map.addImage(id, g.getImageData(0, 0, s, s), { pixelRatio: 2 });
  }
}
