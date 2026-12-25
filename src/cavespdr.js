/* Cave Speeder (Taito 1992, ride IDYA) — reconstrucción de Luis (Teletronics 2026) como clon de Galactic Storm
   con laserdisc. Placa: 68EC020 16 MHz, sprites galastrm con zoom + mapa de sprites, capa FG del TC0100SCN
   (2 bpp desde RAM), paleta TC0110PCR (xBGR555), mezclador nuevo (bit 2: paleta F00-FFF al 50 %),
   MC68681 canal A → Pioneer LD-V8000 (protocolo LD-V4200: FR SE PL ST ?F AD VD), EEPROM 93C46.
   Driver cavespdr.cpp de Luis portado a JS. El sonido de la placa (Taito EN, ROMs de galastrm) no se emula:
   la música y las voces vienen del disco. */
'use strict';


/* 32×32 → 64 sin signo, como [alto, bajo] */
function mulU64(a, b) {
  const a0 = a & 0xFFFF, a1 = a >>> 16, b0 = b & 0xFFFF, b1 = b >>> 16;
  const p00 = a0 * b0, p01 = a0 * b1, p10 = a1 * b0, p11 = a1 * b1;
  const mid = p01 + p10 + Math.floor(p00 / 65536);              /* < 2^34 */
  const lo = (((mid & 0xFFFF) * 65536) + (p00 & 0xFFFF)) >>> 0;
  const hi = (p11 + Math.floor(mid / 65536)) >>> 0;
  return [hi, lo];
}
/* (alto:bajo) / d sin signo; null si el cociente no cabe en 32 bits */
function divU64(hi, lo, d) {
  if (hi >= d) return null;
  if (hi === 0) return [Math.floor(lo / d) >>> 0, (lo % d) >>> 0];
  let r = hi, q = 0;
  for (let i = 31; i >= 0; i--) {
    const carry = r >= 0x80000000;
    r = ((r * 2) + ((lo >>> i) & 1));                             /* hasta 2^33, exacto en double */
    q = q * 2;
    if (carry || r >= d) { r -= d; q += 1; }
  }
  return [q >>> 0, r >>> 0];
}

/* --- 68EC020: el núcleo 68000 + lo que usa el programa (MULS.L/MULU.L, DIVS.L/DIVU.L, EXTB.L,
       índices con escala y formato completo, accesos no alineados, Bcc.L, LINK.L, RTD, TST An) --- */
class M68EC020 extends M68K {
  constructor(bus) { super(bus); this.patch020(); }
  r16(a) { a &= 0xffffff; if (a & 1) return (this.bus.r8(a) << 8) | this.bus.r8((a + 1) & 0xffffff); return this.bus.r16(a); }
  r32(a) { a &= 0xffffff; return ((this.r16(a) << 16) | this.r16((a + 2) & 0xffffff)) | 0; }
  w16(a, v) { a &= 0xffffff; if (a & 1) { this.bus.w8(a, (v >> 8) & 0xff); this.bus.w8((a + 1) & 0xffffff, v & 0xff); return; } this.bus.w16(a, v & 0xffff); }
  w32(a, v) { a &= 0xffffff; this.w16(a, (v >>> 16) & 0xffff); this.w16((a + 2) & 0xffffff, v & 0xffff); }
  indexEA(base) {
    const ext = this.fetch16(), r = (ext >> 12) & 7, scale = (ext >> 9) & 3;
    let idx = (ext & 0x8000) ? this.a[r] : this.d[r];
    if (!(ext & 0x800)) idx = (idx << 16) >> 16;
    idx = (idx << scale) | 0;
    if (!(ext & 0x100)) return (base + idx + ((ext << 24) >> 24)) | 0;
    /* formato completo */
    if (ext & 0x80) base = 0;
    if (ext & 0x40) idx = 0;
    const bds = (ext >> 4) & 3; let bd = 0;
    if (bds === 2) bd = (this.fetch16() << 16) >> 16; else if (bds === 3) bd = this.fetch32();
    const iis = ext & 7; this.cycles += 4;
    if (iis === 0) return (base + bd + idx) | 0;
    let od = 0; const ods = iis & 3;
    const post = !!(iis & 4);
    if (post && (ext & 0x40)) return 0;
    let a;
    if (!post) a = this.r32((base + bd + idx) | 0);
    else a = (this.r32((base + bd) | 0) + idx) | 0;
    if (ods === 2) od = (this.fetch16() << 16) >> 16; else if (ods === 3) od = this.fetch32();
    return (a + od) | 0;
  }
  patch020() {
    const t = this.tbl = this.tbl.slice ? this.tbl.slice() : Array.from(this.tbl);
    const self = this;
    const eaOK = (mode, reg) => !(mode === 1) && !(mode === 7 && reg > 4);
    for (let ea = 0; ea < 64; ea++) {
      const mode = ea >> 3, reg = ea & 7; if (!eaOK(mode, reg)) continue;
      /* MULS.L / MULU.L (sin BigInt: Chakra no lo tiene) */
      t[0x4C00 | ea] = function () {
        const ext = this.fetch16(), src = this.readEA(mode, reg, 4), dl = (ext >> 12) & 7, dh = ext & 7, sgn = ext & 0x800, big = ext & 0x400;
        let a = src >>> 0, b = this.d[dl] >>> 0, neg = false;
        if (sgn) { if (src < 0) { a = (-src) >>> 0; neg = !neg; } if ((this.d[dl] | 0) < 0) { b = (-(this.d[dl] | 0)) >>> 0; neg = !neg; } }
        let [hi, lo] = mulU64(a, b);
        if (neg) { lo = (~lo + 1) >>> 0; hi = (~hi + (lo === 0 ? 1 : 0)) >>> 0; }
        this.c = 0;
        if (big) { this.d[dh] = hi | 0; this.d[dl] = lo | 0; this.v = 0; this.z = (lo === 0 && hi === 0) ? 1 : 0; this.n = (hi >>> 31) & 1; }
        else {
          this.d[dl] = lo | 0; this.z = lo === 0 ? 1 : 0; this.n = (lo >>> 31) & 1;
          this.v = sgn ? ((hi | 0) !== ((lo | 0) >> 31) ? 1 : 0) : (hi !== 0 ? 1 : 0);
        }
        this.cycles += 40;
      };
      /* DIVS.L / DIVU.L / DIVSL.L / DIVUL.L */
      t[0x4C40 | ea] = function () {
        const ext = this.fetch16(), src = this.readEA(mode, reg, 4), dq = (ext >> 12) & 7, dr = ext & 7, sgn = ext & 0x800, big = ext & 0x400;
        if ((src | 0) === 0) { this.exception(5); return; }
        let hi = big ? this.d[dr] >>> 0 : 0, lo = this.d[dq] >>> 0, d = src >>> 0, nn = false, dn = false;
        if (sgn) {
          if (big) { if (hi & 0x80000000) { lo = (~lo + 1) >>> 0; hi = (~hi + (lo === 0 ? 1 : 0)) >>> 0; nn = true; } }
          else if (lo & 0x80000000) { lo = (-(lo | 0)) >>> 0; nn = true; }
          if (src < 0) { d = (-src) >>> 0; dn = true; }
        }
        this.c = 0;
        const r = divU64(hi, lo, d);
        if (!r) { this.v = 1; this.cycles += 70; return; }
        let [q, rem] = r;
        if (sgn) {
          const qneg = nn !== dn;
          if (qneg ? q > 0x80000000 : q > 0x7FFFFFFF) { this.v = 1; this.cycles += 70; return; }
          q = qneg ? -q : q; rem = nn ? -rem : rem;
        }
        if (dr !== dq) this.d[dr] = rem | 0;
        this.d[dq] = q | 0; this.v = 0; this.z = (q | 0) === 0 ? 1 : 0; this.n = ((q | 0) >>> 31) & 1;
        this.cycles += 70;
      };
    }
    /* EXTB.L */
    for (let r = 0; r < 8; r++) t[0x49C0 | r] = function () { const v = (this.d[r] << 24) >> 24; this.d[r] = v; this.n = v < 0 ? 1 : 0; this.z = v === 0 ? 1 : 0; this.v = this.c = 0; this.cycles += 4; };
    /* LINK.L */
    for (let r = 0; r < 8; r++) t[0x4808 | r] = function () { const d = this.fetch32(); this.a[7] -= 4; this.w32(this.a[7], this.a[r]); this.a[r] = this.a[7]; this.a[7] = (this.a[7] + d) | 0; this.cycles += 16; };
    /* RTD */
    t[0x4E74] = function () { const d = (this.fetch16() << 16) >> 16; this.pc = this.r32(this.a[7]) & 0xffffff; this.a[7] = (this.a[7] + 4 + d) | 0; this.cycles += 16; };
    /* TST.W/L An y TST con inmediato / PC */
    for (const [sz, size] of [[1, 2], [2, 4]]) for (let r = 0; r < 8; r++) t[0x4A00 | (sz << 6) | 8 | r] = function () { const v = size === 2 ? (this.a[r] << 16) >> 16 : this.a[r]; this.n = v < 0 ? 1 : 0; this.z = v === 0 ? 1 : 0; this.v = this.c = 0; this.cycles += 4; };
    /* Bcc / BRA / BSR con desplazamiento de 32 bits ($FF) */
    const old = t;
    for (let cc = 0; cc < 16; cc++) {
      const op = 0x6000 | (cc << 8) | 0xFF, prev = old[op];
      t[op] = function () {
        const base = this.pc, d = this.fetch32();
        if (cc === 1) { this.a[7] -= 4; this.w32(this.a[7], this.pc); this.pc = (base + d) & 0xffffff; this.cycles += 18; return; }
        if (cc === 0 || this.testCC(cc)) this.pc = (base + d) & 0xffffff;
        this.cycles += 10;
      };
    }
    /* MOVEC / otros no implementados: avisan una vez */
    for (let op = 0; op < 0x10000; op++) if (!t[op]) t[op] = function (o) { this.illegal(); };
  }
  run(cycles) {
    const target = this.cycles + cycles;
    while (this.cycles < target) {
      this.checkIRQ();
      if (this.stopped || this.halted) { this.cycles = target; break; }
      if (this.pc === this.idlePC && this.idle && this.idle()) { this.cycles = target; break; }   /* bucle de espera: nada cambia hasta la próxima IRQ */
      this.ppc = this.pc;
      const op = this.fetch16();
      this.op = op;
      this.tbl[op].call(this, op);
    }
  }
  testCC(cc) {
    const { n, z, v, c } = this;
    switch (cc) {
      case 0: return true; case 1: return false; case 2: return !c && !z; case 3: return !!(c || z);
      case 4: return !c; case 5: return !!c; case 6: return !z; case 7: return !!z;
      case 8: return !v; case 9: return !!v; case 10: return !n; case 11: return !!n;
      case 12: return n === v; case 13: return n !== v; case 14: return !z && n === v; case 15: return !!(z || n !== v);
    }
  }
}

/* --- EEPROM 93C46 de 16 bits (64 palabras) --- */
function make93C46(store) {
  const mem = new Uint16Array(64).fill(0xFFFF);
  try { const s = store.load(); if (s && s.length === 64) mem.set(s); } catch (e) {}
  let cs = 0, clk = 0, di = 0, sh = 0, bits = 0, mode = 0, outBits = 0, outVal = 0, ewen = false, dout = 1, wa = 0;
  const E = {
    mem,
    write(nCs, nDi, nClk) {
      if (!nCs) { cs = 0; bits = 0; sh = 0; mode = 0; dout = 1; clk = nClk; return; }
      if (!cs) { cs = 1; bits = 0; sh = 0; mode = 0; }
      di = nDi;
      if (nClk && !clk) {            /* flanco de subida */
        if (mode === 2) {             /* leyendo: sacar el siguiente bit */
          dout = (outVal >> 15) & 1; outVal = (outVal << 1) & 0xFFFF; if (--outBits <= 0) { mode = 0; }
        } else if (mode === 3) {      /* escribiendo dato */
          sh = ((sh << 1) | di) & 0xFFFF; if (++bits === 16) { if (ewen) { mem[wa] = sh; store.save(mem); } mode = 0; bits = 0; sh = 0; dout = 1; }
        } else if (mode === 4) {      /* WRAL */
          sh = ((sh << 1) | di) & 0xFFFF; if (++bits === 16) { if (ewen) { mem.fill(sh); store.save(mem); } mode = 0; bits = 0; sh = 0; dout = 1; }
        } else {
          if (bits === 0 && !di) { /* esperando bit de inicio */ }
          else {
            sh = (sh << 1) | di; bits++;
            if (bits === 9) {         /* 1 + 2 de opcode + 6 de dirección */
              const opc = (sh >> 6) & 3, adr = sh & 63; bits = 0; sh = 0;
              if (opc === 2) { mode = 2; outVal = mem[adr]; outBits = 16; dout = 0; }
              else if (opc === 1) { mode = 3; wa = adr; }
              else if (opc === 3) { if (ewen) { mem[adr] = 0xFFFF; store.save(mem); } dout = 1; }
              else { const s2 = adr >> 4; if (s2 === 3) ewen = true; else if (s2 === 0) ewen = false; else if (s2 === 2) { if (ewen) { mem.fill(0xFFFF); store.save(mem); } } else if (s2 === 1) { mode = 4; } }
            }
          }
        }
      }
      clk = nClk;
    },
    get dout() { return cs ? dout : 1; }
  };
  return E;
}

/* --- Pioneer LD-V8000 (protocolo LD-V4200) por RS-232 --- */
function makeLDV4200(ldp, fps) {
  const L = { rx: [], line: '', log: [], pendingR: 0, searchLeft: 0, arg: '', vd: true, ad: 3 };
  const reply = s => { for (const ch of s) L.rx.push(ch.charCodeAt(0)); };
  const exec = cmdline => {
    if (L.log.length > 300) L.log.shift(); L.log.push(cmdline + '@' + ldp.frame);
    let i = 0, arg = '';
    const s = cmdline.toUpperCase();
    while (i < s.length) {
      const ch = s[i];
      if (ch >= '0' && ch <= '9') { arg += ch; i++; continue; }
      if (ch === ' ') { i++; continue; }
      const op = s.substr(i, 2); i += 2;
      switch (op) {
        case 'FR': reply('R\r'); break;                              /* modo cuadro */
        case 'SE': {                                                  /* búsqueda */
          const f = parseInt(arg || '0', 10); const dist = Math.abs(f - ldp.frame);
          ldp.searchFields = dist < 3 ? 2 : Math.min(30, 3 + Math.floor(dist / 600));
          ldp.search(f, false); L.searchLeft = 1; break;               /* la R sale al terminar */
        }
        case 'PL': ldp.play(); reply('R\r'); break;
        case 'ST': case 'PA': ldp.pause(); reply('R\r'); break;
        case '?F': { const f = Math.max(0, Math.floor(ldp.frame)); reply(String(f).padStart(5, '0') + '\r'); break; }
        case 'AD': L.ad = parseInt(arg || '3', 10); ldp.audio1 = !!(L.ad & 1); ldp.audio2 = !!(L.ad & 2); reply('R\r'); break;
        case 'VD': L.vd = arg !== '0'; reply('R\r'); break;
        case 'CL': case 'RJ': case 'SA': reply('R\r'); break;
        default: reply('E04\r');
      }
      arg = '';
    }
  };
  L.tx = b => { const c = String.fromCharCode(b & 0x7F); if (c === '\r' || c === '\n') { if (L.line.length) exec(L.line); L.line = ''; } else L.line += c; };
  L.field = () => {
    const was = ldp.status === LDP_SEARCHING;
    ldp.field();
    if (L.searchLeft && was && ldp.status !== LDP_SEARCHING) { L.searchLeft = 0; reply('R\r'); }
  };
  return L;
}

/* --- MC68681: canal A ↔ reproductor, canal B y temporizador sin uso --- */
function make68681(ld) {
  const R = new Uint8Array(16);
  return {
    read(n) {
      switch (n) {
        case 1: return (ld.rx.length ? 0x01 : 0) | 0x0C;          /* SRA: RxRDY, TxRDY, TxEMT */
        case 3: return ld.rx.length ? ld.rx.shift() : 0;            /* RHRA */
        case 5: return (ld.rx.length ? 0x02 : 0) | 0x11;            /* ISR */
        case 9: return 0x0C;                                        /* SRB */
        case 13: return 0xFF;                                       /* IP */
      }
      return R[n];
    },
    write(n, v) { R[n] = v; if (n === 3) ld.tx(v); }
  };
}

async function drvCaveSpeeder(lib, set, env) {
  const res = { missing: [], loaded: [] };
  const find = name => {
    let r = (lib.sets[set] || []).find(x => x.name.toLowerCase() === name);
    if (!r) for (const k in lib.sets) { r = lib.sets[k].find(x => x.name.toLowerCase() === name); if (r) break; }
    return r;
  };
  const get = async (name, size) => { const r = find(name); if (!r) { res.missing.push(name); return new Uint8Array(size); } res.loaded.push(r.name); return await lib.get(r); };
  const prg = new Uint8Array(0x100000);
  const P = [await get('cs-15.ic105', 0x40000), await get('cs-12.ic102', 0x40000), await get('cs-13.ic103', 0x40000), await get('cs-14.ic104', 0x40000)];
  for (let i = 0; i < 0x40000; i++) for (let k = 0; k < 4; k++) prg[i * 4 + k] = P[k][i];
  /* OBJ 16×16 4 bpp: ROM_LOAD64_WORD cs-02, cs-01, cs-04, cs-03 */
  const O = [await get('cs-02.ic50', 0x100000), await get('cs-01.ic51', 0x100000), await get('cs-04.ic66', 0x100000), await get('cs-03.ic67', 0x100000)];
  const NT = 0x400000 / 128, tiles = new Uint8Array(NT * 256);
  for (let t = 0; t < NT; t++) for (let y = 0; y < 16; y++) {
    const ro = (t * 128 + y * 8) >> 1;                       /* índice de palabra de 16 bits dentro de la región */
    const w = [0, 1, 2, 3].map(k => { const wi = ro + k, src = O[wi & 3], bi = (wi >> 2) * 2; return (src[bi] << 8) | src[bi + 1]; });
    for (let x = 0; x < 16; x++) {
      const b = 15 - x;
      tiles[t * 256 + y * 16 + x] = (((w[0] >> b) & 1) << 3) | (((w[1] >> b) & 1) << 2) | (((w[2] >> b) & 1) << 1) | ((w[3] >> b) & 1);
    }
  }
  const smRaw = await get('cs-11.ic90', 0x80000), spritemap = new Uint16Array(0x40000);
  for (let i = 0; i < 0x40000; i++) spritemap[i] = smRaw[i * 2] | (smRaw[i * 2 + 1] << 8);

  const ram = new Uint8Array(0x20000), spr = new Uint16Array(0x2000), scn = new Uint16Array(0x8000), tc480 = new Uint8Array(0x10000), dpram = new Uint8Array(0x800);
  const palRaw = new Uint16Array(0x1000), pal = new Uint32Array(0x1000);
  let palAddr = 0, mixer = 0, adcCh = 0;
  const inp = { in0: 0xFF, in1: 0xFF, in2: 0xFF, in3: 0xFF, st: [0x80, 0x80, 0x80, 0x80] };
  const FPS = 30;
  const ldp = new LDP(FPS); ldp.squelchSearch = true;
  const ld = makeLDV4200(ldp, FPS), duart = make68681(ld);
  const ee = make93C46({
    load() { try { const s = localStorage.getItem('ddn.nv.' + set); return s ? JSON.parse(s) : null; } catch (e) { return null; } },
    save(m) { try { localStorage.setItem('ddn.nv.' + set, JSON.stringify(Array.from(m))); } catch (e) {} }
  });
  let irq5 = false, irq6 = false, adcT = -1;
  const sndq = [];
  const rd8 = a => {
    if (a < 0x100000) return prg[a];
    if (a >= 0x200000 && a < 0x220000) return ram[a - 0x200000];
    if (a >= 0x300000 && a < 0x304000) { const w = spr[(a - 0x300000) >> 1]; return a & 1 ? w & 0xFF : w >> 8; }
    if (a >= 0x400000 && a < 0x400008) {
      switch (a & 7) { case 0: return (inp.in0 & 0xFE) | (ee.dout & 1); case 2: return inp.in1; case 3: return inp.in2; case 7: return inp.in3; }
      return 0xFF;
    }
    if (a >= 0x500000 && a < 0x500008) return inp.st[a & 3];
    if (a >= 0x600000 && a < 0x600800) return dpram[a & 0x7FF];
    if (a >= 0x800000 && a < 0x810000) return tc480[a & 0xFFFF];
    if (a >= 0xD00000 && a < 0xD10000) { const w = scn[(a & 0xFFFF) >> 1]; return a & 1 ? w & 0xFF : w >> 8; }
    if (a >= 0xE00000 && a < 0xE00040) return (a & 3) === 3 ? duart.read((a >> 2) & 15) : 0xFF;
    if (a >= 0xE10000 && a < 0xE10004) return (mixer >>> ((3 - (a & 3)) * 8)) & 0xFF;
    return 0xFF;
  };
  const wr8 = (a, v) => {
    if (a >= 0x200000 && a < 0x220000) { ram[a - 0x200000] = v; return; }
    if (a >= 0x300000 && a < 0x304000) { const i = (a - 0x300000) >> 1; spr[i] = a & 1 ? (spr[i] & 0xFF00) | v : (spr[i] & 0xFF) | (v << 8); return; }
    if (a >= 0x400000 && a < 0x400008) {
      switch (a & 7) { case 6: ee.write((v >> 4) & 1, (v >> 5) & 1, (v >> 6) & 1); break; }
      return;
    }
    if (a >= 0x500000 && a < 0x500008) { adcCh = a & 3; adcT = 2; return; }
    if (a >= 0x600000 && a < 0x600800) { dpram[a & 0x7FF] = v; return; }
    if (a >= 0x800000 && a < 0x810000) { tc480[a & 0xFFFF] = v; return; }
    if (a >= 0xD00000 && a < 0xD10000) { const i = (a & 0xFFFF) >> 1; scn[i] = a & 1 ? (scn[i] & 0xFF00) | v : (scn[i] & 0xFF) | (v << 8); return; }
    if (a >= 0xE00000 && a < 0xE00040) { if ((a & 3) === 3) duart.write((a >> 2) & 15, v); return; }
    if (a >= 0xE10000 && a < 0xE10004) { const sh = (3 - (a & 3)) * 8; mixer = ((mixer & ~(0xFF << sh)) | (v << sh)) >>> 0; return; }
    if (a >= 0x900000 && a < 0x900004) { if (a & 2) { /* dato por bytes: raro */ } return; }
  };
  const setPal = (i, v) => { palRaw[i] = v; const r = (v & 31), g = (v >> 5) & 31, b = (v >> 10) & 31; pal[i] = ((r << 3 | r >> 2)) | ((g << 3 | g >> 2) << 8) | ((b << 3 | b >> 2) << 16); };
  const bus = {
    r8: rd8,
    r16(a) {
      if (a < 0x100000) return (prg[a] << 8) | prg[a + 1];
      if (a >= 0x200000 && a < 0x220000) { const o = a - 0x200000; return (ram[o] << 8) | ram[o + 1]; }
      if (a >= 0x300000 && a < 0x304000) return spr[(a - 0x300000) >> 1];
      if (a >= 0xD00000 && a < 0xD10000) return scn[(a & 0xFFFF) >> 1];
      return (rd8(a) << 8) | rd8(a + 1);
    },
    w8: wr8,
    w16(a, v) {
      if (a >= 0x200000 && a < 0x220000) { const o = a - 0x200000; ram[o] = v >> 8; ram[o + 1] = v & 0xFF; return; }
      if (a >= 0x300000 && a < 0x304000) { spr[(a - 0x300000) >> 1] = v; return; }
      if (a >= 0xD00000 && a < 0xD10000) { scn[(a & 0xFFFF) >> 1] = v; return; }
      if (a === 0x900000) { palAddr = v & 0xFFF; return; }
      if (a === 0x900002) { setPal(palAddr, v); return; }
      if (a >= 0x500000 && a < 0x500008) { adcCh = (a + 1) & 3; adcT = 2; return; }
      wr8(a, v >> 8); wr8(a + 1, v & 0xFF);
    }
  };
  const cpu = new M68EC020(bus);
  cpu.getIrq = () => irq6 ? 6 : irq5 ? 5 : 0;
  cpu.irqAck = lvl => { if (lvl === 6) irq6 = false; else if (lvl === 5) irq5 = false; return -1; };
  /* bucle principal en $357E: sin byte del reproductor, nada que mandar y sin VBLANK pendiente → esperar */
  const L32 = o => ((ram[o] << 24) | (ram[o + 1] << 16) | (ram[o + 2] << 8) | ram[o + 3]) | 0;
  cpu.idlePC = 0x357E;
  cpu.idle = () => !ld.rx.length && !ram[0x4DD6] && L32(0x0D40) === 0 && (L32(0x0D3C) !== 0 || L32(0x0D5C) === L32(0x0D58));
  const ills = {}; cpu.onIllegal = (pc, op) => { const k = op.toString(16); if (!ills[k]) { ills[k] = pc; if (typeof __log === 'function') __log('cavespdr: opcode no implementado ' + k + ' en ' + pc.toString(16)); } };
  cpu.reset();

  const CPF = Math.round(16000000 / 59.94), SL = 8;
  const W = 320, H = 232;
  const hold = { fire: [false, false], sp: [false, false], start: [false, false], coin: 0, coin2: 0, svc: false, test: false, x: [0, 0], y: [0, 0], kx: [0, 0], ky: [0, 0], vx: [0x80, 0x80], vy: [0x80, 0x80], pad: [false, false] };
  let ptr = null, fieldN = 0;
  const applyInputs = () => {
    let in1 = 0xFF, in2 = 0xFF, in3 = 0xFF;
    if (hold.fire[0]) in1 &= ~1; if (hold.sp[0]) in1 &= ~2; if (hold.start[0]) in1 &= ~4;
    if (hold.fire[1]) in2 &= ~1; if (hold.sp[1]) in2 &= ~2; if (hold.start[1]) in2 &= ~4;
    if (hold.coin > 0) { in3 &= ~1; hold.coin--; } if (hold.coin2 > 0) { in3 &= ~2; hold.coin2--; }
    if (hold.svc) in3 &= ~4; if (hold.test) in3 &= ~8;
    inp.in1 = in1; inp.in2 = in2; inp.in3 = in3;
    /* el programa pone la mira en x = palanca·300/255 + 8, y = palanca·216/255 + 8 (posición absoluta) */
    for (let p = 0; p < 2; p++) {
      if (hold.kx[p] || hold.ky[p]) { hold.vx[p] = Math.max(0, Math.min(255, hold.vx[p] + hold.kx[p] * 5)); hold.vy[p] = Math.max(0, Math.min(255, hold.vy[p] + hold.ky[p] * 5)); }
      let sx = hold.vx[p], sy = hold.vy[p];
      if (hold.pad[p]) { sx = 0x80 + hold.x[p] * 0x7F; sy = 0x80 + hold.y[p] * 0x7F; }
      if (p === 0 && ptr) { sx = (ptr.x - 10) * 255 / 300; sy = (ptr.y + 2) * 255 / 216; }   /* centro de la mira ≈ (x+2, y−10) */
      inp.st[p * 2] = Math.max(0, Math.min(255, Math.round(sx))); inp.st[p * 2 + 1] = Math.max(0, Math.min(255, Math.round(sy)));
    }
  };
  const G = {
    name: set, fps: FPS, ldp, res, ow: W, oh: H, players: 2, analog: true, cpu, ld, ills, _spr: spr, _palRaw: palRaw, _mixer: () => mixer, _scn: scn, _ram: ram,
    get videoBlank() { return !(mixer & 1) || !ld.vd; },
    runField() {
      applyInputs();
      for (let s = 0; s < SL; s++) {
        cpu.run(CPF / SL);
        if (adcT >= 0 && --adcT < 0) irq6 = true;
      }
      irq5 = true;
      ld.field(); fieldN++;
    },
    analog(x, y) { ptr = { x, y }; },
    input(sw, d) {
      switch (sw) {
        case SW.UP: hold.ky[0] = d ? -1 : 0; ptr = null; hold.pad[0] = false; break; case SW.DOWN: hold.ky[0] = d ? 1 : 0; ptr = null; hold.pad[0] = false; break;
        case SW.LEFT: hold.kx[0] = d ? -1 : 0; ptr = null; hold.pad[0] = false; break; case SW.RIGHT: hold.kx[0] = d ? 1 : 0; ptr = null; hold.pad[0] = false; break;
        case SW.BUTTON1: hold.fire[0] = d; break; case SW.BUTTON2: hold.sp[0] = d; break;
        case SW.START1: hold.start[0] = d; break; case SW.START2: hold.start[1] = d; break;
        case SW.COIN1: if (d) hold.coin = 6; break; case SW.COIN2: if (d) hold.coin2 = 6; break;
        case SW.SERVICE: hold.svc = d; break; case SW.TEST: hold.test = d; break;
      }
    },
    gamepad(seat, gp, prev) {
      if (seat > 1) return; const bt = n => !!(gp.buttons[n] && gp.buttons[n].pressed);
      const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
      hold.x[seat] = bt(14) ? -1 : bt(15) ? 1 : Math.abs(ax) > 0.15 ? ax : 0;
      hold.y[seat] = bt(12) ? -1 : bt(13) ? 1 : Math.abs(ay) > 0.15 ? ay : 0;
      if (hold.x[seat] || hold.y[seat]) { hold.pad[seat] = true; if (seat === 0) ptr = null; }
      hold.fire[seat] = bt(0) || bt(7); hold.sp[seat] = bt(1) || bt(6);
      if (bt(8) && !(prev && prev[8])) { if (seat) hold.coin2 = 6; else hold.coin = 6; }
      hold.start[seat] = bt(9);
    },
    draw(buf) {
      buf.fill(0);
      if (!(mixer & 2)) return;
      const plot = (x, y, pen) => {
        const c = pal[pen], i = y * W + x;
        if (pen >= 0xF00 && (mixer & 4)) {
          const d = buf[i];
          if ((d >>> 24) === 0xFF) buf[i] = 0xFF000000 | ((((d & 0xFF) + (c & 0xFF)) >> 1)) | (((((d >> 8) & 0xFF) + ((c >> 8) & 0xFF)) >> 1) << 8) | (((((d >> 16) & 0xFF) + ((c >> 16) & 0xFF)) >> 1) << 16);
          else buf[i] = 0x80000000 | c;
        } else buf[i] = 0xFF000000 | c;
      };
      /* sprites: de atrás hacia delante, la entrada 0 queda encima */
      for (let e = 1023; e >= 0; e--) {
        const L = k => ((spr[e * 8 + k * 2] << 16) | spr[e * 8 + k * 2 + 1]) >>> 0;
        const l0 = L(0), tilenum = l0 & 0x7FFF; if (!tilenum) continue;
        const l2 = L(2), l3 = L(3);
        const flipx = (l0 >> 23) & 1, zoomx = ((l0 >> 16) & 0x7F) + 1, color = (l2 >> 10) & 0xFF;
        const x = ((l2 & 0x3FF) << 22) >> 22, dbl = (l3 >> 18) & 1, flipy = (l3 >> 17) & 1, zoomy = ((l3 >> 9) & 0xFF) + 1, y = ((l3 & 0x1FF) << 23) >> 23;
        const dim = dbl ? 4 : 2;
        for (let j = 0; j < dim; j++) for (let k = 0; k < dim; k++) {
          const px = flipx ? dim - 1 - k : k, py = flipy ? dim - 1 - j : j;
          const code = spritemap[((tilenum << 2) + px + (py << (dbl + 1))) & 0x3FFFF];
          if (code === 0xFFFF || code >= NT) continue;
          const curx = x + ((k * zoomx) / dim | 0), cury = y + ((j * zoomy) / dim | 0);
          const w = x + (((k + 1) * zoomx) / dim | 0) - curx, h = y + (((j + 1) * zoomy) / dim | 0) - cury;
          if (w <= 0 || h <= 0) continue;
          const base = code * 256;
          for (let yy = 0; yy < h; yy++) {
            const sy = cury + yy; if (sy < 0 || sy >= H) continue;
            let ty = (yy * 16 / h) | 0; if (flipy) ty = 15 - ty;
            for (let xx = 0; xx < w; xx++) {
              const sx = curx + xx; if (sx < 0 || sx >= W) continue;
              let tx = (xx * 16 / w) | 0; if (flipx) tx = 15 - tx;
              const pen = tiles[base + ty * 16 + tx];
              if (pen) plot(sx, sy, ((color << 4) | pen) & 0xFFF);
            }
          }
        }
      }
      /* capa FG del TC0100SCN: mapa 64×64 en +4000, caracteres 2 bpp en +6000 */
      for (let row = 0; row < 29; row++) for (let col = 0; col < 40; col++) {
        const t = scn[(0x4000 + (row * 64 + col) * 2) >> 1], ch = t & 0xFF; if (!ch) continue;
        const color = (t >> 8) & 0x3F;
        for (let yy = 0; yy < 8; yy++) {
          const bits = scn[(0x6000 + ch * 16 + yy * 2) >> 1]; if (!bits) continue;
          const sy = row * 8 + yy; if (sy >= H) continue;
          for (let xx = 0; xx < 8; xx++) {
            const pen = (((bits >> (15 - xx)) & 1) << 1) | ((bits >> (7 - xx)) & 1);
            if (pen) plot(col * 8 + xx, sy, color * 4 + pen);
          }
        }
      }
    },
    sample() { return 0; },
    status() { return '68EC020 ' + cpu.pc.toString(16) + ' · LD-V8000 cuadro ' + Math.floor(ldp.frame) + (ldp.status === LDP_SEARCHING ? ' (buscando)' : ldp.status === LDP_PLAYING ? '' : ' (pausa)'); }
  };
  return G;
}
DRIVERS.cavespdr = drvCaveSpeeder;

;
