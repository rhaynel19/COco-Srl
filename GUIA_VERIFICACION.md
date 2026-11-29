# Guia paso a paso para verificar CoCo S.R.L.

Esta guia permite que otra persona instale el proyecto, ejecute las comprobaciones y revise las funciones principales. Los comandos estan escritos para PowerShell en Windows.

## 1. Requisitos

- Git.
- Node.js 18 o superior y npm 9 o superior.
- Acceso al repositorio de GitHub.

## 2. Descargar el proyecto

En PowerShell, reemplaza `<URL_DEL_REPOSITORIO>` por la URL compartida por el equipo:

```powershell
git clone <URL_DEL_REPOSITORIO>
Set-Location .\<carpeta-del-proyecto>
```

## 3. Instalar y preparar la base de datos local

Desde la carpeta raiz del proyecto:

```powershell
Copy-Item backend\.env.example backend\.env
npm --prefix backend install
npm --prefix frontend install
npm --prefix backend run prisma:generate
npm --prefix backend run prisma:push
npm --prefix backend run prisma:seed
```

La configuracion de ejemplo usa una base de datos SQLite local. No reemplaces las credenciales de demostracion por credenciales reales ni compartas el archivo `backend\.env`.

## 4. Ejecutar las comprobaciones automatizadas

Desde la carpeta raiz, ejecuta:

```powershell
npm --prefix backend test
npm --prefix backend run build
npm --prefix frontend run build
```

Verifica que los comandos terminen sin errores. Si alguno falla, guarda el texto del error para compartirlo con quien mantiene el proyecto.

## 5. Iniciar la aplicacion

Abre dos terminales de PowerShell en la carpeta raiz.

Terminal 1 - API:

```powershell
npm --prefix backend run dev
```

Terminal 2 - aplicacion web:

```powershell
npm --prefix frontend run dev
```

Abre `http://localhost:5173` en el navegador. Comprueba que la API responda visitando `http://localhost:4000/api/health`.

## 6. Revisar las funciones principales

1. Inicia sesion con una de las cuentas de demostracion indicadas en `README.md`.
2. Revisa el dashboard y confirma que muestra indicadores.
3. Abre Productos e Inventario y comprueba que aparecen registros identificados como demostracion.
4. Crea una venta de demostracion y confirma que se actualiza el inventario y aparece el ingreso correspondiente.
5. Revisa los reportes y, si esta disponible, prueba la exportacion a Excel o PDF.
6. Comprueba las vistas de finanzas y los permisos de los roles disponibles.
7. No uses informacion personal, financiera ni credenciales reales durante la verificacion.

## 7. Compartir los resultados por Drive

Prepara una carpeta con:

- Esta guia.
- Capturas de pantalla sin datos personales ni secretos.
- El resultado de las pruebas y compilaciones, incluyendo cualquier error.
- Una breve lista de pasos realizados y el navegador/sistema operativo utilizados.

Sube esos archivos a Drive y concede acceso de lector a las personas que deban revisar el proyecto. Comparte el enlace de Drive por el canal acordado. No subas `backend\.env`, bases de datos locales, carpetas `node_modules` ni archivos con datos reales.
