#!/usr/bin/env node
/* act_slim.js — adelgaza un build de The Act (salida de build_act.py) para el receptor.
 *
 *   node act_slim.js <build_entrada> <build_salida> [opciones]
 *
 *   --start 02          nivel de inicio (id de main.story; "-" = desde la intro; sin la opción se respeta el del build)
 *   --crf-sprites 30    calidad de los personajes (H.264; menor = mejor)
 *   --crf-movies 33     calidad de las películas
 *   --crf-credits 38    calidad de los créditos
 *   --preset medium     preset de x264 (veryfast = más rápido y más grande)
 *   --opus 48           kbps por canal del audio (Opus)
 *   --jpg 10            calidad de los fondos animados (escala mjpeg 2..31; mayor = más chico)
 *
 * Qué hace (requiere node 18+ y ffmpeg con libx264 + libopus):
 *   - .pak (sprites RLE de 8 bits) -> .actv: los cuadros únicos de cada personaje van como
 *     un video H.264 (color clave = transparente); el runtime (js/actv.js) lo decodifica con
 *     WebCodecs, regresa cada pixel a su índice de paleta y rearma el .pak RLE en memoria,
 *     así que el motor, las paletas animadas y la lógica recompilada no cambian.
 *   - audio FLAC -> Opus (.ogg); películas MP4 recomprimidas; fondos JPG recomprimidos.
 *   - js/build.js: rutas nuevas y "start" (nivel de inicio).
 */
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process'), crypto = require('crypto');

const argv = process.argv.slice(2);
if (argv.length < 2) { console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(1, 20).join('\n')); process.exit(1); }
const [SRC, DST] = argv;
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const START = opt('start', null), CRF_S = opt('crf-sprites', '30'), CRF_M = opt('crf-movies', '33'), CRF_C = opt('crf-credits', '38'), PRESET = opt('preset', 'medium');
const OPUS = +opt('opus', '48'), JPGQ = opt('jpg', '10');
const FF = opt('ffmpeg', 'ffmpeg');
const log = (...a) => console.log(...a);
const run = args => { const r = cp.spawnSync(FF, ['-v', 'error', '-y', ...args], { stdio: ['ignore', 'inherit', 'inherit'] }); if (r.status !== 0) throw new Error('ffmpeg falló: ' + args.join(' ')); };

/* ------------------------------------------------------------ RL2 (igual que js/scene.js) */
function rleFrames(pak, off) {
  const nfr = pak[off] | pak[off + 1] << 8, nmap = pak[off + 2];
  const cmap = nmap ? pak.subarray(off + 4, off + 4 + nmap) : null; let p = off + 4 + nmap; const fr = [];
  for (let i = 0; i < nfr; i++) {
    const w = pak[p] | pak[p + 1] << 8, h = pak[p + 2] | pak[p + 3] << 8, comp = pak[p + 4];
    const size = (pak[p + 8] | pak[p + 9] << 8 | pak[p + 10] << 16 | pak[p + 11] << 24) >>> 0;
    const x = pak[p + 12] | pak[p + 13] << 8, y = pak[p + 14] | pak[p + 15] << 8;
    fr.push({ w, h, comp, x, y, data: p + 16 }); p += 16 + size;
  }
  return { cmap, fr };
}
function rleDecode(b, f, cmap) {
  const out = new Uint8Array(f.w * f.h).fill(255); let p = f.data, pos = 0;
  const nib = () => { const by = b[p + (pos >> 1)]; const v = (pos & 1) ? (by & 15) : (by >> 4); pos++; return v; };
  const num = n => n < 8 ? n : (((n << 4) & 0x70) | nib());
  const color = () => {
    if (!cmap) { const q = p + (pos >> 1); const c = (pos & 1) ? (((b[q] << 4) | (b[q + 1] >> 4)) & 255) : b[q]; pos += 2; return c; }
    let v = nib(); if (v >= 8) { v = num(v); if (v === 0x7f) { let w2 = nib(); w2 = w2 >= 8 ? num(w2) : w2; v = (v + w2) & 255; } } return cmap[v];
  };
  if (f.comp === 0) { out.set(b.subarray(p, p + f.w * f.h)); return out; }
  for (let row = 0; row < f.h; row++) {
    let x = 0;
    for (;;) {
      const n0 = nib();
      if (n0) { const cnt = num(n0), c = color(); if (c !== 255) out.fill(c, row * f.w + Math.min(x, f.w), row * f.w + Math.min(x + cnt, f.w)); x += cnt; }
      else {
        const n1 = nib();
        if (n1 === 0) { p += (pos + 1) >> 1; pos = 0; break; }
        if (n1 === 1) return out;
        if (n1 === 2) { x += 255; continue; }
        const cnt = num(n1); for (let k = 0; k < cnt; k++) { const c = color(); if (c !== 255 && x < f.w) out[row * f.w + x] = c; x++; }
      }
    }
  }
  return out;
}

/* ------------------------------------------------------------ .pak -> .actv */
/* formato .actv (little endian):
 *   "ACTV" u32 version=1 | u32 len_json | json | u32 nchunks | (u32 len, bytes) * nchunks
 *   json: { w, h, x0, y0, key:[r,g,b], codec, used:[índices de paleta], res:{ resIdx: [[u, x, y, w, h], ...] } }
 *   u = cuadro único (orden de decodificación del video, sin B-frames)                */
async function packActv(pak, man, pakName, outFile) {
  const resList = man.resources.map((r, i) => [r, i]).filter(([r]) => r.kind === 'rle' && r.pak === pakName);
  const ch = man.chars.find(c => c.nodes.concat(c.arcs).some(i => i >= 0 && man.resources[i].kind === 'rle' && man.resources[i].pak === pakName));
  const palb = Buffer.from(man.resources[ch ? ch.pal : man.gpal].data, 'base64');
  const seen = new Map(), uniq = [], res = {}, used = new Uint8Array(256);
  let x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0;
  for (const [r, ri] of resList) {
    const { cmap, fr } = rleFrames(pak, r.off); res[ri] = [];
    for (const f of fr) {
      const d = rleDecode(pak, f, cmap);
      const h = crypto.createHash('sha1').update(d).update(new Uint8Array(new Uint16Array([f.x, f.y, f.w, f.h]).buffer)).digest('hex');
      let u = seen.get(h);
      if (u === undefined) {
        u = uniq.length; seen.set(h, u); uniq.push({ f, d });
        for (const v of d) used[v] = 1;
        if (f.w && f.h) { x0 = Math.min(x0, f.x); y0 = Math.min(y0, f.y); x1 = Math.max(x1, f.x + f.w); y1 = Math.max(y1, f.y + f.h); }
      }
      res[ri].push([u, f.x, f.y, f.w, f.h]);
    }
  }
  if (!uniq.length) return null;
  if (x0 > x1) { x0 = y0 = 0; x1 = y1 = 2; }
  x0 &= ~1; y0 &= ~1; const VW = Math.max(16, (x1 - x0 + 1) & ~1), VH = Math.max(16, (y1 - y0 + 1) & ~1);
  used[255] = 0; const usedList = []; for (let i = 0; i < 255; i++) if (used[i]) usedList.push(i);
  /* color clave: el candidato más lejano (en YUV, luma ×6 como en js/actv.js) de los colores usados */
  const yuv = i => { const r = palb[i * 4 + 2], g = palb[i * 4 + 1], b = palb[i * 4]; return [0.257 * r + 0.504 * g + 0.098 * b, -0.148 * r - 0.291 * g + 0.439 * b, 0.439 * r - 0.368 * g - 0.071 * b]; };
  const UY = usedList.map(yuv);
  let key = [0, 255, 0], kd = -1;
  for (const r of [0, 128, 255]) for (const g of [0, 128, 255]) for (const b of [0, 128, 255]) {
    const k = [0.257 * r + 0.504 * g + 0.098 * b, -0.148 * r - 0.291 * g + 0.439 * b, 0.439 * r - 0.368 * g - 0.071 * b];
    let md = 1e9; for (const c of UY) md = Math.min(md, (c[0] - k[0]) ** 2 * 6 + (c[1] - k[1]) ** 2 + (c[2] - k[2]) ** 2);
    if (md > kd) { kd = md; key = [r, g, b]; }
  }
  const tmp = outFile + '.264';
  const ff = cp.spawn(FF, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', VW + 'x' + VH, '-r', '24', '-i', '-',
    '-c:v', 'libx264', '-preset', PRESET, '-tune', 'animation', '-crf', CRF_S, '-g', '480', '-bf', '0', '-pix_fmt', 'yuv420p',
    '-color_range', 'tv', '-colorspace', 'bt470bg', '-x264-params', 'aud=1', '-f', 'h264', tmp], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((ok, ko) => ff.on('close', c => c === 0 ? ok() : ko(new Error('x264 ' + c))));
  const fb = Buffer.alloc(VW * VH * 3);
  for (const { f, d } of uniq) {
    for (let i = 0; i < VW * VH; i++) { fb[i * 3] = key[0]; fb[i * 3 + 1] = key[1]; fb[i * 3 + 2] = key[2]; }
    for (let y = 0; y < f.h; y++) {
      const yy = f.y - y0 + y; if (yy < 0 || yy >= VH) continue;
      for (let x = 0; x < f.w; x++) {
        const c = d[y * f.w + x]; if (c === 255) continue; const xx = f.x - x0 + x; if (xx < 0 || xx >= VW) continue;
        const o = (yy * VW + xx) * 3; fb[o] = palb[c * 4 + 2]; fb[o + 1] = palb[c * 4 + 1]; fb[o + 2] = palb[c * 4];
      }
    }
    if (!ff.stdin.write(Buffer.from(fb))) await new Promise(r => ff.stdin.once('drain', r));
  }
  ff.stdin.end(); await done;
  /* Annex-B -> access units (cada uno empieza con AUD 00 00 00 01 09) */
  const es = fs.readFileSync(tmp); fs.unlinkSync(tmp);
  const starts = []; let sps = null;
  for (let i = 0; i + 4 < es.length; i++) {
    if (es[i] === 0 && es[i + 1] === 0 && ((es[i + 2] === 1) || (es[i + 2] === 0 && es[i + 3] === 1))) {
      const hdr = es[i + 2] === 1 ? i + 3 : i + 4, t = es[hdr] & 31;
      if (t === 9) starts.push(i);
      if (t === 7 && !sps) sps = es.subarray(hdr + 1, hdr + 4);
      i = hdr;
    }
  }
  starts.push(es.length);
  const chunks = []; for (let k = 0; k + 1 < starts.length; k++) chunks.push(es.subarray(starts[k], starts[k + 1]));
  if (chunks.length !== uniq.length) throw new Error(`${pakName}: ${chunks.length} AUs para ${uniq.length} cuadros`);
  const codec = 'avc1.' + [...sps].map(v => v.toString(16).padStart(2, '0')).join('');
  const json = Buffer.from(JSON.stringify({ w: VW, h: VH, x0, y0, key, codec, used: usedList, pal: palb.toString('base64'), u: uniq.map(({ f }) => [f.x, f.y, f.w, f.h]), res }));
  const parts = [Buffer.from('ACTV'), u32(1), u32(json.length), json, u32(chunks.length)];
  for (const c of chunks) parts.push(u32(c.length), c);
  fs.writeFileSync(outFile, Buffer.concat(parts));
  return { frames: uniq.length, size: fs.statSync(outFile).size };
}
const u32 = v => { const b = Buffer.alloc(4); b.writeUInt32LE(v >>> 0); return b; };

/* ------------------------------------------------------------ build completo */
function copyTree(s, d, skip) {
  fs.mkdirSync(d, { recursive: true });
  for (const e of fs.readdirSync(s, { withFileTypes: true })) {
    const a = path.join(s, e.name), b = path.join(d, e.name);
    if (e.isDirectory()) copyTree(a, b, skip); else if (!skip(a)) fs.copyFileSync(a, b);
  }
}
const sizeOf = p => { let n = 0; for (const e of fs.readdirSync(p, { withFileTypes: true })) { const q = path.join(p, e.name); n += e.isDirectory() ? sizeOf(q) : fs.statSync(q).size; } return n; };
const DEDUP = new Map();
const MB = n => (n / 1048576).toFixed(1) + ' MB';

(async () => {
  const SD = path.join(SRC, 'data'), DD = path.join(DST, 'data');
  if (path.resolve(SRC) === path.resolve(DST)) throw new Error('la salida debe ser otra carpeta');
  log(`[act_slim] ${SRC} (${MB(sizeOf(SRC))}) -> ${DST}`);
  copyTree(SRC, DST, f => /\.(pak|flac|mp4|jpg)$/i.test(f));
  const t0 = Date.now();
  /* escenas */
  for (const seq of fs.readdirSync(SD).filter(d => fs.existsSync(path.join(SD, d, 'manifest.json'))).sort()) {
    const manPath = path.join(SD, seq, 'manifest.json'), man = JSON.parse(fs.readFileSync(manPath, 'utf8'));
    let a = 0, b = 0;
    for (const [k, rel] of Object.entries(man.paks)) {
      const pak = new Uint8Array(fs.readFileSync(path.join(SD, rel)));
      /* los sub-niveles (18a..18p) repiten personajes: mismo .pak y mismos recursos -> un solo .actv */
      const sig = crypto.createHash('sha1').update(pak).update(JSON.stringify(man.resources.map((r, i) => r.kind === 'rle' && r.pak === k ? [i, r.off, r.len] : 0).filter(Boolean)))
        .update(String((() => { const c = man.chars.find(c => c.nodes.concat(c.arcs).some(i => i >= 0 && man.resources[i].kind === 'rle' && man.resources[i].pak === k)); return man.resources[c ? c.pal : man.gpal].data; })())).digest('hex');
      if (DEDUP.has(sig)) { man.paks[k] = DEDUP.get(sig); a += pak.length; continue; }
      const nrel = rel.replace(/\.pak$/i, '.actv');
      const r = await packActv(pak, man, k, path.join(DD, nrel));
      if (r) DEDUP.set(sig, nrel);
      if (r) { man.paks[k] = nrel; a += pak.length; b += r.size; }
      else fs.copyFileSync(path.join(SD, rel), path.join(DD, rel));
    }
    for (const r of man.resources) if (r.kind === 'snd' && /\.flac$/i.test(r.file)) {
      const o = r.file.replace(/\.flac$/i, '.ogg');
      if (!fs.existsSync(path.join(DD, o))) run(['-i', path.join(SD, r.file), '-c:a', 'libopus', '-b:a', OPUS + 'k', '-vbr', 'on', path.join(DD, o)]);
      r.file = o;
    }
    for (const g of man.bgs) if (g.file && /\.jpg$/i.test(g.file) && !fs.existsSync(path.join(DD, g.file))) run(['-i', path.join(SD, g.file), '-q:v', JPGQ, path.join(DD, g.file)]);
    man.slim = { actv: 1 };
    fs.writeFileSync(manPath.replace(SD, DD), JSON.stringify(man));
    log(`  ${seq}: sprites ${MB(a)} -> ${MB(b)}`);
  }
  /* jpg/flac sueltos (pantallas, ui) */
  const walk = (d, fn) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const q = path.join(d, e.name); e.isDirectory() ? walk(q, fn) : fn(q); } };
  walk(SD, f => {
    const o = f.replace(SD, DD);
    if (/\.jpg$/i.test(f) && !fs.existsSync(o)) run(['-i', f, '-q:v', JPGQ, o]);
    if (/\.flac$/i.test(f) && !fs.existsSync(o.replace(/\.flac$/i, '.ogg'))) run(['-i', f, '-c:a', 'libopus', '-b:a', OPUS + 'k', o.replace(/\.flac$/i, '.ogg')]);
  });
  /* películas */
  walk(SD, f => {
    if (!/\.mp4$/i.test(f)) return; const o = f.replace(SD, DD); fs.mkdirSync(path.dirname(o), { recursive: true });
    const crf = /credits/i.test(f) ? CRF_C : CRF_M;
    run(['-i', f, '-map', '0:v:0', '-map', '0:a?', '-c:v', 'libx264', '-preset', PRESET, '-tune', 'animation', '-crf', crf, '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '56k', '-ac', '1', '-movflags', '+faststart', o]);
  });
  /* build.js: rutas y nivel de inicio */
  const bj = path.join(DST, 'js', 'build.js'); let s = fs.readFileSync(bj, 'utf8');
  const B = JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1));
  if (B.ui && B.ui.coin) B.ui.coin = B.ui.coin.replace(/\.flac$/i, '.ogg');
  if (START !== null) B.start = START === '-' ? null : START; B.slim = { actv: 1, crfSprites: +CRF_S, crfMovies: +CRF_M, opus: OPUS };
  fs.writeFileSync(bj, '// configuracion de este build (generado por build_act.py; adelgazado con act_slim.js)\nwindow.ACT_BUILD=' + JSON.stringify(B, null, 1) + ';\n');
  /* runtime: decodificador .actv */
  /* runtime: motor actualizado (shell.js con el cargador .actv) + decodificador */
  const rt = path.join(__dirname, 'runtime', 'js');
  if (fs.existsSync(rt)) for (const f of fs.readdirSync(rt)) if (f.endsWith('.js')) fs.copyFileSync(path.join(rt, f), path.join(DST, 'js', f));
  log(`[act_slim] listo en ${((Date.now() - t0) / 1000).toFixed(0)} s: ${MB(sizeOf(DST))}`);
})().catch(e => { console.error('[act_slim] ' + e.message); process.exit(1); });
