"""Puente de Archive.org para las consolas VHS: /ia/<elemento>/<archivo.mp4|m4v|mpg|mpeg>, con saltos (Range).

Archive no deja que una página lea la imagen de sus videos; pasando por aquí la cinta queda en la misma dirección
que el receptor y se puede leer la franja (ActiMates, TV Teddy, pistolas) sin bajarla entera. No guarda nada.
Si existe cintas/<archivo> junto a la aplicación, usa esa copia."""
import os, re, urllib.error, urllib.parse, urllib.request

RUTA = re.compile(r'/ia/([\w.-]+)/([^\\]+\.(?:mp4|m4v|mpg|mpeg))', re.I)
NODO = {}                                   # dirección final de cada archivo, para no repetir la redirección

def _texto(h, cod, t):
    b = t.encode('utf8'); h.send_response(cod); h.send_header('Content-Type', 'text/plain; charset=utf-8'); h.send_header('Content-Length', str(len(b)))
    h.send_header('Cache-Control', 'no-store'); h.end_headers()
    if h.command != 'HEAD': h.wfile.write(b)

def _copia(h, f, falta):
    try:
        while falta is None or falta > 0:
            d = f.read(65536 if falta is None else min(262144, falta))
            if not d: break
            h.wfile.write(d)
            if falta is not None: falta -= len(d)
    except OSError: h.close_connection = True    # el navegador cortó (salto en la cinta)

def atiende(h, cintas):
    """h = BaseHTTPRequestHandler con una petición a /ia/...; cintas = carpeta con copias propias"""
    r = urllib.parse.unquote(urllib.parse.urlparse(h.path).path)
    if r == '/ia/ok': return _texto(h, 200, 'actimates')
    m = RUTA.fullmatch(r)
    if not m or '..' in m[2].split('/'): return _texto(h, 404, 'no existe')
    tipo = 'video/mpeg' if m[2].lower().endswith('g') else 'video/mp4'; rng = h.headers.get('Range')
    p = os.path.join(cintas, os.path.basename(m[2]))
    if os.path.isfile(p):
        n = os.path.getsize(p); a, b, q = 0, n - 1, re.fullmatch(r'bytes=(\d+)-(\d*)', rng or '')
        if q: a, b = int(q[1]), min(int(q[2]), n - 1) if q[2] else n - 1
        if a > b: return _texto(h, 416, 'fuera del archivo')
        h.send_response(206 if q else 200); h.send_header('Content-Type', tipo); h.send_header('Accept-Ranges', 'bytes'); h.send_header('Content-Length', str(b - a + 1))
        if q: h.send_header('Content-Range', 'bytes %d-%d/%d' % (a, b, n))
        h.end_headers()
        if h.command != 'HEAD':
            with open(p, 'rb') as f: f.seek(a); _copia(h, f, b - a + 1)
        return
    base = 'https://archive.org/download/%s/%s' % (m[1], urllib.parse.quote(m[2]))
    for k in range(3):
        cab = {'User-Agent': 'PyDaphne'}
        if rng: cab['Range'] = rng
        try:
            f = urllib.request.urlopen(urllib.request.Request(NODO.get(base, base), headers=cab, method=h.command), timeout=30); NODO[base] = f.geturl(); break
        except urllib.error.HTTPError as e:
            viejo = NODO.pop(base, None)
            if (e.code in (404, 416) and not viejo) or k == 2: return _texto(h, e.code, 'Archive respondió %d' % e.code)
        except OSError:
            NODO.pop(base, None)
            if k == 2: return _texto(h, 502, 'No se pudo leer Archive.org')
    with f:
        h.send_response(f.status); h.send_header('Content-Type', tipo); h.send_header('Accept-Ranges', 'bytes')
        for c in ('Content-Length', 'Content-Range'):
            if f.headers.get(c): h.send_header(c, f.headers[c])
        h.end_headers()
        if h.command != 'HEAD': _copia(h, f, None)
