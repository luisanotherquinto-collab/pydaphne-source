#!/usr/bin/env python3
"""patch_alg.py — pone al día el núcleo ALG/Amiga (alg.html, no incluido) para este receptor.

  python tools/patch_alg.py alg.html emus/alg.html      # luego: build_web.py --emus emus

- Picmatic (Zorton Brothers, Tierras Salvajes, Marbella Vice): disco PAL a 25 cuadros/s y tiempos de búsqueda del LDP-1450.
- El sonido de Paula sale por el audio del receptor (window.ALG_SOUND) y no por un AudioContext propio suspendido.
"""
import sys
if len(sys.argv) != 3: sys.exit(__doc__)
h = open(sys.argv[1], encoding='utf-8').read()
def rep(o, n):
    global h
    if n in h: return                      # ya estaba aplicado
    if h.count(o) != 1: sys.exit('no reconozco este alg.html: ' + repr(o[:70]))
    h = h.replace(o, n)
rep("const LD = { mode:","const LD = { fps: G.pal ? 25 : 29.97,   /* los discos de Picmatic son CAV PAL: 25 cuadros por segundo */ seekAt: 0, after: 0, mode:")
rep("else if (LD.modeValue === 1) { ACK(); LD.addr = LD.value;","""else if (LD.modeValue === 1 && G.pal) {
        /* búsqueda del LDP-1450 PAL: el brazo viaja con la imagen en negro y el "completado" (01) llega al terminar.  Los tiempos
           salen de una captura del juego: 0.13-0.17 s en saltos cortos y 0.33 s en los largos.  Si el video de verdad (mp4 o en
           línea) todavía no llega, el reproductor sigue buscando hasta 2.5 s más: así nunca empieza una escena sin imagen */
        ACK(); if (LD.head === undefined) LD.head = LD.addr; const far = Math.abs(LD.value - LD.head); LD.addr = LD.value; LD.frac = 0; LD.mode = 1; LD.after = 0; LD.modeValue = 0; LD.dir = 0;
        LD.seekAt = LD.polls + Math.round(15.625 * (130 + Math.min(270, far * 0.011))); LD.seekT = performance.now();   /* polls = líneas: 15625 por segundo */ LD.nSeek = (LD.nSeek || 0) + 1;
      }
      else if (LD.modeValue === 1) { ACK(); LD.addr = LD.value;""")
rep("LD.rep = LD.value || 1; LD.start = LD.addr; LD.mode = 2;","LD.rep = LD.value || 1; LD.start = LD.addr; if (LD.mode === 1) LD.after = 2; else LD.mode = 2;")
rep("case 0x3A: if (LD.mode !== 2)","case 0x3A: if (LD.mode === 1) { LD.after = 2; ACK(); break; } if (LD.mode !== 2)")
rep("  if (LD.polls < (LD.nextOk || 0)) return -1;","""  if (LD.mode === 1 && LD.polls >= LD.seekAt) {
    const v = vid(), ready = window.ALG_VIDEO_READY ? window.ALG_VIDEO_READY() : !v || !v.src || !v.seeking;
    if (ready || performance.now() - LD.seekT > (LD.maxWait || 2500)) { SB(0x01); LD.mode = LD.after || 3; LD.after = 0; LD.head = undefined; }
  }
  if (LD.polls < (LD.nextOk || 0)) return -1;""")
rep("LD.frac += dt * 29.97 *","LD.frac += dt * LD.fps *")
rep("(LD.addr + LD.frac) / 29.97 + vOffset","(LD.addr + LD.frac) / LD.fps + vOffset")
rep("v.style.visibility = LD.video && !past ?","v.style.visibility = LD.video && !past && LD.mode !== 1 ?")
rep("function finish_sound_buffer_webaudio(buffer, frames) {","""function finish_sound_buffer_webaudio(buffer, frames) {
		/* dentro del receptor el sonido de Paula sale por el mismo camino que los demás juegos (volumen, pausa y desbloqueo del audio) */
		if (window.ALG_SOUND) { window.ALG_SOUND(buffer, frames, used_freq); return; }""")
rep("  cfg.audio.mode = SAEC_Config_Audio_Mode_On;","  cfg.audio.mode = SAEC_Config_Audio_Mode_On; cfg.audio.bufferFrames = window.ALG_SOUND ? 512 : 2048;")
open(sys.argv[2], 'w', encoding='utf-8').write(h); print('listo:', sys.argv[2])
