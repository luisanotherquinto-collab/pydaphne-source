/* actv.js — decodificador de sprites .actv (ver act_slim.js).
 * Cada .actv trae los cuadros únicos de un personaje como video H.264. Aquí se decodifican
 * con WebCodecs, cada pixel vuelve a su índice de paleta (el color clave es transparente)
 * y se rearma el .pak RL2 que usa scene.js, así que el resto del motor no cambia.
 * El mapeo a paleta + RLE corre en varios Web Workers.
 * ACTV.toPak(bytes) -> { pak: Uint8Array, offs: { resIdx: [off, len] } }                  */
(function () {
  'use strict';
  let chain = Promise.resolve();          // un video a la vez (los decodificadores por hardware son pocos)

  /* ---------------------------------------------------------------- código compartido (main + worker) */
  function shared() {
    /* candidatos en YUV (BT.601 rango limitado, como x264 desde RGB) = colores usados + clave;
       distancia con la luma pesada ×6 (la croma viene a media resolución); tabla perezosa 7-6-6 bits */
    function makeNear(pb, used, key) {
      const toYUV = (r, g, b) => [16 + 0.257 * r + 0.504 * g + 0.098 * b, 128 - 0.148 * r - 0.291 * g + 0.439 * b, 128 + 0.439 * r - 0.368 * g - 0.071 * b];
      const ids = used.slice(), P = [];
      for (const i of ids) P.push(toYUV(pb[i * 4 + 2], pb[i * 4 + 1], pb[i * 4]));
      ids.push(255); P.push(toYUV(key[0], key[1], key[2]));
      const Y = new Float32Array(P.map(p => p[0])), U = new Float32Array(P.map(p => p[1])), V = new Float32Array(P.map(p => p[2]));
      const memo = new Int16Array(1 << 19).fill(-1);
      return (y, u, v) => {
        const k = (y >> 1) << 12 | (u >> 2) << 6 | (v >> 2); let r = memo[k];
        if (r >= 0) return r;
        const yy = (y | 1), uu = (u | 2), vv = (v | 2); let bd = 1e12; r = 255;
        for (let n = 0; n < ids.length; n++) { const a = Y[n] - yy, b = U[n] - uu, c = V[n] - vv, d = a * a * 6 + b * b + c * c; if (d < bd) { bd = d; r = ids[n]; } }
        memo[k] = r; return r;
      };
    }
    /* limpieza del borde: el color clave se mezcla con el contorno (croma 4:2:0) y deja puntos
       claros por fuera de la línea; un pixel opaco del borde mucho más claro que su vecino opaco
       más oscuro vuelve a ser transparente */
    function cleanEdges(idx, w, h, lum) {
      const kill = [];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x, c = idx[i]; if (c === 255) continue;
        if (!(x === 0 || y === 0 || x === w - 1 || y === h - 1 || idx[i - 1] === 255 || idx[i + 1] === 255 || idx[i - w] === 255 || idx[i + w] === 255)) continue;
        let mn = 999;
        for (let dy = -1; dy <= 1; dy++) { const yy = y + dy; if (yy < 0 || yy >= h) continue; for (let dx = -1; dx <= 1; dx++) { const xx = x + dx; if ((!dx && !dy) || xx < 0 || xx >= w) continue; const v = idx[yy * w + xx]; if (v !== 255 && lum[v] < mn) mn = lum[v]; } }
        if (mn === 999 || lum[c] > mn + 70) kill.push(i);
      }
      for (const i of kill) idx[i] = 255;
    }
    /* RL2 sin cmap: corrida = cuenta (1..127) + color de 8 bits; fila termina en 0,0 alineado a byte */
    function encodeRLE(idx, w, h) {
      const out = new Uint8Array(w * h + h * 2 + 16); let bp = 0, half = false;
      const nib = v => { if (!half) { out[bp] = v << 4; half = true; } else { out[bp++] |= v; half = false; } };
      const align = () => { if (half) { bp++; half = false; } };
      let lastRow = -1;
      for (let y = h - 1; y >= 0 && lastRow < 0; y--) for (let x = 0; x < w; x++) if (idx[y * w + x] !== 255) { lastRow = y; break; }
      for (let y = 0; y <= lastRow; y++) {
        const o = y * w; let end = w; while (end > 0 && idx[o + end - 1] === 255) end--;
        let x = 0;
        while (x < end) {
          const c = idx[o + x]; let n = 1; while (x + n < end && n < 127 && idx[o + x + n] === c) n++;
          if (n < 8) nib(n); else { nib(8 | (n >> 4)); nib(n & 15); }
          nib(c >> 4); nib(c & 15); x += n;
        }
        nib(0); nib(0); align();
      }
      if (lastRow < h - 1) { nib(0); nib(1); align(); }
      return out.slice(0, bp);
    }
    /* un cuadro en YUV (I420 / NV12) -> RLE */
    function frameYUV(ctx, t) {
      const { buf, fmt, pl, ox, oy, w, h } = t, near = ctx.near, idx = new Uint8Array(w * h);
      const Yo = pl[0].offset, Ys = pl[0].stride;
      for (let yy = 0; yy < h; yy++) {
        const sy = oy + yy, yrow = Yo + sy * Ys;
        if (fmt === 'NV12') {
          const crow = pl[1].offset + (sy >> 1) * pl[1].stride;
          for (let xx = 0; xx < w; xx++) { const sx = ox + xx, o = crow + (sx & ~1); idx[yy * w + xx] = near(buf[yrow + sx], buf[o], buf[o + 1]); }
        } else {
          const urow = pl[1].offset + (sy >> 1) * pl[1].stride, vrow = pl[2].offset + (sy >> 1) * pl[2].stride;
          for (let xx = 0; xx < w; xx++) { const sx = ox + xx; idx[yy * w + xx] = near(buf[yrow + sx], buf[urow + (sx >> 1)], buf[vrow + (sx >> 1)]); }
        }
      }
      cleanEdges(idx, w, h, ctx.lum);
      return encodeRLE(idx, w, h);
    }
    function makeCtx(pb, used, key) {
      const lum = new Float32Array(256); for (let i = 0; i < 256; i++) lum[i] = pb[i * 4 + 2] * 0.299 + pb[i * 4 + 1] * 0.587 + pb[i * 4] * 0.114;
      return { near: makeNear(pb, used, key), lum };
    }
    return { makeCtx, frameYUV, cleanEdges, encodeRLE };
  }
  const S = shared();

  /* ---------------------------------------------------------------- pool de workers */
  let pool = null;
  function getPool() {
    if (pool !== null) return pool;
    try {
      const src = 'const S=(' + shared.toString() + ')(); let ctx=null;\n' +
        'onmessage=e=>{const m=e.data; if(m.init){ctx=S.makeCtx(m.pb,m.used,m.key);return;} const enc=S.frameYUV(ctx,m); postMessage({i:m.i,enc},[enc.buffer]);};';
      const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      const n = Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 4) - 1));
      pool = [];
      for (let k = 0; k < n; k++) { const w = new Worker(url); w.jobs = new Map(); w.onmessage = e => { const j = w.jobs.get(e.data.i); w.jobs.delete(e.data.i); j(e.data.enc); }; pool.push(w); }
    } catch (e) { pool = []; }
    return pool;
  }

  function parse(b) {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    if (String.fromCharCode(b[0], b[1], b[2], b[3]) !== 'ACTV') throw new Error('actv: firma inválida');
    const jl = dv.getUint32(8, true);
    const meta = JSON.parse(new TextDecoder().decode(b.subarray(12, 12 + jl)));
    let p = 12 + jl; const n = dv.getUint32(p, true); p += 4; const chunks = [];
    for (let i = 0; i < n; i++) { const l = dv.getUint32(p, true); p += 4; chunks.push(b.subarray(p, p + l)); p += l; }
    return { meta, chunks };
  }

  async function decodeAll(meta, chunks, onFrame) {
    if (typeof VideoDecoder === 'undefined') throw new Error('Este navegador no tiene WebCodecs (VideoDecoder): usa Chrome, Edge, Firefox 130+ o Safari 16.4+ por localhost o HTTPS');
    let err = null, n = 0; const pending = [];
    const dec = new VideoDecoder({
      output: f => {
        let r = null; try { r = onFrame(f, n++); } catch (e) { err = e; }
        if (r && r.then) pending.push(r.then(() => f.close(), e => { err = e; f.close(); })); else f.close();
      }, error: e => { err = e; }
    });
    const cfg = { codec: meta.codec, codedWidth: meta.w, codedHeight: meta.h, optimizeForLatency: true };
    try { const s = await VideoDecoder.isConfigSupported(cfg); if (!s.supported) cfg.codec = 'avc1.640033'; } catch (e) { }
    dec.configure(cfg);
    for (let i = 0; i < chunks.length; i++) {
      if (err) break;
      const d = chunks[i]; let key = false;
      for (let k = 0; k + 4 < d.length; k++) if (d[k] === 0 && d[k + 1] === 0 && d[k + 2] === 1) { if ((d[k + 3] & 31) === 5) { key = true; break; } k += 2; }
      dec.decode(new EncodedVideoChunk({ type: key ? 'key' : 'delta', timestamp: i * 41667, data: d }));
      while (dec.decodeQueueSize > 12) await new Promise(r => { if ('ondequeue' in dec) dec.addEventListener('dequeue', r, { once: true }); else setTimeout(r, 0); });
    }
    await dec.flush(); dec.close(); await Promise.all(pending);
    if (err) throw err;
    if (n !== chunks.length) throw new Error('actv: ' + n + '/' + chunks.length + ' cuadros');
  }

  async function toPak(bytes) {
    const { meta, chunks } = parse(bytes);
    const pb = Uint8Array.from(atob(meta.pal), c => c.charCodeAt(0));
    let ctx = null; const local = () => ctx || (ctx = S.makeCtx(pb, meta.used, meta.key));
    const P = getPool(); for (const w of P) w.postMessage({ init: 1, pb, used: meta.used, key: meta.key });
    let rr = 0, cv = null, cx = null;
    const enc = new Array(chunks.length), jobs = [];
    await decodeAll(meta, chunks, (vf, i) => {
      const [x, y, w, h] = meta.u[i];
      if (!w || !h) { enc[i] = new Uint8Array([0x01]); return; }
      const fx = x - meta.x0, fy = y - meta.y0;
      const rx = fx & ~1, ry = fy & ~1, rw = Math.min(meta.w - rx, (fx + w - rx + 1) & ~1), rh = Math.min(meta.h - ry, (fy + h - ry + 1) & ~1);
      const fmt = vf.format;
      if (fmt === 'I420' || fmt === 'NV12' || fmt === 'I420A') {
        const rect = { x: rx, y: ry, width: rw, height: rh };
        const buf = new Uint8Array(vf.allocationSize({ rect }));
        return vf.copyTo(buf, { rect }).then(layout => {
          const pl = layout.map(l => ({ offset: l.offset, stride: l.stride }));
          const t = { i, buf, fmt: fmt === 'NV12' ? 'NV12' : 'I420', pl, ox: fx - rx, oy: fy - ry, w, h };
          if (P.length) { const wk = P[rr++ % P.length]; jobs.push(new Promise(res => wk.jobs.set(i, e => { enc[i] = e; res(); }))); wk.postMessage(t, [buf.buffer]); }
          else enc[i] = S.frameYUV(local(), t);
        });
      }
      /* formato opaco (textura de GPU): pasar por un canvas */
      if (!cv) { cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(meta.w, meta.h) : Object.assign(document.createElement('canvas'), { width: meta.w, height: meta.h }); cx = cv.getContext('2d', { willReadFrequently: true }); }
      cx.drawImage(vf, 0, 0);
      const d = cx.getImageData(fx, fy, w, h).data, near = local().near, idx = new Uint8Array(w * h);
      for (let k = 0; k < w * h; k++) { const r = d[k * 4], g = d[k * 4 + 1], b = d[k * 4 + 2]; idx[k] = near(16 + 0.257 * r + 0.504 * g + 0.098 * b | 0, 128 - 0.148 * r - 0.291 * g + 0.439 * b | 0, 128 + 0.439 * r - 0.368 * g - 0.071 * b | 0); }
      S.cleanEdges(idx, w, h, local().lum); enc[i] = S.encodeRLE(idx, w, h);
    });
    await Promise.all(jobs);
    /* rearmar el .pak: por recurso, cabecera (nfr, nmap=0) + cuadros de 16 bytes + datos */
    let total = 0; const order = Object.keys(meta.res);
    for (const ri of order) { total += 4; for (const [u] of meta.res[ri]) total += 16 + enc[u].length; }
    const pak = new Uint8Array(total), offs = {}; let p = 0;
    for (const ri of order) {
      const list = meta.res[ri], off = p;
      pak[p] = list.length & 255; pak[p + 1] = list.length >> 8; p += 4;
      for (const [u, x, y, w, h] of list) {
        const e = enc[u];
        pak[p] = w & 255; pak[p + 1] = w >> 8; pak[p + 2] = h & 255; pak[p + 3] = h >> 8; pak[p + 4] = 1;
        pak[p + 8] = e.length & 255; pak[p + 9] = (e.length >> 8) & 255; pak[p + 10] = (e.length >> 16) & 255; pak[p + 11] = e.length >>> 24;
        pak[p + 12] = x & 255; pak[p + 13] = x >> 8; pak[p + 14] = y & 255; pak[p + 15] = y >> 8;
        pak.set(e, p + 16); p += 16 + e.length;
      }
      offs[ri] = [off, p - off];
    }
    return { pak, offs };
  }

  window.ACTV = { toPak: bytes => (chain = chain.then(() => toPak(bytes), () => toPak(bytes))), encodeRLE: S.encodeRLE };
})();
