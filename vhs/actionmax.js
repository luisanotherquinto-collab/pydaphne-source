/* Action Max (Worlds of Wonder, 1987), simulado: no hay volcado de su chip, así que solo son los blancos.
   Medido en la cinta de Pops Ghostly: el círculo de abajo a la derecha cambia de claro a oscuro en cada cuadro (15 veces por segundo).
   Blanco que cambia A LA VEZ que ese círculo = enemigo. Blanco que cambia AL REVÉS = amigo. */
'use strict';
const G = { x: .5, y: .5, dentro: true, pts: 0, tiros: 0, ok: 0, mal: 0, modo: 'std', msg: '', msgT: 0, trig: 0, fl: 0, on: 0 };
const deck = new Deck({
  title: 'Action Max', tapes: CINTAS.am,
  intro: '<p>Dispara a los círculos que parpadean sobre los enemigos. Si el círculo está sobre un amigo, pierdes un punto.</p><p><b>Teclas:</b> clic o espacio dispara · flechas mueven la mira · M enciende o apaga la mira · T cambia el modo (normal, munición limitada) · R pone el marcador en 0 · P pausa · Esc cintas.</p>',
  hasTable: t => !!(window.TABLAS_AM && TABLAS_AM[t.id]), onTape: () => { reset(); audio(); }, onSeek: () => { ring.length = 0; }, onEnd: () => fin(),
  onFrame: t => frame(t), onDraw: (g, w, h) => draw(g, w, h),
  foot: '<p style="margin-top:22px;color:#a9bbee">El chip de la consola nunca se ha volcado: los puntos y sonidos son una simulación. El lugar y el tipo de cada blanco sí salen de la cinta.</p>'
});
/* ---- la cinta de verdad: guarda los últimos 9 cuadros a 80x60 y compara cualquier punto con el círculo de referencia ---- */
const GX = 80, GY = 60, ring = [], cg = document.createElement('canvas'); cg.width = GX; cg.height = GY; const cgx = cg.getContext('2d', { willReadFrequently: true });
function frame() { const v = deck.v, W0 = v.videoWidth, H = v.videoHeight; if (!W0) return; const W = W0 > H * 1.6 ? H * 4 / 3 : W0; cgx.drawImage(v, (W0 - W) / 2, 0, W, H, 0, 0, GX, GY); let d; try { d = cgx.getImageData(0, 0, GX, GY).data; } catch (e) { return; }
  const o = new Uint8Array(GX * GY); for (let i = 0; i < o.length; i++) o[i] = (d[i * 4] * 77 + d[i * 4 + 1] * 150 + d[i * 4 + 2] * 29) >> 8; ring.push(o); if (ring.length > 9) ring.shift(); }
function corr(k, ref) { let c = 0, p = 0; for (let i = 1; i < ring.length; i++) { const a = ring[i][k] - ring[i - 1][k]; c += ref ? a * Math.sign(ref[i]) : (i & 1 ? a : -a); p += Math.abs(a); } return [c / (ring.length - 1), p / (ring.length - 1)]; }
function lee() { if (!G.dentro || ring.length < 6) return 0; let kb = -1, m = 0; for (let y = 40; y < 59; y++) for (let x = 58; x < 78; x++) { const a = Math.abs(corr(y * GX + x)[0]); if (a > m) { m = a; kb = y * GX + x; } } if (m < 25) return 0; const ref = ring.map((o, i) => i ? o[kb] - ring[i - 1][kb] : 0);
  let s = 0, best = 0; const cx = G.x * GX | 0, cy = G.y * GY | 0; for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) { if (x < 0 || y < 0 || x >= GX || y >= GY) continue; const [c, p] = corr(y * GX + x, ref); if (p > 14 && Math.abs(c) > .75 * p && Math.abs(c) > Math.abs(best)) { best = c; s = Math.sign(c); } } return s; }
/* ---- tabla medida, para ver la cinta sin bajarla ---- */
function tabla(t) { const T = window.TABLAS_AM && deck.tape && TABLAS_AM[deck.tape.id]; if (!T) return []; if (!T.m) { T.m = new Map(); let k = 0; for (const r of T.d) { k += r[0]; T.m.set(k, r.slice(1)); } } const i = Math.round((t - (deck.mode === 'yt' ? T.yt || 0 : 0)) * 10); return T.m.get(i) || T.m.get(i - 1) || T.m.get(i + 1) || []; }
function leeTabla() { const r = tabla(deck.now()); for (let i = 0; i < r.length; i += 4) { const dx = (G.x - r[i] / 200) * 4 / 3, dy = G.y - r[i + 1] / 200, R = r[i + 2] / 200 * 1.35; if (dx * dx + dy * dy < R * R) return r[i + 3]; } return 0; }
const sensor = () => !G.dentro ? 0 : deck.full ? lee() : leeTabla();
/* ---- disparo ---- */
let AC = null; function audio() { if (!AC) try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} else if (AC.state === 'suspended') AC.resume(); }
function ton(f0, f1, d, ty = 'square', v = .12, at = 0) { if (!AC) return; const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime + at; o.type = ty; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + d); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + d); o.connect(g).connect(AC.destination); o.start(t); o.stop(t + d + .02); }
const reset = () => { G.pts = G.tiros = G.ok = G.mal = 0; G.msg = ''; ring.length = 0; };
const LIM = 60;
function dispara() { if (!deck.mode || !$('menu').classList.contains('oculto')) return; audio(); if (G.modo === 'lim' && G.tiros >= LIM) { ton(120, 90, .08); G.msg = 'SIN BALAS'; G.msgT = performance.now(); return; } G.tiros++; G.trig = performance.now(); ton(900, 160, .12, 'sawtooth', .09); let n = 0; const mira = () => { const s = sensor(); if (s > 0) { G.pts = Math.min(99, G.pts + 1); G.ok++; G.fl = performance.now(); ton(660, 1320, .16, 'square', .12, .03); } else if (s < 0) { G.pts = Math.max(0, G.pts - 1); G.mal++; G.msg = 'ERA UN AMIGO'; G.msgT = performance.now(); ton(300, 110, .3, 'square', .12, .03); } else if (++n < 5) setTimeout(mira, 34); }; mira(); }
function fin() { G.msg = `FIN: ${G.ok} aciertos en ${G.tiros} tiros`; G.msgT = performance.now() + 6000; }
let mira = true, kx = 0, ky = 0;
const SEG7 = [0x3f, 6, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 7, 0x7f, 0x6f], SG = [[2, 0, 7, 1.4], [8.4, 1.4, 1.4, 6.4], [8.4, 9.2, 1.4, 6.4], [2, 15.6, 7, 1.4], [1.2, 9.2, 1.4, 6.4], [1.2, 1.4, 1.4, 6.4], [2, 7.8, 7, 1.4]];
const dig = (g, x, y, k, n) => { for (let i = 0; i < 7; i++) { const [a, b, c, d] = SG[i]; g.fillStyle = SEG7[n] >> i & 1 ? '#ff3b22' : 'rgba(100,20,14,.35)'; g.fillRect(x + a * k, y + b * k, c * k, d * k); } };
function draw(g, w, h) { if (kx || ky) mover(G.x + kx * .009, G.y + ky * .012); g.clearRect(0, 0, w, h); if (!deck.mode) return; const n = performance.now(), u = w / 1000;
  g.fillStyle = '#1b1c20'; g.fillRect(16 * u, 16 * u, 112 * u, 74 * u); g.fillStyle = '#080808'; g.fillRect(24 * u, 24 * u, 96 * u, 58 * u); dig(g, 32 * u, 28 * u, 3 * u, G.pts / 10 | 0); dig(g, 74 * u, 28 * u, 3 * u, G.pts % 10);
  g.beginPath(); g.arc(142 * u, 53 * u, 7 * u, 0, 7); g.fillStyle = n - G.fl < 350 ? '#ff5a24' : '#301510'; g.fill(); if (G.modo === 'lim') { g.fillStyle = '#fff'; g.font = `600 ${15 * u}px Verdana,sans-serif`; g.textAlign = 'left'; g.fillText('Balas ' + Math.max(0, LIM - G.tiros), 16 * u, 110 * u); }
  if (G.msg && n - G.msgT < 1400) { g.font = `700 ${26 * u}px Verdana,sans-serif`; g.textAlign = 'center'; g.fillStyle = '#000'; g.fillText(G.msg, w / 2 + 2, h * .12 + 2); g.fillStyle = '#ffd84a'; g.fillText(G.msg, w / 2, h * .12); }
  if (mira && G.dentro) { const x = G.x * w, y = G.y * h, r = h * .035; for (const [c, o] of [['rgba(0,0,0,.7)', 1.5], [n - G.fl < 350 ? '#fff' : n - G.trig < 120 ? '#ffd84a' : '#7CFF6B', 0]]) { g.strokeStyle = c; g.lineWidth = Math.max(2, h * .004); g.beginPath(); g.arc(x + o, y + o, r, 0, 7); g.moveTo(x - r * 1.4 + o, y + o); g.lineTo(x + r * 1.4 + o, y + o); g.moveTo(x + o, y - r * 1.4 + o); g.lineTo(x + o, y + r * 1.4 + o); g.stroke(); } } }
const mover = (x, y) => { G.dentro = x >= 0 && y >= 0 && x <= 1 && y <= 1; G.x = Math.max(0, Math.min(1, x)); G.y = Math.max(0, Math.min(1, y)); };
$('cuadro').classList.add('mira');
const pos = e => { const r = $('cuadro').getBoundingClientRect(); mover((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); };
addEventListener('pointermove', e => { if (deck.mode && !e.target.closest('#menu,#barra')) pos(e); });
$('tv').addEventListener('pointerdown', e => { if (!deck.mode || e.button) return; e.preventDefault(); pos(e); e.pointerType === 'touch' ? setTimeout(dispara, 60) : dispara(); });
document.addEventListener('mouseleave', () => { G.dentro = false; });
const K = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
addEventListener('keydown', e => { if (!deck.mode || !$('menu').classList.contains('oculto')) return; const k = K[e.key]; if (k) { if (k[0]) kx = k[0]; if (k[1]) ky = k[1]; e.preventDefault(); } if (e.key === ' ') { e.preventDefault(); if (!e.repeat) dispara(); } if (/^m$/i.test(e.key)) mira = !mira; if (/^r$/i.test(e.key)) reset(); if (/^t$/i.test(e.key)) { G.modo = G.modo === 'std' ? 'lim' : 'std'; reset(); deck.say(G.modo === 'lim' ? `Munición limitada: ${LIM} balas` : 'Modo normal'); } });
addEventListener('keyup', e => { const k = K[e.key]; if (k) { if (k[0]) kx = 0; if (k[1]) ky = 0; } });
window.AM = { G, deck, ring, lee, sensor, dispara, tabla };
