/* ==========================================================================
 *  ROAD RUNNER — prototipo laserdisc de Atari Games (1984/1985)
 *  Port a JS del driver roadrunr.cpp de Luis (MAME): 6502 principal + 6502 de
 *  sonido, 22VP931, alfanuméricos 64x32 2bpp y 56 tiras de motion objects 8x16
 *  4bpp sobre el disco (overlay 352x480 entrelazado), 4 POKEY.
 *  Sets 1985: roadrunr, roadrunra, roadrunrnd.  Los 1984 (roadrunr84*) usan otra
 *  placa con otro mapa y, como en MAME, todavía no funcionan.
 *
 *  Correcciones respecto al roadrunr.cpp:
 *   - IRQ 32V latcheada hasta que la CPU la toma (con pulso se perdía la de VBLANK
 *     cuando caía durante el NMI del disco: $02 no avanzaba y el watchdog reiniciaba)
 *     y una de las cuatro líneas dentro del VBLANK del monitor NTSC.
 *   - $1230/$1231 del 6502 de sonido = YM2151 (dirección/dato), no TMS5220.
 *   - las ROM no pasan su checksum: se salta la espera de START en 'PCB FAILURE'.
 *   - BRK de depuración de la NOVRAM → NOP/RTS (se reconstruye como al borrarla).
 *   - búsqueda repetida al mismo cuadro no reinicia la búsqueda del 22VP931.
 *   - motion objects que salen por arriba se dibujan recortados (antes desaparecían).
 *   - el mp4 sigue una posición suavizada (el juego regula la velocidad del camino
 *     con saltos de pista en cada campo; avanza, frena y corre en reversa).
 * ========================================================================== */
const RR_SETS = {
  roadrunr:   { main: ['roadrunr_4000.bin', 'roadrunr_8000.bin', 'roadrunr_c000.bin'], snd: ['roadrunr_snd_4000.bin', 'roadrunr_snd_8000.bin', 'roadrunr_snd_c000.bin'], pf: 'rrpl.bin' },
  roadrunra:  { main: ['roadrunra_4000.bin', 'roadrunra_8000.bin', 'roadrunra_c000.bin'], snd: ['roadrunra_snd_4000.bin', 'roadrunra_snd_8000.bin', 'roadrunra_snd_c000.bin'], pf: 'rrpl.bin' },
  roadrunrnd: { main: ['roadrunrnd_4000.bin', 'roadrunrnd_8000.bin', 'roadrunrnd_c000.bin'], snd: ['roadrunrnd_snd_4000.bin', 'roadrunrnd_snd_8000.bin', 'roadrunrnd_snd_c000.bin'], pf: 'rrpl.bin' },
  roadrunr84:  { main: ['roadrunr84_4000.bin', 'roadrunr84_8000.bin', 'roadrunr84_c000.bin'], snd: [null, 'roadrunr84_snd_8000.bin', 'roadrunr84_snd_c000.bin'], pf: 'rrpl84.bin', old: true },
  roadrunr84a: { main: ['roadrunr84a_4000.bin', 'roadrunr84a_8000.bin', 'roadrunr84a_c000.bin'], snd: [null, 'roadrunr84a_snd_8000.bin', 'roadrunr84a_snd_c000.bin'], pf: 'rrpl84.bin', old: true },
  roadrunr84b: { main: ['roadrunr84b_4000.bin', 'roadrunr84b_8000.bin', 'roadrunr84b_c000.bin'], snd: [null, 'roadrunr84b_snd_8000.bin', 'roadrunr84b_snd_c000.bin'], pf: 'rrpl84.bin', old: true }
};

/* YM2151 (OPM) aproximado: 8 canales de 4 operadores con los 8 algoritmos, realimentación,
   MUL/DT2, TL, envolvente ADSR (AR/D1R/D1L/D2R/RR con escalado por nota) y KC/KF.
   Sin LFO, ruido ni DT1. Suficiente para la música y los efectos del 6502 de sonido. */
function makeOPM(clock, sr) {
  const reg = new Uint8Array(256), SIN = new Float32Array(4096), DB = new Float32Array(1024);
  for (let i = 0; i < 4096; i++) SIN[i] = Math.sin(i / 4096 * Math.PI * 2);
  for (let i = 0; i < 1024; i++) DB[i] = Math.pow(10, -(i / 8) / 20);            /* 1/8 dB por paso */
  const NOTE = [1, 2, 3, 3, 4, 5, 6, 6, 7, 8, 9, 9, 10, 11, 12, 12];
  const DT2 = [1, 1.41, 1.57, 1.73];
  const scale = clock / 3579545, dtS = 1 / sr;
  /* operadores en orden de registro: 0 M1, 1 M2, 2 C1, 3 C2 */
  const ops = []; for (let i = 0; i < 32; i++) ops.push({ ph: 0, inc: 0, env: 96, st: 0, out: 0, ar: 0, d1: 0, d2: 0, rr: 0, sl: 0, tl: 0 });
  const fb = new Float32Array(16);
  const decStep = r => r >= 62 ? 96 : 96 * dtS / (0.0035 * Math.pow(2, (63 - r) / 4));   /* dB por muestra */
  const attK = r => r >= 62 ? 1 : Math.min(1, 2.5 * dtS / (0.0006 * Math.pow(2, (63 - r) / 4)));
  const keyCode = ch => (reg[0x28 + ch] >> 2) & 0x1F;
  const effRate = (r, ch, o) => { if (!r) return 0; const ks = reg[0x80 + o * 8 + ch] >> 6; return Math.min(63, r * 2 + (keyCode(ch) >> (3 - ks))); };
  const freqOf = ch => { const kc = reg[0x28 + ch], kf = reg[0x30 + ch] >> 2; const oct = (kc >> 4) & 7, n = NOTE[kc & 15]; return 440 * scale * Math.pow(2, oct - 4 + (n - 10 + kf / 64) / 12); };
  const updOp = (o, ch) => {
    const op = ops[o * 8 + ch], i = o * 8 + ch;
    const ar = reg[0x80 + i] & 31, d1 = reg[0xA0 + i] & 31, d2 = reg[0xC0 + i] & 31, rr = ((reg[0xE0 + i] & 15) << 1) | 1, sl = reg[0xE0 + i] >> 4;
    op.ar = ar ? attK(effRate(ar, ch, o)) : 0; op.d1 = d1 ? decStep(effRate(d1, ch, o)) : 0; op.d2 = d2 ? decStep(effRate(d2, ch, o)) : 0;
    op.rr = decStep(effRate(rr, ch, o)); op.sl = sl === 15 ? 93 : sl * 3; op.tl = (reg[0x60 + i] & 127) * 0.75;
  };
  const upd = ch => { const f = freqOf(ch); for (let o = 0; o < 4; o++) { const op = ops[o * 8 + ch], mul = reg[0x40 + o * 8 + ch] & 15; op.inc = f * (mul ? mul : 0.5) * DT2[reg[0xC0 + o * 8 + ch] >> 6] * dtS; updOp(o, ch); } };
  const keyOn = (ch, mask) => {
    /* bits 3..6 de $08: M1, C1, M2, C2 → índices 0, 2, 1, 3 */
    const map = [0, 2, 1, 3];
    for (let b = 0; b < 4; b++) { const op = ops[map[b] * 8 + ch], on = (mask >> b) & 1; if (on && (op.st === 0 || op.st === 4)) { op.st = 1; op.ph = 0; } else if (!on && op.st && op.st !== 4) op.st = 4; }
  };
  const run = (op, mod) => {
    switch (op.st) {
      case 0: op.out = 0; return 0;
      case 1: op.env -= (op.env + 8) * op.ar; if (op.env <= 0) { op.env = 0; op.st = 2; } break;
      case 2: op.env += op.d1; if (op.env >= op.sl) { op.env = op.sl; op.st = 3; } break;
      case 3: op.env += op.d2; if (op.env > 96) op.env = 96; break;
      case 4: op.env += op.rr; if (op.env >= 96) { op.env = 96; op.st = 0; } break;
    }
    op.ph += op.inc; if (op.ph >= 1) op.ph -= op.ph | 0;
    const att = op.env + op.tl;
    if (att >= 90) { op.out = 0; return 0; }
    let p = op.ph + mod; p -= Math.floor(p);
    op.out = SIN[(p * 4096) | 0] * DB[(att * 8) | 0];
    return op.out;
  };
  return {
    reg,
    write(a, v) {
      reg[a] = v;
      if (a === 0x08) keyOn(v & 7, (v >> 3) & 15);
      else if (a >= 0x28 && a < 0x38 || a >= 0x40 && a < 0x60 || a >= 0x80) upd(a & 7);
      else if (a >= 0x60 && a < 0x80) updOp((a >> 3) & 3, a & 7);
    },
    status() { return 0; },
    sample() {
      let out = 0;
      for (let ch = 0; ch < 8; ch++) {
        const m1 = ops[ch], m2 = ops[8 + ch], c1 = ops[16 + ch], c2 = ops[24 + ch];
        if (!m1.st && !m2.st && !c1.st && !c2.st) continue;
        const r20 = reg[0x20 + ch], con = r20 & 7, fbl = (r20 >> 3) & 7;
        const fbm = fbl ? (fb[ch * 2] + fb[ch * 2 + 1]) * FBK[fbl] : 0;
        const o1 = run(m1, fbm); fb[ch * 2 + 1] = fb[ch * 2]; fb[ch * 2] = o1;
        let o;
        switch (con) {
          case 0: { const a = run(c1, o1 * 4), b = run(m2, a * 4); o = run(c2, b * 4); break; }
          case 1: { const a = run(c1, 0), b = run(m2, (o1 + a) * 4); o = run(c2, b * 4); break; }
          case 2: { const a = run(c1, 0), b = run(m2, a * 4); o = run(c2, (o1 + b) * 4); break; }
          case 3: { const a = run(c1, o1 * 4), b = run(m2, 0); o = run(c2, (a + b) * 4); break; }
          case 4: { const a = run(c1, o1 * 4), b = run(m2, 0); o = a + run(c2, b * 4); break; }
          case 5: o = run(c1, o1 * 4) + run(m2, o1 * 4) + run(c2, o1 * 4); break;
          case 6: o = run(c1, o1 * 4) + run(m2, 0) + run(c2, 0); break;
          default: o = o1 + run(c1, 0) + run(m2, 0) + run(c2, 0); break;
        }
        out += o;
      }
      return out * 0.18;
    }
  };
}
const FBK = [0, 1 / 128, 1 / 64, 1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 2];

/* el 22VP931 tal como lo usa Road Runner: [00 00 01] play, [00 00 02] still,
   estado [F0|d4 / A0|d4, d3d2, d1d0, flags, 0, 0] */
class VP931RR extends VP931 {
  exec(c) {
    const L = this.ldp;
    if (c[0] === 0x00 && c[1] === 0x00) {
      if (this.log.length < 2000) this.log.push(c.map(x => x.toString(16).padStart(2, '0')).join(' ') + '@' + L.frame);
      if ((c[2] & 0x0F) === 0x02) L.pause(); else L.play();
      return;
    }
    /* el juego repite la búsqueda mientras espera; repetir el mismo destino no la reinicia */
    const hi = c[0] & 0xF0;
    if ((hi === 0xF0 || hi === 0xD0 || hi === 0xE0) && L.status === LDP_SEARCHING) {
      const bcd = b => (b >> 4) * 10 + (b & 15), f = (c[0] & 15) * 10000 + bcd(c[1]) * 100 + bcd(c[2]);
      if (f === L.target) return;
    }
    super.exec(c);
  }
  field() {
    super.field();
    if (!this.inReset) this.out[0] = (this.fieldN === 0 ? 0xF0 : 0xA0) | (Math.floor(this.ldp.frame / 10000) & 0x0F);
    return true;
  }
}

/* 32V: 4 IRQ por campo; una tiene que caer en VBLANK, que es la que sincroniza el manejador
   (el roadrunr.cpp las pone en 96/224/352/480 y ninguna cae en el VBLANK de la pantalla NTSC) */
const RR_IRQ_LINES = [4, 132, 260, 388];
async function drvRoadRunr(lib, set, env) {
  const def = RR_SETS[set] || RR_SETS.roadrunrnd;
  const res = { missing: [], loaded: [] };
  const find = name => { if (!name) return null; for (const s of [set, 'roadrunr', 'roadrunrnd', 'roadrunra']) { const l = lib.sets[s]; const r = l && l.find(x => x.name.toLowerCase() === name); if (r) return r; } for (const s in lib.sets) { const r = lib.sets[s].find(x => x.name.toLowerCase() === name); if (r) return r; } return null; };
  const load = async (name, dst, at, size) => { if (!name) return; const r = find(name); if (!r) { res.missing.push(name); return; } const d = await lib.get(r); dst.set(d.subarray(0, size), at); res.loaded.push(name); };
  const main = new Uint8Array(0x10000), snd = new Uint8Array(0x10000), alphaRom = new Uint8Array(0x2000), moRom = new Uint8Array(0x10000);
  for (let i = 0; i < 3; i++) await load(def.main[i], main, 0x4000 + i * 0x4000, 0x4000);
  for (let i = 0; i < 3; i++) await load(def.snd[i], snd, 0x4000 + i * 0x4000, 0x4000);
  await load('rran.bin', alphaRom, 0, 0x2000);
  for (let p = 0; p < 4; p++) await load('rrmo' + p + '.bin', moRom, p * 0x4000, 0x4000);

  /* init_roadrunr: el vector IRQ/BRK de los volcados vale $FFFF; se apunta al manejador real */
  const patch = (rom, sig) => {
    if (rom[0xFFFE] !== 0xFF || rom[0xFFFF] !== 0xFF) return;
    for (let a = 0x4000; a < 0xFFF0; a++) { let ok = true; for (let k = 0; k < sig.length; k++) if (rom[a + k] !== sig[k]) { ok = false; break; } if (ok) { rom[0xFFFE] = a & 0xFF; rom[0xFFFF] = a >> 8; return; } }
  };
  patch(main, [0x48, 0x8A, 0x48, 0x98, 0x48, 0xD8, 0xE6, 0x14]);
  if (snd[0xFFFE] === 0xB8 && snd[0xFFFF] === 0xF9 && snd[0xF9B8] === 0xFF) { snd[0xFFFE] = 0xFF; snd[0xFFFF] = 0xFF; patch(snd, [0x48, 0x8A, 0x48, 0xD8, 0x8D]); }

  /* corrección NOVRAM: tras un checksum fallido el código hace DEC $0600,X y un BRK de depuración
     que salta el JSR que reconstruye los valores de fábrica; sin depurador conectado cada BRK cae en
     el manejador de IRQ, el contador de VBLANK se desborda y el watchdog reinicia sin fin. Se cambia
     el BRK por NOP (o RTS en la rutina corta) para que se reconstruya la NOVRAM como al borrarla. */
  for (let a = 0x5000; a < 0xFFF0; a++) if (main[a] === 0xDE && main[a + 1] === 0x00 && main[a + 2] === 0x06 && main[a + 3] === 0x00) {
    if (main[a + 4] === 0x20) main[a + 3] = 0xEA; else if (main[a + 4] === 0xA0) main[a + 3] = 0x60;
  }
  /* las ROM de los volcados no pasan su propio checksum (prototipo: L1/J1/XX) y el auto-test de
     encendido se queda en 'PCB FAILURE' esperando START en cada arranque. Como en la placa con ROMs
     buenas, se salta esa espera: JSR chequeo / BEQ ok / JSR espera-START / BNE → JMP ok */
  let skipFail = 0;
  for (let a = 0x5000; a < 0xFFE0; a++) if (main[a] === 0x20 && main[a + 3] === 0xF0 && main[a + 4] === 0x05 && main[a + 5] === 0x20 && main[a + 8] === 0xD0 && main[a + 9] === 0xFB && main[a + 10] === 0xA9 && main[a + 11] === 0x01 && main[a + 12] === 0x85 && main[a + 14] === 0x58) {
    const t = a + 10; main[a + 3] = 0x4C; main[a + 4] = t & 0xFF; main[a + 5] = t >> 8; skipFail = a; break;
  }
  /* gráficos decodificados */
  const alphaPix = new Uint8Array(512 * 64);
  for (let c = 0; c < 512; c++) for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const b = alphaRom[c * 16 + y * 2 + (x >> 2)]; alphaPix[c * 64 + y * 8 + x] = (b >> ((3 - (x & 3)) * 2)) & 3;
  }
  const moPix = new Uint8Array(1024 * 128);
  for (let t = 0; t < 1024; t++) for (let y = 0; y < 16; y++) for (let x = 0; x < 8; x++) {
    let v = 0; for (let p = 0; p < 4; p++) v |= ((moRom[p * 0x4000 + t * 16 + y] >> (7 - x)) & 1) << p; moPix[t * 128 + y * 8 + x] = v;
  }

  const ram = new Uint8Array(0x800), shared = new Uint8Array(0x800), alpharam = new Uint8Array(0x800), work = new Uint8Array(0x700);
  const vram = new Uint8Array(0x2000), sram = new Uint8Array(0x4000 /* 4000-4FFF */), sndram = new Uint8Array(0x1000), nv = new Uint8Array(0x100);
  try { const s = localStorage.getItem('ddn.nv.' + set); if (s) nv.set(JSON.parse(s)); } catch (e) {}
  let nvDirty = 0;
  const pal = new Uint32Array(1024);
  const pal5 = v => (v << 3) | (v >> 2), pal4 = v => (v << 4) | v;

  const m = new Machine(), ldp = new LDP(29.97), vp = new VP931RR(ldp);
  ldp.squelchSearch = true;
  const pk = [0, 1, 2, 3].map(() => makePOKEY(14318181 / 8, env.sampleRate));
  /* corrección: $1230/$1231 del 6502 de sonido es el YM2151 (registro / dato: $08 key-on, $20+ch,
     $28 KC, $30 KF, $60 TL… con espera de BUSY en $1231.7), no el TMS5220 que decía el driver */
  const opm = makeOPM(3579545, env.sampleRate); let opmAddr = 0;
  let wd = 0, resets = 0, soundAck = 0, ldNmiEn = 0, ldWrite = 0, ldRead = 0, ldStrobe = 1, adcCh = 0, ldVideoOn = 0, vblank = false, sndHeld = true;
  const inp = { in0: 0xFF, in1: 0xFF, adc: [0x80, 0x80] };
  let cpu, scpu;
  const lineUs = FIELD_US / 525;
  let fieldStart = 0;
  const vpos = () => Math.min(524, Math.floor((m.timeUs - fieldStart) / lineUs));
  const ldNmi = () => { if (ldNmiEn) cpu.nmi(); };

  const rd = a => {
    if (a < 0x0800) return ram[a];
    if (a < 0x1000) return shared[a & 0x7FF];
    if (a < 0x1800) return alpharam[a & 0x7FF];
    if (a < 0x1F00) return work[a - 0x1800];
    if (a < 0x2000) {
      const r = a & 0xE0;
      if (r === 0x00) { let v = 0; if (vblank) v |= 1; if (soundAck) v |= 8; v |= inp.in1 & 0x10; v |= 0x40; if (vp.dav) v |= 0x80; return v; }
      if (r === 0x20) return inp.in0;
      if (r === 0x60) return (vpos() >> 1) & 0xFF;
      if (r === 0x80) return inp.adc[adcCh & 1];
      if (r === 0xA0) return 0x00;
      if (r === 0xE0) return ldRead;
      return 0xFF;
    }
    if (a < 0x4000) return vram[a - 0x2000];
    if (a < 0x5000) return sram[a - 0x4000];
    return main[a];
  };
  const wr = (a, v) => {
    if (a < 0x0800) { ram[a] = v; return; }
    if (a < 0x1000) { shared[a & 0x7FF] = v; return; }
    if (a < 0x1800) { alpharam[a & 0x7FF] = v; return; }
    if (a < 0x1F00) { work[a - 0x1800] = v; return; }
    if (a < 0x2000) {
      const o = a & 0xFF;
      if (o === 0x00) { const run = (v & 0x80) !== 0; if (run && sndHeld) { scpu.reset(); } sndHeld = !run; scpu.held = sndHeld; return; }
      if (o === 0x02) { soundAck = 0; scpu.nmi(); return; }
      if (o === 0x06) { ldVideoOn = (v >> 7) & 1; return; }
      if (o === 0x08) { ldNmiEn = (v >> 7) & 1; if (ldNmiEn && vp.dav) cpu.nmi(); return; }
      if (o === 0x0C) { const st = (v >> 7) & 1; if (ldStrobe && !st) vp.write(ldWrite); ldStrobe = st; return; }
      if (o >= 0xC0 && o < 0xE0) { ldRead = vp.read(); return; }
      if (o >= 0xE0) { ldWrite = v; return; }
      if (o >= 0x80 && o < 0x84) { adcCh = (o >> 1) & 1; return; }
      if (o >= 0x70 && o < 0x74) { wd = 0; return; }
      return;
    }
    if (a < 0x4000) {
      const off = a - 0x2000; vram[off] = v;
      if (off < 0x800) {
        const i = off >> 1, w = (vram[i * 2] << 8) | vram[i * 2 + 1];
        const r = (w >> 9) & 0x1F, g = (w >> 4) & 0x1F, b = w & 0x0F;
        pal[i] = rgba(pal5(r), pal5(g), pal4(b), (w & 0x8000) ? 0 : 255);
      }
      return;
    }
    if (a < 0x5000) { sram[a - 0x4000] = v; return; }
  };
  /* CPU de sonido */
  const srd = a => {
    if (a < 0x1000) return sndram[a];
    if (a < 0x1100) return nv[a & 0xFF];
    if (a === 0x1231 || a === 0x1230) return opm.status();   /* YM2151: BUSY = 0 */
    if (a >= 0x1240 && a < 0x1280) return pk[(a >> 4) & 3].read(a & 15);
    if (a >= 0x1280 && a < 0x1288) return 0x00;           /* sección YM2151 */
    if (a >= 0x3000 && a < 0x3800) return shared[a & 0x7FF];
    if (a >= 0x4000) return snd[a];
    return 0xFF;
  };
  const swr = (a, v) => {
    if (a < 0x1000) { sndram[a] = v; return; }
    if (a < 0x1100) { if (nv[a & 0xFF] !== v) { nv[a & 0xFF] = v; nvDirty = 120; } return; }
    if (a >= 0x1240 && a < 0x1280) { pk[(a >> 4) & 3].write(a & 15, v); return; }
    if (a === 0x1230) { opmAddr = v; return; }
    if (a === 0x1231) { opm.write(opmAddr, v); return; }
    if (a >= 0x3000 && a < 0x3800) { shared[a & 0x7FF] = v; return; }
    if (a >= 0x3800 && a < 0x4000) { soundAck = 1; return; }
  };
  cpu = m.addCPU(M6502CPU(rd, wr), 14318181 / 8);
  scpu = m.addCPU(M6502CPU(srd, swr), 14318181 / 8);
  cpu.reset(); scpu.reset(); scpu.held = true;
  cpu.c.autoAck = true; scpu.c.autoAck = true;
  /* 32V latcheado: la IRQ queda pendiente hasta que la CPU la toma (si llega con I=1 durante el NMI del
     disco no se pierde; con un pulso de 25 µs se perdía la de VBLANK y $02 nunca avanzaba) */
  const pulseIrq = c => { c.irq(true); };
  /* pantalla NTSC de MAME: 525 líneas por campo; 32V → IRQ en 96, 224, 352 y 480 a las dos CPU */
  m.every(FIELD_US, () => {
    fieldStart = m.timeUs;
    vblank = true; m.after(44 * lineUs, () => { vblank = false; });
    for (const l of RR_IRQ_LINES) m.after(l * lineUs, () => { pulseIrq(cpu); if (!scpu.held) pulseIrq(scpu); });
    if (vp.field()) ldNmi();
    /* watchdog: 60 campos sin escribir $1F70 → reset */
    if (++wd > 60) { wd = 0; resets++; cpu.reset(); scpu.reset(); scpu.held = sndHeld = true; soundAck = 0; ldNmiEn = 0; ldStrobe = 1; }
    if (nvDirty && --nvDirty === 0) { try { localStorage.setItem('ddn.nv.' + set, JSON.stringify(Array.from(nv))); } catch (e) {} }
  }, 0.001);

  let vReal = 1, vDisp = 1, vVel = 0, vHi = 0; const vHist = new Float64Array(16);
  const W = 352, H = 480;
  const draw = buf => {
    buf.fill(ldVideoOn ? 0 : 0xFF000000);
    /* motion objects: 56 tiras de 30 casillas 8x16; la de índice más bajo queda arriba */
    for (let i = 55; i >= 0; i--) {
      const vp9 = (vram[0x1F00 + i * 2] << 1) | (vram[0x1F01 + i * 2] >> 7);
      let hpos = (vram[0x1F80 + i * 2] << 1) | (vram[0x1F81 + i * 2] >> 7);
      const bank = vram[0x1F81 + i * 2] & 3;
      if (hpos >= 512 - 8) hpos -= 512;                    /* tira que entra por la izquierda */
      for (let slot = 0; slot < 30; slot++) {
        const code = vram[0x1000 + slot * 0x80 + i * 2 + 1];
        if (!code) continue;
        let y0 = (slot * 16 + 152 - vp9) & 0x1FF;
        if (y0 >= H) { if (y0 > 512 - 16) y0 -= 512; else continue; }   /* corrección: la casilla que sale por arriba se dibuja recortada */
        const src = ((bank << 8) | code) * 128, pbase = 0x100 | (bank << 6);
        for (let y = 0; y < 16; y++) {
          const sy = y0 + y; if (sy < 0 || sy >= H) continue;
          const row = sy * W;
          for (let x = 0; x < 8; x++) {
            const sx = hpos + x; if (sx < 0 || sx >= W) continue;
            const p = moPix[src + y * 8 + x]; if (p) buf[row + sx] = pal[pbase | p];
          }
        }
      }
    }
    /* alfanuméricos: 44x30 visibles, línea doblada a 480 */
    for (let row = 0; row < 30; row++) for (let col = 0; col < 44; col++) {
      const code = alpharam[row * 64 + col]; if (!code) continue;
      const src = code * 64;
      for (let y = 0; y < 16; y++) {
        const o = (row * 16 + y) * W + col * 8;
        for (let x = 0; x < 8; x++) { const p = alphaPix[src + (y >> 1) * 8 + x]; if (p) buf[o + x] = pal[p << 6] | 0xFF000000; }
      }
    }
  };
  let ax = 0, ay = 0;
  const setAdc = () => { inp.adc[0] = Math.max(0, Math.min(255, 0x80 - ax * 0x60)); inp.adc[1] = Math.max(0, Math.min(255, 0x80 + ay * 0x60)); };
  return {
    name: set, fps: 29.97, skipFail, ldp, m, res, ow: W, oh: H, vp, dbg: { ram, shared, sndram, main, work, vram, alpharam, nv, rd, get cpu() { return cpu; }, get scpu() { return scpu; } },
    get videoBlank() { return !ldVideoOn; },
    /* el juego regula la velocidad del camino con saltos de pista en cada campo (+3/−1, +1/−1…);
       el mp4 se pide con una posición suavizada (velocidad media + corrección) para no buscar
       hacia atrás en cada campo; los saltos grandes (búsquedas, cambio de etapa) van directos */
    runField() {
      m.runUs(FIELD_US);
      const real = ldp.frame + ldp.frac, d = real - vReal; vReal = real;
      if (ldp.status !== LDP_PLAYING || Math.abs(d) > 12 || Math.abs(real - vDisp) > 12) { vDisp = real; vVel = ldp.status === LDP_PLAYING ? 0.5 : 0; vHist.fill(0.5); return; }
      vHist[vHi] = d; vHi = (vHi + 1) % vHist.length;
      let sum = 0; for (const x of vHist) sum += x; vVel = sum / vHist.length;
      vDisp += vVel; vDisp += (real - vDisp) * 0.15;
    },
    get vidFrame() { return vDisp; },
    get vidRate() { return vVel * 2; },
    input(sw, d) {
      const b0 = bit => { inp.in0 = d ? inp.in0 & ~bit : inp.in0 | bit; };
      switch (sw) {
        case SW.COIN1: b0(0x01); break; case SW.COIN2: b0(0x02); break; case SW.START1: b0(0x10); break; case SW.START2: b0(0x20); break;
        case SW.BUTTON1: b0(0x40); break; case SW.BUTTON2: b0(0x80); break; case SW.BUTTON3: b0(0xC0); break;
        case SW.TEST: if (d) inp.in0 ^= 0x08; break; case SW.SERVICE: b0(0x04); break;
        case SW.TILT: inp.in1 = d ? inp.in1 & ~0x10 : inp.in1 | 0x10; break;
        case SW.LEFT: ax = d ? -1 : (ax < 0 ? 0 : ax); setAdc(); break; case SW.RIGHT: ax = d ? 1 : (ax > 0 ? 0 : ax); setAdc(); break;
        case SW.UP: ay = d ? -1 : (ay < 0 ? 0 : ay); setAdc(); break; case SW.DOWN: ay = d ? 1 : (ay > 0 ? 0 : ay); setAdc(); break;
      }
    },
    gamepad(seat, gp) { if (seat) return; let x = gp.axes[0] || 0, y = gp.axes[1] || 0; if (Math.abs(x) < 0.15) x = 0; if (Math.abs(y) < 0.15) y = 0; ax = x; ay = y; setAdc(); },
    draw,
    sample() {
      return (pk[0].sample() + pk[1].sample() + pk[2].sample() + pk[3].sample()) * 0.45 + opm.sample();
    },
    status() { return '6502 ' + cpu.pc.toString(16).padStart(4, '0') + '/' + scpu.pc.toString(16).padStart(4, '0') + ' · 22VP931 ' + ldp.frame + (resets ? ' · resets ' + resets : '') + (def.old ? ' · placa 1984 (no funciona)' : ''); }
  };
}
DRIVERS.roadrunr = drvRoadRunr;

;
