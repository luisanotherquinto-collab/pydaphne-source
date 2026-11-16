'use strict';
/* ---- placa de sonido del Multi 32 para el AS-1 ----
   Z80 8 MHz: 0000-9FFF ROM, A000-BFFF banco, C000-DFFF MultiPCM, E000-FFFF RAM compartida con el V70.
   Puertos: 80-83 YM3438 (aquí sólo sus timers, que marcan el ritmo del programa de sonido),
   A0 banco bajo, B0 banco del MultiPCM, C0-CF control/ack de IRQ (y aviso al V70), D0-D3 vectores. */
function makeAS1Sound(rom, pcm, shared, Z80CPU, rate, mainIrq) {
  let bank = 0, pcmLo = 0, pcmHi = 0;
  const irqCtl = new Uint8Array(4), st = { irqIn: 0, vec: 0 };
  let z = null;
  const upd = () => { const eff = st.irqIn & ~irqCtl[3] & 7; let v = 0; for (; v < 3; v++) if (eff & (1 << v)) { st.vec = 2 * v; z.irq(true); break; } if (v === 3) z.irq(false); };
  const signal = which => { for (let i = 0; i < 3; i++) if (irqCtl[i] === which) st.irqIn |= 1 << i; upd(); };
  const clear = which => { for (let i = 0; i < 3; i++) if (irqCtl[i] === which) st.irqIn &= ~(1 << i); upd(); };
  /* YM3438: timers A/B */
  const ym = { addr: 0, regs: new Uint8Array(256), status: 0, ta: 0, tb: 0, accA: 0, accB: 0 };
  const ymWrite = (port, v) => {
    if (!(port & 1)) { ym.addr = v; return; }
    if (port & 2) return;                         /* puerto 1: sólo FM */
    ym.regs[ym.addr] = v;
    if (ym.addr === 0x27) {
      if (v & 0x10) ym.status &= ~1; if (v & 0x20) ym.status &= ~2;
      if (!(ym.status & 3)) clear(0);
    }
  };
  const ymTick = us => {                            /* reloj 8 MHz: A = 144·(1024-NA)/8M, B = 2304·(256-NB)/8M */
    const c = ym.regs[0x27];
    if (c & 1) { const na = (ym.regs[0x24] << 2) | (ym.regs[0x25] & 3), per = 144 * (1024 - na) / 8; ym.accA += us; while (ym.accA >= per) { ym.accA -= per; if (c & 4) { ym.status |= 1; signal(0); } } }
    if (c & 2) { const nb = ym.regs[0x26], per = 2304 * (256 - nb) / 8; ym.accB += us; while (ym.accB >= per) { ym.accB -= per; if (c & 8) { ym.status |= 2; signal(0); } } }
  };
  /* MultiPCM (GEW8): 28 voces */
  const VTOC = [0, 1, 2, 3, 4, 5, 6, -1, 7, 8, 9, 10, 11, 12, 13, -1, 14, 15, 16, 17, 18, 19, 20, -1, 21, 22, 23, 24, 25, 26, 27, -1];
  const slots = [...Array(28)].map(() => ({ r: new Uint8Array(8), on: false, pos: 0, step: 0, start: 0, loop: 0, end: 0, fmt12: false, vol: 0, env: 0, rel: false }));
  const mp = { slot: 0, addr: 0 };
  const pcmRead = a => { a &= 0x1fffff; if (a < 0x100000) return pcm[a]; if (a < 0x180000) return pcm[(pcmLo * 0x80000 + (a & 0x7ffff)) & 0x3fffff]; return pcm[(pcmHi * 0x80000 + (a & 0x7ffff)) & 0x3fffff]; };
  const sample = (s, i) => {
    if (!s.fmt12) { const b = pcmRead(s.start + i); return (b << 24 >> 24) / 128; }
    const o = s.start + ((i >> 1) * 3), b0 = pcmRead(o), b1 = pcmRead(o + 1), b2 = pcmRead(o + 2);
    const v = (i & 1) ? ((b2 << 8) | ((b1 & 0x0f) << 4)) : ((b0 << 8) | (b1 & 0xf0)); return (v << 16 >> 16) / 32768;
  };
  const setPitch = s => { const oct = (s.r[3] << 24 >> 28), fn = ((s.r[3] & 0x0f) << 6) | (s.r[2] >> 2); s.step = (1 + fn / 1024) * Math.pow(2, oct); };
  const keyOn = s => {
    const idx = s.r[1] | ((s.r[2] & 1) << 8), h = idx * 12;
    const a = (pcmRead(h) << 16) | (pcmRead(h + 1) << 8) | pcmRead(h + 2);
    s.start = a & 0x3fffff; s.fmt12 = !!(a & 0x400000);
    s.loop = (pcmRead(h + 3) << 8) | pcmRead(h + 4);
    s.end = 0x10000 - ((pcmRead(h + 5) << 8) | pcmRead(h + 6)); if (s.end <= 0) s.end = 0x10000;
    s.pos = 0; s.on = true; s.rel = false; s.env = 1;
  };
  const mpWrite = (off, v) => {
    if (off === 1) { mp.slot = VTOC[v & 0x1f]; return; }
    if (off === 2) { mp.addr = v > 7 ? 7 : v; return; }
    if (off !== 0 || mp.slot < 0) return;
    const s = slots[mp.slot]; s.r[mp.addr] = v;
    switch (mp.addr) {
      case 2: case 3: setPitch(s); break;
      case 4: if (v & 0x80) keyOn(s); else if (s.on) s.rel = true; break;
      case 5: s.vol = Math.pow(10, -((v >> 1) * 0.375) / 20); break;
    }
  };
  /* Z80 */
  z = Z80CPU({
    rd: a => a < 0xa000 ? rom[a] : a < 0xc000 ? rom[(bank * 0x2000 + (a & 0x1fff)) % rom.length] : a < 0xe000 ? 0 : shared[a & 0x1fff],
    wr: (a, v) => { if (a >= 0xe000) shared[a & 0x1fff] = v; else if (a >= 0xc000) mpWrite(a & 3, v); },
    in: p => { p &= 0xff; if ((p & 0xf0) === 0x80) return (p & 1) ? 0xff : ym.status; return 0xff; },
    out: (p, v) => { p &= 0xff;
      if ((p & 0xf0) === 0x80) ymWrite(p & 3, v);
      else if ((p & 0xf0) === 0xa0) bank = (bank & ~0x3f) | (v & 0x3f);
      else if ((p & 0xf0) === 0xb0) { pcmHi = (v >> 3) & 7; pcmLo = v & 7; }
      else if ((p & 0xf0) === 0xc0) { if (p & 1) { st.irqIn &= v; upd(); } if (p & 4) mainIrq(2); }
      else if ((p & 0xf8) === 0xd0) { irqCtl[p & 3] = v; upd(); }
    }
  });
  z.irqHold = false; z.vec = () => st.vec; z.reset();
  /* salida: el MultiPCM corre a 8M/224 ≈ 35,7 kHz; se remuestrea a la tasa del receptor */
  const OUT = 8e6 / 224, q = []; let acc = 0, zacc = 0;
  const mixOne = () => {
    let o = 0;
    for (const s of slots) {
      if (!s.on) continue;
      const i = s.pos | 0; o += sample(s, i) * s.vol * s.env;
      s.pos += s.step; if (s.pos >= s.end) { if (s.loop < s.end) s.pos = s.loop + (s.pos - s.end); else { s.on = false; continue; } }
      if (s.rel) { s.env -= 1 / (OUT * 0.15); if (s.env <= 0) { s.on = false; } }
    }
    return Math.max(-1, Math.min(1, o * 0.9));
  };
  return {
    z, slots, signal,
    run(cycles) { zacc += cycles; const c = zacc | 0; zacc -= c; z.run(c); ymTick(c / 8); },
    endFrame() {
      const n = Math.round(rate / 60);
      for (let i = 0; i < n; i++) { acc += OUT / rate; let v = 0, k = 0; while (acc >= 1) { acc -= 1; v += mixOne(); k++; } q.push(k ? v / k : (q.length ? q[q.length - 1] : 0)); }
      if (q.length > rate) q.splice(0, q.length - rate);
    },
    sample() { return q.length ? q.shift() : 0; },
    active() { return slots.filter(s => s.on).length; }
  };
}

/* ==========================================================================
 *  Sega AS-1 Controller (System Multi 32) — "Michael Jackson in Scramble
 *  Training" (1993). Nativo, a partir de segas32_as1.cpp de Luis:
 *   - V70 a 20 MHz: núcleo V60/V70 de MAME compilado a WebAssembly
 *   - mapa Multi 32 (RAM, VRAM, sprites, 2 paletas + 2 mezcladores, controlador
 *     de interrupciones, 2× 315-5296), y en 0x800000 la placa AS-1 en lugar del
 *     s32comm: 2× 315-5296, 2× i8251 (LDP Pioneer por ASCII y placa de
 *     movimiento), 4 DAC de 12 bits de los cilindros con ADC por aproximaciones
 *   - video simplificado: capa de texto + NBG0-3 (sin zoom) + fondo, con el
 *     mezclador de prioridades y paletas; dos monitores (A = operador,
 *     B = proyector / pre-show)
 * ========================================================================== */

const AS1_SETS = {
  as1:  { p37: 'epr-15420.ic37', p40: 'epr-15421.ic40', t3: 'epr-15422.ic3', t11: 'epr-15423.ic11', snd: 'epr-15367.ic31' },
  as1a: { p37: 'epr-16631.ic37', p40: 'epr-16632.ic40', t3: 'epr-15422.ic3', t11: 'epr-15423.ic11', snd: 'epr-15367.ic31' },
  as1b: { p37: 'epr-17881.ic37', p40: 'epr-17882.ic40', p36: 'epr-15357.ic36', p39: 'epr-15358.ic39', t3: 'epr-15363.ic3', t11: 'epr-15364.ic11', snd: 'epr-15367.ic31', spr: ['epr-15359.ic14', 'epr-15360.ic15', 'epr-15361.ic10', 'epr-15362.ic38'], pcm: ['epr-15365.ic1', 'epr-15366.ic2'] },
  as1c: { p37: 'epr-15683.ic37', p40: 'epr-15684.ic40', p36: 'epr-15685.ic36', p39: 'epr-15686.ic39', t3: 'epr-15363.ic3', t11: 'epr-15364.ic11', swap40: true, snd: 'epr-15695.ic31', spr: ['epr-15689.ic14', 'epr-15690.ic15', 'epr-15691.ic10', 'epr-15692.ic38'], pcm: ['epr-15693.ic1', 'epr-15694.ic2'] }
};
function makeAS1(R, wasmBytes, set, Z80CPU, sampleRate) {
  const def = AS1_SETS[set] || AS1_SETS.as1b;
  /* ---- ROMs ---- */
  const rom = new Uint8Array(0x200000).fill(0xff);
  const lw = (src, off, swap) => { for (let i = 0; i + 1 < src.length; i += 2) { const d = off + i * 2; rom[d] = swap ? src[i + 1] : src[i]; rom[d + 1] = swap ? src[i] : src[i + 1]; } };
  for (let k = 0; k < 4; k++) { lw(R[def.p37], k * 0x40000, false); lw(R[def.p40], k * 0x40000 + 2, !!def.swap40); }
  if (def.p36) { lw(R[def.p36], 0x100000, false); lw(R[def.p39], 0x100002, false); }
  const tiles = new Uint8Array(0x100000);
  for (let i = 0; i < 0x80000; i++) { tiles[i * 2] = R[def.t3][i]; tiles[i * 2 + 1] = R[def.t11][i]; }
  /* sprites: ROM_LOAD64_WORD (4 ROMs en grupos de 8 bytes), región de 32 bits big-endian */
  const sprBytes = new Uint8Array(0x400000).fill(0xff); let sprDw = null;
  if (def.spr) { for (let f = 0; f < 4; f++) { const src = R[def.spr[f]]; if (!src) continue; for (let i = 0; i + 1 < src.length && i * 4 + 8 <= sprBytes.length * 1; i += 2) { const d = (i >> 1) * 8 + f * 2; sprBytes[d] = src[i]; sprBytes[d + 1] = src[i + 1]; } } }
  sprDw = new Uint32Array(0x100000); for (let i = 0; i < 0x100000; i++) sprDw[i] = ((sprBytes[i * 4] << 24) | (sprBytes[i * 4 + 1] << 16) | (sprBytes[i * 4 + 2] << 8) | sprBytes[i * 4 + 3]) >>> 0;
  const sndrom = new Uint8Array(0x80000); if (def.snd && R[def.snd]) for (let k = 0; k < 4; k++) sndrom.set(R[def.snd].subarray(0, 0x20000), k * 0x20000);
  const pcmrom = new Uint8Array(0x400000); if (def.pcm) def.pcm.forEach((n, i) => { if (R[n]) pcmrom.set(R[n].subarray(0, 0x100000), i * 0x100000); });
  /* ---- memoria ---- */
  const wram = new Uint8Array(0x20000), vram = new Uint8Array(0x20000), sram = new Uint8Array(0x20000), shared = new Uint8Array(0x2000);
  const pal = [new Uint8Array(0x10000), new Uint8Array(0x10000)], mix = [new Uint8Array(0x80), new Uint8Array(0x80)];
  const sprctl = new Uint8Array(16), irqc = new Uint8Array(16);
  const v16 = (a, o) => a[o] | (a[o + 1] << 8);
  /* paleta: mitad baja xBBBBBGGGGGRRRRR, mitad alta = la misma RAM en formato xBGRBBBBGGGGRRRR */
  const toAlt = v => { const r = v & 31, g = (v >> 5) & 31, b = (v >> 10) & 31; return (v & 0x8000) | ((b & 1) << 14) | ((g & 1) << 13) | ((r & 1) << 12) | ((b & 0x1e) << 7) | ((g & 0x1e) << 3) | ((r & 0x1e) >> 1); };
  const fromAlt = v => { const r = ((v >> 12) & 1) | ((v << 1) & 0x1e), g = ((v >> 13) & 1) | ((v >> 3) & 0x1e), b = ((v >> 14) & 1) | ((v >> 7) & 0x1e); return (v & 0x8000) | (b << 10) | (g << 5) | r; };
  const palR = (w, a) => { const o = a & 0x7ffe, v = pal[w][o] | (pal[w][o + 1] << 8), x = (a & 0x8000) ? toAlt(v) : v; return (a & 1) ? x >> 8 : x & 0xff; };
  const palW = (w, a, b) => { const o = a & 0x7ffe; let v = pal[w][o] | (pal[w][o + 1] << 8); if (a & 0x8000) v = toAlt(v);
    v = (a & 1) ? (v & 0xff) | (b << 8) : (v & 0xff00) | b; if (a & 0x8000) v = fromAlt(v); pal[w][o] = v & 0xff; pal[w][o + 1] = v >> 8; };
  const VR = o => v16(vram, o);                 /* palabra de VRAM por dirección de byte */
  /* ---- 315-5296 ---- */
  const makeIO = (inputs) => { const r = new Uint8Array(16); r[8] = 0x53; r[9] = 0x45; r[10] = 0x47; r[11] = 0x41;
    return { r, read(o) { if (o < 8) return (r[15] >> o) & 1 ? r[o] : (inputs[o] ? inputs[o]() : 0xff); return r[o]; }, write(o, v) { r[o] = v; } }; };
  const IN = { a0: 0xff, b0: 0xfc, c0: 0xf0, e0: 0xff, a1: 0x02, b1: 0xfb, c1: 0xff, start: 0, test: 0 };
  /* cilindros: DAC = consigna y referencia del ADC */
  const dac = [0, 0, 0, 0], target = [0x6c, 0x6c, 0x6c, 0x6c], pos = [0x6c, 0x6c, 0x6c, 0x6c];
  const ioM0 = makeIO([]), ioM1 = makeIO([]);
  const as1io0 = makeIO([() => IN.a0 & (IN.start ? ~0x02 : 0xff), () => IN.b0, () => IN.c0,
    () => { let b = 0; for (let i = 0; i < 4; i++) if (dac[i] > pos[i]) b |= 1 << i; return 0xf0 | b; }, () => IN.e0 & (IN.test ? ~0x04 : 0xff), null, null, null]);
  const as1io1 = makeIO([() => IN.a1, () => IN.b1, () => IN.c1, () => 0xff, () => 0xff, null, null, null]);
  /* ---- i8251 ---- */
  const makeUSART = (onTx) => ({ mode: true, rx: [], tx: onTx, status() { return 0x85 | (this.rx.length ? 0x02 : 0); },
    data() { return this.rx.length ? this.rx.shift() : 0; },
    ctrl(v) { if (this.mode) { this.mode = false; return; } if (v & 0x40) this.mode = true; },
    write(v) { this.tx(v); } });
  /* LDP Pioneer ASCII (LD-V8000): una respuesta por línea */
  const ld = { frame: 0, play: false, still: true, stopAt: -1, buf: '', log: [] };
  const usart0 = makeUSART(v => {
    if (v === 13) { const reply = ldCommand(ld.buf); ld.buf = ''; for (const ch of reply) usart0.rx.push(ch.charCodeAt(0)); usart0.rx.push(13); }
    else ld.buf += String.fromCharCode(v);
  });
  function ldCommand(line) {
    if (ld.log.length > 30) ld.log.shift(); ld.log.push(line);
    if (line === '?P') return ld.play ? 'P04' : 'P01';
    if (line === '?F') return String(ld.frame).padStart(5, '0');
    const re = /(\d*)([A-Z?]{2})/g; let m;
    while ((m = re.exec(line))) {
      const n = m[1] === '' ? -1 : +m[1], c = m[2];
      switch (c) {
        case 'SE': if (n >= 0) { ld.frame = n; ld.play = false; ld.still = true; } break;
        case 'PL': ld.play = true; ld.still = false; break;
        case 'ST': case 'PA': ld.play = false; ld.still = true; break;
        case 'SM': ld.stopAt = n; break;
        case 'RJ': ld.play = false; ld.still = true; break;
        default: break;           /* FR, KL, CO, RH, SA, NR... */
      }
    }
    return 'R';
  }
  /* placa de movimiento: un byte por cuadro, una respuesta */
  /* 8 asientos con 2 botones: comando 1 = un bit por asiento, 2/3 = dos bits por asiento (asientos 1-4 / 5-8) */
  const motion = { belts: 0xff, status: 0, b1: new Uint8Array(8), b2: new Uint8Array(8) };
  const usart1 = makeUSART(v => { let r = 0;
    if (v === 0) r = motion.belts; else if (v === 4) r = 0x03; else if (v === 5) r = motion.status;
    else if (v === 1) { for (let i = 0; i < 8; i++) if (motion.b1[i] || motion.b2[i]) r |= 1 << i; }
    else if (v === 2 || v === 3) { const o = v === 2 ? 0 : 4; for (let i = 0; i < 4; i++) r |= (motion.b1[o + i] ? 1 : 0) << (i * 2) | (motion.b2[o + i] ? 2 : 0) << (i * 2); }
    usart1.rx.push(r); });
  /* ---- dispositivos de 8 bits con umask 0x00ff00ff ---- */
  const dev8r = (a) => {
    const o = (a & 0xfff) >> 1;
    if (a < 0x800100) return as1io0.read(o & 15);
    if (a < 0x800200) return as1io1.read(o & 15);
    if (a < 0x800300) return (o & 1) ? usart0.status() : usart0.data();
    if (a < 0x800400) return (o & 1) ? usart1.status() : usart1.data();
    return 0xff;
  };
  const dev8w = (a, v) => {
    const o = (a & 0xfff) >> 1;
    if (a < 0x800100) as1io0.write(o & 15, v);
    else if (a < 0x800200) as1io1.write(o & 15, v);
    else if (a < 0x800300) (o & 1) ? usart0.ctrl(v) : usart0.write(v);
    else if (a < 0x800400) (o & 1) ? usart1.ctrl(v) : usart1.write(v);
    else if (a >= 0x800400 && a < 0x800408) { const ch = (a - 0x800400) >> 1, val = v & 0xfff; if (Math.abs(val - dac[ch]) < 0x100) target[ch] = val; dac[ch] = val; }
  };
  const ioRead8 = (base, chip, a) => chip.read(((a - base) >> 1) & 15);
  /* ---- interrupciones ---- */
  let cpu = null;
  const updIrq = () => { const eff = irqc[7] & ~irqc[6] & 0x1f; cpu.v_irq(0, eff ? 1 : 0); };
  const sigIrq = n => { irqc[7] |= 1 << n; updIrq(); };
  /* ---- lecturas / escrituras ---- */
  const rd8 = a => {
    a &= 0xffffff;
    switch (a >> 20) {
      case 0x0: case 0x1: return rom[a];
      case 0x2: return wram[a & 0x1ffff];
      case 0x3: return vram[a & 0x1ffff];
      case 0x4: return sram[a & 0x1ffff];
      case 0x5: return sprctl[(a >> 1) & 7];
      case 0x6: return (a & 0x10000) ? mix[(a >> 19) & 1][a & 0x7f] : palR((a >> 19) & 1, a & 0xffff);
      case 0x7: return shared[a & 0x1fff];
      case 0x8: return (a & 1) ? 0xff : dev8r(a);
      case 0xc: if (a & 1) return 0xff; return a < 0xc80000 ? ioRead8(0xc00000, ioM0, a & 0xc0001f) : ioRead8(0xc80000, ioM1, a & 0xc8001f);
      case 0xd: if (a < 0xd80000) return (a & 15) === 8 || (a & 15) === 10 ? 0 : 0xff; return (Math.random() * 256) | 0;
      case 0xf: return rom[a & 0xfffff];
    }
    return 0xff;
  };
  const wr8 = (a, v) => {
    a &= 0xffffff; v &= 0xff;
    switch (a >> 20) {
      case 0x2: wram[a & 0x1ffff] = v; return;
      case 0x3: vram[a & 0x1ffff] = v; return;
      case 0x4: sram[a & 0x1ffff] = v; return;
      case 0x5: if (!(a & 1)) sprctl[(a >> 1) & 7] = v; return;
      case 0x6: if ((a & 0x10000)) mix[(a >> 19) & 1][a & 0x7f] = v; else palW((a >> 19) & 1, a & 0xffff, v); return;
      case 0x7: shared[a & 0x1fff] = v; return;
      case 0x8: if (!(a & 1)) dev8w(a, v); return;
      case 0xc: if (!(a & 1)) (a < 0xc80000 ? ioM0 : ioM1).write(((a & 0x1f) >> 1) & 15, v); return;
      case 0xd: if (a < 0xd80000) { const o = a & 15;
        if (o < 6) irqc[o] = v; else if (o === 6) { irqc[6] = v; updIrq(); } else if (o === 7) { for (let b = 0; b < 5; b++) if (!(v & (1 << b))) M.acks[b]++; irqc[7] &= v; updIrq(); }
        else if (o >= 12) { sndSignal(1); }
        else if (o < 12) { irqc[o] = v; const d0 = irqc[8] | ((irqc[9] << 8) & 0xf00), d1 = irqc[10] | ((irqc[11] << 8) & 0xf00);
          if (o < 10 && d0) timers[0] = 0x800 * d0 / 16e6; if (o >= 10 && d1) timers[1] = 0x100 * d1 / (50e6 / 16); } } return;
    }
  };
  const timers = [0, 0], tleft = [0, 0];
  const imports = { env: {
    js_r8: a => rd8(a), js_r16: a => rd8(a) | (rd8(a + 1) << 8), js_r32: a => (rd8(a) | (rd8(a + 1) << 8) | (rd8(a + 2) << 16) | (rd8(a + 3) << 24)) >>> 0,
    js_w8: (a, v) => wr8(a, v), js_w16: (a, v) => { wr8(a, v); wr8(a + 1, v >> 8); },
    js_w32: (a, v) => { wr8(a, v); wr8(a + 1, v >> 8); wr8(a + 2, v >> 16); wr8(a + 3, v >> 24); if ((a & 0xfff000) === 0x800000 && (a & 0xfff) >= 0x400 && (a & 0xfff) < 0x408) dev8w(a + 2, (v >>> 16)); },
    js_io_r: () => 0xffffffff, js_io_w: () => {},
    js_irq_vector: () => { const eff = irqc[7] & ~irqc[6] & 0x1f; for (let i = 0; i < 5; i++) if (eff & (1 << i)) return irqc[i]; return 0; },
    js_fatal: (pc) => { M.fatal = (M.fatal || 0) + 1; M.lastFatal = pc; }
  }, wasi_snapshot_preview1: { fd_close: () => 0, fd_seek: () => 0, fd_write: () => 0, proc_exit: () => 0 } };
  /* DAC de 16 bits: las escrituras de palabra van a dev8w con el valor completo */
  const wr16dac = (a, v) => { if (a >= 0x800400 && a < 0x800408) { const ch = (a - 0x800400) >> 1, val = v & 0xfff; if (Math.abs(val - dac[ch]) < 0x100) target[ch] = val; dac[ch] = val; return true; } return false; };
  imports.env.js_w16 = (a, v) => { a &= 0xffffff; if (wr16dac(a, v)) return; wr8(a, v); wr8(a + 1, v >> 8); };
  imports.env.js_w32 = (a, v) => { a &= 0xffffff; if (wr16dac(a, v & 0xffff)) { wr16dac(a + 2, v >>> 16); return; } wr8(a, v); wr8(a + 1, v >> 8); wr8(a + 2, v >> 16); wr8(a + 3, v >> 24); };
  /* ---- sprites (System 32 / Multi 32): lista en la RAM de sprites, dos búferes por monitor ---- */
  const SW_ = 320, SH = 224;
  const sprLayer = [new Uint16Array(SW_ * SH).fill(0xffff), new Uint16Array(SW_ * SH).fill(0xffff)];   /* visibles A / B */
  const sprDraw = [new Uint16Array(SW_ * SH).fill(0xffff), new Uint16Array(SW_ * SH).fill(0xffff)];    /* en dibujo */
  const sprLatch = new Uint8Array(16); let sprCount = 0;
  const sw16 = i => sram[(i & 0xffff) * 2] | (sram[(i & 0xffff) * 2 + 1] << 8);
  const sext12 = v => ((v & 0xfff) ^ 0x800) - 0x800;
  const TM = [[0x7fff, 0x3fff, 0x1fff, 0x0fff], [0x3fff, 0x1fff, 0x0fff, 0x07ff], [0x3fff, 0x1fff, 0x0fff, 0x07ff], [0x1fff, 0x0fff, 0x07ff, 0x03ff]];
  function drawSprite(base, xoffs, yoffs, cin, cout) {
    const d = i => sw16(base + i);
    const d0 = d(0), d1 = d(1), d2 = d(2), d3 = d(3), d7 = d(7);
    const dest = sprDraw[(d3 >> 11) & 1];
    const indirect = (d0 >> 13) & 1, indlocal = (d0 >> 12) & 1, fromram = (d0 >> 10) & 1, bpp8 = (d0 >> 9) & 1;
    const transp = (d0 & 0x100) ? 0 : (bpp8 ? 0xff : 0x0f), flipy = (d0 >> 7) & 1, flipx = (d0 >> 6) & 1;
    const offy = (d0 >> 5) & 1, offx = (d0 >> 4) & 1, adjy = (d0 >> 2) & 3, adjx = d0 & 3;
    const srch = d1 >> 8, srcw = bpp8 ? (d1 & 0x3f) : ((d1 >> 1) & 0x3f), dsth = d2 & 0x3ff, dstw = d3 & 0x3ff;
    let ypos = sext12(d(4)), xpos = sext12(d(5)), addr = (d(6) | ((d2 & 0xf000) << 4)) >>> 0;
    let color = d7 & (bpp8 ? 0x7f00 : 0x7ff0);
    const ret = (indirect && indlocal) ? 2 : 0;
    if (!srcw || !srch || !dstw || !dsth) return ret;
    const mx = mix[(d3 >> 11) & 1]; if (((mx[0x4c] | (mx[0x4d] << 8)) & 0x0c) === 0) color |= d7 & 0x8000; else color |= 0x8000;
    let transmask = TM[sprLatch[4] & 3][sprLatch[5] & 3]; if (bpp8) transmask &= 0xfff0;
    const ind = new Uint16Array(16);
    if (indirect) for (let x = 0; x < 16; x++) ind[x] = (indlocal ? d(8 + x) : sw16(8 * (d7 & 0x1fff) + x)) & (bpp8 ? 0xfff0 : 0xffff);
    const hz = Math.floor((((bpp8 ? 4 : 8) * srcw) << 16) / dstw), vz = Math.floor((srch << 16) / dsth);
    if (offx) xpos += xoffs; if (adjx === 0 || adjx === 3) xpos -= (dstw - 1) >> 1; else if (adjx === 1) xpos -= dstw - 1;
    if (offy) ypos += yoffs; if (adjy === 0 || adjy === 3) ypos -= (dsth - 1) >> 1; else if (adjy === 1) ypos -= dsth - 1;
    let xd = 1, yd = 1; if (flipx) { xpos += dstw - 1; xd = -1; } if (flipy) { ypos += dsth - 1; yd = -1; }
    let xt = xpos + xd * dstw; const yt = ypos + yd * dsth;
    if (xd > 0 && xt > cin.r) { xt = cin.r + 1; if (xpos >= xt) return ret; }
    if (xd < 0 && xt < cin.l) { xt = cin.l - 1; if (xpos <= xt) return ret; }
    const word = fromram ? (a => { const o = (a & 0x7fff) * 2; return ((sw16(o + 1) >> 8) & 0xff | (sw16(o + 1) << 8) & 0xff00 | (sw16(o) << 8) & 0xff0000 | (sw16(o) << 24)) >>> 0; }) : (a => sprDw[a & 0xfffff]);
    let yacc = 0;
    const put = (x, y, pix, tr) => {
      if (x < cin.l || x > cin.r || pix === tr) return;
      if (cout.on && x >= cout.l && x <= cout.r && y >= cout.t && y <= cout.b) return;
      if (!indirect) { if (pix) dest[y * SW_ + x] = color | pix; }
      else { const ip = bpp8 ? (ind[pix >> 4] | (pix & 15)) : ind[pix]; if ((ip & transmask) !== transmask) dest[y * SW_ + x] = ip; }
    };
    for (let y = ypos; y !== yt; y += yd) {
      if (y >= cin.t && y <= cin.b && y >= 0 && y < SH) {
        let xacc = 0, cur = addr - 1, x = xpos;
        while (x !== xt) {
          const px = word(++cur); let last = 0;
          const n = bpp8 ? 4 : 8;
          for (let k = 0; k < n; k++) {
            const pix = bpp8 ? (px >>> (24 - k * 8)) & 0xff : (px >>> (28 - k * 4)) & 15; last = pix;
            const tr = (k === 0 || k === n - 1) ? transp : 0;
            while (xacc < 0x10000 && x !== xt) { put(x, y, pix, tr); x += xd; xacc += hz; }
            xacc -= 0x10000;
          }
          if (transp && last === (bpp8 ? 0xff : 0x0f)) break;
        }
      }
      yacc += vz; addr += srcw * (yacc >>> 16); yacc &= 0xffff;
    }
    return ret;
  }
  function renderSprites() {
    const outer = { l: 0, r: (sprLatch[6] & 1) ? 415 : 319, t: 0, b: 223 };
    let cin = { ...outer }, cout = { on: false }, xo = 0, yo = 0, num = 0, n = 0;
    while (n++ < 0x2000) {
      const base = 8 * (num & 0x1fff), w0 = sw16(base);
      switch (w0 >> 14) {
        case 0: num += 1 + drawSprite(base, xo, yo, cin, cout); break;
        case 1:
          if (w0 & 0x1000) cin = { l: Math.max(outer.l, sext12(sw16(base + 2))), r: Math.min(outer.r, sext12(sw16(base + 3))), t: Math.max(outer.t, sext12(w0)), b: Math.min(outer.b, sext12(sw16(base + 1))) };
          if (w0 & 0x2000) cout = { on: true, l: sext12(sw16(base + 6)), r: sext12(sw16(base + 7)), t: sext12(sw16(base + 4)), b: sext12(sw16(base + 5)) };
          num++; break;
        case 2: if (w0 & 0x2000) { yo = sext12(sw16(base + 1)); xo = sext12(sw16(base + 2)); } num = w0 & 0x1fff; break;
        case 3: n = 0x2000; break;
      }
    }
  }
  function spriteUpdate() {
    if (!(sprctl[3] & 2)) { if (sprCount-- === 0) { sprctl[0] = 3; sprCount = sprctl[3] & 1; } }
    if (sprctl[0] & 2) { sprLayer[0].fill(0xffff); sprLayer[1].fill(0xffff); }
    if (sprctl[0] & 1) {
      for (let w = 0; w < 2; w++) { const t = sprLayer[w]; sprLayer[w] = sprDraw[w]; sprDraw[w] = t; }
      sprLatch.set(sprctl); sprDraw[0].fill(0xffff); sprDraw[1].fill(0xffff); renderSprites();
      /* el búfer recién dibujado se ve en el siguiente cambio; para no atrasar un cuadro, intercambio otra vez */
      for (let w = 0; w < 2; w++) { const t = sprLayer[w]; sprLayer[w] = sprDraw[w]; sprDraw[w] = t; }
    }
    sprctl[0] = 0;
  }
  /* ---- placa de sonido: Z80 8 MHz + YM3438 (sólo timers) + MultiPCM (315-5560) ---- */
  let snd = null, sndSignal = () => {};
  if (Z80CPU) snd = makeAS1Sound(sndrom, pcmrom, shared, Z80CPU, sampleRate || 44100, n => sigIrq(n));
  if (snd) sndSignal = w => snd.signal(w);
  const inst = new WebAssembly.Instance(new WebAssembly.Module(wasmBytes), imports);
  cpu = inst.exports; if (cpu._initialize) cpu._initialize();
  cpu.v_init(0xfffffff0);
  const CYC_FIELD = Math.round(20000000 / 60);
  const M = {
    acks: [0, 0, 0, 0, 0], rom, vram, pal, mix, wram, ld, IN, motion, irqc, ioM0, ioM1, as1io0, as1io1, usart0, usart1, dac, pos, target,
    frame() {
      /* vblank start a la línea 224 de 262; fin de vblank al inicio */
      const vis = Math.round(CYC_FIELD * 224 / 262);
      sigIrq(1); spriteUpdate(); this.run(vis); sigIrq(0); this.run(CYC_FIELD - vis);
      if (snd) snd.endFrame();
      for (let i = 0; i < 4; i++) { const d = Math.max(-0x30, Math.min(0x30, target[i] - pos[i])); pos[i] += d; }
      if (ld.play) { ld.acc = (ld.acc || 0) + 1; if (ld.acc >= 2) { ld.acc = 0; ld.frame++; if (ld.stopAt >= 0 && ld.frame >= ld.stopAt) { ld.play = false; ld.still = true; ld.stopAt = -1; } } }
    },
    run(c) {
      let left = c;
      while (left > 0) { const s = Math.min(left, 5000); cpu.v_run(s); left -= s; if (snd) snd.run(s * 0.4);
        for (let t = 0; t < 2; t++) if (timers[t]) { tleft[t] += s / 20e6; if (tleft[t] >= timers[t]) { tleft[t] = 0; timers[t] = 0; sigIrq(3 + t); } } }
    },
    pc() { return cpu.v_pc() >>> 0; }, reg(i) { return cpu.v_reg(i) >>> 0; }, tiles, rd8, wr8, sigIrq,
    sprLayer, sprctl, get snd() { return snd; }, sprDw, renderSprites, drawSprite, sprDraw
  };
  return M;
}
/* ---- video simplificado del System 32 / Multi 32 ---- */
function makeS32Video(M) {
  const T = M.tiles;
  const W = 320, H = 224;
  const layer = [0, 1, 2, 3, 4, 5].map(() => new Uint16Array(W * H));
  const VR = o => M.vram[o] | (M.vram[o + 1] << 8);
  const textPix = (code, x, y) => { const b = M.vram[code * 32 + y * 4 + (x >> 1)]; return (x & 1) ? (b & 15) : (b >> 4); };
  const tilePix = (code, x, y) => { /* bgcharlayout: 16×16, 4 bpp, 64 bits por fila, orden de nibbles {0,4,16,20,8,12,24,28,...} */
    const xo = [0, 4, 16, 20, 8, 12, 24, 28, 32, 36, 48, 52, 40, 44, 56, 60][x], bit = y * 64 + xo, byte = code * 128 + (bit >> 3);
    const v = T[byte & 0xfffff]; return (bit & 4) ? (v & 15) : (v >> 4); };
  function drawText(dst) {
    dst.fill(0); const r = VR(0x1ff5c), page = ((r >> 4) & 0x1f) << 11, bank = (r & 7) << 9;
    for (let ty = 0; ty < 28; ty++) for (let tx = 0; tx < 40; tx++) {
      const d = VR((page + ty * 64 + tx) * 2), code = bank | (d & 0x1ff), col = (d >> 9) & 0x7f;
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const p = textPix(code, x, y); if (p) dst[(ty * 8 + y) * W + tx * 8 + x] = (col << 4) | p; }
    }
  }
  function drawNBG(dst, bg) {
    dst.fill(0);
    const pr0 = VR(0x1ff40 + bg * 4), pr1 = VR(0x1ff42 + bg * 4), pages = [pr0 & 0x7f, (pr0 >> 8) & 0x7f, pr1 & 0x7f, (pr1 >> 8) & 0x7f];
    let sx = bg < 2 ? (VR(0x1ff12 + bg * 8) & 0x3ff) : (VR(0x1ff12 + bg * 8) & 0x3ff), sy = VR(0x1ff16 + bg * 8) & 0x1ff;
    const ox = VR(0x1ff30 + bg * 4), oy = VR(0x1ff32 + bg * 4);
    sx -= (ox & 0x200) ? ox - 0x400 : ox & 0x3ff; sy -= (oy & 0x100) ? oy - 0x200 : oy & 0x1ff;
    for (let y = 0; y < H; y++) {
      const vy = (y + sy) & 511, pg = (vy >> 8) * 2, ty = (vy >> 4) & 15, py = vy & 15;
      for (let x = 0; x < W; x++) {
        const vx = (x + sx) & 1023, page = pages[pg + (vx >> 9)], tx = (vx >> 4) & 31;
        const d = VR(((page << 9) | (ty * 32 + tx)) * 2); if (!d) continue;
        let px = vx & 15, ppy = py; if (d & 0x4000) px = 15 - px; if (d & 0x8000) ppy = 15 - ppy;
        const p = tilePix(d & 0x1fff, px, ppy); if (p) dst[y * W + x] = (((d >> 4) & 0x1ff) << 4) | p;
      }
    }
  }
  function render(which, out) {
    const mx = M.mix[which], m16 = o => mx[o] | (mx[o + 1] << 8), pl = M.pal[which];
    const en = [!(VR(0x1ff02) & 0x10), !(VR(0x1ff02) & 1), !(VR(0x1ff02) & 2), !(VR(0x1ff02) & 4) && !(VR(0x1ff00) & 0x1000), !(VR(0x1ff02) & 8) && !(VR(0x1ff00) & 0x2000)];
    const order = [];
    for (let l = 0; l < 5; l++) { const c = m16(0x20 + l * 2), pri = c & 15; if (en[l] && pri) order.push({ l, eff: (pri << 3) | (6 - l), base: (c & 0xf0) << 6, sh: (c >> 8) & 3 }); }
    order.sort((a, b) => b.eff - a.eff);
    const bgc = m16(0x2c), bgBase = (bgc & 0xf0) << 6;
    /* sprites: grupo según los bits altos del píxel; cada grupo tiene prioridad y paleta propias */
    const GS = [[15, 1], [14, 3], [13, 7], [12, 15], [14, 1], [13, 3], [12, 7], [11, 15], [14, 1], [13, 3], [12, 7], [11, 15], [13, 1], [12, 3], [11, 7], [10, 15]][m16(0x4c) & 15];
    const gshift = GS[0], gmask = GS[1], spmask = ((1 << gshift) - 1) & 0x3fff, spr = M.sprLayer[which];
    const orders = [];
    for (let g = 0; g <= gmask; g++) {
      const c = m16(g * 2), eff = ((c & 15) << 3) | 7, ent = { l: 6, eff, base: ((m16(0x4c) & 3) !== 3 ? (c & 0xf0) : (m16(0x4c) & 0xf0)) << 6, sh: (c >> 8) & 3 };
      const list = []; let ins = false;
      for (const o of order) { if (!ins && eff > o.eff) { list.push(ent); ins = true; } list.push(o); }
      if (!ins) list.push(ent); orders.push(list);
    }
    for (const o of order) { if (o.l === 0) drawText(layer[0]); else drawNBG(layer[o.l], o.l - 1); }
    const p16 = i => pl[(i & 0x3fff) * 2] | (pl[(i & 0x3fff) * 2 + 1] << 8);
    const toRGB = c => 0xff000000 | (((c >> 10) & 31) * 255 / 31 << 16) | (((c >> 5) & 31) * 255 / 31 << 8) | ((c & 31) * 255 / 31);
    for (let i = 0; i < W * H; i++) {
      let c = -1; const sp = spr[i], list = orders[(sp >> gshift) & gmask];
      for (const o of list) {
        if (o.l === 6) { if ((sp & 0x7fff) !== 0x7fff) { const px = sp & spmask; c = p16(o.base + ((px >> o.sh) & 0xfff0) + (px & 15)); break; } continue; }
        const px = layer[o.l][i] & 0x1fff; if (px) { c = p16(o.base + ((px >> o.sh) & 0xfff0) + (px & 15)); break; } }
      if (c < 0) c = p16(bgBase);
      out[i] = toRGB(c);
    }
  }
  return { W, H, render };
}


async function drvAS1(lib, set, env) {
  const res = { missing: [], loaded: [] };
  if (typeof window === 'undefined' || !window.AS1_V70) throw new Error('Falta data/as1_core.js (núcleo V70)');
  const def = AS1_SETS[set] || AS1_SETS.as1b, R = {};
  for (const k of ['p37', 'p40', 'p36', 'p39', 't3', 't11']) {
    const n = def[k]; if (!n) continue;
    let r = null; for (const s of [set, 'as1']) { r = (lib.sets[s] || []).find(x => x.name === n); if (r) break; }
    if (!r) for (const s in lib.sets) { r = lib.sets[s].find(x => x.name === n); if (r) break; }
    if (!r) { res.missing.push(n); R[n] = new Uint8Array(0x80000); continue; }
    R[n] = await lib.get(r); res.loaded.push(n);
  }
  const b = atob(window.AS1_V70), wasm = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) wasm[i] = b.charCodeAt(i);
  for (const n of [def.snd].concat(def.spr || [], def.pcm || [])) {
    if (!n) continue; let r = null; for (const sn of [set, 'as1']) { r = (lib.sets[sn] || []).find(x => x.name === n); if (r) break; }
    if (r) { R[n] = await lib.get(r); res.loaded.push(n); } else res.missing.push(n);
  }
  const M = makeAS1(R, wasm, set, Z80CPU, env.sampleRate || 44100), V = makeS32Video(M);
  const seatKey = {};
  ['KeyZ', 'KeyX', 'KeyC', 'KeyN', 'KeyM', 'Comma', 'Period', 'Slash'].forEach((k, i) => seatKey[k] = 90 + i);       /* botón 1 de los asientos 1-8 */
  ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK'].forEach((k, i) => seatKey[k] = 100 + i);          /* botón 2 */
  const ldp = {
    get frame() { return M.ld.frame; }, get frac() { return (M.ld.acc || 0) / 2; },
    get status() { return M.ld.play ? LDP_PLAYING : LDP_PAUSED; }, get target() { return M.ld.frame; },
    fps: 29.97, speedNum: 1, speedDen: 1, audio1: true, audio2: true, squelchSearch: false, get log() { return M.ld.log.slice(-6); }
  };
  const W = 640, H = 448, A = new Uint32Array(320 * 224), B = new Uint32Array(320 * 224);
  let view = 0;
  const VIEWS = ['monitor del operador en recuadro', 'monitor del operador completo', 'sólo el proyector (disco)'];
  const G = {
    name: set, fps: 29.97, ldp, res, ow: W, oh: H,
    get videoBlank() { return false; },
    get keymap() { return Object.assign({ KeyQ: 81, KeyW: 82, KeyR: 83, KeyE: 84, KeyY: 85, KeyT: 86, KeyB: 87, KeyV: 88 }, seatKey); },
    players: 8,
    runField() { M.frame(); },
    input(sw, d) {
      const I = M.IN;
      switch (sw) {
        case SW.START1: case SW.COIN1: I.start = d ? 1 : 0; break;
        case SW.TEST: I.test = d ? 1 : 0; break;
        case SW.BUTTON1: M.motion.b1[0] = d ? 1 : 0; break;
        case SW.BUTTON2: M.motion.b2[0] = d ? 1 : 0; break;
        case 81: if (d) I.b0 ^= 0x01; break;
        case 82: if (d) I.b0 ^= 0x02; break;
        case 83: I.b0 = d ? I.b0 & ~0x04 : I.b0 | 0x04; break;
        case 84: I.e0 = d ? I.e0 & ~0x10 : I.e0 | 0x10; break;
        case 85: I.e0 = d ? I.e0 & ~0x08 : I.e0 | 0x08; break;
        case 86: I.a0 = d ? I.a0 & ~0x01 : I.a0 | 0x01; break;
        case 87: if (d) M.motion.belts = M.motion.belts ? 0x00 : 0xff; break;
        default:
          if (sw >= 90 && sw < 98) M.motion.b1[sw - 90] = d ? 1 : 0;
          else if (sw >= 100 && sw < 108) M.motion.b2[sw - 100] = d ? 1 : 0;
          break;
        case 88: if (d) { view = (view + 1) % 3; if (typeof toast === 'function') toast('AS-1: ' + VIEWS[view], 1800); } break;
      }
    },
    /* un mando por asiento: A = botón 1, B = botón 2; Start del primero = START del operador */
    gamepad(seat, gp, prev) {
      if (seat > 7) return; const bt = n => !!(gp.buttons[n] && gp.buttons[n].pressed);
      M.motion.b1[seat] = bt(0) || bt(7) ? 1 : 0; M.motion.b2[seat] = bt(1) || bt(6) ? 1 : 0;
      if (seat === 0 && bt(9) !== !!(prev && prev[9])) M.IN.start = bt(9) ? 1 : 0;
    },
    draw(buf) {
      buf.fill(0);
      V.render(1, B);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = B[(y >> 1) * 320 + (x >> 1)]; if (c & 0xffffff) buf[y * W + x] = c; }
      if (view === 2) return;
      V.render(0, A);
      if (view === 1) { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) buf[y * W + x] = A[(y >> 1) * 320 + (x >> 1)]; return; }
      const x0 = W - 330, y0 = H - 234;
      for (let y = -2; y < 226; y++) for (let x = -2; x < 322; x++) { const o = (y0 + y) * W + x0 + x; buf[o] = (x < 0 || y < 0 || x >= 320 || y >= 224) ? 0xff808080 : A[y * 320 + x]; }
    },
    sample() { return M.snd ? M.snd.sample() : 0; },
    status() { return 'V70 PC ' + M.pc().toString(16) + ' · LDP ' + M.ld.frame + (M.ld.play ? ' play' : ' still') + ' · ' + (M.ld.log.slice(-1)[0] || '') + (M.snd ? ' · PCM ' + M.snd.active() + ' voces' : ''); }
  };
  return G;
}
DRIVERS.as1 = drvAS1;
