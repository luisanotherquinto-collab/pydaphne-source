/* TV Teddy (YES! Entertainment, 1993), simulado.
   El oso de verdad recibía por radio lo que la cajita leía de la imagen. Aquí la página lee la barra del borde izquierdo,
   saca la voz grabada (tt_voz.js), la toca junto con la cinta y mueve la boca con ella. Foto del oso: la mandó Luis. */
'use strict';
const ANCHO = 44, ADELANTO = 8;
const T = { ac: null, gan: null, voz: null, cola: [], sig: 0, src: null, vivo: false, boca: 0, meta: 0, env: [], parp: 2, ojo: 0, lee: -1, fallo: '', volT: .8, volO: .9, ini: 0, dichas: 0 };
const deck = new Deck({
  title: 'TV Teddy', tapes: CINTAS.tt,
  intro: '<p>El oso platica con la cinta. Su voz no está en el sonido de la tele: va escondida en una barra gris del borde izquierdo de la imagen, un renglón por cada muestra de sonido.</p><p><b>Teclas:</b> P pausa · flecha izquierda y derecha, 10 segundos · Esc cintas.</p>',
  foot: '<p style="margin-top:18px">Para oír al oso hay que poder leer la imagen. Eso funciona con «Jugar en línea» (con el servidor de JUGAR_WEB.bat o el menú de GameMaker abierto) o con tu propio video, siempre que no esté recortado por la izquierda ni desentrelazado. YouTube no sirve: una página no puede leer esa imagen.</p>',
  onTape: () => { audio(); arranca(0); $('oso').classList.remove('oculto'); $('senal').classList.remove('oculto'); }, onSeek: t => arranca(t), onEnd: () => {},
  onLoad: () => acomoda(), onFrame: t => directo(t), onDraw: g => { g.clearRect(0, 0, deck.ov.width, deck.ov.height); if (deck.mode) paso(); }
});
$('extra').innerHTML = '<label><span>Tele</span><input id="vT" type="range" min="0" max="1" step=".01" value=".8" aria-label="Volumen de la tele"></label><label><span>Oso</span><input id="vO" type="range" min="0" max="1.6" step=".01" value=".9" aria-label="Volumen del oso"></label><label><input id="rec" type="checkbox" checked style="width:auto"><span>Tapar barra</span></label>';
$('vT').oninput = e => { deck.v.volume = T.volT = +e.target.value; }; $('vO').oninput = e => { T.volO = +e.target.value; if (T.gan) T.gan.gain.value = T.volO; };
$('rec').onchange = e => $('cuadro').classList.toggle('recorta', e.target.checked); $('cuadro').classList.add('recorta'); deck.v.volume = T.volT;
addEventListener('keydown', e => { const d = { ArrowLeft: -10, ArrowRight: 10 }[e.key]; if (d && deck.mode && e.target.type !== 'range') { deck.seek(Math.max(0, deck.now() + d)); e.preventDefault(); } });
function audio() { if (!T.ac) { const A = T.ac = new (window.AudioContext || window.webkitAudioContext)(), hp = A.createBiquadFilter(), lp = A.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 180; lp.type = 'lowpass'; lp.frequency.value = 5200; T.gan = A.createGain(); T.gan.gain.value = T.volO; hp.connect(lp); lp.connect(T.gan); T.gan.connect(A.destination); T.ent = hp; } if (T.ac.state !== 'running') T.ac.resume().catch(() => {}); }
/* ---- lectura: por adelantado con WebCodecs; si el archivo no se deja, cuadro por cuadro mientras se ve ---- */
function calla() { for (const n of T.sonando || []) try { n.stop(); } catch (e) {} T.sonando = []; T.cola = []; T.env = []; T.sig = 0; T.meta = 0; }
async function arranca(t) {
  calla(); T.vivo = false; T.lee = -1; const yo = T.id = (T.id || 0) + 1; if (T.src) T.src.stop();
  if (T.tape !== deck.tape || T.modo !== deck.mode || !T.voz) { T.tape = deck.tape; T.modo = deck.mode; T.src = null; T.voz = null; }
  if (deck.mode !== 'full') { T.fallo = 'Aquí no se puede leer la barra'; return; } T.fallo = '';
  try {
    await 0; if (yo !== T.id) return; if (!T.src) { const f = deck.archivo || await NetFile.abre(deck.puenteURL(deck.tape)); if (yo !== T.id) return; T.src = new BordeMP4(f, ANCHO); }
    await T.src.run(t, (g, W, H, z, pf) => { if (yo === T.id) recibe(g, W, H, z, pf); }, at => at < deck.now() + ADELANTO);
  } catch (e) { if (yo === T.id) { T.vivo = true; T.fallo = ''; console.warn('TV Teddy: lectura en vivo,', e.message || e); } }
}
const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
function directo(t) { if (!T.vivo || !deck.playing()) return; const v = deck.v, H = v.videoHeight >= 470 && v.videoHeight <= 488 ? v.videoHeight : 480; if (cv.height !== H || cv.width !== ANCHO) { cv.width = ANCHO; cv.height = H; }
  cx.drawImage(v, 0, 0, ANCHO * v.videoWidth / (v.videoWidth <= 768 ? v.videoWidth : 640), v.videoHeight, 0, 0, ANCHO, H); const d = cx.getImageData(0, 0, ANCHO, H).data, g = new Uint8Array(ANCHO * H); for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = 16 + .859 * ((d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8);
  const pf = t - (T.ult || 0) < .021 && t > T.ult; T.ult = t; recibe(g, ANCHO, H, t + .07, pf); }
/* junta cuadros seguidos con voz en una sola frase; se guarda un cuadro de silencio antes y tres después para no cortar palabras */
function recibe(g, W, H, t, pf) {
  if (!T.voz || T.voz.H !== H || T.voz.W !== W) T.voz = new VozTeddy(W, H); const r = T.voz.cuadro(g, pf); T.lee = t; if (!r) return;
  T.barra = performance.now(); T.cola.push({ t, a: r.a, voz: r.voz, rms: r.voz ? r.rms : 0, pf }); if (r.voz && !T.habla) T.dichas++; T.habla = r.voz;
}
function paso() {
  const n = deck.now(), va = deck.playing() && !deck.v.seeking && deck.v.readyState > 2, A = T.ac; if (!A) return;
  if (!va) { if (T.sonando && T.sonando.length) { const c = T.guard || []; for (const s of T.sonando) try { s.stop(); } catch (e) {} T.sonando = []; T.sig = 0; T.cola = c.filter(q => q.t > n - .03 && !T.cola.includes(q)).concat(T.cola); T.guard = []; T.env = []; } T.meta = 0; }
  else { const reloj = A.currentTime, LISTO = T.vivo ? .3 : .45; T.guard = (T.guard || []).filter(q => q.t > n - .1);
    /* se espera a tener 3 cuadros más para saber si la voz sigue */
    while (T.cola.length && T.cola[0].t < n + LISTO && (T.cola.length > 3 || T.vivo)) { const q = T.cola.shift(); T.guard.push(q); const cerca = q.voz || (T.hang || 0) > 0 || T.cola.slice(0, 2).some(p => p.voz); if (q.voz) T.hang = 3; else if (T.hang) T.hang--;
      if (!cerca || q.t < n - .05) { T.sig = 0; continue; } const L = q.a.length, dur = L / TT_FS; let cu = reloj + (q.t - n); if (T.sig && Math.abs(T.sig - cu) < .045) cu = T.sig; if (cu < reloj) cu = reloj + .005;
      const b = A.createBuffer(1, L, TT_FS); b.copyToChannel(q.a, 0); const s = A.createBufferSource(); s.buffer = b; s.connect(T.ent); s.start(cu); (T.sonando = T.sonando || []).push(s); s.onended = () => { const i = T.sonando.indexOf(s); if (i >= 0) T.sonando.splice(i, 1); }; T.sig = cu + dur; T.env.push([cu, q.rms]); } }
  const c = A.currentTime; while (T.env.length && T.env[0][0] <= c) { T.meta = Math.min(1, Math.max(0, (T.env[0][1] - 6) / 34)); T.calm = c; T.env.shift(); } if (c - (T.calm || 0) > .09) T.meta = 0;
  const s = $('senal'), ok = performance.now() - (T.barra || -1e9) < 4000 || T.lee > n + 1 && T.voz && T.voz.x >= 0;
  const tx = T.fallo || (!ok ? (T.lee < 0 ? 'Trayendo la cinta…' : 'Buscando la barra del oso…') : T.meta > 0 ? 'Teddy habla' : T.voz && T.voz.prog ? 'Señal del oso (copia con medio sonido)' : 'Señal del oso'); if (s.textContent !== tx) s.textContent = tx;
  oso();
}
/* ---- el oso ---- */
const foto = new Image(); foto.onload = acomoda; foto.src = 'tt/teddy.webp'; const FW = 409, FH = 447;
function acomoda() { const c = $('oso'), W = innerWidth, H = innerHeight, a = W / H; let w; if (a >= 1.5) w = Math.max(W * .2, Math.min(W * .42, (W - H * 4 / 3) * 1.12)); else if (a <= 1) w = Math.min(W * .8, (H - W * .75 - 110) * FW / FH); else w = W * .3; w = Math.max(120, w); c.style.width = w + 'px'; c.style.height = w * (FH + 14) / FW + 'px'; c.style.bottom = a <= 1 ? '104px' : '6px'; c.style.right = a <= 1 ? (W - w) / 2 + 'px' : '0'; const d = Math.min(2, devicePixelRatio || 1); c.width = Math.round(w * d); c.height = Math.round(w * d * (FH + 14) / FW); }
addEventListener('resize', acomoda);
function oso() {
  const c = $('oso'), g = c.getContext('2d'), k = c.width / FW, n = performance.now() / 1000, dt = Math.min(.1, n - (T.lt || n)); T.lt = n; if (!foto.complete || !foto.naturalWidth) return;
  T.boca += (T.meta - T.boca) * Math.min(1, dt * 26); T.parp -= dt * (T.meta > 0 ? 1.8 : 1); if (T.parp < 0) { T.ojo = 1; T.parp = 1.6 + Math.random() * 3; } if (T.ojo > 0) T.ojo = Math.max(0, T.ojo - dt / .22); const cierra = Math.sin(Math.min(1, T.ojo) * Math.PI);
  g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, FW, FH + 20); const y0 = 12 - T.boca * 1.5; g.drawImage(foto, 0, y0, FW, FH);
  const q = T.boca * 13;   /* quijada: baja y deja ver el hueco de la boca */
  if (q > .4) { const L = [[199, 232], [212, 237], [226, 238], [240, 235], [254, 233], [252, 242], [245, 251], [233, 255], [218, 252], [206, 244]], traza = dy => { g.beginPath(); L.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p[0], p[1] + y0 + dy)); g.closePath(); };
    g.save(); g.beginPath(); g.moveTo(203, 233 + y0); g.quadraticCurveTo(226, 243 + y0, 250, 233 + y0); g.quadraticCurveTo(253, 240 + y0 + q * .7, 246, 242 + y0 + q); g.lineTo(208, 242 + y0 + q); g.quadraticCurveTo(201, 240 + y0 + q * .7, 203, 233 + y0); g.closePath(); g.fillStyle = '#3a1216'; g.fill(); g.restore();
    g.save(); traza(q); g.clip(); g.drawImage(foto, 0, y0 + q, FW, FH); g.restore(); }
  if (cierra > .05) for (const [x, y, rx, ry, sx, sy] of [[205.5, 145, 16, 20, 205, 100], [278, 146, 13.5, 20, 262, 100]]) { g.save(); g.beginPath(); g.ellipse(x, y + y0, rx, ry, 0, 0, 7); g.clip(); const h = ry * 2 * cierra; g.drawImage(foto, sx - rx, sy - ry, rx * 2, ry * 2, x - rx, y + y0 - ry, rx * 2, h); g.fillStyle = 'rgba(60,40,20,.55)'; g.fillRect(x - rx, y + y0 - ry + h - 1.5, rx * 2, 1.5); g.restore(); }
}
