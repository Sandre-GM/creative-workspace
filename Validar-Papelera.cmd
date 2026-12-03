@echo off
setlocal
set "app=%~dp0src-tauri\target\x86_64-pc-windows-msvc\release\CreativeWorkspace-Laboratorio.exe"
if not exist "%app%" (
  echo Compila el laboratorio con npm.cmd run build:lab desde el repositorio.
  pause
  exit /b 1
)
echo Creative Workspace - comprobaciones del laboratorio con una muestra ficticia.
"%app%" --validar-papelera
