/* Playland (Atari 1984, laserdisc no publicado) — restauración de Luis para Atari System 1 + Philips 22VP931.
   Núcleo: el emulador de prueba de la restauración (M68010, 6502, YM2151, POKEY y el 8049 del 22VP931 en LLE)
   encerrado en su propio ámbito para que sus clases no choquen con las del receptor. */
const PLAYLAND_CORE = (function () {
  const window = {}; const module = undefined; const require = undefined;
/* --- m68k.js --- */
// M68010 interpreter core for the Playland / Atari System 1 test emulator.
// Written for this project; verified against Musashi (machine68k) with a differential test.
'use strict';
(function (root) {
const MASK = [0, 0xff, 0xffff, 0, 0xffffffff];
const MSB = [0, 0x80, 0x8000, 0, 0x80000000];
const SZ = [1, 2, 4];               // size field 0,1,2 -> bytes
const EA_CYC = [0, 0, 4, 4, 6, 8, 10, 0];
const EA7_CYC = [8, 12, 8, 10, 4];

class M68K {
  constructor(bus) {
    this.bus = bus;
    this.d = new Uint32Array(8);
    this.a = new Uint32Array(8);
    this.pc = 0; this.ppc = 0;
    this.s = 1; this.t = 0; this.imask = 7;
    this.X = 0; this.N = 0; this.Z = 0; this.V = 0; this.C = 0;
    this.ssp = 0; this.usp = 0; this.vbr = 0; this.sfc = 0; this.dfc = 0;
    this.cycles = 0; this.irqLevel = 0; this.stopped = false; this.halted = false;
    this.oddAccess = false;
    this.ops = new Array(65536);
    this.build();
  }
  // ---- bus helpers
  r8(a) { return this.bus.r8(a & 0xffffff); }
  r16(a) { if (a & 1) this.oddAccess = true; return this.bus.r16(a & 0xfffffe); }
  r32(a) { if (a & 1) this.oddAccess = true; a &= 0xfffffe; return ((this.bus.r16(a) << 16) | this.bus.r16((a + 2) & 0xffffff)) >>> 0; }
  w8(a, v) { this.bus.w8(a & 0xffffff, v & 0xff); }
  w16(a, v) { if (a & 1) this.oddAccess = true; this.bus.w16(a & 0xfffffe, v & 0xffff); }
  w32(a, v) { if (a & 1) this.oddAccess = true; a &= 0xfffffe; this.bus.w16(a, (v >>> 16) & 0xffff); this.bus.w16((a + 2) & 0xffffff, v & 0xffff); }
  rm(a, sz) { return sz === 1 ? this.r8(a) : sz === 2 ? this.r16(a) : this.r32(a); }
  wm(a, sz, v) { if (sz === 1) this.w8(a, v); else if (sz === 2) this.w16(a, v); else this.w32(a, v); }
  fetch16() { const v = this.bus.r16(this.pc & 0xfffffe); this.pc = (this.pc + 2) >>> 0; return v; }
  fetchS16() { return (this.fetch16() << 16) >> 16; }
  fetch32() { const h = this.fetch16(); return ((h << 16) | this.fetch16()) >>> 0; }
  push16(v) { this.a[7] -= 2; this.w16(this.a[7], v); }
  push32(v) { this.a[7] -= 4; this.w32(this.a[7], v); }
  pop16() { const v = this.r16(this.a[7]); this.a[7] += 2; return v; }
  pop32() { const v = this.r32(this.a[7]); this.a[7] += 4; return v; }

  // ---- status register
  getCCR() { return (this.X << 4) | (this.N << 3) | (this.Z << 2) | (this.V << 1) | this.C; }
  setCCR(v) { this.X = (v >> 4) & 1; this.N = (v >> 3) & 1; this.Z = (v >> 2) & 1; this.V = (v >> 1) & 1; this.C = v & 1; }
  getSR() { return (this.t << 15) | (this.s << 13) | (this.imask << 8) | this.getCCR(); }
  setSR(v) {
    const ns = (v >> 13) & 1;
    if (ns !== this.s) {
      if (this.s) { this.ssp = this.a[7]; this.a[7] = this.usp; }
      else { this.usp = this.a[7]; this.a[7] = this.ssp; }
      this.s = ns;
    }
    this.t = (v >> 15) & 1; this.imask = (v >> 8) & 7; this.setCCR(v & 0x1f);
  }
  reset() {
    this.s = 1; this.t = 0; this.imask = 7; this.vbr = 0; this.stopped = false; this.halted = false;
    this.a[7] = this.r32(0); this.ssp = this.a[7]; this.pc = this.r32(4);
    this.cycles += 132;
  }
  exception(vec, pcval) {
    const sr = this.getSR();
    if (!this.s) { this.usp = this.a[7]; this.a[7] = this.ssp; this.s = 1; }
    this.t = 0;
    this.push16((vec << 2) & 0xfff);        // 68010 format 0 frame
    this.push32(pcval >>> 0);
    this.push16(sr);
    this.pc = this.r32((this.vbr + (vec << 2)) >>> 0);
    this.cycles += 34;
  }
  checkIRQ() {
    const l = this.irqLevel;
    if (l > this.imask || l === 7 && this.nmiEdge) {
      this.nmiEdge = false;
      this.stopped = false;
      const vec = this.bus.ack ? this.bus.ack(l) : 24 + l;
      this.exception(vec, this.pc);
      this.imask = l;
      this.cycles += 10;
      return true;
    }
    return false;
  }
  setIRQ(l) { if (l === 7 && this.irqLevel !== 7) this.nmiEdge = true; this.irqLevel = l; }
  run(n) {
    const end = this.cycles + n;
    while (this.cycles < end) {
      if (this.irqLevel > this.imask) this.checkIRQ();
      if (this.stopped || this.halted) { this.cycles = end; break; }
      this.ppc = this.pc;
      const op = this.fetch16();
      this.ops[op].call(this, op);
    }
  }
  step() { if (this.irqLevel > this.imask) this.checkIRQ(); if (this.stopped) { this.cycles += 4; return; } this.ppc = this.pc; const op = this.fetch16(); this.ops[op].call(this, op); }

  // ---- effective addresses
  indexed(base) {
    const ext = this.fetch16();
    const r = (ext >> 12) & 7;
    let idx = (ext & 0x8000) ? this.a[r] : this.d[r];
    idx = (ext & 0x800) ? (idx | 0) : ((idx << 16) >> 16);
    return (base + idx + ((ext << 24) >> 24)) >>> 0;
  }
  ea(mode, reg, sz) {
    switch (mode) {
      case 2: this.cycles += 4; return this.a[reg];
      case 3: { this.cycles += 4; const ad = this.a[reg]; this.a[reg] += (reg === 7 && sz === 1) ? 2 : sz; return ad; }
      case 4: { this.cycles += 6; this.a[reg] -= (reg === 7 && sz === 1) ? 2 : sz; return this.a[reg]; }
      case 5: this.cycles += 8; return (this.a[reg] + this.fetchS16()) >>> 0;
      case 6: this.cycles += 10; return this.indexed(this.a[reg]);
      case 7:
        switch (reg) {
          case 0: this.cycles += 8; return this.fetchS16() >>> 0;
          case 1: this.cycles += 12; return this.fetch32();
          case 2: { this.cycles += 8; const b = this.pc; return (b + this.fetchS16()) >>> 0; }
          case 3: { this.cycles += 10; const b = this.pc; return this.indexed(b); }
        }
    }
    return this.illegal();
  }
  // control addressing (no side effects on An), used by LEA/PEA/JMP/JSR/MOVEM
  rd(mode, reg, sz) {
    if (mode === 0) return sz === 4 ? this.d[reg] : this.d[reg] & MASK[sz];
    if (mode === 1) return sz === 4 ? this.a[reg] : this.a[reg] & MASK[sz];
    if (mode === 7 && reg === 4) {
      this.cycles += sz === 4 ? 8 : 4;
      if (sz === 1) return this.fetch16() & 0xff;
      if (sz === 2) return this.fetch16();
      return this.fetch32();
    }
    return this.rm(this.ea(mode, reg, sz), sz);
  }
  setD(r, sz, v) {
    if (sz === 4) this.d[r] = v;
    else if (sz === 2) this.d[r] = (this.d[r] & 0xffff0000) | (v & 0xffff);
    else this.d[r] = (this.d[r] & 0xffffff00) | (v & 0xff);
  }
  wr(mode, reg, sz, v) {
    if (mode === 0) this.setD(reg, sz, v);
    else if (mode === 1) this.a[reg] = v;
    else this.wm(this.ea(mode, reg, sz), sz, v);
  }
  // read-modify-write: returns location
  loc(mode, reg, sz) { if (mode === 0) return -1 - reg; return this.ea(mode, reg, sz); }
  lget(l, sz) { return l < 0 ? (sz === 4 ? this.d[-1 - l] : this.d[-1 - l] & MASK[sz]) : this.rm(l, sz); }
  lset(l, sz, v) { if (l < 0) this.setD(-1 - l, sz, v); else this.wm(l, sz, v); }

  // ---- flag helpers
  nz(v, sz) { this.N = (v & MSB[sz]) ? 1 : 0; this.Z = ((sz === 4 ? v >>> 0 : v & MASK[sz]) === 0) ? 1 : 0; }
  logic(v, sz) { this.nz(v, sz); this.V = 0; this.C = 0; }
  add(s, d, sz, x) {
    let r;
    if (sz === 4) { r = (s >>> 0) + (d >>> 0) + x; this.C = r > 0xffffffff ? 1 : 0; r = r >>> 0; }
    else { r = (s & MASK[sz]) + (d & MASK[sz]) + x; this.C = r > MASK[sz] ? 1 : 0; r &= MASK[sz]; }
    this.V = ((s ^ r) & (d ^ r) & MSB[sz]) ? 1 : 0;
    this.N = (r & MSB[sz]) ? 1 : 0;
    this.X = this.C;
    return r;
  }
  sub(s, d, sz, x) {
    let r;
    if (sz === 4) { r = (d >>> 0) - (s >>> 0) - x; this.C = r < 0 ? 1 : 0; r = r >>> 0; }
    else { r = (d & MASK[sz]) - (s & MASK[sz]) - x; this.C = r < 0 ? 1 : 0; r &= MASK[sz]; }
    this.V = ((s ^ d) & (r ^ d) & MSB[sz]) ? 1 : 0;
    this.N = (r & MSB[sz]) ? 1 : 0;
    this.X = this.C;
    return r;
  }
  cmp(s, d, sz) { const x = this.X; const r = this.sub(s, d, sz, 0); this.Z = r === 0 ? 1 : 0; this.X = x; }
  cond(c) {
    switch (c) {
      case 0: return true; case 1: return false;
      case 2: return !this.C && !this.Z; case 3: return !!(this.C || this.Z);
      case 4: return !this.C; case 5: return !!this.C;
      case 6: return !this.Z; case 7: return !!this.Z;
      case 8: return !this.V; case 9: return !!this.V;
      case 10: return !this.N; case 11: return !!this.N;
      case 12: return this.N === this.V; case 13: return this.N !== this.V;
      case 14: return !this.Z && this.N === this.V; case 15: return !!this.Z || this.N !== this.V;
    }
  }
  illegal() { this.pc = this.ppc; this.exception(4, this.ppc); return 0; }
  priv() { if (!this.s) { this.exception(8, this.ppc); return false; } return true; }

  // ---- opcode table
  build() {
    const T = this.ops;
    for (let op = 0; op < 65536; op++) T[op] = this.decode(op);
  }
  decode(op) {
    const I = M68K.prototype;
    const h = this.decode0(op);
    return h || I.illegal;
  }
  decode0(op) {
    const line = op >> 12, mode = (op >> 3) & 7, reg = op & 7, rx = (op >> 9) & 7, opm = (op >> 6) & 7, szf = (op >> 6) & 3;
    const I = M68K.prototype;
    const e = mode < 7 ? mode : 7 + reg;           // 0..14 (12+ invalid)
    // EA categories: bit per ea index
    const ALL = 0xfff, DATA = 0xffd, DALT = 0x1fd, MALT = 0x1fc, ALT = 0x1ff, CTRL = 0x7e4, CALT = 0x1e4, MEM = 0xffc;
    const ok = (cat) => e < 12 && ((cat >> e) & 1) === 1;
    const V = (f, cat) => ok(cat) ? f : null;
    switch (line) {
      case 0:
        if (op === 0x003c) return I.oriccr; if (op === 0x007c) return I.orisr;
        if (op === 0x023c) return I.andiccr; if (op === 0x027c) return I.andisr;
        if (op === 0x0a3c) return I.eoriccr; if (op === 0x0a7c) return I.eorisr;
        if (op & 0x100) return mode === 1 ? I.movep : V(I.bitdyn, ((op >> 6) & 3) ? DALT : DATA);
        if ((op & 0xff00) === 0x0800) return V(I.bitimm, ((op >> 6) & 3) ? DALT : (DATA & ~0x800));
        if (szf === 3) return I.illegal;
        switch (op & 0xff00) {
          case 0x0000: return V(I.ori, DALT); case 0x0200: return V(I.andi, DALT); case 0x0400: return V(I.subi, DALT);
          case 0x0600: return V(I.addi, DALT); case 0x0a00: return V(I.eori, DALT); case 0x0c00: return V(I.cmpi, DALT); case 0x0e00: return V(I.moves, MALT);
        }
        return I.illegal;
      case 1: case 2: case 3:
        if (!ok(line === 1 ? DATA : ALL)) return null;
        if (opm === 1) return line === 1 ? null : I.movea;
        { const de = opm < 7 ? opm : 7 + rx; if (de >= 9 || de === 1) return null; }
        return I.move;
      case 4:
        if ((op & 0xf1c0) === 0x41c0) return V(I.lea, CTRL);
        if ((op & 0xf1c0) === 0x4180) return V(I.chk, DATA);
        if ((op & 0xffc0) === 0x40c0) return V(I.movefromsr, DALT);
        if ((op & 0xffc0) === 0x42c0) return V(I.movefromccr, DALT);
        if ((op & 0xffc0) === 0x44c0) return V(I.movetoccr, DATA);
        if ((op & 0xffc0) === 0x46c0) return V(I.movetosr, DATA);
        if ((op & 0xff00) === 0x4000) return V(I.negx, DALT);
        if ((op & 0xff00) === 0x4200) return V(I.clr, DALT);
        if ((op & 0xff00) === 0x4400) return V(I.neg, DALT);
        if ((op & 0xff00) === 0x4600) return V(I.not, DALT);
        if ((op & 0xffc0) === 0x4800) return V(I.nbcd, DALT);
        if ((op & 0xfff8) === 0x4840) return I.swap;
        if ((op & 0xffc0) === 0x4840) return V(I.pea, CTRL);
        if ((op & 0xfff8) === 0x4880) return I.extw;
        if ((op & 0xfff8) === 0x48c0) return I.extl;
        if ((op & 0xff80) === 0x4880) return V(I.movemr2m, CALT | 0x10);
        if (op === 0x4afc) return I.illegal;
        if ((op & 0xffc0) === 0x4ac0) return V(I.tas, DALT);
        if ((op & 0xff00) === 0x4a00) return V(I.tst, DALT);
        if ((op & 0xff80) === 0x4c80) return V(I.movemm2r, CTRL | 0x8);
        if ((op & 0xfff0) === 0x4e40) return I.trap;
        if ((op & 0xfff8) === 0x4e50) return I.link;
        if ((op & 0xfff8) === 0x4e58) return I.unlk;
        if ((op & 0xfff8) === 0x4e60) return I.tousp;
        if ((op & 0xfff8) === 0x4e68) return I.fromusp;
        switch (op) {
          case 0x4e70: return I.resetop; case 0x4e71: return I.nop; case 0x4e72: return I.stop;
          case 0x4e73: return I.rte; case 0x4e74: return I.rtd; case 0x4e75: return I.rts;
          case 0x4e76: return I.trapv; case 0x4e77: return I.rtr; case 0x4e7a: case 0x4e7b: return I.movec;
        }
        if ((op & 0xffc0) === 0x4e80) return V(I.jsr, CTRL);
        if ((op & 0xffc0) === 0x4ec0) return V(I.jmp, CTRL);
        return I.illegal;
      case 5:
        if (szf === 3) return mode === 1 ? I.dbcc : V(I.scc, DALT);
        if (szf === 0 && mode === 1) return null;
        return V((op & 0x100) ? I.subq : I.addq, ALT);
      case 6: return I.bcc;
      case 7: return (op & 0x100) ? I.illegal : I.moveq;
      case 8:
        if ((op & 0x1c0) === 0xc0) return V(I.divu, DATA);
        if ((op & 0x1c0) === 0x1c0) return V(I.divs, DATA);
        if ((op & 0x1f0) === 0x100) return I.sbcd;
        return V(I.or, (op & 0x100) ? MALT : DATA);
      case 9: case 13:
        if ((op & 0xc0) === 0xc0) return V(line === 9 ? I.suba : I.adda, ALL);
        if ((op & 0x130) === 0x100) return line === 9 ? I.subx : I.addx;
        if (!(op & 0x100) && szf === 0 && mode === 1) return null;
        return V(line === 9 ? I.subop : I.addop, (op & 0x100) ? MALT : ALL);
      case 10: return I.linea;
      case 11:
        if ((op & 0xc0) === 0xc0) return V(I.cmpa, ALL);
        if (op & 0x100) return mode === 1 ? I.cmpm : V(I.eor, DALT);
        if (szf === 0 && mode === 1) return null;
        return V(I.cmpop, ALL);
      case 12:
        if ((op & 0x1c0) === 0xc0) return V(I.mulu, DATA);
        if ((op & 0x1c0) === 0x1c0) return V(I.muls, DATA);
        if ((op & 0x1f0) === 0x100) return I.abcd;
        if ((op & 0x1f8) === 0x140 || (op & 0x1f8) === 0x148 || (op & 0x1f8) === 0x188) return I.exg;
        return V(I.and, (op & 0x100) ? MALT : DATA);
      case 14:
        if ((op & 0xc0) === 0xc0) return (op & 0x800) ? null : V(I.shiftmem, MALT);
        return I.shiftreg;
      case 15: return I.linef;
    }
    return I.illegal;
  }
}
const P = M68K.prototype;
// ---------------- line 0
P.immop = function (op, kind) {
  const sz = SZ[(op >> 6) & 3], mode = (op >> 3) & 7, reg = op & 7;
  const src = sz === 4 ? this.fetch32() : (sz === 2 ? this.fetch16() : this.fetch16() & 0xff);
  if (mode === 1) return this.illegal();
  this.cycles += sz === 4 ? 16 : 8;
  if (kind === 5) { const d = this.rd(mode, reg, sz); this.cmp(src, d, sz); return; }
  const l = this.loc(mode, reg, sz); const d = this.lget(l, sz); let r;
  switch (kind) {
    case 0: r = (d | src) >>> 0; this.logic(r, sz); break;
    case 1: r = (d & src) >>> 0; this.logic(r, sz); break;
    case 2: r = this.sub(src, d, sz, 0); this.Z = r === 0 ? 1 : 0; break;
    case 3: r = this.add(src, d, sz, 0); this.Z = r === 0 ? 1 : 0; break;
    case 4: r = (d ^ src) >>> 0; this.logic(r, sz); break;
  }
  this.lset(l, sz, r);
};
P.ori = function (op) { this.immop(op, 0); };
P.andi = function (op) { this.immop(op, 1); };
P.subi = function (op) { this.immop(op, 2); };
P.addi = function (op) { this.immop(op, 3); };
P.eori = function (op) { this.immop(op, 4); };
P.cmpi = function (op) { this.immop(op, 5); };
P.oriccr = function () { this.setCCR(this.getCCR() | (this.fetch16() & 0x1f)); this.cycles += 20; };
P.andiccr = function () { this.setCCR(this.getCCR() & this.fetch16() & 0x1f); this.cycles += 20; };
P.eoriccr = function () { this.setCCR((this.getCCR() ^ this.fetch16()) & 0x1f); this.cycles += 20; };
P.orisr = function () { const v = this.fetch16(); if (!this.priv()) return; this.setSR(this.getSR() | v); this.cycles += 20; };
P.andisr = function () { const v = this.fetch16(); if (!this.priv()) return; this.setSR(this.getSR() & v); this.cycles += 20; };
P.eorisr = function () { const v = this.fetch16(); if (!this.priv()) return; this.setSR(this.getSR() ^ v); this.cycles += 20; };
P.bitop = function (op, bit, kind) {
  const mode = (op >> 3) & 7, reg = op & 7;
  if (mode === 0) {
    bit &= 31; const m = (1 << bit) >>> 0; const v = this.d[reg];
    this.Z = (v & m) ? 0 : 1;
    if (kind === 1) this.d[reg] = v ^ m; else if (kind === 2) this.d[reg] = v & ~m; else if (kind === 3) this.d[reg] = v | m;
    this.cycles += kind === 0 ? 6 : 8;
    return;
  }
  bit &= 7; const m = 1 << bit;
  if (kind === 0) { const v = this.rd(mode, reg, 1); this.Z = (v & m) ? 0 : 1; this.cycles += 4; return; }
  const a = this.ea(mode, reg, 1); const v = this.r8(a);
  this.Z = (v & m) ? 0 : 1;
  this.w8(a, kind === 1 ? v ^ m : kind === 2 ? v & ~m : v | m);
  this.cycles += 8;
};
P.bitdyn = function (op) { this.bitop(op, this.d[(op >> 9) & 7], (op >> 6) & 3); };
P.bitimm = function (op) { const b = this.fetch16() & 0xff; this.bitop(op, b, (op >> 6) & 3); this.cycles += 4; };
P.movep = function (op) {
  const dr = (op >> 9) & 7, ar = op & 7, opm = (op >> 6) & 7;
  const a = (this.a[ar] + this.fetchS16()) >>> 0;
  switch (opm) {
    case 4: this.setD(dr, 2, (this.r8(a) << 8) | this.r8(a + 2)); this.cycles += 16; break;
    case 5: this.d[dr] = ((this.r8(a) << 24) | (this.r8(a + 2) << 16) | (this.r8(a + 4) << 8) | this.r8(a + 6)) >>> 0; this.cycles += 24; break;
    case 6: { const v = this.d[dr]; this.w8(a, v >> 8); this.w8(a + 2, v); this.cycles += 16; break; }
    case 7: { const v = this.d[dr]; this.w8(a, v >>> 24); this.w8(a + 2, v >>> 16); this.w8(a + 4, v >>> 8); this.w8(a + 6, v); this.cycles += 24; break; }
  }
};
P.moves = function (op) {
  const sz = SZ[(op >> 6) & 3]; const ext = this.fetch16();
  if (!this.priv()) return;
  const mode = (op >> 3) & 7, reg = op & 7, r = (ext >> 12) & 7;
  const a = this.ea(mode, reg, sz);
  if (ext & 0x800) { const v = (ext & 0x8000) ? this.a[r] : this.d[r]; this.wm(a, sz, v); }
  else { const v = this.rm(a, sz); if (ext & 0x8000) this.a[r] = sz === 1 ? (v << 24) >> 24 : sz === 2 ? (v << 16) >> 16 : v; else this.setD(r, sz, v); }
  this.cycles += 18;
};
// ---------------- MOVE
P.move = function (op) {
  const line = op >> 12; const sz = line === 1 ? 1 : line === 3 ? 2 : 4;
  const v = this.rd((op >> 3) & 7, op & 7, sz);
  this.logic(v, sz);
  const dm = (op >> 6) & 7, dr = (op >> 9) & 7;
  if (dm === 7 && dr > 1) return this.illegal();
  this.wr(dm, dr, sz, v);
  this.cycles += 4;
};
P.movea = function (op) {
  const sz = (op >> 12) === 3 ? 2 : 4;
  let v = this.rd((op >> 3) & 7, op & 7, sz);
  if (sz === 2) v = (v << 16) >> 16;
  this.a[(op >> 9) & 7] = v; this.cycles += 4;
};
P.moveq = function (op) { const v = (op << 24) >> 24; this.d[(op >> 9) & 7] = v; this.logic(v, 4); this.cycles += 4; };
// ---------------- line 4
P.lea = function (op) { this.a[(op >> 9) & 7] = this.ea((op >> 3) & 7, op & 7, 4); this.cycles += 0; };
P.pea = function (op) { const a = this.ea((op >> 3) & 7, op & 7, 4); this.push32(a); this.cycles += 8; };
P.chk = function (op) {
  const src = (this.rd((op >> 3) & 7, op & 7, 2) << 16) >> 16;
  const v = (this.d[(op >> 9) & 7] << 16) >> 16;
  this.Z = v === 0 ? 1 : 0; this.V = 0; this.C = 0;
  this.cycles += 10;
  if (v < 0) { this.N = 1; this.exception(6, this.pc); }
  else if (v > src) { this.N = 0; this.exception(6, this.pc); }
};
P.movefromsr = function (op) { if (!this.priv()) return; this.wr((op >> 3) & 7, op & 7, 2, this.getSR()); this.cycles += 6; };
P.movefromccr = function (op) { this.wr((op >> 3) & 7, op & 7, 2, this.getCCR()); this.cycles += 6; };
P.movetoccr = function (op) { this.setCCR(this.rd((op >> 3) & 7, op & 7, 2) & 0x1f); this.cycles += 12; };
P.movetosr = function (op) { if (!this.priv()) return; this.setSR(this.rd((op >> 3) & 7, op & 7, 2)); this.cycles += 12; };
P.negx = function (op) {
  const sz = SZ[(op >> 6) & 3]; const l = this.loc((op >> 3) & 7, op & 7, sz); const d = this.lget(l, sz);
  const r = this.sub(d, 0, sz, this.X); if (r !== 0) this.Z = 0; this.lset(l, sz, r); this.cycles += sz === 4 ? 6 : 4;
};
P.clr = function (op) { const sz = SZ[(op >> 6) & 3]; this.wr((op >> 3) & 7, op & 7, sz, 0); this.N = 0; this.Z = 1; this.V = 0; this.C = 0; this.cycles += sz === 4 ? 6 : 4; };
P.neg = function (op) {
  const sz = SZ[(op >> 6) & 3]; const l = this.loc((op >> 3) & 7, op & 7, sz); const d = this.lget(l, sz);
  const r = this.sub(d, 0, sz, 0); this.Z = r === 0 ? 1 : 0; this.lset(l, sz, r); this.cycles += sz === 4 ? 6 : 4;
};
P.not = function (op) {
  const sz = SZ[(op >> 6) & 3]; const l = this.loc((op >> 3) & 7, op & 7, sz); const d = this.lget(l, sz);
  const r = sz === 4 ? (~d) >>> 0 : (~d) & MASK[sz]; this.logic(r, sz); this.lset(l, sz, r); this.cycles += sz === 4 ? 6 : 4;
};
P.nbcd = function (op) {
  const l = this.loc((op >> 3) & 7, op & 7, 1); const dst = this.lget(l, 1);
  let res = (0x9a - dst - this.X) & 0xff;
  if (res !== 0x9a) {
    let v = ~res;
    if ((res & 0x0f) === 0xa) res = (res & 0xf0) + 0x10;
    res &= 0xff; v &= res; this.V = (v & 0x80) ? 1 : 0;
    this.lset(l, 1, res);
    if (res) this.Z = 0; this.C = 1; this.X = 1;
  } else { this.V = 0; this.C = 0; this.X = 0; }
  this.N = (res & 0x80) ? 1 : 0;
  this.cycles += 6;
};
P.swap = function (op) { const r = op & 7; const v = ((this.d[r] >>> 16) | (this.d[r] << 16)) >>> 0; this.d[r] = v; this.logic(v, 4); this.cycles += 4; };
P.extw = function (op) { const r = op & 7; const v = ((this.d[r] << 24) >> 24) & 0xffff; this.setD(r, 2, v); this.logic(v, 2); this.cycles += 4; };
P.extl = function (op) { const r = op & 7; const v = (this.d[r] << 16) >> 16; this.d[r] = v; this.logic(v, 4); this.cycles += 4; };
P.movemr2m = function (op) {
  const sz = (op & 0x40) ? 4 : 2; const mask = this.fetch16(); const mode = (op >> 3) & 7, reg = op & 7;
  if (mode === 4) {
    let a = this.a[reg];
    for (let i = 0; i < 16; i++) if (mask & (1 << i)) {
      const r = 15 - i; const v = r < 8 ? this.d[r] : this.a[r - 8];
      a = (a - sz) >>> 0; this.wm(a, sz, v); this.cycles += sz * 2;
    }
    this.a[reg] = a; this.cycles += 8; return;
  }
  let a = this.ea(mode, reg, sz);
  for (let i = 0; i < 16; i++) if (mask & (1 << i)) {
    const v = i < 8 ? this.d[i] : this.a[i - 8]; this.wm(a, sz, v); a = (a + sz) >>> 0; this.cycles += sz * 2;
  }
  this.cycles += 4;
};
P.movemm2r = function (op) {
  const sz = (op & 0x40) ? 4 : 2; const mask = this.fetch16(); const mode = (op >> 3) & 7, reg = op & 7;
  let a = mode === 3 ? this.a[reg] : this.ea(mode, reg, sz);
  for (let i = 0; i < 16; i++) if (mask & (1 << i)) {
    let v = this.rm(a, sz); if (sz === 2) v = (v << 16) >> 16;
    if (i < 8) this.d[i] = v; else this.a[i - 8] = v;
    a = (a + sz) >>> 0; this.cycles += sz * 2;
  }
  if (mode === 3) this.a[reg] = a;
  this.cycles += 12;
};
P.tas = function (op) { const l = this.loc((op >> 3) & 7, op & 7, 1); const v = this.lget(l, 1); this.logic(v, 1); this.lset(l, 1, v | 0x80); this.cycles += 10; };
P.tst = function (op) { const sz = SZ[(op >> 6) & 3]; const v = this.rd((op >> 3) & 7, op & 7, sz); this.logic(v, sz); this.cycles += 4; };
P.trap = function (op) { this.exception(32 + (op & 15), this.pc); };
P.link = function (op) { const r = op & 7; const disp = this.fetchS16(); this.push32(r === 7 ? this.a[7] - 4 : this.a[r]); if (r !== 7) this.a[r] = this.a[7]; else this.a[7] = this.a[7]; this.a[7] = (this.a[7] + disp) >>> 0; this.cycles += 16; };
P.unlk = function (op) { const r = op & 7; this.a[7] = this.a[r]; this.a[r] = this.pop32(); this.cycles += 12; };
P.tousp = function (op) { if (!this.priv()) return; this.usp = this.a[op & 7]; this.cycles += 4; };
P.fromusp = function (op) { if (!this.priv()) return; this.a[op & 7] = this.usp; this.cycles += 4; };
P.resetop = function () { if (!this.priv()) return; if (this.bus.resetOut) this.bus.resetOut(); this.cycles += 132; };
P.nop = function () { this.cycles += 4; };
P.stop = function () { const v = this.fetch16(); if (!this.priv()) return; this.setSR(v); this.stopped = true; this.cycles += 4; };
P.rte = function () {
  if (!this.priv()) return;
  const fmt = this.r16((this.a[7] + 6) >>> 0) >> 12;
  if (fmt !== 0) { this.exception(14, this.ppc); return; }
  const sr = this.pop16(); const pc = this.pop32(); this.a[7] += 2;
  this.pc = pc; this.setSR(sr); this.cycles += 24;
};
P.rtd = function () { const disp = this.fetchS16(); this.pc = this.pop32(); this.a[7] = (this.a[7] + disp) >>> 0; this.cycles += 16; };
P.rts = function () { this.pc = this.pop32(); this.cycles += 16; };
P.trapv = function () { this.cycles += 4; if (this.V) this.exception(7, this.pc); };
P.rtr = function () { this.setCCR(this.pop16() & 0x1f); this.pc = this.pop32(); this.cycles += 20; };
P.movec = function (op) {
  const ext = this.fetch16(); if (!this.priv()) return;
  const r = (ext >> 12) & 7, isA = ext & 0x8000, cr = ext & 0xfff;
  if (op & 1) {
    const v = isA ? this.a[r] : this.d[r];
    switch (cr) { case 0: this.sfc = v & 7; break; case 1: this.dfc = v & 7; break; case 0x800: this.usp = v; break; case 0x801: this.vbr = v; break; default: return this.illegal(); }
  } else {
    let v;
    switch (cr) { case 0: v = this.sfc; break; case 1: v = this.dfc; break; case 0x800: v = this.usp; break; case 0x801: v = this.vbr; break; default: return this.illegal(); }
    if (isA) this.a[r] = v; else this.d[r] = v;
  }
  this.cycles += 12;
};
P.jsr = function (op) { const a = this.ea((op >> 3) & 7, op & 7, 4); this.push32(this.pc); this.pc = a; this.cycles += 12; };
P.jmp = function (op) { this.pc = this.ea((op >> 3) & 7, op & 7, 4); this.cycles += 4; };
// ---------------- line 5/6
P.addq = function (op) {
  const sz = SZ[(op >> 6) & 3], mode = (op >> 3) & 7, reg = op & 7; const q = ((op >> 9) & 7) || 8;
  if (mode === 1) { this.a[reg] = (this.a[reg] + q) >>> 0; this.cycles += 8; return; }
  const l = this.loc(mode, reg, sz); const r = this.add(q, this.lget(l, sz), sz, 0); this.Z = r === 0 ? 1 : 0; this.lset(l, sz, r); this.cycles += sz === 4 ? 8 : 4;
};
P.subq = function (op) {
  const sz = SZ[(op >> 6) & 3], mode = (op >> 3) & 7, reg = op & 7; const q = ((op >> 9) & 7) || 8;
  if (mode === 1) { this.a[reg] = (this.a[reg] - q) >>> 0; this.cycles += 8; return; }
  const l = this.loc(mode, reg, sz); const r = this.sub(q, this.lget(l, sz), sz, 0); this.Z = r === 0 ? 1 : 0; this.lset(l, sz, r); this.cycles += sz === 4 ? 8 : 4;
};
P.scc = function (op) { const v = this.cond((op >> 8) & 15) ? 0xff : 0; this.wr((op >> 3) & 7, op & 7, 1, v); this.cycles += 4 + (v ? 2 : 0); };
P.dbcc = function (op) {
  const r = op & 7; const base = this.pc; const disp = this.fetchS16();
  if (!this.cond((op >> 8) & 15)) {
    const w = (this.d[r] - 1) & 0xffff; this.setD(r, 2, w);
    if (w !== 0xffff) { this.pc = (base + disp) >>> 0; this.cycles += 10; return; }
    this.cycles += 14; return;
  }
  this.cycles += 12;
};
P.bcc = function (op) {
  const c = (op >> 8) & 15; const base = this.pc; let disp = (op << 24) >> 24;
  if (disp === 0) disp = this.fetchS16();
  if (c === 1) { this.push32(this.pc); this.pc = (base + disp) >>> 0; this.cycles += 18; return; }
  if (this.cond(c)) { this.pc = (base + disp) >>> 0; this.cycles += 10; } else this.cycles += 8;
};
// ---------------- arithmetic / logic lines
P.or = function (op) { this.logop(op, 0); };
P.and = function (op) { this.logop(op, 1); };
P.eor = function (op) { this.logop(op, 2); };
P.logop = function (op, kind) {
  const sz = SZ[(op >> 6) & 3], mode = (op >> 3) & 7, reg = op & 7, dr = (op >> 9) & 7;
  if (op & 0x100) {
    const l = this.loc(mode, reg, sz); const d = this.lget(l, sz); const s = this.d[dr];
    const r = (kind === 0 ? d | s : kind === 1 ? d & s : d ^ s) >>> 0;
    this.logic(r, sz); this.lset(l, sz, r); this.cycles += sz === 4 ? 12 : 8;
  } else {
    const s = this.rd(mode, reg, sz); const d = this.d[dr];
    const r = (kind === 0 ? d | s : d & s) >>> 0;
    this.logic(r, sz); this.setD(dr, sz, r); this.cycles += sz === 4 ? 6 : 4;
  }
};
P.arith = function (op, isSub) {
  const sz = SZ[(op >> 6) & 3], mode = (op >> 3) & 7, reg = op & 7, dr = (op >> 9) & 7;
  if (op & 0x100) {
    const l = this.loc(mode, reg, sz); const d = this.lget(l, sz); const s = this.d[dr];
    const r = isSub ? this.sub(s, d, sz, 0) : this.add(s, d, sz, 0); this.Z = r === 0 ? 1 : 0;
    this.lset(l, sz, r); this.cycles += sz === 4 ? 12 : 8;
  } else {
    if (mode === 1 && sz === 1) return this.illegal();
    const s = this.rd(mode, reg, sz); const d = this.d[dr];
    const r = isSub ? this.sub(s, d, sz, 0) : this.add(s, d, sz, 0); this.Z = r === 0 ? 1 : 0;
    this.setD(dr, sz, r); this.cycles += sz === 4 ? 6 : 4;
  }
};
P.addop = function (op) { this.arith(op, false); };
P.subop = function (op) { this.arith(op, true); };
P.adda = function (op) { const sz = (op & 0x100) ? 4 : 2; let s = this.rd((op >> 3) & 7, op & 7, sz); if (sz === 2) s = (s << 16) >> 16; const r = (op >> 9) & 7; this.a[r] = (this.a[r] + s) >>> 0; this.cycles += 8; };
P.suba = function (op) { const sz = (op & 0x100) ? 4 : 2; let s = this.rd((op >> 3) & 7, op & 7, sz); if (sz === 2) s = (s << 16) >> 16; const r = (op >> 9) & 7; this.a[r] = (this.a[r] - s) >>> 0; this.cycles += 8; };
P.cmpa = function (op) { const sz = (op & 0x100) ? 4 : 2; let s = this.rd((op >> 3) & 7, op & 7, sz); if (sz === 2) s = (s << 16) >> 16; this.cmp(s >>> 0, this.a[(op >> 9) & 7], 4); this.cycles += 6; };
P.cmpop = function (op) { const sz = SZ[(op >> 6) & 3]; const s = this.rd((op >> 3) & 7, op & 7, sz); this.cmp(s, this.d[(op >> 9) & 7], sz); this.cycles += sz === 4 ? 6 : 4; };
P.cmpm = function (op) {
  const sz = SZ[(op >> 6) & 3]; const s = this.rm(this.ea(3, op & 7, sz), sz); const d = this.rm(this.ea(3, (op >> 9) & 7, sz), sz);
  this.cmp(s, d, sz); this.cycles += 4;
};
P.xop = function (op, isSub) {
  const sz = SZ[(op >> 6) & 3], ry = op & 7, rx = (op >> 9) & 7;
  if (op & 8) {
    const s = this.rm(this.ea(4, ry, sz), sz); const a = this.ea(4, rx, sz); const d = this.rm(a, sz);
    const z = this.Z; const r = isSub ? this.sub(s, d, sz, this.X) : this.add(s, d, sz, this.X); this.Z = r === 0 ? z : 0;
    this.wm(a, sz, r); this.cycles += 10;
  } else {
    const s = this.d[ry], d = this.d[rx];
    const z = this.Z; const r = isSub ? this.sub(s, d, sz, this.X) : this.add(s, d, sz, this.X); this.Z = r === 0 ? z : 0;
    this.setD(rx, sz, r); this.cycles += sz === 4 ? 8 : 4;
  }
};
P.addx = function (op) { this.xop(op, false); };
P.subx = function (op) { this.xop(op, true); };
P.bcdop = function (op, isSub) {
  const ry = op & 7, rx = (op >> 9) & 7; let s, d, a = -1;
  if (op & 8) { s = this.rm(this.ea(4, ry, 1), 1); a = this.ea(4, rx, 1); d = this.r8(a); }
  else { s = this.d[ry] & 0xff; d = this.d[rx] & 0xff; }
  let res;
  if (!isSub) {
    res = (s & 0x0f) + (d & 0x0f) + this.X;
    let v = ~res;
    if (res > 9) res += 6;
    res += (s & 0xf0) + (d & 0xf0);
    this.C = this.X = res > 0x99 ? 1 : 0;
    if (this.C) res -= 0xa0;
    v &= res; this.V = (v & 0x80) ? 1 : 0;
  } else {
    res = ((d & 0x0f) - (s & 0x0f) - this.X) >>> 0;
    let v = ~res;
    if (res > 9) res = (res - 6) >>> 0;
    res = (res + (d & 0xf0) - (s & 0xf0)) >>> 0;
    if (res > 0x99) { res = (res + 0xa0) >>> 0; this.X = this.C = 1; this.Nb = 1; } else { this.X = this.C = 0; this.Nb = 0; }
    v &= res; this.V = (v & 0x80) ? 1 : 0;
    res &= 0xff; if (res) this.Z = 0; this.N = (res & 0x80) ? 1 : 0;
    if (a >= 0) this.w8(a, res); else this.setD(rx, 1, res);
    this.cycles += 6; return;
  }
  res &= 0xff;
  this.N = (res & 0x80) ? 1 : 0; if (res) this.Z = 0;
  if (a >= 0) this.w8(a, res); else this.setD(rx, 1, res);
  this.cycles += 6;
};
P.abcd = function (op) { this.bcdop(op, false); };
P.sbcd = function (op) { this.bcdop(op, true); };
P.mulu = function (op) { const s = this.rd((op >> 3) & 7, op & 7, 2); const r = (op >> 9) & 7; const v = Math.imul(s, this.d[r] & 0xffff) >>> 0; this.d[r] = v; this.logic(v, 4); this.cycles += 54; };
P.muls = function (op) { const s = (this.rd((op >> 3) & 7, op & 7, 2) << 16) >> 16; const r = (op >> 9) & 7; const v = Math.imul(s, (this.d[r] << 16) >> 16) >>> 0; this.d[r] = v; this.logic(v, 4); this.cycles += 54; };
P.divu = function (op) {
  const s = this.rd((op >> 3) & 7, op & 7, 2); const r = (op >> 9) & 7;
  if (s === 0) { this.exception(5, this.pc); return; }
  const d = this.d[r]; const q = Math.floor(d / s), rem = d % s;
  if (q > 0xffff) { this.V = 1; this.cycles += 10; return; }
  this.d[r] = ((rem << 16) | q) >>> 0; this.N = (q & 0x8000) ? 1 : 0; this.Z = q === 0 ? 1 : 0; this.V = 0; this.C = 0; this.cycles += 136;
};
P.divs = function (op) {
  const s = (this.rd((op >> 3) & 7, op & 7, 2) << 16) >> 16; const r = (op >> 9) & 7;
  if (s === 0) { this.exception(5, this.pc); return; }
  const d = this.d[r] | 0;
  if (d === -2147483648 && s === -1) { this.N = 0; this.Z = 1; this.V = 0; this.C = 0; this.d[r] = 0; this.cycles += 158; return; }
  const q = Math.trunc(d / s), rem = d - q * s;
  if (q > 32767 || q < -32768) { this.V = 1; this.cycles += 16; return; }
  this.d[r] = (((rem & 0xffff) << 16) | (q & 0xffff)) >>> 0; this.N = (q & 0x8000) ? 1 : 0; this.Z = (q & 0xffff) === 0 ? 1 : 0; this.V = 0; this.C = 0; this.cycles += 158;
};
P.exg = function (op) {
  const rx = (op >> 9) & 7, ry = op & 7, m = op & 0x1f8;
  if (m === 0x140) { const t = this.d[rx]; this.d[rx] = this.d[ry]; this.d[ry] = t; }
  else if (m === 0x148) { const t = this.a[rx]; this.a[rx] = this.a[ry]; this.a[ry] = t; }
  else { const t = this.d[rx]; this.d[rx] = this.a[ry]; this.a[ry] = t; }
  this.cycles += 6;
};
// ---------------- shifts
P.shift = function (type, left, v, cnt, sz) {
  const bits = sz * 8, m = MASK[sz], msb = MSB[sz];
  v = sz === 4 ? v >>> 0 : v & m;
  this.V = 0;
  if (cnt === 0) {
    this.C = type === 2 ? this.X : 0;
    this.nz(v, sz); return v;
  }
  for (let i = 0; i < cnt; i++) {
    let out;
    if (left) {
      out = (v & msb) ? 1 : 0;
      let nv = sz === 4 ? (v << 1) >>> 0 : (v << 1) & m;
      if (type === 2) nv |= this.X; else if (type === 3) nv |= out;
      if (type === 0 && ((nv ^ v) & msb)) this.V = 1;
      v = sz === 4 ? nv >>> 0 : nv;
    } else {
      out = v & 1;
      let nv = v >>> 1;
      if (type === 0) nv |= (v & msb);
      else if (type === 2) { if (this.X) nv |= msb; }
      else if (type === 3) { if (out) nv |= msb; }
      v = sz === 4 ? nv >>> 0 : nv & m;
    }
    this.C = out;
    if (type !== 3) this.X = out;
  }
  this.nz(v, sz);
  this.cycles += 2 * cnt;
  return v;
};
P.shiftreg = function (op) {
  const sz = SZ[(op >> 6) & 3], type = (op >> 3) & 3, left = (op >> 8) & 1, r = op & 7, c = (op >> 9) & 7;
  const cnt = (op & 0x20) ? (this.d[c] & 63) : (c || 8);
  const v = this.shift(type, left, this.d[r], cnt, sz);
  this.setD(r, sz, v); this.cycles += sz === 4 ? 8 : 6;
};
P.shiftmem = function (op) {
  const type = (op >> 9) & 3, left = (op >> 8) & 1;
  const a = this.ea((op >> 3) & 7, op & 7, 2);
  const v = this.shift(type, left, this.r16(a), 1, 2);
  this.w16(a, v); this.cycles += 6;
};
P.linea = function () { this.exception(10, this.ppc); };
P.linef = function () { this.exception(11, this.ppc); };
P.illegal = function () { this.exception(4, this.ppc); };

for (const k of Object.getOwnPropertyNames(P)) { const f = P[k]; if (typeof f === 'function') try { Object.defineProperty(f, 'name', { value: k }); } catch (e) {} }
root.M68K = M68K;
if (typeof module !== 'undefined') module.exports = M68K;
})(typeof window !== 'undefined' ? window : globalThis);

/* --- m6502.js --- */
// NMOS 6502 core (documented opcodes) for the System 1 sound CPU.
'use strict';
(function (root) {
class M6502 {
  constructor(bus) {
    this.bus = bus; this.a = 0; this.x = 0; this.y = 0; this.sp = 0xfd; this.pc = 0;
    this.C = 0; this.Z = 0; this.I = 1; this.D = 0; this.V = 0; this.N = 0;
    this.cycles = 0; this.irqLine = false; this.nmiPending = false; this.nmiLine = false;
  }
  rd(a) { return this.bus.r8(a & 0xffff); }
  wr(a, v) { this.bus.w8(a & 0xffff, v & 0xff); }
  getP() { return (this.N << 7) | (this.V << 6) | 0x20 | (this.D << 3) | (this.I << 2) | (this.Z << 1) | this.C; }
  setP(v) { this.N = (v >> 7) & 1; this.V = (v >> 6) & 1; this.D = (v >> 3) & 1; this.I = (v >> 2) & 1; this.Z = (v >> 1) & 1; this.C = v & 1; }
  push(v) { this.wr(0x100 | this.sp, v); this.sp = (this.sp - 1) & 0xff; }
  pop() { this.sp = (this.sp + 1) & 0xff; return this.rd(0x100 | this.sp); }
  reset() { this.pc = this.rd(0xfffc) | (this.rd(0xfffd) << 8); this.I = 1; this.sp = 0xfd; this.cycles += 7; }
  setNMI(state) { if (state && !this.nmiLine) this.nmiPending = true; this.nmiLine = state; }
  setIRQ(state) { this.irqLine = state; }
  interrupt(vec, brk) {
    this.push(this.pc >> 8); this.push(this.pc & 0xff);
    this.push(this.getP() & ~0x10 | (brk ? 0x10 : 0));
    this.I = 1; this.pc = this.rd(vec) | (this.rd(vec + 1) << 8); this.cycles += 7;
  }
  nz(v) { this.Z = v === 0 ? 1 : 0; this.N = (v >> 7) & 1; return v; }
  adc(v) {
    if (this.D) {
      let lo = (this.a & 15) + (v & 15) + this.C;
      let hi = (this.a >> 4) + (v >> 4);
      if (lo > 9) { lo += 6; hi++; }
      const bin = (this.a + v + this.C) & 0xff;
      this.Z = bin === 0 ? 1 : 0;
      this.N = (hi & 8) ? 1 : 0;
      this.V = ((((hi << 4) ^ this.a) & 0x80) && !((this.a ^ v) & 0x80)) ? 1 : 0;
      if (hi > 9) hi += 6;
      this.C = hi > 15 ? 1 : 0;
      this.a = ((hi << 4) | (lo & 15)) & 0xff;
    } else {
      const r = this.a + v + this.C;
      this.V = (~(this.a ^ v) & (this.a ^ r) & 0x80) ? 1 : 0;
      this.C = r > 0xff ? 1 : 0; this.a = this.nz(r & 0xff);
    }
  }
  sbc(v) {
    if (this.D) {
      const r = this.a - v - (1 - this.C);
      let lo = (this.a & 15) - (v & 15) - (1 - this.C);
      let hi = (this.a >> 4) - (v >> 4);
      if (lo & 0x10) { lo -= 6; hi--; }
      if (hi & 0x10) hi -= 6;
      this.V = ((this.a ^ v) & (this.a ^ r) & 0x80) ? 1 : 0;
      this.C = r < 0 ? 0 : 1; this.nz(r & 0xff);
      this.a = ((hi << 4) | (lo & 15)) & 0xff;
    } else {
      const r = this.a - v - (1 - this.C);
      this.V = ((this.a ^ v) & (this.a ^ r) & 0x80) ? 1 : 0;
      this.C = r < 0 ? 0 : 1; this.a = this.nz(r & 0xff);
    }
  }
  cmp(r, v) { const t = r - v; this.C = t >= 0 ? 1 : 0; this.nz(t & 0xff); }
  run(n) { const end = this.cycles + n; while (this.cycles < end) this.step(); }
  step() {
    if (this.nmiPending) { this.nmiPending = false; this.interrupt(0xfffa, false); return; }
    if (this.irqLine && !this.I) { this.interrupt(0xfffe, false); return; }
    const op = this.rd(this.pc); this.pc = (this.pc + 1) & 0xffff;
    let ad = 0, c = CYC[op];
    const m = MODE[op];
    // address modes
    switch (m) {
      case 1: ad = this.pc; this.pc = (this.pc + 1) & 0xffff; break;                       // imm
      case 2: ad = this.rd(this.pc); this.pc = (this.pc + 1) & 0xffff; break;              // zp
      case 3: ad = (this.rd(this.pc) + this.x) & 0xff; this.pc = (this.pc + 1) & 0xffff; break; // zp,x
      case 4: ad = (this.rd(this.pc) + this.y) & 0xff; this.pc = (this.pc + 1) & 0xffff; break; // zp,y
      case 5: ad = this.rd(this.pc) | (this.rd(this.pc + 1) << 8); this.pc = (this.pc + 2) & 0xffff; break; // abs
      case 6: { const b = this.rd(this.pc) | (this.rd(this.pc + 1) << 8); this.pc = (this.pc + 2) & 0xffff; ad = (b + this.x) & 0xffff; if (PX[op] && (b & 0xff00) !== (ad & 0xff00)) c++; break; }
      case 7: { const b = this.rd(this.pc) | (this.rd(this.pc + 1) << 8); this.pc = (this.pc + 2) & 0xffff; ad = (b + this.y) & 0xffff; if (PX[op] && (b & 0xff00) !== (ad & 0xff00)) c++; break; }
      case 8: { const z = (this.rd(this.pc) + this.x) & 0xff; this.pc = (this.pc + 1) & 0xffff; ad = this.rd(z) | (this.rd((z + 1) & 0xff) << 8); break; } // (zp,x)
      case 9: { const z = this.rd(this.pc); this.pc = (this.pc + 1) & 0xffff; const b = this.rd(z) | (this.rd((z + 1) & 0xff) << 8); ad = (b + this.y) & 0xffff; if (PX[op] && (b & 0xff00) !== (ad & 0xff00)) c++; break; } // (zp),y
      case 10: { const p = this.rd(this.pc) | (this.rd(this.pc + 1) << 8); this.pc = (this.pc + 2) & 0xffff; ad = this.rd(p) | (this.rd((p & 0xff00) | ((p + 1) & 0xff)) << 8); break; } // (ind)
      case 11: { const o = this.rd(this.pc); this.pc = (this.pc + 1) & 0xffff; ad = (this.pc + ((o << 24) >> 24)) & 0xffff; break; } // rel
    }
    this.cycles += c;
    switch (op) {
      // loads/stores
      case 0xa9: case 0xa5: case 0xb5: case 0xad: case 0xbd: case 0xb9: case 0xa1: case 0xb1: this.a = this.nz(this.rd(ad)); break;
      case 0xa2: case 0xa6: case 0xb6: case 0xae: case 0xbe: this.x = this.nz(this.rd(ad)); break;
      case 0xa0: case 0xa4: case 0xb4: case 0xac: case 0xbc: this.y = this.nz(this.rd(ad)); break;
      case 0x85: case 0x95: case 0x8d: case 0x9d: case 0x99: case 0x81: case 0x91: this.wr(ad, this.a); break;
      case 0x86: case 0x96: case 0x8e: this.wr(ad, this.x); break;
      case 0x84: case 0x94: case 0x8c: this.wr(ad, this.y); break;
      // transfers
      case 0xaa: this.x = this.nz(this.a); break; case 0xa8: this.y = this.nz(this.a); break;
      case 0x8a: this.a = this.nz(this.x); break; case 0x98: this.a = this.nz(this.y); break;
      case 0xba: this.x = this.nz(this.sp); break; case 0x9a: this.sp = this.x; break;
      // stack
      case 0x48: this.push(this.a); break; case 0x68: this.a = this.nz(this.pop()); break;
      case 0x08: this.push(this.getP() | 0x10); break; case 0x28: this.setP(this.pop()); break;
      // logic
      case 0x29: case 0x25: case 0x35: case 0x2d: case 0x3d: case 0x39: case 0x21: case 0x31: this.a = this.nz(this.a & this.rd(ad)); break;
      case 0x09: case 0x05: case 0x15: case 0x0d: case 0x1d: case 0x19: case 0x01: case 0x11: this.a = this.nz(this.a | this.rd(ad)); break;
      case 0x49: case 0x45: case 0x55: case 0x4d: case 0x5d: case 0x59: case 0x41: case 0x51: this.a = this.nz(this.a ^ this.rd(ad)); break;
      case 0x24: case 0x2c: { const v = this.rd(ad); this.Z = (this.a & v) ? 0 : 1; this.N = (v >> 7) & 1; this.V = (v >> 6) & 1; break; }
      // arithmetic
      case 0x69: case 0x65: case 0x75: case 0x6d: case 0x7d: case 0x79: case 0x61: case 0x71: this.adc(this.rd(ad)); break;
      case 0xe9: case 0xe5: case 0xf5: case 0xed: case 0xfd: case 0xf9: case 0xe1: case 0xf1: this.sbc(this.rd(ad)); break;
      case 0xc9: case 0xc5: case 0xd5: case 0xcd: case 0xdd: case 0xd9: case 0xc1: case 0xd1: this.cmp(this.a, this.rd(ad)); break;
      case 0xe0: case 0xe4: case 0xec: this.cmp(this.x, this.rd(ad)); break;
      case 0xc0: case 0xc4: case 0xcc: this.cmp(this.y, this.rd(ad)); break;
      // inc/dec
      case 0xe6: case 0xf6: case 0xee: case 0xfe: this.wr(ad, this.nz((this.rd(ad) + 1) & 0xff)); break;
      case 0xc6: case 0xd6: case 0xce: case 0xde: this.wr(ad, this.nz((this.rd(ad) - 1) & 0xff)); break;
      case 0xe8: this.x = this.nz((this.x + 1) & 0xff); break; case 0xc8: this.y = this.nz((this.y + 1) & 0xff); break;
      case 0xca: this.x = this.nz((this.x - 1) & 0xff); break; case 0x88: this.y = this.nz((this.y - 1) & 0xff); break;
      // shifts
      case 0x0a: this.C = this.a >> 7; this.a = this.nz((this.a << 1) & 0xff); break;
      case 0x4a: this.C = this.a & 1; this.a = this.nz(this.a >> 1); break;
      case 0x2a: { const c0 = this.C; this.C = this.a >> 7; this.a = this.nz(((this.a << 1) | c0) & 0xff); break; }
      case 0x6a: { const c0 = this.C; this.C = this.a & 1; this.a = this.nz((this.a >> 1) | (c0 << 7)); break; }
      case 0x06: case 0x16: case 0x0e: case 0x1e: { const v = this.rd(ad); this.C = v >> 7; this.wr(ad, this.nz((v << 1) & 0xff)); break; }
      case 0x46: case 0x56: case 0x4e: case 0x5e: { const v = this.rd(ad); this.C = v & 1; this.wr(ad, this.nz(v >> 1)); break; }
      case 0x26: case 0x36: case 0x2e: case 0x3e: { const v = this.rd(ad); const c0 = this.C; this.C = v >> 7; this.wr(ad, this.nz(((v << 1) | c0) & 0xff)); break; }
      case 0x66: case 0x76: case 0x6e: case 0x7e: { const v = this.rd(ad); const c0 = this.C; this.C = v & 1; this.wr(ad, this.nz((v >> 1) | (c0 << 7))); break; }
      // jumps
      case 0x4c: case 0x6c: this.pc = ad; break;
      case 0x20: { const r = (this.pc - 1) & 0xffff; this.push(r >> 8); this.push(r & 0xff); this.pc = ad; break; }
      case 0x60: { const lo = this.pop(); this.pc = ((lo | (this.pop() << 8)) + 1) & 0xffff; break; }
      case 0x40: { this.setP(this.pop()); const lo = this.pop(); this.pc = lo | (this.pop() << 8); break; }
      case 0x00: this.pc = (this.pc + 1) & 0xffff; this.interrupt(0xfffe, true); break;
      // branches
      case 0x10: case 0x30: case 0x50: case 0x70: case 0x90: case 0xb0: case 0xd0: case 0xf0: {
        let t;
        switch (op) { case 0x10: t = !this.N; break; case 0x30: t = !!this.N; break; case 0x50: t = !this.V; break; case 0x70: t = !!this.V; break;
          case 0x90: t = !this.C; break; case 0xb0: t = !!this.C; break; case 0xd0: t = !this.Z; break; default: t = !!this.Z; }
        if (t) { this.cycles += ((this.pc & 0xff00) !== (ad & 0xff00)) ? 2 : 1; this.pc = ad; }
        break;
      }
      // flags
      case 0x18: this.C = 0; break; case 0x38: this.C = 1; break; case 0x58: this.I = 0; break; case 0x78: this.I = 1; break;
      case 0xb8: this.V = 0; break; case 0xd8: this.D = 0; break; case 0xf8: this.D = 1; break;
      case 0xea: break;
      default: break; // undocumented: treat as NOP of given length
    }
  }
}
// tables
const MODE = new Uint8Array(256), CYC = new Uint8Array(256).fill(2), PX = new Uint8Array(256);
function def(ops, mode, cyc, px) { for (const o of ops) { MODE[o] = mode; CYC[o] = cyc; PX[o] = px ? 1 : 0; } }
// imm
def([0xa9, 0xa2, 0xa0, 0x29, 0x09, 0x49, 0x69, 0xe9, 0xc9, 0xe0, 0xc0], 1, 2);
// zp
def([0xa5, 0xa6, 0xa4, 0x25, 0x05, 0x45, 0x24, 0x65, 0xe5, 0xc5, 0xe4, 0xc4, 0x85, 0x86, 0x84], 2, 3);
def([0xe6, 0xc6, 0x06, 0x46, 0x26, 0x66], 2, 5);
// zp,x / zp,y
def([0xb5, 0xb4, 0x35, 0x15, 0x55, 0x75, 0xf5, 0xd5, 0x95, 0x94], 3, 4);
def([0xf6, 0xd6, 0x16, 0x56, 0x36, 0x76], 3, 6);
def([0xb6, 0x96], 4, 4);
// abs
def([0xad, 0xae, 0xac, 0x2d, 0x0d, 0x4d, 0x2c, 0x6d, 0xed, 0xcd, 0xec, 0xcc, 0x8d, 0x8e, 0x8c], 5, 4);
def([0xee, 0xce, 0x0e, 0x4e, 0x2e, 0x6e], 5, 6);
def([0x4c], 5, 3); def([0x20], 5, 6);
// abs,x abs,y
def([0xbd, 0xbc, 0x3d, 0x1d, 0x5d, 0x7d, 0xfd, 0xdd], 6, 4, true);
def([0x9d], 6, 5); def([0xfe, 0xde, 0x1e, 0x5e, 0x3e, 0x7e], 6, 7);
def([0xb9, 0xbe, 0x39, 0x19, 0x59, 0x79, 0xf9, 0xd9], 7, 4, true);
def([0x99], 7, 5);
// (zp,x) (zp),y
def([0xa1, 0x21, 0x01, 0x41, 0x61, 0xe1, 0xc1, 0x81], 8, 6);
def([0xb1, 0x31, 0x11, 0x51, 0x71, 0xf1, 0xd1], 9, 5, true); def([0x91], 9, 6);
def([0x6c], 10, 5);
def([0x10, 0x30, 0x50, 0x70, 0x90, 0xb0, 0xd0, 0xf0], 11, 2);
def([0x48, 0x08], 0, 3); def([0x68, 0x28], 0, 4); def([0x60, 0x40], 0, 6); def([0x00], 0, 7);
root.M6502 = M6502;
if (typeof module !== 'undefined') module.exports = M6502;
})(typeof window !== 'undefined' ? window : globalThis);

/* --- ym2151.js --- */
// YM2151 (OPM) emulation: 8 channels x 4 operators, 8 algorithms, feedback, EG with
// rate/keyscale tables, DT1/DT2/MUL, LFO (AM/PM), noise, timers A/B with IRQ.
// Runs at the chip's native rate (clock/64).
'use strict';
(function (root) {
const SIN = new Int32Array(1024), EXP = new Float64Array(1024 + 512);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i + 0.5) / 1024 * 2 * Math.PI) * 8191);
for (let i = 0; i < EXP.length; i++) EXP[i] = Math.pow(2, -i / 64);
const DT1 = [
  [0, 0, 1, 2], [0, 0, 1, 2], [0, 0, 1, 2], [0, 0, 1, 2], [0, 1, 2, 2], [0, 1, 2, 3], [0, 1, 2, 3], [0, 1, 2, 3],
  [0, 1, 2, 4], [0, 1, 3, 4], [0, 1, 3, 4], [0, 1, 3, 5], [0, 2, 4, 5], [0, 2, 4, 6], [0, 2, 4, 6], [0, 2, 5, 7],
  [0, 2, 5, 8], [0, 3, 6, 8], [0, 3, 6, 9], [0, 3, 7, 10], [0, 4, 8, 11], [0, 4, 8, 12], [0, 4, 9, 13], [0, 5, 10, 14],
  [0, 5, 11, 16], [0, 6, 12, 17], [0, 6, 13, 19], [0, 7, 14, 20], [0, 8, 16, 22], [0, 8, 16, 22], [0, 8, 16, 22], [0, 8, 16, 22]];
const INC = new Uint32Array(64);
(function () {
  const pat = [0x10101010, 0x10111010, 0x11101110, 0x11111110];
  INC[0] = INC[1] = 0; INC[2] = INC[3] = 0x10101010;
  INC[4] = INC[5] = 0x10101010; INC[6] = INC[7] = 0x11101110;
  for (let r = 8; r < 48; r++) INC[r] = pat[r & 3];
  const hi = [0x11111111, 0x21112111, 0x21212121, 0x22212221, 0x22222222, 0x42224222, 0x42424242, 0x44424442,
    0x44444444, 0x84448444, 0x84848484, 0x88848884, 0x88888888, 0x88888888, 0x88888888, 0x88888888];
  for (let r = 48; r < 64; r++) INC[r] = hi[r - 48];
})();
const NOTEIDX = [0, 1, 2, 2, 3, 4, 5, 5, 6, 7, 8, 8, 9, 10, 11, 11];
const DT2C = [0, 384, 500, 608];
const PMSC = [0, 5, 10, 20, 50, 100, 400, 700];
const EG_ATT = 0, EG_DEC = 1, EG_SUS = 2, EG_REL = 3;

class Op {
  constructor() {
    this.dt1 = 0; this.mul = 1; this.tl = 0; this.ks = 0; this.ar = 0; this.amsen = 0; this.d1r = 0;
    this.dt2 = 0; this.d2r = 0; this.d1l = 0; this.rr = 0;
    this.phase = 0; this.inc = 0; this.att = 1023; this.state = EG_REL; this.key = 0; this.out = 0;
  }
}
class YM2151 {
  constructor(clock) {
    this.clock = clock || 3579545; this.rate = this.clock / 64;
    this.regs = new Uint8Array(256); this.addr = 0;
    this.op = []; for (let i = 0; i < 32; i++) this.op.push(new Op());
    this.ch = []; for (let c = 0; c < 8; c++) this.ch.push({ rl: 3, fb: 0, con: 0, kc: 0, kf: 0, pms: 0, ams: 0, fb1: 0, fb2: 0 });
    this.egCounter = 0; this.egSub = 0;
    this.tA = 0; this.tB = 0; this.cntA = 0; this.cntB = 0; this.status = 0; this.tctl = 0; this.irq = false;
    this.lfoPhase = 0; this.lfoFreq = 0; this.lfoWave = 0; this.amd = 0; this.pmd = 0; this.lfoAM = 0; this.lfoPM = 0;
    this.noiseEn = 0; this.noiseFreq = 0; this.noiseLFSR = 1; this.noiseCnt = 0; this.noiseOut = 0;
    this.onIRQ = null; this.ct = 0;
  }
  readStatus() { return this.status; }
  write(port, v) { if ((port & 1) === 0) this.addr = v; else this.writeReg(this.addr, v); }
  writeReg(r, v) {
    this.regs[r] = v;
    if (r < 0x20) {
      switch (r) {
        case 0x01: if (v & 2) this.lfoPhase = 0; break;
        case 0x08: { const c = v & 7; const k = (v >> 3) & 15;
          this.keyOp(this.op[c], k & 1); this.keyOp(this.op[c + 16], (k >> 1) & 1); this.keyOp(this.op[c + 8], (k >> 2) & 1); this.keyOp(this.op[c + 24], (k >> 3) & 1); break; }
        case 0x0f: this.noiseEn = v >> 7; this.noiseFreq = v & 31; break;
        case 0x10: case 0x11: this.tA = (this.regs[0x10] << 2) | (this.regs[0x11] & 3); break;
        case 0x12: this.tB = v; break;
        case 0x14:
          if ((v & 1) && !(this.tctl & 1)) this.cntA = 1024 - this.tA;
          if ((v & 2) && !(this.tctl & 2)) this.cntB = 16 * (256 - this.tB);
          if (v & 0x10) this.status &= ~1;
          if (v & 0x20) this.status &= ~2;
          this.tctl = v; this.updIRQ(); break;
        case 0x18: this.lfoFreq = v; break;
        case 0x19: if (v & 0x80) this.pmd = v & 0x7f; else this.amd = v & 0x7f; break;
        case 0x1b: this.lfoWave = v & 3; this.ct = v >> 6; break;
      }
      return;
    }
    if (r < 0x40) {
      const c = this.ch[r & 7];
      switch (r & 0x38) {
        case 0x20: c.rl = v >> 6; c.fb = (v >> 3) & 7; c.con = v & 7; break;
        case 0x28: c.kc = v & 0x7f; this.updFreq(r & 7); break;
        case 0x30: c.kf = v >> 2; this.updFreq(r & 7); break;
        case 0x38: c.pms = (v >> 4) & 7; c.ams = v & 3; break;
      }
      return;
    }
    const o = this.op[r & 31];
    switch (r & 0xe0) {
      case 0x40: o.dt1 = (v >> 4) & 7; o.mul = v & 15; break;
      case 0x60: o.tl = v & 0x7f; break;
      case 0x80: o.ks = v >> 6; o.ar = v & 31; break;
      case 0xa0: o.amsen = v >> 7; o.d1r = v & 31; break;
      case 0xc0: o.dt2 = v >> 6; o.d2r = v & 31; break;
      case 0xe0: o.d1l = v >> 4; o.rr = v & 15; break;
    }
    if ((r & 0xe0) === 0x40 || (r & 0xe0) === 0xc0) this.updFreq(r & 7);
  }
  keycode(c) { return (this.ch[c].kc >> 2) & 31; }
  keyOp(o, on) {
    if (on && !o.key) { o.phase = 0; o.state = EG_ATT; if (this.rateOf(o, o.ar) >= 62) { o.att = 0; o.state = EG_DEC; } }
    else if (!on && o.key) o.state = EG_REL;
    o.key = on;
  }
  updFreq(c) {
    const ch = this.ch[c];
    const oct = (ch.kc >> 4) & 7, idx = NOTEIDX[ch.kc & 15];
    const kcode = this.keycode(c);
    for (let k = 0; k < 4; k++) {
      const o = this.op[c + 8 * k];
      const semis = oct * 12 + idx + (ch.kf + DT2C[o.dt2]) / 64 - 56;
      o.baseSemis = semis;
      let step = 440 * Math.pow(2, semis / 12) / this.rate * 1048576;
      const dt = DT1[kcode][o.dt1 & 3]; step += (o.dt1 & 4) ? -dt : dt;
      o.inc = step * (o.mul ? o.mul : 0.5);
      o.incBase = o.inc;
    }
  }
  rateOf(o, r, c) { if (r === 0) return 0; const kc = c === undefined ? 0 : this.keycode(c); const v = 2 * r + (kc >> (3 - o.ks)); return v > 63 ? 63 : v; }
  updIRQ() { const irq = !!((this.status & 1 && this.tctl & 4) || (this.status & 2 && this.tctl & 8)); if (irq !== this.irq) { this.irq = irq; if (this.onIRQ) this.onIRQ(irq); } }
  timers() {
    if (this.tctl & 1) { if (--this.cntA <= 0) { this.cntA = 1024 - this.tA; if (this.tctl & 4) this.status |= 1; this.updIRQ(); } }
    if (this.tctl & 2) { if (--this.cntB <= 0) { this.cntB = 16 * (256 - this.tB); if (this.tctl & 8) this.status |= 2; this.updIRQ(); } }
  }
  egClock() {
    const cnt = ++this.egCounter;
    for (let c = 0; c < 8; c++) for (let k = 0; k < 4; k++) {
      const o = this.op[c + 8 * k];
      let rate;
      switch (o.state) {
        case EG_ATT: rate = this.rateOf(o, o.ar, c); break;
        case EG_DEC: rate = this.rateOf(o, o.d1r, c); break;
        case EG_SUS: rate = this.rateOf(o, o.d2r, c); break;
        default: rate = this.rateOf(o, o.rr * 2 + 1, c); break;
      }
      if (o.state === EG_DEC) { const sl = o.d1l === 15 ? 0x3e0 : o.d1l << 5; if (o.att >= sl) { o.state = EG_SUS; } }
      if (rate === 0) continue;
      const shift = 11 - (rate >> 2);
      let idx;
      if (shift > 0) { if (cnt & ((1 << shift) - 1)) continue; idx = (cnt >> shift) & 7; } else idx = cnt & 7;
      const inc = (INC[rate] >>> (4 * idx)) & 15;
      if (o.state === EG_ATT) {
        if (rate >= 62) o.att = 0; else o.att += ((-o.att - 1) * inc) >> 4;
        if (o.att <= 0) { o.att = 0; o.state = EG_DEC; }
      } else {
        o.att += inc; if (o.att > 1023) o.att = 1023;
      }
    }
  }
  lfo() {
    // approximate LFO rate: 0.008 Hz .. 53 Hz across 0..255
    const f = 0.0081 * Math.pow(2, this.lfoFreq * 12.67 / 255);
    this.lfoPhase += f / this.rate; if (this.lfoPhase >= 1) { this.lfoPhase -= 1; this.lfoRnd = Math.random() * 2 - 1; }
    const p = this.lfoPhase; let am, pm;
    switch (this.lfoWave) {
      case 0: am = 1 - p; pm = p < 0.5 ? p * 2 : p * 2 - 2; break;
      case 1: am = p < 0.5 ? 1 : 0; pm = p < 0.5 ? 1 : -1; break;
      case 2: am = p < 0.5 ? 1 - 2 * p : 2 * p - 1; pm = p < 0.25 ? 4 * p : p < 0.75 ? 2 - 4 * p : 4 * p - 4; break;
      default: am = ((this.lfoRnd || 0) + 1) / 2; pm = this.lfoRnd || 0;
    }
    this.lfoAM = am * this.amd * 8;     // in EG units (max ~ 1016)
    this.lfoPM = pm * this.pmd / 127;
  }
  opOut(o, mod, amOff) {
    let att = o.att + (o.tl << 3) + (o.amsen ? amOff : 0);
    o.phase = (o.phase + o.curInc) % 1048576;
    if (att >= 1023) return 0;
    const ph = ((o.phase >> 10) + mod) & 1023;
    return (SIN[ph] * EXP[att]) | 0;
  }
  // generate n chip samples into L/R Float32Arrays (offset)
  generate(L, R, off, n) {
    for (let s = 0; s < n; s++) {
      this.timers();
      if (++this.egSub >= 3) { this.egSub = 0; this.egClock(); }
      this.lfo();
      if (this.noiseEn) { if (++this.noiseCnt >= 32 - this.noiseFreq) { this.noiseCnt = 0; const b = (this.noiseLFSR ^ (this.noiseLFSR >> 3)) & 1; this.noiseLFSR = (this.noiseLFSR >> 1) | (b << 16); this.noiseOut = (this.noiseLFSR & 1) ? 8191 : -8191; } }
      let l = 0, r = 0;
      for (let c = 0; c < 8; c++) {
        const ch = this.ch[c];
        const o0 = this.op[c], o1 = this.op[c + 8], o2 = this.op[c + 16], o3 = this.op[c + 24];
        if (o0.att >= 1023 && o1.att >= 1023 && o2.att >= 1023 && o3.att >= 1023 && o0.state === EG_REL && o1.state === EG_REL && o2.state === EG_REL && o3.state === EG_REL) continue;
        let pmMul = 1;
        if (ch.pms && this.pmd) pmMul = Math.pow(2, PMSC[ch.pms] * this.lfoPM / 1200);
        o0.curInc = o0.inc * pmMul; o1.curInc = o1.inc * pmMul; o2.curInc = o2.inc * pmMul; o3.curInc = o3.inc * pmMul;
        const amOff = ch.ams ? (this.lfoAM >> (3 - ch.ams)) | 0 : 0;
        const fbm = ch.fb ? (ch.fb1 + ch.fb2) >> (10 - ch.fb) : 0;
        const m1 = this.opOut(o0, fbm, amOff); ch.fb2 = ch.fb1; ch.fb1 = m1;
        let out, c1, m2, c2;
        switch (ch.con) {
          case 0: c1 = this.opOut(o2, m1 >> 1, amOff); m2 = this.opOut(o1, c1 >> 1, amOff); c2 = this.opOut(o3, m2 >> 1, amOff); out = c2; break;
          case 1: c1 = this.opOut(o2, 0, amOff); m2 = this.opOut(o1, (m1 + c1) >> 1, amOff); c2 = this.opOut(o3, m2 >> 1, amOff); out = c2; break;
          case 2: c1 = this.opOut(o2, 0, amOff); m2 = this.opOut(o1, c1 >> 1, amOff); c2 = this.opOut(o3, (m1 + m2) >> 1, amOff); out = c2; break;
          case 3: c1 = this.opOut(o2, m1 >> 1, amOff); m2 = this.opOut(o1, 0, amOff); c2 = this.opOut(o3, (c1 + m2) >> 1, amOff); out = c2; break;
          case 4: c1 = this.opOut(o2, m1 >> 1, amOff); m2 = this.opOut(o1, 0, amOff); c2 = this.opOut(o3, m2 >> 1, amOff); out = c1 + c2; break;
          case 5: c1 = this.opOut(o2, m1 >> 1, amOff); m2 = this.opOut(o1, m1 >> 1, amOff); c2 = this.opOut(o3, m1 >> 1, amOff); out = c1 + m2 + c2; break;
          case 6: c1 = this.opOut(o2, m1 >> 1, amOff); m2 = this.opOut(o1, 0, amOff); c2 = this.opOut(o3, 0, amOff); out = c1 + m2 + c2; break;
          default: c1 = this.opOut(o2, 0, amOff); m2 = this.opOut(o1, 0, amOff); c2 = this.opOut(o3, 0, amOff); out = m1 + c1 + m2 + c2; break;
        }
        if (c === 7 && this.noiseEn) { const att = o3.att + (o3.tl << 3); out = out - c2 + (att < 1023 ? (this.noiseOut * EXP[att]) | 0 : 0); }
        if (ch.rl & 1) l += out; if (ch.rl & 2) r += out;
      }
      if (l > 32767) l = 32767; else if (l < -32768) l = -32768;
      if (r > 32767) r = 32767; else if (r < -32768) r = -32768;
      L[off + s] = l / 32768; R[off + s] = r / 32768;
    }
  }
}
root.YM2151 = YM2151;
if (typeof module !== 'undefined') module.exports = YM2151;
})(typeof window !== 'undefined' ? window : globalThis);

/* --- pokey.js --- */
// POKEY sound emulation (4 channels, AUDCTL clocking/joining/high-pass, poly4/5/9/17 noise).
'use strict';
(function (root) {
function lfsr(bits, taps) { const n = (1 << bits) - 1; const out = new Uint8Array(n); let r = n; for (let i = 0; i < n; i++) { out[i] = r & 1; const b = taps(r); r = (r >> 1) | (b << (bits - 1)); } return out; }
const P4 = lfsr(4, r => ((r >> 0) ^ (r >> 1)) & 1);
const P5 = lfsr(5, r => ((r >> 0) ^ (r >> 2)) & 1);
const P9 = lfsr(9, r => ((r >> 0) ^ (r >> 5)) & 1);
const P17 = lfsr(17, r => ((r >> 0) ^ (r >> 5)) & 1);
class POKEY {
  constructor(clock) {
    this.clock = clock || 1789772;
    this.audf = new Uint8Array(4); this.audc = new Uint8Array(4); this.audctl = 0; this.skctl = 0;
    this.cnt = new Int32Array(4); this.out = new Uint8Array(4); this.hp = new Uint8Array(4);
    this.p4 = 0; this.p5 = 0; this.p9 = 0; this.p17 = 0; this.base = 0; this.rnd = 0;
    this.acc = 0;
  }
  read(off) { off &= 15; if (off === 0x0a) { return (P17[this.p17] * 0xff ^ (this.p17 * 37)) & 0xff; } if (off === 0x0f) return 0xff; return 0xff; }
  write(off, v) {
    off &= 15;
    if (off < 8) { if (off & 1) this.audc[off >> 1] = v; else { this.audf[off >> 1] = v; } return; }
    switch (off) {
      case 8: this.audctl = v; break;
      case 9: for (let i = 0; i < 4; i++) this.cnt[i] = this.period(i); break; // STIMER
      case 0x0f: this.skctl = v; if ((v & 3) === 0) { this.p4 = this.p5 = this.p9 = this.p17 = 0; } break;
    }
  }
  period(i) {
    const c = this.audctl;
    if (i === 1 && (c & 0x10)) return ((this.audf[1] << 8) | this.audf[0]) + ((c & 0x40) ? 7 : 1);
    if (i === 3 && (c & 0x08)) return ((this.audf[3] << 8) | this.audf[2]) + ((c & 0x20) ? 7 : 1);
    if (i === 0 && (c & 0x40)) return this.audf[0] + 4;
    if (i === 2 && (c & 0x20)) return this.audf[2] + 4;
    return this.audf[i] + 1;
  }
  fire(i) {
    const c = this.audc[i];
    if ((c & 0x80) || P5[this.p5]) {
      if (c & 0x20) this.out[i] ^= 1;
      else if (c & 0x40) this.out[i] = P4[this.p4];
      else this.out[i] = (this.audctl & 0x80) ? P9[this.p9] : P17[this.p17];
    }
    if (i === 2 && (this.audctl & 4)) this.hp[0] = this.out[0];
    if (i === 3 && (this.audctl & 2)) this.hp[1] = this.out[1];
  }
  // step one 1.79MHz cycle
  tick() {
    if ((this.skctl & 3) === 0) return;
    this.p4 = (this.p4 + 1) % 15; this.p5 = (this.p5 + 1) % 31; this.p9 = (this.p9 + 1) % 511; this.p17 = (this.p17 + 1) % 131071;
    const c = this.audctl;
    const baseMax = (c & 1) ? 114 : 28;
    let baseTick = false;
    if (++this.base >= baseMax) { this.base = 0; baseTick = true; }
    // channel 1 / 2
    const j12 = c & 0x10, j34 = c & 0x08;
    if ((c & 0x40) || baseTick) {
      if (--this.cnt[0] <= 0) { this.cnt[0] = this.period(0); if (!j12) this.fire(0); else if ((c & 0x40) || baseTick) { /* joined: ch1 clocks ch2 */ } if (j12) { if (--this.cnt[1] <= 0) { this.cnt[1] = this.period(1); this.fire(1); } } }
    }
    if (!j12 && baseTick) { if (--this.cnt[1] <= 0) { this.cnt[1] = this.period(1); this.fire(1); } }
    if ((c & 0x20) || baseTick) {
      if (--this.cnt[2] <= 0) { this.cnt[2] = this.period(2); if (!j34) this.fire(2); if (j34) { if (--this.cnt[3] <= 0) { this.cnt[3] = this.period(3); this.fire(3); } } }
    }
    if (!j34 && baseTick) { if (--this.cnt[3] <= 0) { this.cnt[3] = this.period(3); this.fire(3); } }
  }
  level() {
    let s = 0;
    for (let i = 0; i < 4; i++) {
      const c = this.audc[i]; const vol = c & 15; if (!vol) continue;
      if (c & 0x10) { s += vol; continue; }
      let o = this.out[i];
      if (i === 0 && (this.audctl & 4)) o ^= this.hp[0];
      if (i === 1 && (this.audctl & 2)) o ^= this.hp[1];
      if (o) s += vol;
    }
    return s / 60;
  }
  // produce n samples at sample rate sr into buffer (adds), stepping cycles
  generate(buf, off, n, sr, gain) {
    const cps = this.clock / sr;
    for (let s = 0; s < n; s++) {
      this.acc += cps; let k = this.acc | 0; this.acc -= k; let sum = 0;
      for (let j = 0; j < k; j++) { this.tick(); sum += this.level(); }
      buf[off + s] += (k ? sum / k : this.level()) * gain;
    }
  }
}
root.POKEY = POKEY;
if (typeof module !== 'undefined') module.exports = POKEY;
})(typeof window !== 'undefined' ? window : globalThis);

/* --- mcs48.js --- */
// Intel 8049 (MCS-48) core, used to run the Philips 22VP931 controller ROM (at-6-1_a.bin).
'use strict';
(function (root) {
class MCS48 {
  constructor(rom, io) {
    this.rom = rom; this.io = io; this.ram = new Uint8Array(128);
    this.reset();
  }
  reset() {
    this.pc = 0; this.a = 0; this.psw = 0x08; this.f1 = 0; this.mb = 0; this.ien = 0; this.tien = 0;
    this.inIrq = false; this.timer = 0; this.tflag = 0; this.tovf = false; this.prescale = 0; this.tmode = 0; // 0 stop,1 timer,2 counter
    this.p1 = 0xff; this.p2 = 0xff; this.bus = 0xff; this.irqLine = false; this.t1Last = 0; this.cycles = 0; this.irqPendTimer = false;
  }
  get bs() { return (this.psw >> 4) & 1; }
  rb() { return this.bs ? 24 : 0; }
  R(n) { return this.ram[this.rb() + n]; }
  setR(n, v) { this.ram[this.rb() + n] = v & 0xff; }
  fetch() { const v = this.rom[this.pc & 0x7ff]; this.pc = (this.pc & 0x800) | ((this.pc + 1) & 0x7ff); return v; }
  push() { const sp = this.psw & 7; const a = 8 + 2 * sp; this.ram[a] = this.pc & 0xff; this.ram[a + 1] = ((this.pc >> 8) & 0x0f) | (this.psw & 0xf0); this.psw = (this.psw & 0xf8) | ((sp + 1) & 7); }
  pull(restorePSW) { const sp = (this.psw - 1) & 7; this.psw = (this.psw & 0xf8) | sp; const a = 8 + 2 * sp; this.pc = this.ram[a] | ((this.ram[a + 1] & 0x0f) << 8); if (restorePSW) this.psw = (this.psw & 0x0f) | (this.ram[a + 1] & 0xf0); }
  burn(n) {
    this.cycles += n;
    if (this.tmode === 1) {
      this.prescale += n;
      while (this.prescale >= 32) { this.prescale -= 32; this.timer = (this.timer + 1) & 0xff; if (this.timer === 0) { this.tflag = 1; if (this.tien) this.irqPendTimer = true; } }
    } else if (this.tmode === 2) {
      const t1 = this.io.t1();
      if (this.t1Last && !t1) { this.timer = (this.timer + 1) & 0xff; if (this.timer === 0) { this.tflag = 1; if (this.tien) this.irqPendTimer = true; } }
      this.t1Last = t1;
    }
  }
  add(v, c) { const r = this.a + v + c; const ac = ((this.a & 15) + (v & 15) + c) > 15; this.psw = (this.psw & 0x3f) | (r > 0xff ? 0x80 : 0) | (ac ? 0x40 : 0); this.a = r & 0xff; }
  jcc(cond) { const off = this.fetch(); if (cond) this.pc = ((this.pc - 1) & 0xf00) | off; this.burn(2); }
  step() {
    // interrupts
    if (!this.inIrq) {
      if (this.irqLine && this.ien) { this.push(); this.pc = 3; this.inIrq = true; this.burn(2); return; }
      if (this.irqPendTimer && this.tien) { this.irqPendTimer = false; this.push(); this.pc = 7; this.inIrq = true; this.burn(2); return; }
    }
    const op = this.fetch();
    const r = op & 7, C = (this.psw >> 7) & 1;
    switch (op) {
      case 0x00: this.burn(1); break;                                              // NOP
      case 0x02: this.bus = this.a; this.io.bus && this.io.bus(this.a); this.burn(2); break; // OUTL BUS,A
      case 0x03: this.add(this.fetch(), 0); this.burn(2); break;                  // ADD A,#
      case 0x05: this.ien = 1; this.burn(1); break;                               // EN I
      case 0x07: this.a = (this.a - 1) & 0xff; this.burn(1); break;               // DEC A
      case 0x08: this.a = this.io.busIn ? this.io.busIn() : 0xff; this.burn(2); break; // INS A,BUS
      case 0x09: this.a = this.io.p1in() & this.p1; this.burn(2); break;          // IN A,P1
      case 0x0a: this.a = this.io.p2in() & this.p2; this.burn(2); break;          // IN A,P2
      case 0x0c: case 0x0d: case 0x0e: case 0x0f: this.a = 0x0f; this.burn(2); break; // MOVD A,Pp (no 8243)
      case 0x10: case 0x11: { const ad = this.R(op & 1) & 0x7f; this.ram[ad] = (this.ram[ad] + 1) & 0xff; this.burn(1); break; }
      case 0x13: this.add(this.fetch(), C); this.burn(2); break;                  // ADDC A,#
      case 0x15: this.ien = 0; this.burn(1); break;                               // DIS I
      case 0x16: this.jcc(this.tflag && !(this.tflag = 0)); break;                // JTF
      case 0x17: this.a = (this.a + 1) & 0xff; this.burn(1); break;               // INC A
      case 0x20: case 0x21: { const ad = this.R(op & 1) & 0x7f; const t = this.ram[ad]; this.ram[ad] = this.a; this.a = t; this.burn(1); break; }
      case 0x23: this.a = this.fetch(); this.burn(2); break;                      // MOV A,#
      case 0x25: this.tien = 1; this.burn(1); break;                              // EN TCNTI
      case 0x26: this.jcc(!this.io.t0()); break;                                  // JNT0
      case 0x27: this.a = 0; this.burn(1); break;                                 // CLR A
      case 0x30: case 0x31: { const ad = this.R(op & 1) & 0x7f; const t = this.ram[ad]; this.ram[ad] = (t & 0xf0) | (this.a & 0x0f); this.a = (this.a & 0xf0) | (t & 0x0f); this.burn(1); break; }
      case 0x35: this.tien = 0; this.irqPendTimer = false; this.burn(1); break;   // DIS TCNTI
      case 0x36: this.jcc(!!this.io.t0()); break;                                 // JT0
      case 0x37: this.a ^= 0xff; this.burn(1); break;                             // CPL A
      case 0x39: this.p1 = this.a; this.io.p1out(this.a); this.burn(2); break;   // OUTL P1,A
      case 0x3a: this.p2 = this.a; this.io.p2out(this.a); this.burn(2); break;   // OUTL P2,A
      case 0x3c: case 0x3d: case 0x3e: case 0x3f: this.burn(2); break;            // MOVD Pp,A
      case 0x40: case 0x41: this.a |= this.ram[this.R(op & 1) & 0x7f]; this.burn(1); break;
      case 0x42: this.a = this.timer; this.burn(1); break;                        // MOV A,T
      case 0x43: this.a |= this.fetch(); this.burn(2); break;
      case 0x45: this.tmode = 2; this.t1Last = this.io.t1(); this.burn(1); break; // STRT CNT
      case 0x46: this.jcc(!this.io.t1()); break;                                  // JNT1
      case 0x47: this.a = ((this.a << 4) | (this.a >> 4)) & 0xff; this.burn(1); break; // SWAP
      case 0x50: case 0x51: this.a &= this.ram[this.R(op & 1) & 0x7f]; this.burn(1); break;
      case 0x53: this.a &= this.fetch(); this.burn(2); break;
      case 0x55: this.tmode = 1; this.prescale = 0; this.burn(1); break;         // STRT T
      case 0x56: this.jcc(!!this.io.t1()); break;                                 // JT1
      case 0x57: {                                                                // DA A
        if ((this.a & 0x0f) > 9 || (this.psw & 0x40)) { this.a += 6; if (this.a > 0xff) this.psw |= 0x80; this.a &= 0xff; }
        if ((this.a & 0xf0) > 0x90 || (this.psw & 0x80)) { this.a += 0x60; this.psw |= 0x80; this.a &= 0xff; }
        this.burn(1); break; }
      case 0x60: case 0x61: this.add(this.ram[this.R(op & 1) & 0x7f], 0); this.burn(1); break;
      case 0x62: this.timer = this.a; this.burn(1); break;                        // MOV T,A
      case 0x65: this.tmode = 0; this.burn(1); break;                             // STOP TCNT
      case 0x67: { const c = this.a & 1; this.a = (this.a >> 1) | (C << 7); this.psw = (this.psw & 0x7f) | (c << 7); this.burn(1); break; } // RRC
      case 0x70: case 0x71: this.add(this.ram[this.R(op & 1) & 0x7f], C); this.burn(1); break;
      case 0x75: this.burn(1); break;                                             // ENT0 CLK
      case 0x76: this.jcc(!!this.f1); break;                                      // JF1
      case 0x77: this.a = ((this.a >> 1) | (this.a << 7)) & 0xff; this.burn(1); break; // RR
      case 0x80: case 0x81: this.a = this.io.movxRd(this.R(op & 1)); this.burn(2); break; // MOVX A,@R
      case 0x83: this.pull(false); this.burn(2); break;                           // RET
      case 0x85: this.psw &= ~0x20; this.burn(1); break;                          // CLR F0
      case 0x86: this.jcc(this.irqLine); break;                                   // JNI
      case 0x88: this.bus |= this.fetch(); this.io.bus && this.io.bus(this.bus); this.burn(2); break;
      case 0x89: this.p1 |= this.fetch(); this.io.p1out(this.p1); this.burn(2); break;
      case 0x8a: this.p2 |= this.fetch(); this.io.p2out(this.p2); this.burn(2); break;
      case 0x8c: case 0x8d: case 0x8e: case 0x8f: this.burn(2); break;            // ORLD
      case 0x90: case 0x91: this.io.movxWr(this.R(op & 1), this.a); this.burn(2); break; // MOVX @R,A
      case 0x93: this.pull(true); this.inIrq = false; this.burn(2); break;        // RETR
      case 0x95: this.psw ^= 0x20; this.burn(1); break;                           // CPL F0
      case 0x96: this.jcc(this.a !== 0); break;                                   // JNZ
      case 0x97: this.psw &= 0x7f; this.burn(1); break;                           // CLR C
      case 0x98: this.bus &= this.fetch(); this.io.bus && this.io.bus(this.bus); this.burn(2); break;
      case 0x99: this.p1 &= this.fetch(); this.io.p1out(this.p1); this.burn(2); break;
      case 0x9a: this.p2 &= this.fetch(); this.io.p2out(this.p2); this.burn(2); break;
      case 0x9c: case 0x9d: case 0x9e: case 0x9f: this.burn(2); break;            // ANLD
      case 0xa0: case 0xa1: this.ram[this.R(op & 1) & 0x7f] = this.a; this.burn(1); break;
      case 0xa3: this.a = this.rom[((this.pc & 0xf00) | this.a) & 0x7ff]; this.burn(2); break; // MOVP A,@A
      case 0xa5: this.f1 = 0; this.burn(1); break;
      case 0xa7: this.psw ^= 0x80; this.burn(1); break;                           // CPL C
      case 0xb0: case 0xb1: { const v = this.fetch(); this.ram[this.R(op & 1) & 0x7f] = v; this.burn(2); break; }
      case 0xb3: { const t = this.rom[((this.pc & 0xf00) | this.a) & 0x7ff]; this.pc = (this.pc & 0xf00) | t; this.burn(2); break; } // JMPP @A
      case 0xb5: this.f1 ^= 1; this.burn(1); break;
      case 0xb6: this.jcc(!!(this.psw & 0x20)); break;                            // JF0
      case 0xc5: this.psw &= ~0x10; this.burn(1); break;                          // SEL RB0
      case 0xc6: this.jcc(this.a === 0); break;                                   // JZ
      case 0xc7: this.a = this.psw | 0x08; this.burn(1); break;                   // MOV A,PSW
      case 0xd0: case 0xd1: this.a ^= this.ram[this.R(op & 1) & 0x7f]; this.burn(1); break;
      case 0xd3: this.a ^= this.fetch(); this.burn(2); break;
      case 0xd5: this.psw |= 0x10; this.burn(1); break;                           // SEL RB1
      case 0xd7: this.psw = this.a | 0x08; this.burn(1); break;                   // MOV PSW,A
      case 0xe3: this.a = this.rom[(0x300 | this.a) & 0x7ff]; this.burn(2); break; // MOVP3
      case 0xe5: this.mb = 0; this.burn(1); break;
      case 0xe6: this.jcc(!C); break;                                             // JNC
      case 0xe7: this.a = ((this.a << 1) | (this.a >> 7)) & 0xff; this.burn(1); break; // RL
      case 0xf0: case 0xf1: this.a = this.ram[this.R(op & 1) & 0x7f]; this.burn(1); break;
      case 0xf5: this.mb = 1; this.burn(1); break;
      case 0xf6: this.jcc(!!C); break;                                            // JC
      case 0xf7: { const c = this.a >> 7; this.a = ((this.a << 1) | C) & 0xff; this.psw = (this.psw & 0x7f) | (c << 7); this.burn(1); break; } // RLC
      default:
        if ((op & 0x1f) === 0x04) { const ad = ((op & 0xe0) << 3) | this.fetch(); this.pc = (this.mb << 11) | ad; this.burn(2); break; } // JMP
        if ((op & 0x1f) === 0x14) { const ad = ((op & 0xe0) << 3) | this.fetch(); this.push(); this.pc = (this.mb << 11) | ad; this.burn(2); break; } // CALL
        if ((op & 0x1f) === 0x12) { this.jcc(!!(this.a & (1 << (op >> 5)))); break; } // JBb
        switch (op & 0xf8) {
          case 0x18: this.setR(r, this.R(r) + 1); this.burn(1); return;          // INC Rr
          case 0x28: { const t = this.R(r); this.setR(r, this.a); this.a = t; this.burn(1); return; }
          case 0x48: this.a |= this.R(r); this.burn(1); return;
          case 0x58: this.a &= this.R(r); this.burn(1); return;
          case 0x68: this.add(this.R(r), 0); this.burn(1); return;
          case 0x78: this.add(this.R(r), C); this.burn(1); return;
          case 0xa8: this.setR(r, this.a); this.burn(1); return;
          case 0xb8: this.setR(r, this.fetch()); this.burn(2); return;
          case 0xc8: this.setR(r, this.R(r) - 1); this.burn(1); return;
          case 0xd8: this.a ^= this.R(r); this.burn(1); return;
          case 0xe8: { const v = (this.R(r) - 1) & 0xff; this.setR(r, v); const off = this.fetch(); if (v) this.pc = ((this.pc - 1) & 0xf00) | off; this.burn(2); return; } // DJNZ
          case 0xf8: this.a = this.R(r); this.burn(1); return;
        }
        this.burn(1); // illegal -> NOP
    }
  }
}
root.MCS48 = MCS48;
if (typeof module !== 'undefined') module.exports = MCS48;
})(typeof window !== 'undefined' ? window : globalThis);

/* --- vp931.js --- */
// Philips 22VP931 laserdisc player: low-level emulation of the 8049 controller running
// at-6-1_a.bin, with the DATIC/VBI, ERP, tracking and slider behaviour modelled after
// MAME's ldvp931/laserdsc devices. The "disc" is a virtual CAV disc whose picture
// numbers map 1:1 to the frames of an MP4 (frame N = (N-1)/fps seconds).
'use strict';
(function (root) {
const MCS48 = root.MCS48 || (typeof require !== 'undefined' ? require('./mcs48.js') : null);
const US_PER_CYCLE = 15 / 11;            // 8049 @ 11 MHz, 15 clocks per machine cycle
const FIELD_US = 1e6 / 59.94;
const LINE_US = FIELD_US / 262.5;
const LEADIN = 900;
const SCAN_SLOW = 2000 / 1e6, SCAN_FAST = 4000 / 1e6;   // tracks per microsecond

class VP931 {
  constructor(rom, numFrames) {
    this.numFrames = numFrames;
    const self = this;
    this.mcu = new MCS48(rom, {
      p1in: () => (self.erp ? 0 : 0x40),
      p1out: v => self.port1w(v),
      p2in: () => (self.toPending ? 0 : 0x20) | (self.fromPending ? 0 : 0x10),
      p2out: v => { },
      t0: () => self.strobe,
      t1: () => self.trackState,
      movxRd: a => { switch (a & 0x30) { case 0x00: return 0; case 0x10: return 0; case 0x20: return self.datic; default: self.fromPending = false; return self.fromData; } },
      movxWr: (a, v) => { switch (a & 0x30) { case 0x00: self.out0w(v); break; case 0x10: self.out1w(v); break; case 0x20: break; default: self.toPending = true; self.toData = v; if (self.onDataReady) self.onDataReady(true); } }
    });
    this.reset();
  }
  reset() {
    this.mcu.reset();
    this.time = 0;                    // microseconds
    this.fieldStart = 0; this.fieldNum = 0; this.curTrack = 1;
    this.erp = 0; this.strobe = 0; this.datic = 0; this.mcuIrqOffAt = -1; this.strobeOffAt = -1;
    this.fromData = 0; this.fromPending = false; this.toData = 0; this.toPending = false;
    this.trackDir = 0; this.trackState = 0; this.trackNext = -1; this.trackPeriod = 60; this.port1 = 0xff;
    this.slider = 0; this.sliderFrac = 0;
    this.out0 = 0; this.out1 = 0; this.videoMute = true; this.audioMute = [true, true];
    this.inReset = false;
    this.evIdx = 0; this.buildFieldEvents();
    this.codes = [0, 0, 0];
    this.lastPictureShown = 0;
  }
  setReset(asserted) { if (asserted && !this.inReset) this.reset(); this.inReset = asserted; }
  // host interface (as used by Firefox / our System 1 LD board)
  dataWrite(v) { this.fromData = v & 0xff; this.fromPending = true; }
  dataRead() { if (this.toPending) { this.toPending = false; if (this.onDataReady) this.onDataReady(false); } return this.toData; }
  readyToAccept() { return !this.fromPending; }
  dataAvailable() { return this.toPending; }
  // --- MCU outputs
  out0w(v) { this.out0 = v; this.videoMute = !(v & 1); this.audioMute = [!(v & 2), !(v & 4)]; }
  out1w(v) {
    this.out1 = v;
    let speed = 0;
    if (!(v & 2)) { speed = (v & 4) ? SCAN_FAST : SCAN_SLOW; if (v & 1) speed = -speed; }
    this.slider = speed;
  }
  port1w(v) {
    const old = this.port1;
    if (v & 1) this.trackDir = 0;
    else if (this.trackDir === 0) {
      if (!(v & 4)) { this.trackDir = -1; this.trackState = 1; }
      else if (!(v & 2)) { this.trackDir = 1; this.trackState = 0; }
    }
    if (this.trackDir === 0) this.trackNext = -1;
    else if (((old ^ v) & 0x11) !== 0) { this.trackPeriod = (v & 0x10) ? 60 : 10; this.trackNext = this.time + 100; }
    this.port1 = v;
  }
  addTrack(n) { this.curTrack += n; const max = LEADIN + this.numFrames + 300; if (this.curTrack < 1) this.curTrack = 1; if (this.curTrack > max) this.curTrack = max; }
  // --- virtual disc
  vbiFor(track, field) {
    const t = track - 1 - LEADIN;
    if (t < 0) return [0, 0x88ffff, 0x88ffff];
    if (t >= this.numFrames) return [0, 0x80eeee, 0x80eeee];
    if (field === 0) { const pic = t + 1; const bcd = parseInt(String(pic), 16); const code = 0xf80000 | (bcd & 0x7ffff); return [0, code, code]; }
    return [0, 0, 0];
  }
  pictureAt() { const t = this.curTrack - 1 - LEADIN; return t < 0 ? 0 : t >= this.numFrames ? -1 : t + 1; }
  buildFieldEvents() {
    // [time offset, kind, param]
    const ev = [[0, 'vsync'], [15 * LINE_US, 'erpoff'], [16 * LINE_US - 0.01, 'fetch']];
    for (let line = 16; line <= 19; line++) for (let w = 0; w < 4; w++) ev.push([line * LINE_US + w * LINE_US / 4, 'vbi', (line << 2) | w]);
    this.fieldEvents = ev;
  }
  fieldEvent(kind, p) {
    switch (kind) {
      case 'vsync': this.erp = 1; break;
      case 'erpoff': this.erp = 0; break;
      case 'fetch':
        // normal play advances one track after the second field
        if (this.fieldNum === 1) this.addTrack(1);
        this.fieldNum ^= 1;
        this.codes = this.vbiFor(this.curTrack, this.fieldNum);
        if (this.onField) this.onField(this.curTrack, this.fieldNum);
        break;
      case 'vbi': {
        const line = p >> 2, w = p & 3; const code = line <= 18 ? this.codes[line - 16] : 0;
        if (w === 0) { this.mcu.irqLine = true; this.mcuIrqOffAt = this.time + 5.58; }
        else if (code) { this.datic = (code >> (8 * (3 - w))) & 0xff; this.strobe = 1; this.strobeOffAt = this.time + 5; }
        break;
      }
    }
  }
  // run for us microseconds
  advance(us) {
    const end = this.time + us;
    while (this.time < end) {
      // next scheduled event
      const fe = this.fieldEvents[this.evIdx];
      let tNext = this.fieldStart + fe[0], kind = 0;
      if (this.mcuIrqOffAt >= 0 && this.mcuIrqOffAt < tNext) { tNext = this.mcuIrqOffAt; kind = 1; }
      if (this.strobeOffAt >= 0 && this.strobeOffAt < tNext) { tNext = this.strobeOffAt; kind = 2; }
      if (this.trackNext >= 0 && this.trackNext < tNext) { tNext = this.trackNext; kind = 3; }
      if (tNext > end) tNext = end, kind = -1;
      // run MCU until tNext
      if (!this.inReset) {
        while (this.time < tNext) { const c0 = this.mcu.cycles; this.mcu.step(); this.time += (this.mcu.cycles - c0) * US_PER_CYCLE; }
      } else this.time = tNext;
      // slider movement
      if (this.slider) { this.sliderFrac += this.slider * (this.time - (this.lastSlide || this.time)); const n = Math.trunc(this.sliderFrac); if (n) { this.addTrack(n); this.sliderFrac -= n; } }
      this.lastSlide = this.time;
      switch (kind) {
        case 0: this.fieldEvent(fe[1], fe[2]); this.evIdx++; if (this.evIdx >= this.fieldEvents.length) { this.evIdx = 0; this.fieldStart += FIELD_US; } break;
        case 1: this.mcu.irqLine = false; this.mcuIrqOffAt = -1; break;
        case 2: this.strobe = 0; this.strobeOffAt = -1; break;
        case 3:
          this.trackState ^= 1;
          if ((this.trackDir < 0 && !this.trackState) || (this.trackDir > 0 && this.trackState)) this.addTrack(this.trackDir);
          this.trackNext = this.trackDir ? this.trackNext + this.trackPeriod : -1;
          break;
      }
    }
  }
}
root.VP931 = VP931;
if (typeof module !== 'undefined') module.exports = VP931;
})(typeof window !== 'undefined' ? window : globalThis);

/* --- system1.js --- */
// Atari System 1 (LSI/TTL motherboard) + Playland laserdisc board.
// Ties together the M68010, 6502, YM2151, POKEY and the Philips 22VP931 (8049 LLE).
'use strict';
(function (root) {
const M68K = root.M68K || require('./m68k.js');
const M6502 = root.M6502 || require('./m6502.js');
const YM2151 = root.YM2151 || require('./ym2151.js');
const POKEY = root.POKEY || require('./pokey.js');
if (!root.MCS48 && typeof require !== 'undefined') root.MCS48 = require('./mcs48.js');
const VP931 = root.VP931 || require('./vp931.js');

const ZT = [0x0, 0x3, 0x4, 0x5, 0x6, 0x7, 0x8, 0x9, 0xa, 0xb, 0xc, 0xd, 0xe, 0xf, 0x10, 0x11];
const W = 336, H = 240, LINES = 262, CPU_LINE = 456, SND_LINE = 114;
const LINE_US = 456 / 7.15909;               // 63.69 us
const YM_RATE = 3579545 / 64;

class System1 {
  constructor(roms, opt) {
    opt = opt || {};
    this.roms = roms;
    this.mainrom = new Uint8Array(0x88000);
    this.mainrom.set(roms.bios, 0);
    this.mainrom.set(roms.cart, 0x10000);
    this.ram = new Uint8Array(0x2000);
    this.cartram = new Uint8Array(0x100000);
    this.pfram = new Uint16Array(0x1000);
    this.moram = new Uint16Array(0x800);
    this.alram = new Uint16Array(0x800);
    this.palram = new Uint16Array(0x400);
    this.pal32 = new Uint32Array(0x400);
    this.eeprom = opt.eeprom || new Uint8Array(512).fill(0xff);
    this.eeUnlocked = false;
    this.sndram = new Uint8Array(0x1000);
    this.sndrom = roms.sound;                  // 64K image, valid from 0x4000
    this.xscroll = 0; this.yscroll = 0; this.priority = 0; this.bank = 0; this.vblankIrq = false;
    this.soundlatch = 0; this.soundPending = false; this.mainlatch = 0; this.mainPending = false;
    this.outlatch = 0; this.adcValue = 0xff; this.watchdog = 0;
    this.inputs = { joy: 0, b1: 0, b2: 0, coin1: 0, coin2: 0, coin3: 0, service: 0 };
    this.ldCtrl = 0; this.frame = 0; this.line = 0;
    this.decodeGfx();
    const self = this;
    this.cpu = new M68K({
      r8: a => self.r8(a), r16: a => self.r16(a), w8: (a, v) => self.w8(a, v), w16: (a, v) => self.w16(a, v)
    });
    this.scpu = new M6502({ r8: a => self.sr8(a), w8: (a, v) => self.sw8(a, v) });
    this.ym = new YM2151(3579545);
    this.ym.onIRQ = st => self.scpu.setIRQ(st);
    this.pokey = new POKEY(1789772);
    this.ld = new VP931(roms.vp931, opt.ldFrames || 4699);
    this.ld.onDataReady = () => self.updIRQ();
    // audio buffers (chip rate)
    this.abufL = new Float32Array(4096); this.abufR = new Float32Array(4096); this.aN = 0; this.ymFrac = 0;
    this.sndReset = true; this.ymReset = true;
    this.fb = new Uint32Array(W * H);       // RGBA (little endian ABGR)
    this.key = new Uint8Array(W * H);
    this.reset();
  }
  reset() {
    this.bank = 0; this.applyBank(0, true);
    this.cpu.reset();
    this.scpu.reset();
    this.ld.reset(); this.ld.setReset(true);
    this.watchdog = 0;
  }
  // ---------------------------------------------------------------- graphics decode
  decodeGfx() {
    const t = this.roms.tiles;                 // 0x100000 region, NOT yet inverted
    const prom1 = this.roms.prom1, prom2 = this.roms.prom2;
    // bank_gfx assignment as in MAME decode_gfx/get_bank, 4bpp/5bpp/6bpp
    this.gfx = {}; // key bpp*8+bank -> Uint8Array pens (4096 tiles)
    const getGfx = (bpp, bankIdx) => {
      const k = bpp * 8 + bankIdx; if (this.gfx[k]) return this.gfx[k];
      const base = 0x80000 * (bankIdx - 1); if (base >= t.length) return null;
      const pens = new Uint8Array(4096 * 64);
      for (let c = 0; c < 4096; c++) for (let y = 0; y < 8; y++) for (let p = 0; p < bpp; p++) {
        const byte = (~t[base + p * 0x10000 + c * 8 + y]) & 0xff;       // ROMREGION_INVERT
        for (let x = 0; x < 8; x++) if (byte & (0x80 >> x)) pens[c * 64 + y * 8 + x] |= 1 << p;
      }
      pens.bpp = bpp; this.gfx[k] = pens; return pens;
    };
    const bankOf = (p1, p2) => {
      if (!(p1 & 0x10)) return 1; if (!(p1 & 0x20)) return 2; if (!(p1 & 0x40)) return 3; if (!(p1 & 0x80)) return 4;
      if (!(p2 & 0x40)) return 5; if (!(p2 & 0x80)) return (p2 & 0x08) ? 6 : 7; return 0;
    };
    this.pfLook = []; this.moLook = [];
    for (let obj = 0; obj < 2; obj++) for (let i = 0; i < 256; i++) {
      const p1 = prom1[obj * 256 + i], p2 = prom2[obj * 256 + i];
      let bpp = 4; if (p2 & 0x10) { bpp = 5; if (p2 & 0x20) bpp = 6; }
      let off = p1 & 0x0f, bk = bankOf(p1, p2), gfx = bk ? getGfx(bpp, bk) : null;
      if (obj === 0) {
        let color = ((~p2) & 0x0f) >> (bpp - 4);
        if (!gfx) { gfx = getGfx(4, 1); off = 0; color = 0; }
        this.pfLook.push({ gfx, off, base: (0x20 + (color << (bpp - 3))) * 8 });
      } else {
        const color = ((~p2) & 0x07) >> (bpp - 4);
        this.moLook.push({ gfx: gfx || getGfx(4, 1), off, base: 0x100 + (color << 1) * 8 });
      }
    }
    // alpha 2bpp
    const al = this.roms.alpha; this.alPens = new Uint8Array((al.length / 16) * 64);
    for (let c = 0; c < al.length / 16; c++) for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const bo = [0, 1, 2, 3, 8, 9, 10, 11][x]; const row = c * 16 + y * 2;
      const bit = o => (al[row + (o >> 3)] >> (7 - (o & 7))) & 1;
      this.alPens[c * 64 + y * 8 + x] = (bit(bo) << 1) | bit(bo + 4);
    }
  }
  // ---------------------------------------------------------------- main CPU bus
  r16(a) {
    if (a < 0x88000) return (this.mainrom[a] << 8) | this.mainrom[a + 1];
    if (a >= 0x400000 && a < 0x402000) { a -= 0x400000; return (this.ram[a] << 8) | this.ram[a + 1]; }
    if (a >= 0x900000 && a < 0xa00000) {
      if (a >= 0x9f0000 && a < 0x9f0004) return 0xff00 | this.ldRead(a);
      a -= 0x900000; return (this.cartram[a] << 8) | this.cartram[a + 1];
    }
    if (a >= 0xa00000 && a < 0xa02000) return this.pfram[(a - 0xa00000) >> 1];
    if (a >= 0xa02000 && a < 0xa03000) return this.moram[(a - 0xa02000) >> 1];
    if (a >= 0xa03000 && a < 0xa04000) return this.alram[(a - 0xa03000) >> 1];
    if (a >= 0xb00000 && a < 0xb00800) return this.palram[(a - 0xb00000) >> 1];
    if (a === 0x2e0000) return 0;
    if (a >= 0xf00000 && a < 0xf00400) return 0xff00 | this.eeprom[(a - 0xf00000) >> 1];
    if (a >= 0xf20000 && a < 0xf20008) return 0xffff;
    if (a >= 0xf40000 && a < 0xf40020) return 0xff00 | this.adcValue;
    if (a === 0xf60000 || a === 0xf60002) return this.switches();
    if (a === 0xfc0000) { const v = this.mainlatch; this.mainPending = false; this.updIRQ(); return 0xff00 | v; }
    return 0xffff;
  }
  r8(a) {
    if (a < 0x88000) return this.mainrom[a];
    if (a >= 0x400000 && a < 0x402000) return this.ram[a - 0x400000];
    if (a >= 0x900000 && a < 0xa00000 && !(a >= 0x9f0000 && a < 0x9f0004)) return this.cartram[a - 0x900000];
    const w = this.r16(a & ~1); return (a & 1) ? w & 0xff : w >> 8;
  }
  w16(a, v) {
    if (a >= 0x400000 && a < 0x402000) { a -= 0x400000; this.ram[a] = v >> 8; this.ram[a + 1] = v; return; }
    if (a >= 0x900000 && a < 0xa00000) {
      if (a >= 0x9f0000 && a < 0x9f0004) { this.ldWrite(a, v & 0xff); return; }
      a -= 0x900000; this.cartram[a] = v >> 8; this.cartram[a + 1] = v; return;
    }
    if (a >= 0xa00000 && a < 0xa02000) { this.pfram[(a - 0xa00000) >> 1] = v; return; }
    if (a >= 0xa02000 && a < 0xa03000) { this.moram[(a - 0xa02000) >> 1] = v; return; }
    if (a >= 0xa03000 && a < 0xa04000) { this.alram[(a - 0xa03000) >> 1] = v; return; }
    if (a >= 0xb00000 && a < 0xb00800) { const i = (a - 0xb00000) >> 1; this.palram[i] = v; this.palUpd(i); return; }
    switch (a) {
      case 0x800000: this.xscroll = v & 0x1ff; return;
      case 0x820000: this.yscroll = v & 0x1ff; return;
      case 0x840000: this.priority = v & 0xff; return;
      case 0x860000: this.applyBank(v & 0xff); return;
      case 0x880000: this.watchdog = 0; return;
      case 0x8a0000: this.vblankIrq = false; this.updIRQ(); return;
      case 0x8c0000: this.eeUnlocked = true; return;
      case 0xfe0000: case 0xf80000: this.soundWrite(v & 0xff); return;
    }
    if (a >= 0xf00000 && a < 0xf00400) { if (this.eeUnlocked) { this.eeprom[(a - 0xf00000) >> 1] = v & 0xff; this.eeUnlocked = false; this.eeDirty = true; } return; }
    if (a >= 0xf40000 && a < 0xf40020) { this.adcStart(((a - 0xf40000) >> 1) & 7); return; }
  }
  w8(a, v) {
    if (a >= 0x400000 && a < 0x402000) { this.ram[a - 0x400000] = v; return; }
    if (a >= 0x900000 && a < 0xa00000 && !(a >= 0x9f0000 && a < 0x9f0004)) { this.cartram[a - 0x900000] = v; return; }
    // word-wide devices: byte writes land on the addressed lane
    if ((a >= 0xa00000 && a < 0xa04000) || (a >= 0xb00000 && a < 0xb00800)) {
      const w = this.r16(a & ~1); this.w16(a & ~1, (a & 1) ? (w & 0xff00) | v : (w & 0xff) | (v << 8)); return;
    }
    this.w16(a & ~1, (v << 8) | v);
  }
  switches() {
    const i = this.inputs;
    let v = 0xff00;
    if (!i.b1) v |= 1; if (!i.b2) v |= 2; v |= 0x0c;
    if (!(this.line >= H)) v |= 0x10;            // VBLANK active low
    v |= 0x20;
    if (!i.service) v |= 0x40;
    if (this.soundPending) v |= 0x80;
    return v;
  }
  adcStart(ch) {
    const j = this.inputs.joy;  // bit0 right, bit1 left, bit2 down, bit3 up
    this.adcValue = ch < 4 ? ((j >> ch) & 1 ? 0xf0 : 0x00) : 0xff;
  }
  applyBank(v, force) {
    const diff = this.bank ^ v;
    if ((diff & 0x80) || force) {
      if (!(v & 0x80)) { this.sndReset = true; this.outlatch = 0; this.ymReset = true; this.mainPending = false; }
      else if (this.sndReset) { this.sndReset = false; this.scpu.reset(); }
    }
    this.bank = v;
  }
  palUpd(i) {
    const raw = this.palram[i]; const z = ZT[(raw >> 12) & 15];
    const r = ((raw >> 8) & 15) * z, g = ((raw >> 4) & 15) * z, b = (raw & 15) * z;
    this.pal32[i] = 0xff000000 | (b << 16) | (g << 8) | r;
  }
  soundWrite(v) { this.soundlatch = v; if (!this.soundPending) { this.soundPending = true; this.scpu.setNMI(true); } }
  updIRQ() {
    let l = 0;
    if ((this.ldCtrl & 0x10) && this.ld.dataAvailable()) l = 1;
    if (this.vblankIrq) l = 4;
    if (this.mainPending) l = 6;
    this.cpu.setIRQ(l);
  }
  // ---------------------------------------------------------------- laserdisc board
  ldRead(a) {
    if ((a & 3) === 1 || (a & 3) === 0) { const v = this.ld.dataRead(); this.updIRQ(); return v; }
    return (this.ld.dataAvailable() ? 0x80 : 0) | (this.ld.readyToAccept() ? 0x40 : 0) | (this.ld.videoMute ? 0x20 : 0);
  }
  ldWrite(a, v) {
    if ((a & 3) <= 1) { this.ld.dataWrite(v); return; }
    this.ldCtrl = v; this.ld.setReset(!(v & 1)); this.updIRQ();
  }
  // ---------------------------------------------------------------- sound CPU bus
  sr8(a) {
    if (a < 0x1000 || (a >= 0x2000 && a < 0x3000)) return this.sndram[a & 0xfff];
    if (a >= 0x4000) return this.sndrom[a];
    if ((a & 0x1870) === 0x1800) return this.ym.readStatus();
    if ((a & 0x1870) === 0x1810) { this.soundPending = false; this.scpu.setNMI(false); return this.soundlatch; }
    if ((a & 0x1870) === 0x1820) {
      const i = this.inputs;
      let v = (i.coin1 ? 0 : 1) | (i.coin2 ? 0 : 2) | (i.coin3 ? 0 : 4);
      if (this.soundPending) v |= 0x08; if (this.mainPending) v |= 0x10;
      v |= 0x80; if (i.service) v ^= 0x80;
      return v;
    }
    if ((a & 0x1870) === 0x1870) return this.pokey.read(a & 15);
    return 0xff;
  }
  sw8(a, v) {
    if (a < 0x1000 || (a >= 0x2000 && a < 0x3000)) { this.sndram[a & 0xfff] = v; return; }
    if ((a & 0x1870) === 0x1800) { if (!this.ymReset) this.ym.write(a & 1, v); return; }
    if ((a & 0x1870) === 0x1810) { this.mainlatch = v; this.mainPending = true; this.updIRQ(); return; }
    if ((a & 0x1870) === 0x1820) {
      const n = a & 7; this.outlatch = (this.outlatch & ~(1 << n)) | ((v & 1) << n);
      if (n === 0) { const run = !!(v & 1); if (run && this.ymReset) { this.ymReset = false; } else if (!run && !this.ymReset) { this.ymReset = true; this.ym = this.resetYM(); } }
      return;
    }
    if ((a & 0x1870) === 0x1870) { this.pokey.write(a & 15, v); return; }
  }
  resetYM() { const y = new YM2151(3579545); y.onIRQ = st => this.scpu.setIRQ(st); this.scpu.setIRQ(false); return y; }
  // ---------------------------------------------------------------- run one video frame
  runFrame() {
    for (let line = 0; line < LINES; line++) {
      this.line = line;
      if (line === H) { this.vblankIrq = true; this.updIRQ(); this.render(); if (++this.watchdog > 8) { this.watchdog = 0; this.reset(); } }
      this.cpu.run(CPU_LINE);
      if (!this.sndReset) this.scpu.run(SND_LINE);
      // audio + YM timers at chip rate
      this.ymFrac += YM_RATE * LINE_US / 1e6;
      let n = this.ymFrac | 0; this.ymFrac -= n;
      if (this.aN + n > this.abufL.length) this.aN = 0;   // nobody consumed audio: drop it, keep timers running
      if (n > 0) {
        if (!this.ymReset) this.ym.generate(this.abufL, this.abufR, this.aN, n); else { this.abufL.fill(0, this.aN, this.aN + n); this.abufR.fill(0, this.aN, this.aN + n); }
        if (!this.pokeyMono) this.pokeyMono = new Float32Array(4096);
        this.pokeyMono.fill(0, this.aN, this.aN + n);
        this.pokey.generate(this.pokeyMono, this.aN, n, YM_RATE, 0.5);
        for (let k = this.aN; k < this.aN + n; k++) { this.abufL[k] = this.abufL[k] * 0.55 + this.pokeyMono[k]; this.abufR[k] = this.abufR[k] * 0.55 + this.pokeyMono[k]; }
        this.aN += n;
      }
      this.ld.advance(LINE_US);
      this.updIRQ();
    }
    this.frame++;
  }
  takeAudio() { const n = this.aN; this.aN = 0; return [this.abufL.subarray(0, n), this.abufR.subarray(0, n)]; }
  // ---------------------------------------------------------------- video
  render() {
    const fb = this.fb, key = this.key, pal = this.pal32;
    const idx = this.idxBuf || (this.idxBuf = new Uint16Array(W * H));
    const src = this.srcBuf || (this.srcBuf = new Uint8Array(W * H)); // 0 pf pen0 (key), 1 pf, 2 mo, 3 alpha
    // playfield
    const pfBank = (this.bank >> 2) & 1;
    for (let y = 0; y < H; y++) {
      const sy = (y + this.yscroll) & 511, ty = sy >> 3, py = sy & 7;
      for (let x = 0; x < W; x++) {
        const sx = (x + this.xscroll) & 511, tx = sx >> 3;
        const d = this.pfram[(ty & 63) * 64 + (tx & 63)];
        const lk = this.pfLook[((d >> 8) & 0x7f) | (pfBank << 7)];
        const code = ((lk.off << 8) | (d & 0xff)) & 4095;
        let px = sx & 7; if (d & 0x8000) px = 7 - px;
        const pen = lk.gfx[code * 64 + py * 8 + px];
        const o = y * W + x; idx[o] = lk.base + pen; src[o] = pen ? 1 : 0;
      }
    }
    // motion objects (linked list from entry 0 of the active bank)
    const mb = ((this.bank >> 3) & 7) * 256; const mo = this.moram;
    const list = []; const seen = new Uint8Array(64); let link = 0;
    while (!seen[link] && list.length < 64) { seen[link] = 1; list.push(link); link = mo[mb + 192 + link] & 63; }
    for (let li = list.length - 1; li >= 0; li--) {
      const e = list[li];
      const w0 = mo[mb + e], w1 = mo[mb + 64 + e], w2 = mo[mb + 128 + e];
      if (w1 === 0xffff) continue;
      const lk = this.moLook[w1 >> 8];
      let code = ((lk.off << 8) | (w1 & 0xff)) & 4095;
      const h = (w0 & 15) + 1, hflip = w0 & 0x8000, prio = w2 & 0x8000;
      let xpos = (w2 >> 5) & 0x1ff; if (xpos >= 456) xpos -= 512;
      let ypos = (-((w0 >> 5) & 0x1ff) - 256 - h * 8) & 0x1ff; if (ypos >= LINES) ypos -= 512;
      for (let ty = 0; ty < h; ty++, code++) {
        const sy0 = ypos + ty * 8; if (sy0 <= -8 || sy0 >= H) continue;
        for (let py = 0; py < 8; py++) {
          const y = sy0 + py; if (y < 0 || y >= H) continue;
          for (let px = 0; px < 8; px++) {
            const x = xpos + px; if (x < 0 || x >= W) continue;
            const pen = lk.gfx[code * 64 + py * 8 + (hflip ? 7 - px : px)];
            if (!pen) continue;
            const o = y * W + x; const pf = idx[o];
            if (prio) { if ((pen & 15) !== 1) { idx[o] = 0x300 + ((pf & 15) << 4) + (pen & 15); src[o] = 2; } }
            else if ((pf & 0xf8) !== 0 || !(this.priority & (1 << (pf & 7)))) { idx[o] = lk.base + pen; src[o] = 2; }
          }
        }
      }
    }
    // alphanumerics
    const abank = (this.bank & 1) << 10;
    for (let ty = 0; ty < 30; ty++) for (let tx = 0; tx < 42; tx++) {
      const d = this.alram[ty * 64 + tx]; const code = ((d & 0x3ff) | abank) % (this.alPens.length >> 6);
      const color = (d >> 10) & 7, opaque = d & 0x2000;
      for (let py = 0; py < 8; py++) for (let px = 0; px < 8; px++) {
        const pen = this.alPens[code * 64 + py * 8 + px];
        if (!pen && !opaque) continue;
        const o = (ty * 8 + py) * W + tx * 8 + px; idx[o] = color * 4 + pen; src[o] = 3;
      }
    }
    const genlock = (this.ldCtrl & 0x08) && !this.ld.videoMute && !this.ld.inReset;
    for (let o = 0; o < W * H; o++) {
      if (src[o] === 0) { key[o] = 1; fb[o] = genlock ? 0x00000000 : 0xff000000; }
      else { key[o] = 0; fb[o] = pal[idx[o]]; }
    }
    this.frameReady = true;
  }
}
System1.W = W; System1.H = H;
root.System1 = System1;
if (typeof module !== 'undefined') module.exports = System1;
})(typeof window !== 'undefined' ? window : globalThis);

  return window;
})();
async function drvPlayland(lib, set, env) {
  const res = { missing: [], loaded: [] };
  const find = n => {
    for (const s of [set, 'playland', 'atarisy1']) { if (!lib.sets[s]) continue; const r = lib.sets[s].find(x => x.name.toLowerCase() === n); if (r) return r; }
    for (const k in lib.sets) { const r = lib.sets[k].find(x => x.name.toLowerCase() === n); if (r) return r; }
    return null;
  };
  const get = async n => { const r = find(n.toLowerCase()); if (!r) { res.missing.push(n); return null; } res.loaded.push(n); return await lib.get(r); };
  const inter = (a, b) => { const o = new Uint8Array(a.length * 2); for (let i = 0; i < a.length; i++) { o[2 * i] = a[i]; o[2 * i + 1] = b[i]; } return o; };
  /* BIOS: el set elige la placa madre (TTL rev. 2 por defecto, como el emulador de prueba) */
  const BIOS = { playland: ['136032.205.l13', '136032.206.l12'], playlandt1: ['136032.105.l13', '136032.106.l12'], playlandl: ['136032.114.j11', '136032.115.j10'] }[set] || ['136032.205.l13', '136032.206.l12'];
  const R = {};
  for (const n of ['136099.101', '136099.102', '136099.201', '136099.202', '136099.203', '136099.204', '136099.301', '136099.302', '136099.401', '136099.402', 'at-6-1_a.bin', '136032.104.f5', BIOS[0], BIOS[1]]) R[n] = await get(n);
  if (res.missing.length) throw new Error('Faltan ROMs de Playland: ' + res.missing.join(', '));
  const cart = inter(R['136099.101'], R['136099.102']);
  const sound = new Uint8Array(0x10000); sound.set(R['136099.401'], 0x8000); sound.set(R['136099.402'], 0xC000);
  const tiles = new Uint8Array(0x100000).fill(0xFF); for (let p = 0; p < 4; p++) tiles.set(R['136099.' + (201 + p)], p * 0x10000);
  const roms = { bios: inter(R[BIOS[0]], R[BIOS[1]]), cart, sound, tiles, prom1: R['136099.301'], prom2: R['136099.302'], alpha: R['136032.104.f5'], vp931: R['at-6-1_a.bin'] };
  /* EEPROM del récord: en save/nvram.json */
  let ee = null; try { const s = localStorage.getItem('ddn.nv.playland'); if (s) ee = new Uint8Array(JSON.parse(s)); } catch (e) {}
  const sys = new PLAYLAND_CORE.System1(roms, { eeprom: ee || undefined });
  const W = PLAYLAND_CORE.System1.W, H = PLAYLAND_CORE.System1.H;
  /* audio: el System 1 sale a clock/64 (55.93 kHz) estéreo → mono a la frecuencia del host */
  const RING = 1 << 15, ring = new Float32Array(RING); let rw = 0, rr = 0, frac = 0; const step = (3579545 / 64) / env.sampleRate;
  /* estado del 22VP931 para el renderer mp4: cuadro N = (N-1)/30 s (offset 1 en game.ini) */
  const picHist = [];
  const ldp = { status: LDP_PAUSED, frame: 1, frac: 0, fps: 30, target: 0, audio1: false, audio2: false };
  let show = false;
  const inp = { u: 0, d: 0, l: 0, r: 0, b1: 0, b2: 0 }, pad = { u: 0, d: 0, l: 0, r: 0, b1: 0, b2: 0 };
  const updJoy = () => {
    const I = sys.inputs, o = k => inp[k] | pad[k];
    I.joy = (o('r') ? 1 : 0) | (o('l') ? 2 : 0) | (o('d') ? 4 : 0) | (o('u') ? 8 : 0); I.b1 = o('b1'); I.b2 = o('b2');
  };
  let eeSave = 0;
  const G = {
    name: set, fps: 30, ldp, res, ow: W, oh: H,
    get videoBlank() { return !show; },
    runField() {
      sys.runFrame();
      const [L, Rr] = sys.takeAudio();
      for (let i = 0; i < L.length; i++) { if (((rw + 1) & (RING - 1)) === rr) break; ring[rw] = (L[i] + Rr[i]) * 1.1; rw = (rw + 1) & (RING - 1); }
      const ld = sys.ld, pic = ld.pictureAt();
      picHist.push(pic); if (picHist.length > 8) picHist.shift();
      show = pic > 0 && !ld.videoMute && !ld.inReset && !!(sys.ldCtrl & 8);
      const d = pic - picHist[0];
      ldp.frame = pic > 0 ? pic : 1;
      ldp.status = show && picHist.length >= 8 && d >= 3 && d <= 6 ? LDP_PLAYING : LDP_PAUSED;
      const mute = !show || !(sys.ldCtrl & 6);
      ldp.audio1 = !mute && !ld.audioMute[0]; ldp.audio2 = !mute && !ld.audioMute[1];
      if (sys.eeDirty && ++eeSave > 30) { sys.eeDirty = false; eeSave = 0; try { localStorage.setItem('ddn.nv.playland', JSON.stringify(Array.from(sys.eeprom))); } catch (e) {} }
    },
    input(sw, dn) {
      const v = dn ? 1 : 0, I = sys.inputs;
      switch (sw) {
        case SW.UP: inp.u = v; updJoy(); break; case SW.DOWN: inp.d = v; updJoy(); break;
        case SW.LEFT: inp.l = v; updJoy(); break; case SW.RIGHT: inp.r = v; updJoy(); break;
        /* Botón 1 = 1P start / disparar / rebotar · Botón 2 = 2P start / BOO BLAST / súper rebote */
        case SW.BUTTON1: case SW.START1: inp.b1 = v; updJoy(); break;
        case SW.BUTTON2: case SW.START2: inp.b2 = v; updJoy(); break;
        case SW.COIN1: I.coin1 = v; break; case SW.COIN2: I.coin2 = v; break;
        case SW.TEST: case SW.SERVICE: if (dn) I.service ^= 1; break;
      }
    },
    gamepad(seat, gp) {
      if (seat) return;
      const ax = gp.axes || [], bt = i => !!(gp.buttons[i] && gp.buttons[i].pressed);
      pad.r = (ax[0] > 0.4 || bt(15)) ? 1 : 0; pad.l = (ax[0] < -0.4 || bt(14)) ? 1 : 0;
      pad.d = (ax[1] > 0.4 || bt(13)) ? 1 : 0; pad.u = (ax[1] < -0.4 || bt(12)) ? 1 : 0;
      pad.b1 = bt(0) ? 1 : 0; pad.b2 = bt(1) ? 1 : 0; updJoy();
    },
    draw(buf) { buf.set(sys.fb); },
    sample() {
      if (((rw - rr) & (RING - 1)) < 2) return 0;
      const a = ring[rr], b = ring[(rr + 1) & (RING - 1)], s = a + (b - a) * frac;
      frac += step; while (frac >= 1) { frac -= 1; rr = (rr + 1) & (RING - 1); }
      return s;
    },
    status() {
      const ld = sys.ld;
      return '68010 ' + sys.cpu.pc.toString(16) + ' · 6502 ' + sys.scpu.pc.toString(16) + ' · 22VP931 cuadro ' + ld.pictureAt() + ' pista ' + ld.curTrack + (sys.inputs.service ? ' · AUTOTEST' : '');
    },
    dbg: sys
  };
  return G;
}
DRIVERS.playland = drvPlayland;

;
