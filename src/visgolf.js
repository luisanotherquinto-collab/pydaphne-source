/* Atari Golf Trainer / "Visual Golf" (1984, laserdisc): de las ROMs reales del prototipo (código incompleto)
   a juego terminado (visgolfr, restauración de Luis). Núcleo: el modelo de máquina de su emulador de prueba
   (6502 + RAM compartida del AUX + alfanuméricos de System 1 + playfield + 22VP931 HLE), en su propio ámbito. */
const VISGOLF_CORE = (function () {
  const window = {}; const module = undefined; const require = undefined;

// Núcleo 6502 NMOS (con modo decimal) — Visual Golf / Atari LD 6502
// rd(a) / wr(a,v) son callbacks del bus.
(function (root) {
function CPU6502(rd, wr) {
  this.rd = rd; this.wr = wr;
  this.a = 0; this.x = 0; this.y = 0; this.s = 0xfd; this.pc = 0;
  this.c = 0; this.z = 0; this.i = 1; this.d = 0; this.v = 0; this.n = 0;
  this.cycles = 0; this.nmiPending = false; this.irqLine = false;
}
var P = CPU6502.prototype;
P.getP = function (b) { return (this.n << 7) | (this.v << 6) | 0x20 | (b ? 0x10 : 0) | (this.d << 3) | (this.i << 2) | (this.z ? 0 : 0) | ((this.zf ? 1 : 0) << 1) | this.c; };
P.setP = function (p) { this.n = (p >> 7) & 1; this.v = (p >> 6) & 1; this.d = (p >> 3) & 1; this.i = (p >> 2) & 1; this.zf = (p >> 1) & 1; this.c = p & 1; };
P.nz = function (v) { this.zf = (v & 0xff) === 0 ? 1 : 0; this.n = (v >> 7) & 1; return v & 0xff; };
P.push = function (v) { this.wr(0x100 | this.s, v & 0xff); this.s = (this.s - 1) & 0xff; };
P.pop = function () { this.s = (this.s + 1) & 0xff; return this.rd(0x100 | this.s); };
P.rw = function (a) { return this.rd(a) | (this.rd((a + 1) & 0xffff) << 8); };
P.reset = function () { this.pc = this.rw(0xfffc); this.s = 0xfd; this.i = 1; this.d = 0; this.zf = 0; };
P.nmi = function () { this.push(this.pc >> 8); this.push(this.pc); this.push(this.getP(0)); this.i = 1; this.pc = this.rw(0xfffa); this.cycles += 7; };
P.irq = function () { this.push(this.pc >> 8); this.push(this.pc); this.push(this.getP(0)); this.i = 1; this.pc = this.rw(0xfffe); this.cycles += 7; };
P.adc = function (m) {
  var a = this.a, c = this.c, r;
  if (this.d) {
    var lo = (a & 0x0f) + (m & 0x0f) + c; var hi = (a & 0xf0) + (m & 0xf0);
    if (lo > 9) { lo += 6; }
    if (lo > 0x0f) hi += 0x10;
    this.zf = ((a + m + c) & 0xff) === 0 ? 1 : 0;
    this.n = (hi >> 7) & 1;
    this.v = (~(a ^ m) & (a ^ hi) & 0x80) ? 1 : 0;
    if (hi > 0x90) hi += 0x60;
    this.c = hi > 0xff ? 1 : 0;
    this.a = ((lo & 0x0f) | (hi & 0xf0)) & 0xff;
  } else {
    r = a + m + c; this.v = (~(a ^ m) & (a ^ r) & 0x80) ? 1 : 0; this.c = r > 0xff ? 1 : 0; this.a = this.nz(r);
  }
};
P.sbc = function (m) {
  var a = this.a, c = this.c, r = a - m - (1 - c);
  this.v = ((a ^ m) & (a ^ r) & 0x80) ? 1 : 0;
  if (this.d) {
    var lo = (a & 0x0f) - (m & 0x0f) - (1 - c); var hi = (a & 0xf0) - (m & 0xf0);
    if (lo & 0x10) { lo -= 6; hi -= 0x10; }
    if (hi & 0x100) hi -= 0x60;
    this.c = r >= 0 ? 1 : 0; this.nz(r); this.a = ((lo & 0x0f) | (hi & 0xf0)) & 0xff;
  } else { this.c = r >= 0 ? 1 : 0; this.a = this.nz(r); }
};
P.cmp = function (r, m) { var t = r - m; this.c = t >= 0 ? 1 : 0; this.nz(t); };
P.step = function () {
  if (this.nmiPending) { this.nmiPending = false; this.nmi(); }
  else if (this.irqLine && !this.i) { this.irq(); }
  var rd = this.rd, pc = this.pc, op = rd(pc), a, t, b;
  pc = (pc + 1) & 0xffff;
  var self = this;
  function imm() { a = pc; pc = (pc + 1) & 0xffff; }
  function zp() { a = rd(pc); pc = (pc + 1) & 0xffff; }
  function zpx() { a = (rd(pc) + self.x) & 0xff; pc = (pc + 1) & 0xffff; }
  function zpy() { a = (rd(pc) + self.y) & 0xff; pc = (pc + 1) & 0xffff; }
  function ab() { a = rd(pc) | (rd((pc + 1) & 0xffff) << 8); pc = (pc + 2) & 0xffff; }
  function abx() { t = rd(pc) | (rd((pc + 1) & 0xffff) << 8); a = (t + self.x) & 0xffff; pc = (pc + 2) & 0xffff; }
  function aby() { t = rd(pc) | (rd((pc + 1) & 0xffff) << 8); a = (t + self.y) & 0xffff; pc = (pc + 2) & 0xffff; }
  function inx() { t = (rd(pc) + self.x) & 0xff; a = rd(t) | (rd((t + 1) & 0xff) << 8); pc = (pc + 1) & 0xffff; }
  function iny() { t = rd(pc); a = ((rd(t) | (rd((t + 1) & 0xff) << 8)) + self.y) & 0xffff; pc = (pc + 1) & 0xffff; }
  function br(cond) { var o = rd(pc); pc = (pc + 1) & 0xffff; if (cond) { pc = (pc + (o < 128 ? o : o - 256)) & 0xffff; self.cycles++; } }
  var cyc = CYC[op];
  switch (op) {
    // LDA
    case 0xa9: imm(); this.a = this.nz(rd(a)); break; case 0xa5: zp(); this.a = this.nz(rd(a)); break;
    case 0xb5: zpx(); this.a = this.nz(rd(a)); break; case 0xad: ab(); this.a = this.nz(rd(a)); break;
    case 0xbd: abx(); this.a = this.nz(rd(a)); break; case 0xb9: aby(); this.a = this.nz(rd(a)); break;
    case 0xa1: inx(); this.a = this.nz(rd(a)); break; case 0xb1: iny(); this.a = this.nz(rd(a)); break;
    // LDX
    case 0xa2: imm(); this.x = this.nz(rd(a)); break; case 0xa6: zp(); this.x = this.nz(rd(a)); break;
    case 0xb6: zpy(); this.x = this.nz(rd(a)); break; case 0xae: ab(); this.x = this.nz(rd(a)); break;
    case 0xbe: aby(); this.x = this.nz(rd(a)); break;
    // LDY
    case 0xa0: imm(); this.y = this.nz(rd(a)); break; case 0xa4: zp(); this.y = this.nz(rd(a)); break;
    case 0xb4: zpx(); this.y = this.nz(rd(a)); break; case 0xac: ab(); this.y = this.nz(rd(a)); break;
    case 0xbc: abx(); this.y = this.nz(rd(a)); break;
    // STA
    case 0x85: zp(); this.wr(a, this.a); break; case 0x95: zpx(); this.wr(a, this.a); break;
    case 0x8d: ab(); this.wr(a, this.a); break; case 0x9d: abx(); this.wr(a, this.a); break;
    case 0x99: aby(); this.wr(a, this.a); break; case 0x81: inx(); this.wr(a, this.a); break;
    case 0x91: iny(); this.wr(a, this.a); break;
    case 0x86: zp(); this.wr(a, this.x); break; case 0x96: zpy(); this.wr(a, this.x); break; case 0x8e: ab(); this.wr(a, this.x); break;
    case 0x84: zp(); this.wr(a, this.y); break; case 0x94: zpx(); this.wr(a, this.y); break; case 0x8c: ab(); this.wr(a, this.y); break;
    // transfers
    case 0xaa: this.x = this.nz(this.a); break; case 0xa8: this.y = this.nz(this.a); break;
    case 0x8a: this.a = this.nz(this.x); break; case 0x98: this.a = this.nz(this.y); break;
    case 0xba: this.x = this.nz(this.s); break; case 0x9a: this.s = this.x; break;
    // stack
    case 0x48: this.push(this.a); break; case 0x68: this.a = this.nz(this.pop()); break;
    case 0x08: this.push(this.getP(1)); break; case 0x28: this.setP(this.pop()); break;
    // logic
    case 0x29: imm(); this.a = this.nz(this.a & rd(a)); break; case 0x25: zp(); this.a = this.nz(this.a & rd(a)); break;
    case 0x35: zpx(); this.a = this.nz(this.a & rd(a)); break; case 0x2d: ab(); this.a = this.nz(this.a & rd(a)); break;
    case 0x3d: abx(); this.a = this.nz(this.a & rd(a)); break; case 0x39: aby(); this.a = this.nz(this.a & rd(a)); break;
    case 0x21: inx(); this.a = this.nz(this.a & rd(a)); break; case 0x31: iny(); this.a = this.nz(this.a & rd(a)); break;
    case 0x09: imm(); this.a = this.nz(this.a | rd(a)); break; case 0x05: zp(); this.a = this.nz(this.a | rd(a)); break;
    case 0x15: zpx(); this.a = this.nz(this.a | rd(a)); break; case 0x0d: ab(); this.a = this.nz(this.a | rd(a)); break;
    case 0x1d: abx(); this.a = this.nz(this.a | rd(a)); break; case 0x19: aby(); this.a = this.nz(this.a | rd(a)); break;
    case 0x01: inx(); this.a = this.nz(this.a | rd(a)); break; case 0x11: iny(); this.a = this.nz(this.a | rd(a)); break;
    case 0x49: imm(); this.a = this.nz(this.a ^ rd(a)); break; case 0x45: zp(); this.a = this.nz(this.a ^ rd(a)); break;
    case 0x55: zpx(); this.a = this.nz(this.a ^ rd(a)); break; case 0x4d: ab(); this.a = this.nz(this.a ^ rd(a)); break;
    case 0x5d: abx(); this.a = this.nz(this.a ^ rd(a)); break; case 0x59: aby(); this.a = this.nz(this.a ^ rd(a)); break;
    case 0x41: inx(); this.a = this.nz(this.a ^ rd(a)); break; case 0x51: iny(); this.a = this.nz(this.a ^ rd(a)); break;
    case 0x24: zp(); b = rd(a); this.zf = (this.a & b) ? 0 : 1; this.n = (b >> 7) & 1; this.v = (b >> 6) & 1; break;
    case 0x2c: ab(); b = rd(a); this.zf = (this.a & b) ? 0 : 1; this.n = (b >> 7) & 1; this.v = (b >> 6) & 1; break;
    // arith
    case 0x69: imm(); this.adc(rd(a)); break; case 0x65: zp(); this.adc(rd(a)); break; case 0x75: zpx(); this.adc(rd(a)); break;
    case 0x6d: ab(); this.adc(rd(a)); break; case 0x7d: abx(); this.adc(rd(a)); break; case 0x79: aby(); this.adc(rd(a)); break;
    case 0x61: inx(); this.adc(rd(a)); break; case 0x71: iny(); this.adc(rd(a)); break;
    case 0xe9: case 0xeb: imm(); this.sbc(rd(a)); break; case 0xe5: zp(); this.sbc(rd(a)); break; case 0xf5: zpx(); this.sbc(rd(a)); break;
    case 0xed: ab(); this.sbc(rd(a)); break; case 0xfd: abx(); this.sbc(rd(a)); break; case 0xf9: aby(); this.sbc(rd(a)); break;
    case 0xe1: inx(); this.sbc(rd(a)); break; case 0xf1: iny(); this.sbc(rd(a)); break;
    case 0xc9: imm(); this.cmp(this.a, rd(a)); break; case 0xc5: zp(); this.cmp(this.a, rd(a)); break; case 0xd5: zpx(); this.cmp(this.a, rd(a)); break;
    case 0xcd: ab(); this.cmp(this.a, rd(a)); break; case 0xdd: abx(); this.cmp(this.a, rd(a)); break; case 0xd9: aby(); this.cmp(this.a, rd(a)); break;
    case 0xc1: inx(); this.cmp(this.a, rd(a)); break; case 0xd1: iny(); this.cmp(this.a, rd(a)); break;
    case 0xe0: imm(); this.cmp(this.x, rd(a)); break; case 0xe4: zp(); this.cmp(this.x, rd(a)); break; case 0xec: ab(); this.cmp(this.x, rd(a)); break;
    case 0xc0: imm(); this.cmp(this.y, rd(a)); break; case 0xc4: zp(); this.cmp(this.y, rd(a)); break; case 0xcc: ab(); this.cmp(this.y, rd(a)); break;
    // inc/dec
    case 0xe6: zp(); this.wr(a, this.nz(rd(a) + 1)); break; case 0xf6: zpx(); this.wr(a, this.nz(rd(a) + 1)); break;
    case 0xee: ab(); this.wr(a, this.nz(rd(a) + 1)); break; case 0xfe: abx(); this.wr(a, this.nz(rd(a) + 1)); break;
    case 0xc6: zp(); this.wr(a, this.nz(rd(a) - 1)); break; case 0xd6: zpx(); this.wr(a, this.nz(rd(a) - 1)); break;
    case 0xce: ab(); this.wr(a, this.nz(rd(a) - 1)); break; case 0xde: abx(); this.wr(a, this.nz(rd(a) - 1)); break;
    case 0xe8: this.x = this.nz(this.x + 1); break; case 0xca: this.x = this.nz(this.x - 1); break;
    case 0xc8: this.y = this.nz(this.y + 1); break; case 0x88: this.y = this.nz(this.y - 1); break;
    // shifts
    case 0x0a: this.c = (this.a >> 7) & 1; this.a = this.nz(this.a << 1); break;
    case 0x4a: this.c = this.a & 1; this.a = this.nz(this.a >> 1); break;
    case 0x2a: t = this.c; this.c = (this.a >> 7) & 1; this.a = this.nz((this.a << 1) | t); break;
    case 0x6a: t = this.c; this.c = this.a & 1; this.a = this.nz((this.a >> 1) | (t << 7)); break;
    case 0x06: zp(); this.rmw(a, 0); break; case 0x16: zpx(); this.rmw(a, 0); break; case 0x0e: ab(); this.rmw(a, 0); break; case 0x1e: abx(); this.rmw(a, 0); break;
    case 0x46: zp(); this.rmw(a, 1); break; case 0x56: zpx(); this.rmw(a, 1); break; case 0x4e: ab(); this.rmw(a, 1); break; case 0x5e: abx(); this.rmw(a, 1); break;
    case 0x26: zp(); this.rmw(a, 2); break; case 0x36: zpx(); this.rmw(a, 2); break; case 0x2e: ab(); this.rmw(a, 2); break; case 0x3e: abx(); this.rmw(a, 2); break;
    case 0x66: zp(); this.rmw(a, 3); break; case 0x76: zpx(); this.rmw(a, 3); break; case 0x6e: ab(); this.rmw(a, 3); break; case 0x7e: abx(); this.rmw(a, 3); break;
    // jumps
    case 0x4c: ab(); pc = a; break;
    case 0x6c: t = rd(pc) | (rd((pc + 1) & 0xffff) << 8); pc = rd(t) | (rd((t & 0xff00) | ((t + 1) & 0xff)) << 8); break;
    case 0x20: t = (pc + 1) & 0xffff; ab(); this.push(t >> 8); this.push(t); pc = a; break;
    case 0x60: t = this.pop(); t |= this.pop() << 8; pc = (t + 1) & 0xffff; break;
    case 0x40: this.setP(this.pop()); t = this.pop(); t |= this.pop() << 8; pc = t; break;
    case 0x00: pc = (pc + 1) & 0xffff; this.push(pc >> 8); this.push(pc); this.push(this.getP(1)); this.i = 1; pc = this.rw(0xfffe); break;
    // branches
    case 0x10: br(!this.n); break; case 0x30: br(this.n); break; case 0x50: br(!this.v); break; case 0x70: br(this.v); break;
    case 0x90: br(!this.c); break; case 0xb0: br(this.c); break; case 0xd0: br(!this.zf); break; case 0xf0: br(this.zf); break;
    // flags
    case 0x18: this.c = 0; break; case 0x38: this.c = 1; break; case 0x58: this.i = 0; break; case 0x78: this.i = 1; break;
    case 0xb8: this.v = 0; break; case 0xd8: this.d = 0; break; case 0xf8: this.d = 1; break;
    case 0xea: break;
    default:
      // NOP ilegal: saltar 1 byte
      if (this.onIllegal) this.onIllegal(this.pc, op);
      break;
  }
  this.pc = pc; this.cycles += cyc;
  return cyc;
};
P.rmw = function (a, kind) {
  var v = this.rd(a), t;
  if (kind === 0) { this.c = (v >> 7) & 1; v = v << 1; }
  else if (kind === 1) { this.c = v & 1; v = v >> 1; }
  else if (kind === 2) { t = this.c; this.c = (v >> 7) & 1; v = (v << 1) | t; }
  else { t = this.c; this.c = v & 1; v = (v >> 1) | (t << 7); }
  this.wr(a, this.nz(v));
};
// getP: corregir Z
P.getP = function (b) { return (this.n << 7) | (this.v << 6) | 0x20 | (b ? 0x10 : 0) | (this.d << 3) | (this.i << 2) | (this.zf << 1) | this.c; };
var CYC = [
7,6,2,8,3,3,5,5,3,2,2,2,4,4,6,6, 2,5,2,8,4,4,6,6,2,4,2,7,4,4,7,7,
6,6,2,8,3,3,5,5,4,2,2,2,4,4,6,6, 2,5,2,8,4,4,6,6,2,4,2,7,4,4,7,7,
6,6,2,8,3,3,5,5,3,2,2,2,3,4,6,6, 2,5,2,8,4,4,6,6,2,4,2,7,4,4,7,7,
6,6,2,8,3,3,5,5,4,2,2,2,5,4,6,6, 2,5,2,8,4,4,6,6,2,4,2,7,4,4,7,7,
2,6,2,6,3,3,3,3,2,2,2,2,4,4,4,4, 2,6,2,6,4,4,4,4,2,5,2,5,5,5,5,5,
2,6,2,6,3,3,3,3,2,2,2,2,4,4,4,4, 2,5,2,5,4,4,4,4,2,4,2,4,4,4,4,4,
2,6,2,8,3,3,5,5,2,2,2,2,4,4,6,6, 2,5,2,8,4,4,6,6,2,4,2,7,4,4,7,7,
2,6,2,8,3,3,5,5,2,2,2,2,4,4,6,6, 2,5,2,8,4,4,6,6,2,4,2,7,4,4,7,7];
root.CPU6502 = CPU6502;
if (typeof module !== 'undefined') module.exports = CPU6502;
})(typeof window !== 'undefined' ? window : globalThis);



// Atari Visual Golf (golf trainer laserdisc, 1984) — modelo de la máquina
// CPU 6502 + RAM compartida AUX + alfanuméricos + playfield + objetos + paleta + Philips 22VP931
(function (root) {
var CPU = root.CPU6502 || (typeof require !== 'undefined' ? require('./cpu6502.js') : null);

function Machine(rom8000, romC000) {
  this.rom = new Uint8Array(0x8000);
  this.rom.set(rom8000, 0); this.rom.set(romC000, 0x4000);
  this.ram = new Uint8Array(0x10000);     // 0000-3fff RAM (incl. video)
  this.pal2 = new Uint8Array(0x400);      // segundo banco de 1c00-1fff (sel. 1a4f)
  this.latch = new Uint8Array(0x100);     // escrituras 1a40-1aff
  this.inputs = { keypad: 0, in0: 0x00, in1: 0x08, in2: 0x00, dip: 0x00, pot0: 0x80, pot1: 0x80 };
  this.palBank = 0; this.fixGolfTimer = true;
  this.nvram = new Uint8Array(256); // contenido de la NOVRAM (0f00-0fff)
  this.vblank = false;
  this.cpuClock = 1512000;          // 6502 @ 1.512 MHz (12.096 MHz / 8)
  this.cyclesPerFrame = Math.round(this.cpuClock / 59.94);
  this.irqPerFrame = 4;
  this.frameCount = 0;
  this.ioLog = null;
  // --- AUX (procesador de sonido / sensores) ---
  this.aux = { reset: true, busy: 0, cmdLog: [] };
  // --- Laserdisc Philips 22VP931 ---
  this.ld = new LD22VP931(this);
  var self = this;
  this.cpu = new CPU(function (a) { return self.read(a); }, function (a, v) { self.write(a, v); });
}
var M = Machine.prototype;

M.reset = function () {
  this.ram.fill(0); this.pal2.fill(0); this.latch.fill(0);
  this.aux.reset = true; this.ld.reset(); this.nvLoaded = false;
  this.cpu.reset();
};

// Direcciones externas sin resolver en el módulo de golf: el linker dejó $0000.
// Se modelan como el teclado de 5 botones del Golf Trainer (activo bajo).
var GOLF_KEY_PCS = { 0xb811: 1, 0xb814: 1, 0xb84d: 1, 0xb850: 1, 0xb9ad: 1, 0xb9b0: 1, 0xbe1e: 1, 0xbe21: 1, 0xbe78: 1 };
M.read = function (a) {
  if (a >= 0x8000) return this.rom[a - 0x8000];
  if (a === 0 && GOLF_KEY_PCS[this.cpu.pc]) return (~this.inputs.keypad) & 0xff;
  if (a >= 0x1c00 && a < 0x2000) return this.palBank ? this.pal2[a - 0x1c00] : this.ram[a];
  if (a >= 0x1a00 && a < 0x1c00) return this.ioRead(a);
  return this.ram[a];
};
M.write = function (a, v) {
  if (a >= 0x8000) return;
  if (a >= 0x1c00 && a < 0x2000) { if (this.palBank) this.pal2[a - 0x1c00] = v; else this.ram[a] = v; return; }
  if (a >= 0x1a00 && a < 0x1c00) { this.ioWrite(a, v); return; }
  this.ram[a] = v;
  if (a === 0x0801 && this.auxCmdHook) this.auxCmdHook(v);
};

// ---- I/O 1a00-1aff ----
// lecturas: 1a00 IN0 (monedas/botones), 1a08 IN1 (test, start), 1a10 estado, 1a18 IN2, 1a20 opciones, 1a28 datos LD, 1a30 pot, 1a38 pot
M.ioRead = function (a) {
  var r = a & 0x38, v = 0;
  switch (r) {
    case 0x00: v = this.inputs.in0; break;
    case 0x08: v = this.inputs.in1; break;
    case 0x10:
      v = 0;
      if (!this.vblank) v |= 0x04;                    // 32V/VBLANK (activo bajo)
      if (!this.aux.reset && this.aux.busy <= 0) v |= 0x10;  // AUX listo
      if (this.ld.ldReady()) v |= 0x40;               // LD listo para comando
      if (!this.ld.dataReady()) v |= 0x80;            // LD dato disponible (activo bajo)
      if (!this.ld.present) v |= 0x20;                 // 1 = no hay reproductor
      v |= (this.inputs.in2 & 0x0b);
      break;
    case 0x18: v = (~this.inputs.keypad) & 0xff; break;   // teclado de golf (romset restaurada)
    case 0x20: v = this.inputs.dip; break;
    case 0x28: v = this.ld.dataRead(); break;
    case 0x30: v = this.inputs.pot0; break;
    case 0x38: v = this.adcChan ? this.inputs.pot1 : this.inputs.pot0; break; // ADC
  }
  if (this.ioLog) this.ioLog('R', a, v);
  return v;
};
M.ioWrite = function (a, v) {
  if (this.ioLog) this.ioLog('W', a, v);
  var o = a & 0xff;
  this.latch[o] = v;
  if (o >= 0x40 && o < 0x60) {
    var bit = (v & 0x80) ? 1 : 0;
    if (o === 0x42) { // reset del AUX
      if (bit && this.aux.reset) this.auxBoot();
      this.aux.reset = !bit;
    }
    if (o === 0x44 && !bit) this.auxInterrupt();
    if (o === 0x47) this.ld.strobe(bit);
    if (o === 0x4f) this.palBank = bit;
    return;
  }
  if (o >= 0x68 && o < 0x70) { this.ld.ackData(); return; }
  if (o >= 0x70 && o < 0x78) { this.ld.latchData(v); return; }
  if (o >= 0x78 && o < 0x80) { this.adcChan = o & 1; return; }      // selección de canal ADC
  if (o >= 0x80 && o < 0x88) { this.watchdog = 0; return; }         // watchdog
  if (o >= 0x88 && o < 0x90) { this.cpu.irqLine = false; return; }  // IRQ ack
  if (o >= 0x90 && o < 0x98) { return; } // NMI ack (LD)
};

// ---- AUX: CPU de sonido/sensores (no hay ROM -> HLE) ----
M.auxBoot = function () {
  var r = this.ram;
  r[0x900] = 0xff; r[0x901] = 0; r[0x902] = 0; r[0x903] = 0; r[0x904] = 0;
  r[0x803] = 0x80; r[0x804] = 0;
  this.aux.busy = 0;
};
M.auxInterrupt = function () {
  var r = this.ram, cmd = r[0x801];
  this.aux.cmdLog.push(cmd); if (this.aux.cmdLog.length > 64) this.aux.cmdLog.shift();
  if (this.onSound) this.onSound(cmd);
  r[0x802] = cmd; r[0x804] = 0; r[0x803] = 0x80;
  this.aux.busy = 2;
  if ((cmd & 0xf0) === 0x70) { this.aux.swingArmed = true; this.aux.club = cmd & 0x0f; if (this.onSwingArm) this.onSwingArm(cmd & 0x0f); }
};
// Analizador de swing (HLE del procesador AUX): resultados en la RAM compartida 0810-0817
M.swing = function (mph, face, contact, wSetup, wTop, wImpact) {
  if (!this.aux.swingArmed) return false;
  var r = this.ram;
  r[0x811] = Math.max(0, Math.min(150, mph | 0));
  r[0x812] = (face | 0) & 0xff;
  r[0x813] = contact | 0;
  r[0x814] = 0;
  r[0x815] = wSetup | 0; r[0x816] = wTop | 0; r[0x817] = wImpact | 0;
  r[0x810] = 0x80;
  this.aux.swingArmed = false;
  return true;
};

// ---- un frame ----
M.runFrame = function () {
  var cpu = this.cpu, slice = Math.round(this.cyclesPerFrame / this.irqPerFrame);
  for (var q = 0; q < this.irqPerFrame; q++) {
    this.vblank = (q === 0);
    // Parche HLE: el build no trae la rutina que descuenta el temporizador de golf $0330
    if (q === 0 && this.fixGolfTimer && !this.cpu.i && this.ram[0x330] > 0) this.ram[0x330]--;
    // Parche HLE 2: el módulo de golf hace espera activa (JMP $BAAE) sin volver al bucle principal;
    // el IRQ cuelga la placa (watchdog) si $03 llega a 16. Se limita el contador.
    if (q === 0 && this.fixGolfTimer && !this.cpu.i && this.ram[0x03] >= 12) this.ram[0x03] = 1;
    if (q === 0 || q === 2) this.ld.field();
    cpu.irqLine = true;
    var end = cpu.cycles + slice;
    while (cpu.cycles < end) {
      if (cpu.pc === 0xa59e && this.nvram && !this.nvLoaded) { this.nvLoaded = true; this.ram.fill(0, 0x700, 0x7f0); this.ram.set(this.nvram, 0x0f00); } // NOVRAM (X2212) recall tras el test de RAM
      cpu.step();
      if (this.ld.nmiPending) { this.ld.nmiPending = false; if (this.latch[0x43] & 0x80) cpu.nmiPending = true; }
    }
  }
  if (this.aux.busy > 0) this.aux.busy--;
  this.frameCount++;
};

// ===================== Philips 22VP931 (HLE) =====================
function LD22VP931(m) { this.m = m; this.reset(); }
var L = LD22VP931.prototype;
L.reset = function () {
  this.frame = 1; this.playing = true; this.dir = 1; this.cmd = []; this.out = []; this.outPos = 0;
  this.nmiPending = false; this.searchDelay = 0; this.target = 0; this.overlayOk = true;
  this.fieldParity = 0; this.lastCmds = []; this.cur = 0xff; this.present = true; this.stillCount = 0; this.lastCmdFrame = 0; this.spinup = 90; this.cmdBusy = 0;
};
L.ldReady = function () { return this.cmdBusy <= 0; };
L.dataReady = function () { return this.outPos < this.out.length; };
L.dataRead = function () { return this.cur; };
L.ackData = function () { this.cur = this.outPos < this.out.length ? this.out[this.outPos++] : 0xff; };
L.latchData = function (v) { this.pending = v; };
L.strobe = function (bit) {
  if (bit === 0) { // flanco de escritura
    var v = this.pending;
    this.cmd.push(v);
    if (this.cmd.length >= 3) { this.exec(this.cmd.slice(0, 3)); this.cmd = []; }
  }
};
function bcd(v) { return (v >> 4) * 10 + (v & 15); }
L.exec = function (c) {
  if (c[0] === 0 && c[1] === 0 && c[2] === 0) return;
  this.lastCmds.push(c.map(function (x) { return x.toString(16).padStart(2, '0'); }).join(' '));
  if (this.lastCmds.length > 12) this.lastCmds.shift();
  var hi = c[0] & 0xf0;
  if (hi === 0xf0) { // búsqueda
    var f = (c[0] & 0x07) * 10000 + bcd(c[1]) * 100 + bcd(c[2]);
    this.target = f; this.searchDelay = 6 + Math.min(40, Math.abs(f - this.frame) / 1500 | 0);
    if (this.m.onSearch) this.m.onSearch(f);
  } else if (c[0] === 0x00) {
    var sub = c[1] & 0xf0, n = bcd(c[1] & 0x0f) * 100 + bcd(c[2]);
    if (this.searchDelay > 0) return;                  // ignorado mientras busca
    if (sub === 0xe0) { this.frame += n; }            // saltar N pistas adelante
    else if (sub === 0xf0) { this.frame -= n; if (this.frame < 1) this.frame = 1; } // saltar N pistas atrás (1 = congelar)
    if (sub === 0xf0 && n === 1) this.stillCount++; else this.stillCount = 0;
    this.lastCmdFrame = this.m.frameCount;
  }
  if (this.m.onLdCommand) this.m.onLdCommand(c, this.frame);
};
L.field = function () {
  // un campo de video: avanzar y reportar 6 bytes
  this.fieldParity ^= 1;
  if (this.m.frameCount - (this.lastCmdFrame || 0) > 3) this.stillCount = 0;
  if (this.spinup > 0) { this.spinup--; this.sendStatus(0x80); return; }
  if (this.searchDelay > 0) {
    this.searchDelay--;
    if (this.searchDelay === 0) { this.frame = this.target; }
    else { this.sendStatus(0x00); return; }
  }
  if (this.playing && this.fieldParity) this.frame += this.dir;
  var f = this.frame, d = [Math.floor(f / 10000) % 10, Math.floor(f / 1000) % 10, Math.floor(f / 100) % 10, Math.floor(f / 10) % 10, f % 10];
  this.out = [0xf0 | (d[0] & 7), (d[1] << 4) | d[2], (d[3] << 4) | d[4], 0x00, 0x00, 0x00];
  this.outPos = 0; this.nmiPending = true;
};
L.sendStatus = function (s) { this.out = [s, 0, 0, 0, 0, 0]; this.outPos = 0; this.nmiPending = true; };

var FONT = [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,48,48,48,48,0,48,0,0,120,120,120,0,0,0,0,0,120,120,252,120,252,120,120,48,120,252,240,120,60,252,120,96,252,108,24,48,108,126,12,0,112,216,216,112,220,216,124,0,48,48,48,0,0,0,0,0,24,48,48,48,48,48,24,0,48,24,24,24,24,24,48,0,0,204,120,252,120,204,0,0,0,48,48,252,48,48,0,0,0,0,0,0,56,24,24,0,0,0,0,252,0,0,0,0,0,0,0,0,56,56,0,0,12,12,24,48,96,96,0,0,56,108,108,108,108,56,0,0,48,112,48,48,48,120,0,0,56,108,12,24,48,124,0,0,124,24,56,12,12,120,0,0,24,56,120,216,252,24,0,0,124,96,120,12,12,120,0,0,56,96,120,108,108,56,0,0,124,12,12,24,48,48,0,0,56,108,56,108,108,56,0,0,56,108,108,60,12,56,0,0,0,56,56,0,56,56,0,0,0,56,56,0,56,24,24,0,0,28,112,192,112,28,0,0,0,0,252,0,252,0,0,0,0,224,56,12,56,224,0,56,108,12,56,48,0,48,0,0,120,216,252,248,192,120,0,0,48,120,204,252,204,204,0,0,248,204,248,204,204,248,0,0,56,108,96,96,108,56,0,0,120,108,108,108,108,120,0,0,124,96,120,96,96,124,0,0,124,96,120,96,96,96,0,0,56,108,96,124,108,56,0,0,108,108,124,108,108,108,0,0,120,48,48,48,48,120,0,0,60,24,24,24,216,112,0,0,108,120,112,120,108,108,0,0,96,96,96,96,96,124,0,0,204,252,252,252,204,204,0,0,108,124,124,108,108,108,0,0,120,204,204,204,204,120,0,0,120,108,108,120,96,96,0,0,56,108,108,124,124,56,12,0,120,108,108,120,108,108,0,0,56,108,48,24,108,56,0,0,252,48,48,48,48,48,0,0,108,108,108,108,108,56,0,0,108,108,108,124,56,56,0,0,204,204,252,252,252,204,0,0,204,120,48,48,120,204,0,0,204,204,120,48,48,48,0,0,124,12,24,48,96,124,0,0,120,96,96,96,96,120,0,0,96,96,48,24,12,12,0,0,120,24,24,24,24,120,0,0,48,120,204,0,0,0,0,0,0,0,0,0,0,0,0,0,48,24,0,0,0,0,0,0,0,0,60,108,108,60,0,0,96,96,120,108,108,120,0,0,0,0,60,96,96,60,0,0,12,12,60,108,108,60,0,0,0,0,56,124,112,60,0,0,24,60,48,120,48,48,0,0,0,0,56,108,108,60,12,0,96,96,120,108,108,108,0,0,48,0,112,48,48,120,0,0,24,0,56,24,24,24,120,0,96,96,120,112,120,108,0,0,112,48,48,48,48,120,0,0,0,0,248,252,252,204,0,0,0,0,120,108,108,108,0,0,0,0,56,108,108,56,0,0,0,0,120,108,108,120,96,0,0,0,60,108,108,60,12,0,0,0,120,124,96,96,0,0,0,0,60,112,28,120,0,0,48,48,120,48,60,24,0,0,0,0,108,108,108,60,0,0,0,0,108,108,56,56,0,0,0,0,204,252,252,120,0,0,0,0,108,56,56,108,0,0,0,0,108,108,108,60,108,0,0,0,124,24,48,124,0,24,48,48,96,48,48,24,0,0,48,48,48,48,48,48,48,96,48,48,24,48,48,96,0,0,0,60,120,0,0,0,0,0,0,0,0,0,0,0,0];
// ---- vídeo ----
// Paleta 16 bits (byte par = alto): MM RRRRR GGGGG BBBB. MIX 3 = se ve el laserdisc.
M.color = function (idx) {
  var a = idx * 2, mem = this.palBank ? this.pal2 : this.ram, base = this.palBank ? 0 : 0x1c00;
  var h = mem[base + a], l = mem[base + a + 1];
  var r = (h & 0x3e) >> 1, g = ((h & 1) << 4) | (l >> 4), b = l & 15, mix = h >> 6;
  return [r * 255 / 31 | 0, g * 255 / 31 | 0, b * 255 / 15 | 0, mix];
};
M.SCREEN_W = 336; M.SCREEN_H = 240;
M.alphaX0 = 2; M.pfX0 = 0;
// Dibuja en un buffer RGBA (Uint8ClampedArray 336*240*4). Alfa = cuánto tapa al video.
M.render = function (out, opts) {
  opts = opts || {};
  var W = 336, H = 240, i;
  var mixA = [255, 170, 85, 0];
  // fondo: color global 1e00 (índice 0x200)
  // color de fondo global (1e00): se trata como "ver laserdisc" (el video va detrás)
  var bg = this.color(0x200);
  var bgA = opts.noVideo ? 255 : 0;
  for (i = 0; i < W * H; i++) { out[i * 4] = bg[0]; out[i * 4 + 1] = bg[1]; out[i * 4 + 2] = bg[2]; out[i * 4 + 3] = bgA; }
  // capa de texto del módulo de golf: 3000-37ff, 64x32, 1 byte = código de tile de 8 bits
  // 0x20-0x5f texto, 0x70-0x97 dígitos grandes 2x2 (tabla en $DD53)
  if (opts.pf !== false) {
    var pc0 = this.color(0), pc1 = this.color(1), pc2 = this.color(2), pc3 = this.color(3);
    for (var row = 0; row < 30; row++) for (var col = 0; col < 42; col++) {
      var ch = this.ram[0x3000 + row * 64 + col + this.pfX0];
      if (!ch) continue;
      if (ch >= 0x70 && ch < 0x98) this.drawBigDigit(out, col * 8, row * 8, ch - 0x70, [null, pc2, pc2, pc3], pc0, mixA);
      else if (this.alphaRom) { if (ch !== 0x20) this.drawSy1Pf(out, col * 8, row * 8, ch & 0x7f, [null, pc3, pc2, pc2], pc0, mixA); else this.fillCell(out, col * 8, row * 8, pc0, mixA); }
      else this.drawCell(out, col * 8, row * 8, ch & 0x7f, [null, pc2, pc2, pc3], pc0, mixA);
    }
  }
  // alfanuméricos 2000-27ff, 64x32
  if (opts.alpha !== false) {
    for (var row2 = 0; row2 < 30; row2++) for (var col2 = 0; col2 < 42; col2++) {
      var c = this.ram[0x2000 + row2 * 64 + col2 + this.alphaX0];
      if (this.alphaRom) { if (c) this.drawSy1(out, col2 * 8, row2 * 8, c, mixA); continue; }
      if (!c || (c & 0x7f) === 0x20 || c >= 0xf0) continue; // 0xF0-0xFF: datos de barra del módulo de golf (no se dibujan)
      var pal = (c & 0x80) ? 4 : 0;
      var cols = [null, this.color(0x140 + pal + 1), this.color(0x140 + pal + 2), this.color(0x140 + pal + 3)];
      if (pal && !cols[1][0] && !cols[1][1] && !cols[1][2]) cols = [null, this.color(0x141), this.color(0x142), this.color(0x143)];
      this.drawCell(out, col2 * 8, row2 * 8, c & 0x7f, cols, null, mixA);
    }
  }
};
// Fuente real de Atari System 1 (136032.104.f5): 512 caracteres 8x8 2bpp, planos {0,4}
M.setAlphaRom = function (u8) { this.alphaRom = u8; };
M.alphaCodeBase = 0;
M.alphaPixMap = [0, 3, 2, 1];
M.drawSy1 = function (out, x0, y0, code, mixA) {
  var rom = this.alphaRom, base = ((code + this.alphaCodeBase) & 0x1ff) * 16, W = 336, y, x;
  var cols = [null, this.color(0x141), this.color(0x142), this.color(0x143)];
  for (y = 0; y < 8; y++) {
    var w = (rom[base + y * 2] << 8) | rom[base + y * 2 + 1];
    for (x = 0; x < 8; x++) {
      var xo = x < 4 ? x : x + 4;
      var v = (((w >> (15 - xo)) & 1) << 1) | ((w >> (11 - xo)) & 1);
      if (!v) continue;
      var c = cols[this.alphaPixMap ? this.alphaPixMap[v] : v];
      var o = ((y0 + y) * W + x0 + x) * 4;
      out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = mixA[c[3]] === 0 ? 255 : mixA[c[3]];
    }
  }
};
M.fillCell = function (out, x0, y0, c, mixA) {
  if (!c) return;
  for (var y = 0; y < 8; y++) for (var x = 0; x < 8; x++) { var o = ((y0 + y) * 336 + x0 + x) * 4; out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = mixA[c[3]] === 0 ? 255 : mixA[c[3]]; }
};
M.sy1Pix = function (code, x, y) {
  var rom = this.alphaRom, base = (code & 0x1ff) * 16, w = (rom[base + y * 2] << 8) | rom[base + y * 2 + 1];
  var xo = x < 4 ? x : x + 4;
  return (((w >> (15 - xo)) & 1) << 1) | ((w >> (11 - xo)) & 1);
};
M.drawSy1Pf = function (out, x0, y0, code, cols, back, mixA) {
  for (var y = 0; y < 8; y++) for (var x = 0; x < 8; x++) {
    var v = this.sy1Pix(code, x, y), c = v ? cols[v] : back;
    if (!c) continue;
    var o = ((y0 + y) * 336 + x0 + x) * 4;
    out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = mixA[c[3]] === 0 ? 255 : mixA[c[3]];
  }
};
M.drawBigDigit = function (out, x0, y0, n, cols, back, mixA) {
  // dígito d en 16x16 (fuente 8x8 escalada x2), cuadrante q = TL,TR,BL,BR
  var d = (n >> 2), q = n & 3, g = (0x30 + d) * 8, W = 336, y, x;
  for (y = 0; y < 8; y++) for (x = 0; x < 8; x++) {
    var sy = ((q >> 1) * 8 + y) >> 1, sx = ((q & 1) * 8 + x) >> 1;
    var on, sh;
    if (this.alphaRom) { on = this.sy1Pix(0x30 + d, sx, sy) !== 0; sh = !on && ((sx && this.sy1Pix(0x30 + d, sx - 1, sy)) || (sy && this.sy1Pix(0x30 + d, sx, sy - 1))); }
    else { on = FONT[g + sy] & (0x80 >> sx); sh = !on && ((sx && (FONT[g + sy] & (0x80 >> (sx - 1)))) || (sy && (FONT[g + sy - 1] & (0x80 >> sx)))); }
    var c = on ? cols[1] : (sh ? cols[3] : back);
    if (!c) continue;
    var o = ((y0 + y) * W + x0 + x) * 4;
    out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = mixA[c[3]] === 0 ? 255 : mixA[c[3]];
  }
};
M.drawCell = function (out, x0, y0, code, cols, back, mixA) {
  var W = 336, g = code * 8, y, x, o;
  for (y = 0; y < 8; y++) {
    var bits = FONT[g + y], above = y ? FONT[g + y - 1] : 0;
    for (x = 0; x < 8; x++) {
      var m = 0x80 >> x, v = 0;
      if (bits & m) v = 1; else if ((above & (m << 1)) || (above & m) || (bits & (m << 1))) v = 3; // sombra
      var c = v ? cols[v] : back;
      if (!c) continue;
      o = ((y0 + y) * W + x0 + x) * 4;
      out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = mixA[c[3]] === 0 ? 255 : Math.max(out[o + 3], mixA[c[3]]);
    }
  }
};
// Llamar una subrutina del ROM (para galería de pantallas)
M.callSub = function (addr, a, x, y, maxCycles) {
  var cpu = this.cpu, SENT = 0x1b00, ret = SENT - 1;
  cpu.push(ret >> 8); cpu.push(ret & 0xff);
  cpu.pc = addr; cpu.a = a || 0; cpu.x = x || 0; cpu.y = y || 0; cpu.i = 1;
  var lim = cpu.cycles + (maxCycles || 3000000);
  while (cpu.pc !== SENT && cpu.cycles < lim) cpu.step();
  return cpu.pc === SENT;
};

root.VisGolfMachine = Machine;
if (typeof module !== 'undefined') module.exports = Machine;
})(typeof window !== 'undefined' ? window : globalThis);


  return window;
})();
/* Teclado del golf: 5 botones; el swing (sensores del AUX) es un medidor de 3 clics como en tu emulador */
const VG_KEY = { Digit1: 101, Digit2: 102, Digit3: 103, Digit4: 104, Numpad1: 101, Numpad2: 102, Numpad3: 103, Numpad4: 104, Numpad5: 105,
  KeyV: 105, Digit5: 105, KeyC: SW.COIN1, Digit6: SW.COIN1, Enter: SW.START1, KeyS: SW.START1, KeyA: 106, Space: SW.BUTTON1, KeyZ: SW.BUTTON1,
  ArrowUp: SW.UP, ArrowDown: SW.DOWN, ArrowLeft: SW.LEFT, ArrowRight: SW.RIGHT, Digit0: SW.TEST, Digit9: SW.SERVICE };
async function drvVisGolf(lib, set, env) {
  const res = { missing: [], loaded: [] };
  const find = n => {
    for (const s of [set, 'visgolfr', 'visgolf', 'atarisy1']) { if (!lib.sets[s]) continue; const r = lib.sets[s].find(x => x.name.toLowerCase() === n); if (r) return r; }
    for (const k in lib.sets) { const r = lib.sets[k].find(x => x.name.toLowerCase() === n); if (r) return r; }
    return null;
  };
  const get = async n => { const r = find(n); if (!r) { res.missing.push(n); return null; } res.loaded.push(n); return await lib.get(r); };
  const p = set === 'visgolf' ? 'visgolf' : 'visgolfr';
  const r1 = await get(p + '_8000.bin'), r2 = await get(p + '_c000.bin'), alpha = await get('136032.104.f5');
  if (res.missing.length) throw new Error('Faltan ROMs de Visual Golf: ' + res.missing.join(', '));
  const m = new VISGOLF_CORE.VisGolfMachine(r1, r2);
  let nv = null; try { const s = localStorage.getItem('ddn.nv.' + set); if (s) nv = new Uint8Array(JSON.parse(s)); } catch (e) {}
  if (nv) m.nvram = nv;
  m.reset(); m.fixGolfTimer = (set === 'visgolf'); m.setAlphaRom(alpha);
  const W = 336, H = 240;
  const ldp = { status: LDP_PLAYING, frame: 1, frac: 0, fps: 29.97, target: 0, audio1: true, audio2: true };
  let keyMask = 0, coin = 0, start = 0, aux = 0, test = false, nvT = 0;
  const swing = { armed: false, phase: 0, pos: 0, power: 0, club: 0, dir: 1, msg: '', msgT: 0 };
  const CLUBREF = [100, 97, 95, 93, 90, 88, 86, 84, 82, 80, 78, 76, 72, 70];
  m.onSwingArm = c => { swing.armed = true; swing.club = c; swing.phase = 0; };
  const finish = imp => {
    const dev = (0.08 - imp) / 0.06, face = Math.max(-20, Math.min(20, Math.round(dev * 4)));
    const contact = Math.abs(dev) <= 1 ? 0 : (dev > 0 ? 1 : 2), mph = Math.round(swing.power * CLUBREF[swing.club]);
    const top = Math.min(95, Math.round(60 + swing.power * 20)), impact = Math.max(5, Math.min(95, Math.round(25 + dev * 12)));
    m.swing(mph, face, contact, 50, top, impact);
    swing.msg = mph + ' MPH  ' + (face > 0 ? face + ' OPEN' : face < 0 ? (-face) + ' CLOSED' : 'SQUARE') + '  ' + ['CENTER', 'TOE', 'HEEL'][contact]; swing.msgT = 180;
    swing.armed = false; swing.phase = 0; swing.pos = 0;
  };
  const click = () => {
    if (!swing.armed) return;
    if (swing.phase === 0) { swing.phase = 1; swing.pos = 0; swing.dir = 1; }
    else if (swing.phase === 1) { swing.power = swing.pos; swing.phase = 2; }
    else finish(swing.pos);
  };
  const tick = () => {
    if (swing.msgT > 0) swing.msgT--;
    if (!swing.armed || !swing.phase) return;
    const sp = 16.683 / 1100;
    if (swing.phase === 1) { swing.pos += sp * swing.dir; if (swing.pos >= 1.1) { swing.pos = 1.1; swing.dir = -1; } if (swing.pos <= 0 && swing.dir < 0) { swing.power = 0.05; swing.phase = 2; } }
    else { swing.pos -= sp * 1.3; if (swing.pos <= -0.12) finish(-0.12); }
  };
  const apply = () => {
    m.inputs.keypad = keyMask;
    let in1 = 0x0F; if (aux) in1 &= ~0x04; if (coin) in1 &= ~0x02; if (test) in1 &= ~0x08; m.inputs.in1 = in1;
    m.inputs.in0 = 0x08 | (start ? 1 : 0);
  };
  /* medidor de swing dibujado sobre el overlay (abajo), como la barra de tu emulador */
  const FONT5 = { ' ': 0, '0': 0x7B6F, '1': 0x2C97, '2': 0x73E7, '3': 0x73CF, '4': 0x5BC9, '5': 0x79CF, '6': 0x79EF, '7': 0x7249, '8': 0x7BEF, '9': 0x7BCF,
    A: 0x2BED, B: 0x6BAE, F: 0x79E4, K: 0x5BAD, V: 0x5B6A, Y: 0x5A92, C: 0x7927, D: 0x6B6E, E: 0x79E7, G: 0x796F, H: 0x5BED, I: 0x7497, L: 0x4927, M: 0x5FED, N: 0x6B6D, O: 0x7B6F, P: 0x7BE4, Q: 0x7B79, R: 0x7BED, S: 0x79CF, T: 0x7492, U: 0x5B6F, W: 0x5BFD };
  const text = (u, s, x0, y0, col) => {
    for (let k = 0; k < s.length; k++) { const g = FONT5[s[k]] || 0; for (let y = 0; y < 5; y++) for (let x = 0; x < 3; x++) if (g & (1 << (14 - (y * 3 + x)))) { const xx = x0 + k * 4 + x, yy = y0 + y; if (xx < W && yy < H) u[yy * W + xx] = col; } }
  };
  const G = {
    name: set, fps: 29.97, ldp, res, ow: W, oh: H, keymap: VG_KEY,
    get videoBlank() { return false; },
    runField() {
      apply(); m.runFrame(); tick();
      const L = m.ld;
      ldp.frame = Math.max(1, L.frame);
      if (L.searchDelay > 0) { ldp.status = LDP_SEARCHING; ldp.target = L.target; }
      else ldp.status = (L.stillCount > 2) ? LDP_PAUSED : LDP_PLAYING;
      if (++nvT > 300) { nvT = 0; try { localStorage.setItem('ddn.nv.' + set, JSON.stringify(Array.from(m.ram.slice(0xF00, 0x1000)))); } catch (e) {} }
    },
    input(sw, d) {
      if (sw >= 101 && sw <= 105) { const b = 1 << (sw - 101); keyMask = d ? keyMask | b : keyMask & ~b; return; }
      switch (sw) {
        /* sin teclado numérico en el mando: flechas = botones 1-4 del teclado de golf */
        case SW.UP: keyMask = d ? keyMask | 1 : keyMask & ~1; break;
        case SW.RIGHT: keyMask = d ? keyMask | 2 : keyMask & ~2; break;
        case SW.DOWN: keyMask = d ? keyMask | 4 : keyMask & ~4; break;
        case SW.LEFT: keyMask = d ? keyMask | 8 : keyMask & ~8; break;
        case SW.BUTTON2: case SW.BUTTON3: keyMask = d ? keyMask | 16 : keyMask & ~16; break;
        case SW.BUTTON1: if (d) click(); break;
        case SW.COIN1: case SW.COIN2: coin = d ? 1 : 0; break;
        case SW.START1: case SW.START2: start = d ? 1 : 0; break;
        case 106: case SW.SERVICE: aux = d ? 1 : 0; break;
        case SW.TEST: if (d) { test = !test; m.reset(); m.setAlphaRom(alpha); } break;
      }
    },
    draw(buf) {
      const u8 = new Uint8Array(buf.buffer, buf.byteOffset, W * H * 4);
      m.render(u8, {});
      if (swing.armed) {
        const y0 = 184, x0 = 48, w = 240;
        for (let y = y0; y < y0 + 8; y++) for (let x = x0 - 1; x <= x0 + w; x++) buf[y * W + x] = (y === y0 || y === y0 + 7 || x === x0 - 1 || x === x0 + w) ? 0xFFFFFFFF : 0xC0101010;
        const fill = Math.max(0, Math.min(1.1, swing.pos)) / 1.1 * w;
        for (let y = y0 + 2; y < y0 + 6; y++) for (let x = 0; x < fill; x++) buf[y * W + x0 + x] = 0xFF00C0FF;
        const g = x0 + Math.round(0.08 / 1.1 * w); for (let y = y0; y < y0 + 8; y++) buf[y * W + g] = 0xFF00FF00;
        if (swing.phase === 2) { const pw = x0 + Math.round(swing.power / 1.1 * w); for (let y = y0; y < y0 + 8; y++) buf[y * W + pw] = 0xFF0000FF; }
        text(buf, ['PRESS SPACE TO SWING', 'PRESS SPACE TO SET POWER', 'PRESS SPACE AT GREEN MARK'][swing.phase], x0, y0 - 8, 0xFFFFFFFF);
      } else if (swing.msgT > 0) text(buf, swing.msg, 48, 184, 0xFF80FFFF);
    },
    sample() { return 0; },
    status() {
      const r = m.ram, L = m.ld;
      return (set === 'visgolfr' ? 'estado ' + r[0x400] + ' · hoyo ' + (r[0x412] + 1) + ' · golpes ' + r[0x413] + ' · ' : 'PROTOTIPO · ') + 'PC ' + m.cpu.pc.toString(16) + ' · 22VP931 ' + L.frame + (L.searchDelay > 0 ? ' busca ' + L.target : '') + (swing.armed ? ' · SWING' : '') + (test ? ' · TEST' : '');
    },
    dbg: m
  };
  return G;
}
DRIVERS.visgolf = drvVisGolf;

;
