# Fina Administración

Aplicación web en Next.js 16, MySQL y Prisma ORM 7.10.1. Los módulos implementados son **Clientes**, **Ventas** e **Inventario**; los demás se irán desarrollando a partir de sus videos.

## Requisitos

- Node.js 24 o compatible con Next.js 16.
- MySQL o MariaDB en ejecución.
- Base de datos vacía llamada `fina_admin` (o ajusta el nombre en la conexión).

## Configuración local

1. Crea la base de datos en MySQL:

   ```sql
   CREATE DATABASE fina_admin CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   ```

2. Copia `.env.example` a `.env` y ajusta `DATABASE_URL`:

   ```env
   DATABASE_URL="mysql://USUARIO:CLAVE@127.0.0.1:3306/fina_admin"
   ```

   Codifica los caracteres especiales de usuario o contraseña como URL-encoding.

3. Genera el cliente Prisma y aplica la migración:

   ```bash
   npm install
   npm run db:generate
   npm run db:migrate -- --name init
   ```

4. Inicia el servidor:

   ```bash
   npm run dev
   ```

   Abre http://localhost:3000.

## Módulo Clientes

Incluye indicadores de clientes activos/inactivos, búsqueda, filtro por estado, paginación, alta/edición/eliminación, importación CSV y exportación CSV. El historial de compras se conectará al implementar el módulo Ventas.

CSV de importación: encabezados `Nombre`, `Cédula`, `Teléfono`, `Correo`, `Dirección`. Se aceptan separadores coma o punto y coma; cada archivo puede incluir hasta 500 clientes.

## Módulo Ventas

Incluye catálogo de solo lectura, filtros por categoría y ubicación, búsqueda, carrito, selección opcional de cliente, cotización imprimible y registro de ventas con resumen e impresión en Carta, 80 mm o 58 mm. Acepta pagos mixtos: efectivo en bolívares o USD, y tarjeta o transferencia en bolívares; los importes deben cubrir exactamente el total convertido a la tasa BCV (sin vuelto). Las ventas almacenan el detalle de pagos junto con una instantánea del precio, la tasa y los totales; al confirmar, la existencia de productos no marcados como servicio se valida y descuenta dentro de una transacción.

La tasa USD oficial se consulta desde [DolarAPI](https://ve.dolarapi.com/v1/dolares/oficial), usando el promedio. Si la tasa no está disponible, no se permite registrar una venta. El catálogo depende del módulo Inventario y no se crean productos desde Ventas.

## Módulo Inventario

Administra productos, materias primas, servicios y recetas/combos; consulta existencias, costos, precios, categorías y ubicaciones. Incluye alta y edición de productos, importación CSV de hasta 500 productos, descarga de reportes, ingresos y salidas de existencia, traslado de ubicación, fabricación de recetas, y consulta del historial de movimientos. Las ventas descuentan las existencias dentro de su transacción y quedan registradas en ese historial.

El CSV requiere los encabezados `Nombre`, `Costo unitario USD`, `Precio USD` y `Cantidad`; también admite `SKU`, `Categoría`, `Ubicación`, `Tipo` y `Unidad`. Los nuevos productos con existencia inicial generan un movimiento de ingreso. Las recetas se crean desde el formulario para especificar sus ingredientes.

Los traslados cambian la ubicación del producto completo y conservan la existencia total; el modelo actual mantiene una ubicación por producto. La tasa oficial de dólar y euro se consulta sin caché desde [DolarAPI USD](https://ve.dolarapi.com/v1/dolares/oficial) y [DolarAPI EUR](https://ve.dolarapi.com/v1/euros/oficial), usando el campo `promedio`. No se usan tasas de respaldo.

## Verificación

```bash
npm test
npm run lint
npx tsc --noEmit
```
