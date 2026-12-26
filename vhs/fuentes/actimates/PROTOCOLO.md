# Protocolo ActiMates en cinta: lo que se comprobó

Marcas: **[P]** está en una patente o manual, **[M]** medido en las cintas, **[?]** sin resolver.

## 1. La franja
- Un bit por renglón en el borde izquierdo; blanco = 1. 215 bits por campo. [P][M]
- 7 bits de detección (ISDW: 4 datos + 3 Hamming) y 13 palabras de 16 bits (9 datos + 7 Hamming). [P]
- El ISDW recorre 8, 1, 10, 3, 12, 5, 14, 7. Sirve para saber qué campo va primero y para detectar cuadros duplicados o faltantes. [P][M]
- Bits de cada palabra: M0-M3, B0-B2, M4-M8, B3-B6, con M0 como bit menos significativo. [P]
  - B0=M1^M2^M3, B1=M0^M1^M3, B2=M0^M2^M3
  - B3=M4^M5^M6^M7, B4=M4^M5^M7^M8, B5=M4^M6^M7^M8, B6=M5^M6^M7^M8

## 2. Paquetes
- Palabra con M8=0: dirección. `000` = relleno, `001` = empieza un mensaje para los muñecos. Con M8=1: datos. [P][M]
- La primera palabra de datos es la longitud en bytes, incluida la suma de control. [M]
- Los bytes van empacados en grupos de 7 bits, el menos significativo primero. [M]
- La suma de todos los bytes, con la de control, da 0 módulo 256. [P][M]
- Un mensaje puede cruzar de un campo al siguiente. [M]

## 3. Mensajes
Primer byte: 3 bits altos = canal, 5 bajos = tipo.

| Bytes | Significado |
|---|---|
| `E2 gg gg cc` | asigna el personaje `gggg` al canal `cc` [P][M] |
| `E3 cc` | libera el canal `cc` [P][M] |
| `x3 mm` | motor: bits 5-4 = eje (1 cabeza, 2 brazo izq., 3 brazo der.), bits 2-0 = posición; cabeza centrada = 4 [P][M] |
| `x4` | trama de voz en silencio [P][M] |
| `x5` + 5 bytes | trama sorda [P][M] |
| `x6` + 7 bytes | trama sonora [P][M] |
| `89 nn nn` | Teletubbies: tocar el sonido `nnnn` guardado en el juguete [M] |

Con canal 1 los tipos se leen `23 24 25 26`; con canal 2, `43 44 45 46`; con canal 3, `63 64 65 66`.

| Código de personaje | Canal | Quién |
|---|---|---|
| 01 | 1 | Barney [M] |
| 03 | 2 | Arthur [M] |
| 04 | 3 | D.W. [M] |
| 06 a 0B | 4 | Teletubbies; no se sabe cuál es cuál [?] |

## 4. Voz
- TI D6 (LPC-10): 10 kHz, 200 muestras, 20 ms por trama. [P] La duración en cinta coincide con tramas × 20 ms. [M]
- Bits leídos del menos significativo de cada byte; cada campo con su bit alto primero. [M]
- Orden: energía 4, repetir 1, tono 7, K1 6, K2 6, K3 5, K4 5, K5-K7 4, K8-K10 3. Sorda: sólo K1-K4. [P]
- La cinta manda hasta 60 tramas/s y el chip gasta 50/s, así que el muñeco las guarda en cola. [M]
- Tablas y pulso de excitación: manual TI SPSS011D, apéndice B.

## 5. Capturas con la altura cambiada
Las capturas a 29.97 fps de Barney y Arthur están estiradas 1.0035 veces en vertical y mezclan renglones vecinos. Si se leen directo, falla cerca del 10 % de las comprobaciones Hamming; al deshacer la mezcla (mínimos cuadrados, sistema tridiagonal) baja a 0.02 % o menos en los 60 cuadros con más datos de cada una. El simulador lo detecta solo.

Esos archivos además traen tramos con un cuadro duplicado y el siguiente perdido. Esa voz no está en el archivo: se rellena repitiendo la última trama y el simulador dice cuántas rellenó.

## 6. Resultados de prueba

| Tramo | Paquetes buenos | Dañados |
|---|---|---|
| Introductory Video 1999, 6:20 a 7:00 | 737 | 0 |
| Introductory Video 1999, 9:20 a 11:00 | 1566 | 0 |
| Barney's Super Singing Circus, 4:00 a 6:30 | 1180 | 30 |
| Arthur's Computer Adventure, 6:30 a 8:00 | 1361 | 47 |
| Tape 6, unos 50 s desde 1:35:00 (MPG original) | 1007 | 3 |
| Tape 5, unos 87 s desde 2:00:40 (MPG original) | 437 | 477 |

## 6b. Tape 5 y Tape 6 de archive.org

El MP4 que hace Archive está desentrelazado y comprimido, y la franja casi se pierde. El MPG original la conserva. Por eso el simulador muestra el MP4 y lee la franja del MPG al mismo tiempo. El MP4 va unos 0.26 s antes que las marcas de tiempo del MPG.

Programas con código encontrados (búsqueda en todo el MP4 y puntos comprobados en el MPG):

| Cinta | Programa | Tramo aproximado |
|---|---|---|
| Tape 6 | Teletubbies: Flamenco Guitar | 0:00:10 a 0:26:50 |
| Tape 6 | Barney: It's Tradition | 1:31:36 a 1:59:26 |
| Tape 6 | Arthur: Bully for Binky | 2:01:56 a 2:28:26 |
| Tape 6 | Arthur's Tooth | 3:30:58 a 3:57:28 |
| Tape 5 | Barney: Circle of Friends | 2:00:38 a 2:27:12 |
| Tape 5 | Arthur: DW's Imaginary Friend | 2:31:02 a 2:57:30 |

En Tape 5 uno de los dos campos de cada cuadro es el promedio de sus vecinos. La mitad de los bits no está en el archivo, así que las voces salen incompletas.

## 7. Cómo capturar una cinta nueva
- Sin recortar el borde izquierdo ni cambiar la altura (480 renglones).
- Mejor a 59.94 fps, un campo por cuadro: esas salen limpias.
- Nada de reducción de ruido vertical ni TBC que mezcle renglones.

## 8. Pendiente
- Qué sonido corresponde a cada número de los Teletubbies.
- Qué código (06 a 0B) es cada Teletubby.
- La salida del chip real (filtro y convertidor) está aproximada.

## 9. Cintas en archive.org
Probadas por tramos: `microsoft-actimates-introductory-video-1999`, `2040ActiMates`, `ArthursComputerAdventureActiMates`, `tape6`, `tape5_201908`.

Aparecen en la búsqueda, sin probar: `2033ActiMates`, `2039ActiMates`, `2024ActiMates`, `2041ActiMates`, `2254ActiMates`, `good-clean-fun-with-actimates-signal`, `walk-around-the-block-with-actimates`, `ArthurGoestotheDoctorActiMates`, `ArthursGreatSummerActiMates`, `ArthurMakestheTeamActiMates`, `DWthePickyEaterActiMates`, `image_20260623_2102` (Teletubbies).

Dirección: `https://archive.org/details/` + identificador.

## Fuentes
US 6,742,188 (franja), US 6,415,439 (mensajes), TI SPSS011D (voz), SWEETPEA de Xerox PARC (1998), ActiMates VHS Decoder, y el video "Barney Kept Talking After I Deleted the Audio", cuyo volcado en pantalla coincide con esta lectura.
