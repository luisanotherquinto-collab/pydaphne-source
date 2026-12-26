# Simulador ActiMates

## Ver cintas en línea
1. Instala Python 3 (python.org) si no lo tienes.
2. Abre `INICIAR.bat`, o corre `python servidor.py`. Se abre el navegador.
3. Pulsa **Tape 6** o **Tape 5** y elige un programa. También puedes pegar otro enlace de archive.org.

Necesitas unos 12 Mbps mientras corre un programa con código. En los demás sólo se baja el video ligero (menos de 1 Mbps).
Usa Chrome o Edge reciente.

`python servidor.py --red` permite abrirlo desde el teléfono en la misma Wi-Fi.

## Ver archivos tuyos
Abre `simulador-actimates.html` directo y usa **Insertar cinta**. No hace falta Python.

## Créditos
El puente `servidor.py` parte de `vhs/fuentes/ivision/servidor.py` de PyDaphne (Luis Ricardo Cuevas Villaseñor, GPL-3.0-or-later) y conserva esa licencia. Los códigos VLC de `mp2tab` son los de la norma ISO/IEC 13818-2, tomados de FFmpeg (LGPL-2.1-or-later).
Bezel e imágenes de los muñecos: aportados por Luis. No incluye video ni voces de las cintas.
