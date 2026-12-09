# AGENTS.md — Guía de Contexto y Reglas de Desarrollo para Agentes IA (BigBangDelivery)

Este documento define la arquitectura, normas, modelos y restricciones del proyecto **BigBangDelivery** (Fundación Horizonte Sostenible - FHS / Universidad Politécnica Salesiana - UPS). Cualquier agente autónomo de programación (OpenCode / OpenClaw) debe seguir estrictamente los lineamientos descritos en esta guía antes de modificar o crear código.

---

## 🎯 Rol Asignado del Agente: Programador 1 (Líder Técnico - 240h)

**INSTRUCCIÓN PRIORITARIA:** En este repositorio, el usuario (**Leo Vásconez**) desempeña el rol de **Programador 1 (Líder Técnico)**. Por lo tanto, tú (como agente asistente) operarás estrictamente bajo la jurisdicción del **Programador 1**.
- **Tu alcance directo de modificación:** Infraestructura base, `docker-compose.yml`, `.env.example`, `.github/`, `backend/src/main.ts`, `backend/src/app.module.ts`, `backend/src/database/`, `backend/src/common/`, `backend/src/entities/`, `backend/src/modules/auth/`, `backend/src/modules/users/`, `backend/src/modules/subscriptions/`, `backend/src/modules/admin-panel/`, `frontend/src/context/AuthContext.tsx`, `frontend/src/services/auth.service.ts`, `frontend/src/services/admin.service.ts` y `frontend/src/pages/admin/`.
- **Regla de aislamiento:** No modifiques los módulos exclusivos del Programador 2 (`catalog`, `orders`, `pages/buyer`, `CartContext.tsx`, `buyer.service.ts`) ni del Programador 3 (`seller`, `seller-management`, `pages/seller`, `seller.service.ts`) a menos que el usuario te lo indique explícitamente por motivos de integración o arquitectura como Líder Técnico.

---

## 1. Resumen y Propósito del Sistema

**BigBangDelivery** es una plataforma digital comunitaria multivendedor (marketplace) y de servicios comunales orientada a fortalecer la economía popular y solidaria.

- **Propósito:** Digitalizar la oferta comercial de pequeños productores, comerciantes y prestadores de servicios comunales mediante tiendas virtuales, gestión de catálogo, pedidos y administración.
- **Roles Principales del Sistema:**
  1. `comprador`: Explora el catálogo, filtra por categorías, agrega ítems al carrito, realiza pedidos y solicita servicios comunales.
  2. `vendedor`: Administra su tienda virtual, gestiona inventario (perecibles, no perecibles, servicios), atiende pedidos y postula historias promocionales de sus productos.
  3. `administrador`: Supervisa usuarios y comercios, aprueba/suspende tiendas, modera historias promocionales, administra categorías y supervisa pedidos, planes y suscripciones.
- **Flujo General de Negocio:**
  - Autenticación segura mediante JWT (`/api/auth/registro`, `/api/auth/login`), revalidando en cada petición en `JwtStrategy` que el usuario exista y siga `activo` en PostgreSQL.
  - Registro público restringido únicamente a `'comprador'` o `'vendedor'` (nunca `'administrador'`), con validación de dígito verificador de Cédula/RUC ecuatoriano (módulo 10 y módulo 11) y consentimiento LOPDP.
  - Gestión de carrito de compras (`ItemCarrito`) y emisión de pedidos (`Pedido`, `DetallePedido`) con desglose de subtotal, costo de envío e IVA diferenciado según la Ley de Régimen Tributario Interno (Art. 55 LRTI: **0%** alimentos en estado natural / **15%** bienes procesados y servicios).
  - Trazabilidad independiente entre el estado comercial/logístico (`estadoPedido`) y el estado financiero (`estadoPago`).

---

## 2. Stack Tecnológico Exacto

*(Nota de arquitectura: El proyecto utiliza un stack unificado **Full-Stack en TypeScript**; se descartan explícitamente Angular y Django/Spring Boot).*

- **Frontend:**
  - **Framework / Librería:** React 18+ con Vite.
  - **Lenguaje:** TypeScript (`verbatimModuleSyntax` activo: usar siempre `import type` para interfaces/tipos).
  - **Gestión de Estado:** React Context API (`AuthContext.tsx`, `CartContext.tsx`).
  - **Cliente HTTP:** `fetch` nativo (no usar `axios`).
  - **Iconos / UI:** Lucide React (`lucide-react`), estilo Organic Modern / Eco-Editorial (`#F7F5EC`, `#FFFFFF`, `#4A6B4E`, `#D9E7D6`).
  - **Puerto de desarrollo:** `http://localhost:5173`.
- **Backend:**
  - **Framework:** NestJS (Node.js).
  - **Lenguaje:** TypeScript (`isolatedModules` + `emitDecoratorMetadata`).
  - **Arquitectura Backend:** Monolito Modular basado en `@Module()`.
  - **Seguridad & Autenticación:** `@nestjs/jwt`, `@nestjs/passport`, `passport-jwt`, `bcrypt` (hash de contraseñas), `RolesGuard` con `reflector.getAllAndOverride()`.
  - **Validación de Entradas:** `class-validator`, `class-transformer`, `ValidationPipe` global.
  - **ORM:** TypeORM (`@nestjs/typeorm`, `typeorm`) con `ColumnNumericTransformer` para columnas `decimal`.
  - **Puerto de desarrollo:** `http://localhost:3000`.
- **Base de Datos:**
  - **Motor:** PostgreSQL 16.
  - **Entorno Local:** Contenedor Docker (`big_ban_postgres_db`) expuesto en el puerto `5432` vía `docker-compose.yml`.

---

## 3. Arquitectura y Estructura de Carpetas

### Estructura General del Repositorio (`big-ban-delivery/`)

```text
big-ban-delivery/
├── .github/
│   └── PULL_REQUEST_TEMPLATE.md      <-- Plantilla de Pull Request [Prog 1]
├── AGENTS.md                         <-- Guía de reglas y contexto para agentes IA [Prog 1]
├── docker-compose.yml                <-- Servicio PostgreSQL 16 en puerto 5432 [Prog 1]
├── .env.example                      <-- Variables de entorno base [Prog 1]
├── README.md                         <-- Documentación general [Prog 1]
├── backend/                          <-- Servidor NestJS
└── frontend/                         <-- Aplicación cliente React + Vite
```

### Backend (`backend/src/`)

```text
backend/src/
├── main.ts                           <-- Punto de entrada (Puerto 3000, ValidationPipe, CORS, JWT_SECRET obligatorio) [Prog 1]
├── app.module.ts                     <-- Módulo orquestador raíz [Prog 1]
├── common/                           <-- Guards (jwt-auth.guard, roles.guard), decorators, transformers, validators [Prog 1]
├── database/                         <-- Conexión PostgreSQL / TypeORM (database.module.ts, typeorm.config.ts, seeds/) [Prog 1]
├── entities/                         <-- Entidades compartidas (Tienda, Categoria, Producto, Pedido, DetallePedido, etc.) [Prog 1]
└── modules/                          <-- Módulos de dominio funcional
    ├── auth/                         <-- Registro, login, hash bcrypt, JwtStrategy [Prog 1]
    ├── users/                        <-- Perfiles de usuario, roles [Prog 1]
    ├── subscriptions/                <-- Planes comerciales y suscripciones [Prog 1]
    ├── admin-panel/                  <-- Moderación, aprobación de tiendas e historias, pedidos y categorías [Prog 1]
    ├── catalog/                      <-- Catálogo, productos, categorías y servicios [Prog 2]
    ├── orders/                       <-- Carrito, checkout y gestión de pedidos [Prog 2]
    └── seller/                       <-- Inventarios, tiendas y postulación de historias [Prog 3]
```

### Frontend (`frontend/src/`)

```text
frontend/src/
├── main.tsx                          <-- Punto de entrada de React
├── App.tsx                           <-- Enrutador general y vistas
├── types/
│   └── index.ts                      <-- Interfaces TypeScript compartidas (User, Product, Order, etc.)
├── context/
│   ├── AuthContext.tsx               <-- Estado global de autenticación [Prog 1]
│   └── CartContext.tsx               <-- Estado global del carrito [Prog 2]
├── services/
│   ├── auth.service.ts               <-- Consumo de API /auth y /users [Prog 1]
│   ├── admin.service.ts              <-- Consumo de API /admin [Prog 1]
│   ├── buyer.service.ts              <-- Consumo de API /catalog y /orders [Prog 2]
│   └── seller.service.ts             <-- Consumo de API /seller [Prog 3]
└── pages/
    ├── admin/                        <-- Vistas de Administrador [Prog 1]
    ├── buyer/                        <-- Catálogo, Ficha Producto, Carrito, Mis Compras [Prog 2]
    └── seller/                       <-- Panel Vendedor, Publicar Producto, Mis Ventas [Prog 3]
```

### Matriz de Responsabilidades por Programador

- **Programador 1 (Leo Vásconez — Líder Técnico - 240h) [ROL ACTUAL]:** Infraestructura base, `database/`, `common/`, `entities/`, `auth/`, `users/`, `subscriptions/`, `admin-panel/`, `pages/admin/`, `AuthContext.tsx`, `auth.service.ts`, `admin.service.ts`, `docker-compose.yml`.
- **Programador 2 (Matías — E-Commerce Comprador - 120h):** `modules/catalog/`, `modules/orders/`, `pages/buyer/`, `CartContext.tsx`, `buyer.service.ts`.
- **Programador 3 (Alexis — E-Commerce Vendedor - 120h):** `modules/seller/`, `pages/seller/`, `seller.service.ts`.

---

## 4. Modelos de Datos y Base de Datos

### Tipos y Enumeraciones Estandarizadas (`frontend/src/types/index.ts`)

- `RolUsuario`: `'comprador' | 'vendedor' | 'administrador'`
- `EstadoUsuario`: `'activo' | 'inactivo' | 'pendiente' | 'suspendido'`
- `EstadoTienda`: `'pendiente' | 'aprobado' | 'suspendido'`
- `EstadoProducto`: `'publicado' | 'borrador' | 'agotado' | 'desactivado'`
- `EstadoPedido`: `'pendiente' | 'confirmado' | 'en_preparacion' | 'listo' | 'completado' | 'cancelado'`
- `EstadoPago`: `'pendiente' | 'pagado' | 'rechazado' | 'reembolsado'`
- `EstadoSuscripcion`: `'activa' | 'vencida' | 'cancelada'`

### Entidades Principales

1. **Usuario (`usuarios`):** `id` (UUID), `numeroCedula` (único, validado), `nombres`, `apellidos`, `email` (único), `telefono`, `password` (hash bcrypt, `@Column({ select: false })`), `rol`, `estado`, `direccionPrincipal`, `fechaCreacion`.
2. **Tienda (`tiendas`):** `id` (UUID), `vendedorId` (FK -> Usuario), `nombreComercial`, `ruc` (13 dígitos), `categoriaPrincipal`, `descripcion`, `direccion`, `telefono`, `emailComercial`, `logotipoUrl`, `horarioAtencion`, `estado`.
3. **Categoria (`categorias`):** `id` (UUID), `nombre`, `descripcion`, `icono`, `activa`.
4. **Producto (`productos`):** `id` (UUID), `tiendaId` (FK -> Tienda), `categoriaId` (FK -> Categoria), `nombre`, `descripcion`, `precio` (DECIMAL 10,2 con `ColumnNumericTransformer`), `tarifaIva` (`0` o `15` según Art. 55 LRTI), `unidadMedida`, `stock`, `imagenUrl`, `tipo`, `estado`.
5. **ProductoDetalle (`producto_detalles`):** `id` (UUID), `productoId` (FK -> Producto), `marca`, `garantia`, `dimensiones`, `peso`, `caracteristicasAdicionales`, `especificacionesTecnicas`.
6. **Pedido (`pedidos`):** `id` (UUID), `numeroPedido`, `compradorId` (FK -> Usuario), `tiendaId` (FK -> Tienda), `subtotal`, `montoIva`, `costoEnvio`, `descuento`, `total`, `estadoPedido`, `estadoPago`, `medioPago`, `direccionEntrega`, `observaciones`, `fechaCreacion`.
7. **DetallePedido (`detalles_pedido`):** `id` (UUID), `pedidoId` (FK -> Pedido), `productoId` (FK -> Producto), `nombreProducto`, `cantidad`, `precioUnitario`, `subtotal`.
8. **Servicio (`servicios`):** `id` (UUID), `prestadorId` (FK -> Usuario), `categoriaId`, `nombre`, `descripcion`, `precioReferencial`, `modalidadCotizacion`, `zonaAtencion`, `disponible`, `estado`.
9. **PlanSuscripcion & SuscripcionVendedor:** Gestión de planes comerciales con límite de productos, vigencia en días y porcentaje de comisión.

### Reglas de Negocio a Nivel de Datos

- **Nombres de Atributos:** En TypeScript/JSON se escriben en español `camelCase` (`numeroCedula`, `direccionPrincipal`, `costoEnvio`, `tarifaIva`). En PostgreSQL/TypeORM se mapean a `snake_case` (`numero_cedula`, `direccion_principal`, `tarifa_iva`, `fecha_creacion`).
- **Desglose de IVA:** Cálculo diferenciado según normativa ecuatoriana (Art. 55 LRTI): `0%` para bienes agrícolas/alimenticios en estado natural y `15%` para bienes procesados y servicios.
- **Columnas Decimales:** Todas las columnas `decimal` deben usar `ColumnNumericTransformer` (`backend/src/common/transformers/numeric.transformer.ts`) cuidando que el valor `0` no se transforme en `null`.
- **Independencia Financiera/Logística:** `estadoPedido` y `estadoPago` nunca se fusionan. Cancelar un pedido desde administración debe devolver el `stock` atómicamente dentro de una transacción.

---

## 5. Convenciones de Código y Patrones

### Backend (NestJS)

- **Activación de `ValidationPipe` Global (`main.ts`):**
  ```typescript
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  ```
- **Uso de DTOs:** Replicar las interfaces de negocio en clases DTO utilizando decoradores de `class-validator` (`@IsEmail()`, `@IsNotEmpty()`, `@IsString()`, `@MinLength()`, `@IsEnum()`, `@IsIdentificacionEcuador()`).
- **Protección de Rutas:** Endpoints privados deben decorarse con `@UseGuards(JwtAuthGuard, RolesGuard)` y `@Roles(...)`. En `RolesGuard`, usar siempre `reflector.getAllAndOverride<RolUsuario[]>(ROLES_KEY, [context.getHandler(), context.getClass()])`.
- **Relaciones en TypeORM:** Usar siempre sintaxis de objeto (`relations: { vendedor: true }`) y nunca arreglos de strings (`relations: ['vendedor']`).

### Git Workflow y Convención de Commits

- **Regla de Oro:** Estrictamente prohibido realizar commits directos en la rama `main`.
- **Nomenclatura de Ramas:** `feature/<modulo>-<descripcion-corta>` o `fix/<modulo>-<descripcion-corta>`.

---

## 6. Reglas Estrictas y Restricciones (Qué NO Hacer)

1. ❌ **NO realizar importaciones cruzadas del Backend al Frontend (`../../../frontend/...`):** El servidor NestJS debe ser 100% independiente.
2. ❌ **NO utilizar Supabase u otros BaaS en la nube:** Usar únicamente PostgreSQL local en Docker (`big_ban_postgres_db`).
3. ❌ **NO implementar Facturación Electrónica Real SRI (`.p12` / SOAP) ni captura directa de tarjetas PCI:** Excluidos del MVP. Solo comprobantes internos/simulados.
4. ❌ **NO modificar carpetas fuera del rol asignado (Programador 1):** No editar módulos de Programador 2 o Programador 3 sin autorización explícita.
5. ❌ **NO dejar claves JWT por defecto ni exponer `password`:** `JWT_SECRET` debe ser obligatorio al arrancar y `User.password` debe mantener `@Column({ select: false })`.
6. ❌ **NO usar `axios` en Frontend ni `synchronize: true` en producción:** Usar `fetch` nativo y `synchronize: process.env.NODE_ENV !== 'production'`.