@echo off
rem ======================================================================
rem  BUILD_FRONTEND.bat  -  arma PyDaphne sin interfaz para TODOS los juegos
rem  (un .bat por juego en PyDaphne_Frontend\bat\) y, si quieres, compila
rem  PyDaphneCLI.exe. Doble clic desde la carpeta DaphneDiscNetwork.
rem ======================================================================
setlocal
cd /d "%~dp0"
set "PY="
where py >nul 2>nul && set "PY=py -3"
if not defined PY ( where python >nul 2>nul && set "PY=python" )
if not defined PY (
  echo No encuentro Python. Instala Python 3.9+ desde python.org y marca "Add to PATH".
  pause
  exit /b 1
)
set "OUT=%~dp0..\PyDaphne_Frontend"
echo.
echo  Entrada: %~dp0
echo  Salida : %OUT%
echo.
%PY% "%~dp0tools\make_frontend.py" "%~dp0." -o "%OUT%"
if errorlevel 1 goto :err
echo.
echo  Lanzadores listos en: %OUT%\bat
echo  Ejemplo: "%OUT%\bat\LGP.bat" "D:\Laserdisc\lgp.mp4"
echo.
choice /C SN /M "Compilar tambien PyDaphneCLI.exe ahora (necesita internet para instalar PyInstaller)"
if errorlevel 2 goto :done
call "%OUT%\build_windows.bat"
:done
echo Listo.
pause
exit /b 0
:err
echo.
echo Hubo un error al armar el frontend (ver mensajes arriba).
pause
exit /b 1
