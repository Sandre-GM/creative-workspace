@echo off
setlocal
set "app=%~dp0bin\CreativeWorkspace.exe"
if not exist "%app%" set "app=%~dp0src-tauri\target\release\creative-workspace.exe"
if not exist "%app%" (
  echo Extrae todo el paquete antes de abrir el validador.
  pause
  exit /b 1
)
echo Se comprobaran enlaces, identidad y bloqueos en un laboratorio temporal ficticio.
echo El diagnostico conserva los testigos y muestra la ubicacion de seguridad.txt.
start "" /wait "%app%" --validar-seguridad
if errorlevel 1 exit /b 1
choice /M "Abrir la interfaz del laboratorio ficticio" /C SN
if errorlevel 2 exit /b 0
start "" "%app%" --laboratorio-supervisado
