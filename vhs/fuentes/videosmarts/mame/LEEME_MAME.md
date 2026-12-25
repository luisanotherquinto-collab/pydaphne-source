# Driver MAME (HLE) — Connor VideoSmarts / ComputerSmarts

Archivos (cópialos encima de tu árbol de MAME):

| Archivo | Qué es |
|---|---|
| `src/mame/connor/vsmarts.cpp` | Driver con las dos máquinas: `vsmarts` y `compsmrt` |
| `src/mame/connor/font5x7.ipp` | Fuente 5×7 de la LCD y la barra de estado |
| `src/mame/layout/vsmarts.lay` | Consola VideoSmarts (gusanos verde/rojo, botones 1-4 clicables, ON) |
| `src/mame/layout/compsmrt.lay` | Marco del ComputerSmarts con LEDs OK / NO |
| `src/mame/mame.lst.snippet` | Agrega estas 3 líneas a `src/mame/mame.lst` (orden alfabético por `@source`) |

La carpeta `src/mame/connor/` la detecta sola el build de MAME (cada carpeta de `src/mame` es un proyecto).

Compilar solo este driver:

```
make SUBTARGET=connor SOURCES=src/mame/connor/vsmarts.cpp REGENIE=1 -j8
```

## Preparar la cinta

No hay ROM (no existe volcado): la máquina es HLE. La cinta se carga como **casete** (audio) y, si quieres ver la imagen, como **archivo de video AVI**:

```
ffmpeg -i cinta.mp4 -vn -ac 1 -ar 44100 cinta.wav
ffmpeg -i cinta.mp4 -an -vf scale=320:240,fps=30 -c:v rawvideo -pix_fmt yuv420p cinta.avi
mame vsmarts  -cass cinta.wav -vid cinta.avi
mame compsmrt -cass cinta.wav -vid cinta.avi
```

El AVI sin comprimir es grande (≈3 GB por 30 min a 320×240). Si no lo cargas, el driver funciona igual: oyes la narración y la pantalla muestra el estado; puedes ver el video aparte.

## Controles

- **vsmarts**: 1-4 o A-D (también clic en los botones del layout).
- **compsmrt**: teclado normal; Enter = ENTER/=, Backspace = ←SPACE, F2 = PLAY SELECT, F3 = REPEAT, F4 = pausar la cinta, F5 = ♪.
- Tab → *Machine Configuration* → **Show correct answer**: ilumina el botón correcto (vsmarts) o pone la respuesta en la LCD (compsmrt).

## Qué hace el HLE

Cada 1 ms lee el último milisegundo de audio del casete, lo pasa por dos pasabandas (8 kHz datos, 700 Hz piloto), mide la duración de cada pulso, lo convierte en bits y lo interpreta con el mismo algoritmo del emulador web (ver el comentario al inicio del .cpp y el manual de códigos).

- VideoSmarts: respuesta 0-3, 5,4 s para contestar, gusano verde/rojo, 10 puntos por acierto.
- ComputerSmarts (TV SMART): teclas (op 1/3), preguntas (op 4/6 + ENTER), palabras (op 8 + ENTER), textos en la LCD, fin de bloque con puntaje.

## Estado y pruebas

- Compila sin errores ni avisos contra MAME `master` (diciembre 2026) con `g++ -std=c++20 -fsyntax-only`.
- El decodificador C++ se probó fuera de MAME sobre el audio completo de las dos cintas: 23/23 códigos en la VideoSmarts (más la trama de demostración del tutorial, reconocida como tal) y 189/189 en la ComputerSmarts, sin falsos positivos.
- No se probó dentro de un binario completo de MAME: revisa la lectura del casete (`get_samples` cada 1 ms) en tu build.
- Los programas integrados del ComputerSmarts (SOLVESMART, TYPESMART, CALCULATE, NUMBERSMART, MUSIC…) no están en este driver porque la ROM no está volcada; están reconstruidos en el emulador web.
