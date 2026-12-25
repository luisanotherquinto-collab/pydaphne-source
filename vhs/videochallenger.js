/* Video Challenger / Video Gun (Takara, Bandai, Tyco 1987).
   La pistola es la de verdad: su chip COP420 corre con la ROM «VGUN22» y decide puntos, sonidos y luces.
   Lo que la ROM espera ver, medido con la ROM misma (1 campo = 1/60 s):
     1 encendido + 1 a 3 apagados  -> blanco de 100
     2 encendidos + 1 o 2 apagados -> blanco de 500
     3 encendidos + 1 o 2 apagados -> te están disparando: -100
     luz fija o nada               -> no pasa nada */
'use strict';
const ROM_B64 = window.ROM_VGUN22 || (() => { try { return localStorage.getItem('vgun22'); } catch (e) { return null; } })() || '';   /* va aparte, en rom_vgun22.js */
const HZ = 225000, CF = HZ / 59.94;                 /* ciclos por segundo y por campo */
const PUL = CF * .2;                                /* un punto de la tele brilla solo un rato en cada campo */
const bin = atob(ROM_B64), rom = new Uint8Array(1024); for (let i = 0; i < bin.length; i++) rom[i] = bin.charCodeAt(i);
const seg = v => { let o = 0; for (const b of [0, 3, 1, 5, 4, 7, 2, 6]) o = o << 1 | (v >> b & 1); return o; };
const G = { trig: 0, light: 0, in: 1, d: 0, l: 0, sk: 0, dac: 0, last: 0, on: new Float64Array(49), lev: new Float32Array(49), gun: 0, x: .5, y: .5, dentro: true, fin: 0, q: [], cur: 0, pos: 0, started: false, visto: 0, tipo: '', tipoT: 0 };
let cpu = null;
const acc = () => { if (!cpu) return; const n = cpu.cyc - G.last; G.last = cpu.cyc; if (!n) return; if (G.d < 6) for (let i = 0; i < 8; i++) if (G.l >> i & 1) G.on[G.d * 8 + i] += n; if (G.sk) G.on[48] += n; };
cpu = new COP420(rom, { in: () => G.in, d: v => { acc(); G.d = v; }, l: v => { acc(); G.l = seg(v); }, g: v => { G.dac = v; }, sk: v => { if (v !== G.sk) { acc(); G.sk = v; } } });

/* ---- la fotocelda: de los cuadros del video a campos encendido/apagado ---- */
const deck = new Deck({
  title: 'Video Challenger', tapes: CINTAS.vc,
  intro: '<p>La pistola corre con su ROM original (COP420, 1987). Apunta con el ratón o el dedo y dispara a los blancos que parpadean. Si te apuntan y no disparas, pierdes puntos.</p><p><b>Teclas:</b> clic o espacio dispara · flechas mueven la mira · M enciende o apaga la mira · R reinicia la pistola · P pausa · Esc cintas.</p>',
  hasTable: t => !!(window.TABLAS && TABLAS[t.id]),
  onTape: t => { hist.length = 0; G.q.length = 0; G.fin = 0; audio(); if (deck.full && t.id !== 'propia' && !(window.TABLAS && TABLAS[t.id])) deck.say('Sin tabla para esta cinta: se leen los blancos de 500 y los disparos enemigos.', 5000); }, onSeek: () => { hist.length = 0; G.q.length = 0; G.fin = 0; }, onEnd: () => { G.fin = 1; },
  onFrame: t => frame(t), onDraw: (g, w, h) => draw(g, w, h),
  foot: (ROM_B64 ? '' : '<p style="margin-top:22px;color:#ffd84a">Falta la ROM de la pistola: abre el archivo cop420-tdx_n de vidchal.zip. <label class="boton">Abrir ROM<input type="file" class="oculto" id="fRom"></label></p>') + '<p style="margin-top:22px;color:#a9bbee">Las cintas «Jugar ya» traen una tabla con el lugar de cada blanco. En las otras la pistola mira la imagen, por eso hace falta la cinta completa. Los videos de internet guardan la mitad de los parpadeos: los blancos de 500 y los disparos enemigos se leen de la imagen; los de 100 se ven fijos y solo cuentan con tabla.</p>'
});
const eye = new Fotocelda(deck.v), hist = [], PAT = { 1: [1, 0], 2: [1, 1, 0], 3: [1, 1, 1, 0, 0] };
/* tabla: 0 = nada, 1 = blanco de 100, 2 = de 500, 3 = te disparan */
function enTabla(t) { const T = window.TABLAS && deck.tape && TABLAS[deck.tape.id]; if (!T || !G.dentro) return 0; if (!T.m) { T.m = new Map(); let k = 0; for (const r of T.d) { k += r[0]; T.m.set(k, r); } }
  const i = Math.round((t - (deck.mode === 'yt' ? T.yt || 0 : 0)) * T.hz); for (const j of [i, i - 1, i + 1]) { const r = T.m.get(j); if (r) for (let q = 1; q < r.length; q += 4) { const dx = (G.x - r[q] / 200) * 4 / 3, dy = G.y - r[q + 1] / 200, R = r[q + 2] / 200 * 1.15; if (dx * dx + dy * dy < R * R) return r[q + 3]; } } return 0; }
/* Los videos de internet guardan 30 cuadros por segundo: de cada dos campos quedó uno. Con el ritmo se sabe cuál falta:
   ritmo de 3 cuadros = blanco de 500 (2 encendidos, 1 apagado) · ritmo de 5 = disparo enemigo (3 y 2) */
function frame(t) {
  if (!G.dentro) { hist.length = 0; G.q.push(0, 0); return; }
  const r = eye.leer(G.x, G.y, .03); if (!r) { G.q.push(0, 0); return; }
  if (G.mx !== undefined && Math.hypot(G.x - G.mx, G.y - G.my) > .05) hist.length = 0; G.mx = G.x; G.my = G.y;
  const m = (r[0] + r[1]) / 2; hist.push(m); if (hist.length > 12) hist.shift();
  const mn = Math.min(...hist, ...r), mx = Math.max(...hist, ...r), th = (mn + mx) / 2;
  if (mx < 26) { G.q.push(0, 0); return; }
  if (Math.abs(r[0] - r[1]) > mx * .55) { G.q.push(r[0] > th ? 1 : 0, r[1] > th ? 1 : 0); return; }     /* entrelazado de verdad: vienen los dos campos */
  if (mx - mn < 30 || mn > mx * .45) { const e = enTabla(t); if (e === 1) G.q.push(1, 0); else G.q.push(1, 1); return; }
  const B = hist.map(v => v > th ? 1 : 0), n = B.length - 1, per = p => { if (n < p + 2) return false; for (let j = 0; j + p <= n && j < 7; j++) if (B[n - j] !== B[n - j - p]) return false; return true; };
  if (per(2)) { G.q.push(1, 1); return; }        /* destellos de explosión de pantalla completa: no son blancos */
  const two = per(3) ? B[n - 1] : per(5) ? B[n - 2] : B[n]; G.q.push(B[n], two);
}
let ph = 0, phT = 0;
/* ---- el chip avanza con el reloj del sonido; cada campo consume una lectura de la fotocelda ---- */
let need = 0;
function field() {
  if (deck.mode && deck.mode !== 'full') { const e = deck.playing() ? enTabla(deck.now()) : 0; if (e !== phT) { phT = e; ph = 0; } G.cur = !G.dentro ? 0 : e ? PAT[e][ph++ % PAT[e].length] : 1; }
  else if (G.q.length) { if (G.q.length > 10) G.q.splice(0, G.q.length - 6); if (G.started || G.q.length >= 4) { G.started = true; G.cur = G.q.shift(); need = 0; } }
  else if (++need > 6) { G.started = false; G.cur = deck.playing() ? G.cur : 0; }
}
function run(n) { for (; n > 0; n--) { if (G.pos <= 0) { G.pos += CF; field(); } G.light = G.cur && CF - G.pos < PUL ? 1 : 0; G.in = (G.trig ? 0 : 1) | (G.light ? 8 : 0); cpu.step(); G.pos--; } acc(); }
let AC = null, dc = 0, rem = 0, lastA = 0;
function audio() { if (AC) { if (AC.state === 'suspended') AC.resume(); return; } try { AC = new (window.AudioContext || window.webkitAudioContext)(); const sp = AC.createScriptProcessor(1024, 1, 1), rate = HZ / AC.sampleRate; sp.onaudioprocess = e => { const o = e.outputBuffer.getChannelData(0); lastA = performance.now(); for (let i = 0; i < o.length; i++) { rem += rate; const n = rem | 0; rem -= n; let s = 0; for (let k = 0; k < n; k++) { run(1); s += G.dac; } const v = s / (n || 1) / 15; dc += (v - dc) * .0015; o[i] = (v - dc) * .3; } }; sp.connect(AC.destination); G.sp = sp; } catch (e) { AC = null; } }
let lt = performance.now();
/* ---- marcador como el de la foto de Luis: seis dígitos y TRIG, LIGHT, AWAY, GUN, END ---- */
const SEGS = [[2, 0, 7, 1], [8.2, 1.2, 1, 6.6], [8.2, 9.2, 1, 6.6], [2, 16, 7, 1], [1.8, 9.2, 1, 6.6], [1.8, 1.2, 1, 6.6], [2, 8, 7, 1]];
function digit(g, x, y, k, lev) { for (let i = 0; i < 7; i++) { const [a, b, c, d] = SEGS[i], v = lev(i); g.fillStyle = v > .02 ? `rgba(255,${40 + 50 * v | 0},20,${.2 + .8 * Math.min(1, v)})` : 'rgba(110,22,16,.33)'; g.fillRect(x + a * k + (17 - b - d / 2) * k * .07, y + b * k, c * k, Math.max(d, 1) * k); } }
let mira = true;
function draw(g, w, h) {
  const n = performance.now(); if (n - lastA > 250) run(Math.min(HZ * .05, (n - lt) * HZ / 1000) | 0); lt = n;
  if (G.kx || G.ky) mover(G.x + G.kx * .009, G.y + G.ky * .012);
  const per = cpu.cyc - (G.pc || 0); if (per < 0) G.pc = cpu.cyc; if (per > 9000) { G.pc = cpu.cyc; for (let i = 0; i < 49; i++) { const v = Math.min(1, G.on[i] / per * (i < 8 ? 18 : i < 48 ? 9 : 1)); G.lev[i] = Math.max(v, G.lev[i] * .5); G.on[i] = 0; } }
  g.clearRect(0, 0, w, h); if (!deck.mode) return;
  const pw = w * .205, u = pw / 262, px = w - pw - w * .012, py = h * .025; g.fillStyle = '#4a3a55'; g.fillRect(px - 3 * u, py - 3 * u, pw + 6 * u, 111 * u); g.fillStyle = '#07060a'; g.fillRect(px, py, pw, 105 * u);
  [4, 3, 2, 1, 0, 5].forEach((d, i) => digit(g, px + (18 + i * 37) * u, py + 9 * u, 2.7 * u, s => G.lev[d * 8 + s]));
  const luz = G.dentro && G.cur, st = [['TRIG', G.trig], ['LIGHT', luz], ['AWAY', !G.dentro], ['GUN', G.lev[48] > .1], ['END', G.fin]]; g.textAlign = 'center'; g.font = `600 ${9.5 * u}px Verdana,sans-serif`;
  st.forEach(([t, on], i) => { const cx = px + (27 + i * 47) * u; g.beginPath(); g.arc(cx, py + 69 * u, 5.6 * u, 0, 7); g.fillStyle = on ? '#ff5a24' : (t === 'GUN' ? '#33240e' : '#262a2c'); g.fill(); g.fillStyle = '#c9c9c9'; g.fillText(t, cx, py + 90 * u); });
  if (mira && G.dentro) { const x = G.x * w, y = G.y * h, r = h * .035; g.lineWidth = Math.max(2, h * .004); for (const [c, o] of [['rgba(0,0,0,.7)', 1.5], [G.lev[48] > .1 ? '#fff' : G.trig ? '#ffd84a' : '#7CFF6B', 0]]) { g.strokeStyle = c; g.beginPath(); g.arc(x + o, y + o, r, 0, 7); g.moveTo(x - r * 1.5 + o, y + o); g.lineTo(x - r * .4 + o, y + o); g.moveTo(x + r * .4 + o, y + o); g.lineTo(x + r * 1.5 + o, y + o); g.moveTo(x + o, y - r * 1.5 + o); g.lineTo(x + o, y - r * .4 + o); g.moveTo(x + o, y + r * .4 + o); g.lineTo(x + o, y + r * 1.5 + o); g.stroke(); } }
}
const mover = (x, y) => { if (Math.hypot(x - G.x, y - G.y) > .012) G.mov = performance.now(); G.dentro = x >= 0 && y >= 0 && x <= 1 && y <= 1; G.x = Math.max(0, Math.min(1, x)); G.y = Math.max(0, Math.min(1, y)); };
let relT = 0; const gatillo = on => { if (!on) return; audio(); clearTimeout(relT); clearTimeout(G.go); G.trig = 0; const falta = Math.max(0, 230 - (performance.now() - (G.mov || 0))); G.go = setTimeout(() => { G.trig = 1; relT = setTimeout(() => G.trig = 0, 100); }, falta); };   /* la pistola real necesita ver el blanco unas 14 veces antes del tiro */
$('cuadro').classList.add('mira');
const pos = e => { const r = $('cuadro').getBoundingClientRect(); mover((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); };
addEventListener('pointermove', e => { if (deck.mode && !e.target.closest('#menu,#barra')) pos(e); });
$('tv').addEventListener('pointerdown', e => { if (!deck.mode || e.button) return; e.preventDefault(); pos(e); gatillo(1); });
document.addEventListener('mouseleave', () => { G.dentro = false; });
G.kx = G.ky = 0; const K = { ArrowLeft: ['kx', -1], ArrowRight: ['kx', 1], ArrowUp: ['ky', -1], ArrowDown: ['ky', 1] };
addEventListener('keydown', e => { if (!deck.mode || !$('menu').classList.contains('oculto')) return; if (K[e.key]) { G[K[e.key][0]] = K[e.key][1]; e.preventDefault(); } if (e.key === ' ') { e.preventDefault(); if (!e.repeat) gatillo(1); } if (/^m$/i.test(e.key)) mira = !mira; if (/^r$/i.test(e.key)) { cpu.ram.fill(0); cpu.reset(); deck.say('Pistola reiniciada'); } });
addEventListener('keyup', e => { if (K[e.key]) G[K[e.key][0]] = 0; });
window.VC = { G, cpu, run, deck, frame, hist };
if (!ROM_B64) addEventListener('change', e => { if (e.target.id !== 'fRom' || !e.target.files[0]) return; e.target.files[0].arrayBuffer().then(b => { if (b.byteLength !== 1024) { deck.say('Esa no es: la ROM mide 1024 bytes.'); return; } try { localStorage.setItem('vgun22', btoa(String.fromCharCode(...new Uint8Array(b)))); } catch (x) {} location.reload(); }); });
