# Componentes de terceros

PyDaphne se publica bajo **GPL-3.0-or-later** (ver `LICENSE`). Partes del código
derivan de proyectos con licencias compatibles; cada archivo conserva sus créditos.

| Componente | Dónde | Origen / licencia |
|---|---|---|
| Drivers derivados de MAME (statriv2, istellar, firefox, cops, gal3, jedi, ...) | `src/*.js` | MAME — BSD-3-Clause / GPL-2.0+ según el driver |
| LD-V1000, PR-8210, LDP-1450 HLE inspirados en Hypseus / Daphne | `src/core.js`, `src/drivers.js` | Hypseus Singe — GPL-3.0 |
| PX-7 / LaserdiscPlayer / control Pioneer | `src/px7.js` | openMSX — GPL-2.0+ |
| Hardware ALG (Amiga + LDP-1450) | núcleo `alg.html` (no incluido) | SAE (Scripted Amiga Emulator) y WinUAE — GPL |
| Placa europea de Dragon's Lair / Space Ace | `src/drivers.js` (`drvLairEuro`) | mapa y circuitos: `dlair.cpp` de MAME (BSD-3-Clause) y `laireuro.cpp` / `vp932.cpp` de Daphne-Hypseus (GPL) |
| Voz de TV Teddy | `vhs/tt_voz.js` | código propio; método publicado antes en ruxpin-decode (9954tony y titan91, proyecto vhs-decode) |
| Simulador ActiMates | `vhs/actimates.html`, `vhs/mp4.js`, `vhs/fuentes/actimates` | Luis — GPL-3.0-or-later; códigos VLC de MPEG-2 según FFmpeg (LGPL-2.1+). Bezel y muñecos aportados por Luis |
| Foto de TV Teddy | `vhs/tt/teddy.webp` | aportada por Luis |
| Decodificador Terebikko | `vhs/tb_decode.js` | TerebikkoEmu, de gameblabla — MIT |
| Núcleo COP420 | `vhs/cop420.js` | MAME cop400 — BSD-3-Clause |
| Letra 8-bit Operator+ 8 | `vhs/vd/font_8bit.ttf` | Grand Chaos Productions — SIL OFL 1.1 |
| Dibujos y sonidos de Video Driver | `vhs/vd/` | juego de Singe aportado por Luis |
| Lua 5.3 en JS para juegos Singe | `web/fengari-web.js` | fengari — MIT |
| Núcleos de COPS, Star Rider, Freedom Fighter, NFL, LGP, Road Runner, Zangus, Galaxian³ | `src/*.js` | ports y recompilaciones de Luis |

**No se incluyen ROMs, imágenes de laserdisc, videos ni el contenido de The Act.**
Usa tus propios volcados (carpeta `roms/`) y tus propias capturas de disco.
