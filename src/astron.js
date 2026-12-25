/* ==========================================================================
 *  Astron Belt / Galaxy Ranger / Star Blazer / Cobra Command (Sega) —
 *  portado de hypseus-singe/src/game/astron.cpp. Z80 + sprites por líneas;
 *  prototipos con LD-V1000 (paralelo), producción con Hitachi VIP9500SG por 8251.
 * ========================================================================== */
'use strict';

class VIP9500SG {
  constructor(ldp) { this.ldp = ldp; this.q = []; this.digits = ''; this.mode = 0; this.searching = false; this.log = []; }
  read() { return this.q.length ? this.q.shift() : 0; }
  get ready() { if (this.searching && this.ldp.status === LDP_PAUSED) { this.q.push(0x41, 0xB0); this.searching = false; } return this.q.length > 0; }
  write(v) {
    const L = this.ldp; if (this.log.length < 300) this.log.push(v.toString(16));
    if (v >= 0x30 && v <= 0x39) { if (this.digits.length < 5) this.digits += v - 0x30; return; }
    switch (v) {
      case 0x25: L.play(); this.q.push(0xA5); break;
      case 0x29: L.pause(); this.q.push(0xA9); break;
      case 0x2B: this.mode = 1; break;
      case 0x2F: this.q.push(0xAF); break;
      case 0x41:
        if (this.mode === 1) { L.search(parseInt(this.digits || '0', 10), true); this.q.push(0x41, 0xB0); }
        else if (this.mode === 2) { L.skipForward(parseInt(this.digits || '0', 10)); this.q.push(0x41, 0xC6); }
        this.digits = ''; this.mode = 0; break;
      case 0x46: this.mode = 2; break;
      case 0x4C: this.q.push(0xCC); break; case 0x4D: this.q.push(0xCD); break;
      case 0x53: L.play(); this.q.push(0xD3); break;
      case 0x68: this.q.push(0xE8); break;
      case 0x6B: { const f = L.curFrame; this.q.push(0x6B, (f >> 8) & 0xFF, f & 0xFF); break; }
      case 0x6E: this.q.push(0xEE); break;
    }
  }
}

const ASTRON_SETS = { astron: { vip: 1 }, astronp: {}, galaxy: { vip: 1 }, galaxyp: {}, blazer: {}, cobraab: { vip: 1, cobra: 1 },
  /* Albegas (Teletronics 2026): romhack de Galaxy Ranger (LD-V1000) para el disco de Albegas/Cybernaut, a 30 cuadros reales */
  albegas: { fps: 30, robot: 1 } };
ROMDEFS.albegas = [
  ['albg-p0.bin', null, 'm_cpumem', '0x0000', 16384, '0xd95b7780'], ['albg-p1.bin', null, 'm_cpumem', '0x4000', 16384, '0x690b37d3'],
  ['albg-b0.bin', null, 'rombank', '0x0000', 16384, '0x988a2d42'], ['albg-b0.bin', null, 'm_cpumem', '0x8000', 16384, '0x988a2d42'],
  ['albg-b1.bin', null, 'rombank', '0x4000', 16384, '0x988a2d42'],
  ['albg-s0.bin', null, 'sprite', '0x0000', 16384, '0x62888cec'], ['albg-s1.bin', null, 'sprite', '0x4000', 16384, '0xab54d286'],
  ['albg-s2.bin', null, 'sprite', '0x8000', 16384, '0xdb03fc21'], ['albg-s3.bin', null, 'sprite', '0xc000', 16384, '0xab54d286'],
  ['5280', 'astron', 'character', '0x0000', 2048, '0x583af1ff'], ['5281', 'astron', 'character', '0x0800', 2048, '0x7b5c820c'],
  ['5279', 'astron', 'bankprom', '0x000', 512, '0x8716aeb5'], ['pr-5278.bin', 'astron', 'miscprom', '0x000', 256, '0xe81613da'],
  ['pr-5277.bin', 'astron', 'miscprom', '0x100', 256, '0xbf2c33ab'], ['pr-5276.bin', 'astron', 'miscprom', '0x200', 32, '0x91267e8a'],
  ['pr-5275.bin', 'astron', 'miscprom', '0x220', 32, '0x0c872a9b']];
/* samples de la placa de sonido (latch D800, códigos de Galaxy Ranger) en WAV PCM dentro de los zip del juego */
const SEGALD_SAMPLES = { 0x0B: 'gr_fire.wav', 0x09: 'gr_cannon.wav', 0x08: 'gr_mineon.wav', 0x0A: 'gr_attack.wav', 0x0F: 'gr_alarm1.wav', 0x0E: 'gr_alarm2.wav', 0x0D: 'gr_alarm3.wav', 0x0C: 'gr_alarm4.wav' };
function parseWav(u) {
  if (!u || u.length < 44 || String.fromCharCode(u[0], u[1], u[2], u[3]) !== 'RIFF') return null;
  let p = 12, ch = 1, rate = 22050, bits = 16, data = null;
  while (p + 8 <= u.length) {
    const id = String.fromCharCode(u[p], u[p + 1], u[p + 2], u[p + 3]), n = u[p + 4] | (u[p + 5] << 8) | (u[p + 6] << 16) | (u[p + 7] << 24);
    if (id === 'fmt ') { ch = u[p + 10] | (u[p + 11] << 8); rate = u[p + 12] | (u[p + 13] << 8) | (u[p + 14] << 16); bits = u[p + 22] | (u[p + 23] << 8); }
    else if (id === 'data') { data = u.subarray(p + 8, Math.min(u.length, p + 8 + n)); break; }
    p += 8 + n + (n & 1);
  }
  if (!data) return null;
  const bps = bits >> 3, frames = Math.floor(data.length / (bps * ch)), out = new Float32Array(frames);
  for (let i = 0; i < frames; i++) { const o = i * bps * ch; out[i] = bits === 16 ? (((data[o] | (data[o + 1] << 8)) << 16) >> 16) / 32768 : (data[o] - 128) / 128; }
  return { pcm: out, rate };
}
/* --------------------------------------------------------------------------
 *  Placa de sonido de los laserdisc de Sega (Astron Belt, Galaxy Ranger, Star Blazer, Cobra Command de Sega) sintetizada.
 *  El Z80 sólo manda pulsos al latch D800: bit 3 = disparo, bits 0-2 = cuál de los 8 circuitos.  Cada circuito es un
 *  monoestable con su VCO, su ruido y su filtro; aquí se calculan con las frecuencias y tiempos medidos en las grabaciones:
 *   C-F  alarmas: oscilador fijo (2440, 1691, 1200 y 523 Hz), 38 ms, con el escalón del condensador de acoplo
 *   B    disparo del jugador, A enemigo, 9 cañón y 8 nave chica (Galaxy Ranger); cada juego trae su propia tarjeta
 *   línea activa en bajo (bit 5 en Astron Belt, bit 4 en Galaxy Ranger): golpe, 8 campos
 *   bit 4 en Astron Belt: motor de la nave mientras dura la partida
 * -------------------------------------------------------------------------- */
class SegaLDSound {
  constructor(sr, kind) {
    this.sr = sr; this.dt = 1 / sr; this.kind = kind; this.v = []; this.lfsr = 0x1ACE1; this.nAcc = 0; this.nOut = 0; this.engine = 0; this.eng = 0; this.last = -1;
    this.eb = this.bp(370, 1.1); this.hb = [this.bp(130, 0.9), this.bp(2300, 3), this.bp(4900, 4)]; this.hitT = -1;
  }
  /* filtro de estado variable (pasabanda/pasabajos) */
  bp(f, q) { return { f, q, l: 0, b: 0 }; }
  flt(s, x, f, q) { const g = Math.min(1.3, 2 * Math.sin(Math.PI * Math.min(0.24, f * this.dt))); for (let i = 0; i < 1; i++) { s.l += g * s.b; const h = x - s.l - s.b / q; s.b += g * h; } return s.b / q; }
  noise() { this.nAcc += 32000 * this.dt; while (this.nAcc >= 1) { this.nAcc -= 1; const b = (this.lfsr ^ (this.lfsr >> 3)) & 1; this.lfsr = (this.lfsr >> 1) | (b << 16); this.nOut = this.lfsr & 1 ? 1 : -1; } return this.nOut; }
  /* onda cuadrada suavizada (la salida de los VCO pasa por un RC): tanh de un seno */
  sq(p, k) { const s = Math.sin(p) * k; return s / (1 + Math.abs(s)) * (1 + 1 / k); }
  write(val) {
    const low = this.kind === 'astron' ? 0x20 : 0x10;
    if (val & 8) this.trig(val & 7);
    if (this.kind !== 'cobra' && this.last >= 0 && (this.last & low) && !(val & low) && (val & 0x80)) this.hitT = 0;
    this.engine = this.kind === 'astron' && (val & 0x90) === 0x90 ? 1 : 0;
    this.last = val;
  }
  trig(n) {
    const id = n >= 4 ? 'alarm' : this.kind === 'astron' ? (n === 3 ? 'fire' : n === 2 ? 'enemy' : n === 1 ? 'cannon' : 'minion') : n === 3 ? 'gfire' : n === 2 ? 'attack' : n === 1 ? 'cannon' : 'minion';
    /* cada circuito es uno solo: si se dispara otra vez, vuelve a empezar */
    const key = id + (id === 'alarm' ? n : ''), i = this.v.findIndex(v => v.key === key); if (i >= 0) this.v.splice(i, 1);
    this.v.push({ id, key, n, t: 0, p: 0, q: 0, r: 0, f: 0, e: 0, a: this.bp(1000, 1), b: this.bp(1000, 1), hp: 0, hx: 0 });
  }
  voice(v) {
    const t = v.t, d = this.dt, T = 2 * Math.PI; v.t += d; let o = 0;
    switch (v.id) {
      case 'alarm': {
        const f = [2440, 1691, 1200, 523][v.n - 4], on = t < 0.038 ? 1 : 0;
        v.p += T * f * d; v.r += (on - v.r) * d / 0.0004;
        const step = v.r * 0.7; v.hp = (v.hp + step - v.hx) * (1 - d / 0.0042); v.hx = step;     /* escalón a través del condensador */
        v.e += (v.hp - v.e) * d / 0.012;                                                         /* rebote lento del mismo acoplo */
        const s = Math.sin(v.p); o = v.r * 0.3 * (s - 0.09 * Math.sin(3 * v.p) + 0.07 * Math.sin(2 * v.p) + 0.03 * Math.sin(4 * v.p)) + v.hp - v.e * 0.9;
        if (t > 0.1) v.end = 1; break;
      }
      case 'enemy': {                                       /* VCO barrido por un cuadrado de 19 Hz a través de un RC: sube en 6 ms y baja en 18 */
        const ph = (t + 0.0275) % 0.0522; if (t === 0) v.f = 2900;
        if (ph < 0.0275) v.f += (3830 - v.f) * d / 0.0062; else v.f += (-700 - v.f) * d / 0.018;
        v.p += T * Math.max(150, v.f) * d; const a = v.f > 1700 ? 0.17 + (v.f - 1700) * 0.00003 : 0.17;
        o = a * (0.98 * this.sq(v.p, 1.4) + 0.07 * Math.cos(2 * v.p)) * Math.min(1, t / 0.002) * (t < 0.265 ? 1 : Math.exp(-(t - 0.265) / 0.004)); if (t > 0.29) v.end = 1; break;
      }
      case 'fire': {                                        /* tres chirridos de 30 ms con ruido y luego dos VCO que caen al mismo tiempo */
        const n = this.noise(); let s = 0;
        if (t < 0.105) {
          const c = (t % 0.034) / 0.034, f = 560 + 1050 * c; v.p += T * f * d; s = 0.1 * this.sq(v.p, 1.5) + 1.0 * this.flt(v.a, n, 95, 0.7) + 0.05 * n;
          s *= Math.min(1, t / 0.003);
        } else {
          const u = t - 0.105; if (!v.k) { v.k = 1; v.p = v.q = 0; }
          v.p += T * (1020 * Math.exp(-u / 0.107) + 25) * d; v.q += T * (1330 * Math.exp(-u / 0.156) + 20) * d;
          const g = u < 0.2 ? 0.8 + u * 1.2 : 1.04 * Math.exp(-(u - 0.2) / 0.13);
          const A = this.sq(v.p, 5) + 0.35 * Math.cos(2 * v.p), B = this.sq(v.q, 5) + 0.35 * Math.cos(2 * v.q); s = g * (0.135 * A + 0.15 * B + 0.06 * A * B + 0.05 * n * Math.exp(-u / 0.25));
        }
        o = s; if (t > 0.85) v.end = 1; break;
      }
      case 'gfire': {                                       /* ruido por un pasabanda que baja de 3800 a 1700 Hz + tono que cae */
        const n = this.noise(), f = 1750 + 2000 * Math.exp(-t / 0.075), g = (t < 0.06 ? 1 : Math.exp(-(t - 0.06) / 0.105)) * Math.min(1, t / 0.002);
        v.p += T * (90 + 950 * Math.exp(-t / 0.16)) * d;
        o = g * (0.52 * this.flt(v.a, n, f, 2.6) + 0.3 * this.flt(v.b, n, 500, 0.5) + 0.075 * this.sq(v.p, 1.2)); v.e += (o - v.e) * Math.min(1, d / 0.00004); o = v.e; if (t > 0.6) v.end = 1; break;
      }
      case 'attack': {                                      /* explosión: ruido grave con cola */
        const n = this.noise(), g = Math.exp(-t / 0.3);
        o = g * (1.6 * this.flt(v.a, n, 100, 1.0) + 0.36 * this.flt(v.b, n, 450, 0.5) + 0.012 * n); if (t > 1.3) v.end = 1; break;
      }
      case 'cannon': {                                      /* VCO que sube a 1100 Hz modulado a 73 Hz, sobre ruido grave */
        const n = this.noise(), c = 120 + 900 * (1 - Math.exp(-Math.max(0, t - 0.03) / 0.17));
        v.q += 73 * d; const tri = Math.abs((v.q % 1) * 2 - 1) * 2 - 1; v.e += (n - v.e) * d / 0.0012;
        v.p += T * Math.max(30, c * (1 + 0.42 * tri + 1.6 * v.e * Math.exp(-t / 0.22))) * d;
        const g = t < 0.15 ? 1 : Math.exp(-(t - 0.15) / 0.17) * 0.93 + 0.07 * Math.exp(-(t - 0.15) / 0.4);
        o = g * (0.33 * this.sq(v.p, 1.6) * Math.min(1, 0.3 + t / 0.12) + 1.9 * this.flt(v.a, n, 75, 1.1) * Math.exp(-t / 0.15) + 0.09 * n * Math.min(1, t / 0.08)); if (t > 1.3) v.end = 1; break;
      }
      case 'minion': {                                      /* pulso fijo de 1255 Hz que abre y cierra a un VCO que sube de 460 a 1000 Hz */
        v.p += 1255 * d; v.q += T * (1000 - 588 * Math.exp(-t / 1.08)) * d; const gate = (v.p % 1) < 0.25 ? 1 : 0;
        v.f += (gate - v.f) * d / 0.00004;
        const g = t < 1.4 ? 1 / (1 + Math.exp(-(t - 0.24) / 0.055)) : Math.exp(-(t - 1.4) / 0.21);
        o = g * 0.78 * ((this.sq(v.q, 6) + 0.3 * Math.cos(2 * v.q)) * v.f + 0.12 * (v.f - 0.25)); if (t > 3) v.end = 1; break;
      }
    }
    return o * ({ cannon: 1.35, fire: 1.25, attack: 1.2 }[v.id] || 1);
  }
  sample() {
    let o = 0;
    for (let i = this.v.length - 1; i >= 0; i--) { o += this.voice(this.v[i]); if (this.v[i].end) this.v.splice(i, 1); }
    this.eng += (this.engine - this.eng) * this.dt / 0.08;
    if (this.eng > 0.002) o += this.eng * 0.13 * this.flt(this.eb, this.noise(), 360, 1.5);
    if (this.hitT >= 0) {                                    /* golpe: ruido grave con dos bandas agudas que laten cada 0.24 s */
      const t = this.hitT, n = this.noise(), g = Math.min(1, t / 0.03) * (t < 0.5 ? 1 : Math.exp(-(t - 0.5) / 0.05)), am = 0.35 + 0.65 * Math.pow(Math.sin(Math.PI * (t + 0.02) / 0.24), 2);
      o += g * (1.25 * this.flt(this.hb[0], n, 120, 0.9) + am * (0.11 * this.flt(this.hb[1], n, 2300, 4) + 0.1 * this.flt(this.hb[2], n, 4800, 5)));
      this.hitT += this.dt; if (t > 0.75) this.hitT = -1;
    }
    const a = Math.abs(o); return a > 0.7 ? Math.sign(o) * (0.7 + 0.3 * (1 - Math.exp(-(a - 0.7) / 0.3))) : o;     /* amplificador: satura suave */
  }
}
async function drvAstron(lib, set, env) {
  const v = ASTRON_SETS[set] || {};
  const mem = new Uint8Array(0x10000), rombank = new Uint8Array(0x8000), chr = new Uint8Array(0x1000), spr = new Uint8Array(0x10000), bankprom = new Uint8Array(0x200), misc = new Uint8Array(0x400);
  const res = await lib.loadSet(set, ROMDEFS[set], { m_cpumem: mem, rombank, character: chr, sprite: spr, bankprom, miscprom: misc });
  const m = new Machine(), ldp = new LDP(v.fps || 29.97);
  /* sonido: circuitos sintetizados (SegaLDSound).  Los pulsos llegan con su hora dentro del campo */
  const SR = env.sampleRate || 44100, snd = new SegaLDSound(SR, v.cobra ? 'cobra' : /^astron/.test(set) ? 'astron' : 'galaxy'), sev = [], sq = []; let sT0 = 0, sFrac = 0, sR = 0;
  const ldv = v.vip ? null : new LDV1000(ldp, {}), vip = v.vip ? new VIP9500SG(ldp) : null;
  const banks = new Uint8Array([0xFF, 0xFF, 0xFF, 0xFF]);
  let bank = 0, outLatch = 0xFF, inLatch = 0, txrdy = false, rxrdy = false, txEn = false, rxEn = false, init8251 = false, cpu;
  const lookup = new Uint32Array(4096);
  const w4 = (a, b, c, d) => 0x8F * a + 0x43 * b + 0x1F * c + 0x0E * d, bt = (i, n) => (i >> n) & 1;
  for (let i = 0; i < 4096; i++) lookup[i] = rgba(w4(bt(i, 3), bt(i, 2), bt(i, 1), bt(i, 0)), w4(bt(i, 7), bt(i, 6), bt(i, 5), bt(i, 4)), w4(bt(i, 11), bt(i, 10), bt(i, 9), bt(i, 8)));
  const tileCol = x => lookup[((x & 7) << 1) | ((x & 0x38) << 2) | ((x & 0xC0) << 4)];
  const nmi8251 = () => { if (mem[0xD801] & 0x40) cpu.nmi(); };
  const hits = {}; 
  const rd = a => {
    if (a === 0xBB4 || a === 0x129B || a === 0x10E1 || a === 0xBDC) hits[a] = (hits[a] || 0) + 1;
    if (a >= 0x8000 && a < 0xC000) return rombank[(a - 0x8000) + 0x4000 * bank];
    if (a >= 0xC800 && a < 0xD000) {
      if (!vip) return inLatch;
      if (a & 1) return (txrdy ? 1 : 0) | (rxrdy ? 2 : 0);
      rxrdy = false; return vip.read();
    }
    switch (a) { case 0xD000: return banks[2]; case 0xD001: return banks[3]; case 0xD002: return banks[0]; case 0xD003: return banks[1]; }
    return mem[a];
  };
  const wr = (a, val) => {
    if (a < 0xC000) return;
    if (a >= 0xC800 && a < 0xD000) {
      if (!vip) { outLatch = val; return; }
      if (!(a & 1)) { txrdy = false; vip.write(val); return; }
      if (!init8251) { init8251 = true; return; }
      if (val & 1) { if (!txEn) { txEn = true; txrdy = true; nmi8251(); } } else { txEn = false; txrdy = false; }
      rxEn = !!(val & 4); if (val & 0x40) init8251 = false; return;
    }
    if (a >= 0xF400 && a < 0xF800) { mem[a - 0x400] = val; return; }
    mem[a] = val;
    if (a === 0xD800) sev.push([m.timeUs - sT0, val]);
  };
  cpu = m.addCPU(Z80CPU({ rd, wr, in: () => 0, out: (p, val) => { if ((p & 0xFF) < 2) bank = val & 1; } }), 5000000);
  cpu.reset();
  m.every(FIELD_US, () => { (vip ? ldp : ldp).field(); cpu.irq(); });
  if (vip) m.every(2000, () => { if (vip.ready && !rxrdy && rxEn) { rxrdy = true; nmi8251(); } else if (!txrdy && txEn) { txrdy = true; nmi8251(); } });
  else m.every(FIELD_US, () => { if (mem[0xD801] & 0x40) { ldv.write(outLatch); inLatch = ldv.read(); cpu.nmi(); } }, FIELD_US / 2);
  const W = 256, H = 256, ov = new Uint32Array(W * H);
  const sprPal = i => lookup[mem[0xE000 + i * 2] | ((mem[0xE001 + i * 2] & 15) << 8)];
  return {
    name: set, fps: v.fps || 29.97, ldp, m, res, ow: 256, oh: 240, mem, vip, hits, cpu, st8251: () => ({ txrdy, rxrdy, txEn, rxEn, init8251, q: vip && vip.q.length, log: vip && vip.log.slice(-12).join(',') }),
    runField() {
      sT0 = m.timeUs; m.runUs(FIELD_US);
      sFrac += SR * FIELD_US / 1e6; const n = sFrac | 0; sFrac -= n; let e = 0;
      if (sR > 4096) { sq.splice(0, sR); sR = 0; } if (sq.length - sR > SR / 4) sR = sq.length;
      for (let i = 0; i < n; i++) { const t = i * 1e6 / SR; while (e < sev.length && sev[e][0] <= t) snd.write(sev[e++][1]); sq.push(snd.sample()); }
      while (e < sev.length) snd.write(sev[e++][1]); sev.length = 0;
    },
    input(sw, d) {
      const b = (i, bit) => { banks[i] = d ? banks[i] & ~bit : banks[i] | bit; };
      switch (sw) {
        case SW.UP: b(1, 8); break; case SW.LEFT: b(1, 2); break; case SW.RIGHT: b(1, 1); break; case SW.DOWN: b(1, 4); break;
        case SW.START1: b(0, 0x10); break; case SW.START2: b(0, v.cobra ? 0x20 : 0x40); break;
        case SW.BUTTON1: b(1, 0x10); break; case SW.BUTTON2: if (v.cobra || v.robot) b(0, 0x40); break;   /* Albegas: cambiar de robot (línea START2/CONTINUE) */
        case SW.COIN1: b(0, 1); break; case SW.COIN2: b(0, 2); break; case SW.SERVICE: b(0, 8); break; case SW.TEST: b(0, 4); break;
      }
    },
    draw(buf) {
      ov.fill(0);
      for (let sn = 0; sn < 32; sn++) {
        const sb = 0xC000 + sn * 16, top = mem[sb], bot = mem[sb + 1];
        if (!bot || bot - top <= 0) continue;
        let src = mem[sb + 6] | (mem[sb + 7] << 8); const skip = (mem[sb + 4] | (mem[sb + 5] << 8)) << 16 >> 16;
        for (let row = 0; row < bot - top; row++) {
          src = (src + skip) & 0xFFFF; let s2 = src, x = mem[sb + 2] + ((mem[sb + 3] & 1) << 8) - 3; const y = top + 1 + row;
          for (let guard = 0; guard < 256; guard++) {
            const lo = spr[s2 & 0x7FFF], hi = spr[(s2 & 0x7FFF) + 0x8000];
            if (lo === 0xFF && hi === 0xFF) break;
            let p1 = (lo >> 4) | (hi & 0xF0), p2 = (lo & 15) | ((hi << 4) & 0xF0);
            if (src & 0x8000) { const t = p1; p1 = p2; p2 = t; s2--; } else s2++;
            if (y >= 0 && y < H) { if (p1 && x >= 0 && x < W) ov[y * W + x] = sprPal(p1); if (p2 && x + 1 >= 0 && x + 1 < W) ov[y * W + x + 1] = sprPal(p2); }
            x += 2;
          }
        }
      }
      const tb = (mem[0xD801] & 0x20) << 2;
      for (let cx = 0; cx < 32; cx++) for (let cy = 0; cy < 32; cy++) {
        const code = mem[0xF000 + cy * 32 + cx], hiBits = (code & 0xF8) >> 1;
        for (let y = 0; y < 8; y++) {
          const p0 = chr[code * 8 + y], p1 = chr[code * 8 + y + 0x800], o = (cy * 8 + y) * W + cx * 8;
          for (let x = 0; x < 8; x++) {
            const s = 7 - x, px = bankprom[(((p0 >> s) & 1) | (((p1 >> s) & 1) << 1) | hiBits | tb) & 0x1FF];
            if (px) ov[o + x] = tileCol(px);
          }
        }
      }
      buf.set(ov.subarray(16 * W, 256 * W));
    },
    sample() { return sR < sq.length ? sq[sR++] : 0; }, snd,
    status() { return 'PC ' + cpu.pc.toString(16).padStart(4, '0') + (vip ? ' · VIP9500SG' : ' · LD-V1000') + (snd.v.length ? ' · ' + snd.v.map(x => x.id).join('+') : ''); }
  };
}
DRIVERS.astron = drvAstron;
