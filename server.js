// خادم محلي بسيط: node server.js  ثم افتح http://localhost:8080
const http = require('http'), fs = require('fs'), path = require('path'), root = path.join(__dirname, 'app'), port = +process.env.PORT || 8080;
const T = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', webmanifest: 'application/manifest+json', woff2: 'font/woff2', png: 'image/png', bin: 'application/octet-stream' };
http.createServer((q, r) => {
  let p; try { p = path.join(root, path.normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname))); } catch { r.writeHead(400).end(); return; }
  if (p !== root && !p.startsWith(root + path.sep)) { r.writeHead(403).end(); return; }
  if (p.endsWith(path.sep) || p === root) p = path.join(p, 'index.html');
  fs.stat(p, (e, s) => { if (e || !s.isFile()) return r.writeHead(404).end(); r.writeHead(200, { 'Content-Type': T[path.extname(p).slice(1)] || 'application/octet-stream', 'Content-Length': s.size, 'Cache-Control': 'no-cache' }); fs.createReadStream(p).pipe(r); });
}).listen(port, () => console.log(`مسالك البر: http://localhost:${port}`));
