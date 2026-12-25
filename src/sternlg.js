/* ==========================================================================
 *  STERN UNRELEASED LASER GAMES RECONSTRUCTION (Laser Games / Stern 1983-84)
 *  Port del driver sternlg.cpp de Luis: las placas reconstruidas AC-1 y AC-2.
 *
 *    eontt     Eon and the Time Tunnel (precuela, AC-1)
 *    atomcast  Atomic Castle (AC-1)
 *    pitchman  Pitchman (AC-1, 2 jugadores: IN0.7 = START 2)
 *    drslye    Dr. Slye's Sideshow (clon de pitchman, sólo cambia ds-0.1a)
 *    gmedal    Golden Medal with Bruce Jenner (AC-2: 2 trackballs, 512 tiles
 *              con atributo por celda, 16 paletas)
 *
 *  Mapa (20 bits): 00000-01FFF RAM · 20000-203FF tilemap 32×32 · 20400-2043F
 *  16 sprites (Y, X, código, atributo b7 activo b6 ×2 b1 flipY b0 flipX; en
 *  AC-2 b2-4 paleta) · 20800-20BFF atributos AC-2 (b0 banco, b4-7 paleta) ·
 *  F8000-FFFFF programa 32K.
 *  E/S: 00 IN0 · 01 DSW1 · 02 SYS (b0 VBLANK, b1 cuadro VBI válido) · 04-07
 *  trackballs (AC-2) · 10 LD-V1000 · 12/13 cuadro binario · 20/21 AY ·
 *  30 control (b0 overlay, b1 banco de paleta, b2 contador, b3 video LD) ·
 *  31 acuse IRQ · 3F watchdog.  8088 a 4.772727 MHz, IRQ de VBLANK vector 20h.
 *  Los discos fanmade van a 30 cuadros/s: el cuadro N está en N/30 s.
 * ========================================================================== */
'use strict';
const STERNLG_SETS = {
  eontt:    { p: 'eon', rom: ['eon-0.1a', 'eon-1.1b', 'eon-2.1c', 'eon-3.1d'], t: ['eon-t.4h'], s: 'eon-s.4k', pr: 'eon-p.6f', cur: 1046 },
  atomcast: { p: 'ac',  rom: ['ac-0.1a', 'ac-1.1b', 'ac-2.1c', 'ac-3.1d'], t: ['ac-t.4h'], s: 'ac-s.4k', pr: 'ac-p.6f', cur: 1046 },
  pitchman: { p: 'pm',  rom: ['pm-0.1a', 'pm-1.1b', 'pm-2.1c', 'pm-3.1d'], t: ['pm-t.4h'], s: 'pm-s.4k', pr: 'pm-p.6f', cur: 1051, start2: true },
  drslye:   { p: 'pm',  rom: ['ds-0.1a', 'pm-1.1b', 'pm-2.1c', 'pm-3.1d'], t: ['pm-t.4h'], s: 'pm-s.4k', pr: 'pm-p.6f', cur: 1051, start2: true, parent: 'pitchman' },
  gmedal:   { p: 'gm',  rom: ['gm-0.1a', 'gm-1.1b', 'gm-2.1c', 'gm-3.1d'], t: ['gm-t0.4h', 'gm-t1.4j'], s: 'gm-s.4k', pr: 'gm-p.6f', ac2: true }
};
async function drvSternLG(lib, set, env) {
  const def = STERNLG_SETS[set] || STERNLG_SETS.atomcast, ac2 = !!def.ac2;
  const rom = new Uint8Array(0x8000), tiles = new Uint8Array(ac2 ? 0x4000 : 0x2000), sprg = new Uint8Array(0x2000), prom = new Uint8Array(ac2 ? 0x200 : 0x20);
  const res = { missing: [], loaded: [] };
  const find = n => {
    for (const s of [set, def.parent]) { if (!s || !lib.sets[s]) continue; const r = lib.sets[s].find(x => x.name.toLowerCase() === n); if (r) return r; }
    for (const k in lib.sets) { const r = lib.sets[k].find(x => x.name.toLowerCase() === n); if (r) return r; }
    return null;
  };
  const load = async (n, dst, off) => { const r = find(n); if (!r) { res.missing.push(n); return; } const d = await lib.get(r); dst.set(d.subarray(0, Math.min(d.length, dst.length - off)), off); res.loaded.push(n); };
  for (let i = 0; i < 4; i++) await load(def.rom[i], rom, i * 0x2000);
  for (let i = 0; i < def.t.length; i++) await load(def.t[i], tiles, i * 0x2000);
  await load(def.s, sprg, 0); await load(def.pr, prom, 0);

  /* PROM RRRGGGBB; el pen 0 de cada paleta deja ver el laserdisc */
  const p3 = v => ((v & 7) << 5) | ((v & 7) << 2) | ((v & 7) >> 1), p2 = v => (v & 3) * 0x55;
  const pal = new Uint32Array(prom.length);
  for (let i = 0; i < prom.length; i++) { const d = prom[i]; pal[i] = (i & 15) ? rgba(p3(d >> 5), p3(d >> 2), p2(d)) : 0; }

  const ram = new Uint8Array(0x2000), vram = new Uint8Array(0x400), spr = new Uint8Array(0x40), xram = new Uint8Array(0x3C0), attr = new Uint8Array(0x400);
  const m = new Machine(), ldp = new LDP(30), ldv = new LDV1000(ldp, {});
  const ay = makeAY(14318181 / 8, env.sampleRate);
  let ctrl = 0, ldLatch = 0xFF, frameLatch = 0, in0 = 0xFF, vblank = 0, coins = 0, wdog = 0;
  let mouse = null, mouseFire = false;
  const DSW1 = { v: 0xFF };
  const FREE = 0x0C;                                 /* SW1:3,4 = 00 -> Free Play */
  /* trackballs AC-2: contadores de 8 bits; las cuentas pendientes pasan a la placa (máx. 20 por campo) */
  const track = [0, 0, 0, 0], tbPend = [0, 0, 0, 0], tbHeld = [0, 0, 0, 0], tbPad = [0, 0, 0, 0];
  const vbiValid = () => ldp.status !== LDP_SEARCHING;
  const r8 = a => {
    if (a < 0x2000) return ram[a];
    if (a >= 0xF8000) return rom[a - 0xF8000];
    if (a >= 0x20000 && a < 0x20400) return vram[a - 0x20000];
    if (a >= 0x20400 && a < 0x20440) return spr[a - 0x20400];
    if (a >= 0x20440 && a < 0x20800) return xram[a - 0x20440];
    if (ac2 && a >= 0x20800 && a < 0x20C00) return attr[a - 0x20800];
    return 0xFF;
  };
  const w8 = (a, v) => {
    if (a < 0x2000) { ram[a] = v; return; }
    if (a >= 0x20000 && a < 0x20400) { vram[a - 0x20000] = v; return; }
    if (a >= 0x20400 && a < 0x20440) { spr[a - 0x20400] = v; return; }
    if (a >= 0x20440 && a < 0x20800) { xram[a - 0x20440] = v; return; }
    if (ac2 && a >= 0x20800 && a < 0x20C00) attr[a - 0x20800] = v;
  };
  const cpu = m.addCPU(X86CPU({
    r8, w8,
    in: p => {
      p &= 0xFF;
      if (ac2 && p >= 4 && p <= 7) return track[p - 4] & 0xFF;
      switch (p) {
        case 0x00: return in0 & aimBits();
        case 0x01: return DSW1.v;
        case 0x02: return 0xFC | vblank | (vbiValid() ? 2 : 0);
        case 0x10: return ldv.read();
        case 0x12: if (vbiValid()) frameLatch = Math.max(0, ldp.curFrame) & 0xFFFF; return frameLatch & 0xFF;
        case 0x13: return frameLatch >> 8;
      }
      return 0xFF;
    },
    out: (p, v) => {
      switch (p & 0xFF) {
        case 0x10: ldLatch = v; break;
        case 0x20: ay.writeAddr(v); break;
        case 0x21: ay.writeData(v); break;
        case 0x30: if ((v & 4) && !(ctrl & 4)) coins++; ctrl = v; break;
        case 0x31: break;                            /* acuse: la línea se libera al aceptar la IRQ */
        case 0x3F: wdog = 0; break;
      }
    }
  }), 14318181 / 3);
  cpu.reset();
  /* VBLANK: el reproductor muestrea el latch paralelo una vez por campo, luego IRQ 20h */
  m.every(FIELD_US, () => {
    ldp.field();
    ldv.write(ldLatch); ldv.read();
    vblank = 1; m.after(1300, () => { vblank = 0; });
    if (ac2) for (let i = 0; i < 4; i++) {
      tbPend[i] += tbHeld[i] * 7 + tbPad[i] * 22;
      let v = Math.trunc(tbPend[i]); v = Math.max(-20, Math.min(20, v)); tbPend[i] -= v; track[i] = (track[i] + v) & 0xFF;
    }
    cpu.c.intr(0x20);
    if (++wdog > 16 * 8) { wdog = 0; cpu.reset(); ldv.reset(); }   /* watchdog (generoso: el programa lo patea en cada IRQ) */
  });

  /* ratón / táctil en AC-1: la palanca se mueve hacia el puntero (adaptador tipo pistola de luz) */
  function aimBits() {
    let b = 0xFF;
    if (ac2) return b;
    if (mouse) {
      const cx = ram[def.cur], cy = ram[def.cur + 1], dx = mouse.x - cx, dy = mouse.y - cy;
      if (dx < -3) b &= ~0x04; else if (dx > 3) b &= ~0x08;
      if (dy < -3) b &= ~0x01; else if (dy > 3) b &= ~0x02;
    }
    if (mouseFire) b &= ~0x10;
    return b;
  }

  const W = 256, H = 256, ov = new Uint32Array(W * H);
  function tile(code, pbase, cx, cy) {
    const o = code * 32;
    for (let y = 0; y < 8; y++) {
      const row = (cy + y) * W + cx, src = o + y * 4;
      for (let x = 0; x < 4; x++) {
        const b = tiles[src + x], h = b >> 4, l = b & 15;
        if (h) ov[row + x * 2] = pal[pbase + h];
        if (l) ov[row + x * 2 + 1] = pal[pbase + l];
      }
    }
  }
  function sprite(n, bank) {
    const s = n * 4, at = spr[s + 3]; if (!(at & 0x80)) return;
    const pbase = ac2 ? (bank * 16 + ((at >> 2) & 7)) * 16 : bank * 16;
    const code = spr[s + 2] & 0x3F, z = (at & 0x40) ? 2 : 1, fx = at & 1, fy = at & 2, sx = spr[s + 1], sy = spr[s];
    const o = code * 128;
    for (let y = 0; y < 16 * z; y++) {
      const ry = fy ? 15 - ((y / z) | 0) : (y / z) | 0, yy = sy + y; if (yy >= H) break;
      for (let x = 0; x < 16 * z; x++) {
        const rx = fx ? 15 - ((x / z) | 0) : (x / z) | 0, xx = sx + x; if (xx >= W) break;
        const b = sprg[o + ry * 8 + (rx >> 1)], px = (rx & 1) ? b & 15 : b >> 4;
        if (px) ov[yy * W + xx] = pal[pbase + px];
      }
    }
  }
  const resetBoard = () => { cpu.reset(); ldv.reset(); ay.writeAddr(7); ay.writeData(0xFF); };
  const G = {
    name: set, fps: 30, ldp, m, res, ow: W, oh: H,
    get videoBlank() { return !(ctrl & 8); },
    get freePlay() { return (DSW1.v & 0x0C) === 0; },
    /* el programa lee el DSW sólo al arrancar: un cambio en marcha reinicia la placa */
    setFreePlay(on) { const nv = on ? DSW1.v & ~FREE : DSW1.v | FREE; if (nv === DSW1.v) return; DSW1.v = nv; if (cpu.total > 0) resetBoard(); },
    runField() { m.runUs(FIELD_US); },
    /* AC-1: posición absoluta del puntero (analog 'px'); AC-2: movimiento relativo = trackball 1 */
    analog(x, y) { if (ac2) { tbPend[0] += x * 0.8; tbPend[1] += y * 0.8; } else mouse = { x, y }; },
    input(sw, d) {
      const b = bit => { in0 = d ? in0 & ~bit : in0 | bit; };
      if (ac2) {
        const tapAxis = (i, s) => { if (d && tbHeld[i] !== s) tbPend[i] += s * 90; tbHeld[i] = d ? s : (tbHeld[i] === s ? 0 : tbHeld[i]); };
        switch (sw) {
          case SW.UP: tapAxis(1, -1); break; case SW.DOWN: tapAxis(1, 1); break;
          case SW.LEFT: tapAxis(0, -1); break; case SW.RIGHT: tapAxis(0, 1); break;
          case SW.BUTTON1: b(0x01); break; case SW.BUTTON2: b(0x02); break;
          case SW.BUTTON3: case SW.SKILL1: b(0x04); break; case SW.SKILL2: b(0x08); break;
          case SW.START1: b(0x20); break; case SW.START2: b(0x80); break;
          case SW.COIN1: case SW.COIN2: b(0x40); break;
        }
        return;
      }
      switch (sw) {
        case SW.UP: mouse = null; b(0x01); break;
        case SW.DOWN: mouse = null; b(0x02); break;
        case SW.LEFT: mouse = null; b(0x04); break;
        case SW.RIGHT: mouse = null; b(0x08); break;
        case SW.BUTTON1: case SW.BUTTON2: b(0x10); break;
        case SW.START1: b(0x20); break;
        case SW.START2: if (def.start2) b(0x80); break;
        case SW.COIN1: case SW.COIN2: b(0x40); break;
        case SW.SERVICE: case SW.TEST: if (!def.start2) b(0x80); break;
      }
    },
    gamepad(seat, gp) {
      const ax = gp.axes || [], bt = i => !!(gp.buttons[i] && gp.buttons[i].pressed), dz = v => Math.abs(v || 0) > 0.15 ? v : 0;
      if (ac2) {
        if (seat > 1) return;
        tbPad[seat * 2] = dz(ax[0]); tbPad[seat * 2 + 1] = dz(ax[1]);
        const set1 = (bit, on) => { in0 = on ? in0 & ~bit : in0 | bit; };
        set1(seat ? 0x04 : 0x01, bt(0)); set1(seat ? 0x08 : 0x02, bt(1));
        if (seat === 1) set1(0x80, bt(9));
        return;
      }
      if (seat) return;
      if (Math.abs(ax[0] || 0) > 0.3 || Math.abs(ax[1] || 0) > 0.3) {
        /* stick analógico = puntero absoluto sobre la pantalla */
        mouse = { x: 128 + (ax[0] || 0) * 124, y: 128 + (ax[1] || 0) * 108 };
      }
      mouseFire = bt(0) || bt(7);
    },
    draw(buf) {
      ov.fill(0);
      if (ctrl & 1) {
        const bank = (ctrl >> 1) & 1;
        if (ac2) for (let o = 0; o < 0x400; o++) { const a = attr[o]; tile(vram[o] | ((a & 1) << 8), (bank * 16 + (a >> 4)) * 16, (o & 31) * 8, (o >> 5) * 8); }
        else for (let o = 0; o < 0x400; o++) tile(vram[o], bank * 16, (o & 31) * 8, (o >> 5) * 8);
        for (let n = 15; n >= 0; n--) sprite(n, bank);   /* el sprite 0 (mira / mano) queda arriba */
      }
      buf.set(ov);
    },
    sample() { return ay.sample() * 0.6; },
    status() {
      return 'CS:IP ' + cpu.pc.toString(16).padStart(5, '0') + ' · LD-V1000 ' + ['ERR', 'BUSCA', 'STOP', 'PLAY', 'PAUSA'][ldp.status] + ' ' + ldp.curFrame +
        (ac2 ? ' · trackballs ' + track.map(v => v.toString(16).padStart(2, '0')).join(' ') : ' · cursor ' + ram[def.cur] + ',' + ram[def.cur + 1]) + (G.freePlay ? ' · FREE PLAY' : '');
    }
  };
  return G;
}
DRIVERS.sternlg = drvSternLG;
DRIVERS.atomcast = drvSternLG;

;
