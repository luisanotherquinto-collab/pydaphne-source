/* ==========================================================================
 *  Dragon's Lair II: Time Warp / Space Ace '91 (Leland/Sullivan Bluth 1991) —
 *  portado de hypseus-singe/src/game/lair2.cpp: placa tipo PC con 8088 a
 *  10 MHz, timer INT 1Ch, COM2 (8250) hacia un Sony LDP-1450 con su generador
 *  de texto (los puntajes se dibujan con el texto del reproductor), altavoz PC
 *  por el 8253 y EEPROM 93C46/9536 serie para los ajustes.
 * ========================================================================== */
'use strict';
/* Generador de caracteres del Sony LDP-1450: ldp1450font.bmp de Daphne (celdas de 16×16, trazo de 2 puntos).
 *  Lo usan COPS / Revelations / Vision Quest / Street Viper y Dragon's Lair II / Space Ace '91.  El .bmp no trae
 *  : ; " # $ % < > [ ] _  (Daphne deja el hueco): están dibujados con el mismo trazo. */
const LDP1450_CHARS = "!&'()*+,-./0123456789=?ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const LDP1450_FONT = (() => {
  const b = b64bin('AAAAAAMAAwADAAMAAwADAAMAAwADAAMAAAAAAAMAAwAAAAAADwAfgDnAMcAzgD8AHgweHD84c/Dh4OHgf/w/PAAAAAAPAA8AAwAHAA4ADAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwAHAA4ADAAMAAwADAAMAAwADAAMAA4ABwADAAAAAADAAOAAcAAwADAAMAAwADAAMAAwADAAcADgAMAAAAAAAAAAAAAMAAwAzMDtwH+APwA/AH+A7cDMwAwADAAAAAAAAAAAADAAMAAwADAD/wP/ADAAMAAwADAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA8ADwADAAcADgAMAAAAAAAAAAAAAAAAAAAAAAA/8D/wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADwAPAA8ADwAAAAAAAAwAHAA4AHAA4AHAA4AHAA4AHAA4AHAA4ADAAAAAAAAP8B/4OBwwDDAMMAwwDDAMMAwwDDAMOBwf+A/wAAAAAADAAMAPwA/AAMAAwADAAMAAwADAAMAAwADAAMAAAAAAD/Af+DgcMAwADAAcA/gH8A4AHAA4ADAAP/w//AAAAAAP8B/4OBwwDAAMABwD+AP4ABwADDAMOBwf+A/wAAAAAADwAfADsAcwDjAcMDgwMDAwMDAwP/w//AAwADAAAAAAP/w//DAAMAA/8D/4ABwADAAMAAwwDDgcH/gP8AAAAAAP8B/4OBwwDDAAMAA/8D/4MBwwDDAMOBwf+A/wAAAAAD/8P/wADAAcADgAcADgAMAAwADAAMAAwADAAMAAAAAAD/Af+DgcMAwwDDgcH/gf+DgcMAwwDDgcH/gP8AAAAAAP8B/4OBwwDDAMOAwf/A/8AAwADDAMOBwf+A/wAAAAAAAAAAAAAAAAP/A/8AAAAAA/8D/wAAAAAAAAAAAAAAAAD/Af+DgcMAwADAAcADgAcADgAMAAAAAAAMAAwAAAAAADwAfgDnAcODgcMAwwDDAMP/w//DAMMAwwDDAMAAAAAP/w//gwHDAMMAwwHD/4P/gwHDAMMAwwHP/4//AAAAAAD/Af+DgcMAwwADAAMAAwADAAMAAwDDgcH/gP8AAAAAD/8P/4MBwwDDAMMAwwDDAMMAwwDDAMMBz/+P/wAAAAAD/8P/wwADAAMAAwAD/wP/AwADAAMAAwAD/8P/wAAAAAP/w//DAAMAAwADAAP/A/8DAAMAAwADAAMAAwAAAAAAAP8B/4OBwwDDAAMAAw/DD8MAwwDDAMOBwf+A/wAAAAADAMMAwwDDAMMAwwDD/8P/wwDDAMMAwwDDAMMAwAAAAAD8APwAMAAwADAAMAAwADAAMAAwADAAMAD8APwAAAAAAA/AD8ADAAMAAwADAAMAAwMDAwMDAwOHAf4A/AAAAAADAMMBwwODBwMOAxwD+AP4AxwDDgMHAwODAcMAwAAAAAMAAwADAAMAAwADAAMAAwADAAMAAwADAAP/w//AAAAADADMAM8Dz4fNzsz8zHjMMMwwzDDMAMwAzADMAMAAAAADAMMAw8DD4MNwwzjDHMMOwwfDA8MAwwDDAMMAwAAAAAD/Af+DgcMAwwDDAMMAwwDDAMMAwwDDgcH/gP8AAAAAA/8D/4MBwwDDAMMBw/+D/wMAAwADAAMAAwADAAAAAAAA/wH/g4HDAMMAwwDDAMMAwwzDD8MHg4eB/8D8wAAAAAP/A/+DAcMAwwDDAcP/g/8DDAMOAwcDA4MBwwDAAAAAAP8B/4OBwwDDAAOAAf8A/4ABwADDAMOBwf+A/wAAAAAP/8//wDAAMAAwADAAMAAwADAAMAAwADAAMAAwAAAAAAMAwwDDAMMAwwDDAMMAwwDDAMMAwwDDgcH/gP8AAAAAAwDDAMMAwwDDAMMAwwDDAMMAw4HBw4DnAH4APAAAAAAMAMwAzADMAMwAzDDMMMwwzDDMeMz8z8/Hh4MDAAAAAAwAzgHHA4OHAc4A/AB4AHgA/AHOA4cHA44BzADAAAAADADOAccDg4cBzgD8AHgAMAAwADAAMAAwADAAMAAAAAAD/8P/wAMABwAOABwAOABwAOABwAOAAwAD/8P/w='), g = {};
  for (let k = 0; k < LDP1450_CHARS.length; k++) { const r = new Uint16Array(16); for (let y = 0; y < 16; y++) r[y] = (b[k * 32 + y * 2] << 8) | b[k * 32 + y * 2 + 1]; g[LDP1450_CHARS[k]] = r; }
  const add = (c, h) => { const r = new Uint16Array(16); for (let y = 0; y < 16; y++) r[y] = parseInt(h.substr(y * 4, 4), 16) || 0; g[c] = r; };
  const Z = '0000', rep = (s, n) => s.repeat(n);
  add(':', rep(Z, 4) + rep('03c0', 3) + rep(Z, 4) + rep('03c0', 3) + rep(Z, 2));
  add(';', rep(Z, 4) + rep('03c0', 3) + rep(Z, 4) + '03c003c001c003800700');
  add('"', Z + Z + rep('0e70', 4) + '0c600c60' + rep(Z, 8));
  add('#', Z + Z + Z + '0c300c303ffc3ffc0c300c300c303ffc3ffc0c300c30' + Z + Z);
  add('$', Z + '018001800ffc1ffc398039801ff80ffc018c018c3ffc3ff801800180' + Z);
  add('%', Z + Z + '3c0c3c1c3c383c7000e001c0038007000e3c1c3c383c303c' + Z + Z);
  add('<', Z + Z + '0038007000e001c0038007000700038001c000e000700038' + Z + Z);
  add('>', Z + Z + '1c000e000700038001c000e000e001c0038007000e001c00' + Z + Z);
  add('[', Z + Z + '03f003f0' + rep('0300', 10) + '03f003f0'); add(']', Z + Z + '0fc00fc0' + rep('00c0', 10) + '0fc00fc0');
  add('_', rep(Z, 14) + '3ffc3ffc'); add('\x13', rep('ffff', 16));
  return g;
})();
/* Geometría: el programa de COPS suma 16 letras cuando la columna pasa de 63, o sea 1 letra = 4 columnas (y 1 renglón = 4 líneas Y).
 *  Tamaño y origen medidos en el video de una máquina real ("YOU'RE DEAD!", "OUT OF FUEL", "SHOOT TO START"). */
const LDP1450_GEO = { x0: 0.076, ux: 0.0363 / 4, y0: -0.06, uy: 1 / 60, cw: 0.0363, ch: 1 / 15 };
const ldp1450Masks = new Map();
function ldp1450Mask(ch, w, h) {
  const key = ch + w + 'x' + h; let m = ldp1450Masks.get(key); if (m) return m;
  const g = LDP1450_FONT[ch] || LDP1450_FONT['?'], a = new Float32Array(w * h), N = 4;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let n = 0;
    for (let j = 0; j < N; j++) { const r = g[Math.floor((y + (j + 0.5) / N) * 16 / h)]; if (r) for (let i = 0; i < N; i++) if (r & (0x8000 >> Math.floor((x + (i + 0.5) / N) * 16 / w))) n++; }
    a[y * w + x] = n / (N * N); }
  if (ldp1450Masks.size > 400) ldp1450Masks.clear();
  m = { x0: 0, y0: 0, w, h, a }; ldp1450Masks.set(key, m); return m;
}
/* mode = tercer byte de 80 00 XX YY MM: bits 0-1 ancho, 2-3 alto, 4 tres renglones, 5-6 fondo (1 = borde oscuro, 3 = caja gris) */
function ldp1450Draw(buf, W, H, VH, X, Y, mode, lines) {
  const G = LDP1450_GEO, cw = G.cw * W * ((mode & 3) + 1), ch = Math.round(G.ch * VH * (((mode >> 2) & 3) + 1)), gw = Math.round(cw), style = (mode >> 5) & 3;
  const px = (G.x0 + X * G.ux) * W, py = Math.round((G.y0 + Y * G.uy) * VH), e = Math.max(1, Math.round(W / 640));
  for (const pass of [0, 1]) lines.forEach((ln, r) => { for (let i = 0; i < ln.length; i++) {
    const x = Math.round(px + cw * i), y = py + ch * r; if (x + gw <= 0 || x >= W || y >= VH) continue;
    if (style === 3 && !pass) swRect(buf, W, VH, x, y, Math.round(px + cw * (i + 1)) - x, ch, rgba(128, 128, 128, 204));
    const c = ln[i].toUpperCase(); if (c === ' ') continue; const m = ldp1450Mask(c, gw, ch);
    if (pass) swPaint(buf, W, VH, m, [255, 255, 255], 1, x, y);
    else if (style === 1) for (const [dx, dy] of [[-e, 0], [e, 0], [0, -e], [0, e]]) swPaint(buf, W, VH, m, [0, 0, 0], 0.42, x + dx, y + dy);
  } });
}

class LDP1450 extends LDP1000 {
  constructor(ldp, m) { super(ldp, m); this.T = { cmd: false, getXY: 0, gx: 0, gy: 0, x: 0, y: 0, mode: 0, win: false, str: false, got00: false, line: 0, buf: '', on: true }; this.lines = ['', '', '']; this.lx = 0; this.ly = 0; }
  write(v) {
    const T = this.T;
    if (T.getXY) { if (!T.gx) { T.gx = 1; T.x = v; } else if (!T.gy) { T.gy = 1; T.y = v; } else { T.mode = v; T.getXY = 0; } this.q.push(0x0A); return; }
    if (T.win) { T.win = false; this.q.push(0x0A); return; }
    if (T.str) {
      if ((v === 0 || v === 0x0A || v === 0x14) && !T.got00) { T.line = v / 10 | 0; T.got00 = true; }
      else if (v !== 0x1A) { if (v >= 0x20 || v === 0x13) T.buf += String.fromCharCode(v === 0x13 ? 0x20 : v); }
      else {
        if ((T.buf.match(/ /g) || []).length > 20) this.lines = ['', '', ''];
        else this.lines[T.line] = T.buf;
        this.lx = T.x; this.ly = T.y; T.buf = ''; T.str = false; T.got00 = false;
      }
      this.q.push(0x0A); return;
    }
    switch (v) {
      case 0x00: if (T.cmd) { T.getXY = 1; T.gx = T.gy = 0; T.cmd = false; this.q.push(0x0A); return; } break;
      case 0x01: if (T.cmd) { T.str = true; T.cmd = false; this.q.push(0x0A); return; } break;
      case 0x02: if (T.cmd) { T.win = true; this.q.push(0x0A); return; } break;
      case 0x80: T.cmd = true; this.q.push(0x0A); return;
      case 0x81: T.on = true; this.q.push(0x0A); return;
      case 0x82: T.on = false; this.q.push(0x0A); return;
    }
    super.write(v);
  }
}

async function drvLair2(lib, set, env) {
  const mem = new Uint8Array(0x100000);
  const romName = set === 'ace91' ? 'ace91.bin' : 'dl2_319.bin', crc = set === 'ace91' ? 0xde93a213 : 0xe9453a1b;
  const rec = lib.find(romName, crc, set, set);
  const res = { missing: [], loaded: [] };
  if (rec) { mem.set((await lib.get(rec)).subarray(0, 0x10000), 0xF0000); res.loaded.push(romName); } else res.missing.push(romName);
  const eep = new Uint16Array(64);
  try { const s = localStorage.getItem('ddn.nv.' + set); if (s) eep.set(JSON.parse(s)); } catch (e) {}
  const m = new Machine(), ldp = new LDP(23.976), sony = new LDP1450(ldp, m);
  ldp.play();                                    /* el LDP-1450 arranca reproduciendo */
  const banks = new Uint8Array([0xFF, 0x01]), coins = [0, 0];
  const serBuf = []; let serIE = false, port61 = 0, pitLatch = 0, pitDiv = 0, pitPhase = 0, beep = 0, eepDirty = 0;
  /* EEPROM serie 9536 (hypseus EEPROM_9536_write) */
  const E = { op: 0xFF, data: 0, addr: 0, ac: 0, bc: 0, old: 0 };
  const eepWrite = v => {
    if (v & 4) {
      if ((v & 2) && !(E.old & 2)) {
        if (E.op === 0xFF) { E.data = ((E.data << 1) | (v & 1)) & 0xFFFF; if (E.data & 4) E.op = E.data & 3; }
        else if (E.ac < 8) {
          E.addr = ((E.addr << 1) | (v & 1)) & 63; E.ac++;
          if (E.ac === 2 && (E.op === 0 || E.op === 3)) banks[1] |= 1;
          banks[1] = (banks[1] & ~1) | ((eep[E.addr] >> 15) & 1);
        } else {
          if (E.op === 2) banks[1] = (banks[1] & ~1) | ((eep[E.addr] >> (16 - E.bc - 1)) & 1);
          if (E.op === 1) { if (E.bc === 0) eep[E.addr] = 0; eep[E.addr] = ((eep[E.addr] << 1) | (v & 1)) & 0xFFFF; banks[1] |= 1; eepDirty = 1; }
          E.bc++;
        }
      }
    } else { E.op = 0xFF; E.addr = 0; E.data = 0; E.bc = 0; E.ac = 0; }
    E.old = v;
  };
  let cpu;
  const pending = [];
  const raise = vec => { if (!pending.includes(vec)) pending.push(vec); };
  const bus = {
    r8: a => mem[a & 0xFFFFF], w8: (a, v) => { a &= 0xFFFFF; if (a < 0xF0000) mem[a] = v; },
    in: p => {
      switch (p & 0xFFFF) {
        case 0x61: return port61;
        case 0x201: return banks[0];
        case 0x202: return banks[1];
        case 0x2F8: return serBuf.length ? serBuf.shift() : 0;
        case 0x2F9: return serIE ? 1 : 0;
        case 0x2FA: return serBuf.length ? 4 : 1;
        case 0x2FD: case 0x2FE: return 0x30 | 0x40 | (serBuf.length ? 1 : 0);
      }
      return 0;
    },
    out: (p, v) => {
      switch (p & 0xFFFF) {
        case 0x20: if (v === 0x20 && serBuf.length && serIE) raise(0x0B); break;
        case 0x42: if (pitLatch === 0) { pitDiv = (pitDiv & 0xFF00) | v; pitLatch = 1; } else { pitDiv = (pitDiv & 0xFF) | (v << 8); pitLatch = 0; } break;
        case 0x43: if ((v & 0xC0) === 0x80) pitLatch = 0; break;
        case 0x61: port61 = v; break;
        case 0x202:
          if (v & 0x40) { for (let i = 0; i < 2; i++) if (coins[i] > 0) coins[i]--; banks[1] &= ~0x3C; }
          else { let or = 4; for (let i = 0; i < 2; i++) { if (coins[i] > 0) banks[1] |= or; or <<= 1; } }
          eepWrite(v); break;
        case 0x2F8: sony.write(v); break;
        case 0x2F9: serIE = v !== 0; break;
      }
    }
  };
  cpu = m.addCPU(X86CPU(bus), 10000000);
  cpu.reset();
  const origRun = cpu.run;
  cpu.run = n => { const d = origRun(n); if (pending.length && cpu.c.iff && !cpu.c.irqLine) cpu.c.intr(pending.shift()); return d; };
  m.sliceUs = 200;
  m.every(1e6 / 18.2, () => raise(0x1C));
  m.every(9000 / 9.6, () => { let got = false; while (sony.ready && serBuf.length < 1024) { serBuf.push(sony.read()); got = true; } if (serBuf.length && serIE) raise(0x0B); });
  let fc = 0;
  m.every(FIELD_US, () => { sony.field(); if (eepDirty && ++fc % 120 === 0) { eepDirty = 0; try { localStorage.setItem('ddn.nv.' + set, JSON.stringify(Array.from(eep))); } catch (e) {} } });
  const W = 640, H = 480; let txKey = '', txBuf = null;
  return {
    name: set, fps: 23.976, ldp, m, res, ow: W, oh: H, sony,
    runField() { m.runUs(FIELD_US); },
    input(sw, d) {
      const b = bit => { banks[0] = d ? banks[0] & ~bit : banks[0] | bit; };
      switch (sw) {
        case SW.UP: b(1); break; case SW.DOWN: b(2); break; case SW.LEFT: b(4); break; case SW.RIGHT: b(8); break;
        case SW.BUTTON1: b(0x40); break; case SW.START1: b(0x10); break; case SW.START2: b(0x20); break; case SW.SERVICE: b(0x80); break;
        case SW.COIN1: if (d) coins[0]++; break; case SW.COIN2: if (d) coins[1]++; break;
      }
    },
    get score() { const s = (sony.lines.join(' ').match(/\d{3,}/g) || []).map(Number); return s.length ? Math.max(...s) : 0; },
    draw(buf) {
      const T = sony.T, key = T.on ? sony.lx + ',' + sony.ly + ',' + T.mode + '|' + sony.lines.join('|') : '';
      if (key !== txKey || !txBuf) { txKey = key; txBuf = txBuf || new Uint32Array(W * H); txBuf.fill(0); if (key) ldp1450Draw(txBuf, W, H, H, sony.lx, sony.ly, T.mode, sony.lines); }
      buf.set(txBuf);
    },
    sample() { if ((port61 & 3) !== 3 || pitDiv < 2) return 0; pitPhase += (1193182 / pitDiv) / env.sampleRate; pitPhase %= 1; return pitPhase < 0.5 ? 0.12 : -0.12; },
    status() { return 'CS:IP ' + cpu.c.S[1].toString(16) + ':' + cpu.c.ip.toString(16) + ' · 8088 · LDP-1450'; }
  };
}
DRIVERS.lair2 = drvLair2;
