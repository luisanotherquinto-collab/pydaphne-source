/* Video Driver / Family Driver (Sega y Tyco, 1988), simulado con los dibujos y sonidos del juego de Singe de Luis.
   En la tele de 1988 un autito de plástico corría sobre un sensor pegado a la parte baja de la pantalla. La cinta trae ahí una franja:
   negro = camino, blanco (parpadea 5 veces por segundo) = fuera del camino. Todo blanco = alto: hay que frenar.
   El marcador va de 0 a 100, como la tabla de rangos que sale al final de cada cinta. */
'use strict';
const COLS = 62, X0 = 2 / 64, X1 = 1;                                  /* parte útil de la franja, en ancho de pantalla */
const AUTOS = [[52, 32], [64, 31], [62, 47], [71, 47]].map(([w, h], i) => { const im = new Image(); im.src = `vd/sprite_car${i + 1}.png`; return { im, w, h }; });
const img = n => { const i = new Image(); i.src = `vd/sprite_${n}.png`; return i; }, DIG = img('digits'), FLE = img('arrow'), FRE = img('brake');
const G = { x: .5, v: 0, dir: 0, kx: 0, freno: 0, auto: 0, pts: 0, zona: null, golpe: 0, choca: 0, mov: 0, ver: false, fin: false, t: 0, dentro: 0, total: 0, mira: null };
const RANGO = { cc: ['Back Seat Driver', 'Sunday Driver', 'Road Hog', 'Speedster', 'Expert Driver'], pp: ['Rookie', 'Patrolman', 'Sergeant', 'Lieutenant', 'Captain'] };
const deck = new Deck({
  title: 'Video Driver', tapes: CINTAS.vd,
  intro: '<p>Mantén el auto sobre el camino de la cinta. Mientras vas bien, el marcador sube solo, hasta 100. Cuando aparezca la señal de freno, frena.</p><p><b>Teclas:</b> flechas izquierda y derecha, o el ratón · flecha abajo o espacio: freno · H: claxon · C: cambia de auto · B: muestra la franja de la cinta · P: pausa · Esc: cintas.</p><div id="autos"></div>',
  hasTable: t => !!TABLAS_VD[t.id], onTape: t => { nuevo(); G.auto = elegido ?? (t.car || 0); son('intro'); $('pedal').classList.add('si'); }, onSeek: () => { hist.length = 0; if (G.fin) nuevo(); }, onEnd: () => acaba(),
  onFrame: t => franja(t), onDraw: (g, w, h) => dibuja(g, w, h),
  foot: '<p style="margin-top:22px;color:#a9bbee">El juego de verdad no tiene chip volcado: los puntos son una simulación. El camino sí sale de la franja de cada cinta.</p>'
});
document.body.insertAdjacentHTML('beforeend', '<button id="pedal">FRENO</button>');
let elegido = null;
function garaje() { const c = $('autos'); if (!c || c.childElementCount) return; AUTOS.forEach((a, i) => { const b = document.createElement('button'); b.setAttribute('aria-label', 'Auto ' + (i + 1)); b.setAttribute('aria-pressed', elegido === i); b.innerHTML = `<i style="width:${a.w}px;background-image:url(vd/sprite_car${i + 1}.png);background-position:${-2 * a.w}px center"></i>`; b.onclick = () => { elegido = G.auto = i; [...c.children].forEach((x, k) => x.setAttribute('aria-pressed', k === i)); }; c.appendChild(b); }); }
setInterval(garaje, 200);
/* ---- sonidos ---- */
const SON = {}; for (const n of ['intro', 'horn', 'squeal', 'damage']) { SON[n] = new Audio(`vd/sound_${n}.mp3`); SON[n].preload = 'auto'; } SON.squeal.volume = .35; SON.damage.volume = .6; SON.horn.volume = .6;
const son = n => { const s = SON[n]; try { s.currentTime = 0; s.play().catch(() => {}); } catch (e) {} }, calla = n => SON[n].pause();
/* ---- la franja, leída de la imagen (cinta bajada o archivo propio) ---- */
const cc = document.createElement('canvas'); cc.width = COLS; cc.height = 1; const cx = cc.getContext('2d', { willReadFrequently: true }), hist = []; let viva = null, activa = -9;
function franja(t) { const v = deck.v, W0 = v.videoWidth, H = v.videoHeight; if (!W0) return; const W = W0 > H * 1.6 ? H * 4 / 3 : W0, a = (W0 - W) / 2; cx.drawImage(v, a + W * X0, H * .905, W * (X1 - X0), H * .035, 0, 0, COLS, 1); let d; try { d = cx.getImageData(0, 0, COLS, 1).data; } catch (e) { return; }
  const o = new Uint8Array(COLS); for (let i = 0; i < COLS; i++) o[i] = d[i * 4 + 1]; hist.push([t, o]); while (hist.length && t - hist[0][0] > .27) hist.shift(); const z = []; let f = 0; for (let i = 0; i < COLS; i++) { let mx = 0, mn = 255; for (const h of hist) { mx = Math.max(mx, h[1][i]); mn = Math.min(mn, h[1][i]); } if (mx > 105) { if (mn < 45) f++; if (z.length && z[z.length - 1] === i) z[z.length - 1]++; else z.push(i, i + 1); } } if (f > 1) activa = t; viva = z; }
/* ---- la misma franja, de la tabla ya medida ---- */
function deTabla(t) { const T = TABLAS_VD[deck.tape.id]; if (!T || t < T.ini || t >= T.fin) return null; if (!T.k) { let s = Math.round(T.ini * 10); T.k = T.d.map(r => [s += r[0], r.slice(1)]); } const s = t * 10; let a = 0, b = T.k.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (T.k[m][0] <= s) a = m; else b = m - 1; } return T.k[a][1]; }
function zonas(t) { const T = TABLAS_VD[deck.tape.id]; if (T) return deTabla(t); return deck.full && t - activa < 12 && t > activa - 1 ? viva : null; }
const dura = () => { const T = TABLAS_VD[deck.tape.id]; return T ? T.fin - T.ini : deck.dur() * .73; };
/* ---- reglas ---- */
function nuevo() { Object.assign(G, { x: .5, v: 0, pts: 0, golpe: 0, choca: 0, fin: false, dentro: 0, total: 0, zona: null, mira: null, buena: 0 }); hist.length = 0; viva = null; activa = -9; }
function acaba() { if (G.fin || !G.total) return; G.fin = true; const p = G.pts > 98.5 ? 100 : Math.floor(G.pts), r = (RANGO[deck.tape.id] || [])[Math.min(4, Math.floor(p / 20))]; G.pts = p; G.final = p + ' puntos' + (r ? ': ' + r : ''); G.finT = performance.now(); calla('squeal'); }
let lt = performance.now();
function paso() { const n = performance.now(), dt = Math.min(.1, (n - lt) / 1000); lt = n; if (!deck.mode || !deck.playing()) { calla('squeal'); return; } const t = deck.now(); G.t = t;
  const k = G.kx; if (k) G.mira = null; let a = k * 5.2; if (G.mira !== null) a = Math.max(-5.2, Math.min(5.2, (G.mira - G.x) * 26 - G.v * 5)); else if (!k) a = -G.v * 9; const lim = G.freno ? .12 : .62; G.v = Math.max(-lim, Math.min(lim, G.v + a * dt)); G.x += G.v * dt; if (G.x < .05) { G.x = .05; G.v = 0; } if (G.x > .95) { G.x = .95; G.v = 0; }
  const z = G.zona = zonas(t); if (!z) { const T = TABLAS_VD[deck.tape.id]; if (T && t >= T.fin && G.total > 5) acaba(); G.choca = 0; G.alto = false; return; }
  const c = Math.max(0, Math.min(COLS - .01, (G.x - X0) / (X1 - X0) * COLS)); let fuera = false, ancho = 0; for (let i = 0; i < z.length; i += 2) { ancho += z[i + 1] - z[i]; if (c + 4 >= z[i] && c - 4 < z[i + 1]) fuera = true;   /* cuenta el ancho del auto, no solo su centro */ }
  G.alto = ancho >= 57; const bien = G.alto ? !!G.freno : !fuera && !G.freno && n - G.golpe > 1200; G.total += dt; if (bien) { G.dentro += dt; G.pts = Math.min(100, G.pts + 100 * dt / dura()); }
  G.fuera = fuera && !G.alto; if (fuera && !(G.alto && G.freno)) { G.choca += dt; if (G.choca > (G.alto ? 1.2 : .25) && n - G.golpe > 1700) { G.golpe = n; son('damage'); } } else G.choca = 0;
  G.lado = 0; if (G.fuera) { let m = 99; for (let i = 0; i < COLS; i++) { let w = false; for (let j = 0; j < z.length; j += 2) if (i >= z[j] && i < z[j + 1]) w = true; if (!w && Math.abs(i - c) < m) { m = Math.abs(i - c); G.lado = Math.sign(i - c); } } } }
function dibuja(g, w, h) { paso(); g.clearRect(0, 0, w, h); if (!deck.mode) return; const n = performance.now(), s = h * .0052; g.imageSmoothingEnabled = false;
  if (!G.ver) { const y = h * .885; g.fillStyle = '#17181c'; g.fillRect(0, y, w, h - y); g.fillStyle = '#2b2d34'; g.fillRect(0, y, w, h * .012); g.fillStyle = '#b3202a'; g.fillRect(0, h * .972, w, h * .008); }
  const A = AUTOS[G.auto], f = Math.max(0, Math.min(4, 2 + Math.round(G.v * 4.2))), bw = 50 * s, bh = bw * A.h / A.w, tem = n - G.golpe < 500 ? (Math.random() - .5) * h * .012 : 0, cxp = G.x * w + tem, by = h * .975 + tem;
  if (A.im.complete && A.im.width) { g.fillStyle = 'rgba(0,0,0,.4)'; g.beginPath(); g.ellipse(cxp, by, bw * .5, bh * .1, 0, 0, 7); g.fill(); g.drawImage(A.im, f * A.w, 0, A.w, A.h, cxp - bw / 2, by - bh, bw, bh); }
  if (G.alto && deck.playing() && (G.freno || n % 500 < 330)) g.drawImage(FRE, w / 2 - 30 * s, h * .3, 60 * s, 44 * s);
  if (G.lado && n % 300 < 210) { g.save(); g.translate(cxp + G.lado * bw * .85, by - bh * .5); g.scale(G.lado, 1); g.drawImage(FLE, -21 * s * .7, -17 * s * .7, 21 * s * 1.4, 17 * s * 1.4); g.restore(); }
  /* marcador mecánico de tres ruedas */
  const dw = 18 * s * .95, dh = 23 * s * .95, px = w - dw * 3 - w * .03, py = h * .035; g.fillStyle = '#3a3c44'; g.fillRect(px - 6 * s, py - 5 * s, dw * 3 + 12 * s, dh + 10 * s); g.fillStyle = '#000'; g.fillRect(px - 2 * s, py - 2 * s, dw * 3 + 4 * s, dh + 4 * s);
  const p = G.pts, e = Math.floor(p), r = p - e > .8 ? (p - e - .8) / .2 : 0, D = [Math.floor(e / 100), Math.floor(e / 10) % 10, e % 10]; for (let i = 0; i < 3; i++) { const roll = i === 2 ? r : (i === 1 && D[2] === 9) || (i === 0 && D[2] === 9 && D[1] === 9) ? r : 0; g.save(); g.beginPath(); g.rect(px + i * dw, py, dw, dh); g.clip(); g.drawImage(DIG, D[i] * 18, 0, 18, 23, px + i * dw, py - roll * dh, dw, dh); if (roll) g.drawImage(DIG, (D[i] + 1) % 10 * 18, 0, 18, 23, px + i * dw, py + (1 - roll) * dh, dw, dh); g.restore(); }
  const txt = (t, y, k) => { g.font = `${Math.round(h * k)}px Ocho,monospace`; g.textAlign = 'center'; g.fillStyle = '#000'; g.fillText(t, w / 2 + 3, y + 3); g.fillStyle = '#ffe14d'; g.fillText(t, w / 2, y); };
  if (G.fin && n - G.finT < 9000) txt(G.final, h * .2, .038); else if (!G.zona && !G.fin && deck.playing() && !G.total) txt(deck.tape.id === 'propia' || TABLAS_VD[deck.tape.id] ? 'Espera la salida' : 'Espera la franja', h * .1, .028); }
/* ---- controles ---- */
const pos = e => { const r = $('cuadro').getBoundingClientRect(); G.mira = Math.max(.05, Math.min(.95, (e.clientX - r.left) / r.width)); };
addEventListener('pointermove', e => { if (deck.mode && !e.target.closest('#menu,#barra,#pedal') && (e.pointerType !== 'touch' || e.isPrimary)) pos(e); });
$('tv').addEventListener('pointerdown', e => { if (deck.mode) pos(e); });
const frena = on => { if (on && !G.freno && deck.playing()) son('squeal'); if (!on) calla('squeal'); G.freno = on ? 1 : 0; if (on) setTimeout(() => calla('squeal'), 900); };
$('pedal').addEventListener('pointerdown', e => { e.preventDefault(); frena(1); }); for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $('pedal').addEventListener(ev, () => frena(0));
const KL = { ArrowLeft: -1, a: -1, A: -1, ArrowRight: 1, d: 1, D: 1 };
addEventListener('keydown', e => { if (!deck.mode || !$('menu').classList.contains('oculto')) return; if (KL[e.key]) { G.kx = KL[e.key]; e.preventDefault(); } else if (e.key === 'ArrowDown' || e.key === ' ') { e.preventDefault(); if (!e.repeat) frena(1); } else if (/^h$/i.test(e.key) && !e.repeat) son('horn'); else if (/^c$/i.test(e.key)) elegido = G.auto = (G.auto + 1) % 4; else if (/^b$/i.test(e.key)) G.ver = !G.ver; });
addEventListener('keyup', e => { if (KL[e.key] === G.kx) G.kx = 0; if (e.key === 'ArrowDown' || e.key === ' ') frena(0); if (/^h$/i.test(e.key)) calla('horn'); });
addEventListener('gamepadconnected', () => { const f = () => { const p = [...navigator.getGamepads()].find(x => x); if (p) { const x = p.axes[0] || 0; if (Math.abs(x) > .15) { G.mira = null; G.kx = x; G.pad = 1; } else if (G.pad) { G.kx = 0; G.pad = 0; } const b = !!(p.buttons[1]?.pressed || p.buttons[6]?.pressed); if (b !== !!G.pf) { G.pf = b; frena(b); } } requestAnimationFrame(f); }; f(); });
window.VDR = { G, deck, deTabla, nuevo, paso };
