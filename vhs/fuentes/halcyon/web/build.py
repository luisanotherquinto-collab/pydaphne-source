#!/usr/bin/env python3
"""Arma halcyon.html en un solo archivo.

  python build.py --roms CARPETA [--fuentes CARPETA/node_modules/@fontsource] [--out halcyon.html]

CARPETA lleva el romset del clon (ver ../LEEME.md): hal_u33, hal_u34, hal_thayer, hal_thayera, hal_nfl, hal_cop y sc01 (.bin).
Las letras son opcionales: npm i @fontsource/michroma @fontsource/ibm-plex-mono @fontsource/ibm-plex-sans-condensed"""
import argparse, base64, glob, json, os, sys
A = os.path.dirname(os.path.abspath(__file__)); H = os.path.dirname(A)
ROMS = dict(u33='hal_u33', u34='hal_u34', cop='hal_cop', sc01='sc01', thayer='hal_thayer', thayera='hal_thayera', nfl='hal_nfl')
LETRAS = [('Michroma', 400, 'normal', 'michroma/files/michroma-latin-400-normal')] + [('IBM Plex Mono', w, 'normal', f'ibm-plex-mono/files/ibm-plex-mono-latin-{w}-normal') for w in (400, 600)] + [('IBM Plex Sans Condensed', w, s, f'ibm-plex-sans-condensed/files/ibm-plex-sans-condensed-latin-{w}-{s}') for w, s in ((400, 'normal'), (600, 'normal'), (700, 'italic'))]
b = lambda p: base64.b64encode(open(p, 'rb').read()).decode()
rd = lambda *p: open(os.path.join(H, *p), encoding='utf8').read()

def build(roms, out, fuentes=None):
    falta = [v + '.bin' for v in ROMS.values() if not os.path.exists(os.path.join(roms, v + '.bin'))]
    if falta: raise SystemExit('Halcyon: faltan ROMs: ' + ', '.join(falta))
    css = '' if not fuentes else ''.join(f"@font-face{{font-family:'{n}';font-weight:{w};font-style:{s};src:url(data:font/woff2;base64,{b(os.path.join(fuentes, p + '.woff2'))}) format('woff2')}}" for n, w, s, p in LETRAS)
    sch = ['data:image/svg+xml;base64,' + b(p) for p in sorted(glob.glob(os.path.join(H, 'esquematico', 'hoja*.svg')))]
    rj = 'window.HROMS=' + json.dumps({k: b(os.path.join(roms, v + '.bin')) for k, v in ROMS.items()}) + ';window.HSCH=' + json.dumps(sch) + ';'
    js = '\n;\n'.join(rd(*f).replace('/*VOCNFL*/[]', rd('rom', 'vocnfl.json')) for f in (('core', 'z80.js'), ('core', 'cop421.js'), ('core', 'tqmachine.js'), ('core', 'votrax.js'), ('web', 'stills.js'), ('web', 'vru.js'), ('web', 'board.js'), ('web', 'app.js')))
    t = rd('web', 'tpl.html').replace('/*FONTS*/', css).replace('/*ROMS*/', rj).replace('/*JS*/', js)
    open(out, 'w', encoding='utf8').write(t); print('listo:', out, len(t) // 1024, 'KB')

if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('--roms', required=True); p.add_argument('--fuentes'); p.add_argument('--out', default='halcyon.html'); a = p.parse_args()
    build(a.roms, a.out, a.fuentes)
