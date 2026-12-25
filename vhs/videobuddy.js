/* Video Buddy (Interactive Learning Group, 1999), simulado.
   El aparato se pega con una ventosa sobre el círculo negro de la imagen. Medido en la cinta de Muppet Babies:
   en cada pregunta el círculo se pone blanco 5 veces, una por segundo, y cada vez es el turno de un botón (1 a 5).
   El destello corto dura 7 cuadros; el LARGO dura 18 y marca el botón correcto. A veces hay dos largos: dos respuestas buenas. */
'use strict';
const COL = [['verde', '#2fb34a'], ['naranja', '#f08a1d'], ['azul', '#3f57d6'], ['amarillo', '#f4d21f'], ['rojo', '#e0352b']], ENCINTA = [[.152, .80], [.29, .755], [.43, .745], [.575, .755], [.715, .80]];
const G = { q: null, press: null, ok: 0, mal: 0, pas: 0, cx: .845, cy: .815, msg: '' };
const deck = new Deck({
  title: 'Video Buddy', tapes: CINTAS.vb,
  intro: '<p>Mira la cinta y contesta con los cinco botones de colores cuando te pregunten. El círculo de abajo a la derecha le dice al aparato cuál es la respuesta.</p><p><b>Teclas:</b> 1 verde · 2 naranja · 3 azul · 4 amarillo · 5 rojo · P pausa · Esc cintas.</p>',
  hasTable: t => !!(window.TABLAS_VB && TABLAS_VB[t.id]), onTape: () => { G.q = G.press = null; G.ok = G.mal = G.pas = 0; d0(); $('vb').classList.remove('oculto'); di('Escucha'); }, onSeek: () => { G.q = null; G.press = null; d0(); }, onLoad: () => {},
  onFrame: t => luz(t), onDraw: (g, w, h) => { g.clearRect(0, 0, w, h); if (deck.mode && !deck.full) porTabla(deck.now()); if (deck.mode) juicio(deck.now()); }
});
document.body.insertAdjacentHTML('beforeend', '<div id="vb" class="oculto">' + COL.map((c, i) => `<button class="bb" data-i="${i}" style="background:${c[1]}" aria-label="${c[0]}">${i + 1}</button>`).join('') + '<span id="vbT"></span></div>');
const di = t => { $('vbT').textContent = t; }, eye = new Fotocelda(deck.v);
let on = false, t0 = 0, last = [];
const d0 = () => { on = false; last = []; };
/* ---- círculo leído de la imagen ---- */
function luz(t) { const r = eye.leer(G.cx, G.cy, .03); if (!r) return; const v = (r[0] + r[1]) / 2; if (!on && v > 130) { on = true; t0 = t; } else if (on && v < 95) { on = false; destello(t0, t - t0); } }
function destello(t, d) { if (d < .1 || d > .9) { last = []; return; } if (last.length && Math.abs(t - last[last.length - 1][0] - 1) > .4) last = []; last.push([t, d > .4 ? 1 : 0]);
  if (last.length === 1) candidato = t; if (last.length === 2) abre(last[0][0]); if (last.length === 5) { cierra(last.map(x => x[1])); last = []; } }
let candidato = 0;
/* ---- igual, pero con la tabla ya medida ---- */
let ti = -1; function porTabla(t) { const T = TABLAS_VB[deck.tape.id]; if (!T) return; const i = T.findIndex(q => t >= q[0] && t < q[0] + 8); if (i < 0) { ti = -1; return; } const q = T[i]; if (ti !== i) { ti = i; if (!G.q || G.q.t !== q[0]) abre(q[0]); } if (G.q && G.q.t === q[0] && !G.q.r && t > q[0] + 4.3) cierra([1, 2, 3, 4, 5].map(n => q[1] >> (n - 1) & 1)); }
function abre(t) { if (G.q && Math.abs(G.q.t - t) < 1) return; G.q = { t, r: null, fin: false }; if (G.press && t - G.press[0] > 6) G.press = null; di(G.press ? 'Ya elegiste' : '¡Contesta!'); }
function cierra(r) { if (!r.some(x => x)) { G.q = null; return; } if (!G.q) abre(last.length ? last[0][0] : deck.now() - 4); G.q.r = r; }
function juicio(t) { const q = G.q; if (!q || q.fin) return; if (t < q.t - 1 || t > q.t + 30) { G.q = null; return; } if (!q.r) { if (t > q.t + 7) G.q = null; return; }
  if (G.press && G.press[0] > q.t - 6) { q.fin = true; const b = G.press[1]; G.press = null; marca(-1); if (q.r[b]) { G.ok++; di('¡Bien!'); son(1); } else { G.mal++; di('Era ' + q.r.map((x, i) => x ? COL[i][0] : 0).filter(x => x).join(' o ')); son(0); } espera(); }
  else if (t > q.t + 7.5) { q.fin = true; G.pas++; di('Se pasó el tiempo'); espera(); } }
const espera = () => setTimeout(() => di(`${G.ok} bien, ${G.mal} mal`), 2600), marca = b => document.querySelectorAll('.bb').forEach((e, i) => e.classList.toggle('ya', i === b));
let AC = null; function son(ok) { try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); (ok ? [523, 659, 784, 1047] : [220, 165]).forEach((f, i) => { const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime + i * .12; o.type = ok ? 'triangle' : 'sawtooth'; o.frequency.value = f; g.gain.setValueAtTime(.16, t); g.gain.exponentialRampToValueAtTime(.001, t + .2); o.connect(g).connect(AC.destination); o.start(t); o.stop(t + .22); }); } catch (e) {} }
function pulsa(b) { if (!deck.mode || !$('menu').classList.contains('oculto')) return; try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); AC.resume(); } catch (e) {} G.press = [deck.now(), b]; marca(b); setTimeout(() => { if (!G.press || G.press[1] === b) marca(-1); }, 1500); if (!G.q || G.q.fin) di('Elegiste ' + COL[b][0]); else di('Elegiste ' + COL[b][0]); }
document.querySelectorAll('.bb').forEach(e => e.onclick = () => pulsa(+e.dataset.i));
addEventListener('keydown', e => { const n = '12345'.indexOf(e.key); if (n >= 0 && e.key) pulsa(n); });
/* los botones dibujados en la propia cinta también sirven */
$('tv').addEventListener('pointerdown', e => { const r = $('cuadro').getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height; ENCINTA.forEach(([a, b], i) => { if (Math.hypot((x - a) * 1.33, y - b) < .055) pulsa(i); }); });
window.VB = { G, deck, pulsa, destello };
