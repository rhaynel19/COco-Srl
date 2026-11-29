# CoCo S.R.L. - Sistema de Gestion Financiera e Inventario

Aplicacion web integral para gestionar productos, inventario, ventas al detalle y por mayor, ingresos, gastos, dashboard ejecutivo y reportes. El proyecto fue desarrollado para Trin Delta lize y utiliza React/TypeScript en el frontend y Node.js/Express/Prisma en el backend.

## Funcionalidades

- Dashboard ejecutivo con indicadores, filtros y graficos.
- Productos e inventario con entradas, salidas, ajustes y compras.
- Ventas de varios productos con impuestos, descuentos y margenes, con lectura de códigos de barras.
- Actualizacion atomica de inventario e ingresos al confirmar una venta.
- Ingreso y gastos manuales con categorias personalizadas.
- Anulaciones y devoluciones con trazabilidad.
- Reportes financieros y operativos exportables a Excel y PDF.
- Roles de Administrador, Operador y Consulta.
- Datos de demostracion ficticios claramente identificados.

## Tecnologias

- Frontend: React 18, TypeScript, Vite, Tailwind CSS y Recharts.
- Backend: Node.js, Express y Prisma.
- Base de datos: SQLite para desarrollo local.
- Exportacion: ExcelJS y PDFKit.
- Autenticacion: JWT y bcrypt.

## Requisitos

- Node.js 18 o superior.
- npm 9 o superior.
- Windows, macOS o Linux.

## Instalacion

Clonar el repositorio y ejecutar los siguientes comandos desde la raiz:

```bash
npm --prefix backend install
npm --prefix frontend install
```

Si el repositorio no incluye una base de datos de demostracion:

```bash
cd backend
copy .env.example .env
npm run prisma:generate
npm run prisma:push
npm run prisma:seed
cd ..
```

En Linux/macOS, crear el archivo `.env` con:

```bash
cd backend
cp .env.example .env
npm run prisma:generate
npm run prisma:push
npm run prisma:seed
cd ..
```

El backend crea automaticamente los usuarios base y la configuracion inicial al iniciarse.

## Variables de entorno

Archivo: `backend/.env`

```env
DATABASE_URL="file:./dev.db"
JWT_SECRET="replace-with-a-long-random-secret"
PORT=4000
CORS_ORIGIN="http://localhost:5173,http://127.0.0.1:5173"
```

No suba `.env`, contrasenas reales, claves privadas ni la base de datos local al repositorio.

## Ejecutar en desarrollo

### Forma sencilla en Windows

En una computadora con Windows y Node.js instalado, haga doble clic en:

```text
Abrir_Demo.bat
```

El archivo prepara la base de demostración, inicia el sistema y abre el navegador con acceso de Administrador. No es necesario escribir correos ni contraseñas ni usar dos terminales.

Si vuelve a ejecutar el archivo y el sistema ya está iniciado, simplemente abrirá el navegador.

Terminal 1 - Backend:

```bash
cd backend
npm run dev
```

Terminal 2 - Frontend:

```bash
cd frontend
npm run dev
```

Abrir:

- Aplicacion: http://localhost:5173
- API: http://localhost:4000
- Estado de la API: http://localhost:4000/api/health

## Usuarios demo

Todos los usuarios demo se crean automaticamente:

| Rol | Correo | Contrasena |
|---|---|---|
| Administrador | admin@cocosrl.do | Admin123! |
| Operador | operador@cocosrl.do | Operador123! |
| Consulta | consulta@cocosrl.do | Consulta123! |

La pantalla de inicio permite ingresar rapidamente por rol.

## Venta con lector de códigos

Registre el código de barras opcional de cada producto en **Productos e Inventario**. Un lector USB o Bluetooth que funcione como teclado se usa en **Ventas > Nueva Venta**: al escanear, el producto se agrega al carrito y las lecturas repetidas aumentan la cantidad. El cobro solo se registra al pulsar **Confirmar Venta**. También se puede escribir o escanear el código interno del producto.

## Como verificar el demo

1. Iniciar backend y frontend.
2. Abrir http://localhost:5173.
3. Ingresar con el usuario Administrador.
4. Revisar el Dashboard Ejecutivo.
5. Abrir Productos e Inventario y confirmar los productos ficticios.
6. Abrir Registro de Ventas y crear una venta nueva.
7. Confirmar que:
   - el inventario seleccionado disminuye;
   - aparece un ingreso automatico;
   - el margen y el costo se muestran correctamente;
   - el dashboard se actualiza.
8. Abrir Reportes y probar la consulta y exportacion a Excel o PDF.
9. Como Administrador, abrir Administracion y Demo para reiniciar o eliminar los datos ficticios.

Los datos de demostracion incluyen el prefijo `[DEMO]` en sus productos y descripciones. Reiniciar el demo elimina y vuelve a cargar solo los datos marcados como ficticios.

## Scripts disponibles

Backend:

```bash
npm --prefix backend run dev
npm --prefix backend run build
npm --prefix backend test
npm --prefix backend run prisma:generate
npm --prefix backend run prisma:push
npm --prefix backend run prisma:seed
```

Frontend:

```bash
npm --prefix frontend run dev
npm --prefix frontend run build
npm --prefix frontend run preview
```

## Compilacion de produccion

```bash
npm --prefix backend run build
npm --prefix frontend run build
```

El compilado del frontend queda en `frontend/dist`.

## Persistencia

En desarrollo, los datos se almacenan en `backend/prisma/dev.db`. No elimine este archivo si desea conservar operaciones reales o demo.

Para restaurar la base de demostracion sin borrar usuarios ni configuracion, use `Administracion y Demo > Reiniciar datos` o:

```bash
cd backend
npm run prisma:seed
```

## Integridad de operaciones

- Las ventas confirmadas actualizan inventario y finanzas dentro de una transaccion.
- Los importes se calculan con Decimal.js para evitar errores de redondeo.
- Las ventas sin stock requieren autorizacion administrativa.
- Las anulaciones generan movimientos inversos y conservan el historial.
- Las operaciones confirmadas no se eliminan: se anulan o devuelven.

## Publicacion

Antes de publicar:

1. Cambiar `JWT_SECRET` por una clave segura y aleatoria.
2. Actualizar `CORS_ORIGIN` con los dominios reales.
3. Configurar respaldos de la base de datos.
4. Ejecutar compilacion backend y frontend.
5. Ejecutar las pruebas del backend.
6. Confirmar que `.env`, `node_modules`, `dist` y archivos de base local no se incluyen en el commit.
