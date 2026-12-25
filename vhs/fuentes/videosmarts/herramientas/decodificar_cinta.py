#!/usr/bin/env python3
"""
decodificar_cinta.py — decodifica los códigos de audio de una cinta VideoSmarts / ComputerSmarts.

Uso:
    python3 decodificar_cinta.py cinta.mp4            (necesita ffmpeg en el PATH)
    python3 decodificar_cinta.py cinta.wav
    python3 decodificar_cinta.py cinta.mp4 --csv codigos.csv --json codigos.json

Mismo algoritmo que el emulador web y el driver MAME:
  pasabanda 8 kHz (datos) y 700 Hz (piloto) -> envolvente cada 1 ms -> duración de cada
  pulso -> bits (tono = 1) -> trama VideoSmarts (unidad 10,5 ms) o ComputerSmarts (8,13 ms).
Requiere numpy y scipy.
"""
import argparse, json, re, subprocess, sys, tempfile, os
import numpy as np
from scipy.signal import lfilter
from scipy.io import wavfile

U_VS, U_CS = 10.5, 8.13
SIX = {i + 32: chr(64 + i) for i in range(1, 27)}
SIX.update({59: 'SPACE', 60: ';', 61: ',', 62: '.'})
OP6 = {32: 'T', 4: 'O', 8: 'P', 59: 'B', 51: 'C'}   # observados; regla general sin resolver
OP4 = {54: '3'}
STRMODE = {49: 'mostrar en LCD', 50: 'escribir palabra', 51: 'completar palabra', 52: 'escribir (práctica)'}


def load_audio(path):
    if not path.lower().endswith('.wav'):
        tmp = tempfile.NamedTemporaryFile(suffix='.wav', delete=False).name
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', path, '-vn', '-ac', '1', '-ar', '44100', tmp], check=True)
        path = tmp
    sr, x = wavfile.read(path)
    x = x.astype(np.float32)
    if x.ndim > 1: x = x.mean(axis=1)
    if np.abs(x).max() > 2: x /= 32768.0
    return sr, x


def bandpass(f, q, fs):
    w = 2 * np.pi * f / fs; al = np.sin(w) / (2 * q); a0 = 1 + al
    return np.array([al / a0, 0, -al / a0]), np.array([1, -2 * np.cos(w) / a0, (1 - al) / a0])


def envelopes(x, fs):
    out = []
    for f, q, tau in ((8000, 6, 0.0008), (700, 5, 0.006)):
        b, a = bandpass(f, q, fs)
        y = lfilter(b, a, lfilter(b, a, x))
        k = 1 - np.exp(-1 / (tau * fs))
        e = lfilter([k], [1, -(1 - k)], np.abs(y))
        idx = (np.arange(int(len(x) / fs * 1000)) * fs / 1000 + fs / 1000 - 1).astype(int)
        out.append(e[idx[idx < len(e)]].astype(np.float32))
    n = min(len(out[0]), len(out[1]))
    return out[0][:n], out[1][:n]


def messages(e8, e7):
    """máquina de estados idéntica al AudioWorklet del emulador"""
    PRE = 40; nf = 0.001; state = 0; cool = 0; i = 0; N = len(e8)
    while i < N:
        v = e8[i]
        if state == 0:
            nf += (v - nf) * (0.05 if v < nf else 0.0004)
            if cool > 0: cool -= 1; i += 1; continue
            if v > max(0.004, 10 * nf):
                start = max(0, i - PRE + 1); peak = v; last = i; j = i
                while j < N and j - last <= 220 and j - start < 4200:
                    if e8[j] > peak: peak = e8[j]
                    if e8[j] > 0.25 * peak: last = j
                    j += 1
                b8 = e8[start:j]; b7 = e7[start:j]
                yield start, b8, b7
                i = j; cool = 40; continue
        i += 1


def runs_of(b8, b7):
    m7 = b7.max()
    on7 = np.where(b7 > 0.35 * m7)[0]
    if len(on7) == 0 or on7[-1] - on7[0] < 250: return None
    s7, e7_ = on7[0], on7[-1]
    lo, hi = max(0, s7 - 15), min(len(b8), e7_ + 15)
    peak = b8[lo:hi].max()
    if peak <= 0: return None
    on = b8[lo:hi] > 0.4 * peak
    d = np.diff(np.concatenate([[0], on.astype(int), [0]]))
    st, en = np.where(d == 1)[0] + lo, np.where(d == -1)[0] + lo
    runs = [(a, b) for a, b in zip(st, en) if b - a >= 2]
    pilot = b7[s7:e7_ + 1].mean() / peak
    return runs, pilot


def unit_fit(runs, u):
    g = 0
    for a, b in runs:
        q = (b - a) / u; r = round(q)
        if r >= 1 and abs(q - r) < 0.35 + 0.04 * r: g += 1
    return g / len(runs)


def to_bits(runs, u):
    s = ''; prev = None
    for a, b in runs:
        if prev is not None: s += '0' * max(1, round((a - prev) / u))
        s += '1' * max(1, round((b - a) / u)); prev = b
    return s


def parse_vs(s):
    vals = []; demo = 0; i = 0
    while True:
        j = s.find('1101', i)
        if j < 0 or j + 8 > len(s): break
        p = s[j + 4:j + 8]
        if p[0] != p[1] and p[2] != p[3]:
            vals.append((1 if p[:2] == '10' else 0) | ((1 if p[2:] == '10' else 0) << 1))
            demo += s[j + 8:j + 12] == '1001'; i = j + 11
        else: i = j + 1
    if not vals: return None
    v = max(range(4), key=vals.count)
    return dict(sys='VS', answer='ABCD'[v], value=v, votes=vals.count(v), demo=demo * 2 > len(vals))


def parse_cs(s):
    m = re.search('1{3,5}01', s)
    if not m: return None
    j = m.end() - 6
    if j < -3: return None
    if j < 0: s = '1' * (-j) + s; j = 0
    frame = lambda k: '1111' + (s[k + 4:k + 18] + '0' * 18)[:14]
    fr = frame(j); op = int(fr[6:10], 2)
    if op == 8:
        i = j + 18; txt = ''; term = False
        while i < len(s):
            if s[i] == '1':
                c = (s[i:i + 9] + '0' * 9)[:9]; v = int(c[1:], 2); i += 9
                if v == 0x7F: term = True; break
                txt += chr(v)
            else: i += 1
        return dict(sys='CS', kind='str', mode=int(fr[10:16], 2), text=txt, frame=fr, votes=2 if term and txt else 0, parity=True)
    frs = []; k = j
    for mm in re.finditer('1{3,5}01', s[j:]):
        kk = max(0, mm.end() - 6 + j)
        if frs and kk < k + 18: continue
        frs.append(frame(kk)); k = kk
    fr = max(set(frs), key=frs.count) if frs else fr
    op = int(fr[6:10], 2); data = int(fr[10:16], 2)
    par = (fr[6:16].count('1') + int(fr[16])) % 2 == 0
    key = (SIX.get(data) if data != 63 else None) if op in (1, 3) else OP6.get(data) if op == 6 else OP4.get(data) if op == 4 else None
    return dict(sys='CS', kind='key', op=op, data=data, key=key, frame=fr, votes=frs.count(fr) if frs else 1, parity=par)


def decode(path):
    fs, x = load_audio(path)
    e8, e7 = envelopes(x, fs)
    out = []
    for start, b8, b7 in messages(e8, e7):
        r = runs_of(b8, b7)
        if not r: continue
        runs, pilot = r
        if len(runs) < 4 or not (0.2 < pilot < 4): continue
        first = 'CS' if unit_fit(runs, U_CS) >= unit_fit(runs, U_VS) else 'VS'
        for sys_ in (first, 'VS' if first == 'CS' else 'CS'):
            u = U_CS if sys_ == 'CS' else U_VS
            c = parse_cs(to_bits(runs, u)) if sys_ == 'CS' else parse_vs(to_bits(runs, u))
            if c: break
        if not c or c['votes'] < 2 or unit_fit(runs, u) < 0.85:
            continue
        if c['sys'] == 'CS' and c['kind'] == 'key' and not c['parity']:
            continue
        c['t'] = round((start + runs[0][0]) / 1000, 2)
        c['dur'] = round((runs[-1][1] - runs[0][0]) / 1000, 2)
        c['bits'] = to_bits(runs, u)
        out.append(c)
    return out


def describe(c):
    if c['sys'] == 'VS':
        return 'VideoSmarts demostración' if c['demo'] else f"VideoSmarts respuesta {c['answer']} (botón {c['value'] + 1})"
    if c['kind'] == 'str':
        return f"ComputerSmarts cadena ({STRMODE.get(c['mode'], c['mode'])}): {c['text']}"
    if c['op'] in (1, 3) and c['data'] == 63:
        return 'ComputerSmarts ' + ('juego de palabras en la LCD' if c['op'] == 1 else 'fin de bloque / puntaje')
    return f"ComputerSmarts op {c['op']} dato {c['data']} -> tecla {c['key'] or '?'}"


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('archivo'); ap.add_argument('--csv'); ap.add_argument('--json')
    a = ap.parse_args()
    codes = decode(a.archivo)
    for c in codes:
        m, s = divmod(c['t'], 60)
        print(f"{int(m):3d}:{s:04.1f}  {describe(c)}")
    print(f"\n{len(codes)} códigos", file=sys.stderr)
    if a.json: json.dump(codes, open(a.json, 'w'), ensure_ascii=False, indent=1)
    if a.csv:
        import csv
        with open(a.csv, 'w', newline='') as f:
            w = csv.writer(f); w.writerow(['tiempo_s', 'sistema', 'descripcion', 'respuesta', 'bits'])
            for c in codes:
                w.writerow([c['t'], c['sys'], describe(c), c.get('answer') or c.get('key') or c.get('text') or '', c['bits']])
