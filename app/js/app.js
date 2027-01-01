import { $, esc, hav, bearing, dirName, km, dur, clock, dec, decTxt, dms, norm, parseCoords, sun, KV, gpx, parseTrack } from './util.js';
import { icon } from './icons.js';
import { makeStyle, addImages, KINDS } from './style.js';
import { initSOS, SAFE_VIEWS, signalOn, stopSignal } from './sos.js';
import { loadManifest, registerProtocols, elevation, getManifest } from './packs.js';

const ml = window.maplibregl, IN_CLAUDE = !!window.claude || /claude/.test(location.hostname); // داخل صفحة Claude: لا GPS ولا صور خارجية
const APP = window.DoroobNative ?? null; // غلاف أندرويد (android/)
const KSA = [[34.3, 16.1], [55.9, 32.4]], ls = { get(k, d) { try { return JSON.parse(localStorage.getItem('dr-' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('dr-' + k, JSON.stringify(v)); } catch { /* خاص */ } } };
const opt = Object.assign({ base: 'light', terrain: false, shade: true, tracks: true, wadi: true, zones: true, poi: true, vehicle: '4x4', range: 500, voice: true, noSand: false, noMil: true }, ls.get('opt', {}));
if (IN_CLAUDE && opt.base === 'sat') opt.base = 'light';
const saveOpt = () => ls.set('opt', opt);
let map, INDEX = [], REGIONS = [], gps = null, me = null, pin = null, view = null, pick = null, downloads = null;
const KIND = k => KINDS[k] ?? KINDS.pin, COLORS = { paved: '#1a5fb4', rough: '#b0763f', track: '#d4202c', gap: '#33261f' };
const KTXT = { paved: 'طريق معبّد', rough: 'غير معبّد', track: 'مسار بري', gap: 'بلا مسار' };
const dot = k => `<span class="dot" style="background:${KIND(k)[1]}">${icon(k in KINDS ? (k === 'city' || k === 'town' || k === 'village' || k === 'hamlet' ? 'place' : k) : 'pin')}</span>`;

// ---------- محرك الملاحة (Worker) ----------
let worker, wid = 0; const jobs = new Map();
function rpc(op, args) {
  if (!worker) {
    worker = new Worker('js/router-worker.js');
    worker.onmessage = ({ data }) => { if (data.progress != null) { const p = $('#gprog'); if (p) p.value = data.progress; return; } const j = jobs.get(data.id); jobs.delete(data.id); data.error ? j?.[1](new Error(data.error)) : j?.[0](data.result); };
    worker.onerror = e => { for (const j of jobs.values()) j[1](new Error(e.message || 'worker')); jobs.clear(); worker = null; };
  }
  return new Promise((ok, no) => { jobs.set(++wid, [ok, no]); worker.postMessage({ id: wid, op, args }); });
}

// ---------- أدوات عامة ----------
let tt; function toast(m, ms = 3500) { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => t.hidden = true, ms); }
const syncAds = () => APP?.ads?.(!nav && !SAFE_VIEWS.includes(view)); // لا إعلان أثناء الملاحة ولا في الطوارئ
function panel(name, html, on = {}) {
  view = name; syncAds(); const p = $('#panel'); p.hidden = false; p.classList.remove('min'); document.body.classList.add('open');
  $('#body').innerHTML = html; $('#body').scrollTop = 0; $('#s-back').hidden = false; $('#s-menu').hidden = true;
  for (const [k, f] of Object.entries(on)) for (const el of document.querySelectorAll(`#body [data-a="${k}"]`)) el.addEventListener(el.matches('input') ? 'change' : 'click', e => f(el, e));
}
function close() {
  view = null; syncAds(); pick = null; $('#panel').hidden = true; $('#panel').classList.remove('full'); document.body.classList.remove('open'); $('#s-back').hidden = true; $('#s-menu').hidden = false; $('#q').value = ''; $('#s-clear').hidden = true;
  setPin(null); setCat(null); clearRoute(); stopMeasure();
}
const pad = () => innerWidth > 760 ? { top: 80, bottom: 60, left: 80, right: document.body.classList.contains('open') ? 470 : 80 } : { top: 90, bottom: document.body.classList.contains('open') ? innerHeight * .58 : 90, left: 50, right: 50 };
function fly(p, zoom = 13) { map.flyTo({ center: p, zoom: Math.max(map.getZoom() > 15 ? 13 : 0, zoom), padding: pad(), speed: 1.8, maxDuration: 2500 }); }
function fit(coords) { const b = new ml.LngLatBounds(); for (const c of coords) b.extend([c[0], c[1]]); map.fitBounds(b, { padding: pad(), maxZoom: 15, duration: 900 }); }
function setPin(p) { pin?.remove(); pin = null; if (p) { const e = document.createElement('div'); e.className = 'pin'; e.innerHTML = icon('pin'); pin = new ml.Marker({ element: e, anchor: 'bottom' }).setLngLat(p).addTo(map); } }
async function copy(t) { if (APP) { APP.copy(t); return toast('نُسخ'); } try { await navigator.clipboard.writeText(t); toast('نُسخ'); } catch { toast(t, 9000); } }
async function saveFile(name, text) {
  if (APP) return APP.saveFile(name, text);
  if (IN_CLAUDE) { if (!downloads) return toast('التنزيل غير متاح في هذه الصفحة'); try { await downloads.save({ filename: name, data: new Blob([text], { type: 'application/gpx+xml' }) }); } catch { toast('لم يُحفظ الملف'); } return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/gpx+xml' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const fname = n => n.replace(/[\\/:*?"<>|]+/g, '-').slice(0, 60) + '.gpx';

// ---------- طبقات الخريطة المتغيرة ----------
const fc = (f = []) => ({ type: 'FeatureCollection', features: f }), line = (c, p = {}) => ({ type: 'Feature', properties: p, geometry: { type: 'LineString', coordinates: c.map(q => [q[0], q[1]]) } }), point = (c, p = {}) => ({ type: 'Feature', properties: p, geometry: { type: 'Point', coordinates: c } });
const data = { route: fc(), alt: fc(), cat: fc(), saved: fc(), rec: fc(), meas: fc() };
function setData(k, v) { data[k] = v; map.getSource(k)?.setData(v); }
function overlays() {
  addImages(map);
  for (const k in data) if (!map.getSource(k)) map.addSource(k, { type: 'geojson', data: data[k] });
  const add = (l, before) => map.getLayer(l.id) || map.addLayer(l, before), rl = { 'line-cap': 'round', 'line-join': 'round' }, col = ['match', ['get', 'k'], 'paved', COLORS.paved, 'rough', COLORS.rough, 'track', COLORS.track, COLORS.gap], W = ['interpolate', ['linear'], ['zoom'], 5, 3.5, 12, 6, 16, 10];
  add({ id: 'alt', type: 'line', source: 'alt', layout: rl, paint: { 'line-color': '#7d8794', 'line-width': 4.5, 'line-opacity': .8 } }, 'wadi-t');
  add({ id: 'route-c', type: 'line', source: 'route', layout: rl, filter: ['!=', ['get', 'k'], 'gap'], paint: { 'line-color': '#fff', 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 6, 12, 10, 16, 14] } }, 'wadi-t');
  add({ id: 'route', type: 'line', source: 'route', layout: rl, filter: ['!=', ['get', 'k'], 'gap'], paint: { 'line-color': col, 'line-width': W } }, 'wadi-t');
  add({ id: 'route-g', type: 'line', source: 'route', filter: ['==', ['get', 'k'], 'gap'], paint: { 'line-color': COLORS.gap, 'line-width': 4, 'line-dasharray': [1.5, 1.2] } }, 'wadi-t');
  add({ id: 'rec', type: 'line', source: 'rec', layout: rl, paint: { 'line-color': '#7b2fbf', 'line-width': 5 } }, 'wadi-t');
  add({ id: 'meas', type: 'line', source: 'meas', filter: ['==', '$type', 'LineString'], paint: { 'line-color': '#111', 'line-width': 3, 'line-dasharray': [2, 1] } });
  add({ id: 'meas-p', type: 'circle', source: 'meas', filter: ['==', '$type', 'Point'], paint: { 'circle-radius': 6, 'circle-color': '#fff', 'circle-stroke-width': 3, 'circle-stroke-color': '#111' } });
  for (const id of ['cat', 'saved']) add({ id, type: 'symbol', source: id, layout: { 'icon-image': ['concat', 'k-', ['get', 'k']], 'icon-size': 1.1, 'icon-allow-overlap': true, 'text-field': ['get', 'n'], 'text-font': ['bold'], 'text-size': 13, 'text-offset': [0, 1.2], 'text-anchor': 'top', 'text-optional': true, 'text-max-width': 8 }, paint: { 'text-color': opt.base === 'light' ? '#2b1e1a' : '#fff', 'text-halo-color': opt.base === 'light' ? '#fff' : '#000', 'text-halo-width': 1.6 } });
}
function restyle() { document.documentElement.classList.toggle('dark', opt.base === 'dark'); map.setStyle(makeStyle(opt.base, opt), { diff: false }); map.once('style.load', overlays); saveOpt(); }

// ---------- الأماكن المحفوظة ----------
const places = () => KV.get('places', []), tracks = () => KV.get('tracks', []);
function drawSaved() { setData('saved', fc(places().map(s => point(s.p, { k: 'saved', n: s.name, id: s.id })))); }
const isSaved = p => places().find(s => hav(s.p, p) < 15);

// ---------- البحث ----------
function search(q, near) {
  const c = parseCoords(q); if (c) return [{ name: dec(c), kind: 'pin', p: c }];
  const toks = norm(q).split(' ').filter(Boolean); if (!toks.length) return [];
  const strip = t => t.length > 3 && t.startsWith('ال') ? t.slice(2) : t, T = toks.map(strip), full = T.join(' '), out = [];
  for (const it of INDEX) {
    if (!T.every(t => it.s.includes(t))) continue;
    const n = it.t; let s = it.r + (n === full ? 62 : n.startsWith(full) ? 45 : n.includes(' ' + full) ? 28 : 0) - n.length * .3;
    if (near) s -= Math.min(30, hav(near, it.p) / 25000);
    out.push([s, it]);
  }
  const mine = places().filter(s => norm(s.name).includes(toks.join(' '))).map(s => ({ name: s.name, kind: 'saved', p: s.p, r: 0 }));
  return [...mine, ...out.sort((a, b) => b[0] - a[0]).slice(0, 40).map(x => x[1])];
}
const here = () => gps?.p ?? map.getCenter().toArray();
const sub = it => [KIND(it.kind)[0], it.g >= 0 ? REGIONS[it.g] : ''].filter(Boolean).join('، ');
const itemRow = (it, i, from) => `<button class="row" data-a="item" data-i="${i}">${dot(it.kind)}<span><b>${esc(it.name)}</b><small>${esc(sub(it))}</small></span>${from ? `<em>${km(hav(from, it.p))}</em>` : ''}</button>`;
function showResults(q) {
  const from = map.getZoom() > 7 || gps ? here() : null, list = search(q, from);
  const top = pick ? pickHead() : '';
  panel('results', top + (list.length ? list.map((x, i) => itemRow(x, i, from)).join('') : `<h2>لا نتائج</h2><p class="mut">جرّب اسماً أقصر، أو الصق إحداثيات مثل 24.7136, 46.6753 أو رابط خرائط قوقل يحوي الإحداثيات.</p>`), { ...pickActs, item: e => choose(list[+e.dataset.i]) });
  if (matchMedia('(max-width:760px)').matches) $('#panel').classList.add('full');
}
const pickHead = () => `<h2>${esc(pick.title)}</h2>${gps ? `<button class="row" data-a="mine">${dot('viewpoint')}<span><b>موقعي الحالي</b></span></button>` : ''}<button class="row" data-a="tap">${dot('pin')}<span><b>اختر على الخريطة</b><small>اضغط أي نقطة على الخريطة</small></span></button>`;
const pickActs = { mine: () => choose({ name: 'موقعي', kind: 'pin', p: gps.p }), tap: () => { $('#panel').classList.remove('full'); $('#panel').classList.add('min'); toast('اضغط على الخريطة لاختيار النقطة'); } };
function choose(it) {
  $('#panel').classList.remove('full'); $('#q').blur();
  if (pick) { const f = pick.cb; pick = null; $('#q').value = ''; $('#s-clear').hidden = true; return f(it); }
  const rec = ls.get('recent', []).filter(r => r.name !== it.name); ls.set('recent', [{ name: it.name, kind: it.kind, p: it.p, g: it.g }, ...rec].slice(0, 6));
  setCat(null); showPlace(it, true);
}
function startPick(title, cb) { pick = { title, cb }; $('#q').value = ''; panel('pick', pickHead() + savedRows(), { ...pickActs, item: e => choose(savedItems[+e.dataset.i]) }); $('#q').focus(); }
let savedItems = [];
function savedRows() { savedItems = [...places().map(s => ({ name: s.name, kind: 'saved', p: s.p })), ...ls.get('recent', [])].slice(0, 12); return savedItems.length ? `<h3>المحفوظة والأخيرة</h3>` + savedItems.map((x, i) => itemRow(x, i, null)).join('') : ''; }

// ---------- الفئات ----------
const CATS = [['fuel', 'وقود'], ['camp', 'تخييم'], ['wadi', 'أودية'], ['rawdah', 'رياض'], ['dune', 'نفود'], ['peak', 'جبال'], ['water', 'ماء'], ['heritage', 'تراث'], ['cave', 'كهوف ودحول'], ['hospital', 'مستشفيات'], ['repair', 'ورش'], ['shop', 'تموينات']];
let cat = null;
function setCat(k) {
  cat = k; document.querySelectorAll('#chips button').forEach(b => b.classList.toggle('on', b.dataset.k === k));
  if (!k) return setData('cat', fc());
  const c = here(), list = INDEX.filter(x => x.kind === k).map(x => [hav(c, x.p), x]).sort((a, b) => a[0] - b[0]).slice(0, 60).map(x => x[1]);
  setData('cat', fc(list.map(x => point(x.p, { k: x.kind, n: x.name, i: INDEX.indexOf(x) }))));
  panel('cat', `<h2>${esc(CATS.find(x => x[0] === k)[1])}</h2><p class="mut">الأقرب إلى ${gps ? 'موقعك' : 'وسط الخريطة'}</p>` + list.map((x, i) => itemRow(x, i, c)).join(''), { item: e => showPlace(list[+e.dataset.i], true) });
  if (list.length) fit([c, ...list.slice(0, 8).map(x => x.p)]);
}

// ---------- صفحة المكان ----------
async function showPlace(it, move) {
  const p = it.p, s = isSaved(p), tok = {}; showPlace.tok = tok; setPin(p); clearRoute(); $('#q').value = it.kind === 'pin' ? '' : it.name; $('#s-clear').hidden = !$('#q').value;
  const t = sun(p), nearK = k => INDEX.filter(x => x.kind === k).reduce((a, x) => { const d = hav(p, x.p); return d < a[0] ? [d, x] : a; }, [Infinity, null]), fuel = nearK('fuel'), hosp = nearK('hospital');
  const near = [fuel, hosp].filter(x => x[1]);
  panel('place', `<h2>${esc(it.name)}</h2><p class="mut">${esc(sub(it))}${gps ? ` · ${km(hav(gps.p, p))} ${dirName(bearing(gps.p, p))}` : ''}</p>
  <div class="acts"><button class="main" data-a="dir">${icon('directions')}الاتجاهات</button><button data-a="save">${icon('bookmark')}${s ? 'محفوظ' : 'حفظ'}</button><button data-a="share">${icon('share')}مشاركة</button><button data-a="copy">${icon('copy')}نسخ</button></div>
  <div class="facts"><div><small>الإحداثيات</small><b class="ltr">${dec(p)}</b></div><div><small>الارتفاع</small><b id="f-el">…</b></div><div><small>الشروق</small><b>${t.rise}</b></div><div><small>الغروب</small><b>${t.set}</b></div></div>
  <div id="f-road"></div><div id="f-wx"></div>
  <h3>الأقرب إليه</h3>${near.map(([d, x], i) => `<button class="row" data-a="near" data-i="${i}">${dot(x.kind)}<span><b>${esc(x.name)}</b><small>${esc(KIND(x.kind)[0])}</small></span><em>${km(d)}</em></button>`).join('')}
  <p class="mut" style="font-size:13px"><span class="ltr">${esc(dms(p))}</span></p>`, {
    dir: () => openRoute([null, { name: it.name, p }]), copy: () => copy(dec(p)), share: () => share(it),
    save: () => { if (isSaved(p)) { KV.set('places', places().filter(x => x !== isSaved(p))); toast('أُزيل من المحفوظات'); drawSaved(); showPlace(it); } else savePlace(it); },
    near: e => showPlace(near[+e.dataset.i][1], true),
  });
  if (move) fly(p, ({ city: 10, town: 11.5, wadi: 11, dune: 10, reserve: 9 })[it.kind] ?? 13);
  const live = () => showPlace.tok === tok && view === 'place';
  elevation(...p).then(h => live() && ($('#f-el').textContent = h == null ? 'غير متاح' : `${h.toLocaleString('en')} م`), () => live() && ($('#f-el').textContent = 'غير متاح'));
  rpc('nearest', { lon: p[0], lat: p[1] }).then(r => { if (live()) $('#f-road').innerHTML = !r ? '' : `${r.military ? `<div class="note">${icon('warn')}<span>أقرب طريق يمر بمنطقة عسكرية أو محظورة.</span></div>` : ''}<h3>الوصول</h3><p>${r.dist < 40 ? `يقع على ${esc(r.name || r.cls)}` : `أقرب طريق: ${esc(r.name || r.cls)} على بعد ${km(r.dist)} ${dirName(r.bearing)}`} (${KTXT[r.kind]}).</p>`; }).catch(() => { });
  if (!IN_CLAUDE && navigator.onLine) weather(p).then(w => live() && w && ($('#f-wx').innerHTML = w)).catch(() => { });
}
async function weather(p) {
  const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${p[1].toFixed(1)}&longitude=${p[0].toFixed(1)}&current=temperature_2m,wind_speed_10m,wind_gusts_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_gusts_10m_max&timezone=Asia%2FRiyadh&forecast_days=3`); if (!r.ok) return '';
  const w = await r.json(), d = w.daily, R = Math.round, wet = d.precipitation_sum.some((x, i) => x >= 5 || d.precipitation_probability_max[i] >= 50), windy = d.wind_gusts_10m_max.some(x => x >= 50);
  return `<h3>الطقس</h3>${wet ? `<div class="note">${icon('rain')}<span>أمطار محتملة خلال ثلاثة أيام. لا تخيّم في بطون الأودية ولا تقطع السيول.</span></div>` : ''}${windy ? `<div class="note">${icon('wind')}<span>هبّات قوية متوقعة قد تثير الغبار وتحد من الرؤية.</span></div>` : ''}<p>الآن ${R(w.current.temperature_2m)}°، رياح ${R(w.current.wind_speed_10m)} كم/س.</p>` + ['اليوم', 'غداً', 'بعد غد'].map((n, i) => `<div class="row"><span><b>${n}</b></span><em>${R(d.temperature_2m_min[i])}° إلى ${R(d.temperature_2m_max[i])}°</em><em>مطر ${R(d.precipitation_probability_max[i] ?? 0)}%</em><em>هبّات ${R(d.wind_gusts_10m_max[i])}</em></div>`).join('') + `<p class="mut" style="font-size:13px">المصدر: Open-Meteo</p>`;
}
function savePlace(it) {
  panel('save', `<h2>حفظ المكان</h2><p class="mut ltr">${dec(it.p)}</p><input class="num" style="width:100%;text-align:start;padding:0 12px" id="sv" aria-label="اسم المكان" value="${esc(it.kind === 'pin' ? '' : it.name)}" placeholder="اسم المكان، مثل: مخيم الشتاء"><div class="btns"><button class="btn main" data-a="ok">حفظ</button><button class="btn" data-a="no">إلغاء</button></div>`, {
    ok: () => { const name = $('#sv').value.trim() || 'نقطة محفوظة'; KV.set('places', [{ id: Date.now(), name, p: it.p }, ...places()]); drawSaved(); toast('حُفظ المكان'); showPlace({ ...it, name, kind: 'saved' }); }, no: () => showPlace(it),
  }); $('#sv').focus();
}
async function share(it) {
  const own = IN_CLAUDE ? '' : `\n${APP ? 'https://timai75.github.io/doroob/' : location.origin + location.pathname}#p=${it.p[1].toFixed(5)},${it.p[0].toFixed(5)}`, text = `${it.name}\n${decTxt(it.p)}\nhttps://maps.google.com/?q=${it.p[1].toFixed(5)},${it.p[0].toFixed(5)}${own}`;
  return shareText(text);
}
async function shareText(text) {
  if (APP) return APP.share(text);
  if (navigator.share && !IN_CLAUDE) try { return await navigator.share({ text }); } catch (e) { if (e.name === 'AbortError') return; }
  copy(text);
}

// ---------- الاتجاهات ----------
const R = { pts: [null, null], res: [], cur: 0, marks: [] };
function clearRoute() { R.res = []; R.marks.forEach(m => m.remove()); R.marks = []; setData('route', fc()); setData('alt', fc()); hover(null); }
function openRoute(pts) { R.pts = pts; if (!pts[0] && gps) pts[0] = { name: 'موقعي', p: gps.p, me: true }; setPin(null); setCat(null); routeForm(); if (R.pts.every(Boolean)) calc(); else { const i = R.pts.findIndex(x => !x); pickPoint(i); } }
const pickPoint = i => startPick(i === 0 ? 'نقطة الانطلاق' : i === R.pts.length - 1 ? 'الوجهة' : 'نقطة توقف', it => { R.pts[i] = { name: it.kind === 'pin' && !it.name.startsWith('موقعي') ? dec(it.p) : it.name, p: it.p }; routeForm(); const n = R.pts.findIndex(x => !x); n < 0 ? calc() : pickPoint(n); });
function routeForm(extra = '') {
  $('#q').value = ''; $('#s-clear').hidden = true;
  const wps = R.pts.map((w, i) => `<div class="wp"><i class="${i === R.pts.length - 1 ? 'end' : ''}"></i><button class="f ${w ? '' : 'e'}" data-a="pt" data-i="${i}">${w ? esc(w.name) : i ? 'اختر الوجهة' : 'اختر نقطة الانطلاق'}</button>${R.pts.length > 2 ? `<button class="ib" data-a="rm" data-i="${i}" aria-label="حذف النقطة">${icon('x')}</button>` : ''}</div>`).join('');
  panel('route', `<div class="head"><div>${wps}</div><button class="ib" data-a="swap" aria-label="عكس الاتجاه">${icon('swap')}</button></div>
  <button class="btn" data-a="add" style="min-height:40px;font-size:14px">${icon('plus')}إضافة توقف</button>
  <div class="seg">${[['sedan', 'صغيرة', 'car'], ['suv', 'SUV', 'suv'], ['4x4', 'دفع رباعي', 'truck']].map(([k, n, i]) => `<button data-a="veh" data-k="${k}" class="${opt.vehicle === k ? 'on' : ''}">${icon(i)}${n}</button>`).join('')}</div><div id="res">${extra}</div>`, {
    pt: e => pickPoint(+e.dataset.i), rm: e => { R.pts.splice(+e.dataset.i, 1); routeForm(); calc(); }, swap: () => { R.pts.reverse(); routeForm(); calc(); }, add: () => { R.pts.splice(R.pts.length - 1, 0, null); pickPoint(R.pts.length - 2); }, veh: e => { opt.vehicle = e.dataset.k; saveOpt(); routeForm(); calc(); },
  });
}
const MODES = [['fast', 'الأسرع'], ['wild', 'بري أكثر'], ['short', 'الأقصر']];
const ERR = { far: 'لا يوجد طريق مسجّل قرب إحدى النقاط (ضمن 60 كم).', split: 'لا يوجد اتصال مسجّل بين النقاط يناسب هذه السيارة. جرّب «دفع رباعي».', none: 'لم أجد مساراً متصلاً بين النقاط يناسب هذه السيارة.' };
let calcTok = 0;
async function calc() {
  if (!R.pts.every(Boolean)) return; const tok = ++calcTok; clearRoute();
  R.pts.forEach((w, i) => { const e = document.createElement('div'); e.className = 'pin'; e.innerHTML = icon('pin'); if (i < R.pts.length - 1) e.style.color = e.firstChild.style.fill = COLORS.paved; R.marks.push(new ml.Marker({ element: e, anchor: 'bottom' }).setLngLat(w.p).addTo(map)); });
  $('#res').innerHTML = `<p class="mut">يحسب المسار داخل جهازك…</p><progress id="gprog" max="1" value="0"></progress>`; fit(R.pts.map(w => w.p));
  const res = []; let err;
  try {
    for (const [mode, title] of MODES) {
      const r = await rpc('route', { points: R.pts.map(w => w.p), vehicle: opt.vehicle, mode, avoid: { sand: opt.noSand, military: opt.noMil } }); if (tok !== calcTok) return;
      if (r.error) { err = r.error; break; }
      const same = res.find(x => Math.abs(x.summary.dist - r.summary.dist) < 150 && Math.abs(x.summary.time - r.summary.time) < 60); if (!same) res.push({ ...r, title });
    }
  } catch (e) { if (tok === calcTok && $('#res')) { $('#res').innerHTML = `<div class="note">${icon('warn')}<span>تعذّر تحميل شبكة الطرق. اتصل بالإنترنت مرة واحدة لتنزيلها ثم تعمل بلا شبكة.</span></div>`; } console.error(e); return; }
  if (view !== 'route') return;
  if (err) { $('#res').innerHTML = `<div class="note">${icon('warn')}<span>${ERR[err] ?? 'تعذّر حساب المسار.'}</span></div>` + avoidRows(); bindRes(); return; }
  R.res = res; selectRoute(0);
}
const segsFC = r => fc(r.segs.map(s => line(r.coords.slice(s.from, s.to + 1), { k: s.kind })).filter(f => f.geometry.coordinates.length > 1));
const shareBar = s => `<div class="bar">${['paved', 'rough', 'track', 'gap'].filter(k => s[k] > 20).map(k => `<i class="${k}" style="width:${s[k] / s.dist * 100}%"></i>`).join('')}</div>`;
const avoidRows = () => `<h3>خيارات المسار</h3><label class="tg"><span>تجنّب الرمال</span><input type="checkbox" id="o-sand" data-a="sand" ${opt.noSand ? 'checked' : ''}></label><label class="tg"><span>تجنّب المناطق العسكرية والمحظورة</span><input type="checkbox" id="o-mil" data-a="mil" ${opt.noMil ? 'checked' : ''}></label>`;
function fuelAlong(r) { // محطات ضمن 2.5 كم وأطول مسافة بلا وقود
  const c = r.coords, cum = [0]; for (let i = 1; i < c.length; i++) cum.push(cum[i - 1] + hav(c[i - 1], c[i])); r.cum = cum;
  const grid = new Map(), key = (x, y) => Math.floor(x * 20) + ':' + Math.floor(y * 20); INDEX.forEach(f => { if (f.kind === 'fuel') { const k = key(...f.p); grid.has(k) ? grid.get(k).push(f) : grid.set(k, [f]); } });
  const best = new Map(); let lastD = -1e9;
  for (let i = 0; i < c.length; i++) { if (cum[i] - lastD < 300 && i < c.length - 1) continue; lastD = cum[i]; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const f of grid.get(key(c[i][0] + a / 20, c[i][1] + b / 20)) ?? []) { const d = hav(c[i], f.p); if (d < 2500 && d < (best.get(f)?.d ?? 1e9)) best.set(f, { d, at: cum[i], f }); } }
  const list = [...best.values()].sort((a, b) => a.at - b.at), stops = [0, ...list.map(x => x.at), cum.at(-1)]; let gap = 0; for (let i = 1; i < stops.length; i++) gap = Math.max(gap, stops[i] - stops[i - 1]);
  return { list, gap };
}
function selectRoute(i) {
  R.cur = i; const r = R.res[i], s = r.summary; setData('alt', fc(R.res.flatMap((x, j) => j === i ? [] : [line(x.coords, { i: j })]))); setData('route', segsFC(r)); fit(r.coords);
  r.fuel ??= fuelAlong(r); const f = r.fuel, W = [];
  if (s.gap > 200) W.push(['compass', `${km(s.gap)} من الرحلة خارج أي مسار مرسوم. الخط المنقّط اتجاه مباشر فقط، فقد تعترضه جروف أو أودية.`]);
  if (f.gap / 1000 > opt.range * .8) W.push(['fuel', `أطول مسافة دون محطة مسجّلة: ${km(f.gap)}، ومدى خزانك ${opt.range} كم. احمل وقوداً إضافياً.`]);
  if (s.military) W.push(['warn', 'يمر المسار بمنطقة عسكرية أو محظورة. تحقق من السماح بالمرور قبل الانطلاق.']);
  if (s.private) W.push(['warn', 'يمر جزء من المسار بطريق مسجّل كخاص أو مغلق.']);
  if (s.wadi > 0) W.push(['wadi', `يقطع الجزء غير المعبّد مجاري أودية وشعاب نحو ${s.wadi} مرة. لا تعبرها وقت المطر.`]);
  if (s.reserve) W.push(['reserve', 'يمر المسار بمحمية. قد يلزم تصريح للدخول أو التخييم.']);
  const st = r.steps.map((x, j) => `<button class="row" data-a="step" data-i="${j}">${icon(x.icon)}<span>${esc(x.text)}</span>${x.dist > 30 ? `<em>${km(x.dist)}</em>` : ''}</button>`).join('');
  $('#res').innerHTML = R.res.map((x, j) => `<button class="opt ${j === i ? 'on' : ''}" data-a="opt" data-i="${j}"><div class="t"><b>${dur(x.summary.time)}</b><span>${km(x.summary.dist)}</span><em>${x.title}</em></div>${shareBar(x.summary)}<div class="key">${['paved', 'rough', 'track', 'gap'].filter(k => x.summary[k] > 20).map(k => `<span><i class="${k}"></i>${KTXT[k]} ${km(x.summary[k])}</span>`).join('')}</div></button>`).join('') + `
  <div class="btns"><button class="btn main" data-a="go">${icon(IN_CLAUDE ? 'play' : 'start')}${IN_CLAUDE ? 'محاكاة القيادة' : 'ابدأ'}</button>${IN_CLAUDE ? '' : `<button class="btn" data-a="sim">${icon('play')}محاكاة</button>`}<button class="btn" data-a="gpx">${icon('download')}GPX</button><button class="btn" data-a="keep">${icon('bookmark')}حفظ</button></div>
  <button class="row" data-a="plan">${icon('flag')}<span><b>أرسل خطة الرحلة لأهلك</b><small>وجهتك وموعد عودتك ومتى يطلبون النجدة</small></span></button>
  ${W.map(w => `<div class="note">${icon(w[0])}<span>${w[1]}</span></div>`).join('')}
  <div class="facts"><div><small>صعود / نزول</small><b>${Math.round(s.up).toLocaleString('en')} / ${Math.round(s.down).toLocaleString('en')} م</b></div><div><small>رمال</small><b>${s.sand > 100 ? km(s.sand) : 'لا شيء مسجّل'}</b></div><div><small>محطات على الطريق</small><b>${f.list.length}</b></div><div><small>أطول مسافة بلا وقود</small><b>${km(f.gap)}</b></div></div>
  <h3>الارتفاع على طول الطريق</h3><svg class="elev" id="elev" role="img" aria-label="مخطط الارتفاع"></svg>
  ${f.list.length ? `<h3>محطات الوقود</h3>${f.list.slice(0, 12).map((x, j) => `<button class="row" data-a="fu" data-i="${j}">${dot('fuel')}<span><b>${esc(x.f.name)}</b><small>بعد ${km(x.at)} من الانطلاق</small></span></button>`).join('')}` : ''}
  ${avoidRows()}<h3>خطوات الطريق</h3>${st}<p class="mut" style="font-size:13px">الأوقات تقديرية حسب نوع الطريق والسطح والميل، ولا تشمل الزحام أو إغلاق الطرق.</p>`;
  bindRes({ opt: e => selectRoute(+e.dataset.i), go: () => IN_CLAUDE ? startNav(r, true) : startNav(r, false), sim: () => startNav(r, true), gpx: () => saveFile(fname(R.pts.at(-1).name), gpx(R.pts.at(-1).name, r.coords, R.pts)), keep: () => { KV.set('tracks', [{ id: Date.now(), name: `${R.pts[0].name} إلى ${R.pts.at(-1).name}`, coords: r.coords, dist: s.dist, kind: 'route' }, ...tracks()]); toast('حُفظ المسار في «رحلاتي»'); }, plan: () => SOS.showPlan(() => { routeForm(); R.res.length ? (calcMarks(), selectRoute(R.cur)) : calc(); }), step: e => fly(r.coords[r.steps[+e.dataset.i].i], 14), fu: e => fly(f.list[+e.dataset.i].f.p, 14) });
  profile(r);
}
function bindRes(on = {}) { on = { sand: e => { opt.noSand = e.checked; saveOpt(); calc(); }, mil: e => { opt.noMil = e.checked; saveOpt(); calc(); }, ...on }; for (const el of document.querySelectorAll('#res [data-a]')) if (on[el.dataset.a]) el.addEventListener(el.matches('input') ? 'change' : 'click', () => on[el.dataset.a](el)); }
let hv; function hover(p) { if (!p) { hv?.remove(); hv = null; return; } if (!hv) { const e = document.createElement('div'); e.className = 'me'; e.style.background = '#9b2335'; hv = new ml.Marker({ element: e }).setLngLat(p).addTo(map); } hv.setLngLat(p); }
const at = (c, cum, d) => { let a = 0, b = cum.length - 1; while (b - a > 1) { const m = a + b >> 1; cum[m] <= d ? a = m : b = m; } const s = cum[b] - cum[a], t = s ? (d - cum[a]) / s : 0; return [c[a][0] + t * (c[b][0] - c[a][0]), c[a][1] + t * (c[b][1] - c[a][1])]; };
async function profile(r) {
  const T = r.cum.at(-1), N = 140, z = T > 150000 ? 9 : 10, P = Array.from({ length: N + 1 }, (_, i) => at(r.coords, r.cum, T * i / N)); let H;
  try { H = r.elev ??= await Promise.all(P.map(p => elevation(p[0], p[1], z))); } catch { return; } const svg = $('#elev'); if (!svg || R.res[R.cur] !== r || H.some(h => h == null)) return;
  const w = svg.clientWidth || 380, lo = Math.min(...H), hi = Math.max(...H, lo + 60), X = i => 2 + i / N * (w - 4), Y = h => 82 - (h - lo) / (hi - lo) * 62, d = H.map((h, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(h).toFixed(1)}`).join('');
  const txt = (x, y, a, t) => `<text x="${x}" y="${y}" text-anchor="${a}" font-size="13" fill="var(--mut)">${t}</text>`;
  svg.innerHTML = `<path d="${d}L${X(N)} 84L${X(0)} 84Z" fill="var(--acc)" opacity=".16"/><path d="${d}" fill="none" stroke="var(--acc)" stroke-width="2"/><line id="hl" y1="16" y2="84" stroke="var(--ink)" visibility="hidden"/>${txt(2, 12, 'start', `${Math.min(...H)}–${Math.max(...H)} m`)}<text id="ht" x="${w - 2}" y="12" text-anchor="end" font-size="13" font-weight="600" fill="var(--ink)"></text>${txt(2, 100, 'start', '0')}${txt(w - 2, 100, 'end', `${Math.round(T / 1000)} km`)}`;
  svg.onpointermove = e => { const i = Math.max(0, Math.min(N, Math.round((e.offsetX - 2) / (w - 4) * N))); hover(P[i]); const l = $('#hl'); l.setAttribute('x1', X(i)); l.setAttribute('x2', X(i)); l.setAttribute('visibility', 'visible'); $('#ht').textContent = `${H[i]} m · ${Math.round(T * i / N / 1000)} km`; }; svg.onpointerleave = () => { hover(null); $('#hl')?.setAttribute('visibility', 'hidden'); };
}

// ---------- الملاحة ----------
let nav = null, wake = null;
const hush = () => APP ? APP.hush() : window.speechSynthesis?.cancel(), awake = on => APP?.keepAwake(on);
const say = t => { if (!opt.voice) return; if (APP) return APP.speak(t); if (!window.speechSynthesis) return; try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = 'ar-SA'; speechSynthesis.speak(u); } catch { /* الصوت غير متاح */ } };
function startNav(r, sim) {
  if (!sim && !gps) { locate(true); return toast('انتظر تحديد موقعك ثم اضغط «ابدأ» مرة أخرى'); }
  if (!r.cum) { r.cum = [0]; for (let i = 1; i < r.coords.length; i++) r.cum.push(r.cum[i - 1] + hav(r.coords[i - 1], r.coords[i])); }
  const sheet = nav && document.body.classList.contains('open'); // صفحة الطوارئ مفتوحة وأُعيد الحساب
  nav = { r, sim, i: 0, d: 0, off: 0, said: new Set(), follow: true, x: 4, speed: 0, dest: r.track ? null : R.pts.at(-1), via: r.track ? [] : R.pts.slice(1, -1).map(w => ({ ...w })), t: performance.now() };
  R.marks.forEach(m => m.remove()); R.marks = []; setData('alt', fc()); setData('route', segsFC(r)); hover(null); document.body.classList.add('nav'); syncAds(); if (!sheet) { document.body.classList.remove('open'); $('#panel').hidden = true; } $('#navtop').hidden = $('#navbot').hidden = false;
  awake(true); if (APP && opt.voice && !APP.canSpeak()) toast('لا يوجد صوت عربي على جهازك. نزّله من إعدادات تحويل النص إلى كلام.', 6000);
  if (!sim) { navigator.wakeLock?.request('screen').then(w => wake = w, () => { }); locate(true); navUpdate(gps.p, gps.speed); } else simTick();
}
function simTick() {
  if (!nav?.sim) return; const n = nav, now = performance.now(), dt = Math.min(.2, (now - n.t) / 1000); n.t = now; const total = n.r.cum.at(-1);
  if (!n.pause) { const seg = n.r.segs.find(s => n.i >= s.from && n.i < s.to) ?? n.r.segs[0]; n.speed = { paved: 27, rough: 12, track: 9, gap: 3 }[seg.kind]; n.d = Math.min(total, n.d + n.speed * n.x * dt); navUpdate(at(n.r.coords, n.r.cum, n.d), n.speed); }
  if (nav === n) setTimeout(simTick, 60);
}
function navUpdate(p, speed) {
  const n = nav, { coords: c, cum, steps } = n.r; let best = Infinity, bi = n.i, bd = n.d; const k = Math.cos(p[1] * Math.PI / 180);
  if (n.sim) { let i = n.i; while (i < cum.length - 2 && cum[i + 1] <= n.d) i++; bi = i; best = 0; }
  else { // أقرب نقطة أمامية على المسار، ثم بحث شامل عند الابتعاد
    const scan = (a, b) => { for (let i = a; i < b; i++) { const ax = (c[i][0] - p[0]) * k, ay = c[i][1] - p[1], dx = (c[i + 1][0] - c[i][0]) * k, dy = c[i + 1][1] - c[i][1], L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0, d = Math.hypot(ax + t * dx, ay + t * dy) * 111195; if (d < best) { best = d; bi = i; bd = cum[i] + t * (cum[i + 1] - cum[i]); } } };
    let e = n.i; while (e < c.length - 1 && cum[e] < n.d + 3000) e++; let s = n.i; while (s > 0 && cum[s] > n.d - 200) s--; scan(s, e); if (best > 80) { best = Infinity; scan(0, c.length - 1); }
  }
  n.i = bi; n.d = bd; n.p = p; n.speed = speed ?? 0; const total = cum.at(-1), left = total - n.d;
  let j = steps.findIndex(s => cum[s.i] > n.d + 5); if (j < 0) j = steps.length - 1; const s = steps[j], to = Math.max(0, cum[s.i] - n.d), seg = n.r.segs.find(q => n.i >= q.from && n.i < q.to);
  n.via = n.via.filter(w => hav(w.p, p) > 150);
  const lim = seg?.kind === 'paved' ? 60 : 130; if (!n.sim && best > lim) n.off++; else n.off = 0;
  const near = (speed ?? 0) > 15 ? 600 : 200; if (to < near && to > 30 && !n.said.has(j)) { n.said.add(j); say(`بعد ${Math.round(to / 50) * 50} متر، ${s.text}`); } if (to < 30 && !n.said.has('n' + j)) { n.said.add('n' + j); say(s.text); }
  const T = n.r.summary?.time, rem = T ? T * left / total : left / 8.5, eta = new Date(Date.now() + rem * 1000), nx = steps[j + 1];
  $('#navtop').innerHTML = `${n.off > 2 ? `<div class="off">خرجت عن المسار بمقدار ${km(best)}، اتجه ${dirName(bearing(p, c[bi]))}</div>` : ''}<div class="m">${icon(s.icon)}<div><b>${km(to)}</b><span>${esc(s.text)}</span></div></div>${nx ? `<div class="n">ثم ${icon(nx.icon)}<span style="font-size:14px">${esc(nx.text)}</span></div>` : ''}`;
  const bot = $('#navbot'); if (!bot.firstChild) { bot.innerHTML = `<div class="g">${['كم/س', 'المتبقي', 'الوصول', 'السطح'].map(t => `<div><b></b><small>${t}</small></div>`).join('')}</div>${n.sim ? `<button class="ib" id="n-x" aria-label="سرعة المحاكاة"></button>` : ''}<button class="ib" id="n-v" aria-label="الصوت"></button><button class="ib main" id="n-s" aria-label="إنهاء الملاحة">${icon('x')}</button>`; $('#n-s').onclick = stopNav; $('#n-v').onclick = () => { opt.voice = !opt.voice; saveOpt(); hush(); $('#n-v').innerHTML = icon(opt.voice ? 'volume' : 'mute'); }; $('#n-v').innerHTML = icon(opt.voice ? 'volume' : 'mute'); if (n.sim) { const b = $('#n-x'); b.innerHTML = '<b>4×</b>'; b.onclick = () => { n.x = { 4: 20, 20: 80, 80: 4 }[n.x]; b.innerHTML = `<b>${n.x}×</b>`; }; } }
  [Math.round((speed ?? 0) * 3.6), km(left), clock(eta), seg ? { paved: 'معبّد', rough: 'ترابي', track: 'بري', gap: 'بلا مسار' }[seg.kind] : 'أثر'].forEach((v, q) => { const b = bot.querySelectorAll('.g b')[q]; if (b.textContent !== String(v)) b.textContent = v; });
  const ahead = at(c, cum, Math.min(total, n.d + 60)), hd = hav(p, ahead) > 5 && best < lim ? bearing(p, ahead) : gps?.heading ?? n.h ?? 0; n.h = n.h == null ? hd : (n.h + (((hd - n.h + 540) % 360) - 180) * (n.sim ? .12 : .6) + 360) % 360;
  drawMe(p, n.h, true); if (n.follow) map.jumpTo({ center: p, bearing: n.h, pitch: 50, zoom: n.zoom ??= 14.5, padding: { top: innerHeight * .35, bottom: 0, left: 0, right: 0 } });
  if (left < 25) { toast('وصلت إلى وجهتك'); say('وصلت إلى وجهتك'); return stopNav(); }
  if (n.off > 4 && n.dest && !n.busy) { n.busy = true; const mode = n.r.mode ?? 'fast'; rpc('route', { points: [p, ...n.via.map(w => w.p), n.dest.p], vehicle: opt.vehicle, mode, avoid: { sand: opt.noSand, military: opt.noMil } }).then(r => { if (nav !== n) return; if (r.error) { n.busy = false; n.off = 0; return; } say('أُعيد حساب المسار'); toast('أُعيد حساب المسار'); const via = n.via; startNav(r, false); nav.via = via; }).catch(() => n.busy = false); }
}
function stopNav() { const n = nav, sos = document.body.classList.contains('open') && SAFE_VIEWS.includes(view); nav = null; wake?.release?.(); wake = null; hush(); awake(!!rec); document.body.classList.remove('nav'); syncAds(); $('#navtop').hidden = $('#navbot').hidden = true; $('#navbot').innerHTML = ''; map.easeTo({ pitch: opt.terrain ? 60 : 0, bearing: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 } }); if (n.sim) { if (gps) drawMe(gps.p, gps.heading); else { me?.remove(); me = null; } } if (n.r.track) { setData('route', fc()); showTrips(); } else { routeForm(); R.res.length ? (calcMarks(), selectRoute(R.cur)) : calc(); } if (sos) SOS.showSOS(close); }
const calcMarks = () => R.pts.forEach(w => { const e = document.createElement('div'); e.className = 'pin'; e.innerHTML = icon('pin'); R.marks.push(new ml.Marker({ element: e, anchor: 'bottom' }).setLngLat(w.p).addTo(map)); });

// ---------- الموقع وتسجيل الرحلة ----------
let watch = null, follow = false;
function drawMe(p, h, arrow = false) {
  const has = arrow || h != null; if (me && me._arrow !== has) { me.remove(); me = null; }
  if (!me) { const e = document.createElement('div'); e.className = has ? 'me arrow' : 'me'; if (has) e.innerHTML = '<svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="20" fill="#fff"/><path d="M22 7l11 27-11-7-11 7z" fill="#1a73e8"/></svg>'; me = new ml.Marker({ element: e, rotationAlignment: 'map', pitchAlignment: has ? 'map' : 'auto' }).setLngLat(p).addTo(map); me._arrow = has; }
  me.setLngLat(p).setRotation(h ?? 0);
}
function locate(quiet) {
  if (IN_CLAUDE) return toast('تحديد الموقع لا يعمل داخل صفحة Claude. يعمل عند فتح التطبيق من موقعه الخاص على جوالك.', 6000);
  if (!navigator.geolocation) return toast('جهازك لا يدعم تحديد الموقع'); follow = !quiet; if (gps && !quiet) map.flyTo({ center: gps.p, zoom: Math.max(13, map.getZoom()), padding: pad() }); if (watch != null) return;
  $('#c-loc').classList.add('on'); let first = !gps;
  watch = navigator.geolocation.watchPosition(({ coords: c, timestamp }) => {
    gps = { p: [c.longitude, c.latitude], acc: c.accuracy, speed: c.speed ?? 0, heading: c.speed > 1 && isFinite(c.heading) ? c.heading : null, alt: c.altitude, t: timestamp };
    if (rec && !rec.pause && !APP) recPoint(); if (nav && !nav.sim) return navUpdate(gps.p, gps.speed); if (nav) return; drawMe(gps.p, gps.heading);
    if (first && follow) { first = false; fly(gps.p, 13); } else if (follow) map.easeTo({ center: gps.p });
  }, e => { if (e.code !== 1 && gps && Date.now() - gps.t < 30000) return; toast(e.code === 1 ? 'اسمح للمتصفح بالوصول إلى موقعك من إعداداته' : 'تعذّر تحديد الموقع، تأكد من تفعيل GPS والوقوف في مكان مكشوف'); if (e.code === 1) { navigator.geolocation.clearWatch(watch); watch = null; $('#c-loc').classList.remove('on'); } }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 30000 });
}
let rec = null, recT;
function drainRec() { // نقاط الخدمة الأصلية، وتشمل ما سُجّل والشاشة مقفلة
  for (const [x, y, alt, speed, acc, t] of JSON.parse(APP.drainTrack())) if (!rec.pause) recPoint({ p: [x, y], alt, speed, acc, t });
}
function recPoint(gps_ = gps) { const gps = gps_, c = rec.coords, l = c.at(-1), p = [...gps.p.map(v => +v.toFixed(6)), gps.alt == null ? null : Math.round(gps.alt), gps.t]; if (gps.acc > 50 || l && hav(l, p) < 5) return; if (l) rec.dist += hav(l, p); rec.max = Math.max(rec.max, gps.speed); c.push(p); if (c.length > 1) setData('rec', fc([line(c)])); if (c.length % 5 === 0) KV.set('rec', rec); }
function startRec(resume) {
  if (IN_CLAUDE) return locate(); rec = resume ?? { start: Date.now(), dist: 0, max: 0, coords: [], pause: false }; locate(true); APP?.startTrack(!resume); document.body.classList.add('rec'); navigator.wakeLock?.request('screen').catch(() => { }); const b = $('#recbar'); b.hidden = false;
  b.innerHTML = `<div class="g"><div><b id="r-t"></b><small>الزمن</small></div><div><b id="r-d"></b><small>المسافة</small></div><div><b id="r-s"></b><small>كم/س</small></div></div><button class="ib" id="r-p" aria-label="إيقاف مؤقت">${icon('pause')}</button><button class="ib main" id="r-e" aria-label="إنهاء التسجيل">${icon('stop')}</button>`;
  $('#r-p').onclick = () => { rec.pause = !rec.pause; $('#r-p').innerHTML = icon(rec.pause ? 'play' : 'pause'); }; $('#r-e').onclick = endRec; clearInterval(recT);
  const tick = () => { if (APP) drainRec(); const s = Math.floor((Date.now() - rec.start) / 1000); $('#r-t').textContent = `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; $('#r-d').textContent = km(rec.dist); $('#r-s').textContent = Math.round((gps?.speed ?? 0) * 3.6); }; tick(); recT = setInterval(tick, 1000);
}
function endRec() { if (APP) { drainRec(); APP.stopTrack(); } const r = rec; rec = null; clearInterval(recT); $('#recbar').hidden = true; document.body.classList.remove('rec'); KV.set('rec', null); setData('rec', fc()); if (r.coords.length < 2) return toast('لم تُسجّل نقاط كافية'); const t = { id: Date.now(), name: `رحلة ${new Date(r.start).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long' })}`, coords: r.coords, dist: r.dist, max: r.max, time: Date.now() - r.start, kind: 'rec' }; KV.set('tracks', [t, ...tracks()]); showTrip(t); }

// ---------- رحلاتي ----------
function showTrips() {
  const T = tracks(), P = places();
  panel('trips', `<h2>رحلاتي وأماكني</h2><div class="btns"><button class="btn main" data-a="rec">${icon('record')}تسجيل رحلة</button><button class="btn" data-a="imp">${icon('upload')}استيراد GPX / KML</button></div>
  <h3>المسارات</h3>${T.map((t, i) => `<button class="row" data-a="t" data-i="${i}">${icon(t.kind === 'rec' ? 'footprints' : 'directions')}<span><b>${esc(t.name)}</b><small>${km(t.dist)}</small></span></button>`).join('') || '<p class="mut">سجّل رحلتك ليبقى أثرك محفوظاً، ثم ارجع عليه من الطريق نفسه.</p>'}
  <h3>الأماكن المحفوظة</h3>${P.map((s, i) => itemRow({ name: s.name, kind: 'saved', p: s.p }, i, gps?.p)).join('') || '<p class="mut">اضغط مطولاً على الخريطة ثم «حفظ» لإضافة مكان.</p>'}${P.length ? `<div class="btns"><button class="btn" data-a="exp">${icon('download')}تصدير الأماكن GPX</button></div>` : ''}`,
    { rec: () => { if (!rec) { close(); startRec(); } }, imp: () => $('#file').click(), t: e => showTrip(T[+e.dataset.i]), item: e => showPlace({ name: P[+e.dataset.i].name, kind: 'saved', p: P[+e.dataset.i].p }, true), exp: () => saveFile('masalik-places.gpx', gpx('', [], P)) });
}
function showTrip(t) {
  setData('rec', fc([line(t.coords)])); fit(t.coords);
  panel('trip', `<h2>${esc(t.name)}</h2><div class="facts"><div><small>المسافة</small><b>${km(t.dist)}</b></div><div><small>${t.time ? 'المدة' : 'النقاط'}</small><b>${t.time ? dur(t.time / 1000) : t.coords.length.toLocaleString('en')}</b></div>${t.max ? `<div><small>أعلى سرعة</small><b>${Math.round(t.max * 3.6)} كم/س</b></div><div><small>متوسط السرعة</small><b>${Math.round(t.dist / t.time * 3600)} كم/س</b></div>` : ''}</div>
  <div class="btns"><button class="btn main" data-a="fwd">${icon('start')}اتبع المسار</button><button class="btn" data-a="back">${icon('uturn')}ارجع على الأثر</button></div><div class="btns"><button class="btn" data-a="gpx">${icon('download')}GPX</button><button class="btn" data-a="del">${icon('trash')}حذف</button></div>`, {
    fwd: () => followTrack(t, false), back: () => followTrack(t, true), gpx: () => saveFile(fname(t.name), gpx(t.name, t.coords)),
    del: e => { if (e.dataset.sure) { KV.set('tracks', tracks().filter(x => x.id !== t.id)); setData('rec', fc()); showTrips(); } else { e.dataset.sure = 1; e.innerHTML = 'اضغط مرة أخرى للحذف'; } },
  });
}
function followTrack(t, rev) { const c = t.coords.map(q => [q[0], q[1]]).filter((q, i, a) => !i || hav(q, a[i - 1]) > 1); if (rev) c.reverse(); setData('rec', fc()); startNav({ track: true, coords: c, segs: [{ kind: 'track', from: 0, to: c.length - 1 }], steps: [{ icon: 'flag', text: rev ? 'نقطة البداية' : 'نهاية المسار', i: c.length - 1, dist: 0 }] }, IN_CLAUDE); }
$('#file').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try { const r = parseTrack(await f.text()); if (!r.tracks.length && !r.points.length) throw 0; const T = r.tracks.map((t, i) => ({ id: Date.now() + i, ...t, kind: 'gpx', dist: t.coords.reduce((a, c, j) => j ? a + hav(t.coords[j - 1], c) : 0, 0) })); KV.set('tracks', [...T, ...tracks()]); KV.set('places', [...r.points.map((w, i) => ({ id: Date.now() + 1000 + i, ...w })), ...places()]); drawSaved(); toast(`استُورد: ${T.length} مسار و${r.points.length} نقطة`); T[0] ? showTrip(T[0]) : (showTrips(), fit(r.points.map(w => w.p))); } catch { toast('لم أجد مسارات أو نقاطاً في الملف. الصيغ المدعومة: GPX وKML.'); }
};

// ---------- الطبقات ----------
const tg = (k, t, s) => `<label class="tg"><span>${t}${s ? `<small>${s}</small>` : ''}</span><input type="checkbox" id="l-${k}" data-a="lay" data-k="${k}" ${opt[k] ? 'checked' : ''}></label>`;
function showLayers() {
  panel('layers', `<h2>طبقات الخريطة</h2><div class="seg">${[['light', 'برّي', 'map'], ['dark', 'ليلي', 'moon'], ['sat', 'قمر صناعي', 'satellite']].map(([k, n, i]) => `<button data-a="base" data-k="${k}" class="${opt.base === k ? 'on' : ''}">${icon(i)}${n}</button>`).join('')}</div>
  ${tg('tracks', 'المسارات البرية')}${tg('wadi', 'الأودية والشعاب')}${tg('zones', 'المحميات والمناطق العسكرية')}${tg('poi', 'المعالم والخدمات')}${tg('shade', 'تظليل التضاريس')}${tg('terrain', 'تضاريس ثلاثية الأبعاد')}
  <h3>دليل الخطوط</h3><div class="key" style="font-size:14px"><span><i class="track"></i>مسار بري</span><span><i class="rough"></i>طريق غير معبّد</span><span><i style="background:#e27b2c"></i>طريق سريع</span><span><i style="background:#f7c96f"></i>طريق رئيسي</span><span><i style="background:#4b9ab0"></i>وادٍ</span></div>`, {
    base: e => { if (e.dataset.k === 'sat' && IN_CLAUDE) return toast('صور القمر الصناعي لا تُحمّل داخل صفحة Claude. تعمل عند فتح التطبيق من موقعه.', 6000); if (e.dataset.k === 'sat' && !navigator.onLine) return toast('صور القمر الصناعي تحتاج اتصالاً'); opt.base = e.dataset.k; restyle(); showLayers(); },
    lay: e => { opt[e.dataset.k] = e.checked; if (e.dataset.k === 'terrain') set3D(e.checked); else restyle(); },
  });
}
function set3D(on) { opt.terrain = on; saveOpt(); $('#c-3d').classList.toggle('on', on); map.setTerrain(on ? { source: 'dem', exaggeration: 1.6 } : null); map.easeTo({ pitch: on ? 60 : 0, zoom: on ? Math.max(9.5, map.getZoom()) : map.getZoom() }); }

// ---------- القائمة، الطوارئ، القياس، بلا شبكة ----------
function showMenu() {
  const r = (a, i, t, s) => `<button class="row" data-a="${a}">${icon(i)}<span><b>${t}</b><small>${s}</small></span></button>`;
  panel('menu', `<h2>مسالك البر</h2><p class="mut">خرائط البر في المملكة</p>${r('trips', 'footprints', 'رحلاتي وأماكني', 'تسجيل، استيراد GPX، والرجوع على الأثر')}${r('off', 'download', 'خرائط بلا شبكة', 'نزّل منطقتك قبل الخروج')}${r('meas', 'ruler', 'قياس المسافة', 'بين نقاط على الخريطة')}${r('sos', 'sos', 'الطوارئ', 'إرسال موقعك، إشارة ضوء وصوت، وأرقام النجدة')}${r('plan', 'flag', 'خطة الرحلة', 'أخبر أهلك بوجهتك وموعد عودتك')}${r('lay', 'layers', 'طبقات الخريطة', 'ليلي، قمر صناعي، ثلاثي الأبعاد')}${APP?.adPrivacy?.() ? r('adp', 'layers', 'خصوصية الإعلانات', 'غيّر موافقتك على الإعلانات المخصصة') : ''}
  <h3>سيارتي</h3><label class="tg"><span>مدى الخزان الممتلئ<small>لتنبيهك إذا طالت المسافة بين المحطات</small></span><input class="num" style="appearance:auto;width:90px;height:44px" type="number" inputmode="numeric" id="range" data-a="range" min="50" max="2000" value="${opt.range}"></label>${tg('voice', 'التوجيه الصوتي')}
  <h3>عن البيانات</h3><p class="mut" style="font-size:14px">الطرق والمسارات والمعالم من OpenStreetMap عبر Overture Maps (إصدار 16 ديسمبر 2026)، والارتفاعات من AWS Terrain Tiles. رسمها متطوعون، وقد تكون ناقصة أو تغيّرت على الأرض. الخريطة لا تغني عن الحذر ومرافقة سيارة ثانية.</p><p><a href="https://timai75.github.io/doroob/privacy.html" target="_blank" rel="noopener">سياسة الخصوصية</a></p>`, { trips: showTrips, off: showOffline, meas: startMeasure, sos: () => SOS.showSOS(showMenu), plan: () => SOS.showPlan(showMenu), lay: showLayers, adp: () => APP.openAdPrivacy(), range: e => { opt.range = Math.max(50, Math.min(2000, +e.value || 500)); saveOpt(); } });
  $('#l-voice').onchange = e => { opt.voice = e.target.checked; saveOpt(); };
}
const SOS = initSOS({
  APP, opt, saveOpt, panel, toast, copy, locate, shareText, sandbox: IN_CLAUDE, gps: () => gps, nav: () => !!nav, view: () => view, busy: () => !!(rec || nav),
  pick: (t, cb) => { startPick(t, cb); pick.plan = true; },
  leave: () => { if (!nav) return close(); view = null; $('#panel').hidden = true; document.body.classList.remove('open'); }, // أثناء الملاحة يبقى المسار
  route: () => view === 'route' && R.res[R.cur] && { dest: R.pts.at(-1), from: R.pts[0], coords: R.res[R.cur].coords, sum: R.res[R.cur].summary },
});
let meas = null;
function startMeasure() { close(); meas = []; map.getCanvas().style.cursor = 'crosshair'; panel('meas', `<h2 id="m-d">0 م</h2><p class="mut" id="m-b">اضغط على الخريطة لإضافة نقاط القياس.</p><div class="btns"><button class="btn" data-a="un">${icon('uturn')}تراجع</button><button class="btn" data-a="clr">${icon('trash')}مسح</button></div>`, { un: () => { meas.pop(); drawMeas(); }, clr: () => { meas = []; drawMeas(); } }); $('#panel').classList.add('min'); }
function drawMeas() { const d = meas.reduce((a, p, i) => i ? a + hav(meas[i - 1], p) : 0, 0); setData('meas', fc([...(meas.length > 1 ? [line(meas)] : []), ...meas.map(p => point(p))])); $('#m-d').textContent = km(d); if (meas.length > 1) { const b = bearing(meas.at(-2), meas.at(-1)); $('#m-b').textContent = `اتجاه آخر ضلع: ${Math.round(b)}° ${dirName(b)}`; } }
function stopMeasure() { if (!meas) return; meas = null; map.getCanvas().style.cursor = ''; setData('meas', fc()); }

const packsFor = b => Object.entries(getManifest().packs).filter(([, v]) => v.length === 1 || !b || (v[1] < b[2] && v[3] > b[0] && v[2] < b[3] && v[4] > b[1]));
const mb = n => n > 1e9 ? (n / 1e9).toFixed(1) + ' ج.ب' : Math.max(1, Math.round(n / 1e6)) + ' م.ب';
let dl = null;
async function showOffline() {
  if (APP) return panel('off', `<h2>خرائط بلا شبكة</h2><p>خريطة المملكة كاملة داخل التطبيق: البحث والمسارات والتضاريس تعمل دون إشارة ولا تحتاج تنزيلاً.</p><p class="mut">صور القمر الصناعي والطقس فقط يحتاجان اتصالاً.</p>`);
  const M = getManifest(), can = !IN_CLAUDE && 'caches' in window && navigator.serviceWorker?.controller;
  const have = new Set(can ? (await (await caches.open('doroob-data-v1')).keys()).map(r => r.url.match(/packs\/(.+)\.bin/)?.[1]).filter(Boolean) : []);
  const list = [{ name: 'المملكة كاملة', bbox: null }, ...M.regions].map(r => { const p = packsFor(r.bbox), left = p.filter(([k]) => !have.has(k)); return { ...r, p, size: p.reduce((a, x) => a + x[1][0], 0), left: left.reduce((a, x) => a + x[1][0], 0) }; });
  panel('off', `<h2>خرائط بلا شبكة</h2><p class="mut">نزّل منطقتك وأنت على الواي فاي. بعدها تعمل الخريطة والبحث وحساب المسارات دون إشارة. صور القمر الصناعي والطقس يحتاجان اتصالاً.</p>${can ? '' : `<div class="note">${icon('warn')}<span>${IN_CLAUDE ? 'التنزيل للعمل بلا شبكة متاح عند تشغيل التطبيق من موقعه الخاص، لا من هذه الصفحة.' : 'التنزيل يحتاج فتح التطبيق عبر رابط https (أو localhost) ثم إعادة تحميل الصفحة مرة واحدة.'}</span></div>`}<div id="dl"></div>${list.map((r, i) => `<button class="row" data-a="get" data-i="${i}" ${can ? '' : 'disabled'}>${icon(r.left ? 'download' : 'check')}<span><b>${esc(r.name)}</b><small>${r.left ? r.left < r.size ? `بقي ${mb(r.left)} من ${mb(r.size)}` : mb(r.size) : `منزّلة، ${mb(r.size)}`}</small></span></button>`).join('')}`, {
    get: async e => {
      const r = list[+e.dataset.i]; if (!r.left || dl) return; dl = r.name; navigator.storage?.persist?.(); const c = await caches.open('doroob-data-v1'), q = [...r.p.filter(([k]) => !have.has(k)).map(([k, v]) => [`packs/${k}.bin`, v[0]])]; if (!await caches.match('data/graph.bin')) q.push(['data/graph.bin', M.graph]);
      const tot = q.reduce((a, x) => a + x[1], 0); let done = 0, bad = null; const paint = () => { const d = $('#dl'); if (d) d.innerHTML = `<p>${esc(r.name)}: ${mb(done)} من ${mb(tot)}</p><progress max="${tot}" value="${done}"></progress>`; }; paint();
      const work = async () => { for (let x; !bad && (x = q.shift());) try { const f = await fetch(x[0]); if (!f.ok) throw new Error(f.status); if (!await caches.match(x[0])) await c.put(x[0], f); else await f.body?.cancel(); done += x[1]; paint(); } catch (err) { bad = err; } }; await Promise.all([work(), work(), work(), work()]); dl = null;
      toast(bad ? (bad.name === 'QuotaExceededError' ? 'لا توجد مساحة كافية على الجهاز' : 'انقطع التنزيل. اضغط مرة أخرى لإكماله.') : `اكتمل تنزيل ${r.name}`); if (view === 'off') showOffline();
    },
  });
}

// ---------- التشغيل ----------
function bindUI() {
  const ic = { 's-back': 'back', 's-menu': 'menu', 's-clear': 'x', 's-dir': 'directions', 'c-layers': 'layers', 'c-in': 'plus', 'c-out': 'minus', 'c-loc': 'locate' }; for (const k in ic) $('#' + k).innerHTML = icon(ic[k]);
  $('#c-compass').innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M12 2l4 10H8z" fill="#c1272d"/><path d="M12 22l4-10H8z" fill="#9a8d84"/></svg>';
  $('#chips').innerHTML = CATS.map(([k, n]) => `<button data-k="${k}">${icon(k)}${n}</button>`).join(''); $('#chips').onclick = e => { const b = e.target.closest('button'); if (b) setCat(b.dataset.k); };
  const q = $('#q'); let t; q.oninput = () => { $('#s-clear').hidden = !q.value; clearTimeout(t); t = setTimeout(() => { if (q.value.trim()) showResults(q.value); else if (pick) panel('pick', pickHead() + savedRows(), { ...pickActs, item: e => choose(savedItems[+e.dataset.i]) }); }, 120); };
  q.onfocus = () => { if (!q.value && !pick && !view) { const s = savedRows(); if (s) panel('recent', s, { item: e => choose(savedItems[+e.dataset.i]) }); } };
  $('#searchbar').onsubmit = e => { e.preventDefault(); clearTimeout(t); const r = q.value.trim() && search(q.value, map.getZoom() > 7 ? here() : null); if (r?.[0]) choose(r[0]); };
  $('#s-clear').onclick = () => { q.value = ''; $('#s-clear').hidden = true; q.focus(); }; $('#s-menu').onclick = showMenu; $('#s-dir').onclick = () => openRoute([null, view === 'place' && pin ? { name: q.value || dec(pin.getLngLat().toArray()), p: pin.getLngLat().toArray() } : null]);
  $('#s-back').onclick = () => { if (pick?.plan) { pick = null; return SOS.resumePlan(); } if (SAFE_VIEWS.includes(view)) return SOS.back(view); if (pick && R.pts.some(Boolean)) { pick = null; R.pts = R.pts.filter((x, i, a) => x || a.length <= 2); routeForm(); if (R.pts.every(Boolean)) calc(); return; } if (view === 'trip') { setData('rec', fc()); return showTrips(); } if (['trips', 'off', 'layers'].includes(view)) return showMenu(); close(); };
  $('#c-layers').onclick = showLayers; $('#c-in').onclick = () => map.zoomIn(); $('#c-out').onclick = () => map.zoomOut(); $('#c-compass').onclick = () => map.easeTo({ bearing: 0, pitch: opt.terrain ? 60 : 0 }); $('#c-3d').onclick = () => set3D(!opt.terrain);
  $('#c-loc').onclick = () => { if (nav) { nav.follow = true; return; } locate(); };
  $('#c-sos').onclick = () => SOS.showSOS();
  window.__back = () => { if (signalOn()) stopSignal(APP); else if (nav && !document.body.classList.contains('open')) stopNav(); else if (view) $('#s-back').click(); else return false; return true; }; // زر الرجوع في أندرويد
  const g = $('#grip'), P = $('#panel'); let y0, moved; g.onpointerdown = e => { y0 = e.clientY; moved = false; g.setPointerCapture(e.pointerId); }; g.onpointerup = e => { const d = e.clientY - y0, lv = P.classList.contains('full') ? 2 : P.classList.contains('min') ? 0 : 1, n = Math.abs(d) < 8 ? (lv === 2 ? 1 : lv + 1) : Math.max(0, Math.min(2, lv + (d < 0 ? 1 : -1))); P.classList.toggle('full', n === 2); P.classList.toggle('min', n === 0); };
  addEventListener('keydown', e => { if (e.key !== 'Escape') return; if (signalOn()) stopSignal(APP); else if (view && !nav) close(); });
  let press; const tap = p => { if (nav) return; if (meas) { meas.push(p); return drawMeas(); } if (pick) return choose({ name: dec(p), kind: 'pin', p }); };
  map.on('click', e => {
    const p = e.lngLat.toArray(); if (nav || meas || pick) return tap(p); const box = [[e.point.x - 8, e.point.y - 8], [e.point.x + 8, e.point.y + 8]], q = (...l) => map.queryRenderedFeatures(box, { layers: l.filter(x => map.getLayer(x)) })[0];
    const alt = q('alt'); if (alt && view === 'route') return selectRoute(alt.properties.i);
    const f = q('saved', 'cat', 'poi', 'place'); if (f) { const c = f.geometry.coordinates.slice(), n = f.properties; if (n.i != null) return showPlace(INDEX[n.i]); return showPlace(INDEX.find(x => x.name === n.n && x.kind === n.k && hav(x.p, c) < 200) ?? { name: n.n, kind: n.k, p: c }); }
    if (view === 'route') return; const l = q('track', 'minor-u', 'wadi'); if (l) return showPlace({ name: l.properties.n || (l.sourceLayer === 'wadi' ? 'مجرى وادٍ' : l.properties.c === 'track' ? 'مسار بري' : 'طريق غير معبّد'), kind: l.sourceLayer === 'wadi' ? 'wadi' : 'trail', p });
    if (view === 'place') close(); else if (!view) showPlace({ name: 'نقطة على الخريطة', kind: 'pin', p });
  });
  const drop = e => { if (!nav && !meas && !pick) showPlace({ name: 'نقطة على الخريطة', kind: 'pin', p: e.lngLat.toArray() }); };
  map.on('contextmenu', drop); map.on('touchstart', e => { clearTimeout(press); if (e.points.length === 1) press = setTimeout(() => drop(e), 600); }); for (const k of ['touchend', 'touchmove', 'touchcancel']) map.on(k, () => clearTimeout(press));
  map.on('dragstart', () => { follow = false; if (nav) nav.follow = false; }); map.on('zoomend', e => { if (nav && e.originalEvent) nav.zoom = map.getZoom(); }); map.on('rotate', () => $('#c-compass').firstChild.style.transform = `rotate(${-map.getBearing()}deg)`);
  map.on('moveend', () => { if (!nav) { const c = map.getCenter(); ls.set('cam', [c.lng, c.lat, map.getZoom()]); } });
}
async function boot() {
  const msg = t => $('#boot-msg').textContent = t;
  try {
    if (!IN_CLAUDE && !APP && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
    if (IN_CLAUDE) window.claude.use('downloads').then(d => downloads = d, () => { });
    const [, idx, reg] = await Promise.all([loadManifest(), fetch('data/search.json').then(r => r.json()), fetch('data/regions.json').then(r => r.json()), KV.open()]);
    REGIONS = reg; const nal = t => t.split(' ').map(w => w.length > 3 && w.startsWith('ال') ? w.slice(2) : w).join(' ');
    INDEX = idx.map(([name, kind, x, y, r, g, e]) => { const t = nal(norm(name)); return { name, kind, p: [x, y], r, g, t, s: `${t} ${e ? e.toLowerCase() : ''} ${g >= 0 ? nal(norm(reg[g])) : ''}` }; });
    registerProtocols(ml); await ml.setRTLTextPlugin(new URL('vendor/rtl-text.js', location.href).href, false).catch(e => console.warn('rtl', e));
    const cam = ls.get('cam', null), hash = location.hash.match(/^#p=(-?[\d.]+),(-?[\d.]+)/); document.documentElement.classList.toggle('dark', opt.base === 'dark');
    map = window.__map = new ml.Map({ container: 'map', style: makeStyle(opt.base, opt), ...(cam ? { center: [cam[0], cam[1]], zoom: cam[2] } : { bounds: KSA, fitBoundsOptions: { padding: 20 } }), maxBounds: [[26, 9], [64, 39]], minZoom: 4, maxZoom: 18, maxPitch: 75, attributionControl: false, pitch: opt.terrain ? 60 : 0 });
    map.addControl(new ml.AttributionControl({ compact: true }), 'bottom-left'); map.addControl(new ml.ScaleControl({ maxWidth: 110 }), 'bottom-left'); map.once('idle', () => { const a = $('.maplibregl-ctrl-attrib'); a?.classList.remove('maplibregl-compact-show'); a?.removeAttribute('open'); });
    map.on('error', e => console.warn(e.error?.message ?? e)); map.on('styleimagemissing', () => addImages(map)); bindUI(); $('#c-3d').classList.toggle('on', opt.terrain);
    map.once('style.load', () => { const b = $('#boot'); b.style.opacity = 0; setTimeout(() => b.remove(), 450); overlays(); drawSaved(); const r = KV.get('rec'); if (r?.coords?.length) { startRec(r); toast('استُؤنف تسجيل رحلتك'); } if (hash) showPlace({ name: 'موقع مُشارك', kind: 'pin', p: [+hash[2], +hash[1]] }, true); else if (SOS.late()) toast('حان موعد عودتك. أخبر أهلك أنك بخير من «خطة الرحلة» في القائمة.', 9000); });
  } catch (e) { console.error(e); msg('تعذّر فتح الخريطة. تحقق من الاتصال ثم أعد تحميل الصفحة.'); }
}
boot();
