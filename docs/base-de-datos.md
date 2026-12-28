# Base de datos de BigBan

Guía de cómo está organizada la base de datos, qué guarda cada tabla, qué parte del sistema la escribe y la lee, y qué problemas conocidos tiene.

- **Motor:** PostgreSQL 16, con TypeORM desde el backend NestJS.
- **Fuente de verdad del esquema:** las migraciones en `backend/src/database/migrations`. Las entidades (`*.entity.ts`) describen el mismo esquema en código.
- **Última revisión:** 17 de diciembre de 2026, con las migraciones `EsquemaInicial`, `AuditoriaAdmin`, `ModeracionProductos`, `PedidosComprador`, `TrazabilidadYComisiones`, `SolicitudesServicio` y `TiendaAbierta`. Actualizado el 27 de diciembre de 2026 con `FacturasSriNotaCredito` (notas de crédito en `facturas_sri`) y `PasarelaPagos` (tabla `pagos`, `pedidos.checkout_id`).

> **Regla del equipo:** cada pull request que agregue una migración debe actualizar también este documento (tabla, diagrama y, si aplica, la sección de problemas conocidos).

## Índice

1. [Cómo trabajar con la base](#1-cómo-trabajar-con-la-base)
2. [Diagrama general](#2-diagrama-general)
3. [Mapa rápido: quién usa cada tabla](#3-mapa-rápido-quién-usa-cada-tabla)
4. [Tablas por dominio](#4-tablas-por-dominio)
5. [Flujos de estado](#5-flujos-de-estado)
6. [Reglas de negocio que dependen de la base](#6-reglas-de-negocio-que-dependen-de-la-base)
7. [Problemas conocidos](#7-problemas-conocidos)
8. [Convenciones para cambios nuevos](#8-convenciones-para-cambios-nuevos)

---

## 1. Cómo trabajar con la base

Todos los comandos se ejecutan dentro de `backend/`. Las credenciales se leen del `.env` de la raíz (`DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`).

| Para… | Comando |
|---|---|
| Crear o actualizar las tablas | `npm run migration:run` |
| Ver qué migraciones están aplicadas | `npm run migration:show` |
| Generar una migración tras cambiar una entidad | `npm run migration:generate src/database/migrations/NombreDelCambio` |
| Deshacer la última migración | `npm run migration:revert` |
| Cargar datos de demostración | `npm run seed` |

- `synchronize` está desactivado por defecto. Solo se activa con `DB_SYNCHRONIZE=true` y nunca en producción. No lo usen para cambios que se van a subir: generen la migración.
- En producción las migraciones pendientes se aplican solas al arrancar (`migrationsRun`).
- Si su base local se creó antes con `synchronize`, `npm run migration:run` funciona igual: la migración inicial detecta las tablas y solo se registra. **No usen `--fake`**, porque marcaría como aplicadas también las migraciones posteriores sin crearlas.

### Datos del seed

`npm run seed` crea, si no existen:

| Dato | Detalle |
|---|---|
| Usuarios | `admin@bigban.com` (administrador), `vendedor@bigban.com` (vendedor), `comprador@bigban.com` (comprador). Contraseña: `SEED_PASSWORD` del `.env` o una aleatoria que se muestra una sola vez. |
| Categorías | Frutas, Verduras |
| Plan | Básico (10 USD, 30 días, 10 productos, 5 % de comisión) |
| Vendedor | Perfil de vendedor, tienda aprobada "Mi Tienda" y suscripción activa al plan "Básico" por 30 días para `vendedor@bigban.com` |
| Productos | Manzana, Pera y Plátano, publicados, IVA 0 % |

El seed no se ejecuta con `NODE_ENV=production`.

---

## 2. Diagrama general

Líneas continuas: relación con clave foránea real en la base. Líneas punteadas: relación solo "lógica" (la columna guarda el ID, pero la base no la valida). Ver [problemas conocidos](#7-problemas-conocidos).

```mermaid
erDiagram
    usuarios ||--o| perfiles_vendedor : "tiene (si es vendedor)"
    usuarios ||--o{ tiendas : "es dueño de"
    usuarios ||--o{ pedidos : "compra"
    usuarios |o--o{ auditoria_admin : "registra (admin)"
    usuarios |o--o{ productos : "revisa (admin)"

    perfiles_vendedor ||--o{ productos : "publica"
    perfiles_vendedor ||--o{ solicitudes_actualizacion_perfil : "pide cambios"
    perfiles_vendedor ||--o{ solicitudes_historia_producto : "propone"
    perfiles_vendedor ||--o{ facturas_sri : "emite"

    productos ||--o| producto_detalles : "detalle (sin uso)"
    productos ||--o{ solicitudes_historia_producto : "tiene historia"
    categorias |o..o{ productos : "categoria_id (sin FK)"

    tiendas ||--o{ pedidos : "recibe"
    tiendas ||--o{ suscripciones_vendedores : "contrata"
    tiendas ||--o{ liquidaciones_comision : "liquida"
    tiendas ||--o{ solicitudes_servicio : "recibe"
    usuarios ||--o{ solicitudes_servicio : "solicita"
    productos |o--o{ solicitudes_servicio : "servicio_id (SET NULL)"
    planes_suscripcion |o..o{ suscripciones_vendedores : "plan_id (sin FK)"

    pedidos ||--o{ detalle_pedidos : "contiene"
    pedidos ||--o| liquidaciones_comision : "genera al entregarse"
    pedidos |o--o| pagos : "pedido_id (RESTRICT, nulo hasta crear el pedido)"
    productos |o--o{ detalle_pedidos : "productoId (SET NULL)"
    pedidos |o..o| facturas_sri : "pedido_id (sin FK)"

    productos |o..o{ historias_productos : "producto_id (sin FK)"
```

El vendedor aparece en **dos** lugares: `tiendas.vendedor_id` apunta al **usuario**, y `productos.vendedor_id` apunta al **perfil de vendedor**. Para ir de un producto a su tienda hay que pasar por el usuario:

```
productos.vendedor_id → perfiles_vendedor.id
perfiles_vendedor.usuario_id → usuarios.id
tiendas.vendedor_id → usuarios.id
```

---

## 3. Mapa rápido: quién usa cada tabla

| Tabla | Entidad (archivo) | Escribe | Lee |
|---|---|---|---|
| `usuarios` | `User` (`modules/users/entities/user.entity.ts`) | Registro (`POST /auth/registro`), admin cambia estado, seed | Login, validación del JWT, panel admin |
| `perfiles_vendedor` | `PerfilVendedorEntity` (`modules/seller/entities`) | Vendedor al configurar su tienda (`POST /vendedor/tienda`), seed | Módulo vendedor, SRI |
| `tiendas` | `Tienda` (`entities/tienda.entity.ts`) | Vendedor al configurar su tienda, seed; admin cambia estado | Panel admin, vendedor (bloqueo por suspensión), catálogo público (datos públicos de la tienda) |
| `categorias` | `Categoria` (`entities/categoria.entity.ts`) | Panel admin, seed | Panel admin, vendedor, catálogo público (`GET /catalogo/categorias`) |
| `productos` | `ProductoEntity` (`modules/seller/entities/product.entity.ts`) | Vendedor (`/vendedor/productos`, pausa), admin (moderación), pedidos (descuentan stock al crearse y lo devuelven al cancelarse), seed | Vendedor, admin (moderación y conteos), catálogo |
| `producto_detalles` | `ProductoDetalle` | Nadie | Nadie |
| `solicitudes_historia_producto` | `SolicitudHistoriaEntity` (`modules/seller/entities`) | Vendedor (`/vendedor/historias`) | Vendedor |
| `historias_productos` | `HistoriaProducto` (`entities/historia-producto.entity.ts`) | Nadie (solo el admin cambia su estado) | Panel admin (moderación) |
| `solicitudes_actualizacion_perfil` | `SolicitudPerfilEntity` (`modules/seller/entities`) | Vendedor (`POST /vendedor/perfil/solicitud-cambio`) | Vendedor |
| `pedidos` | `Pedido` (`entities/pedido.entity.ts`) | Comprador (`POST /comprador/pedidos`, cancelar), vendedor (`/vendedor/pedidos`: avanzar estado, cancelar), admin (cancelar) | Comprador (sus pedidos), vendedor (los de su tienda), panel admin |
| `detalle_pedidos` | `DetallePedido` (`entities/detalle-pedido.entity.ts`) | Comprador, al crear el pedido | Comprador, vendedor, admin; al cancelar, para devolver stock |
| `planes_suscripcion` | `PlanSuscripcion` | Seed | Vendedor (`GET /vendedor/tienda`), panel admin (suscripciones y comisiones), pedidos |
| `suscripciones_vendedores` | `SuscripcionVendedor` | Seed, panel admin (al aprobar tienda) | Vendedor (`GET /vendedor/tienda`), panel admin, pedidos (cálculo de comisión) |
| `solicitudes_servicio` | `SolicitudServicio` (`entities/solicitud-servicio.entity.ts`) | Comprador (`POST /comprador/solicitudes-servicio`, cancelar), prestador (`/vendedor/solicitudes-servicio`: aceptar, rechazar, completar, cancelar) | Comprador (las suyas), prestador (las de su tienda) |
| `liquidaciones_comision` | `LiquidacionComision` (`entities/liquidacion-comision.entity.ts`) | Pedidos (automático al pasar a `COMPLETADO`), panel admin (`PATCH /admin/commissions/:id/liquidate`) | Panel admin (`GET /admin/commissions`) |
| `pagos` | `Pago` (`modules/pagos/entities/pago.entity.ts`) | Checkout (`POST /comprador/pedidos`: preautoriza la tarjeta o registra el cobro contra entrega), cambios de estado del pedido (capturar, liberar, anular, reembolsar), cron de pagos, admin (conciliar diferencias) | Comprador, vendedor y admin (campo `pago` de cada pedido), `GET /admin/pagos` |
| `facturas_sri` | `FacturaSriEntity` (`modules/seller/sri/entities`) | SRI (`POST /sri/facturas/emitir-prueba`) | SRI (`GET /sri/facturas`) |
| `servicios` | `Servicio` (`entities/servicio.entity.ts`) | Nadie | Nadie |
| `auditoria_admin` | `AuditoriaAdmin` (`entities/auditoria-admin.entity.ts`) | Panel admin (cada acción) | Panel admin (`GET /admin/audit`) |
| `migrations` | — (la crea TypeORM) | `migration:run` | TypeORM |

"Nadie" significa que ningún endpoint ni servicio del backend escribe esa tabla hoy: solo tiene datos si los carga el seed o alguien a mano.

---

## 4. Tablas por dominio

Formato de cada tabla: columnas importantes (no todas), restricciones y notas. Los montos usan `numeric(10,2)` salvo donde se indica.

### 4.1 Usuarios y acceso

#### `usuarios`
Todas las personas que usan el sistema: compradores, vendedores y administradores.

| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid | PK |
| `numero_cedula` | varchar | Único. El registro valida el dígito verificador. |
| `email` | varchar | Único. Se usa para el login. |
| `password` | varchar | Hash bcrypt. La entidad lo marca `select: false`: nunca sale en una consulta salvo que se pida explícitamente. |
| `rol` | enum `comprador`, `vendedor`, `administrador` | El registro público solo acepta `comprador` o `vendedor`. Los administradores se crean por seed. |
| `estado` | enum `activo`, `inactivo`, `pendiente`, `suspendido` | Solo `activo` puede iniciar sesión. El JWT se revalida en cada petición, así que suspender a alguien lo saca al instante. |
| `fecha_consentimiento_lopdp` | timestamp | Cuándo aceptó la política de privacidad (LOPDP). |

### 4.2 Vendedores y tiendas

#### `perfiles_vendedor`
Datos fiscales y de contacto del vendedor. Uno por usuario (`usuario_id` único). Es lo que usan el módulo del vendedor y la facturación del SRI.

| Columna | Notas |
|---|---|
| `usuario_id` | FK a `usuarios`, única. Borrar el usuario borra el perfil. |
| `identificacion_fiscal` | RUC o cédula, única, máx. 13. |
| `establecimiento`, `punto_emision` | Para la numeración de facturas del SRI (por defecto `001`). |
| `obligado_contabilidad`, `contribuyente_rimpe` | Datos tributarios para el XML de la factura. |
| `es_editable` | Existe en la tabla pero ningún código la usa todavía. Los cambios sensibles del perfil pasan por `solicitudes_actualizacion_perfil`. |

#### `tiendas`
La tienda pública del vendedor, la que aprueba o suspende el administrador.

| Columna | Notas |
|---|---|
| `vendedor_id` | FK a **`usuarios`** (no al perfil). Borrar el usuario borra la tienda. |
| `estado` | enum `pendiente`, `aprobado`, `suspendido`. Solo las tiendas `aprobado` muestran productos en el catálogo. |
| `abierta` | boolean, `true` por defecto. Interruptor "Tienda abierta" del vendedor (`PATCH /vendedor/tienda/abierta`). Cerrada, sus productos y servicios siguen en el catálogo (marcados como cerrados), pero los pedidos y las solicitudes de servicio nuevos responden 409. Es independiente de `estado`, que controla el administrador. |
| `ruc`, `nombre_comercial`, `email_comercial`… | Repiten datos que también están en `perfiles_vendedor` (problema P3). |

#### `solicitudes_actualizacion_perfil`
Pedido del vendedor para cambiar un dato sensible de su perfil (por ejemplo el RUC), que debe aprobar el administrador.

| Columna | Notas |
|---|---|
| `vendedor_id` | FK a `perfiles_vendedor`. |
| `campo_a_modificar`, `valor_actual`, `nuevo_valor`, `justificacion` | `valor_actual` lo toma el servidor de la base, nunca del cliente. |
| `estado` | enum `PENDIENTE`, `APROBADA`, `RECHAZADA`. |
| `respuesta_admin` | Respuesta del administrador. |

El panel admin todavía no lee esta tabla (problema P4).

#### `planes_suscripcion` y `suscripciones_vendedores`
Planes que contrata una tienda (precio mensual, límite de productos, % de comisión) y la suscripción vigente de cada tienda.

- `suscripciones_vendedores.tienda_id`: FK a `tiendas`.
- `suscripciones_vendedores.plan_id`: varchar **sin FK** a `planes_suscripcion`.
- `estado`: enum `activa`, `vencida`, `cancelada`.
- En `planes_suscripcion`, `precioMensual` y `comisionPorcentaje` son `numeric` sin escala fija.
- El límite de productos y la comisión todavía no se aplican en ningún lado.

### 4.3 Catálogo

#### `productos`
Productos y servicios que ofrece cada vendedor. Es la tabla central del catálogo del comprador.

| Columna | Tipo | Notas |
|---|---|---|
| `vendedor_id` | uuid | FK a **`perfiles_vendedor`**. Borrar el perfil borra sus productos. |
| `categoria_id` | varchar(100) | Guarda el `id` de `categorias` como texto, **sin FK**. Por defecto `'cat-general'`, que no existe en `categorias`. |
| `categoria_nombre` | varchar | Copia del nombre de la categoría. |
| `precio` | numeric(10,2) | **Sin IVA.** |
| `tarifa_iva` | integer | `0` (alimentos en estado natural, Art. 55 LRTI) o `15`. Por defecto 15. La entidad expone `precioConIva` calculado. |
| `tipo` | enum `PERECIBLE`, `NO_PERECIBLE`, `SERVICIO` | Define qué columnas aplican (abajo). |
| `estado` | enum | Ver [flujo del producto](#producto). |
| `pausado` | boolean | El vendedor lo ocultó del catálogo sin perder la aprobación. Solo aplica a productos `PUBLICADO` o `AGOTADO`. |
| `revisado_por`, `fecha_revision` | uuid, timestamptz | Administrador que hizo la última revisión (aprobar, rechazar o retirar) y cuándo. FK a `usuarios` con `SET NULL`. |
| `stock` | integer, nulo | `NULL` = stock ilimitado (por ejemplo, servicios). `0` = agotado. |
| `fecha_caducidad` | date | Solo perecibles. El vendedor no puede guardar uno vencido. |
| `duracion_servicio`, `modalidad_servicio`, `cupos_diarios` | | Solo servicios. |
| `motivo_rechazo` | text | Lo escribe el admin al rechazar o retirar; el vendedor lo ve. Se limpia cuando el vendedor corrige el producto y lo reenvía. |

Visibilidad para el comprador: ver la [regla del catálogo](#61-qué-productos-ve-el-comprador).

#### `categorias`
Categorías del catálogo que administra el admin.

| Columna | Notas |
|---|---|
| `nombre` | Único. |
| `activa` | Si es `false`, sus productos no se ven en el catálogo y el vendedor no puede asignarle productos nuevos. |

#### `producto_detalles`
Ficha técnica opcional (marca, garantía, dimensiones…), uno a uno con `productos`. **No la usa ningún módulo** (problema P8).

### 4.4 Historias de producto

Hay **dos tablas** para lo mismo (problema P1):

| | `solicitudes_historia_producto` | `historias_productos` |
|---|---|---|
| Quién escribe | El vendedor (`POST /vendedor/historias`) | Nadie |
| Quién lee | El vendedor | El panel admin (`GET /admin/stories`, moderación) |
| Claves foráneas | `producto_id` → `productos`, `vendedor_id` → `perfiles_vendedor` | Ninguna (`producto_id` y `vendedor_id` son varchar) |
| Estados | `EN_REVISION`, `PUBLICADA`, `RECHAZADA` | Iguales |

Las historias que envía el vendedor **no le llegan al administrador** para moderar.

### 4.5 Pedidos

#### `pedidos`
Una compra de un comprador **a una sola tienda**. Si el carrito trae productos de varias tiendas, `POST /comprador/pedidos` crea un pedido por tienda en la misma transacción.

| Columna | Notas |
|---|---|
| `numero_pedido` | Único, legible para el usuario: `PED-` + la secuencia `pedidos_numero_seq` con 6 dígitos (`PED-000042`). |
| `tienda_id` | FK a `tiendas` con `RESTRICT`: no se puede borrar una tienda con pedidos. |
| `comprador_id` | FK a `usuarios` con `RESTRICT`: no se puede borrar un usuario con pedidos. |
| `nombre_cliente`, `identificacion_cliente`, `email_cliente`, `telefono_cliente`, `direccion_entrega` | Copia de los datos de facturación y entrega en el momento de la compra. El email sale de la cuenta, no del formulario. El panel admin no los muestra (datos personales). |
| `subtotal`, `monto_iva`, `costo_envio`, `descuento`, `total` | numeric(10,2), calculados en el backend (sección 6.2). El frontend nunca envía montos. |
| `checkout_id` | uuid, nulo en pedidos anteriores a la pasarela. Índice único con `tienda_id` (`UQ_pedidos_checkout_tienda`): una confirmación del checkout crea como máximo un pedido por tienda (BR-04). |
| `medio_pago` | `tarjeta` (pasarela, hoy con proveedor simulado), `efectivo` o `transferencia`. |
| `notas` | Indicaciones del comprador para la entrega. Opcional. |
| `estadoPedido` | enum, ver [flujo del pedido](#pedido). La columna está en camelCase. |
| `estadoPago` | enum `pendiente`, `pagado`, `rechazado`, `reembolsado`, `anulado`. Es un **resumen** del pago: lo actualiza el módulo de pagos según el estado de `pagos.estado` (ver `pagos`). En pedidos sin fila en `pagos` (anteriores a la pasarela) sigue pasando a `pagado` al marcar `COMPLETADO`. |
| `motivo_cancelacion`, `cancelado_por` | Se llenan al cancelar. `cancelado_por`: `comprador`, `vendedor` o `admin`. |
| `historial_estados` | `jsonb` (`[]` por defecto). Guarda cada transición `{ estado, fecha, actor, nota?, evidenciaUrl? }`. Para pasar a `COMPLETADO` exige `evidenciaUrl` (foto de entrega). |

#### `liquidaciones_comision`
Registro interno de la comisión facturada por la plataforma al comercio cuando un pedido pasa a `COMPLETADO` (uno a uno con `pedidos`, idempotente por `pedido_id`).

| Columna | Notas |
|---|---|
| `numero_factura_plataforma` | Único, legible: `COM-` + secuencia `comisiones_numero_seq` (`COM-000001`). |
| `pedido_id` | FK única a `pedidos` con `RESTRICT`. |
| `tienda_id` | FK a `tiendas` con `RESTRICT`. |
| `monto_bruto_pedido`, `porcentaje_comision`, `monto_comision`, `monto_neto_comercio` | `numeric(10,2)` (y `numeric(5,2)` para el porcentaje). El porcentaje sale del `PlanSuscripcion` activo de la tienda o `10.00` por defecto. |
| `emisor_factura_cliente` | enum `COMERCIO` (tienda con RUC de 13 dígitos) o `PLATAFORMA_TERCEROS`. |
| `estado_liquidacion` | enum `PENDIENTE` o `LIQUIDADO` (cuando administración concilia el pago con el comercio). |
| `fecha_emision`, `fecha_liquidacion` | `timestamptz`. |

#### `pagos`
El pago de cada pedido, con la máquina de estados del diagrama 5.2 de User Flows v2 (ver `docs/pagos.md`). Con tarjeta, la fila se crea **antes** del pedido (preautorización) y se enlaza al crearlo; los intentos rechazados quedan sin `pedido_id`.

| Columna | Notas |
|---|---|
| `pedido_id` | FK a `pedidos` con `RESTRICT`, nula hasta que el pedido existe. |
| `checkout_id`, `intento` | Checkout del comprador y número de intento (máximo 3 rechazados, N2). |
| `metodo`, `proveedor` | `tarjeta` + `simulado`, o `efectivo`/`transferencia` + `manual`. |
| `estado` | enum `pagos_estado_enum`: `PENDIENTE`, `EN_VERIFICACION`, `RECHAZADO`, `AUTORIZADO`, `LIBERADO`, `CAPTURADO_PARCIAL`, `CAPTURADO`, `REEMBOLSADO`, `POR_COBRAR`, `COBRADO`, `CON_DIFERENCIA`, `ANULADO`, `CONCILIADO`. |
| `monto`, `monto_capturado`, `monto_reembolsado` | numeric(10,2). `monto` es el total del pedido. |
| `paga_con`, `monto_cobrado` | Efectivo: con cuánto paga el cliente y lo que el vendedor declara haber cobrado al entregar. |
| `clave_idempotencia` | Única: `checkout:intento:tienda`. Es la clave que recibe el proveedor, para que un reintento nunca cobre dos veces. |
| `referencia_proveedor`, `autorizacion_vence`, `motivo_rechazo`, `escenario_prueba` | Datos del proveedor; `escenario_prueba` solo lo usa el proveedor simulado. |
| `historial` | `jsonb` con cada transición `{ estado, fecha, nota? }`. |

#### `detalle_pedidos`
Las líneas de un pedido. Se borran junto con su pedido (`CASCADE`).

| Columna | Notas |
|---|---|
| `pedidoId` | FK a `pedidos` con `CASCADE`. |
| `productoId` | uuid, FK a `productos` con `SET NULL`: la línea sobrevive aunque el producto desaparezca. |
| `nombreProducto`, `unidad_medida`, `precioUnitario`, `tarifa_iva` | Copia del producto al momento de la compra, para que el pedido no cambie si después cambia el producto. `precioUnitario` es **sin IVA**. |
| `subtotal`, `descuento`, `valor_iva` | numeric(10,2). `subtotal` = `precioUnitario × cantidad`, antes del descuento. El IVA se calcula sobre `subtotal − descuento`. |

Con `tarifa_iva` y `valor_iva` por línea se puede armar la factura del SRI de un pedido antiguo sin depender del producto actual.

#### Endpoints

| Endpoint | Rol | Qué hace |
|---|---|---|
| `POST /comprador/pedidos` | comprador | Crea los pedidos del carrito (`items`, `facturacion`, `medioPago`, `checkoutId`, `escenarioPrueba` con tarjeta, `pagaCon` en efectivo, `cupon`, `notas`). Valida que cada producto siga visible en el catálogo y tenga stock, cobra según `docs/pagos.md` y descuenta el stock. Reenviar el mismo `checkoutId` devuelve los pedidos ya creados. |
| `GET /comprador/pedidos/validar-cupon` | comprador | Valida `HORIZONTE10` (subtotal mínimo \$10,00 y primer pedido no cancelado del usuario). |
| `GET /comprador/pedidos`, `GET /comprador/pedidos/:id` | comprador | Solo sus pedidos (incluye `historialEstados`). |
| `PATCH /comprador/pedidos/:id/cancelar` | comprador | Solo si sigue `PENDIENTE`. Devuelve el stock. |
| `GET /vendedor/pedidos?estado=` | vendedor | Pedidos de su tienda (incluye `historialEstados`). |
| `PATCH /vendedor/pedidos/:id/estado` | vendedor | Avanza **un** paso (`{ estado, nota?, evidenciaUrl?, montoCobrado? }`). Pasar a `COMPLETADO` exige `evidenciaUrl` (y `montoCobrado` en efectivo o transferencia), genera la fila en `liquidaciones_comision` y cierra el pago (captura o conciliación). |
| `PATCH /vendedor/pedidos/:id/cancelar` | vendedor | Desde `PENDIENTE` hasta `LISTO`, con `motivo` obligatorio. Devuelve el stock. |
| `GET /admin/pagos?estado=`, `PATCH /admin/pagos/:id/conciliar` | administrador | Lista los pagos para conciliar y resuelve los cobros `CON_DIFERENCIA` (`{ nota }`). |
| `GET /admin/commissions`, `PATCH /admin/commissions/:id/liquidate` | administrador | Consulta liquidaciones de comisiones consolidadas y marca liquidaciones como `LIQUIDADO` (auditado en `auditoria_admin`). |

### 4.5b Solicitudes de servicio

#### `solicitudes_servicio`
El comprador pide un servicio (filas de `productos` con `tipo = 'SERVICIO'`) a su prestador. No descuenta stock, no se cobra en línea y no genera comisión ni factura: el precio final lo acuerdan las partes.

| Columna | Notas |
|---|---|
| `numero_solicitud` | Único, legible: `SRV-` + la secuencia `solicitudes_servicio_numero_seq` (`SRV-000001`). |
| `servicio_id` | FK a `productos` con `SET NULL`: la solicitud conserva la copia aunque el servicio desaparezca. |
| `tienda_id`, `comprador_id` | FK con `RESTRICT`, igual que en `pedidos`. |
| `nombre_servicio`, `unidad_medida`, `tarifa_referencial`, `tarifa_iva`, `modalidad` | Copia del servicio al momento de pedirlo. `tarifa_referencial` es el precio publicado, **sin IVA**. `unidad_medida` es `servicio` cuando el producto no la tiene. |
| `nombre_cliente`, `email_cliente` | Tomados de la cuenta. |
| `telefono_cliente`, `direccion_servicio` | Los envía el comprador. La dirección es obligatoria si la modalidad es `A_DOMICILIO`; en `PRESENCIAL` y `VIRTUAL` queda `NULL`. |
| `plazo` | `HOY`, `MANANA` o `ESTA_SEMANA`. La fecha exacta se coordina con el prestador. |
| `detalle` | Qué necesita el comprador (10 a 1000 caracteres). |
| `estado` | `PENDIENTE`, `ACEPTADA`, `COMPLETADA`, `RECHAZADA` o `CANCELADA` (ver [flujo](#solicitud-de-servicio)). |
| `precio_acordado` | Precio que propone el prestador al aceptar, sin IVA. Opcional; si es `NULL`, rige la tarifa. |
| `respuesta_vendedor` | Mensaje al aceptar o motivo al rechazar. |
| `motivo_cancelacion`, `cancelado_por` | `comprador` o `vendedor`. |

Índices: `(tienda_id, fecha_creacion)` para el panel del prestador y `(comprador_id, estado)` para las reglas de creación.

**Reglas al crear:** el servicio debe estar visible en el catálogo (sección 6.1); un comprador solo puede tener una solicitud abierta (`PENDIENTE` o `ACEPTADA`) por servicio y máximo 5 `PENDIENTE` en total. La creación bloquea la fila del comprador, así que dos envíos simultáneos no crean duplicados.

| Endpoint | Rol | Qué hace |
|---|---|---|
| `POST /comprador/solicitudes-servicio` | comprador | Crea la solicitud (`servicioId`, `plazo`, `detalle`, `telefono`, `direccion?`). |
| `GET /comprador/solicitudes-servicio` | comprador | Solo las suyas, con la tienda (nombre y teléfono). |
| `PATCH /comprador/solicitudes-servicio/:id/cancelar` | comprador | Si está `PENDIENTE` o `ACEPTADA`. `motivo` opcional. |
| `GET /vendedor/solicitudes-servicio?estado=` | vendedor | Las de su tienda. |
| `PATCH /vendedor/solicitudes-servicio/:id/aceptar` | vendedor | Desde `PENDIENTE`. `precioAcordado` y `mensaje` opcionales. |
| `PATCH /vendedor/solicitudes-servicio/:id/rechazar` | vendedor | Desde `PENDIENTE`, con `motivo`. |
| `PATCH /vendedor/solicitudes-servicio/:id/completar` | vendedor | Desde `ACEPTADA`. |
| `PATCH /vendedor/solicitudes-servicio/:id/cancelar` | vendedor | Desde `ACEPTADA`, con `motivo` (si está pendiente, se rechaza). |

### 4.6 Facturación electrónica (SRI)

#### `facturas_sri`
Facturas y notas de crédito electrónicas generadas y enviadas al SRI.

| Columna | Notas |
|---|---|
| `vendedor_id` | FK a `perfiles_vendedor` con `RESTRICT`: no se puede borrar un perfil que tenga facturas. Nulo en las facturas de comisión que emite la plataforma. |
| `pedido_id` | uuid, **sin FK** a `pedidos`. Opcional. |
| `tipo_comprobante` | `01` factura, `04` nota de crédito (`01` por defecto). |
| `factura_modificada_id` | uuid de la factura que anula o corrige una nota de crédito. Opcional, sin FK. |
| `secuencial` | Único por vendedor y tipo de comprobante (`UQ_facturas_sri_vendedor_secuencial_tipo`): facturas y notas de crédito llevan numeración separada. |
| `clave_acceso` | Única, 49 dígitos (formato del SRI). |
| `ambiente` | `1` pruebas, `2` producción. |
| `estado_sri` | enum `PENDIENTE`, `FIRMADA`, `RECIBIDA`, `AUTORIZADA`, `DEVUELTA`, `NO_AUTORIZADA`, `ANULADA`. |
| `xml_generado`, `xml_autorizado` | El XML firmado y el que devuelve el SRI. |

Las columnas `tipo_comprobante` y `factura_modificada_id`, el estado `ANULADA` y el índice por tipo los agrega la migración `FacturasSriNotaCredito` (antes faltaban y, en una base nueva, listar facturas respondía 500).

### 4.7 Auditoría

#### `auditoria_admin`
Bitácora de acciones del administrador. Solo se inserta; ninguna ruta la modifica ni la borra.

| Columna | Notas |
|---|---|
| `admin_id` | FK a `usuarios` con `SET NULL`: si se borra el admin, el registro queda sin autor. |
| `accion` | `TIENDA_ESTADO`, `HISTORIA_MODERADA`, `CATEGORIA_CREADA`, `CATEGORIA_ACTUALIZADA`, `USUARIO_ESTADO`, `PEDIDO_CANCELADO`, `PRODUCTO_MODERADO`. |
| `entidad`, `entidad_id` | Qué se modificó (`tienda`, `categoria`, `producto`…) y su ID. Índice sobre ambos. |
| `detalle` | jsonb: estado anterior y nuevo, motivo, productos afectados. Nunca datos personales. |
| `fecha` | timestamptz, con índice. |

Se escribe en la misma transacción que el cambio: si la auditoría falla, el cambio no se aplica.

### 4.8 Tablas sin uso

- **`servicios`**: modelo antiguo de servicios. Hoy los servicios son filas de `productos` con `tipo = 'SERVICIO'`.
- **`producto_detalles`**: ficha técnica nunca conectada.

Ver problema P8 antes de usarlas o borrarlas.

---

## 5. Flujos de estado

Solo se dibujan las transiciones que el código hace hoy. Las marcadas "falta" no tienen endpoint todavía.

### Producto

```mermaid
stateDiagram-v2
    [*] --> BORRADOR: vendedor guarda borrador
    [*] --> PENDIENTE_REVISION: vendedor envía
    BORRADOR --> PENDIENTE_REVISION: vendedor envía
    PENDIENTE_REVISION --> BORRADOR: vendedor lo retira
    PENDIENTE_REVISION --> PUBLICADO: admin aprueba
    PENDIENTE_REVISION --> RECHAZADO: admin rechaza (motivo)
    RECHAZADO --> PENDIENTE_REVISION: vendedor corrige
    PUBLICADO --> PENDIENTE_REVISION: vendedor cambia contenido
    PUBLICADO --> RECHAZADO: admin retira (motivo)
    AGOTADO --> PUBLICADO: admin cancela un pedido y vuelve stock
    PUBLICADO --> DESACTIVADO: vendedor elimina
    PENDIENTE_REVISION --> DESACTIVADO: vendedor elimina
```

Endpoints: el vendedor usa `POST`, `PUT` y `DELETE /vendedor/productos` y `PATCH /vendedor/productos/:id/pausa`. El admin usa `GET /admin/products?estado=` (cola de revisión) y `PATCH /admin/products/:id/moderate` con `{ decision: APROBAR | RECHAZAR, motivo }`.

- **Qué vuelve a revisión.** En un producto aprobado, cambiar nombre, descripción, imagen, categoría, tipo, tarifa de IVA, duración o modalidad del servicio lo devuelve a `PENDIENTE_REVISION`, porque es lo que revisó el admin. Cambiar precio, stock, unidad, caducidad, condiciones de almacenamiento o cupos se aplica sin revisión. Se compara el valor guardado con el nuevo, no si el campo llegó (el frontend envía todos los campos en cada edición). La lista está en `CAMPOS_CON_REVISION` (`seller.service.ts`).
- **Pausa.** No es un estado: es la columna `pausado`. El producto sigue `PUBLICADO` y aprobado, solo deja de verse. Al reanudarlo vuelve sin revisión, salvo que esté vencido o la tienda suspendida.
- **Validaciones.** No se aprueba un perecible vencido. Rechazar o retirar exige motivo. Un producto publicado no puede volver a borrador (para ocultarlo se pausa).
- **Eliminar.** El vendedor nunca borra un producto de verdad: queda `DESACTIVADO`, para no romper pedidos y facturas antiguas, y deja de aparecer en su lista.
- **Agotado.** `AGOTADO` existe, pero la venta todavía no lo asigna: el catálogo oculta los productos con `stock = 0` de todas formas.
- **Bitácora.** Cada decisión del admin queda en `auditoria_admin` (`PRODUCTO_MODERADO`) y en `revisado_por` y `fecha_revision` del producto.

### Pedido

```mermaid
stateDiagram-v2
    [*] --> PENDIENTE: comprador crea (descuenta stock)
    PENDIENTE --> CONFIRMADO: vendedor acepta
    CONFIRMADO --> EN_PREPARACION: vendedor
    EN_PREPARACION --> LISTO: vendedor
    LISTO --> COMPLETADO: vendedor entrega (pago = pagado)
    PENDIENTE --> CANCELADO: comprador, vendedor o admin
    CONFIRMADO --> CANCELADO: vendedor o admin
    EN_PREPARACION --> CANCELADO: vendedor o admin
    LISTO --> CANCELADO: vendedor o admin
```

Cualquier cancelación devuelve el stock de cada línea (`pedidos/inventario.ts`, compartido con el panel admin) en una transacción con bloqueo de filas, y guarda quién canceló y por qué. Un pedido `COMPLETADO` no se puede cancelar. Si estaba `pagado`, la respuesta del admin indica `requiereReembolso`, pero el estado de pago no cambia porque no hay pasarela.

Aceptar el pedido todavía **no emite la factura electrónica**: el módulo SRI (`/sri/facturas`) existe, pero no está enlazado a los pedidos. Cuando se enlace, `facturas_sri.pedido_id` debe apuntar al pedido.

### Solicitud de servicio

```mermaid
stateDiagram-v2
    [*] --> PENDIENTE: comprador solicita
    PENDIENTE --> ACEPTADA: prestador acepta (precio y mensaje opcionales)
    PENDIENTE --> RECHAZADA: prestador rechaza con motivo
    PENDIENTE --> CANCELADA: comprador
    ACEPTADA --> COMPLETADA: prestador
    ACEPTADA --> CANCELADA: comprador, o prestador con motivo
```

Cada cambio de estado bloquea la fila de la solicitud, para que dos acciones simultáneas no se pisen.

### Tienda

```mermaid
stateDiagram-v2
    [*] --> pendiente
    pendiente --> aprobado: admin aprueba
    pendiente --> suspendido: admin rechaza (con motivo)
    aprobado --> suspendido: admin suspende (con motivo)
    suspendido --> aprobado: admin reactiva
```

**Cómo nace una tienda.** El vendedor se registra (solo se crea la fila en `usuarios`) y al entrar a su panel ve "Configura tu tienda". Con `POST /vendedor/tienda` se crean, en una sola transacción, su fila en `perfiles_vendedor` y su tienda en `pendiente`. Se hace una sola vez, y el RUC o la cédula no puede repetirse entre vendedores. `GET /vendedor/tienda` devuelve `{ configurada, perfil, tienda }`.

Mientras la tienda está `pendiente`, el vendedor puede crear productos y el admin puede aprobarlos, pero no se ven en el catálogo hasta que la tienda también esté aprobada.

### Historia de producto

`EN_REVISION` → `PUBLICADA` o `RECHAZADA` (el rechazo exige motivo). El vendedor puede corregir una rechazada y vuelve a `EN_REVISION`. Recuerden que vendedor y admin trabajan sobre tablas distintas (problema P1).

---

## 6. Reglas de negocio que dependen de la base

### 6.1 Qué productos ve el comprador

Está definida **una sola vez**, en `aplicarFiltroCatalogoPublico` (`backend/src/modules/catalogo/catalogo-visibilidad.ts`). Todo endpoint que muestre productos al comprador debe usar esa función. Un producto es visible solo si:

1. `productos.estado = 'PUBLICADO'` (aprobado por el admin) y `productos.pausado = false`;
2. su vendedor tiene una tienda `aprobado` **y** su usuario está `activo`;
3. su categoría no está desactivada (las categorías que no existen en la tabla, como `'cat-general'`, no lo bloquean);
4. no está vencido (`fecha_caducidad` vacía o desde hoy en adelante, hora de Ecuador);
5. no está agotado (`stock` vacío o mayor que 0).

Endpoints públicos que la usan (no requieren sesión):

- `GET /catalogo/productos?tipo=productos|servicios&categoriaId=&q=&tiendaId=&page=&limit=`. Devuelve `{ items, total, page, limit }`, con máximo 100 por página. `q` busca en el nombre del producto y de la tienda.
- `GET /catalogo/productos/:id`. Devuelve 404 si el producto no es visible.
- `GET /catalogo/categorias`. Devuelve las categorías activas.

Solo exponen datos públicos de la tienda (nombre comercial, descripción, dirección, horario, logo, categoría y año de alta), nunca el RUC, el correo ni datos del usuario.

### 6.2 Categoría de un producto

`productos.categoria_id` es varchar sin FK (problema P10). Al crear o editar, el backend exige que el ID exista en `categorias` y esté activa, o que sea `'cat-general'` (sin categoría). `categoria_nombre` lo copia el servidor desde la tabla, sin importar lo que envíe el cliente.

La regla **no cambia** el estado guardado del producto: al reactivar una tienda o categoría, sus productos vuelven a verse solos.

### 6.2 Montos e IVA

- `productos.precio` se guarda **sin IVA**. El precio final es `precio × (1 + tarifa_iva / 100)`, redondeado a 2 decimales.
- Las columnas `numeric` llegan de PostgreSQL como texto. Las entidades usan un transformer (`common/transformers/numeric.transformer.ts`) para devolver números. Si agregan una columna de dinero, úsenlo.
- Usen `numeric(10,2)` para dinero (algunas columnas antiguas no tienen escala: problema P7).
- **Pedidos.** Por línea: `subtotal = precio × cantidad`; el descuento del cupón se reparte por línea; `valor_iva = (subtotal − descuento) × tarifa_iva / 100`. Cada valor se redondea a 2 decimales por línea, y el pedido suma las líneas. El envío cuesta $2,50 por tienda y es gratis desde $20 de subtotal; no lleva IVA.
- **Cupón de bienvenida** `HORIZONTE10`: 10 % sobre el subtotal, aplicable únicamente en compras desde **\$10,00 de subtotal** y solo si el comprador no tiene pedidos anteriores sin cancelar. Está escrito en `pedidos.service.ts`; no hay tabla de cupones.

### 6.3 Stock

- `NULL` = ilimitado, `0` = agotado.
- El stock se **descuenta al crear el pedido** (no al aceptarlo), en la misma transacción y con bloqueo de filas (`pessimistic_write`), así dos compras simultáneas no venden la misma unidad. Si llega a 0, el producto pasa a `AGOTADO` y sale del catálogo.
- Cancelar un pedido (comprador, vendedor o admin) lo devuelve; un producto `AGOTADO` que recupera stock vuelve a `PUBLICADO`.
- Los productos con stock `NULL` (ilimitado) no se tocan. Los servicios no se compran por el carrito: se piden con una solicitud (sección 4.5b), que no toca el stock.

### 6.4 Borrados en cascada

Borrar un **usuario** intenta borrar en cascada su perfil de vendedor, su tienda, sus productos, sus solicitudes y las suscripciones de su tienda. El borrado falla, y no se borra nada, si:

- tiene facturas emitidas como vendedor (`RESTRICT` en `facturas_sri`), o
- tiene pedidos o solicitudes de servicio, como comprador o a través de su tienda (`RESTRICT` en `pedidos` y `solicitudes_servicio`). El historial de compras se conserva siempre.

Borrar un producto deja sus líneas de pedido con `productoId` en `NULL`; el pedido conserva el nombre y el precio copiados.

En la práctica no se borran usuarios: se cambia su `estado`.

---

## 7. Problemas conocidos

Ordenados por cuánto afectan al trabajo del comprador. Cuando se resuelva alguno, quítenlo de aquí en el mismo pull request. (Ya resueltos: P2, "el registro de un vendedor no crea perfil ni tienda", con la configuración inicial de la tienda; P5, "nadie aprueba productos", con la moderación de productos; y P6 y P9, "los pedidos se borran en cascada" y "las líneas no guardan el IVA ni tienen FK al producto", con la migración `PedidosComprador`.)

| # | Problema | Efecto | Propuesta |
|---|---|---|---|
| P1 | **Dos tablas de historias**: el vendedor escribe en `solicitudes_historia_producto` y el admin modera `historias_productos`. | Las historias del vendedor nunca llegan a moderación ni al comprador. | Quedarse con `solicitudes_historia_producto` (tiene FKs), apuntar el panel admin ahí y eliminar `historias_productos`. |
| P3 | **Datos del vendedor duplicados** entre `tiendas` (enlazada al usuario) y `perfiles_vendedor` (enlazado a productos). | Hay que unir tres tablas para ir de un producto a su tienda; los datos (RUC, email) pueden quedar distintos. | A mediano plazo, que `tiendas` apunte a `perfiles_vendedor` o unificar ambas. |
| P4 | El admin no tiene endpoints para `solicitudes_actualizacion_perfil`. | Los cambios de RUC que pide el vendedor quedan pendientes para siempre. | Endpoints de aprobación en el panel admin. |
| P7 | Montos sin escala fija: `planes_suscripcion.precioMensual` y `comisionPorcentaje` (las de `detalle_pedidos` ya son `numeric(10,2)`). | Pueden guardar más de 2 decimales. | Migración a `numeric(10,2)`. |
| P8 | Tablas sin uso: `servicios` y `producto_detalles`. | Confunden a quien lee el esquema. | Decidir si se usan; si no, eliminarlas en una migración. |
| P10 | Relaciones solo lógicas, sin FK: `productos.categoria_id`, `suscripciones_vendedores.plan_id`, `facturas_sri.pedido_id`, `historias_productos.*`. | La base acepta IDs que no existen. | Convertirlas a uuid con FK cuando se toquen esas partes. |
| P11 | Nombres de columnas mezclados: la mayoría en `snake_case` y algunas en `camelCase` (`estadoPedido`, `pedidoId`, `precioMensual`…). | En SQL hay que escribir esas con comillas (`"estadoPedido"`). | Columnas nuevas siempre en `snake_case` (sección 8). |

---

## 8. Convenciones para cambios nuevos

- **Nombres:** tablas en plural y `snake_case` (`detalle_pedidos`). Columnas en `snake_case`, declarando `name` en la entidad: `@Column({ name: 'fecha_creacion' })`.
- **Claves:** `uuid` generado (`@PrimaryGeneratedColumn('uuid')`). Toda columna que guarde el ID de otra tabla debe tener FK, con un `onDelete` elegido a propósito.
- **Dinero:** `numeric(10,2)` con el transformer numérico.
- **Estados:** enum de PostgreSQL. Si agregan un valor, la migración debe alterar el tipo enum.
- **Fechas:** `CreateDateColumn` y `UpdateDateColumn` para auditoría básica. Para fechas sin hora (caducidad) usen `date`.
- **Datos personales:** no los copien a tablas nuevas sin necesidad (LOPDP), y nunca los devuelvan en listados del panel admin.
- **Cada cambio de esquema:** entidad + migración generada + revisión del SQL generado + actualización de este documento.
