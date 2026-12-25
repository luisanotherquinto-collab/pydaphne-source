/* ==========================================================================
 *  Inter Stellar Zangus (Funai / Gakken 1984) — set istellar2, emulado aquí
 *  como un canal más. Mapa según el driver istellar.cpp corregido de Luis: main Z80 ROM $0000-$9FFF (rom2-rom6) + RAM/tiles/atributos/sprites;
 *  sub Z80 ROM rom10 $0000-$1BFF + RAM 1K en $1C00 y lectura de las ROMs de
 *  main; Z80 de audio con 2× SN76496. LD-V1000: estado con bit 7 de "listo"
 *  (E4 play · E5 stop · 50/D0 búsqueda · FC park) y comandos que el reproductor
 *  toma cada cambio del bus; ENTER (puerto 3) sólo señala comando pendiente.
 * ========================================================================== */
'use strict';
async function drvZangus(lib, set, env) {
  const mrom = new Uint8Array(0xA000), arom = new Uint8Array(0x2000), sromFull = new Uint8Array(0x2000), unsorted = new Uint8Array(0x6000), gfx = new Uint8Array(0x6000), prom = new Uint8Array(0x300);
  const res = { missing: [], loaded: [] };
  const map = [['rom2.g1', mrom, 0x0000], ['rom3.f1', mrom, 0x2000], ['rom4.e1', mrom, 0x4000], ['rom5.d1', mrom, 0x6000], ['rom6.b1', mrom, 0x8000],
    ['rom1.j1', arom, 0], ['rom10.f1', sromFull, 0], ['rom9.g5', gfx, 0x0000], ['rom8.h5', gfx, 0x2000], ['rom7.j5', gfx, 0x4000],
    ['rom11.o1', unsorted, 0x0000], ['rom12.o2', unsorted, 0x2000], ['rom13.m1', unsorted, 0x4000],
    ['red.b6', prom, 0x000], ['green.c6', prom, 0x100], ['blue.d6', prom, 0x200]];
  for (const [n, dst, off] of map) {
    let r = lib.find(n, 0, set, set); if (!r) for (const k in lib.sets) for (const x of lib.sets[k]) if (x.name === n) r = x;
    if (!r) { res.missing.push(n); continue; } dst.set((await lib.get(r)).subarray(0, dst.length - off), off); res.loaded.push(n);
  }
  const srom = sromFull.subarray(0, 0x1C00);
  /* la tabla de sumas de la ROM tiene marcadores $FFFF (prototipo): la prueba falla y la sub CPU se queda en $0ECA.
     Como en el port original, se apaga la prueba ($1805 = 0); en la placa real "no impide jugar". */
  srom[0x1805] = 0;
  /* gráficos: 3 planos (rom9 = bit 2, rom8 = bit 1, rom7 = bit 0); sprites 16×16 en cuadrantes TL TR BL BR */
  const T8 = new Uint8Array(1024 * 64), S16 = new Uint8Array(256 * 256);
  for (let pl = 0; pl < 3; pl++) {
    const bit = 2 - pl, base = pl * 0x2000;
    for (let t = 0; t < 1024; t++) for (let row = 0; row < 8; row++) { const by = gfx[base + t * 8 + row]; for (let col = 0; col < 8; col++) T8[t * 64 + row * 8 + col] |= ((by >> (7 - col)) & 1) << bit; }
    for (let t = 0; t < 256; t++) for (let row = 0; row < 16; row++) for (let col = 0; col < 16; col++) {
      const sub = ((row >> 3) * 2) + (col >> 3), by = gfx[base + t * 32 + sub * 8 + (row & 7)];
      S16[t * 256 + row * 16 + col] |= ((by >> (7 - (col & 7))) & 1) << bit;
    }
  }
  const pal = new Uint32Array(256);
  for (let i = 0; i < 256; i++) pal[i] = rgba((prom[i] & 15) * 17, (prom[256 + i] & 15) * 17, (prom[512 + i] & 15) * 17);
  const mram = new Uint8Array(0x800), tileRam = new Uint8Array(0x400), attrRam = new Uint8Array(0x400), sprRam = new Uint8Array(0x200), sram = new Uint8Array(0x400), aram = new Uint8Array(0x800);
  const M = { in0: 0, dsw1: 0x10, dsw2: 0x30, sndStatus: 0, slPend: 0, l2Pend: 0, ldData: 0xFF, enter: 0, subIrq: false, ovl: 0, latch1: 0, latch2: 0, slatch: 0, mode: 4, status: 0x80, digits: 0, last: -1, delay: 0 };
  const m = new Machine(), ldp = new LDP(29.97);
  const sn1 = makeSN76496(3072000, env.sampleRate), sn2 = makeSN76496(3072000, env.sampleRate);
  const DIG = { 0x3f: 0, 0x0f: 1, 0x8f: 2, 0x4f: 3, 0x2f: 4, 0xaf: 5, 0x6f: 6, 0x1f: 7, 0x9f: 8, 0x5f: 9 };
  const ldWrite = v => {                                       /* el LD-V1000 toma el comando con la línea ENTER (puerto 3 de la sub CPU) */
    if (v in DIG) { M.digits = M.digits * 10 + DIG[v]; return; }
    switch (v) {
      case 0xbf: M.digits = 0; break;
      case 0xf7: { let t = M.digits || ldp.frame; M.digits = 0; if (t > 108000) t %= 100000; M.mode = 3; M.delay = 12; M.status = 0x50; ldp.search(t, false); break; }
      case 0xfd: case 0xf3: M.mode = 1; M.status = 0xe4; ldp.play(); break;
      case 0xfb: M.mode = 2; M.status = 0xe5; ldp.pause(); break;
      case 0xf9: M.mode = 0; M.status = 0xfc; ldp.pause(); break;
    }
  };
  let cm, ca, cs;
  cm = m.addCPU(Z80CPU({
    rd: a => a < 0xA000 ? mrom[a] : a < 0xA800 ? mram[a - 0xA000] : a < 0xAC00 ? tileRam[a - 0xA800] : a < 0xB000 ? attrRam[a - 0xAC00] : a < 0xB200 ? sprRam[a - 0xB000] : 0xFF,
    wr: (a, v) => { if (a < 0xA000) return; if (a < 0xA800) mram[a - 0xA000] = v; else if (a < 0xAC00) tileRam[a - 0xA800] = v; else if (a < 0xB000) attrRam[a - 0xAC00] = v; else if (a < 0xB200) sprRam[a - 0xB000] = v; },
    in: p => { switch (p & 0xFF) { case 0: return M.in0; case 2: return M.dsw1 | (M.sndStatus & 0x80); case 3: return M.dsw2; case 5: return M.latch1; } return 0xFF; },
    out: (p, v) => { switch (p & 0xFF) {
      case 0: M.slatch = v; if (!M.slPend) { M.slPend = 1; ca.nmi(); } break;          /* latch de sonido → NMI del Z80 de audio */
      case 4: M.ovl = v; break;
      case 5: M.latch2 = v; if (!M.l2Pend) { M.l2Pend = 1; cs.nmi(); } break; } }      /* latch2 → NMI de la sub CPU */
  }), 3075000);
  ca = m.addCPU(Z80CPU({
    rd: a => a < 0x2000 ? arom[a] : (a >= 0x4000 && a < 0x4800) ? aram[a - 0x4000] : 0xFF,
    wr: (a, v) => { if (a >= 0x4000 && a < 0x4800) aram[a - 0x4000] = v; },
    in: p => { const q = p & 0xFF; if (q === 0) return M.slatch; if (q === 1) { M.slPend = 0; return 0xFF; } return 0xFF; },   /* 1 = acuse del latch */
    out: (p, v) => { const q = p & 0xFF; if (q === 0) M.sndStatus = v; else if (q === 1) sn1.write(bitrev8(v)); else if (q === 2) sn2.write(bitrev8(v)); }
  }), 3075000);
  cs = m.addCPU(Z80CPU({
    rd: a => a < 0x1C00 ? srom[a] : a < 0x2000 ? sram[a - 0x1C00] : a < 0x8000 ? unsorted[a - 0x2000] : 0,   /* ROMs 11-13 en $2000-$7FFF (enemigos) */
    wr: (a, v) => { if (a >= 0x1C00 && a < 0x2000) sram[a - 0x1C00] = v; },
    in: p => { const q = p & 0xFF; if (q === 0) return M.status; if (q === 1) return M.latch2; if (q === 2) { M.l2Pend = 0; return M.latch2; } return 0; },
    out: (p, v) => { const q = p & 0xFF;
      if (q === 0) { M.ldData = v; if (v !== M.last) { M.last = v; ldWrite(v); } } else if (q === 1) M.latch1 = v;   /* el reproductor toma cada cambio del bus (la sub CPU manda FB/FF con ENTER bajo) */
      else if (q === 2) { M.subIrq = false; cs.irq(false); }                         /* acuse de la IRQ (estado del LDP) */
      else if (q === 3) { M.enter = v & 1; } }                                   /* ENTER: sólo marca el comando pendiente */
  }), 3075000);
  [cm, ca, cs].forEach(c => c.reset()); cs.irqHold = false;
  ldp.searchFields = 12;
  m.every(FIELD_US, () => {
    ldp.field();
    if (M.mode === 3) { if (--M.delay <= 0) { M.mode = 2; M.status = 0xd0; } }
    else if (M.mode === 1) M.status = 0xe4; else if (M.mode === 2) M.status = 0xe5; else if (M.mode === 4) M.status = 0x80;
    cm.irq(); M.subIrq = true; cs.irq(true);      /* vblank: IRQ de main (hold) y de la sub CPU (hasta el acuse) */
  });
  const W = 256, H = 256;
  let coinT = 0, startT = 0;
  return {
    name: set, fps: 29.97, ldp, m, res, ow: W, oh: H,
    get videoBlank() { return false; },
    runField() {
      if (coinT && --coinT === 0) M.dsw2 |= 0x20;
      if (startT && --startT === 0) M.dsw2 &= ~0x80;   /* se suelta unos campos después de soltar la tecla */
      m.runUs(FIELD_US);
    },
    input(sw, d) {
      const b = bit => { M.in0 = d ? M.in0 | bit : M.in0 & ~bit; };
      switch (sw) {
        case SW.RIGHT: b(1); break; case SW.LEFT: b(2); break; case SW.UP: b(4); break; case SW.DOWN: b(8); break;
        case SW.BUTTON1: b(16); break; case SW.BUTTON2: b(32); break;
        case SW.COIN1: case SW.COIN2: if (d) { M.dsw2 &= ~0x20; cm.nmi(); coinT = 6; } break;      /* moneda: bit 5 de DSW2 a 0 + NMI */
        case SW.START1: if (d) { M.dsw2 |= 0x80; startT = 0; } else startT = 4; break;
        case SW.START2: if (d) M.dsw2 |= 0x40; else M.dsw2 &= ~0x40; break;
        case SW.SERVICE: M.dsw2 = d ? M.dsw2 | 0x08 : M.dsw2 & ~0x08; break;
      }
    },
    draw(buf) {
      /* con disco el fondo queda transparente para que se vea el video; sin disco, azul/negro como la placa.
         En la web lo dice el receptor (S.video.has); en la DLL, el host avisa con env.ld al arrancar. */
      const hasLD = (typeof S !== 'undefined' && S.video) ? !!S.video.has : !!env.ld;
      buf.fill(hasLD ? 0 : ((M.ovl & 0x80) ? rgba(0, 0, 255) : rgba(0, 0, 0)));
      for (let i = 0; i < 1024; i++) {
        const code = tileRam[i]; if (!code) continue;
        const col = attrRam[i] & 15, y0 = (i >> 5) * 8, x0 = (i & 31) * 8, tb = code * 64;
        for (let yy = 0; yy < 8; yy++) for (let xx = 0; xx < 8; xx++) { const p = T8[tb + yy * 8 + xx]; if (p) buf[(y0 + yy) * W + x0 + xx] = pal[(col * 8 + p) & 255]; }
      }
      for (let i = 0; i < 512; i += 4) {
        const at = sprRam[i + 2]; if (at === 0xFF) continue;
        const y = 0xF0 - sprRam[i], x = sprRam[i + 3], code = sprRam[i + 1], col = at & 0x1F, fx = at & 0x40, sb = code * 256;
        for (let yy = 0; yy < 16; yy++) { const dy = y + yy; if (dy < 0 || dy >= H) continue;
          for (let xx = 0; xx < 16; xx++) { const dx = x + xx; if (dx < 0 || dx >= W) continue; const p = S16[sb + yy * 16 + (fx ? 15 - xx : xx)]; if (p) buf[dy * W + dx] = pal[(col * 8 + p) & 255]; } }
      }
    },
    sample() { return (sn1.sample() + sn2.sample()) * 0.5; },
    status() { return 'PC ' + cm.pc.toString(16).padStart(4, '0') + ' · 3× Z80 · LD-V1000 ' + M.status.toString(16) + (globalThis.ZDBG ? ' snd ' + M.sndStatus.toString(16) + ' slP ' + M.slPend + ' l2P ' + M.l2Pend + ' aPC ' + ca.pc.toString(16) + ' sPC ' + cs.pc.toString(16) + ' dsw2 ' + M.dsw2.toString(16) : ''); }
  };
}
DRIVERS.zangus = drvZangus;

/* ==== gal3.js (núcleo nuevo) ==== */
'use strict';
/* ==========================================================================
 *  Galaxian³ Theater 6 — Project Dragoon (gal3) y Attack of the Zolgear
 *  (gal3zlgr) con el núcleo nuevo de Luis (data/gal3_core.js → G3NEW):
 *  68020×2 + 68000×3 en JS, las 2 placas DSP (TMS320C25×4) en WebAssembly,
 *  C355, C140 + psndac, enlaces C139 y el LD-V8000 en HLE.
 *  6 artilleros: ratón/táctil y flechas = artillero 1, cada mando = un asiento.
 *  Monedas y START van a la PSN 0 (como en la cabina).
 * ========================================================================== */
async function drvGal3(lib, set, env) {
  const NEW = globalThis.G3NEW;
  if (!NEW) throw new Error('Falta data/gal3_core.js (núcleo nuevo de Galaxian³)');
  set = set || 'gal3';
  const res = { missing: [], loaded: [] };
  const files = {};
  for (const s of [set, 'namcoc67']) {
    const recs = lib.sets[s] || [];
    if (!recs.length) res.missing.push(s + '.zip');
    for (const r of recs) { files[r.name.toLowerCase()] = await lib.get(r); res.loaded.push(r.name); }
  }
  const b64 = atob(NEW.wasmB64), wasm = new Uint8Array(b64.length); for (let i = 0; i < b64.length; i++) wasm[i] = b64.charCodeAt(i);
  const dsp = await NEW.DSPWasm.instantiate(wasm);
  const g = new NEW.Gal3(files, set, { dspWasm: dsp });
  g.hleInputs = true; g.audioRate = env.sampleRate || 48000;
  const ldp = new LDP(29.97);
  const L = g.ld[0];                    // las dos pantallas vienen en el mismo disco panorámico (LD2 = LD1 + 27000)
  const W = 992, H = 480;
  const P = [...Array(6)].map(() => ({ x: 0.5, y: 0.5, fire: false, b2: false, vx: 0, vy: 0, abs: null }));
  let booting = true, lastSmp = 0;

  const step = () => {
    for (let i = 0; i < 6; i++) {
      const p = P[i];
      if (p.abs && !p.vx && !p.vy) { g.aim(i, p.abs[0], p.abs[1], p.fire, p.b2); continue; }   // ratón: la mira va al cursor
      if (p.abs) { p.abs = null; }
      p.x = Math.max(0, Math.min(1, p.x + p.vx)); p.y = Math.max(0, Math.min(1, p.y + p.vy));
      g.gun(i, p.x, p.y, p.fire, p.b2);
    }
    g.runFrame();
    if (booting && (L.mode === 'play' || g.frameNo > 2400)) booting = false;
  };
  /* el disco del receptor sigue al LD-V8000 del núcleo */
  const syncLd = () => {
    ldp.frame = Math.max(1, L.frame); ldp.frac = L.mode === 'play' ? L.acc : 0;
    ldp.status = L.mode === 'play' ? LDP_PLAYING : L.mode === 'search' ? LDP_SEARCHING : L.mode === 'stop' ? LDP_STOPPED : LDP_PAUSED;
    ldp.target = L.mode === 'search' ? Math.max(1, L.target) : ldp.frame;
    ldp.audio1 = !!(L.audio & 1); ldp.audio2 = !!(L.audio & 2);
    const last = L.log[L.log.length - 1]; if (last !== undefined && last !== syncLd.last) { syncLd.last = last; ldp.note(last); }
  };
  const G = {
    name: set, fps: 29.97, ldp, res, ow: W, oh: H, wide: true, players: 6, analog: true,
    core: g,
    get videoBlank() { return L.video === 0; },
    get booting() { return booting; },
    runField() {
      if (booting) { const t0 = performance.now(); do step(); while (booting && performance.now() - t0 < 25); }
      else step();
      syncLd();
    },
    /* ratón/táctil: artillero 1 con coordenadas del overlay */
    analog(x, y) { P[0].abs = [x, y]; },
    input(sw, d) {
      const p = P[0], v = !!d;
      switch (sw) {
        case SW.BUTTON1: p.fire = v; break; case SW.BUTTON2: p.b2 = v; break;
        case SW.LEFT: p.vx = d ? -0.012 : 0; break; case SW.RIGHT: p.vx = d ? 0.012 : 0; break;
        case SW.UP: p.vy = d ? -0.018 : 0; break; case SW.DOWN: p.vy = d ? 0.018 : 0; break;
        case SW.COIN1: case SW.COIN2: if (d) g.coin(sw === SW.COIN1 ? 0 : 1); break;
        case SW.START1: case SW.START2: if (d) g.start(0); break;
      }
    },
    /* mandos: cada asiento tiene su mira (palanca/cruceta), A dispara, B arma 2, Select moneda, Start inicio */
    gamepad(seat, gp, prev) {
      const p = P[seat]; if (!p) return;
      let ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
      const bt = n => !!(gp.buttons[n] && (gp.buttons[n].pressed || gp.buttons[n].value > 0.4));
      if (bt(14)) ax = -1; if (bt(15)) ax = 1; if (bt(12)) ay = -1; if (bt(13)) ay = 1;
      if (Math.abs(ax) < 0.15) ax = 0; if (Math.abs(ay) < 0.15) ay = 0;
      p.vx = ax * Math.abs(ax) * 0.014; p.vy = ay * Math.abs(ay) * 0.02;
      p.fire = bt(0) || bt(7) || bt(5); p.b2 = bt(1) || bt(6) || bt(4);
      if (bt(8) && !(prev && prev[8])) g.coin(0);
      if (bt(9) && !(prev && prev[9])) g.start(0);
    },
    draw(buf) {
      for (let s = 0; s < 2; s++) {
        const o = g.render(s, G['scr' + s] || (G['scr' + s] = new Uint32Array(496 * 480)));
        for (let y = 0; y < 480; y++) buf.set(o.subarray(y * 496, y * 496 + 496), y * W + s * 496);
      }
    },
    /* audio del núcleo (C140 ×3 + psndac de las PSN), en mono para el receptor */
    sample() {
      const B = g.audioBuf, BN = B.length >> 1;
      if (g.audioW - g.audioR > 0) { const r = g.audioR % BN; lastSmp = (B[r * 2] + B[r * 2 + 1]) * 0.5; g.audioR++; }
      else lastSmp *= 0.995;
      return lastSmp;
    },
    status() { return (booting ? 'arrancando (turbo) · ' : '') + 'frame ' + g.frameNo + ' · LD ' + (L.log[L.log.length - 1] || '') + ' ' + L.mode + ' ' + L.frame; }
  };
  return G;
}
DRIVERS.gal3 = drvGal3;
