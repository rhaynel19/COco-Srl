@echo off
setlocal
cd /d "%~dp0"

echo ===============================================
echo  CoCo S.R.L. - Apertura sencilla del demo
echo ===============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo ERROR: Node.js no esta instalado.
  echo Instala Node.js 18 o superior y vuelve a abrir este archivo.
  pause
  exit /b 1
)

if not exist "backend\.env" (
  copy "backend\.env.example" "backend\.env" >nul
)

if not exist "backend\node_modules" (
  echo Instalando componentes del sistema...
  call npm --prefix backend install
  if errorlevel 1 goto error
)

if not exist "frontend\node_modules" (
  echo Instalando componentes de la pantalla...
  call npm --prefix frontend install
  if errorlevel 1 goto error
)

echo Preparando la base de demostracion...
call npm --prefix backend run prisma:generate
if errorlevel 1 goto error
call npm --prefix backend run prisma:push
if errorlevel 1 goto error
call npm --prefix backend run prisma:seed
if errorlevel 1 goto error

powershell -NoProfile -Command "try { (Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 'http://localhost:4000/api/health').StatusCode -eq 200 } catch { exit 1 }" >nul 2>&1
if errorlevel 1 (
  echo Iniciando el sistema...
  start "CoCo S.R.L. - Sistema" cmd /k "cd /d ""%~dp0backend"" && npm run dev"
)

powershell -NoProfile -Command "try { (Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 'http://localhost:5173').StatusCode -eq 200 } catch { exit 1 }" >nul 2>&1
if errorlevel 1 (
  echo Iniciando la pantalla...
  start "CoCo S.R.L. - Pantalla" cmd /k "cd /d ""%~dp0frontend"" && npm run dev"
)

echo Esperando a que el demo este listo...
set /a attempts=0
:wait
set /a attempts+=1
powershell -NoProfile -Command "try { $a=(Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 'http://localhost:4000/api/health').StatusCode; $b=(Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 'http://localhost:5173').StatusCode; if($a -eq 200 -and $b -eq 200){exit 0}; exit 1 }" >nul 2>&1
if not errorlevel 1 goto ready
if %attempts% geq 30 goto timeout
timeout /t 1 >nul
goto wait

:ready
echo Abriendo el navegador...
start "" "http://localhost:5173/?demo=admin"
echo.
echo El demo esta listo. Puede cerrar esta ventana.
timeout /t 3 >nul
exit /b 0

:timeout
echo.
echo El sistema tardó demasiado en iniciar.
echo Cierra las ventanas del sistema y vuelve a ejecutar Abrir_Demo.bat.
pause
exit /b 1

:error
echo.
echo No se pudo preparar el demo. Revisa el mensaje anterior.
pause
exit /b 1
