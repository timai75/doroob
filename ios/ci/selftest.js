// يُشغَّل داخل الصفحة على محاكي آيفون. يعيد سطراً لكل فحص.
const out = [], $ = s => document.querySelector(s), sleep = ms => new Promise(r => setTimeout(r, ms));
const ok = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n} ${String(x).replace(/\s+/g, ' ').slice(0, 160)}`);
const until = async (f, ms = 20000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(150)) { const v = f(); if (v) return v; } return null; };
const errs = []; addEventListener('error', e => errs.push(e.message)); addEventListener('unhandledrejection', e => errs.push(String(e.reason)));
try {
  ok('boot', await until(() => window.__map && !$('#boot'), 180000), $('#boot-msg')?.textContent);
  __map.jumpTo({ center: [38.05, 26.75], zoom: 9.6 }); ok('tiles', await until(() => __map.loaded() && __map.areTilesLoaded(), 90000));
  ok('labels', await until(() => __map.queryRenderedFeatures().length > 20), __map.queryRenderedFeatures().length); await sleep(8000);
  ok('arabic voice', typeof DoroobNative.canSpeak() === 'boolean', DoroobNative.canSpeak());
  $('#c-loc').click(); ok('gps', await until(() => $('.me'))); await sleep(7000);
  const q = $('#q'); q.value = 'جبة'; q.dispatchEvent(new Event('input', { bubbles: true })); const it = await until(() => $('[data-a=item]')); ok('search', it, it?.textContent); it.click();
  ok('weather', await until(() => $('#f-wx')?.textContent.match(/\d/)), $('#f-wx')?.textContent); await sleep(6000);
  (await until(() => $('[data-a=dir]'))).click(); ok('route', await until(() => $('[data-a=go]'), 60000), $('[data-a=opt]')?.textContent); await sleep(6000);
  $('[data-a=sim]').click(); await sleep(7000); ok('nav', document.body.classList.contains('nav'), $('#navtop').textContent); ok('back', __back() && !document.body.classList.contains('nav'));
  while (__back()); $('#s-back').hidden || $('#s-back').click();
  __map.jumpTo({ center: [46.72, 24.63], zoom: 14 }); __map.easeTo({ pitch: 0, bearing: 0, duration: 0 }); let sat = 0; __map.on('data', e => { if (e.sourceId === 'sat' && e.tile) sat++; });
  $('#c-layers').click(); (await until(() => $('[data-a=base][data-k=sat]'))).click(); ok('satellite', await until(() => sat > 2, 90000), sat); while (__back()); await sleep(7000);
  $('#c-sos').click(); ok('sos text', await until(() => $('#sos-p .big')), $('#sos-p')?.textContent); $('[data-a=sig]').click(); ok('signal', await until(() => $('#signal.lit'), 5000) && await until(() => !$('#signal').hidden && !$('#signal.lit'), 5000), 'audioSession ' + navigator.audioSession?.type); await sleep(6000); ok('signal off', __back() && $('#signal').hidden);
  $('[data-a=ppl]').click(); $('#pn').value = 'تجربة'; $('#pp').value = '٠٥٠٠٠٠٠٠٠٠'; $('[data-a=add]').click(); ok('contact', (await until(() => $('[data-a=rm]')))); await sleep(4000); $('[data-a=rm]').click(); __back(); $('[data-a=plan]').click(); ok('plan', await until(() => $('#pl-back')?.value), $('#pl-back')?.value); await sleep(5000); while (__back());
  $('#s-menu').click(); $('[data-a=trips]').click(); (await until(() => $('[data-a=rec]'))).click(); await sleep(9000); ok('recording', $('#r-d').textContent !== '0 م', $('#r-d').textContent);
} catch (e) { ok('script', false, e.stack || e); }
ok('no errors', !errs.length, errs.join(' | '));
return out.join('\n');
