// يعطي الواجهة على الآيفون الوظائف نفسها التي يوفرها غلاف أندرويد (window.DoroobNative)، وموقعاً من CoreLocation.
(() => {
  const send = (...a) => webkit.messageHandlers.native.postMessage(a), ask = f => prompt('native:' + f);
  const N = { canSpeak: () => ask('canSpeak') === '1', adPrivacy: () => ask('adPrivacy') === '1', drainTrack: () => ask('drainTrack') || '[]' };
  for (const f of ['speak', 'hush', 'keepAwake', 'copy', 'share', 'saveFile', 'startTrack', 'stopTrack', 'ads', 'openAdPrivacy', 'sms', 'signal']) N[f] = (...a) => send(f, ...a);
  window.DoroobNative = N;
  const W = new Map(); let id = 0;
  const geo = {
    watchPosition(ok, err) { W.set(++id, [ok, err]); send('geo', true); return id; },
    clearWatch(i) { if (W.delete(i) && !W.size) send('geo', false); },
    getCurrentPosition(ok, err) { const i = geo.watchPosition(p => { geo.clearWatch(i); ok(p); }, e => { geo.clearWatch(i); err?.(e); }); },
  };
  Object.defineProperty(navigator, 'geolocation', { value: geo });
  window.__fix = (longitude, latitude, accuracy, altitude, speed, heading, timestamp) => { for (const [ok] of [...W.values()]) ok({ coords: { longitude, latitude, accuracy, altitude, speed, heading }, timestamp }); };
  window.__geoError = code => { for (const [, err] of [...W.values()]) err?.({ code }); };
  addEventListener('DOMContentLoaded', () => document.querySelector('#file')?.removeAttribute('accept')); // الملفات لا يعرف نوع gpx
})();
