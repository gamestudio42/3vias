@echo off
rem Opens the game in the browser: double-click this file.
rem "jogar.cmd showroom" opens the vehicle showroom; "jogar.cmd showroom van" opens one type.
cd /d "%~dp0"
if not exist node_modules (
  echo Instalando os pacotes, so na primeira vez...
  call pnpm install || goto :fail
)
set "PAGE=/"
if /i "%~1"=="showroom" (
  set "PAGE=/showroom.html?k=patrol"
  if not "%~2"=="" set "PAGE=/showroom.html?k=%~2"
)
echo Tres Vias: abrindo http://localhost:5299%PAGE%  (feche esta janela para parar)
call pnpm --filter @tres-vias/game exec vite --open "%PAGE%"
goto :eof
:fail
echo Falhou. Veja a mensagem acima.
pause
