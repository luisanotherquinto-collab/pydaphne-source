/* ==========================================================================
 *  The Spectre Files: Deathstalker (Brian Colin / Midway 1984, nunca salió)
 *  — PLAYABLE PLACEHOLDER homebrew de Luis sobre la placa de NFL Football.
 *
 *  Romset dstalker (clon de nflfoot): programa nuevo para la 91490
 *  (dstkcpu.1c/2c/3c), tiles nuevos (dstkbg.6f/5f), sprites de Ed Spectre
 *  (dstkfg.cp3-cp9/c10) y programa nuevo de la SSIO (dstksnd.a7-a9).
 *  La IPU y la Squawk & Talk se heredan de nflfoot (no se usan).
 *
 *  Hardware que reusa del núcleo de NFL: Z80 + CTC de la 91490, 91464
 *  (tiles 8x8 al doble + sprites 32x32), SSIO (Z80 + 2 AY-3-8910).
 *  Lo nuevo de este driver:
 *    · enlace 91490 -> IPU por J3 como serie asíncrona real (9600 8N1 por
 *      bit-bang): TX = OUT $04 bit 7 -> J3-7 /RXDA, RX = IN $02 bit 7 <- TXDA,
 *      las dos invertidas como en la placa (reposo = 0 en el puerto).
 *      El driver decodifica los bits por ciclos de CPU, sin mirar el PC.
 *    · IPU/CED en HLE con tres comandos de 3 bytes:
 *        'S' hi lo  busca el cuadro y reproduce (el monitor pasa al disco)
 *        'H' 0 0    detiene (el monitor pasa a los gráficos)
 *        'Q' 0 0    consulta
 *      y siempre responde 3 bytes: estado ($80 parado, $40 buscando,
 *      $20 reproduciendo), cuadro alto, cuadro bajo.
 *    · el monitor muestra el disco o los gráficos, nunca mezclados.
 *
 *  Disco: "ld demo.mp4" (29,97 cuadros/s, cuadro inicial = 0).
 * ========================================================================== */
const DSTKCORE = (function (NFL) {
  const CPU_HZ = 5000000, BAUD = 9600, T = CPU_HZ / BAUD;
  const ST_STOP = 0x80, ST_SEEK = 0x40, ST_PLAY = 0x20;

  /* ------------------------------------------------ IPU + reproductor CED */
  class DiscIPU {
    constructor() { this.reset(); }
    reset() { this.st = ST_STOP; this.pos = 0; this.target = 0; this.seek = 0; this.monitorDisc = false; this.log = []; }
    command(c, hi, lo) {
      const arg = (hi << 8) | lo;
      this.log.push(String.fromCharCode(c) + arg); if (this.log.length > 12) this.log.shift();
      if (c === 0x53) {                         // 'S'
        this.target = arg; this.st = ST_SEEK; this.monitorDisc = true;
        /* el brazo del CED tarda: ~10 cuadros + 1 por cada 400 de recorrido */
        this.seek = 10 + Math.min(60, Math.abs(arg - this.pos) / 400 | 0);
      } else if (c === 0x48) {                  // 'H'
        this.st = ST_STOP; this.monitorDisc = false;
      }
      return [this.st, (this.pos >> 8) & 0xff, this.pos & 0xff];
    }
    tick() {
      if (this.st === ST_SEEK) { if (--this.seek <= 0) { this.st = ST_PLAY; this.pos = this.target; } }
      else if (this.st === ST_PLAY) this.pos++;
    }
  }

  /* --------------------------------------------- enlace serie 9600 8N1 */
  class SerialLink {
    constructor(onByte) { this.onByte = onByte; this.reset(); }
    reset() { this.ev = []; this.lvl = 1; this.t0 = -1; this.out = []; }
    write(cyc, lvl) { if (lvl !== this.lvl) { this.lvl = lvl; this.ev.push([cyc, lvl]); } }
    levelAt(t) {
      let l = 1;
      for (const [c, v] of this.ev) { if (c <= t) l = v; else break; }
      return l;
    }
    /* decodifica lo que el Z80 haya mandado hasta el ciclo `now` */
    service(now) {
      for (;;) {
        if (this.t0 < 0) {
          const i = this.ev.findIndex(e => e[1] === 0);
          if (i < 0) { if (this.ev.length > 1) this.ev = this.ev.slice(-1); return; }
          this.ev = this.ev.slice(i); this.t0 = this.ev[0][0];
        }
        const end = this.t0 + 9.5 * T;
        if (now < end) return;
        let b = 0;
        for (let k = 1; k <= 8; k++) b |= this.levelAt(this.t0 + (k + 0.5) * T) << (k - 1);
        const t0 = this.t0;
        const last = this.levelAt(end);
        this.ev = this.ev.filter(e => e[0] > end);
        this.ev.unshift([end, last]);
        this.t0 = -1;
        this.onByte(b, t0);
      }
    }
    /* la IPU contesta: bytes con arranque + 8 datos + 2 de parada */
    send(bytes, start) {
      bytes.forEach((b, i) => this.out.push({ b, s: start + i * 11 * T }));
    }
    rxLevel(now) {
      while (this.out.length && now >= this.out[0].s + 10 * T) this.out.shift();
      if (!this.out.length || now < this.out[0].s) return 1;
      const k = Math.floor((now - this.out[0].s) / T);
      if (k === 0) return 0;
      if (k <= 8) return (this.out[0].b >> (k - 1)) & 1;
      return 1;
    }
  }

  /* ---------------------------------------------------------- la máquina */
  class DSTKMachine extends NFL.NFLMachine {
    constructor(Z80, roms, opts = {}) {
      super(Z80, roms, opts);
      this.ip[4] = 0xff;                         // DIP: 3 sombreros, con monedas, 10 s
      this.disc = new DiscIPU();
      this.cmd = [];
      this.link = new SerialLink((b, t0) => {
        this.cmd.push(b);
        if (this.cmd.length === 3) {
          const [c, hi, lo] = this.cmd; this.cmd = [];
          this.link.send(this.disc.command(c, hi, lo), t0 + 12 * T);
        }
      });
    }
    portIn(p) {
      if ((p & 0xe0) === 0) {
        const base = p & 7;
        if (base === 2) { this.link.service(this.cpu.cyc); return (this.ip[2] & 0x7f) | ((this.link.rxLevel(this.cpu.cyc) ^ 1) << 7); }
        if (base <= 4) return this.ip[base];
        if (base === 7) return this.ssioStatus();
        return 0xff;
      }
      if (p >= 0xf0 && p <= 0xf3) return this.ctc.read(p & 3);
      return 0xff;
    }
    portOut(p, v) {
      if (p <= 0x07) {
        if ((p >> 2) === 0) { this.cocktail = 0; return; }
        this.link.write(this.cpu.cyc, ((v >> 7) & 1) ^ 1);     /* J3-7 = /RXDA */
        this.link.service(this.cpu.cyc);
        return;
      }
      if (p >= 0x1c && p <= 0x1f) { if (this.ssioWrite) this.ssioWrite(p & 3, v); return; }
      if (p === 0xe0) { this.watchdog = 0; return; }
      if (p >= 0xf0 && p <= 0xf3) { this.ctc.write(p & 3, v); return; }
    }
    runFrame() {
      const LINES = 480, CYC_LINE = Math.floor(CPU_HZ / 30 / LINES);
      for (let line = 0; line < LINES; line++) {
        if (line === 0 || line === 240) { this.ctc.trg(2, 1); this.ctc.trg(2, 0); }
        if (line === 0) { this.ctc.trg(3, 1); this.ctc.trg(3, 0); }
        const target = this.cpu.cyc + CYC_LINE;
        while (this.cpu.cyc < target) {
          const before = this.cpu.cyc;
          this.cpu.step();
          this.ctc.tick(this.cpu.cyc - before);
          if (this.ctc.irq() && this.cpu.iff1) { const v = this.ctc.ack(); if (v >= 0) this.cpu.genInt(v); }
        }
      }
      this.link.service(this.cpu.cyc);
      if (++this.watchdog >= 16) { this.watchdog = 0; this.reset(); }
    }
    reset() { super.reset(); if (this.link) { this.link.reset(); this.cmd = []; } }
    get score() {
      const n = this.nvram, d = i => (n[i] >> 4) * 10 + (n[i] & 15);
      return d(14) * 10000 + d(15) * 100 + d(16);
    }
  }
  return { DSTKMachine, DiscIPU, SerialLink, ST_STOP, ST_SEEK, ST_PLAY };
})(NFLCORE);

/* ======================================================== driver del receptor */
async function drvDSTK(lib, set, env) {
  const res = { missing: [], loaded: [] };
  const cat = async (names, size, optional) => {
    const out = new Uint8Array(size).fill(0xff); let off = 0;
    for (const n of names) {
      let r = (lib.sets[set] || lib.sets.dstalker || []).find(x => x.name === n);
      if (!r) for (const k in lib.sets) { r = lib.sets[k].find(x => x.name === n); if (r) break; }
      if (!r) { if (!optional) res.missing.push(n); off += size / names.length; continue; }
      const d = await lib.get(r); out.set(d.subarray(0, size - off), off); off += d.length; res.loaded.push(n);
    }
    return out;
  };
  const ROMS = {
    main: await cat(['dstkcpu.1c', 'dstkcpu.2c', 'dstkcpu.3c'], 49152),
    gfx1: await cat(['dstkbg.6f', 'dstkbg.5f'], 16384),
    gfx2: await cat(['dstkfg.cp4', 'dstkfg.cp3', 'dstkfg.cp6', 'dstkfg.cp5', 'dstkfg.cp8', 'dstkfg.cp7', 'dstkfg.c10', 'dstkfg.cp9'], 65536),
    ssio: await cat(['dstksnd.a7', 'dstksnd.a8', 'dstksnd.a9'], 12288),
    ipu: await cat(['ipu-7-9.a2', 'ipu-7-9.a4'], 16384, true)        /* heredadas de nflfoot, sin uso (HLE) */
  };
  const mach = new DSTKCORE.DSTKMachine(NFLCORE.Z80, ROMS, {});
  const ssio = new NFLCORE.SSIO(NFLCORE.Z80, ROMS.ssio);
  mach.ssioWrite = (o, v) => ssio.write(o, v); mach.ssioStatus = () => ssio.status; mach.cpu.reset();
  const disc = mach.disc;
  const W = 512, H = 480, pens = new Uint8Array(W * H), pri = new Uint8Array(W * H);
  const sr = env.sampleRate || 44100, aq = [];
  const ldp = {
    get frame() { return disc.pos; }, frac: 0,
    get status() { return disc.st === DSTKCORE.ST_PLAY ? LDP_PLAYING : disc.st === DSTKCORE.ST_SEEK ? LDP_SEARCHING : LDP_PAUSED; },
    get target() { return disc.target; },
    fps: 29.97, speedNum: 1, speedDen: 1, audio1: true, audio2: true, squelchSearch: true,
    get log() { return disc.log.slice(-6); }
  };
  const held = {};
  const setBit = (port, bit, d, src) => {
    const k = port + ',' + bit + '|' + (src || 'k'); if (d) held[k] = 1; else delete held[k];
    const pre = port + ',' + bit + '|', any = Object.keys(held).some(x => x.startsWith(pre));
    if (any) mach.ip[port] &= ~(1 << bit); else mach.ip[port] |= (1 << bit);
  };
  let field = 0;
  const G = {
    name: set, fps: 29.97, ldp, res, ow: W, oh: H, players: 2, mach, disc,
    get videoBlank() { return !disc.monitorDisc || disc.st === DSTKCORE.ST_SEEK; },
    get score() { return mach.score; },
    keymap: { KeyA: SW.BUTTON1, KeyB: SW.BUTTON2, KeyC: SW.BUTTON3 },
    runField() {
      if (++field & 1) return;                   /* la 91490 y el CED van a 29,97 cuadros/s */
      mach.runFrame();
      disc.tick();
      const n = Math.round(sr / 30), buf = new Float32Array(n);
      ssio.run(2000000 / 30, buf, sr);
      if (aq.length < sr) for (let i = 0; i < n; i++) aq.push(buf[i]);
    },
    input(sw, d) {
      switch (sw) {
        case SW.COIN1: setBit(0, 0, d); break; case SW.COIN2: setBit(0, 1, d); break;
        case SW.START1: case SW.START2: setBit(0, 4, d); break;
        case SW.SERVICE: setBit(0, 3, d); break; case SW.TILT: setBit(0, 5, d); break;
        case SW.BUTTON1: setBit(1, 0, d); break; case SW.BUTTON2: setBit(1, 1, d); break; case SW.BUTTON3: setBit(1, 2, d); break;
      }
    },
    /* mandos: A/B/X = respuestas A/B/C, Select = moneda, Start = inicio */
    gamepad(seat, gp, prev) {
      if (seat > 1) return; const src = 'pad' + seat, sh = seat ? 3 : 0;
      const bt = n => !!(gp.buttons[n] && gp.buttons[n].pressed);
      for (const [b, bit] of [[0, 0], [1, 1], [2, 2]]) if (bt(b) !== !!(prev && prev[b])) setBit(1, bit + sh, bt(b), src);
      if (bt(8) !== !!(prev && prev[8])) setBit(0, 0, bt(8), src);
      if (bt(9) !== !!(prev && prev[9])) setBit(0, 4, bt(9), src);
    },
    setDip(v) { mach.ip[4] = v & 0xff; },
    setFreePlay(on) { if (on) mach.ip[4] &= ~2; else mach.ip[4] |= 2; },
    draw(buf) {
      if (disc.monitorDisc) { buf.fill(0); return; }
      mach.render(new Uint8Array(buf.buffer, buf.byteOffset, buf.length * 4), pens, pri);
    },
    sample() { return aq.length ? aq.shift() * 0.8 : 0; },
    status() { return 'Z80 PC ' + mach.cpu.pc.toString(16) + ' · monitor ' + (disc.monitorDisc ? 'disco' : 'gráficos') + ' · CED ' + disc.pos; }
  };
  return G;
}
if (typeof DRIVERS !== 'undefined') DRIVERS.dstalker = drvDSTK;

;
