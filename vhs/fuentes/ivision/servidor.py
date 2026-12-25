#!/usr/bin/env python3
"""Servidor del emulador Interactive Vision.

  python servidor.py            abre http://localhost:8642 en el navegador
  python servidor.py --red      también para el teléfono en la misma red Wi-Fi
  python servidor.py --puerto N

Sirve ivision.html y pasa los videos de Archive.org (/ia/<elemento>/<archivo>) con saltos, para que la página pueda leer
la franja de datos y las dos pistas de audio. Si pones un MP4 en la carpeta "cintas" con el mismo nombre que en Archive,
se usa ese y no gasta internet. Solo necesita Python 3; no guarda ni comparte nada."""
import argparse, os, re, socket, threading, urllib.error, urllib.parse, urllib.request, webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

AQUI = os.path.dirname(os.path.abspath(__file__))
CINTAS = os.path.join(AQUI, "cintas")
UA = {"User-Agent": "ivision-servidor/1.0"}
nodo = {}                                   # dirección final de cada archivo, para no pasar por la redirección cada vez


class H(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def __init__(self, *a, **k):
        super().__init__(*a, directory=AQUI, **k)

    def log_message(self, f, *a):
        if not self.path.startswith("/ia/"):
            super().log_message(f, *a)

    def do_HEAD(self):
        self.ia(False) if self.path.startswith("/ia/") else super().do_HEAD()

    def do_GET(self):
        self.ia(True) if self.path.startswith("/ia/") else super().do_GET()

    def corto(self, cod, txt):
        b = txt.encode()
        self.send_response(cod)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(b)

    def ia(self, cuerpo):
        ruta = urllib.parse.unquote(self.path.split("?")[0])[4:]
        if ruta == "ok":
            return self.corto(200, "ivision")
        m = re.fullmatch(r"([\w.-]+)/(.+\.(?:mp4|m4v))", ruta, re.I)
        if not m or ".." in ruta.split("/"):
            return self.corto(404, "solo videos de archive.org")
        item, arch = m.groups()
        local = os.path.join(CINTAS, os.path.basename(arch))
        if os.path.isfile(local):
            return self.local(local, cuerpo)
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
                if e.code == 416 or intento == 2:
                    return self.corto(e.code, "Archive respondió %d" % e.code)
                nodo.pop(base, None)
            except OSError as e:
                nodo.pop(base, None)
                if intento == 2:
                    return self.corto(502, "No se pudo leer Archive.org: %s" % e)
        with r:
            self.send_response(r.status)
            for k in ("Content-Length", "Content-Range"):
                if r.headers.get(k):
                    self.send_header(k, r.headers[k])
            self.send_header("Content-Type", "video/mp4")
            self.send_header("Accept-Ranges", "bytes")
            self.end_headers()
            if cuerpo:
                self.copia(r, None)

    def local(self, p, cuerpo):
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
                return self.corto(416, "fuera del archivo")
        self.send_response(cod)
        self.send_header("Content-Type", "video/mp4")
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
                d = f.read(262144 if falta is None else min(262144, falta))
                if not d:
                    break
                self.wfile.write(d)
                if falta is not None:
                    falta -= len(d)
        except OSError:                     # el navegador cortó (salto en la cinta): es normal
            pass
        self.close_connection = falta is None or falta > 0


def main():
    ap = argparse.ArgumentParser(description="Emulador Interactive Vision con las cintas de Archive.org")
    ap.add_argument("--puerto", type=int, default=8642)
    ap.add_argument("--red", action="store_true", help="aceptar otros equipos de la red (teléfono)")
    ap.add_argument("--sin-abrir", action="store_true", help="no abrir el navegador")
    o = ap.parse_args()
    s = ThreadingHTTPServer(("0.0.0.0" if o.red else "127.0.0.1", o.puerto), H)
    s.daemon_threads = True
    u = "http://localhost:%d/ivision.html" % o.puerto
    print("Emulador en", u)
    if o.red:
        try:
            q = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); q.connect(("192.0.2.1", 9))
            print("En el teléfono: http://%s:%d/ivision.html" % (q.getsockname()[0], o.puerto))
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
