// الطوارئ: جهات الاتصال، خطة الرحلة، وإشارة SOS بالضوء والصوت. لا يُرسل شيء إلا بضغطة من المستخدم.
import { $, esc, dec, decTxt, dms, km, KV, hav } from './util.js';
import { icon } from './icons.js';

export const SAFE_VIEWS = ['sos', 'people', 'plan'];
const AR = 'ar-SA-u-ca-gregory-nu-latn', CAR = { sedan: 'سيارة صغيرة', suv: 'SUV', '4x4': 'دفع رباعي' };
const when = t => new Date(t).toLocaleString(AR, { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });
const gmap = p => `https://maps.google.com/?q=${p[1].toFixed(5)},${p[0].toFixed(5)}`;
const local = t => { const d = new Date(t); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); };
const people = () => KV.get('people', []);
export function phone(s) { // أرقام عربية أو لاتينية، مع مفتاح الدولة أو بدونه
  const t = s.replace(/[٠-٩۰-۹]/g, c => c.charCodeAt(0) & 15).trim(), n = (/^(\+|00)/.test(t) ? '+' : '') + t.replace(/\D/g, '').replace(/^00/, '');
  return /^\+?\d{7,15}$/.test(n) ? n : null;
}
export function smsUrl(nums, text, ios = /iP(hone|ad|od)/.test(navigator.userAgent)) {
  const b = encodeURIComponent(text);
  return ios ? nums.length > 1 ? `sms://open?addresses=${nums.join(',')}&body=${b}` : `sms:${nums[0] ?? ''}&body=${b}` : `sms:${nums.join(',')}?body=${b}`;
}
export function planText(d) {
  const r = d.route;
  return [`خطة رحلة برية`, `الوجهة: ${d.dest.name}`, d.dest.p && `${d.dest.at && d.dest.at !== d.dest.name ? `المكان على الخريطة: ${d.dest.at}، ` : ''}${decTxt(d.dest.p)}\n${gmap(d.dest.p)}`, d.from && `من: ${d.from.name} (${decTxt(d.from.p)})`,
    r && `الطريق: ${km(r.dist)}${r.track > 500 ? `، منها ${km(r.track)} مسار بري` : ''}`, r?.mid.length && `نمر قرب: ${r.mid.map(decTxt).join(' | ')}`,
    `السيارة: ${d.car || CAR[d.vehicle]}`, `عدد الأشخاص: ${d.n}`, `الانطلاق: ${when(d.go)}`, `العودة المتوقعة: ${when(d.back)}`,
    `إذا لم أتواصل معكم قبل ${when(d.back + d.grace * 36e5)} فاتصلوا بالطوارئ وأعطوهم هذه الرسالة.`].filter(Boolean).join('\n');
}

// ---------- إشارة SOS: وميض وصفارة بنمط مورس ----------
let sig = null, busy = () => false;
export const signalOn = () => !!sig;
export function startSignal(APP, pos) {
  if (sig) return; const el = $('#signal'), s = sig = { sound: true, light: true };
  el.innerHTML = `<b>SOS</b><p class="ltr">${pos ? dec(pos) : ''}</p><div><button data-k="light">${icon('sun')}الوميض</button><button data-k="sound">${icon('volume')}الصفارة</button></div><button id="sig-x">إيقاف الإشارة</button><small>أبقِ الشاشة مفتوحة، وارفع الصوت، ووجّهها نحو من يبحث عنك.</small>`;
  el.hidden = false; $('#sig-x').onclick = () => stopSignal(APP); $('#sig-x').focus();
  const btns = el.querySelectorAll('[data-k]'), paint = () => btns.forEach(b => { b.classList.toggle('on', s[b.dataset.k]); b.setAttribute('aria-pressed', s[b.dataset.k]); });
  btns.forEach(b => b.onclick = () => { s[b.dataset.k] = !s[b.dataset.k]; paint(); }); paint();
  try { // حدود السماعة الصغيرة أعلى ما تكون قرب 3 كيلوهرتز
    if (navigator.audioSession) navigator.audioSession.type = 'playback'; // يتجاوز مفتاح الصامت في آيفون
    s.ac = new (window.AudioContext ?? window.webkitAudioContext)(); s.gain = s.ac.createGain(); s.gain.gain.value = 0; s.gain.connect(s.ac.destination);
    for (const f of [2850, 3150]) { const o = s.ac.createOscillator(); o.type = 'square'; o.frequency.value = f; o.connect(s.gain); o.start(); } s.ac.resume();
  } catch { s.ac = null; }
  APP?.signal?.(true); APP?.keepAwake(true); navigator.wakeLock?.request('screen').then(w => sig === s ? s.wake = w : w.release(), () => { });
  const U = 200, seq = [1, 1, 1, 1, 1, 3, 3, 1, 3, 1, 3, 3, 1, 1, 1, 1, 1, 7]; let i = 0; // تشغيل ثم سكوت؛ أقل من 3 ومضات في الثانية
  const step = () => { if (sig !== s) return; const on = i % 2 === 0; el.classList.toggle('lit', on && s.light); if (s.ac) s.gain.gain.value = on && s.sound ? .5 : 0; s.t = setTimeout(step, seq[i] * U); i = (i + 1) % seq.length; }; step();
}
export function stopSignal(APP) {
  const s = sig; if (!s) return; sig = null; clearTimeout(s.t); s.ac?.close(); s.wake?.release(); if (navigator.audioSession) navigator.audioSession.type = 'auto';
  $('#signal').hidden = true; $('#signal').classList.remove('lit'); APP?.signal?.(false); APP?.keepAwake(busy());
}
document.addEventListener('visibilitychange', () => { if (document.hidden) stopSignal(window.DoroobNative); });

// ---------- الصفحات ----------
export function initSOS(c) { // c: ما تحتاجه من app.js
  const { APP } = c; let back = {}, draft = null, timer;
  busy = c.busy;
  const sms = (nums, t) => { if (APP?.sms) return APP.sms(JSON.stringify(nums), t); const a = document.createElement('a'); a.href = smsUrl(nums, t); a.click(); };
  const nums = () => people().map(x => x.phone);
  const page = (name, html, on) => c.panel(name, (c.nav() ? `<button class="btn" data-a="bk" style="margin-top:4px">${icon('back')}رجوع إلى الملاحة</button>` : '') + html, { ...on, bk: c.leave });
  const sosText = () => { const g = c.gps(); return `أحتاج مساعدة. موقعي: ${decTxt(g.p)} (دقة ±${Math.round(g.acc)} م، ${new Date(g.t).toLocaleTimeString(AR, { hour: 'numeric', minute: '2-digit' })})\n${gmap(g.p)}`; };
  const posHtml = () => { const g = c.gps(), age = Math.round((Date.now() - g.t) / 6e4); return `<h3>موقعك (دقة ±${Math.round(g.acc)} م)</h3><p class="big ltr">${dec(g.p)}</p><p class="ltr mut">${esc(dms(g.p))}</p>${age > 2 ? `<div class="note">${icon('clock')}<span>آخر تحديد لموقعك قبل ${age} دقيقة. قف في مكان مكشوف ليتحدث.</span></div>` : ''}`; };
  function showSOS(from) {
    if (from) back.sos = from; const g = c.gps(), P = people(), plan = KV.get('plan');
    if (!g && !c.sandbox) c.locate(true);
    page('sos', `<h2>الطوارئ</h2><div id="sos-p">${g ? posHtml() : `<div class="note">${icon('locate')}<span>${c.sandbox ? 'تحديد الموقع لا يعمل داخل هذه الصفحة.' : 'يُحدَّد موقعك الآن… قف في مكان مكشوف، واسمح بالموقع إن طُلب منك.'}</span></div>`}</div>
    <div class="btns">${g ? `<button class="btn main" data-a="send">${P.length ? `أرسل موقعي إلى ${P.length === 1 ? esc(P[0].name) : `جهاتي (${P.length})`}` : 'إرسال برسالة نصية'}</button><button class="btn" data-a="cp">${icon('copy')}نسخ</button><button class="btn" data-a="sh">${icon('share')}واتساب وغيره</button>` : '<button class="btn main" data-a="loc">تحديد موقعي</button>'}<button class="btn" data-a="sig">${icon('sos')}إشارة ضوء وصوت</button></div>
    ${g ? P.map((x, i) => `<button class="row" data-a="one" data-i="${i}">${icon('share')}<span><b>أرسل إلى ${esc(x.name)} وحده</b><small class="ltr">${esc(x.phone)}</small></span></button>`).join('') : ''}
    <button class="row" data-a="ppl">${icon('plus')}<span><b>جهات اتصال الطوارئ</b><small>${P.length ? P.map(x => esc(x.name)).join('، ') : 'أضف أهلك ليصلهم موقعك بضغطة'}</small></span></button>
    <button class="row" data-a="plan">${icon('flag')}<span><b>خطة الرحلة</b><small>${plan ? `العودة المتوقعة: ${when(plan.back)}` : 'أخبرهم بوجهتك وموعد عودتك قبل الخروج'}</small></span></button>
    <h3>اتصل</h3><div class="sosn">${[['911', 'الطوارئ الموحد، في المناطق المشمولة'], ['997', 'الهلال الأحمر'], ['998', 'الدفاع المدني'], ['999', 'الشرطة'], ['996', 'أمن الطرق']].map(([n, d]) => `<a href="tel:${n}"><b>${n}</b>${d}</a>`).join('')}</div>
    <h3>إذا تعطلت أو ضعت</h3><p>ابقَ عند السيارة، فهي أسهل رصداً من شخص يمشي.</p><p>أرسل إحداثياتك برسالة نصية، فقد تصل بإشارة لا تكفي لمكالمة.</p><p>قلّل الجهد نهاراً، واجلس في الظل، واشرب بانتظام.</p><p>ابتعد عن بطون الأودية إذا رأيت سحباً أو برقاً ولو كان بعيداً.</p>`, {
      send: () => sms(nums(), sosText()), one: e => sms([people()[+e.dataset.i].phone], sosText()), cp: () => c.copy(sosText()), sh: () => c.shareText(sosText()), loc: () => c.locate(true), sig: () => startSignal(APP, c.gps()?.p), ppl: () => showPeople(() => showSOS()), plan: () => showPlan(() => showSOS()),
    });
    clearInterval(timer); let had = !!g; timer = setInterval(() => { if (c.view() !== 'sos') return clearInterval(timer); if (!c.gps()) return; if (!had) return showSOS(); const h = posHtml(), e = $('#sos-p'); if (e && e._h !== h) { e._h = h; e.innerHTML = h; } }, 1000);
  }
  function showPeople(from) {
    if (from) back.people = from; const P = people();
    page('people', `<h2>جهات اتصال الطوارئ</h2><p class="mut">تُفتح رسالة جاهزة موجهة إليهم، وتضغط أنت «إرسال». الأرقام محفوظة على جهازك ولا يرسلها التطبيق لأحد.</p>
    ${P.map((x, i) => `<div class="row">${icon('check')}<span><b>${esc(x.name)}</b><small class="ltr">${esc(x.phone)}</small></span><button class="ib" data-a="rm" data-i="${i}" aria-label="حذف ${esc(x.name)}">${icon('trash')}</button></div>`).join('')}
    ${P.length < 5 ? `<h3>إضافة جهة</h3><label class="fld">الاسم<input id="pn" autocomplete="off" placeholder="مثل: أخي محمد"></label><label class="fld">رقم الجوال<input id="pp" type="tel" inputmode="tel" dir="ltr" autocomplete="off" placeholder="05xxxxxxxx"></label><div class="btns"><button class="btn main" data-a="add">حفظ</button></div>` : '<p class="mut">الحد الأقصى خمس جهات.</p>'}
    ${P.length ? `<div class="btns"><button class="btn" data-a="test">أرسل رسالة تجربة</button></div>` : ''}`, {
      rm: e => { KV.set('people', P.filter((_, i) => i !== +e.dataset.i)); showPeople(); },
      add: () => { const n = phone($('#pp').value), name = $('#pn').value.trim(); if (!n) return c.toast('اكتب رقم جوال صحيحاً'); if (P.some(x => x.phone === n)) return c.toast('هذا الرقم محفوظ'); KV.set('people', [...P, { name: name.slice(0, 40) || n, phone: n }]); c.toast('حُفظت الجهة'); showPeople(); },
      test: () => sms(nums(), 'تجربة من تطبيق مسالك البر: أضفتك جهة اتصال للطوارئ. قد يصلك موقعي برسالة مثل هذه إذا احتجت مساعدة.'),
    });
  }
  function newDraft() {
    const r = c.route(), t = Math.ceil(Date.now() / 18e5) * 18e5;
    draft = { dest: null, from: null, route: null, vehicle: c.opt.vehicle, car: c.opt.car ?? '', n: 1, go: t, back: t + 8 * 36e5, grace: 3, text: '' };
    if (r) { const C = r.coords, L = C.reduce((a, p, i) => (a.push(i ? a[i - 1] + hav(C[i - 1], p) : 0), a), []), T = L.at(-1); Object.assign(draft, { dest: { ...r.dest, at: r.dest.name }, from: r.from, route: { dist: r.sum.dist, track: (r.sum.track ?? 0) + (r.sum.gap ?? 0), mid: T > 2e4 ? [.25, .5, .75].map(f => C[L.findIndex(d => d >= T * f)].slice(0, 2)) : [] } }); }
  }
  const read = () => { const v = id => $('#' + id)?.value; if (v('pl-go') == null) return; const nm = v('pl-d').trim(); if (nm !== (draft.dest?.name ?? '')) draft.dest = nm || draft.dest?.p ? { ...draft.dest, name: nm || draft.dest.at } : null; draft.car = v('pl-car').trim(); draft.n = Math.max(1, Math.min(99, +v('pl-n') || 1)); draft.go = Date.parse(v('pl-go')); draft.back = Date.parse(v('pl-back')); draft.grace = +v('pl-gr'); };
  function showPlan(from, fresh) {
    if (from) back.plan = from; const P = people(), cur = KV.get('plan');
    if (cur && !draft && !fresh) return page('plan', `<h2>خطة الرحلة</h2>${Date.now() > cur.back ? `<div class="note">${icon('clock')}<span>حان موعد عودتك. أخبر أهلك أنك بخير كي لا يطلبوا النجدة.</span></div>` : ''}<p class="pre">${esc(cur.text)}</p>
      <div class="btns"><button class="btn main" data-a="safe">${icon('check')}أخبرهم أني رجعت بالسلامة</button><button class="btn" data-a="again">إعادة الإرسال</button><button class="btn" data-a="end">إنهاء الخطة</button></div>`, {
      safe: () => sms(nums(), `رجعت بالسلامة من رحلة ${cur.dest}، ولا حاجة لأي إجراء.`), again: () => sms(nums(), cur.text), end: e => { if (!e.dataset.sure) { e.dataset.sure = 1; e.textContent = 'اضغط مرة أخرى للإنهاء'; return; } KV.set('plan', null); c.toast('انتهت الخطة. تأكد أن أهلك يعرفون أنك بخير.', 6000); leavePlan(); },
    });
    if (!draft) newDraft(); const d = draft;
    page('plan', `<h2>خطة الرحلة</h2><p class="mut">أرسلها قبل أن تخرج وأنت في منطقة فيها إشارة. تفيد من يبحث عنك ولو انقطع جوالك.</p>
    <label class="fld">الوجهة<input id="pl-d" value="${esc(d.dest?.name ?? '')}" placeholder="مثل: روضة خريم"></label>${d.dest?.p ? `<div class="row">${icon('pin')}<span><b>المكان المرفق: ${esc(d.dest.at)}</b><small class="ltr">${dec(d.dest.p)}</small></span><button class="ib" data-a="rmp" aria-label="إزالة المكان المرفق">${icon('x')}</button></div>` : `<div class="note">${icon('pin')}<span>حدّد الوجهة على الخريطة ليصل مكانها الدقيق.</span></div>`}${c.nav() ? '' : `<button class="btn" data-a="pk">${icon('pin')}${d.dest?.p ? 'تغيير المكان' : 'اختيار من البحث أو الخريطة'}</button>`}
    ${d.route ? `<p class="mut">يُرفق المسار المحسوب: ${km(d.route.dist)}${d.route.mid.length ? ' مع ثلاث نقاط عليه' : ''}.</p>` : ''}
    <label class="fld">الانطلاق<input id="pl-go" type="datetime-local" value="${local(d.go)}"></label><label class="fld">العودة المتوقعة<input id="pl-back" type="datetime-local" value="${local(d.back)}"></label>
    <label class="fld">يطلبون النجدة إذا تأخرت<select id="pl-gr">${[[1, 'ساعة'], [3, '3 ساعات'], [6, '6 ساعات'], [12, '12 ساعة'], [24, 'يوماً كاملاً']].map(([v, t]) => `<option value="${v}" ${v === d.grace ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <label class="fld">عدد الأشخاص<input id="pl-n" type="number" inputmode="numeric" min="1" max="99" value="${d.n}"></label><label class="fld">وصف السيارة ولوحتها<input id="pl-car" value="${esc(d.car)}" placeholder="مثل: لاندكروزر بيضاء، أ ب ج 1234"></label>
    <div class="btns"><button class="btn main" data-a="send">${P.length ? `إرسال إلى ${P.length === 1 ? esc(P[0].name) : `جهاتي (${P.length})`}` : 'إرسال برسالة نصية'}</button><button class="btn" data-a="sh">${icon('share')}واتساب وغيره</button></div>
    ${P.length ? '' : `<button class="row" data-a="ppl">${icon('plus')}<span><b>أضف جهات اتصال الطوارئ</b><small>لتصلهم الخطة مباشرة</small></span></button>`}`, {
      send: () => out(t => sms(nums(), t)), sh: () => out(t => c.shareText(t)), ppl: () => { read(); showPeople(() => showPlan()); },
      rmp: () => { read(); draft.dest = { name: draft.dest.name }; draft.from = draft.route = null; showPlan(); },
      pk: () => { read(); c.pick('وجهة الرحلة', it => { const own = draft.dest && draft.dest.name !== draft.dest.at && draft.dest.name; draft.dest = { name: own || it.name, at: it.name, p: it.p }; draft.from = draft.route = null; showPlan(); }); },
    });
  }
  function out(f) {
    read(); const d = draft; if (!d.dest) return c.toast('اكتب الوجهة أو اخترها'); if (!(d.go > 0 && d.back > 0)) return c.toast('حدّد وقت الانطلاق والعودة'); if (d.back <= d.go) return c.toast('موعد العودة يجب أن يكون بعد الانطلاق'); if (d.back < Date.now()) return c.toast('موعد العودة مضى');
    const text = planText(d); c.opt.car = d.car; c.saveOpt(); KV.set('plan', { text, back: d.back, dest: d.dest.name }); draft = null; f(text); showPlan();
  }
  const leavePlan = () => { draft = null; const f = back.plan; back.plan = null; f ? f() : c.leave(); };
  return {
    showSOS, showPlan: from => { draft = null; showPlan(from, !!c.route()); }, resumePlan: () => showPlan(), signal: () => startSignal(APP, c.gps()?.p),
    back(v) { if (v === 'people') { const f = back.people; f ? f() : showSOS(); } else if (v === 'plan') leavePlan(); else { const f = back.sos; back.sos = null; c.nav() || !f ? c.leave() : f(); } },
    late: () => { const p = KV.get('plan'); return p && Date.now() > p.back; },
  };
}
