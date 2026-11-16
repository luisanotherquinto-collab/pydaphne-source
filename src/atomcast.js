/* ==========================================================================
 *  Atomic Castle (Laser Games / Stern 1984) — PLAYABLE PLACEHOLDER.
 *  El juego real nunca se volcó: la romset atomcast es un programa nuevo
 *  (8088 sin sistema operativo) escrito para correr sobre el laserdisc
 *  fanmade de Luis. Implementa el mapa del driver de referencia atomcast.cpp:
 *
 *    00000-01FFF RAM 8K (IVT: vector 20h en 00080h)
 *    20000-203FF tilemap 32×32 (tiles 8×8 4bpp packed MSB)
 *    20400-2043F 16 sprites 16×16: Y, X, código, atributo
 *                (b7 activo, b6 zoom ×2, b1 flipY, b0 flipX) — el 0 es la mira
 *    F8000-FFFFF programa 32K, reset en FFFF0h
 *    E/S 00 IN0 · 01 DSW1 · 02 SYS (b0 VBLANK, b1 cuadro VBI válido)
 *        10 LD-V1000 (estado / comando) · 12/13 cuadro binario (latch)
 *        20/21 AY-3-8910 · 30 control (b0 overlay, b1 banco de paleta,
 *        b2 contador, b3 video LD) · 31 acuse IRQ · 3F watchdog
 *  8088 a 4.772727 MHz, IRQ de VBLANK con vector 20h.
 * ========================================================================== */
'use strict';
async function drvAtomCast(lib, set, env) {
  const rom = new Uint8Array(0x8000), tiles = new Uint8Array(0x2000), sprg = new Uint8Array(0x2000), prom = new Uint8Array(0x20);
  const res = { missing: [], loaded: [] };
  const defs = [['ac-0.1a', rom, 0x0000], ['ac-1.1b', rom, 0x2000], ['ac-2.1c', rom, 0x4000], ['ac-3.1d', rom, 0x6000],
    ['ac-t.4h', tiles, 0], ['ac-s.4k', sprg, 0], ['ac-p.6f', prom, 0]];
  for (const [n, dst, off] of defs) {
    let r = lib.find(n, 0, 'atomcast', 'atomcast'); if (!r) for (const k in lib.sets) for (const x of lib.sets[k]) if (x.name === n) r = x;
    if (!r) { res.missing.push(n); continue; }
    const d = await lib.get(r); dst.set(d.subarray(0, Math.min(d.length, dst.length - off)), off); res.loaded.push(n);
  }
  /* PROM: RRRGGGBB; el pen 0 de cada banco deja ver el laserdisc */
  const p3 = v => ((v & 7) << 5) | ((v & 7) << 2) | ((v & 7) >> 1), p2 = v => (v & 3) * 0x55;
  const pal = new Uint32Array(32);
  for (let i = 0; i < 32; i++) { const d = prom[i]; pal[i] = (i & 15) ? rgba(p3(d >> 5), p3(d >> 2), p2(d)) : 0; }

  const ram = new Uint8Array(0x2000), vram = new Uint8Array(0x400), spr = new Uint8Array(0x40), xram = new Uint8Array(0x3C0);
  const m = new Machine(), ldp = new LDP(29.97), ldv = new LDV1000(ldp, {});
  const ay = makeAY(14318181 / 8, env.sampleRate);
  let ctrl = 0, ldLatch = 0xFF, frameLatch = 0, in0 = 0xFF, vblank = 0, coins = 0, wdog = 0;
  let mouse = null, mouseFire = false;
  const DSW1 = (() => {
    let d = 0xFF;                                    /* como MAME: 5 vidas, 1C/1C, normal, sonidos demo, reapers sorpresa */
    return { v: d };
  })();
  const FREE = 0x0C;                                 /* SW1:3,4 = 00 -> Free Play */
  /* VBI válido = el reproductor no está buscando (imagen sin silenciar) */
  const vbiValid = () => ldp.status !== LDP_SEARCHING;
  const r8 = a => {
    if (a < 0x2000) return ram[a];
    if (a >= 0xF8000) return rom[a - 0xF8000];
    if (a >= 0x20000 && a < 0x20400) return vram[a - 0x20000];
    if (a >= 0x20400 && a < 0x20440) return spr[a - 0x20400];
    if (a >= 0x20440 && a < 0x20800) return xram[a - 0x20440];
    return 0xFF;
  };
  const w8 = (a, v) => {
    if (a < 0x2000) { ram[a] = v; return; }
    if (a >= 0x20000 && a < 0x20400) { vram[a - 0x20000] = v; return; }
    if (a >= 0x20400 && a < 0x20440) { spr[a - 0x20400] = v; return; }
    if (a >= 0x20440 && a < 0x20800) xram[a - 0x20440] = v;
  };
  const cpu = m.addCPU(X86CPU({
    r8, w8,
    in: p => {
      switch (p & 0xFF) {
        case 0x00: return in0 & mouseBits();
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
    cpu.c.intr(0x20);
    if (++wdog > 16 * 8) { wdog = 0; cpu.reset(); ldv.reset(); }   /* watchdog (generoso: el programa lo patea en cada IRQ) */
  });

  /* ratón: mueve la mira (sprite 0) con el joystick hacia el puntero */
  function mouseBits() {
    let b = 0xFF;
    if (mouse) {
      const cx = spr[1] + 8, cy = spr[0] + 8, dx = mouse.x - cx, dy = mouse.y - cy;
      if (dx < -2) b &= ~0x04; else if (dx > 2) b &= ~0x08;
      if (dy < -2) b &= ~0x01; else if (dy > 2) b &= ~0x02;
    }
    if (mouseFire) b &= ~0x10;
    return b;
  }

  const W = 256, H = 256, ov = new Uint32Array(W * H);
  function tile(code, base, cx, cy) {
    const o = (code & 0xFF) * 32;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const b = tiles[o + y * 4 + (x >> 1)], px = (x & 1) ? b & 15 : b >> 4;
      if (px) ov[(cy + y) * W + cx + x] = pal[base + px];
    }
  }
  function sprite(n, base) {
    const s = n * 4, at = spr[s + 3]; if (!(at & 0x80)) return;
    const code = spr[s + 2] & 0x3F, z = (at & 0x40) ? 2 : 1, fx = at & 1, fy = at & 2, sx = spr[s + 1], sy = spr[s];
    const o = code * 128;
    for (let y = 0; y < 16 * z; y++) {
      const ry = fy ? 15 - ((y / z) | 0) : (y / z) | 0, yy = sy + y; if (yy >= H) break;
      for (let x = 0; x < 16 * z; x++) {
        const rx = fx ? 15 - ((x / z) | 0) : (x / z) | 0, xx = sx + x; if (xx >= W) break;
        const b = sprg[o + ry * 8 + (rx >> 1)], px = (rx & 1) ? b & 15 : b >> 4;
        if (px) ov[yy * W + xx] = pal[base + px];
      }
    }
  }
  const G = {
    name: set, fps: 29.97, ldp, m, res, ow: W, oh: H,
    get videoBlank() { return !(ctrl & 8); },
    get freePlay() { return (DSW1.v & 0x0C) === 0; },
    /* el programa lee el DSW sólo al arrancar: un cambio en marcha reinicia la placa */
    setFreePlay(on) { const nv = on ? DSW1.v & ~FREE : DSW1.v | FREE; if (nv === DSW1.v) return; DSW1.v = nv; if (cpu.total > 0) { cpu.reset(); ldv.reset(); ay.writeAddr(7); ay.writeData(0xFF); } },
    runField() { m.runUs(FIELD_US); },
    analog(x, y) { mouse = { x, y }; },
    input(sw, d) {
      const b = bit => { in0 = d ? in0 & ~bit : in0 | bit; };
      switch (sw) {
        case SW.UP: mouse = null; b(0x01); break;
        case SW.DOWN: mouse = null; b(0x02); break;
        case SW.LEFT: mouse = null; b(0x04); break;
        case SW.RIGHT: mouse = null; b(0x08); break;
        case SW.BUTTON1: case SW.BUTTON2: b(0x10); break;
        case SW.START1: b(0x20); break;
        case SW.COIN1: case SW.COIN2: b(0x40); break;
        case SW.SERVICE: case SW.TEST: b(0x80); break;
      }
    },
    gamepad(seat, gp) {
      if (seat) return;
      const ax = gp.axes || [], bt = i => gp.buttons[i] && gp.buttons[i].pressed;
      if (Math.abs(ax[0] || 0) > 0.3 || Math.abs(ax[1] || 0) > 0.3) {
        /* stick analógico = puntero absoluto sobre la pantalla */
        mouse = { x: 128 + (ax[0] || 0) * 124, y: 128 + (ax[1] || 0) * 108 };
      }
      mouseFire = !!(bt(0) || bt(7));
    },
    draw(buf) {
      ov.fill(0);
      if (ctrl & 1) {
        const base = (ctrl & 2) ? 16 : 0;
        for (let o = 0; o < 0x400; o++) tile(vram[o], base, (o & 31) * 8, (o >> 5) * 8);
        for (let n = 15; n >= 0; n--) sprite(n, base);   /* la mira (sprite 0) queda arriba */
      }
      buf.set(ov);
    },
    sample() { return ay.sample() * 0.6; },
    status() {
      return 'CS:IP ' + cpu.pc.toString(16).padStart(5, '0') + ' · LD-V1000 ' + ['ERR', 'BUSCA', 'STOP', 'PLAY', 'PAUSA'][ldp.status] + ' ' + ldp.curFrame +
        ' · mira ' + (spr[1] + 8) + ',' + (spr[0] + 8) + (G.freePlay ? ' · FREE PLAY' : '');
    }
  };
  return G;
}
DRIVERS.atomcast = drvAtomCast;
