/* Videocasetera común de las consolas VHS del receptor.
   Tres maneras de poner una cinta:
     'yt'   YouTube            -> la página no puede ver la imagen ni oír los códigos: solo sirve con una tabla ya medida.
     'ia'   archive.org directo -> igual que YouTube (Archive no da permiso de lectura al transmitir).
     'full' archivo propio, o cinta bajada entera de archive.org -> se leen los cuadros y el sonido de verdad. */
'use strict';
const $ = id => document.getElementById(id);
const FIELD = 1 / 59.94;
class Deck {
  constructor(o) {
    this.o = o; this.mode = null; this.tape = null; this.t0 = 0; this.aspect = 4 / 3;
    document.body.insertAdjacentHTML('beforeend', `<div id="tv"><div id="cuadro"><video id="v" playsinline></video><div id="yt" class="oculto"></div><canvas id="ov"></canvas></div></div>
<div id="barra" class="off"><button id="bPlay" aria-label="Reproducir o pausar">Pausa</button><input id="bPos" type="range" min="0" max="1000" value="0" aria-label="Posición de la cinta"><span id="reloj">0:00</span><span id="extra"></span><button id="bFull">Pantalla completa</button><button id="bMenu">Cintas</button></div>
<div id="aviso" role="status"></div><div id="prog"><div id="progT">Bajando la cinta…</div><progress id="progB" max="1"></progress><button id="progX">Cancelar</button></div><div id="menu"></div>`);
    this.v = $('v'); this.ov = $('ov'); this.g = this.ov.getContext('2d');
    $('bPlay').onclick = () => this.toggle(); $('bMenu').onclick = () => this.menu(true);
    $('bFull').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => this.say('Este navegador no permite pantalla completa aquí.'));
    $('bPos').oninput = e => { this.drag = true; this.seek(e.target.value / 1000 * this.dur()); }; $('bPos').onchange = () => { this.drag = false; };
    this.v.onended = () => o.onEnd && o.onEnd(); this.v.onerror = () => { if (this.mode) this.say(this.mode === 'ia' || this.red ? 'archive.org no entregó el video. Prueba otra vez, o usa otra forma de verlo.' : 'Este navegador no puede abrir ese video.', 7000); };
    this.v.addEventListener('loadedmetadata', () => { this.o.onLoad && this.o.onLoad(this); });
    addEventListener('resize', () => this.fit()); let hide; const wake = () => { $('barra').classList.remove('off'); clearTimeout(hide); hide = setTimeout(() => { if (this.playing()) $('barra').classList.add('off'); }, 2600); };
    addEventListener('pointermove', wake); addEventListener('pointerdown', wake); addEventListener('keydown', wake);
    addEventListener('keydown', e => { if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && e.target.type !== 'range') return; if (e.key === 'p' || e.key === 'P') this.toggle(); if (e.key === 'Escape') this.menu(true); });
    setInterval(() => this.tick(), 250); this.fit(); this.menu(true); if (/^http/.test(location.protocol)) fetch('/ia/ok', { cache: 'no-store' }).then(r => r.ok ? r.text() : '').then(x => { if (x.trim() === 'actimates') { Deck.puente = true; if (!$('menu').classList.contains('oculto')) this.draw(); } }).catch(() => {}); setTimeout(() => this.pump(), 0);
    addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) this.file(f); });
  }
  get full() { return this.mode === 'full'; }
  fit() { const W = innerWidth, H = innerHeight, a = this.aspect; let w = W, h = W / a; if (h > H) { h = H; w = H * a; } const c = $('cuadro'); c.style.width = w + 'px'; c.style.height = h + 'px'; const d = Math.min(2, devicePixelRatio || 1); this.ov.width = Math.round(w * d); this.ov.height = Math.round(h * d); }
  say(t, ms = 4000) { const a = $('aviso'); a.textContent = t; a.style.display = 'block'; clearTimeout(this.sT); this.sT = setTimeout(() => a.style.display = 'none', ms); }
  dur() { return this.mode === 'yt' ? (this.yp && this.yp.getDuration ? this.yp.getDuration() || 1 : 1) : (this.v.duration || 1); }
  now() { if (this.mode === 'yt') { if (!this.yp || !this.yp.getCurrentTime) return 0; const t = this.yp.getCurrentTime(), n = performance.now(); if (t !== this.yL) { this.yL = t; this.yN = n; } return t + (this.playing() ? Math.min(.6, (n - this.yN) / 1000) : 0); } return this.v.currentTime; }
  playing() { return this.mode === 'yt' ? !!(this.yp && this.yp.getPlayerState && this.yp.getPlayerState() === 1) : !!(this.mode && !this.v.paused && !this.v.ended); }
  play() { if (this.mode === 'yt') this.yp && this.yp.playVideo && this.yp.playVideo(); else if (this.mode) this.v.play().catch(() => { $('barra').classList.remove('off'); this.say('Pulsa Reproducir para empezar.'); }); }
  pause() { if (this.mode === 'yt') this.yp && this.yp.pauseVideo && this.yp.pauseVideo(); else this.v.pause(); }
  toggle() { this.playing() ? this.pause() : this.play(); }
  seek(t) { if (this.mode === 'yt') this.yp && this.yp.seekTo(t, true); else this.v.currentTime = t; this.o.onSeek && this.o.onSeek(t); }
  tick() { const t = this.now(), d = this.dur(), f = x => Math.floor(x / 60) + ':' + String(Math.floor(x % 60)).padStart(2, '0'); $('reloj').textContent = f(t) + ' / ' + f(d); if (!this.drag) $('bPos').value = t / d * 1000; $('bPlay').textContent = this.playing() ? 'Pausa' : 'Reproducir'; if (this.mode && !this.playing()) $('barra').classList.remove('off'); }
  /* cuadros nuevos del video: onFrame(tiempo) una vez por cuadro (requestVideoFrameCallback) */
  pump() { const v = this.v; if (v.requestVideoFrameCallback) { const cb = (n, m) => { if (this.mode === 'full' && this.o.onFrame) this.o.onFrame(m.mediaTime); v.requestVideoFrameCallback(cb); }; v.requestVideoFrameCallback(cb); }
    else { let l = -1; const f = () => { if (this.mode === 'full' && v.currentTime !== l) { l = v.currentTime; this.o.onFrame && this.o.onFrame(l); } requestAnimationFrame(f); }; f(); }
    const d = () => { this.o.onDraw && this.o.onDraw(this.g, this.ov.width, this.ov.height); requestAnimationFrame(d); }; d(); }
  begin(mode, tape) { this.red = false; this.archivo = null; this.mode = mode; this.tape = tape; $('menu').classList.add('oculto'); $('prog').style.display = 'none'; this.o.onTape && this.o.onTape(tape, mode); }
  stop() { this.v.pause(); this.v.removeAttribute('src'); this.v.load(); if (this.url) { URL.revokeObjectURL(this.url); this.url = null; } if (this.yp) { try { this.yp.destroy(); } catch (e) {} this.yp = null; } $('yt').innerHTML = ''; $('yt').classList.add('oculto'); $('v').classList.remove('oculto'); this.mode = null; }
  menu(on) { if (on) { this.pause(); this.draw(); } $('menu').classList.toggle('oculto', !on); }
  blob(b, tape) { this.stop(); this.url = URL.createObjectURL(b); this.begin('full', tape); this.archivo = b; this.v.src = this.url; this.play(); }
  file(f) { const n = f.name.toLowerCase().replace(/[^a-z0-9]/g, ''); const t = this.o.tapes.find(t => t.ia && n.includes(t.ia[1].toLowerCase().replace(/\.mp4$/, '').replace(/[^a-z0-9]/g, '').slice(0, 26))) || { id: 'propia', t: f.name }; this.blob(f, t); }
  iaURL(t, how) { return 'https://archive.org/' + how + '/' + t.ia[0] + '/' + encodeURIComponent(t.ia[1]); }
  /* con el servidor local (JUGAR_WEB.bat o el menú de GameMaker abierto) la cinta pasa por /ia/: se transmite Y se puede leer, sin bajarla entera */
  linea(t) { this.stop(); this.begin('full', t); this.red = true; this.v.src = this.puenteURL(t); this.play(); }
  puenteURL(t) { return '/ia/' + t.ia[0] + '/' + encodeURIComponent(t.ia[1]); }
  direct(t) { this.stop(); this.begin('ia', t); this.v.src = this.iaURL(t, 'download'); this.play(); }
  youtube(t) { if (location.protocol === 'file:') { this.say('YouTube no funciona al abrir la página como archivo. Entra por el receptor.', 6000); return; } this.stop(); $('v').classList.add('oculto'); $('yt').classList.remove('oculto'); this.begin('yt', t); this.aspect = 4 / 3; this.fit();
    const go = () => { $('yt').innerHTML = '<div id="ytp"></div>'; this.yp = new YT.Player('ytp', { videoId: t.yt, width: '100%', height: '100%', playerVars: { autoplay: 1, controls: 0, rel: 0, playsinline: 1, disablekb: 1 }, events: { onReady: e => { e.target.playVideo(); this.o.onLoad && this.o.onLoad(this); }, onStateChange: e => { if (e.data === 0 && this.o.onEnd) this.o.onEnd(); }, onError: () => this.say('YouTube no deja ver este video aquí.', 6000) } }); };
    if (window.YT && YT.Player) go(); else { window.onYouTubeIframeAPIReady = go; const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.onerror = () => this.say('No se pudo cargar YouTube.'); document.head.appendChild(s); } }
  /* ---- bajar la cinta entera de Archive y guardarla en este navegador ---- */
  async dir() { try { return await (await navigator.storage.getDirectory()).getDirectoryHandle('cintasvhs', { create: true }); } catch (e) { return null; } }
  key(t) { return t.ia[0].replace(/[^\w.-]/g, '_') + '.mp4'; }
  async saved(t) { const d = await this.dir(); if (!d || !t.ia) return null; try { const f = await (await d.getFileHandle(this.key(t))).getFile(); return f.size > 1e6 ? f : null; } catch (e) { return null; } }
  async erase(t) { const d = await this.dir(); if (d) try { await d.removeEntry(this.key(t)); } catch (e) {} this.draw(); }
  async download(t) {
    const old = await this.saved(t); if (old) { this.blob(old, t); return; }
    const ac = new AbortController(); let off = false; $('prog').style.display = 'block'; $('progX').onclick = () => { off = true; ac.abort(); $('prog').style.display = 'none'; };
    for (let k = 1; k <= 6 && !off; k++) {
      try {
        $('progT').textContent = (k > 1 ? 'Se cortó; intento ' + k + ' de 6. ' : '') + 'Bajando ' + t.t + '…'; $('progB').removeAttribute('value');
        const r = await fetch(this.iaURL(t, 'cors'), { signal: ac.signal }); if (!r.ok) throw new Error('HTTP ' + r.status);
        const len = +r.headers.get('content-length') || t.ia[2] * 1e6, rd = r.body.getReader(), parts = []; let n = 0; const t0 = performance.now();
        for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; $('progB').value = n / len; const s = (performance.now() - t0) / 1000, left = Math.round((len - n) / (n / s) / 60); $('progT').textContent = (k > 1 ? 'Intento ' + k + ' de 6. ' : '') + `Bajando ${t.t}: ${(n / 1e6).toFixed(0)} de ${(len / 1e6).toFixed(0)} MB` + (s > 5 ? (left > 0 ? `, faltan unos ${left} min` : ', falta menos de 1 min') : ''); }
        if (n < len * .999) throw new Error('incompleta');
        const b = new Blob(parts, { type: 'video/mp4' }); $('prog').style.display = 'none';
        const d = await this.dir(); if (d) try { const w = await (await d.getFileHandle(this.key(t), { create: true })).createWritable(); await w.write(b); await w.close(); } catch (e) { this.say('No cupo guardarla: tendrás que bajarla otra vez la próxima.'); }
        this.blob(b, t); return;
      } catch (e) { if (off) return; await new Promise(r => setTimeout(r, 2000)); }
    }
    $('prog').style.display = 'none'; if (!off) this.say('archive.org cortó la descarga 6 veces. Baja el MP4 desde su página y ábrelo con «Abrir mi video».', 9000);
  }
  async draw() {
    const m = $('menu'), o = this.o; m.innerHTML = `<h1>${o.title}</h1>${o.intro}<div class="cinta"><b>Tengo el video en mi equipo</b><label class="boton">Abrir mi video<input type="file" accept="video/*,.mp4,.m4v,.mkv,.webm" class="oculto" id="fI"></label>${this.mode ? '<button class="b3" id="volver">Volver a la cinta</button>' : ''}</div>`;
    $('fI').onchange = e => e.target.files[0] && this.file(e.target.files[0]); if (this.mode) $('volver').onclick = () => { this.menu(false); this.play(); };
    let g = null; for (const t of o.tapes) {
      if (t.g && t.g !== g) { g = t.g; const h = document.createElement('div'); h.className = 'grupo'; h.textContent = g; m.appendChild(h); }
      const d = document.createElement('div'); d.className = 'cinta'; const b = document.createElement('b'); b.textContent = t.t; d.appendChild(b);
      const add = (txt, cls, fn) => { const x = document.createElement('button'); x.textContent = txt; x.className = cls; x.onclick = fn; d.appendChild(x); return x; };
      const tab = o.hasTable && o.hasTable(t), any = o.streamOK;
      if (t.ia && (tab || any)) add(tab ? 'Jugar ya (Archive)' : 'Ver directo (Archive)', tab ? '' : 'b2', () => this.direct(t));
      if (t.yt && (tab && t.ytOK || any)) add(tab && t.ytOK ? 'Jugar ya (YouTube)' : 'Ver en YouTube', tab && t.ytOK ? '' : 'b2', () => this.youtube(t));
      if (t.ia && Deck.puente && !o.sinLinea) add(tab ? 'Leer la cinta en línea' : 'Jugar en línea', tab ? 'b2' : '', () => this.linea(t));
      if (t.ia && !(t.ia[2] > 900)) { const x = add(`Bajar y jugar, ${t.ia[2]} MB`, tab || Deck.puente ? 'b2' : '', () => this.download(t)); this.saved(t).then(f => { if (f) { x.textContent = 'Jugar (ya guardada)'; x.className = ''; const e = document.createElement('button'); e.textContent = 'Borrar'; e.className = 'b3'; e.onclick = () => this.erase(t); x.after(e); } }); }
      if (t.ia && t.ia[2] > 900 && !Deck.puente && !tab) { const s = document.createElement('span'); s.textContent = 'necesita el servidor local (JUGAR_WEB.bat)'; s.style.color = '#a9bbee'; d.appendChild(s); }
      if (!t.ia && !tab && !any) { const s = document.createElement('span'); s.textContent = 'solo en YouTube: baja tu copia y ábrela arriba'; s.style.color = '#a9bbee'; d.appendChild(s); }
      m.appendChild(d);
    }
    if (o.foot) m.insertAdjacentHTML('beforeend', o.foot);
  }
}
/* Lee la luz alrededor de un punto (0..1) del cuadro actual: devuelve [brillo de las líneas pares, de las impares] 0..255 */
class Fotocelda {
  constructor(v) { this.v = v; this.c = document.createElement('canvas'); this.c.width = this.c.height = 32; this.x = this.c.getContext('2d', { willReadFrequently: true }); }
  leer(px, py, r) { const v = this.v, W0 = v.videoWidth, H = v.videoHeight, W = W0 > H * 1.6 ? H * 4 / 3 : W0, X0 = (W0 - W) / 2; /* 16:9 con franjas negras: se usa el centro 4:3 */ if (!W || px < 0 || py < 0 || px > 1 || py > 1) return null;
    const w = Math.max(6, Math.round(W * r)), h = Math.min(32, Math.max(8, Math.round(H * r * 1.33)) & ~1), sx = Math.round(X0 + px * W - w / 2), sy = Math.round(py * H - h / 2) & ~1; this.x.imageSmoothingEnabled = true; this.x.fillStyle = '#000'; this.x.fillRect(0, 0, 32, 32);
    this.x.drawImage(v, sx, sy, w, h, 0, 0, 8, h); let d; try { d = this.x.getImageData(0, 0, 8, h).data; } catch (e) { return null; }
    let a = 0, b = 0; for (let y = 0; y < h; y++) { let s = 0; for (let i = 0; i < 8; i++) { const p = (y * 8 + i) * 4; s += d[p] * 77 + d[p + 1] * 150 + d[p + 2] * 29; } if (y & 1) b += s; else a += s; } const n = 8 * 256 * h / 2; return [a / n, b / n]; }
}
