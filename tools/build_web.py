#!/usr/bin/env python3
"""build_web.py — arma el receptor web (Daphne Disc Network) desde las fuentes.

  python tools/build_web.py [--roms DIR] [--emus DIR] [--gal3-core FILE] [--out DIR]

- concatena src/*.js en el orden de src/ORDER  ->  OUT/js/receptor.js
- copia web/fengari-web.js y el arte (art/)
- empaqueta cada .zip de --roms como OUT/data/roms/<nombre>.js
  (las ROMs NO vienen con el código: usa tus propios volcados)
- copia emuladores HTML de --emus (p. ej. alg.html) como OUT/data/emus/<id>.js
- copia las consolas VHS (vhs/) como OUT/vhs; con --vhs-roms agrega lo que no viene en el repo:
    cop420-tdx_n o vidchal.zip   ROM de la pistola Video Challenger
    hal_*.bin y sc01.bin         romset del clon Halcyon (arma halcyon.html)
    ivision.html                 emulador Interactive Vision ya armado
"""
import argparse, base64, json, os, shutil, sys, zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EMU_TITLES = {'alg': 'American Laser Games'}

def vhs(out, roms, fuentes):
    d = os.path.join(out, 'vhs')
    shutil.copytree(os.path.join(ROOT, 'vhs'), d, ignore=shutil.ignore_patterns('fuentes', '*.md'))
    rom, falta = None, []
    if roms:
        p, z = os.path.join(roms, 'cop420-tdx_n'), os.path.join(roms, 'vidchal.zip')
        if os.path.exists(p): rom = open(p, 'rb').read()
        elif os.path.exists(z): rom = zipfile.ZipFile(z).read('cop420-tdx_n')
    if not rom: falta.append('pistola de Video Challenger (la página la pide)')
    open(os.path.join(d, 'rom_vgun22.js'), 'w').write("window.ROM_VGUN22='%s';\n" % base64.b64encode(rom or b'').decode())
    hal, iv = os.path.join(d, 'halcyon.html'), os.path.join(d, 'ivision.html')
    if roms and os.path.exists(os.path.join(roms, 'hal_u33.bin')):
        sys.path.insert(0, os.path.join(ROOT, 'vhs', 'fuentes', 'halcyon', 'web'))
        import build as halcyon
        halcyon.build(roms, hal, fuentes)
    else: falta.append('Halcyon (hal_*.bin, sc01.bin)')
    if roms and os.path.exists(os.path.join(roms, 'ivision.html')): shutil.copy(os.path.join(roms, 'ivision.html'), iv)
    else: falta.append('Interactive Vision (ivision.html)')
    for f in (hal, iv):
        if not os.path.exists(f): open(f, 'w', encoding='utf8').write('<!DOCTYPE html><meta charset="utf-8"><body style="background:#071a4a;color:#fff;font:18px sans-serif;padding:30px">Esta consola no viene armada en el código fuente. Corre <b>tools/build_web.py --vhs-roms CARPETA</b>.')
    if falta: print('VHS, falta:', '; '.join(falta))

def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--roms', default=os.path.join(ROOT, 'roms'))
    ap.add_argument('--emus', default=None, help='carpeta con <id>.html (núcleo ALG/SAE, etc.)')
    ap.add_argument('--gal3-core', default=None, help='gal3_core.js (núcleo WASM de Galaxian³)')
    ap.add_argument('--as1-core', default=None, help='as1_core.js (V70 en WebAssembly, ver tools/as1/)')
    ap.add_argument('--sby-core', default=None, help='sby_core.js (núcleos WASM de Star Blazers/Yamato)')
    ap.add_argument('--theact', default=None, help='carpeta de The Act (se copia como theact/)')
    ap.add_argument('--vhs-roms', default=None, help='carpeta con las ROMs de las consolas VHS y de Halcyon')
    ap.add_argument('--vhs-fuentes', default=None, help='carpeta node_modules/@fontsource para las letras de Halcyon')
    ap.add_argument('--out', default=os.path.join(ROOT, 'dist', 'DaphneDiscNetwork'))
    a = ap.parse_args()
    out = a.out
    if os.path.exists(out): shutil.rmtree(out)
    for d in ('js', 'data/roms', 'data/emus', 'data/art'): os.makedirs(os.path.join(out, d), exist_ok=True)
    order = open(os.path.join(ROOT, 'src', 'ORDER')).read().split()
    code = ''.join('\n/* ==== %s.js ==== */\n' % m + open(os.path.join(ROOT, 'src', m + '.js'), encoding='utf8').read() for m in order)
    open(os.path.join(out, 'js', 'receptor.js'), 'w', encoding='utf8').write(code)
    shutil.copy(os.path.join(ROOT, 'web', 'fengari-web.js'), os.path.join(out, 'js', 'fengari-web.js'))
    for sub in os.listdir(os.path.join(ROOT, 'art')):
        if not os.path.isdir(os.path.join(ROOT, 'art', sub)): continue
        shutil.copytree(os.path.join(ROOT, 'art', sub), os.path.join(out, 'data', 'art', sub))
    tags = []
    if os.path.isdir(a.roms):
        for f in sorted(os.listdir(a.roms)):
            if not f.lower().endswith('.zip'): continue
            js = f[:-4] + '.js'
            b64 = base64.b64encode(open(os.path.join(a.roms, f), 'rb').read()).decode()
            open(os.path.join(out, 'data', 'roms', js), 'w').write('(window.DDN_ROMS=window.DDN_ROMS||[]).push([%s,"%s"]);\n' % (json.dumps(f.lower()), b64))
            tags.append('<script src="data/roms/%s"></script>' % js)
    if a.emus and os.path.isdir(a.emus):
        for f in sorted(os.listdir(a.emus)):
            if not f.endswith('.html'): continue
            i = f[:-5]; h = open(os.path.join(a.emus, f), encoding='utf8').read()
            js = '(window.DDN_EMUS=window.DDN_EMUS||{})[%s]={title:%s,html:%s};\n' % (json.dumps(i), json.dumps(EMU_TITLES.get(i, i)), json.dumps(h))
            open(os.path.join(out, 'data', 'emus', i + '.js'), 'w', encoding='utf8').write(js.replace('</script', '<\\/script'))
            tags.append('<script src="data/emus/%s.js"></script>' % i)
    gal3 = ''
    if a.gal3_core:
        shutil.copy(a.gal3_core, os.path.join(out, 'data', 'gal3_core.js')); gal3 = '<script src="data/gal3_core.js"></script>'
    sby = ''
    if a.sby_core:
        shutil.copy(a.sby_core, os.path.join(out, 'data', 'sby_core.js')); sby = '<script src="data/sby_core.js"></script>'
    if a.as1_core:
        shutil.copy(a.as1_core, os.path.join(out, 'data', 'as1_core.js')); sby += '<script src="data/as1_core.js"></script>'
    if a.theact: shutil.copytree(a.theact, os.path.join(out, 'theact'))
    vhs(out, a.vhs_roms, a.vhs_fuentes)
    t = open(os.path.join(ROOT, 'web', 'index.template.html'), encoding='utf8').read()
    t = t.replace('<!--DDN_DATA-->', '\n'.join(tags)).replace('<!--DDN_GAL3-->', gal3).replace('<!--DDN_SBY-->', sby)
    open(os.path.join(out, 'index.html'), 'w', encoding='utf8').write(t)
    print('listo:', out, '·', len(tags), 'paquetes de datos')

if __name__ == '__main__':
    main()
