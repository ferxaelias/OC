# OC · Punto de venta

Caja e inventario para un comercio, con interfaz en español, HTML, CSS y JavaScript. El servidor Node.js guarda los datos en **Microsoft SQL Server**. Las terminales abiertas contra el mismo servidor reciben los cambios sin recargar la página.

## Abrir la caja

En Windows, haz doble clic en **`Iniciar OC.cmd`**. En el primer inicio, el lanzador instala las dependencias si faltan, prepara la base `OC_PuntoDeVenta` en `.\SQLEXPRESS` y abre **http://127.0.0.1:3100**. Mantén abierta la consola mientras uses OC. Si OC ya está en marcha, puedes abrir directamente la dirección en tu navegador.

Se crean dos cuentas con **contraseñas aleatorias distintas**, sin contraseñas de fábrica. En el Explorador de Windows, escribe `%LOCALAPPDATA%\OC-PuntoDeVenta` y abre `accesos-OC_PuntoDeVenta.txt`. Ese archivo pertenece al usuario de Windows que preparó la base; no está en la carpeta web ni en OneDrive. Guarda las claves en un gestor privado y entrega al empleado **solo la suya**. Puedes retirar el archivo una vez guardadas las claves. Volver a preparar la base no restablece cuentas ni inventario.

- **Administrador (`admin`):** enciende el sistema o pausa los cobros desde **Configuración**, administra el inventario con fotos, cobra, consulta estadísticas y puede abrir cualquier ticket del historial.
- **Empleado (`empleado`):** cobra, consulta existencias y revisa o imprime sus propios tickets. La API rechaza tanto la edición de productos como el acceso a tickets de otros usuarios.

Para probar ambos perfiles a la vez, abre uno en una ventana normal y el otro en una ventana privada u otro navegador. Dos pestañas normales comparten la sesión.

## Encender el sistema

Entra con **Administrador → Configuración → Encender sistema**. Cuando el estado indique **Encendido**, todas las cajas podrán cobrar de inmediato. El empleado no tiene acceso a este menú.

**Pausar cobros** pide confirmación y bloquea ventas nuevas sin borrar los tickets en preparación. El acceso, el inventario, el historial y la recuperación de tickets ya cobrados siguen disponibles. Estos botones controlan los cobros, no encienden ni apagan el equipo: para arrancar el servidor se usa `Iniciar OC.cmd`.

SQL Server recuerda el estado al cerrar y volver a abrir OC. Al instalar este control por primera vez, una caja sin ventas espera el primer encendido; si la tienda ya tenía ventas, continúa operando.

## Primera venta

El catálogo empieza vacío. Con `admin`, entra a **Inventario → Nuevo producto** e ingresa nombre, código, categoría, precio y existencias. Las categorías generales son **Comida, Ropa, Zapatos y Accesorios**; en Ropa y Zapatos la talla es obligatoria. En la ficha también puedes tomar una foto con la cámara o subir una imagen.

1. Entra a **Caja**. Pulsa una tarjeta de producto o usa **F2** para buscar. Un lector que escriba el código y envíe Enter agrega la unidad al ticket.
2. Ajusta las unidades y selecciona **Cobrar venta**. Para efectivo, ingresa lo recibido en MXN o pulsa **Exacto**; OC calcula el cambio. Para tarjeta, confirma primero el pago en tu terminal bancaria: OC solo lo registra.
3. Al confirmar, SQL Server guarda el ticket y descuenta las existencias como una única operación. Puedes imprimir el comprobante en ese momento o desde **Ventas**. Es un ticket interno, no una factura fiscal.

Los importes se registran siempre en **MXN** y se almacenan en centavos enteros. El selector **Moneda** de la barra superior convierte la visualización a USD, EUR y otras divisas según los tipos de cambio; en **Administrador → Monedas** puedes corregir cuántas unidades de cada moneda equivalen a un peso. El efectivo recibido y el cambio siempre se manejan en MXN.

## Estadísticas e historial

En **Administrador → Estadísticas**, elige **Diario, Semanal, Mensual o Anual**. Se compara el periodo seleccionado con el periodo calendario completo inmediatamente anterior; mientras el periodo está abierto, sus importes son los acumulados hasta el momento. Se muestran importe vendido, cantidad de tickets, unidades, ticket promedio y desglose de efectivo y tarjeta. Las semanas empiezan el lunes. Los límites de fecha se calculan en la zona local del servidor de OC, indicada en el informe, y se consultan contra las fechas UTC de SQL Server.

Usa **Anterior**, el selector de fecha o **Periodo actual** para navegar. **Ver tickets del periodo** abre las ventas con ese rango. En **Ventas**, el administrador tiene el archivo completo, paginado de 25 en 25, sin límite de antigüedad. Puede filtrar por fechas inclusivas, folio, operador o pago y reimprimir el comprobante. El empleado conserva acceso solo a sus últimos 100 tickets en la lista; no tiene acceso a los informes generales.

## Fotos y catálogo

En **Inventario → Nuevo producto** o **Editar**, usa **Tomar foto → Capturar foto** o **Elegir imagen**, revisa la vista previa y guarda. La cámara requiere permiso del navegador y HTTPS o localhost para vista en directo. En dispositivos compatibles también está disponible la captura nativa si no hay vista en directo. Puedes elegir un archivo si no hay cámara o no concedes el permiso. La foto es opcional.

La interfaz admite JPG, PNG y WebP de hasta 12 MB y 24 megapíxeles; los reduce antes de enviarlos. La API verifica y normaliza la imagen a JPEG (hasta 768 px por lado), sin los metadatos originales. Se guarda en SQL Server con el producto, sin servicios externos, y aparece en Caja e Inventario. Editar solo el precio o las existencias no quita la foto.

La preparación **no carga ejemplos** ni vuelve a vaciar catálogos existentes. Archivar retira artículos de la caja, conserva sus existencias y fotos, libera sus códigos de venta y no altera los tickets históricos. Para mantenimiento local, `npm.cmd run catalogo -- listar` muestra los artículos archivados; `npm.cmd run catalogo -- restaurar 7` restaura únicamente el ID indicado si su código original está libre. Tras cambios directos de mantenimiento, actualiza las cajas desde el indicador de conexión.

## Instalación y configuración

Requisitos: Windows x64, Node.js 22 o posterior (x64), SQL Server 2019 o posterior (Express sirve), y Microsoft ODBC Driver 18 for SQL Server de 64 bits. La primera instalación de paquetes requiere internet; la aplicación no necesita servicios externos ni fuentes remotas para funcionar.

Desde esta carpeta, en PowerShell:

```powershell
npm.cmd ci
npm.cmd run preparar
npm.cmd start
```

No abras `presentacion/index.html` como archivo: el navegador usa la API del servidor. Para otra instancia, crea `.env` a partir de `.env.example` y ajusta `OC_SQL_SERVIDOR`. `OC_SQL_BASE`, `OC_PUERTO` y `OC_HOST` también son configurables. OC usa autenticación integrada de Windows, no necesita una contraseña de `sa`.

La preparación inicial requiere permiso de creación de base y esquema. Para una instalación compartida, separa la cuenta de instalación de la de ejecución y concede a esta última solo los permisos necesarios en el esquema `oc`. Protege también la cuenta de Windows del servidor: los perfiles de OC controlan la aplicación, no el acceso directo al sistema operativo o a SQL Server.

Por defecto, OC escucha **solo en este equipo**. Para varias cajas, ejecuta **un solo proceso servidor**, configura el host y la red local y apunta todos los navegadores a la misma dirección. No expongas SQL Server a los equipos de caja. Fuera de localhost, usa HTTPS mediante un proxy que no almacene ni agrupe el flujo `/api/eventos` y activa `OC_COOKIE_SEGURA=si`. En producción, usa un certificado SQL válido y `OC_SQL_CONFIAR_CERTIFICADO=no`.

## Carpetas por capa

- `presentacion/`: interfaz. `index.html`, `css/` para estilos, `js/` para interacción y cliente API, `recursos/` para ilustraciones e iconos.
- `api/`: rutas HTTP, sesiones, validación de origen y canal de eventos en tiempo real (SSE).
- `negocio/`: autenticación, permisos, validación de productos y reglas de cobro.
- `datos/`: conexiones ODBC y consultas parametrizadas a SQL Server.
- `base-datos/`: esquema y procedimiento transaccional `oc.RegistrarVenta`. El antiguo catálogo de ejemplo no se ejecuta automáticamente.
- `scripts/` y `pruebas/`: preparación de la instalación y verificación automatizada. `servidor.js` arranca la aplicación y `config.js` centraliza la configuración.

## Consistencia de la caja

SQL Server calcula el total con los precios vigentes. Si cambió un precio o no queda stock, cancela la venta completa. Dos cajas no pueden vender la misma última unidad. Una edición de inventario desactualizada también se rechaza para no sobrescribir ventas recientes.

Cada cobro tiene una clave única. Si la venta se guardó pero se perdió la respuesta, **Verificar cobro** recupera el mismo ticket sin descontar de nuevo. El borrador y la operación pendiente se conservan en la pestaña, por usuario; usuarios, sesiones, inventario y ventas se guardan en SQL Server. No se registran ventas sin conexión.

Los eventos se emiten después de guardar los cambios realizados desde OC; al reconectarse, la interfaz vuelve a consultar los datos. Las ediciones manuales hechas fuera de OC en SQL Server no generan eventos.

## Pruebas

```powershell
npm.cmd test
npm.cmd run test:sql
npm.cmd run test:ui
```

`test:sql` y `test:ui` crean y usan exclusivamente la base `OC_PuntoDeVenta_Pruebas`. Comprueban permisos, cobros simultáneos, vueltas de efectivo, reintentos sin duplicados y sincronización entre usuarios. La prueba de interfaz usa Microsoft Edge en segundo plano y dos sesiones independientes, una con tamaño de pantalla móvil; para otro Chromium puedes configurar `OC_NAVEGADOR` con la ruta del ejecutable. Los datos de prueba quedan separados de la caja real.
