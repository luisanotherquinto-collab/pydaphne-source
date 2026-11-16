"""PyDaphne CLI — arranca un juego directo, sin interfaz, para frontends.

  python -m pydaphne.cli CANAL [--set SET] [--video RUTA|URL] [--start N] [--crt off|scan|ntsc]
                         [--freeplay 0|1] [--lang es|en|zh|ja|ru] [--browser auto|webview|edge|chrome|default|none]
                         [--windowed] [--port N] [--print-url]

CANAL es el número (304) o la sigla (LGP) de games.json. Esc dentro del juego cierra todo y
devuelve el control al frontend (código de salida 0).
"""
import argparse, json, os, shutil, subprocess, sys, tempfile, threading, time
from urllib.parse import urlencode
from . import app as A

def games():
    return A.load_json(os.path.join(A.BASE, 'games.json'), [])

def resolve(ch):
    if str(ch).isdigit(): return int(ch)
    for g in games():
        if g['call'].lower() == str(ch).lower() or any(s[0].lower() == str(ch).lower() for s in g.get('sets', [])): return g['n']
    sys.exit('Canal desconocido: %s (usa --list)' % ch)

def find_browser(pref):
    win = os.environ.get('PROGRAMFILES', 'C:\\Program Files'), os.environ.get('PROGRAMFILES(X86)', 'C:\\Program Files (x86)'), os.environ.get('LOCALAPPDATA', '')
    cands = {
        'edge': [os.path.join(b, 'Microsoft', 'Edge', 'Application', 'msedge.exe') for b in win] + ['microsoft-edge', 'msedge'],
        'chrome': [os.path.join(b, 'Google', 'Chrome', 'Application', 'chrome.exe') for b in win] + ['google-chrome', 'chromium', 'chromium-browser', 'chrome'],
    }
    order = [pref] if pref in cands else ['edge', 'chrome']
    for k in order:
        for c in cands[k]:
            p = c if os.path.isabs(c) and os.path.isfile(c) else shutil.which(c)
            if p: return p
    return None

def main():
    ap = argparse.ArgumentParser(prog='pydaphne.cli', description='PyDaphne sin interfaz (para frontends)')
    ap.add_argument('canal', nargs='?'); ap.add_argument('--set'); ap.add_argument('--video'); ap.add_argument('--start', type=int, default=0)
    ap.add_argument('--crt', choices=['off', 'scan', 'ntsc']); ap.add_argument('--freeplay', choices=['0', '1']); ap.add_argument('--lang')
    ap.add_argument('--browser', default='auto', choices=['auto', 'webview', 'edge', 'chrome', 'default', 'none'])
    ap.add_argument('--windowed', action='store_true'); ap.add_argument('--stretch', action='store_true', help='estirar la imagen a toda la pantalla'); ap.add_argument('--port', type=int, default=8095)
    ap.add_argument('--print-url', action='store_true'); ap.add_argument('--list', action='store_true')
    a = ap.parse_args()
    if a.list or not a.canal:
        for g in games(): print('%4d %-5s %s%s  [%s]' % (g['n'], g['call'], g['title'], '  (PLAYABLE PLACEHOLDER)' if g.get('category') == 'playable_placeholder' else '', ', '.join(s[0] for s in g.get('sets', []))))
        return
    n = resolve(a.canal)
    q = {'channel': n, 'uiless': 1}
    if a.set: q['set'] = a.set
    if a.crt: q['crt'] = a.crt
    if a.freeplay: q['freeplay'] = a.freeplay
    if a.lang: q['lang'] = a.lang
    if not a.windowed: q['fullscreen'] = 1
    if a.stretch: q['stretch'] = 1
    if a.video:
        if a.video.startswith(('http://', 'https://')): q['video'] = a.video
        elif os.path.isfile(a.video): A.VIDEO_OVERRIDE[str(n)] = os.path.abspath(a.video); q['video'] = '/video/%d' % n
        else: sys.exit('No encuentro el video: ' + a.video)
    if a.start: q['start'] = a.start
    port = A.free_port(a.port)
    srv = A.ThreadingHTTPServer(('127.0.0.1', port), A.Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = 'http://127.0.0.1:%d/index.html?%s' % (port, urlencode(q))
    if a.print_url or a.browser == 'none':
        print(url, flush=True)
        if a.browser == 'none':
            A.QUIT.wait(); srv.shutdown(); return
    proc = None
    try:
        if a.browser in ('auto', 'webview'):
            try:
                import webview
                w = webview.create_window('PyDaphne', url, fullscreen=not a.windowed, width=1280, height=800)
                threading.Thread(target=lambda: (A.QUIT.wait(), w.destroy()), daemon=True).start()
                webview.start(); return
            except ImportError:
                if a.browser == 'webview': sys.exit('Instala pywebview:  pip install pywebview')
        exe = find_browser(a.browser) if a.browser != 'default' else None
        if exe:
            prof = tempfile.mkdtemp(prefix='pydaphne_')
            args = [exe, '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--autoplay-policy=no-user-gesture-required',
                    '--disable-features=Translate', ('--start-fullscreen' if a.windowed else '--kiosk'), '--app=' + url]
            proc = subprocess.Popen(args)
            while proc.poll() is None and not A.QUIT.is_set(): time.sleep(0.2)
        else:
            import webbrowser; webbrowser.open(url); A.QUIT.wait()
    finally:
        if proc and proc.poll() is None:
            proc.terminate()
            try: proc.wait(5)
            except Exception: proc.kill()
        srv.shutdown()

if __name__ == '__main__':
    main()
