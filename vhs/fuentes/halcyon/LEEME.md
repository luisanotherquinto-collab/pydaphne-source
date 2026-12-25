# Halcyon, clon HAL-2

Reconstrucción de Luis de la consola laserdisc de RDI. Aquí va el código (núcleo Z80, COP421, Votrax, reconocedor de voz), el ensamblador de la ROM de sistema nueva y del cartucho de NFL, y el esquema. **Las ROMs no se incluyen.**

- `rom/`: `u34.asm` (ROM de sistema) y `nfl.asm` (cartucho). `build_tq.py` parcha tu propio volcado de Thayer's Quest.
- `web/build.py --roms CARPETA`: arma `halcyon.html`.
- Los discos se leen de YouTube o de tu mp4.

```
archivo          bytes  crc32     sha1                                      uso
hal_u33.bin      32768  ea1313f5  44eb9208c4d4b0b44948c9a8ac708cadca1fbd47  U33 27256  0000-7FFF  BIOS (sistema RDI de Thayer's Quest con 3 parches)
hal_u34.bin       8192  862c5125  9a13a6a866cf3bcd4be5edd513ddb378a0b75084  U34 2764   8000-9FFF  ROM de sistema nueva: menus, lados del disco, voz
hal_thayer.bin   16384  dd074bfc  c74389ae670083615860ec9150ba5075a1ece432  J2  27128  C000-FFFF  cartucho Thayer's Quest
hal_thayera.bin  16384  7b64b077  965c74dd46bc6523e32cde68cca387b7a764c1c6  J2  27128  C000-FFFF  cartucho Thayer's Quest, set alterno
hal_nfl.bin      16384  58a864cc  588d9fa2226e1bc05223345a5f96d9ac029c9b30  J2  27128  C000-FFFF  cartucho NFL Football
hal_cop.bin       1024  6748e6b3  5d7d1ecb57c1501ef6a2d9691eecc9970586606b  COP421 1K  timer, teclado e interrupciones
sc01.bin           512  528d1c57  268b5884dce04e49e2376df3e2dc82e852b708c1  SC-01 512  fonemas de la voz

```
