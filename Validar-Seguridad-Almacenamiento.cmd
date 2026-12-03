@echo off
setlocal
set "app=%~dp0src-tauri\target\x86_64-pc-windows-msvc\release\CreativeWorkspace-Laboratorio.exe"
if not exist "%app%" (
  echo Compila el laboratorio con npm.cmd run build:lab desde el repositorio.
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
