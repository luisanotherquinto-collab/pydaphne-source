#!/usr/bin/env python3
"""Puente del simulador ActiMates con Archive.org.

  python servidor.py            abre el simulador en el navegador
  python servidor.py --red      también para el teléfono en la misma Wi-Fi
  python servidor.py --puerto N

Basado en vhs/fuentes/ivision/servidor.py de PyDaphne (Luis Ricardo Cuevas Villaseñor, GPL-3.0-or-later).
Pasa los videos de Archive.org (/ia/<elemento>/<archivo>) con saltos, para que la página pueda leer la franja.
No guarda nada. Si pones el archivo en la carpeta "cintas" con el mismo nombre, usa ese y no gasta internet.
Sólo necesita Python 3."""
import argparse, os, re, socket, sys, threading, urllib.error, urllib.parse, urllib.request, webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

AQUI = os.path.dirname(os.path.abspath(__file__))
CINTAS = os.path.join(AQUI, "cintas")
PAGINA = "simulador-actimates.html"
UA = {"User-Agent": "actimates-sim/2.0 (PyDaphne)"}
TIPOS = {".mpg": "video/mpeg", ".mpeg": "video/mpeg"}
nodo = {}                                   # dirección final de cada archivo, para no repetir la redirección


class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *a):
        pass

    def do_HEAD(self):
        self.ruta(False)

    def do_GET(self):
        self.ruta(True)

    def ruta(self, cuerpo):
        r = urllib.parse.unquote(self.path.split("?")[0])
        if r in ("/", "/" + PAGINA):
            with open(os.path.join(AQUI, PAGINA), "rb") as f:
                return self.datos(200, "text/html; charset=utf-8", f.read(), cuerpo)
        if r == "/ia/ok":
            return self.datos(200, "text/plain", b"actimates", cuerpo)
        m = re.fullmatch(r"/ia/([\w.-]+)/(.+\.(?:mp4|m4v|mpg|mpeg))", r, re.I)
        if not m or ".." in m[2].split("/"):
            return self.datos(404, "text/plain; charset=utf-8", "No existe".encode(), cuerpo)
        self.ia(m[1], m[2], cuerpo)

    def datos(self, cod, tipo, b, cuerpo=True):
        self.send_response(cod)
        self.send_header("Content-Type", tipo)
        self.send_header("Content-Length", str(len(b)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if cuerpo:
            self.wfile.write(b)

    def ia(self, item, arch, cuerpo):
        tipo = TIPOS.get(os.path.splitext(arch)[1].lower(), "video/mp4")
        local = os.path.join(CINTAS, os.path.basename(arch))
        if os.path.isfile(local):
            return self.local(local, tipo, cuerpo)
        base = "https://archive.org/download/%s/%s" % (item, urllib.parse.quote(arch))
        for intento in range(3):
            h = dict(UA)
            if self.headers.get("Range"):
                h["Range"] = self.headers["Range"]
            try:
                r = urllib.request.urlopen(urllib.request.Request(nodo.get(base, base), headers=h, method="GET" if cuerpo else "HEAD"), timeout=30)
                nodo[base] = r.geturl()
                break
            except urllib.error.HTTPError as e:
                nodo.pop(base, None)
                if e.code in (404, 416) or intento == 2:
                    return self.datos(e.code, "text/plain; charset=utf-8", ("Archive respondió %d" % e.code).encode(), cuerpo)
            except OSError as e:
                nodo.pop(base, None)
                if intento == 2:
                    return self.datos(502, "text/plain; charset=utf-8", ("No se pudo leer Archive.org: %s" % e).encode(), cuerpo)
        with r:
            self.send_response(r.status)
            for k in ("Content-Length", "Content-Range"):
                if r.headers.get(k):
                    self.send_header(k, r.headers[k])
            self.send_header("Content-Type", tipo)
            self.send_header("Accept-Ranges", "bytes")
            self.end_headers()
            if cuerpo:
                self.copia(r, None)

    def local(self, p, tipo, cuerpo):
        n = os.path.getsize(p)
        a, b, cod = 0, n - 1, 200
        m = re.fullmatch(r"bytes=(\d*)-(\d*)", self.headers.get("Range", ""))
        if m and (m[1] or m[2]):
            cod = 206
            if m[1]:
                a = int(m[1]); b = min(int(m[2]), n - 1) if m[2] else n - 1
            else:
                a = max(0, n - int(m[2]))
            if a > b:
                return self.datos(416, "text/plain", b"fuera del archivo", cuerpo)
        self.send_response(cod)
        self.send_header("Content-Type", tipo)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(b - a + 1))
        if cod == 206:
            self.send_header("Content-Range", "bytes %d-%d/%d" % (a, b, n))
        self.end_headers()
        if cuerpo:
            with open(p, "rb") as f:
                f.seek(a)
                self.copia(f, b - a + 1)

    def copia(self, f, falta):
        try:
            while falta is None or falta > 0:
                d = f.read(65536 if falta is None else min(262144, falta))
                if not d:
                    break
                self.wfile.write(d)
                if falta is not None:
                    falta -= len(d)
        except OSError:                     # el navegador cortó (salto en la cinta): es normal
            self.close_connection = True


def main():
    ap = argparse.ArgumentParser(description="Simulador ActiMates con las cintas de Archive.org")
    ap.add_argument("--puerto", type=int, default=8643)
    ap.add_argument("--red", action="store_true", help="aceptar otros equipos de la red (teléfono)")
    ap.add_argument("--sin-abrir", action="store_true", help="no abrir el navegador")
    o = ap.parse_args()
    if not os.path.isfile(os.path.join(AQUI, PAGINA)):
        sys.exit("Falta %s junto a servidor.py" % PAGINA)
    for p in range(o.puerto, o.puerto + 20):
        try:
            s = ThreadingHTTPServer(("0.0.0.0" if o.red else "127.0.0.1", p), H)
            break
        except OSError:
            continue
    else:
        sys.exit("No hay puerto libre")
    s.daemon_threads = True
    u = "http://localhost:%d/" % p
    print("Simulador en", u)
    if o.red:
        try:
            q = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); q.connect(("192.0.2.1", 9))
            print("En el teléfono: http://%s:%d/" % (q.getsockname()[0], p))
        except OSError:
            pass
    print("Ctrl+C para terminar")
    if not o.sin_abrir:
        threading.Timer(.6, webbrowser.open, [u]).start()
    try:
        s.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
