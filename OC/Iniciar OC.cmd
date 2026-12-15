@echo off
setlocal
cd /d "%~dp0"
set "instalar="
for %%p in (express sharp) do if not exist "node_modules\%%p\package.json" set "instalar=si"
if defined instalar (
  call npm.cmd ci --omit=dev --no-fund --no-audit
  if errorlevel 1 goto fallo
)
node scripts\preparar.js
if errorlevel 1 goto fallo
node servidor.js --abrir
if not errorlevel 1 exit /b 0
:fallo
echo No se pudo iniciar OC. Revisa el mensaje anterior.
pause
exit /b 1
