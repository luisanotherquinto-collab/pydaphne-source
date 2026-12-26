# PyDaphne · Daphne Disc Network

Receptor multijuego de laserdisc con interfaz de cable box de los 90: emulación de
placas de laserdisc, CED, VHD y FMV (Dragon's Lair, Firefox, Cube Quest, Star Rider,
Freedom Fighter, COPS, Galaxian³, American Laser Games, Casino Strip, juegos MSX/VHD
y playable placeholders). Este repositorio trae el código fuente para que cualquiera pueda
compilarlo, mejorarlo o convertirlo en una aplicación Python.

## Estructura

```
src/            drivers y receptor (JavaScript, un módulo por hardware); el orden está en src/ORDER
web/            plantilla index.template.html + fengari-web.js
vhs/            consolas VHS y Halcyon (canales 251 a 259); su código fuente está en vhs/fuentes
art/            arte del gabinete de Casino Strip
pydaphne/       aplicación Python (servidor, ventana nativa, ROMs, récords, videos por canal)
tools/
  build_web.py      arma el receptor web desde src/
  make_frontend.py  versión sin interfaz para frontends: un .bat por juego + build_windows.bat
  html2pydaphne.py  convierte un receptor HTML (un archivo, carpeta o zip) en app PyDaphne
  patch_alg.py      pone al día tu alg.html (sonido de Paula y juegos PAL de Picmatic)
roms/           pon aquí tus zips (no se incluyen)
drivers_ref/    drivers MAME de referencia de los playable placeholders (atomcast.cpp)
the act game/   kit de recompilación de The Act (motor "decaf", recompilador Thumb-2 → JS, build_act.py)
```

## 1. Compilar el receptor web

```bash
python tools/build_web.py --roms roms/ [--emus carpeta_con_alg.html] [--gal3-core gal3_core.js]
# -> dist/DaphneDiscNetwork/index.html
```

### Dragon's Lair y Space Ace europeos (canales 220 y 241)

La placa de Atari/Sidam: Z80 con CTC y SIO, generador de texto propio y Philips 22VP932 por puerto serie (`drvLairEuro` en `src/drivers.js`).
Trae pantalla de arranque, créditos, vidas, marcador y dificultad. ROMs: `dleuro.zip` (o `laireuro.zip`), `lair_ita.zip` y `spaceaceeuro.zip` (o `aceeuro.zip`).

Usa el video del disco **americano**. En Dragon's Lair cuadro americano = europeo + 152 y la máquina corre al 95.9 % para ir a la par
(el disco PAL iba a 25 cuadros por segundo); en Space Ace los tiempos en segundos coinciden. Con el disco PAL de verdad, usa los sets `laireuro_pal` y `aceeuro_pal`.

### Consolas VHS y Halcyon (canales 251 a 259)

| Canal | Consola | Estado |
|---|---|---|
| 251 | Video Challenger | emulada: corre la ROM COP420 de la pistola |
| 252 | Action Max | simulada; los blancos salen de la cinta |
| 253 | Terebikko, See 'N Say, VideoSmarts y ComputerSmarts | lee los códigos del sonido |
| 254 | View-Master Interactive Vision | emulador de Luis (`vhs/fuentes/ivision`) |
| 255 | Video Buddy | simulada; el destello largo es la respuesta |
| 256 | Sega Video Driver / Family Driver | simulada; el camino sale de la franja de la cinta |
| 257 | Halcyon, clon HAL-2 | emulada (`vhs/fuentes/halcyon`) |
| 258 | ActiMates (Barney, Arthur, D.W., Teletubbies) | simulador de Luis (`vhs/fuentes/actimates`): franja digital y voz LPC-10 |
| 259 | TV Teddy | lee la voz grabada en el borde de la imagen (`vhs/tt_voz.js`) |

```bash
python tools/build_web.py --roms roms/ --vhs-roms carpeta     # cop420-tdx_n, hal_*.bin, sc01.bin, ivision.html
```

**Jugar en línea:** Archive.org no deja que una página lea la imagen de sus videos. PyDaphne sirve las cintas por `/ia/<elemento>/<archivo>`
(`pydaphne/archivo.py`) y así se leen mientras se transmiten; ActiMates y TV Teddy lo necesitan. Si ya tienes la cinta, ponla en `cintas/` con el mismo nombre.

Sin esas ROMs las demás consolas funcionan igual. Los `tablas_*.js` son mediciones propias (posición y tiempo de blancos, caminos y respuestas), no contenido de las cintas.

## 2. Convertir a aplicación Python (PyDaphne)

```bash
python tools/html2pydaphne.py dist/DaphneDiscNetwork -o PyDaphne_app
#   también acepta el HTML de un solo archivo o el .zip de la versión expandida
cd PyDaphne_app
python -m pydaphne                      # ventana nativa con pywebview, o el navegador
python -m pydaphne --video 330=MadDog.mp4   # asigna un video a un canal
python -m pydaphne --roms               # lista la biblioteca con CRC32
python -m pydaphne --no-window          # sólo servidor (para el celular en la misma WiFi)
```

`pip install pywebview` es opcional (ventana propia). Sin él se abre el navegador.

### Qué hace la conversión

- Extrae las ROMs y los emuladores embebidos a `roms/` y `emus/`.
- Deja el motor expandido en `engine/` y le agrega un puente que guarda perfiles,
  ajustes y récords en `store.json` (persisten aunque cambies de navegador).
- Python sirve los videos asignados por canal (`/video/<canal>`, con búsqueda por Range),
  lista la biblioteca de ROMs (`/api/roms`) y abre la ventana.
- Los núcleos de CPU siguen en JavaScript dentro del motor web: traducirlos a Python
  puro los haría cientos de veces más lentos.

## 3. Sin interfaz para frontends (LaunchBox, Hyperspin, Attract-Mode, RetroBat, Playnite)

```bash
python tools/make_frontend.py dist/DaphneDiscNetwork -o PyDaphne_Frontend     # o el zip / la carpeta src
cd PyDaphne_Frontend
bat\LGP.bat "D:\Laserdisc\lgp.mp4"                 # arranca directo, pantalla completa; Esc vuelve al frontend
PyDaphne.bat SBY --video "D:\sby.mp4" --crt ntsc --freeplay 0
PyDaphne.bat --list                                    # canales, siglas y versiones (games.json)
build_windows.bat                                      # crea dist\PyDaphneCLI\PyDaphneCLI.exe (PyInstaller + pywebview)
```

El modo sin interfaz también funciona directo en el navegador:
`index.html?channel=304&set=lgp&video=URL&crt=ntsc&freeplay=1&uiless=1`.

## The Act (`the act game/`)

Kit de Luis para reconstruir The Act desde **tu propia copia** del juego: `build_act.py`
extrae y recompila la lógica (Thumb-2 → JS) y arma el runtime HTML5 (`runtime/`), con
lanzadores para PC y gabinete en `launcher/`. Ver `the act game/LEEME.md`. El kit no
trae ningún dato del juego (video, sonido ni binarios). La carpeta resultante se puede
copiar como `theact/` en el receptor para el canal 232 (`build_web.py --theact`).

## Controles

Teclado, ratón/táctil y mandos Bluetooth/USB (cada mando toma un asiento al pulsar un
botón: Galaxian³ hasta 6, COPS y ALG 2 pistolas, NFL 2 jugadores). Tab abre la guía.

## Video del disco

mp4 local, URL directa o YouTube (en la tarjeta del canal), o asignado desde PyDaphne.
Efecto CRT NTSC con sprite blending en MENÚ › Imagen y sonido.

## Cambios de diciembre de 2026

- **Sonido con hora** (`SndRing` y `StepBox` en `src/snd_ay.js`): cada escritura a un chip o DAC se convierte a muestras en su
  momento, no al final del campo.
- **AY-3-8910** (`src/snd_ay.js`): tono, ruido y envolvente con los divisores de MAME. Antes sonaba una octava abajo y la
  envolvente iba 16 veces más lenta; afecta a todos los juegos con AY.
- **MACH 3, Us vs Them y Cobra Command** (`src/snd_r2.js`): placa Gottlieb rev. 2 completa, con la voz SP0250.
- **Cube Quest** (`src/cubeq.js`): los 16 canales del DAC, en estéreo.
- **Cliff Hanger** (`src/drivers.js`): los dos 555 sintetizados y ajustados a las grabaciones de la placa.
- **Picmatic** (`src/alg.js` y `tools/patch_alg.py`): se oyen los disparos y las monedas del Amiga.
- **Familia Astron Belt**: sonidos sintetizados. **Badlands** y **LGP**: tempo y motor corregidos.
- **https**: la página funciona en Game Jolt e itch.io; si el sitio la sirve por http y también la tiene por https, se cambia sola.
- Discos en línea (YouTube e Internet Archive) y listas por canal, expansor de Star Rider, letra propia del LDP-1450 en COPS y
  Dragon's Lair II.
- Módulos nuevos: `roadrunr`, `sternlg`, `playland`, `dstalker`, `visgolf`, `bsgalacr`, `cavespdr`.

## Licencia

GPL-3.0-or-later. Ver `NOTICE.md` para los componentes de terceros.

## Playable placeholders

Algunos canales son **playable placeholders**: juegos de laserdisc que nunca se
volcaron (o nunca salieron) y que aquí corren con un programa y una placa
reconstruidos para manejar el disco que sí existe. No son el juego original; son
recreaciones jugables marcadas como tales en todas partes:

| Canal | Sigla | Juego | Placa reconstruida |
|------:|-------|-------|--------------------|
| 228 | TGR  | Top Gear (Universal 1984)        | "LD-Z80": Z80 + LD-V1000 + 2× SN76489 + PCM |
| 229 | LAZN | Lazon (South Gate 1983)          | LZ-R1: Z80 + TMS9128 + Votrax + CED RCA |
| 231 | GOLF | Golf Trainer (Atari 1984)        | Jedi (2× 6502, 4 POKEY) + 22VP931 |
| 235 | ATOM | Atomic Castle (Laser Games 1984) | AC-1: 8088 sin SO + LD-V1000 + AY-3-8910 |

- En el canal se marcan con `placeholder: 1` (src/app.js).
- La guía los señala con la etiqueta **PP**; la tecla **F** filtra la guía para ver sólo estos.
- El banner y la ficha dicen PLAYABLE PLACEHOLDER.
- `make_frontend.py` escribe `"category": "playable_placeholder"` en games.json (las demás entradas son `laserdisc` o `not_laserdisc`).
