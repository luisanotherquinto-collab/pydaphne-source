/* COP420 (National Semiconductor) — portado de MAME devices/cpu/cop400 (licencia BSD-3).  900 kHz / 4 = 225000 ciclos/s */
class COP420 {
  constructor(rom, io) { this.rom = rom; this.io = io; this.ram = new Uint8Array(64); this.inh = [0, 0, 0, 0]; this.reset(); }
  reset() {
    this.pc = this.a = this.b = this.c = this.g = this.q = this.en = this.sa = this.sb = this.sc = this.sio = this.t = this.il = this.si = 0;
    this.skl = 1; this.skt = 1; this.skip = false; this.lskip = false; this.slbi = 0; this.op = 0x44; this.second = false; this.div = 0; this.cyc = 0;
    this.io.d(0); this.io.l(0); this.io.g(0); this.io.sk(0);
  }
  push(v) { this.sc = this.sb; this.sb = this.sa; this.sa = v; }
  popp() { this.pc = this.sa; this.sa = this.sb; this.sb = this.sc; }
  wq(v) { this.q = v; if (this.en & 4) this.io.l(v); }
  wg(v) { this.g = v & 15; this.io.g(this.g); }
  sku() { this.io.sk(this.en & 1 ? this.skl : 0); }
  ct(o) { return (o & 0x80) && o !== 0xBF || (o & 0xF0) === 0x60 || (o & 0xFE) === 0x48; }
  run(n) { while (n-- > 0) this.step(); }
  step() {
    const r = this.ram, x = this.rom[this.pc & 0x3FF]; this.pc = (this.pc + 1) & 0x3FF;
    if (!this.second) this.op = x;
    const op = this.op, two = op === 0x23 || op === 0x33 || (op & 0xF4) === 0x60;
    if (!this.second && (this.en & 2) && (this.il & 2) && !this.ct(op) && !this.slbi) { this.il &= ~2; this.lskip = this.skip; this.skip = false; this.push(this.pc); this.pc = 0xFF; this.en &= ~2; }
    else if (!this.second && two) this.second = true;
    else if (this.skip) { this.skip = false; this.second = false; }
    else if (!this.second && (op === 0xFF || op === 0xBF)) { if (op === 0xBF) this.push(this.pc); this.pc = (this.pc & 0x700) | (this.a << 4) | r[this.b & 63]; this.second = true; }
    else { this.ex(op, x); if (this.slbi > 0) this.slbi--; this.second = false; }
    this.il_(); this.cyc++;
    if (this.en & 1) { this.si = (this.si << 1 & 14) | (this.io.si ? this.io.si() : 0); if (this.si === 12) this.sio = (this.sio - 1) & 15; } else this.sio = (this.sio << 1 | (this.io.si ? this.io.si() : 0)) & 15;
    if (++this.div >= 4) { this.div = 0; this.t = (this.t + 1) & 255; if (!this.t) this.skt = 1; }
  }
  il_() { const v = this.io.in(); for (let i = 0; i < 4; i++) { const h = this.inh[i] = (this.inh[i] << 1 | (v >> i & 1)) & 7; if (h === 4) this.il |= 1 << i; } }
  ex(op, x) {
    const r = this.ram, b = this.b & 63, m = r[b];
    if (op >= 0x80) {
      if (op === 0xFF) { this.pc = (this.pc & 0x700) | x; return; }
      if (op === 0xBF) { this.wq(x); this.popp(); return; }
      const pg = this.pc >> 6;
      if (pg === 2 || pg === 3) this.pc = (this.pc & 0x780) | (op & 0x7F);
      else if (op >= 0xC0) this.pc = (this.pc & 0x7C0) | (op & 63);
      else { this.push(this.pc); this.pc = 0x80 | (op & 63); }
      return;
    }
    if (op < 0x40) {
      const lo = op & 15, rr = op & 0x30;
      if (lo >= 8) return this.lbi(op);
      if (lo === 4) { r[b] = this.a; this.a = m; const d = (b + 1) & 15; this.b = ((b & 0x30) | d) ^ rr; if (!d) this.skip = true; return; }
      if (lo === 5) { this.a = m; this.b = b ^ rr; return; }
      if (lo === 6) { r[b] = this.a; this.a = m; this.b = b ^ rr; return; }
      if (lo === 7) { r[b] = this.a; this.a = m; const d = (b - 1) & 15; this.b = ((b & 0x30) | d) ^ rr; if (d === 15) this.skip = true; return; }
      switch (op) {
        case 0x00: this.a = 0; return;
        case 0x01: if (!(m & 1)) this.skip = true; return;
        case 0x11: if (!(m & 2)) this.skip = true; return;
        case 0x03: if (!(m & 4)) this.skip = true; return;
        case 0x13: if (!(m & 8)) this.skip = true; return;
        case 0x02: this.a ^= m; return;
        case 0x10: this.adc(this.a ^ 15, m); return;
        case 0x12: { const br = this.a & 3; this.a = b >> 4; this.b = br << 4 | (b & 15); return; }
        case 0x20: if (this.c) this.skip = true; return;
        case 0x21: if (this.a === m) this.skip = true; return;
        case 0x22: this.c = 1; return;
        case 0x23: if (x & 0x80) { const t = this.a; this.a = r[x & 63]; r[x & 63] = t; } else this.a = r[x & 63]; return;
        case 0x30: this.adc(this.a, m); return;
        case 0x31: this.a = (this.a + m) & 15; return;
        case 0x32: this.c = 0; return;
        case 0x33: return this.op33(x, b, m);
      }
      return;
    }
    if (op >= 0x70) { r[b] = op & 15; this.b = (b & 0x30) | ((b + 1) & 15); return; }
    if (op >= 0x68) { this.push(this.pc); this.pc = (op & 3) << 8 | x; return; }
    if (op >= 0x60) { this.pc = (op & 3) << 8 | x; return; }
    if (op > 0x50) { const v = this.a + (op & 15); if (v > 15) this.skip = true; this.a = v & 15; return; }
    switch (op) {
      case 0x40: this.a ^= 15; return;
      case 0x41: if (this.skt) { this.skt = 0; this.skip = true; } return;
      case 0x42: r[b] = m & 11; return; case 0x43: r[b] = m & 7; return; case 0x45: r[b] = m & 13; return; case 0x4C: r[b] = m & 14; return;
      case 0x46: r[b] = m | 4; return; case 0x47: r[b] = m | 2; return; case 0x4B: r[b] = m | 8; return; case 0x4D: r[b] = m | 1; return;
      case 0x48: this.popp(); this.skip = this.lskip; return;
      case 0x49: this.popp(); this.skip = true; return;
      case 0x4A: this.a = (this.a + 10) & 15; return;
      case 0x4E: this.a = b & 15; return;
      case 0x4F: { const t = this.sio; this.sio = this.a; this.a = t; if (this.skl !== this.c) { this.skl = this.c; this.sku(); } return; }
      case 0x50: this.b = (b & 0x30) | this.a; return;
    }
  }
  adc(p, q) { const v = p + q + this.c; if (v > 15) { this.c = 1; this.skip = true; } else this.c = 0; this.a = v & 15; }
  lbi(o) { if (++this.slbi > 1) return; this.slbi++; this.b = o & 0x80 ? o & 63 : (o & 0x30) | ((o + 1) & 15); }
  op33(x, b, m) {
    if (x >= 0x80) return this.lbi(x);
    if (x >= 0x60 && x < 0x70) { const y = x & 15; if (this.en !== y) { this.en = y; this.io.l(y & 4 ? this.q : 0); this.sku(); } return; }
    if (x >= 0x50 && x < 0x60) return this.wg(x & 15);
    switch (x) {
      case 0x01: if (!(this.g & 1)) this.skip = true; return; case 0x11: if (!(this.g & 2)) this.skip = true; return;
      case 0x03: if (!(this.g & 4)) this.skip = true; return; case 0x13: if (!(this.g & 8)) this.skip = true; return;
      case 0x21: if (!this.g) this.skip = true; return;
      case 0x28: this.a = this.io.in(); return;
      case 0x29: this.a = (this.il & 9) | 4; this.il = 0; return;
      case 0x2A: this.a = this.g; return;
      case 0x2C: this.ram[b] = this.q >> 4; this.a = this.q & 15; return;
      case 0x2E: this.ram[b] = 15; this.a = 15; return;
      case 0x3A: return this.wg(m);
      case 0x3C: return this.wq(this.a << 4 | m);
      case 0x3E: this.io.d(b & 15); return;
    }
  }
}
if (typeof module !== 'undefined') module.exports = COP420;
