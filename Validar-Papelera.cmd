@echo off
setlocal
set "app=%~dp0bin\CreativeWorkspace.exe"
if not exist "%app%" set "app=%~dp0src-tauri\target\release\creative-workspace.exe"
if not exist "%app%" (
  echo Extrae todo el ZIP y abre Validar-Papelera.cmd desde su carpeta principal.
  pause
  exit /b 1
)
echo Creative Workspace 0.4.6 - comprobaciones previas con una muestra ficticia.
"%app%" --validar-papelera
