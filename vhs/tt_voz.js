/* Voz de TV Teddy (YES! Entertainment, 1993).
   En el borde izquierdo de la imagen hay una barra: cada renglón trae UNA muestra de sonido y su brillo es el nivel
   (gris = silencio, blanco = máximo, negro = mínimo). Son 467 renglones por cuadro (233 + 234) = 14 000 muestras por segundo.
   No es la franja de ActiMates: allá cada renglón es un bit y la voz se sintetiza; aquí es la grabación tal cual.
   Medido en cintas de archive.org; método publicado antes por 9954tony y titan91 (ruxpin-decode, proyecto vhs-decode). */
'use strict';
const TT_FS = 13996, TT_N = 467;
class VozTeddy {
  constructor(W, H) { this.W = W; this.H = H || 480; this.reset(true); }
  reset(todo) { this.x = -1; this.vote = new Float32Array(this.W); this.nv = 0; this.mid = 105; this.seen = 0; this.piso = 2;
    if (todo || !this.cal) this.cal = { odd: 1, s: 2, n: 0, c: new Float64Array(26), d1: 0, d2: 0 }; this.prev = null; }
  /* g: grises W x H del borde izquierdo. Devuelve {voz, rms, a} ; a = muestras -1..1 en orden, o null si no hay barra */
  cuadro(g, porCampo) {
    const W = this.W, H = this.H, y0 = 20, y1 = H - 44; let sx = -1, sc = 0;
    for (let x = 0; x + 8 <= W; x++) { let V = 0, D = 0, n = 0, m = 0, q = 0; const c = x + 4;
      for (let y = y0; y < y1; y += 3) { const o = y * W; V += Math.abs(g[o + c] - g[o - 2 * W + c]); D += Math.abs(g[o + x] - g[o + x + 7]); m += g[o + c]; q += g[o + c] * g[o + c]; n++; }
      V /= n; D /= n; m /= n; const sd = Math.sqrt(Math.max(0, q / n - m * m)); let v = 0;
      if (V > 7 && D < .45 * V) v = 3 * (1 - D / V); else if (V < 5 && sd < 10 && D < 9 && m > 55 && m < 215) v = .6 * (1 - D / 12);
      if (v > 0) this.vote[x] += v; if (v > sc) { sc = v; sx = x; } }
    this.nv++; if (this.nv % 60 === 0) for (let x = 0; x < W; x++) this.vote[x] *= .93;
    let b = -1, bv = 0; for (let x = 0; x < W; x++) if (this.vote[x] > bv) { bv = this.vote[x]; b = x; }
    if (bv > 4) this.x = b; else if (this.x < 0) return null;
    if (sc > 0 && Math.abs(sx - this.x) < 7) this.seen = this.nv; else if (this.nv - this.seen > 900) { this.reset(); return null; }
    const r = new Float32Array(H), X = this.x + 1; for (let y = 0; y < H; y++) { const o = y * W + X; r[y] = (g[o] + g[o + 1] + g[o + 2] + g[o + 3] + g[o + 4] + g[o + 5]) / 6; }
    let d1 = 0, d2 = 0, m = 0, n = 0; for (let y = y0; y < y1; y++) { d1 += Math.abs(r[y] - r[y + 1]); d2 += Math.abs(r[y] - r[y + 2]); m += r[y]; n++; } d1 /= n; d2 /= n; m /= n;
    let e = 0; for (let y = y0; y < y1; y++) e += (r[y] - m) ** 2; const rms = Math.sqrt(e / n), k = this.cal;
    const barra = sc > 0 && Math.abs(sx - this.x) < 7;
    if (rms < 3.5 && m > 55 && m < 215) this.mid += (m - this.mid) * .2;
    if (rms > 10 && barra) { k.d1 = k.d1 * .97 + d1; k.d2 = k.d2 * .97 + d2; }
    this.prog = k.d2 > 40 && k.d1 < .62 * k.d2;   /* copia desentrelazada: se perdió uno de los dos campos */
    if (rms > 10 && barra && !porCampo && !this.prog) this.calibra(r);
    const s = k.s, a = [], z = v => Math.max(-1, Math.min(1, (v - this.mid) / 110));
    if (porCampo) { for (let y = s; y < s + TT_N; y += 2) a.push(z(r[Math.min(H - 1, y)])); }
    else if (this.prog) { const h = []; for (let y = s; y < s + TT_N; y += 2) h.push(z((r[y] + r[y + 1]) / 2)); this.rellena(h, a); }
    else for (const p of [k.odd, 1 - k.odd]) for (let y = s + ((s & 1) === p ? 0 : 1); y < s + TT_N; y += 2) a.push(z(r[Math.min(H - 1, y)]));
    this.prev = r; if (rms < this.piso) this.piso += (rms - this.piso) * .3; else this.piso = Math.min(4, this.piso * 1.002);
    return { voz: rms > Math.max(2.4, this.piso * 1.9) && (barra || rms > 9), rms, a: Float32Array.from(a) };
  }
  /* qué campo va primero y en qué renglón empieza: se elige la unión más suave entre campos */
  calibra(r) { const k = this.cal, q = this.prev; if (!q) return; const H = this.H, v = (R, y) => R[Math.min(H - 1, y)];
    for (let odd = 0; odd < 2; odd++) for (let s = 0; s < 13; s++) { const e = s + TT_N - 1, st = p => s + ((s & 1) === p ? 0 : 1), en = p => e - ((e & 1) === p ? 0 : 1), a = odd, b = 1 - odd;
      const u = Math.abs(2 * v(r, en(a)) - v(r, en(a) - 2) - v(r, st(b))) + Math.abs(2 * v(q, en(b)) - v(q, en(b) - 2) - v(r, st(a))); k.c[odd * 13 + s] = k.c[odd * 13 + s] * .995 + Math.min(120, u); }
    k.n++; if (k.n >= 30 && k.n % 15 === 0) { let b = 0; for (let i = 1; i < 26; i++) if (k.c[i] < k.c[b]) b = i; const act = k.odd * 13 + k.s; if (k.c[b] < k.c[act] * .96) { k.odd = b / 13 | 0; k.s = b % 13; } } }
  /* con un solo campo falta la mitad del sonido: se alarga repitiendo el último periodo de la voz (se entiende, suena áspero) */
  rellena(h, a) { const n = h.length; let L = 60, bc = -1; for (let l = 24; l < 116; l++) { let c = 0, p = 1e-6, q = 1e-6; for (let i = n - 100; i < n; i++) { c += h[i] * h[i - l]; p += h[i] ** 2; q += h[i - l] ** 2; } c /= Math.sqrt(p * q); if (c > bc) { bc = c; L = l; } }
    for (const x of h) a.push(x); while (a.length < TT_N) a.push(a[a.length - L]); }
}
if (typeof module !== 'undefined') module.exports = { VozTeddy, TT_FS, TT_N };
