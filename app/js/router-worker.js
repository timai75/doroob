// محرك الملاحة: يعمل كاملاً داخل الجهاز بدون خادم. A* على شبكة طرق ومسارات المملكة.
'use strict';
const S = 1e5, RAD = Math.PI / 180;
let G = null;
// الأصناف: 0 سريع 1 رئيسي سريع 2 رئيسي 3 ثانوي 4 فرعي 5 محلي 6 شارع 7 خدمة 8 مسار بري
const SPEED = [115, 100, 90, 75, 60, 45, 30, 22, 30];
const VEH = {
  sedan: { track: 0, unpaved: 28, sand: 0.35, slope: 10, sandBlock: 60 },
  suv:   { track: 24, unpaved: 38, sand: 0.4, slope: 14, sandBlock: 0 },
  '4x4': { track: 34, unpaved: 45, sand: 0.65, slope: 20, sandBlock: 0 },
};
const PREF = { // معامل التفضيل على زمن العبور
  fast: { paved: 1, rough: 1, track: 1 },
  wild: { paved: 3.2, rough: 1, track: 0.7 },
};
const F = { NOBACK: 1, NOFWD: 2, UNPAVED: 4, UNKNOWN: 8, PRIVATE: 16, LINK: 32, MIL: 64, RESERVE: 128 };

const hav = (x1, y1, x2, y2) => { // إحداثيات صحيحة ×1e5 -> متر
  const a = y1 / S * RAD, b = y2 / S * RAD, dy = (b - a) / 2, dx = (x2 - x1) / S * RAD / 2;
  const q = Math.sin(dy) ** 2 + Math.cos(a) * Math.cos(b) * Math.sin(dx) ** 2;
  return 12742017.6 * Math.asin(Math.sqrt(q));
};

async function load() {
  const r = await fetch('../data/graph.bin');
  if (!r.ok) throw new Error('graph ' + r.status);
  const total = (await (await fetch('../data/manifest.json')).json()).graph;
  let got = 0;
  const count = new TransformStream({ transform(c, ctl) { got += c.byteLength; postMessage({ progress: Math.min(1, got / total) }); ctl.enqueue(c); } });
  const buf = await new Response(r.body.pipeThrough(count).pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
  const hl = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
  const T = { int32: Int32Array, uint32: Uint32Array, uint16: Uint16Array, uint8: Uint8Array }, g = { n: head.n, m: head.m, names: head.names };
  for (const [k, t, len, off] of head.cols) g[k] = new T[t](buf, 4 + hl + off, len);
  // فك الأشكال
  const { n, m, u, v, pc, geom, nx, ny } = g;
  const off = new Uint32Array(m + 1);
  for (let e = 0; e < m; e++) off[e + 1] = off[e] + pc[e] + 2;
  const X = new Int32Array(off[m]), Y = new Int32Array(off[m]);
  let p = 0;
  const vi = () => { let s = 0, mul = 1, b; do { b = geom[p++]; s += (b & 127) * mul; mul *= 128; } while (b & 128); return s % 2 ? -(s + 1) / 2 : s / 2; };
  for (let e = 0; e < m; e++) {
    let i = off[e], x = nx[u[e]], y = ny[u[e]]; X[i] = x; Y[i] = y;
    for (let k = pc[e]; k--;) { x += vi(); y += vi(); i++; X[i] = x; Y[i] = y; }
    X[i + 1] = nx[v[e]]; Y[i + 1] = ny[v[e]];
  }
  // قوائم الجوار
  const as = new Uint32Array(n + 1);
  for (let e = 0; e < m; e++) { as[u[e] + 1]++; as[v[e] + 1]++; }
  for (let i = 0; i < n; i++) as[i + 1] += as[i];
  const fill = as.slice(), adj = new Uint32Array(2 * m); // e*2 أمامي، e*2+1 عكسي
  for (let e = 0; e < m; e++) { adj[fill[u[e]]++] = e * 2; adj[fill[v[e]]++] = e * 2 + 1; }
  // شبكة مكانية 0.02° للالتقاط
  const x0 = 3400000, y0 = 1600000, C = 2000, W = 1100, H = 830, cnt = new Uint32Array(W * H + 1);
  const cellsOf = (e, f) => {
    let last = -1;
    for (let i = off[e]; i < off[e + 1] - 1; i++) {
      const dx = X[i + 1] - X[i], dy = Y[i + 1] - Y[i], st = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / C * 2));
      for (let k = 0; k <= st; k++) {
        const cx = ((X[i] + dx * k / st - x0) / C) | 0, cy = ((Y[i] + dy * k / st - y0) / C) | 0, c = cy * W + cx;
        if (c !== last && cx >= 0 && cx < W && cy >= 0 && cy < H) { f(c); last = c; }
      }
    }
  };
  for (let e = 0; e < m; e++) cellsOf(e, c => cnt[c + 1]++);
  for (let i = 0; i < W * H; i++) cnt[i + 1] += cnt[i];
  const cf = cnt.slice(), ce = new Uint32Array(cnt[W * H]);
  for (let e = 0; e < m; e++) cellsOf(e, c => { ce[cf[c]++] = e; });
  Object.assign(g, { off, X, Y, as, adj, grid: { x0, y0, C, W, H, cnt, ce } });
  g.dist = new Float64Array(n); g.prev = new Int32Array(n); g.stamp = new Uint32Array(n); g.tick = 0;
  G = g;
}

const isTrack = e => G.cls[e] === 8;
const surfOf = e => isTrack(e) ? 'track' : G.fl[e] & F.UNPAVED ? 'rough' : 'paved';

function model(vehicle, mode, avoid) {
  const V = VEH[vehicle], P = PREF[mode === 'wild' ? 'wild' : 'fast'], sp = new Float32Array(G.m), k = new Float32Array(G.m);
  const comp = new Int32Array(G.n).map((_, i) => i);
  const root = a => { while (comp[a] !== a) { comp[a] = comp[comp[a]]; a = comp[a]; } return a; };
  let hmin = Infinity;
  for (let e = 0; e < G.m; e++) {
    const c = G.cls[e], f = G.fl[e], sf = surfOf(e), sand = G.sand[e];
    let s = c === 8 ? V.track : f & F.UNPAVED ? Math.min(SPEED[c], V.unpaved) : SPEED[c];
    if (f & F.LINK) s *= 0.6;
    if (sf !== 'paved') {
      if (V.sandBlock && sand >= V.sandBlock) s = 0;
      s *= 1 - (1 - V.sand) * sand / 100;
      if (G.slope[e] > V.slope) s *= Math.max(0.35, V.slope / G.slope[e]);
    }
    if (!(s > 0)) { sp[e] = 0; continue; }
    let w = P[sf];
    if (f & F.PRIVATE) w *= 8;
    if (f & F.MIL && avoid.military) w *= 25;
    if (avoid.sand && sand > 40 && sf !== 'paved') w *= 5;
    if (mode === 'short') w = s / 30 * (f & (F.PRIVATE | F.MIL) ? w : 1);
    sp[e] = s / 3.6; k[e] = w / sp[e]; // تكلفة لكل متر
    if (k[e] < hmin) hmin = k[e];
    const a = root(G.u[e]), b = root(G.v[e]); if (a !== b) comp[a] = b;
  }
  for (let i = 0; i < G.n; i++) comp[i] = root(i);
  return { sp, k, hmin, comp };
}
const models = new Map();
function getModel(vehicle, mode, avoid) {
  const key = `${vehicle}|${mode}|${!!avoid.military}|${!!avoid.sand}`;
  let m = models.get(key);
  if (!m) { m = model(vehicle, mode, avoid); models.set(key, m); if (models.size > 5) models.delete(models.keys().next().value); }
  return m;
}

// أقرب وصلة لكل مكوّن متصل
function snap(lon, lat, M, maxKm = 60) {
  const { x0, y0, C, W, H, cnt, ce } = G.grid, px = lon * S, py = lat * S, kx = Math.cos(lat * RAD);
  const cx = Math.floor((px - x0) / C), cy = Math.floor((py - y0) / C), best = new Map(), seen = new Set();
  const cellM = C / S * 111320 * Math.min(kx, 1), maxR = Math.ceil(maxKm * 1000 / cellM);
  let near = Infinity;
  for (let r = 0; r <= maxR; r++) {
    if ((r - 1) * cellM > Math.max(near * 1.5, near + 3000)) break;
    for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x += (y === cy - r || y === cy + r || r === 0) ? 1 : 2 * r) {
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const c = y * W + x;
      for (let i = cnt[c]; i < cnt[c + 1]; i++) {
        const e = ce[i]; if (seen.has(e) || M && !M.sp[e]) continue; seen.add(e);
        let bd = Infinity, bi = 0, bt = 0;
        for (let j = G.off[e]; j < G.off[e + 1] - 1; j++) {
          const ax = (G.X[j] - px) * kx, ay = G.Y[j] - py, dx = (G.X[j + 1] - G.X[j]) * kx, dy = G.Y[j + 1] - G.Y[j], L = dx * dx + dy * dy;
          const t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0, qx = ax + t * dx, qy = ay + t * dy, d = qx * qx + qy * qy;
          if (d < bd) { bd = d; bi = j; bt = t; }
        }
        const dm = Math.sqrt(bd) / S * 111195, k = M ? M.comp[G.u[e]] : 0, o = best.get(k);
        if (!o || dm < o.d) best.set(k, { e, i: bi, t: bt, d: dm, x: G.X[bi] + bt * (G.X[bi + 1] - G.X[bi]), y: G.Y[bi] + bt * (G.Y[bi + 1] - G.Y[bi]) });
        if (dm < near) near = dm;
      }
    }
  }
  for (const s of best.values()) { // موضع النقطة على طول الوصلة
    let a = 0, tot = 0;
    for (let j = G.off[s.e]; j < G.off[s.e + 1] - 1; j++) {
      const l = hav(G.X[j], G.Y[j], G.X[j + 1], G.Y[j + 1]);
      if (j < s.i) a += l; else if (j === s.i) a += l * s.t; tot += l;
    }
    s.f = tot ? a / tot : 0;
  }
  return best;
}

function heap() {
  const K = [], N = [];
  return {
    get size() { return K.length; },
    push(k, n) { let i = K.length; K.push(k); N.push(n); while (i) { const p = (i - 1) >> 1; if (K[p] <= k) break; K[i] = K[p]; N[i] = N[p]; i = p; } K[i] = k; N[i] = n; },
    pop() {
      const r = [K[0], N[0]], k = K.pop(), n = N.pop(), L = K.length;
      if (L) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= L) break; if (c + 1 < L && K[c + 1] < K[c]) c++; if (K[c] >= k) break; K[i] = K[c]; N[i] = N[c]; i = c; } K[i] = k; N[i] = n; }
      return r;
    },
  };
}

function astar(A, B, M) {
  const { u, v, len, fl, as, adj, nx, ny, dist, prev, stamp } = G, { k, sp, hmin } = M, L = e => len[e] / 10;
  const T = ++G.tick, D = n => stamp[n] === T ? dist[n] : Infinity, q = heap();
  const h = n => hav(nx[n], ny[n], B.x, B.y) * hmin * 0.998;
  let best = Infinity, end = -1; // end: 0 نفس الوصلة، 1 دخول من u، 2 من v
  const relax = (n, d, p) => { if (d < D(n)) { stamp[n] = T; dist[n] = d; prev[n] = p; q.push(d + h(n), n); } };
  const fa = !(fl[A.e] & F.NOFWD), ba = !(fl[A.e] & F.NOBACK), fb = !(fl[B.e] & F.NOFWD), bb = !(fl[B.e] & F.NOBACK);
  if (A.e === B.e && (B.f >= A.f ? fa : ba)) { best = Math.abs(B.f - A.f) * L(A.e) * k[A.e]; end = 0; }
  if (fa) relax(v[A.e], (1 - A.f) * L(A.e) * k[A.e], -1);
  if (ba) relax(u[A.e], A.f * L(A.e) * k[A.e], -2);
  let pops = 0;
  while (q.size) {
    const [f, n] = q.pop(); if (f >= best) break;
    const d = D(n); if (f > d + h(n) + 1e-6) continue; pops++;
    if (n === u[B.e] && fb) { const c = d + B.f * L(B.e) * k[B.e]; if (c < best) { best = c; end = 1; } }
    if (n === v[B.e] && bb) { const c = d + (1 - B.f) * L(B.e) * k[B.e]; if (c < best) { best = c; end = 2; } }
    for (let i = as[n]; i < as[n + 1]; i++) {
      const a = adj[i], e = a >> 1, r = a & 1; if (!sp[e] || fl[e] & (r ? F.NOBACK : F.NOFWD)) continue;
      relax(r ? u[e] : v[e], d + L(e) * k[e], a);
    }
  }
  if (end < 0) return null;
  if (end === 0) return [{ e: A.e, r: B.f < A.f ? 1 : 0, a: A.f, b: B.f }];
  const out = [{ e: B.e, r: end === 1 ? 0 : 1, a: end === 1 ? 0 : 1, b: B.f }];
  let n = end === 1 ? u[B.e] : v[B.e];
  while (prev[n] >= 0) { const a = prev[n], e = a >> 1, r = a & 1; out.push({ e, r, a: r ? 1 : 0, b: r ? 0 : 1 }); n = r ? v[e] : u[e]; }
  out.push({ e: A.e, r: prev[n] === -1 ? 0 : 1, a: A.f, b: prev[n] === -1 ? 1 : 0 });
  return out.reverse();
}

function piece(p) { // نقاط جزء من وصلة بالاتجاه المطلوب
  const { off, X, Y } = G, i0 = off[p.e], i1 = off[p.e + 1] - 1, lo = Math.min(p.a, p.b), hi = Math.max(p.a, p.b), pts = [];
  if (lo <= 0 && hi >= 1) for (let i = i0; i <= i1; i++) pts.push([X[i], Y[i]]);
  else {
    const cum = [0]; for (let i = i0; i < i1; i++) cum.push(cum[i - i0] + hav(X[i], Y[i], X[i + 1], Y[i + 1]));
    const tot = cum.at(-1), at = d => { let j = 0; while (j < cum.length - 2 && cum[j + 1] < d) j++; const s = cum[j + 1] - cum[j], t = s ? (d - cum[j]) / s : 0; return [X[i0 + j] + t * (X[i0 + j + 1] - X[i0 + j]), Y[i0 + j] + t * (Y[i0 + j + 1] - Y[i0 + j])]; };
    pts.push(at(lo * tot)); for (let j = 0; j < cum.length; j++) if (cum[j] > lo * tot && cum[j] < hi * tot) pts.push([X[i0 + j], Y[i0 + j]]); pts.push(at(hi * tot));
  }
  return p.r ? pts.reverse() : pts;
}
const bear = (a, b) => { const k = Math.cos(a[1] / S * RAD); return (Math.atan2((b[0] - a[0]) * k, b[1] - a[1]) / RAD + 360) % 360; };
function headingOf(pts, fromEnd) { // اتجاه على أول/آخر ~40م
  const P = fromEnd ? pts.slice().reverse() : pts; let d = 0, i = 0;
  while (i < P.length - 1 && d < 40) { d += hav(...P[i], ...P[i + 1]); i++; }
  return fromEnd ? bear(P[i], P[0]) : bear(P[0], P[i]);
}
const DIR = ['شمالاً', 'باتجاه الشمال الشرقي', 'شرقاً', 'باتجاه الجنوب الشرقي', 'جنوباً', 'باتجاه الجنوب الغربي', 'غرباً', 'باتجاه الشمال الغربي'];
const dirTxt = b => DIR[Math.round(b / 45) % 8];
const CN = ['الطريق السريع', 'الطريق السريع', 'الطريق الرئيسي', 'الطريق', 'الطريق الفرعي', 'الطريق المحلي', 'الشارع', 'طريق الخدمة', 'المسار البري'];
const label = e => { const n = G.names[G.name[e]], r = G.names[G.ref[e]]; return n && r && !n.includes(r) ? `${n} (${r})` : n || (r ? `طريق ${r}` : ''); };

function build(points, legs, M) {
  const coords = [], segs = [], steps = [], s = { dist: 0, time: 0, paved: 0, rough: 0, track: 0, gap: 0, sand: 0, wadi: 0, up: 0, down: 0, military: false, reserve: false, private: false, steep: 0, unknown: 0 };
  const push = (pts, kind) => {
    let seg = segs.at(-1); if (!seg || seg.kind !== kind) { seg = { kind, from: Math.max(0, coords.length - 1) }; if (!coords.length) seg.from = 0; segs.push(seg); }
    for (const p of pts) { const q = [Math.round(p[0]) / S, Math.round(p[1]) / S], l = coords.at(-1); if (!l || l[0] !== q[0] || l[1] !== q[1]) coords.push(q); }
    seg.to = coords.length - 1;
  };
  const step = (icon, text, d = 0, t = 0) => steps.push({ icon, text, i: Math.max(0, coords.length - 1), dist: d, time: t });
  const gap = (a, b, d) => { if (d < 30) return; step('compass', d < 500 ? `اتجه ${dirTxt(bear(a, b))} مسافة قصيرة` : `${dirTxt(bear(a, b))} مباشرة عبر البر، دون مسار مرسوم`, d, d / 2.8); push([a, b], 'gap'); s.gap += d; s.dist += d; s.time += d / 2.8; };
  legs.forEach((leg, li) => {
    const { path, A, B } = leg, P0 = points[li].map(v => v * S), P1 = points[li + 1].map(v => v * S);
    gap(P0, [A.x, A.y], A.d);
    let last = null;
    for (const p of path) {
      const pts = piece(p), e = p.e, frac = Math.abs(p.b - p.a), d = G.len[e] / 10 * frac; if (d < 0.5) continue;
      const kind = surfOf(e), t = d / M.sp[e], f = G.fl[e], hIn = headingOf(pts, false), nm = label(e), cls = G.cls[e];
      const into = nm || CN[cls];
      if (!last) step('start', `انطلق ${dirTxt(hIn)} على ${into}`);
      else {
        const turn = ((hIn - last.h + 540) % 360) - 180, a = Math.abs(turn), node = p.r ? G.v[e] : G.u[e], deg = G.as[node + 1] - G.as[node];
        const sameName = nm && nm === last.nm, off = kind === 'track' && last.kind !== 'track', on = kind !== 'track' && last.kind === 'track';
        const link = f & F.LINK && !(last.f & F.LINK), join = !(f & F.LINK) && last.f & F.LINK && cls <= 3;
        if (off || on || join || (deg > 2 && a > (sameName ? 55 : 32)) || (link && cls <= 2) || (nm && last.nm && nm !== last.nm && deg > 2 && d > 400)) {
          const verb = a < 20 ? ['straight', 'تابع'] : a < 50 ? (turn > 0 ? ['slight-right', 'اتجه يميناً قليلاً'] : ['slight-left', 'اتجه يساراً قليلاً']) : a < 140 ? (turn > 0 ? ['right', 'انعطف يميناً'] : ['left', 'انعطف يساراً']) : ['uturn', 'انعطف للخلف'];
          const tail = off ? `إلى ${into} ${dirTxt(hIn)}` : link ? `إلى مخرج${nm ? ' ' + nm : ''}` : `${a < 20 ? 'على' : 'إلى'} ${into}`;
          const L = steps.at(-1); // دمج الانعطافات المتلاصقة (أقل من 30 م) في خطوة واحدة
          if (L.dist < 30 && L.icon !== 'start' && L.icon !== 'flag' && L.icon !== 'compass') { L.text = `${L.icon === verb[0] || verb[0] === 'straight' ? L.text.split(/ (?:إلى|على) /)[0] : verb[1]} ${tail}`; if (verb[0] !== 'straight') L.icon = verb[0]; }
          else step(verb[0], `${verb[1]} ${tail}`);
        }
      }
      push(pts, kind);
      const S0 = steps.at(-1); S0.dist += d; S0.time += t;
      s.dist += d; s.time += t; s[kind] += d; if (f & F.UNKNOWN && kind === 'paved') s.unknown += d;
      if (kind !== 'paved') { s.sand += d * G.sand[e] / 100; s.wadi += frac > 0.6 ? G.wadi[e] : 0; s.steep = Math.max(s.steep, frac > 0.3 ? G.slope[e] : 0); }
      s.up += (p.r ? G.dn[e] : G.up[e]) * frac; s.down += (p.r ? G.up[e] : G.dn[e]) * frac;
      if (f & F.MIL) s.military = true; if (f & F.RESERVE) s.reserve = true; if (f & F.PRIVATE) s.private = true;
      last = { h: headingOf(pts, true), nm, kind, f };
    }
    gap([B.x, B.y], P1, B.d);
    step('flag', li === legs.length - 1 ? 'وصلت إلى وجهتك' : `وصلت إلى نقطة التوقف ${li + 1}`);
  });
  return { coords, segs, steps, summary: s };
}

function route({ points, vehicle, mode, avoid = {} }) {
  const M = getModel(vehicle, mode, avoid), sn = points.map(p => snap(p[0], p[1], M));
  if (sn.some(m => !m.size)) return { error: 'far' };
  let comp = null, cost = Infinity; // المكوّن المشترك الأقرب لكل النقاط
  for (const [c] of sn[0]) if (sn.every(m => m.has(c))) { const t = sn.reduce((a, m) => a + m.get(c).d, 0); if (t < cost) { cost = t; comp = c; } }
  if (comp === null) return { error: 'split' };
  const legs = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const A = sn[i].get(comp), B = sn[i + 1].get(comp), path = astar(A, B, M);
    if (!path) return { error: 'none' };
    legs.push({ path, A, B });
  }
  return { mode, ...build(points, legs, M) };
}
function nearest({ lon, lat }) {
  const b = snap(lon, lat, null, 60).get(0); if (!b) return null;
  return { dist: b.d, kind: surfOf(b.e), name: label(b.e), cls: CN[G.cls[b.e]], lon: b.x / S, lat: b.y / S, bearing: bear([lon * S, lat * S], [b.x, b.y]), military: !!(G.fl[b.e] & F.MIL), sand: G.sand[b.e] };
}

let ready;
onmessage = async ({ data }) => {
  try {
    await (ready ??= load().catch(e => { ready = null; throw e; }));
    const fn = { init: () => ({ nodes: G.n, edges: G.m }), route, nearest }[data.op];
    postMessage({ id: data.id, result: fn(data.args) });
  } catch (e) { postMessage({ id: data.id, error: String(e.message || e) }); }
};
