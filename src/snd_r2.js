/* GI SP0250 (voz LPC) — portado de MAME devices/sound/sp0250.cpp: 3.12 MHz / 2 / (4·39) = 10000 muestras/s */
const SP0250_COEF = (() => {
  const t = new Int16Array(128);
  for (let i = 0; i < 128; i++) t[i] = i === 0 ? 0 : i < 38 ? 1 + 8 * i : i < 70 ? 297 + 4 * (i - 37) : i < 98 ? 425 + 2 * (i - 69) : 481 + (i - 97);
  return t;
})();
class SP0250 {
  constructor() { this.fifo = new Uint8Array(15); this.pos = 0; this.lfsr = 0x7FFF; this.F = new Int32Array(6); this.B = new Int32Array(6); this.z1 = new Int32Array(6); this.z2 = new Int32Array(6); this.voiced = 0; this.amp = this.pitch = this.pc = this.rep = this.rc = 0; this.t = 0; this.out = []; }
  load() {
    const f = this.fifo, gc = v => (v & 0x80) ? SP0250_COEF[v & 0x7F] : -SP0250_COEF[v & 0x7F], M = [[0, 1], [3, 4], [6, 7], [9, 10], [11, 12], [13, 14]];
    for (let i = 0; i < 6; i++) { this.B[i] = gc(f[M[i][0]]); this.F[i] = gc(f[M[i][1]]); }
    this.amp = (f[2] & 0x1F) << (f[2] >> 5); this.pitch = f[5]; this.rep = f[8] & 0x3F; this.voiced = f[8] & 0x40;
    this.pos = 0; this.pc = this.rc = 0; this.z1.fill(0); this.z2.fill(0);
  }
  reset() { this.load(); }
  write(t, v) { this.to(t); if (this.pos !== 15) this.fifo[this.pos++] = v; }
  drq(t) { this.to(t); return this.pos === 15 ? 0 : 1; }
  /* t en µs; una muestra cada 100 µs */
  to(t) { while (this.t + 100 <= t) { this.t += 100; const v = this.next(); if (v || this.lv) this.out.push(this.t, v / 128); this.lv = v; } }
  next() {
    if (this.rc >= this.rep) { if (this.pos === 15) this.load(); else { this.rep = 1; this.pc = this.rc = 0; } }
    this.lfsr ^= ((this.lfsr ^ (this.lfsr >> 1)) & 1) << 15; this.lfsr >>= 1;
    let z = this.voiced ? (this.pc === 0 ? this.amp : 0) : (this.lfsr & 1) ? this.amp : -this.amp;
    for (let i = 0; i < 6; i++) { z = (z + ((this.z1[i] * this.F[i]) >> 8) + ((this.z2[i] * this.B[i]) >> 9)) << 16 >> 16; this.z2[i] = this.z1[i]; this.z1[i] = z; }
    let d = z >> 6; if (d < -64) d = -64; if (d > 63) d = 63;
    if (this.pc++ === this.pitch) { this.pc = 0; this.rc++; }
    return d;
  }
}

/* Placa de sonido Gottlieb rev. 2 — portada de MAME shared/gottlieb_a.cpp:
   2× 6502 a 1 MHz (D = AD7528 volumen + dato, Y = 2× AY-8913 a 2 MHz + SP0250 a 3.12 MHz).
   Mezcla de MAME: AY 0.5 + 0.5, DAC 0.25 (1.0 en Cobra Command), voz 1.0. */
class GottliebR2 {
  constructor(m, mainCpu, d, y, sr, cobra) {
    this.m = m; this.main = mainCpu; this.cobra = !!cobra; this.ring = new SndRing(sr);
    this.ay = [makeAY(2000000, sr), makeAY(2000000, sr)]; this.sp = new SP0250(); this.ev = []; this.dv = []; this.log = null;
    this.latD = this.latY = 0; this.last = 0; this.ctl = 0; this.psg = 0; this.psgD = 0; this.addr = [0, 0]; this.spL = 0; this.rate = 0; this.dvol = 0; this.ddat = 0;
    this.ei = this.di = this.si = 0; this.lv = this.acc = 0; this.lt = 0; this.sv = this.s0 = this.s1 = 0; this.st = 0; this.dcx = this.dcy = 0;
    const T = () => this.Y.cycles();
    /* la CPU Y va primero: ella da los NMI de la CPU D */
    this.Y = m.addCPU(M6502CPU(a => {
      if (a < 0x2000) return y[a & 0x3FF];
      if (a >= 0xC000) return y[a] || y[a | 0x2000];
      if (a >= 0x6000 && a < 0x8000) return 0x7F | (this.sp.drq(T()) << 7);
      if (a >= 0xA800 && a < 0xB000) { this.Y.irq(false); if (this.log) this.log.push('Y' + this.latY.toString(16)); return this.latY; }
      if (a >= 0xB000 && a < 0xB800) this.nmiD();
      return 0xFF;
    }, (a, v) => {
      if (a < 0x2000) y[a & 0x3FF] = v;
      else if (a < 0x4000) this.spL = v;
      else if (a < 0x6000) this.control(v);
      else if (a >= 0x8000 && a < 0xA000) this.psg = v;
      else if (a >= 0xA000 && a < 0xA800) this.rate = v;                 /* se toma al vencer el temporizador anterior */
      else if (a >= 0xB000 && a < 0xB800) this.nmiD();
    }), 1000000);
    this.D = m.addCPU(M6502CPU(a => {
      if (a < 0x4000) return d[a & 0x3FF];
      if (a >= 0xC000) return d[a] || d[a | 0x2000];
      if (a >= 0x8000) { this.D.irq(false); if (this.log) this.log.push('D' + this.latD.toString(16)); return this.latD; }
      return 0xFF;
    }, (a, v) => {
      if (a < 0x4000) d[a & 0x3FF] = v;
      else if (a < 0x8000) { if (a & 1) this.ddat = v; else this.dvol = v; this.dv.push(this.D.cycles(), (this.ddat - 128) / 128 * (this.dvol / 255)); }
    }), 1000000);
    this.Y.c.autoAck = this.D.c.autoAck = false; this.Y.reset(); this.D.reset(); if (this.cobra) this.D.held = true;
    const tm = m.every(1024 * 256, () => { tm.next += 1024 * (256 - this.rate) - tm.period; tm.period = 1024 * (256 - this.rate); if (this.ctl & 1) this.Y.nmi(); });
  }
  /* pone a una CPU al día con la hora t (µs = ciclos a 1 MHz) antes de tocarle una línea */
  sync(c, t) { const n = Math.floor(t - c.cycles()); if (n > 0) c.run(n); }
  nmiD() { if (this.cobra) return; this.sync(this.D, this.Y.cycles()); this.D.nmi(); }
  /* orden de la CPU principal: 0xFF abre el latch y el siguiente valor interrumpe a las dos CPUs */
  write(v) {
    const t = this.main.cycles() * 1e6 / this.main.hz; this.sync(this.Y, t); this.sync(this.D, t);
    if (v !== 0xFF) { this.latD = this.latY = v; if (this.last === 0xFF) { this.D.irq(true); this.Y.irq(true); if (this.log) this.log.push('>' + v.toString(16) + '@' + (t / 1000).toFixed(1)); } }
    this.last = v;
  }
  control(v) {
    const p = this.ctl, t = this.Y.cycles(); this.ctl = v;
    if (!this.cobra) {
      if ((p & 4) && !(v & 4)) { const k = v & 8 ? 0 : 1; if (v & 0x10) this.addr[k] = this.psg; else this.ev.push(t, k, this.addr[k], this.psg); }
    } else if (v & 0x10) this.psgD = this.psg;
    else this.ev.push(t, v & 8 ? 0 : 1, this.psg, this.psgD);
    if (!(p & 0x40) && (v & 0x40)) this.sp.write(t, this.spL);
    if ((p ^ v) & 0x80) { this.sp.to(t); this.sp.reset(); }
  }
  endField() {
    const tE = Math.min(this.m.timeUs, this.Y.cycles(), this.cobra ? Infinity : this.D.cycles()), ev = this.ev, dv = this.dv, sp = this.sp, so = sp.out, ay = this.ay, P = this.ring.P, dg = this.cobra ? 1 : 0.25;
    sp.to(tE + 200); let i = 0, j = 0, k = 0;
    this.ring.render(tE, t => {
      while (i < ev.length && ev[i] <= t) { ay[ev[i + 1]].writeAddr(ev[i + 2]); ay[ev[i + 1]].writeData(ev[i + 3]); i += 4; }
      let a = 0, q = t - P;
      while (j < dv.length && dv[j] <= t) { const u = Math.max(q, dv[j]); a += this.lv * (u - q); q = u; this.lv = dv[j + 1]; j += 2; }
      a = (a + this.lv * (t - q)) / P;
      while (k < so.length && so[k] <= t) { this.s0 = this.s1; this.s1 = so[k + 1]; this.st = so[k]; k += 2; }
      const f = Math.min(1, (t - this.st) / 100), s = t - this.st > 200 ? 0 : this.s0 + (this.s1 - this.s0) * f;
      const x = ((ay[0].sample() + ay[1].sample()) * 0.75 + a * dg + s) * 2;      /* ×2: el receptor baja todo a la mitad; el disco va a 1.0 */
      this.dcy = x - this.dcx + 0.9985 * this.dcy; this.dcx = x; return this.dcy;
    });
    ev.splice(0, i); dv.splice(0, j); so.splice(0, k);
  }
  sample() { return this.ring.next(); }
}
