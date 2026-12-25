/* ==========================================================================
 *  Time Traveler (Virtual Image Productions / Sega 1991) — portado del driver
 *  MAME sega/timetrv.cpp: 80188 (con temporizadores y controlador de
 *  interrupciones internos), 2× 8255, NS16450 hacia un Pioneer LD-V4200 (HLE
 *  de MAME ldv4200hle.cpp), EEPROM 2816, display de 16 caracteres y DAC de 1 bit.
 * ========================================================================== */
'use strict';
class LDV4200 {
  constructor(ldp, m, send) { this.ldp = ldp; this.m = m; this.send = send; this.buf = ''; this.pending = null; this.mark = -1; this.log = []; }
  rx(ch) {
    if (ch === 0x0D) { const b = this.buf.toUpperCase(); this.buf = ''; this.process(b); return; }
    if (this.buf.length < 64) this.buf += String.fromCharCode(ch);
  }
  reply(s) { this.m.after(3000, () => this.send(s + '\r')); }
  process(b) {
    const L = this.ldp; if (this.log.length < 200) this.log.push(b);
    let i = 0, running = false;
    while (i < b.length) {
      let num = null; const mm = b.slice(i).match(/^\d{1,7}/); if (mm) { num = +mm[0]; i += mm[0].length; }
      const cmd = b.substr(i, 2); i += 2;
      switch (cmd) {
        case 'SA': L.pause(); break;
        case 'PL': L.play(); if (num !== null) { this.mark = num; this.pending = 'mark'; running = true; } break;
        case 'PA': case 'ST': L.pause(); break;
        case 'SF': L.stepForward(); break; case 'SR': L.stepBackward(); break;
        case 'MF': L.changeSpeed(1, 1); if (num !== null) { this.mark = num; this.pending = 'mark'; running = true; } break;
        case 'SE': L.search(num || 0, false); this.pending = 'search'; running = true; break;
        case 'SM': this.mark = num === null ? -1 : num; break;
        case 'AD': if (num !== null) { L.audio1 = !!(num & 1); L.audio2 = !!(num & 2); } break;
        case 'VD': this.video = num !== 0; break;
        case '?F': this.reply(String(L.curFrame).padStart(5, '0')); return;
        case '?P': this.reply('P0' + (L.status === LDP_PLAYING ? 4 : 5)); return;
        case '?X': this.reply('P1537'); return;
        default: break;
      }
    }
    if (!running) this.reply('R');
  }
  field() {
    const L = this.ldp; L.field();
    if (this.pending === 'search' && L.status === LDP_PAUSED) { this.pending = null; this.reply('R'); }
    else if (this.mark >= 0 && L.status === LDP_PLAYING && L.curFrame >= this.mark) { L.pause(); this.mark = -1; if (this.pending === 'mark') { this.pending = null; this.reply('R'); } }
  }
}

/* ---- Gabinete holográfico de Time Traveler: el video flota sobre el escenario de vidrio negro (Glass Stage de la
   p. 27 del manual: triángulo, cuadrado, largo, alto, redondo, triángulo en el arco del fondo), el display de 16
   caracteres de 14 segmentos (placa con ICM7243) en verde y reflejado en el vidrio, y el borde naranja del mueble ---- */
const TT_SEG = (() => {   /* bits: a0 b1 c2 d3 e4 f5 g6 h7(g2) j8(vertical sup.) m9(vertical inf.) w10(diag. inf. izq.) x11(diag. sup. izq.) y12(diag. sup. der.) z13(diag. inf. der.) */
  const B = { a: 0, b: 1, c: 2, d: 3, e: 4, f: 5, g: 6, h: 7, j: 8, m: 9, w: 10, x: 11, y: 12, z: 13 };
  const F = { '0': 'abcdefwy', '1': 'bcy', '2': 'abdegh', '3': 'abcdh', '4': 'bcfgh', '5': 'acdfgh', '6': 'acdefgh', '7': 'abc', '8': 'abcdefgh', '9': 'abcdfgh',
    A: 'abcefgh', B: 'abcdhjm', C: 'adef', D: 'abcdjm', E: 'adefg', F: 'aefg', G: 'acdefh', H: 'bcefgh', I: 'adjm', J: 'bcde', K: 'efgyz', L: 'def', M: 'bcefxy',
    N: 'bcefxz', O: 'abcdef', P: 'abefgh', Q: 'abcdefz', R: 'abefghz', S: 'acdfgh', T: 'ajm', U: 'bcdef', V: 'efwy', W: 'bcefwz', X: 'wxyz', Y: 'xym', Z: 'adwy',
    '-': 'gh', '+': 'ghjm', '*': 'ghjmwxyz', '/': 'wy', '\\': 'xz', ':': 'jm', '!': 'jm', ',': 'w', "'": 'j', '"': 'bj', '=': 'dgh', '?': 'abhm', '$': 'acdfghjm',
    '<': 'yz', '>': 'xw', '(': 'yz', ')': 'xw', '[': 'adef', ']': 'abcd', '%': 'cfwy', '&': 'adegxyz', '#': 'bcdghjm', '@': 'abdefhj', '_': 'd', '^': 'wz' };
  const t = {}; for (const k in F) { let v = 0; for (const s of F[k]) v |= 1 << B[s]; t[k] = v; } return t;
})();
function ttCabinet(W, H) {
  const C = { W, H };
  const RH = 380, AX = 0.43, CROP = 0.9, RY0 = Math.round(300 - AX * RH);   /* el eje del reflejo del disco queda sobre el vidrio en y≈300 */
  const black = () => { const b = new Uint32Array(W * H); b.fill(0xFF000000); return b; };
  const addPx = (buf, i, r, g, b) => { const d = buf[i]; buf[i] = (0xFF000000 | (Math.min(255, ((d >> 16) & 255) + b) << 16) | (Math.min(255, ((d >> 8) & 255) + g) << 8) | Math.min(255, (d & 255) + r)) >>> 0; };
  /* ---------- fondo: interior del mueble y placa del display ---------- */
  const bg = black();
  for (let y = 0; y < 130; y++) for (let x = 0; x < W; x++) { const v = Math.max(0, 1 - y / 130) * Math.max(0, 1 - Math.abs(x - W / 2) / (W * 0.6)); bg[y * W + x] = rgba(v * 16 | 0, v * 8 | 0, v * 26 | 0); }
  const PX0 = 126, PX1 = 514, PY0 = 16, PY1 = 74, DIG_X = 136, DIG_Y = 31, DW = 23;
  swPaint(bg, W, H, swMask(sdRound((PX0 + PX1) / 2, (PY0 + PY1) / 2 + 1, (PX1 - PX0) / 2 + 1, (PY1 - PY0) / 2 + 1, 5)), [58, 62, 66]);
  swPaint(bg, W, H, swMask(sdRound((PX0 + PX1) / 2, (PY0 + PY1) / 2, (PX1 - PX0) / 2, (PY1 - PY0) / 2, 5)), [8, 9, 9]);
  swPaint(bg, W, H, swMask(sdRound((PX0 + PX1) / 2, (PY0 + PY1) / 2, (PX1 - PX0) / 2 - 4, (PY1 - PY0) / 2 - 4, 3)), [4, 12, 6]);
  const polys = segPolys(0, 0, 15, 28), segM = [], segG = [];
  for (let b = 0; b < 14; b++) { const sd = sdPoly(polys[b]); segM.push(swMask(sd)); segG.push(swBlur(swMask(sd, 1), 3)); }
  for (let i = 0; i < 16; i++) for (let b = 0; b < 14; b++) swPaint(bg, W, H, segM[b], [4, 11, 6], 1, DIG_X + DW * i + 4, DIG_Y);
  const plate = bg.slice();   /* placa sin encender */
  const cellY0 = DIG_Y - 6, cellH = 40, cells = new Map();
  const cell = v => { let c = cells.get(v); if (c) return c; const t = plate.slice(), x0 = DIG_X;
    for (let b = 0; b < 14; b++) if ((v >> b) & 1) swPaint(t, W, H, segG[b], [40, 255, 90], 0.5, x0 + 4, DIG_Y);
    for (let b = 0; b < 14; b++) if ((v >> b) & 1) swPaint(t, W, H, segM[b], [150, 255, 160], 1, x0 + 4, DIG_Y);
    c = new Uint32Array(DW * cellH); for (let y = 0; y < cellH; y++) for (let x = 0; x < DW; x++) c[y * DW + x] = t[(cellY0 + y) * W + x0 + x];
    if (cells.size > 300) cells.clear(); cells.set(v, c); return c; };
  /* ---------- luz que se suma: piezas de acrílico fluorescente, sus reflejos y el canto del vidrio ---------- */
  const lit = black();
  const ARC = { cx: 320, cy: 345, rx: 300, ry: 120 }, arcY = x => ARC.cy - ARC.ry * Math.sqrt(Math.max(0, 1 - ((x - ARC.cx) / ARC.rx) ** 2));
  for (let x = 24; x < W - 24; x++) { const y = arcY(x), yi = Math.floor(y), f = y - yi, k = 0.55 * Math.min(1, Math.min(x - 24, W - 24 - x) / 60);
    for (const [yy, a] of [[yi - 1, 0.25 * (1 - f)], [yi, 1 - f * 0.6], [yi + 1, 0.4 + f * 0.6], [yi + 2, 0.25 * f]]) if (yy >= 0 && yy < H) addPx(lit, yy * W + x, 30 * a * k | 0, 60 * a * k | 0, 70 * a * k | 0); }
  const shade = (c, k) => c.map(v => Math.min(255, Math.round(v * k)));
  const face = (pts, c) => swPaint(lit, W, H, swMask(sdPoly(pts)), c);
  const glow = (pts, c, a) => swPaint(lit, W, H, swBlur(swMask(sdPoly(pts), 2), 6), c, a);
  const props = [];
  const prop = (x, kind, col) => {
    const by = Math.round(arcY(x) + 5), s = 0.62 + (by - 228) / 55 * 0.38, P = [];
    const box = (w, h, d) => { const x0 = x - w * s / 2, x1 = x + w * s / 2, t = by - h * s, dx = d * s * 0.7 * (x < 320 ? 1 : -1), dy = -d * s * 0.45;
      P.push([[[x0, by], [x1, by], [x1, t], [x0, t]], 1], [[[x0, t], [x1, t], [x1 + dx, t + dy], [x0 + dx, t + dy]], 1.25],
        [dx > 0 ? [[x1, by], [x1 + dx, by + dy], [x1 + dx, t + dy], [x1, t]] : [[x0, by], [x0, t], [x0 + dx, t + dy], [x0 + dx, by + dy]], 0.62]); };
    if (kind === 'triangle') { const w = 62 * s, h = 70 * s; P.push([[[x - w / 2, by], [x + w * 0.12, by + 8 * s], [x + w * 0.05, by - h]], 1.1], [[[x + w * 0.12, by + 8 * s], [x + w / 2, by - 2 * s], [x + w * 0.05, by - h]], 0.7]); }
    else if (kind === 'wedge') { const w = 40 * s, h = 96 * s; P.push([[[x - w / 2, by], [x + w * 0.2, by + 4 * s], [x + w * 0.05, by - h], [x - w * 0.3, by - h * 0.92]], 1.05], [[[x + w * 0.2, by + 4 * s], [x + w / 2, by - 3 * s], [x + w * 0.26, by - h * 0.97], [x + w * 0.05, by - h]], 0.65]); }
    else if (kind === 'tall') box(30, 84, 16); else if (kind === 'long') box(26, 96, 22); else if (kind === 'square') box(50, 30, 14);
    else if (kind === 'round') { const r = 17 * s, h = 46 * s; for (let k = 0; k < 8; k++) { const xa = x - r + 2 * r * k / 8, xb = x - r + 2 * r * (k + 1) / 8, m = 0.55 + 0.6 * Math.sin(Math.PI * (k + 0.5) / 8);
        P.push([[[xa, by], [xb, by], [xb, by - h], [xa, by - h]], m]); }
      P.push([[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(k => [x + r * Math.cos(k * Math.PI / 6), by - h + r * 0.35 * Math.sin(k * Math.PI / 6)]), 1.3]); }
    let x0 = W, x1 = 0, y0 = H; for (const [pts] of P) for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); }
    for (const [pts, k] of P) glow(pts, col, 0.22);
    for (const [pts, k] of P) face(pts, shade(col, k * 0.82));
    props.push({ x0: Math.max(0, Math.floor(x0) - 8), x1: Math.min(W - 1, Math.ceil(x1) + 8), y0: Math.max(0, Math.floor(y0) - 8), by: by + (kind === 'triangle' ? 8 * s : 4 * s) | 0 });
  };
  prop(66, 'triangle', [255, 110, 25]); prop(150, 'tall', [60, 235, 80]); prop(238, 'round', [215, 60, 255]);
  prop(404, 'square', [235, 255, 70]); prop(492, 'long', [40, 120, 255]); prop(574, 'wedge', [255, 40, 30]);
  /* reflejo en el vidrio: cada pieza volteada bajo su base, más tenue y desvanecido */
  for (const p of props) { const hgt = p.by - p.y0;
    for (let k = 1; k < hgt; k++) { const sy = p.by - k, dy = p.by + k; if (dy >= H || sy < 0) continue; const f = 0.34 * (1 - k / hgt) ** 1.6;
      for (let x = p.x0; x <= p.x1; x++) { const s = lit[sy * W + x]; if ((s & 0xFFFFFF) === 0) continue; addPx(lit, dy * W + x, (s & 255) * f | 0, ((s >> 8) & 255) * f | 0, ((s >> 16) & 255) * f | 0); } } }
  const toList = (buf, y0, y1) => { const I = [], V = []; for (let i = y0 * W; i < y1 * W; i++) { const v = buf[i] & 0xFFFFFF; if (((v & 255) + ((v >> 8) & 255) + ((v >> 16) & 255)) > 15) { I.push(i); V.push(v); } } return { I: Int32Array.from(I), V: Uint32Array.from(V) }; };
  const litList = toList(lit, 0, H); C.nLit = litList.I.length;
  /* ---------- frente: borde naranja del mueble (abajo), capota (esquinas de arriba) y la etiqueta ---------- */
  const fg = new Uint32Array(W * H);
  const rimY = x => 432 + 22 * ((x - W / 2) / (W / 2)) ** 2;
  for (let x = 0; x < W; x++) { const ry = rimY(x);
    for (let y = Math.floor(ry) - 1; y < H; y++) { const t = (y - ry) / (H - ry + 1), a = Math.max(0, Math.min(1, y - ry + 1)); if (a <= 0) continue;
      const lip = y - ry < 3 ? 0.45 : y - ry < 4.5 ? 1.35 : 1, k = lip * (1 - 0.32 * t) * (1 - 0.18 * Math.abs(x - W / 2) / (W / 2));
      swBlend(fg, y * W + x, Math.min(255, 228 * k) | 0, Math.min(255, 92 * k) | 0, Math.min(255, 44 * k) | 0, a); } }
  for (let y = 0; y < 190; y++) for (let x = 0; x < W; x++) { const e = ((x - 320) / 430) ** 2 + ((y - 340) / 365) ** 2; if (e < 0.98) continue;
    const a = Math.min(1, (e - 0.98) * 40), k = (0.30 + 0.45 * Math.min(1, (e - 0.98) * 2.5)) * (1 - y / 320), edge = e < 1.0 ? 1.6 : 1;
    swBlend(fg, y * W + x, Math.min(255, 200 * k * edge) | 0, Math.min(255, 76 * k * edge) | 0, Math.min(255, 36 * k * edge) | 0, a); }
  swPaint(fg, W, H, swMask(sdRound(122, 461, 88, 16, 3)), [10, 9, 9]);
  [['ABSOLUTELY', 448], ['NO FOOD OR DRINK', 458], ['ON THIS GAME', 468]].forEach(([s, y]) => swLabelAt(fg, W, H, s, 122, y - 2, 0.75, 0.55, [236, 104, 58]));
  /* ---------- capa que oscurece el reflejo del disco y funde los bordes del video ---------- */
  let shadeLayer = null, shadeKey = '';
  const mkShade = (rw, rh) => { const b = new Uint32Array(rw * rh), ax = AX / CROP * rh;
    for (let y = 0; y < rh; y++) { const r = y < ax - 4 ? 0 : Math.min(0.93, 0.42 + 0.55 * (y - ax) / (rh - ax)) * Math.min(1, (y - ax + 4) / 10);
      for (let x = 0; x < rw; x++) { const e = Math.max(0, 1 - Math.min(x, rw - 1 - x, y * 1.6) / 26), a = Math.max(r, e * e); b[y * rw + x] = (Math.round(a * 255) << 24) >>> 0; } }
    return b; };
  /* ---------- lienzos: en la DLL el búfer se escribe directo; en la web con putImageData ---------- */
  const mk = (w, h, buf, opaque) => { const c = document.createElement('canvas'); c.width = w; c.height = h; if (opaque) c._opaque = true; put(c, buf); return c; };
  const put = (c, buf) => { if (c._u32) c._u32().set(buf); else c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(buf.buffer.slice(0)), c.width, c.height), 0, 0); };
  const bgC = mk(W, H, bg, true), fgC = mk(W, H, fg);
  const addBuf = new Uint32Array(W * H); let addC = null, ledList = { I: new Int32Array(0), V: new Uint32Array(0) }, ledKey = null;
  const RF0 = 182, RFH = 30;   /* reflejo del display en el vidrio, aplastado por la perspectiva */
  const setText = txt => {
    if (txt === ledKey) return; ledKey = txt;
    for (let i = 0; i < 16; i++) { const ch = txt[i] || ' ', v = TT_SEG[ch.toUpperCase()] || 0, c = cell(v), ox = DIG_X + DW * i;
      for (let y = 0; y < cellH; y++) bg.set(c.subarray(y * DW, y * DW + DW), (cellY0 + y) * W + ox); }
    put(bgC, bg);
    const t = black();
    for (let k = 0; k < RFH; k++) { const sy = Math.round(DIG_Y + 28 - k * 28 / RFH), dy = RF0 + k, f = 0.22 * (1 - k / RFH);
      for (let x = DIG_X - 6; x < DIG_X + DW * 16 + 6; x++) { const s = bg[sy * W + x], g = (s >> 8) & 255; if (g < 50) continue; addPx(t, dy * W + x, (s & 255) * f | 0, g * f | 0, ((s >> 16) & 255) * f | 0); } }
    ledList = toList(t, RF0, RF0 + RFH);
    if (!fgC._u32) { addBuf.set(lit); for (let k = 0; k < ledList.I.length; k++) { const i = ledList.I[k], v = ledList.V[k]; addPx(addBuf, i, v & 255, (v >> 8) & 255, (v >> 16) & 255); }
      if (!addC) addC = document.createElement('canvas'), addC.width = W, addC.height = H; put(addC, addBuf); }
  };
  C.draw = (cx, vid, txt, blank) => {
    setText(txt);
    cx.globalCompositeOperation = 'source-over'; cx.globalAlpha = 1;
    if (!vid && !(cx.canvas && cx.canvas._u32)) {   /* web con video de YouTube debajo: sólo el display y el mueble encima */
      cx.clearRect(0, 0, W, H); cx.drawImage(bgC, PX0 - 2, PY0 - 2, PX1 - PX0 + 4, PY1 - PY0 + 4, PX0 - 2, PY0 - 2, PX1 - PX0 + 4, PY1 - PY0 + 4); cx.drawImage(fgC, 0, 0); return; }
    cx.drawImage(bgC, 0, 0);
    const vw = vid ? (vid.videoWidth || vid.width) : 0, vh = vid ? (vid.videoHeight || vid.height) : 0;
    if (vid && !blank && vw && vh && vid.readyState >= 2 && !vid.seeking) {
      const RW = Math.round(RH * vw / vh), dx = Math.round(W / 2 - RW / 2), dh = Math.round(RH * CROP);
      cx.drawImage(vid, 0, 0, vw, vh * CROP, dx, RY0, RW, dh);
      const key = RW + 'x' + dh; if (key !== shadeKey) { shadeKey = key; shadeLayer = mk(RW, dh, mkShade(RW, dh)); }
      cx.drawImage(shadeLayer, dx, RY0);
    }
    if (cx.canvas && cx.canvas._u32) {   /* DLL: suma de luz sobre la lista de píxeles */
      const D = cx.canvas._u32();
      for (const L of [litList, ledList]) { const I = L.I, V = L.V;
        for (let k = 0; k < I.length; k++) { const i = I[k], p = D[i], v = V[k];
          const r = (p & 255) + (v & 255), g = ((p >> 8) & 255) + ((v >> 8) & 255), b = ((p >> 16) & 255) + ((v >> 16) & 255);
          D[i] = (0xFF000000 | ((b > 255 ? 255 : b) << 16) | ((g > 255 ? 255 : g) << 8) | (r > 255 ? 255 : r)) >>> 0; } }
    } else if (addC) { cx.globalCompositeOperation = 'lighter'; cx.drawImage(addC, 0, 0); cx.globalCompositeOperation = 'source-over'; }
    cx.drawImage(fgC, 0, 0);
  };
  return C;
}
async function drvTimeTraveler(lib, set, env) {
  const rom = new Uint8Array(0x40000), ram = new Uint8Array(0x10000), eep = new Uint8Array(0x800);
  const rec = lib.find('tt061891.bin', 0xa3d44219, 'timetrv', null);
  const res = { missing: [], loaded: [] };
  if (rec) { rom.set((await lib.get(rec)).subarray(0, 0x40000)); res.loaded.push('tt061891.bin'); } else res.missing.push('tt061891.bin');
  try { const s = localStorage.getItem('ddn.nv.timetrv'); if (s) eep.set(JSON.parse(s)); } catch (e) {}
  const m = new Machine(), ldp = new LDP(29.97);
  const in0 = { v: 0xFF }, in1 = { v: 0xFF }, dsw = [0x04, 0x84, 0x7F];
  const led = new Uint8Array(16).fill(0x20);
  let dac = 0, lamps = 0, eepDirty = 0, lastScore = 0;
  /* UART NS16450 */
  const U = { rx: [], lcr: 0, ier: 0, mcr: 0, scr: 0, dll: 0, dlm: 0 };
  const ld = new LDV4200(ldp, m, s => { for (const ch of s) U.rx.push(ch.charCodeAt(0)); });
  const uartR = r => {
    const dlab = U.lcr & 0x80;
    switch (r) {
      case 0: return dlab ? U.dll : (U.rx.length ? U.rx.shift() : 0);
      case 1: return dlab ? U.dlm : U.ier;
      case 2: return U.rx.length && (U.ier & 1) ? 0x04 : 0x01;
      case 3: return U.lcr; case 4: return U.mcr;
      case 5: return (U.rx.length ? 1 : 0) | 0x60;
      case 6: return 0xB0; case 7: return U.scr;
    }
  };
  const uartW = (r, v) => {
    const dlab = U.lcr & 0x80;
    switch (r) { case 0: if (dlab) U.dll = v; else ld.rx(v); break; case 1: if (dlab) U.dlm = v; else U.ier = v; break;
      case 3: U.lcr = v; break; case 4: U.mcr = v; break; case 7: U.scr = v; break; }
  };
  /* bloque de periféricos del 80188 */
  const T = [0, 1, 2].map(() => ({ cnt: 0, maxA: 0, maxB: 0, ctl: 0, riu: 0, out: 0 }));
  const PIC = { imask: 0xFD, primsk: 7, inserv: 0, req: 0, tcucon: 0x0F, pend: [0, 0, 0] };
  let sub = 0;
  const tExpire = i => {
    const t = T[i];
    if (t.ctl & 0x2000) { PIC.pend[i] = 1; PIC.req |= 1; }
    if (t.ctl & 0x0002) { t.riu ^= 1; t.ctl = (t.ctl & ~0x1000) | (t.riu << 12); t.out = t.riu; if (!t.riu && !(t.ctl & 1)) t.ctl &= ~0x8000; }
    else { t.out ^= 1; if (!(t.ctl & 1)) t.ctl &= ~0x8000; }
    if (i === 0) dac = t.out;
    if (i === 2) { for (const k of [0, 1]) if ((T[k].ctl & 0x8000) && (T[k].ctl & 0x08)) tick(k); }
  };
  const tick = i => {
    const t = T[i], max = (t.ctl & 2) && t.riu ? t.maxB : t.maxA;
    t.cnt = (t.cnt + 1) & 0xFFFF;
    if (t.cnt === (max || 0x10000) % 0x10000 || (max === 0 && t.cnt === 0)) { t.cnt = 0; tExpire(i); }
  };
  const clockTimers = n => {
    sub += n; const ticks = sub >> 2; sub &= 3;
    for (let k = 0; k < ticks; k++) {
      for (let i = 0; i < 3; i++) { const t = T[i]; if (!(t.ctl & 0x8000)) continue; if (i < 2 && (t.ctl & 0x0C)) continue; tick(i); }
    }
  };
  const pcbR = o => {
    switch (o) {
      case 0x28: return PIC.imask; case 0x2A: return PIC.primsk; case 0x2C: return PIC.inserv; case 0x2E: return PIC.req; case 0x32: return PIC.tcucon;
      case 0x50: return T[0].cnt; case 0x52: return T[0].maxA; case 0x54: return T[0].maxB; case 0x56: return T[0].ctl;
      case 0x58: return T[1].cnt; case 0x5A: return T[1].maxA; case 0x5C: return T[1].maxB; case 0x5E: return T[1].ctl;
      case 0x60: return T[2].cnt; case 0x62: return T[2].maxA; case 0x66: return T[2].ctl;
      case 0xFE: return relocVal;
    }
    return 0;
  };
  const pcbW = (o, v) => {
    const tc = (t, v) => { const keep = t.ctl & 0x1000; t.ctl = (v & 0x4000) ? (v & ~0x1000) | keep : (t.ctl & 0x8000) | (v & 0x7FFF & ~0x1000) | keep; };
    switch (o) {
      case 0xFE: relocVal = v; pcbBase = (v & 0xFFF) << 8; break;
      case 0x22: if (v & 0x8000 || (v & 0x1F) === 8 || (v & 0x1F) === 0x12 || (v & 0x1F) === 0x13) PIC.inserv &= ~1; break;
      case 0x28: PIC.imask = v; PIC.tcucon = (PIC.tcucon & ~8) | ((v & 1) << 3); break; case 0x2A: PIC.primsk = v; break;
      case 0x32: PIC.tcucon = v; PIC.imask = (PIC.imask & ~1) | ((v >> 3) & 1); break;
      case 0x50: T[0].cnt = v; break; case 0x52: T[0].maxA = v; break; case 0x54: T[0].maxB = v; break; case 0x56: tc(T[0], v); break;
      case 0x58: T[1].cnt = v; break; case 0x5A: T[1].maxA = v; break; case 0x5C: T[1].maxB = v; break; case 0x5E: tc(T[1], v); break;
      case 0x60: T[2].cnt = v; break; case 0x62: T[2].maxA = v; break; case 0x66: tc(T[2], v); break;
    }
  };
  const ppi = [{ ctl: 0x9B, c: 0 }, { ctl: 0x9B, c: 0 }];
  const ioR = p => {
    p &= 0xFFFF;
    if (inPcb(p)) return pcbR(p & 0xFE) >> ((p & 1) * 8) & 0xFF;
    if (p >= 0x1000 && p <= 0x1003) return [in0.v, in1.v, ppi[0].c, ppi[0].ctl][p & 3];
    if (p >= 0x1080 && p <= 0x1083) return [dsw[0], dsw[1], dsw[2], ppi[1].ctl][p & 3];
    if (p >= 0x1100 && p <= 0x1107) return uartR(p & 7);
    if (p >= 0x1180 && p <= 0x1187) return led[p & 7];
    if (p >= 0x1200 && p <= 0x1207) return led[8 + (p & 7)];
    return 0xFF;
  };
  const ioW = (p, v) => {
    p &= 0xFFFF; v &= 0xFF;
    if (p >= 0x1000 && p <= 0x1003) { const r = p & 3; if (r === 2) { ppi[0].c = v; lamps = v; } else if (r === 3) { if (v & 0x80) ppi[0].ctl = v; else { const b = (v >> 1) & 7; ppi[0].c = (v & 1) ? ppi[0].c | (1 << b) : ppi[0].c & ~(1 << b); lamps = ppi[0].c; } } return; }
    if (p >= 0x1080 && p <= 0x1083) { if ((p & 3) === 3 && (v & 0x80)) ppi[1].ctl = v; return; }
    if (p >= 0x1100 && p <= 0x1107) { uartW(p & 7, v); return; }
    if (p >= 0x1180 && p <= 0x1187) { led[p & 7] = v & 0x3F; return; }
    if (p >= 0x1200 && p <= 0x1207) { led[8 + (p & 7)] = v & 0x3F; return; }
  };
  let pcbBase = 0xFF00, relocVal = 0x20FF;
  const inPcb = p => ((p & 0xFFFF) & 0xFF00) === pcbBase;
  const bus = {
    is186: true,
    r8: a => { if (a < 0x10000) return ram[a]; if (a < 0x10800) return eep[a - 0x10000]; if (a >= 0xC0000) return rom[a - 0xC0000]; return 0xFF; },
    w8: (a, v) => { if (a < 0x10000) ram[a] = v; else if (a < 0x10800) { eep[a - 0x10000] = v; eepDirty = 1; } },
    in: p => ioR(p), out: (p, v) => { if (inPcb(p)) { pcbW((p & 0xFE), v); return; } ioW(p, v); },
    in16: p => inPcb(p) ? pcbR(p & 0xFE) : ioR(p) | (ioR(p + 1) << 8),
    out16: (p, v) => { if (inPcb(p)) pcbW(p & 0xFE, v & 0xFFFF); else { ioW(p, v & 0xFF); ioW(p + 1, v >> 8); } }
  };
  const cpu = m.addCPU(X86CPU(bus), 8000000);
  cpu.reset();
  const origRun = cpu.run;
  cpu.run = n => {
    const d = origRun(n); clockTimers(d);
    if (PIC.req && !(PIC.inserv & 1) && !(PIC.imask & 1) && !(PIC.tcucon & 8) && cpu.c.iff) {
      const i = PIC.pend.findIndex(x => x);
      if (i >= 0) { PIC.pend[i] = 0; if (!PIC.pend.some(x => x)) PIC.req &= ~1; PIC.inserv |= 1; cpu.c.intr([8, 0x12, 0x13][i]); }
    }
    return d;
  };
  m.sliceUs = 100;
  let saveCnt = 0;
  m.every(FIELD_US, () => { ld.field(); if (eepDirty && ++saveCnt % 120 === 0) { eepDirty = 0; try { localStorage.setItem('ddn.nv.timetrv', JSON.stringify(Array.from(eep))); } catch (e) {} } });
  const ledChar = c => c === 0x20 ? ' ' : String.fromCharCode(c < 0x20 ? c + 0x40 : c);
  let cab = null;
  return {
    name: set, fps: 29.97, ldp, m, res, ow: 640, oh: 480, ld,
    get marquee() { return Array.from(led, ledChar).join(''); },
    get score() { const m = /SCORE1?\s*(\d+)/.exec(Array.from(led, ledChar).join('')); if (m) lastScore = +m[1]; return lastScore; },
    get videoBlank() { return ld.video === false; },
    runField() { m.runUs(FIELD_US); },
    input(sw, d) {
      const a = bit => { in0.v = d ? in0.v & ~bit : in0.v | bit; }, b = bit => { in1.v = d ? in1.v & ~bit : in1.v | bit; };
      switch (sw) {
        case SW.UP: a(1); break; case SW.DOWN: a(2); break; case SW.LEFT: a(4); break; case SW.RIGHT: a(8); break;
        case SW.START1: a(0x10); break; case SW.START2: a(0x20); break; case SW.COIN1: a(0x40); break; case SW.COIN2: a(0x80); break;
        case SW.BUTTON1: b(0x10); break; case SW.BUTTON2: b(0x20); break; case SW.SERVICE: b(0x40); break;
      }
    },
    draw(buf) { buf.fill(0); },
    /* el canal compone el gabinete: escenario, holograma (el disco), piezas, display y reflejos */
    drawCanvas(cx, vid) { if (!cab) cab = ttCabinet(640, 480); cab.draw(cx, vid, Array.from(led, ledChar).join(''), ld.video === false); },
    sample() { return dac ? 0.15 : -0.15; },
    _dbg() { return JSON.stringify({ T: T.map(t => [t.cnt, t.maxA, t.maxB, t.ctl.toString(16)]), PIC: { im: PIC.imask.toString(16), tc: PIC.tcucon.toString(16), is: PIC.inserv, rq: PIC.req, p: PIC.pend }, iff: cpu.c.iff }); },
    status() { return 'CS:IP ' + cpu.c.S[1].toString(16) + ':' + cpu.c.ip.toString(16) + ' · 80188 · LD-V4200'; }
  };
}
DRIVERS.timetrv = drvTimeTraveler;
