// Renders promo.html frame-by-frame → _video.mp4 + _sfx.json  (node capture.mjs [preview times...])
import { createRequire } from 'module'; const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
import http from 'http'; import fs from 'fs'; import path from 'path'; import { spawn } from 'child_process';
const HERE = path.dirname(new URL(import.meta.url).pathname), FPS = 30;
const TYPES = {'.html':'text/html','.js':'text/javascript','.json':'application/json','.png':'image/png','.woff2':'font/woff2'};
const srv = http.createServer((q, r) => { const f = path.join(HERE, decodeURIComponent(q.url.split('?')[0]));
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, {'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream'}); r.end(d); } }); }).listen(8765);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const pg = await b.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
pg.on('pageerror', e => console.log('PAGEERROR', e.message));
pg.on('console', m => { if (m.type() === 'error') console.log('console:', m.text()); });
await pg.goto('http://127.0.0.1:8765/promo.html');
await pg.waitForFunction('window.seek && window.SFX', null, { timeout: 60000 });
await pg.evaluate('seek(0)'); await pg.waitForTimeout(1500);
const only = process.argv.slice(2);
if (only.length) {
  for (const t of only) { await pg.evaluate(`seek(${t})`); await pg.screenshot({ path: path.join(process.env.SNAPDIR || '.', `snap_${t}.jpg`), type: 'jpeg', quality: 80 }); }
} else {
  const dur = await pg.evaluate('DUR'); fs.writeFileSync(path.join(HERE, '_sfx.json'), JSON.stringify({ dur, sfx: await pg.evaluate('SFX') }));
  const n = Math.round(dur * FPS);
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-vcodec', 'mjpeg', '-r', '' + FPS, '-i', '-',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '17', '-preset', 'medium', path.join(HERE, '_video.mp4')], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let i = 0; i < n; i++) {
    await pg.evaluate(`seek(${i / FPS})`);
    const buf = await pg.screenshot({ type: 'jpeg', quality: 94 });
    if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
    if (i % 60 === 0) console.log(`${i}/${n}`);
  }
  ff.stdin.end(); await new Promise(r => ff.on('close', r));
}
await b.close(); srv.close();
