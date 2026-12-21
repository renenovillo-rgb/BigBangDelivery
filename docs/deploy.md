# Publicar BigBan en internet (Vercel + Render + Supabase)

Guía para tener una versión de prueba que cualquiera pueda abrir con un enlace, sin instalar nada. Todo con planes gratuitos.

| Pieza | Servicio | Carpeta del repo |
|---|---|---|
| Pantallas (frontend) | Vercel | `frontend` |
| Backend NestJS | Render | `backend` |
| Base de datos PostgreSQL | Supabase | — |

Se configura una sola vez y toma unos 30 minutos. Sigue los pasos en orden: cada uno usa un dato del anterior.

> **Contraseñas:** se escriben solo en los paneles de Supabase, Render y Vercel. Nunca en el código, en un commit ni en el chat del equipo.

## Dónde está publicado

| Pieza | Dirección | Notas |
|---|---|---|
| App | https://bigban-one.vercel.app | Proyecto `bigban` en Vercel |
| Backend | https://bigban-api.onrender.com/api | Servicio `bigban-api` en Render (Virginia, plan gratis) |
| Base de datos | Supabase, proyecto `bigban` (us-east-1) | Data API cerrada |

Se publican solos con cada push a `main` (ver "Publicación automática").

## Publicación automática (GitHub Actions)

Cada push a `main` publica todo solo con el flujo [`.github/workflows/deploy-cloud.yml`](../.github/workflows/deploy-cloud.yml):

- **Backend:** llama al *deploy hook* de Render, que compila `main` y aplica las migraciones al arrancar.
- **Frontend:** compila y publica en el proyecto `bigban` de Vercel con su CLI.

No usamos las apps de GitHub de Vercel ni de Render: el repositorio está en una cuenta personal y esas apps solo las puede usar su dueño.

El flujo necesita 4 secretos en **Settings → Secrets and variables → Actions** (solo el dueño del repo puede verlos o cambiarlos):

| Secreto | De dónde sale |
|---|---|
| `VERCEL_TOKEN` | Vercel → Account Settings → Tokens (cuenta dueña del proyecto `bigban`) |
| `VERCEL_ORG_ID` | `orgId` en `frontend/.vercel/project.json` tras `npx vercel link` |
| `VERCEL_PROJECT_ID` | `projectId` en ese mismo archivo |
| `RENDER_DEPLOY_HOOK_URL` | Render → servicio `bigban-api` → Settings → Deploy Hook |

Para publicar a mano sin push: **Actions → Deploy a Vercel y Render → Run workflow**. Si el flujo falla por un secreto que falta, el error dice cuál.

## 0. Antes de empezar

- **Sin acceso al repositorio todavía:** Render puede publicar desde la URL pública del repo (opción *Public Git Repository*) y Vercel desde tu computadora (`npx vercel deploy --prod` en `frontend`). Funcionan igual, solo que no se actualizan solos con cada push hasta conectar GitHub.

- Una cuenta de GitHub con acceso al código. Si no eres dueño del repositorio, haz un **fork** a tu cuenta y conecta Vercel y Render a tu fork. Para publicar cambios nuevos de `main`, presiona **Sync fork** en GitHub; Vercel y Render se actualizan solos.
- Cuentas en [supabase.com](https://supabase.com), [render.com](https://render.com) y [vercel.com](https://vercel.com) (puedes entrar con GitHub).
- Para el paso 3: el repositorio clonado en tu computadora, con `npm install` hecho en `backend`.

## 1. Base de datos en Supabase

1. **New project.** Nombre: `bigban`. Región: la más cercana (por ejemplo, `East US`).
2. En **Database Password** usa el botón para generar una contraseña y guárdala. Si la escribes tú, usa solo letras y números: los símbolos (`@`, `#`, `/`…) rompen la cadena de conexión.
3. Cuando el proyecto esté listo, presiona **Connect** (arriba) y copia la cadena del **Session pooler**. Tiene esta forma:
   ```
   postgresql://postgres.abcdefghijkl:[YOUR-PASSWORD]@aws-2-us-east-1.pooler.supabase.com:5432/postgres
   ```
   Reemplaza `[YOUR-PASSWORD]` por la contraseña del paso 2. Esta cadena completa es el **`DB_URL`**.
   - Usa el **Session pooler**, no la conexión directa (*Direct connection*): la directa solo funciona por IPv6 y Render no la soporta.
   - Copia el servidor tal como aparece (`aws-0`, `aws-1`, `aws-2`…): cambia según el proyecto. Con uno equivocado el error es `tenant/user ... not found`.
4. **Cierra la Data API (obligatorio).** Supabase publica por defecto las tablas por una API propia, que se puede usar con la clave pública del proyecto. Nosotros no la usamos (todo pasa por nuestro backend) y dejarla abierta expone tablas como `usuarios`. Hazlo **después del paso 3** (cuando ya existan las tablas): en el **SQL Editor** de Supabase pega y ejecuta [`supabase-cerrar-data-api.sql`](supabase-cerrar-data-api.sql). También cubre las tablas que creen migraciones futuras.

## 2. Backend en Render

1. **New → Web Service** y elige el repositorio (o tu fork).
2. Configuración:

   | Campo | Valor |
   |---|---|
   | Root Directory | `backend` |
   | Runtime | Node |
   | Build Command | `npm ci --include=dev && npm run build` |
   | Start Command | `npm run start:prod` |
   | Instance Type | Free |

   El `--include=dev` es necesario: con `NODE_ENV=production`, npm no instalaría las herramientas de compilación.
3. **Environment Variables:**

   | Variable | Valor |
   |---|---|
   | `NODE_ENV` | `production` |
   | `DB_URL` | La cadena del paso 1.3 |
   | `DB_SSL` | `true` (conexión cifrada con la base) |
   | `JWT_SECRET` | Un texto largo al azar. Puedes generarlo con `openssl rand -hex 32` |
   | `JWT_EXPIRES_IN` | `8h` |
   | `FRONTEND_URL` | Por ahora `http://localhost:5173`; se corrige en el paso 5 |

4. En **Advanced → Health Check Path** escribe `/api`.
5. **Create Web Service.** Al arrancar, el backend crea las tablas solo (corre las migraciones pendientes). Cuando termine, abre `https://<tu-servicio>.onrender.com/api`: debe decir `Hello World!`. Esa dirección más `/api` es la **URL del backend**.

## 3. Tablas y cuentas de prueba (una sola vez)

Render crea las tablas solo al arrancar, pero también puedes crearlas antes desde tu computadora. En la carpeta `backend`:

```bash
NODE_ENV=development DB_SYNCHRONIZE=false DB_URL="<la cadena del paso 1.3>" DB_SSL=true npm run migration:run
```

En modo producción el seed está bloqueado a propósito, así que se corre desde una computadora apuntando a Supabase:

```bash
NODE_ENV=development DB_SYNCHRONIZE=false DB_URL="<la cadena del paso 1.3>" DB_SSL=true SEED_PASSWORD="<una clave de 12 o más caracteres>" npm run seed
```

Las variables escritas en el comando tienen prioridad sobre tu `.env` local, así que no toca tu base de tu computadora. Debe terminar con `Seed completed successfully`. Crea `admin@bigban.com`, `vendedor@bigban.com` y `comprador@bigban.com`, las tres con la clave de `SEED_PASSWORD`, y una tienda aprobada con productos. Comparte esa clave con quien vaya a revisar por un canal privado.

Con las tablas creadas, vuelve al paso 1.4 y cierra la Data API.

## 4. Frontend en Vercel

1. **Add New → Project** e importa el repositorio (o tu fork).
2. **Root Directory:** `frontend`. Vercel detecta Vite solo; no cambies los comandos.
3. **Environment Variables:** `VITE_API_URL` = la URL del backend del paso 2.5, terminada en `/api`. Ejemplo: `https://bigban-api.onrender.com/api`.
4. **Deploy.** Al final Vercel te da la dirección pública, por ejemplo `https://bigban.vercel.app`.

## 5. Conectar el backend con el frontend

En Render, cambia `FRONTEND_URL` por la dirección de Vercel y guarda (Render se vuelve a publicar solo):

```
https://bigban.vercel.app,https://bigban-*-<tu-equipo>.vercel.app
```

- La primera es la dirección principal.
- La segunda acepta las **versiones de prueba** que Vercel crea en cada PR (`bigban-git-<rama>-<tu-equipo>.vercel.app`). Copia el final exacto de la dirección de una versión de prueba.

## 6. Probar

Abre la dirección de Vercel, entra con `comprador@bigban.com` y haz un pedido. Luego entra como `vendedor@bigban.com` y acéptalo.

## Bueno saber

- **Primera visita lenta.** El backend gratuito de Render se apaga tras 15 minutos sin uso y tarda cerca de un minuto en despertar. Mientras tanto la página muestra "Despertando el servidor…" y se recarga sola.
- **Supabase pausa el proyecto** tras unos 7 días sin uso. Se reactiva con **Restore project** en su panel.
- **Versiones de prueba de los PR.** Vercel las protege con inicio de sesión por defecto. Para que alguien sin cuenta de Vercel las abra, desactiva **Settings → Deployment Protection → Vercel Authentication**. Ojo: usan la misma base de datos que la versión principal.
- **Migraciones nuevas.** Render las aplica solas al publicar `main`. Una versión de prueba de un PR con migración nueva puede fallar hasta que ese PR se fusione.
- **Límite de login.** 5 intentos fallidos cada 15 minutos por IP; luego hay que esperar.
- **GitHub Pages** sigue funcionando como antes. Para que muestre la app y no el README, el dueño del repositorio debe poner **Settings → Pages → Source → GitHub Actions**. Con Vercel ya no hace falta.

## Si algo falla

| Síntoma | Causa probable |
|---|---|
| Render: `ENETUNREACH` o `getaddrinfo` | Usaste la conexión directa; usa la del **Session pooler** |
| `tenant/user postgres.xxxx not found` | El servidor del pooler no es el de tu proyecto (`aws-0`, `aws-1`, `aws-2`…): cópialo de **Connect** |
| Render: `password authentication failed` | Contraseña mal copiada o con símbolos sin codificar en `DB_URL` |
| Render: `JWT_SECRET no está definido` | Falta la variable `JWT_SECRET` |
| La página carga pero "No pudimos conectar con el servidor" | `VITE_API_URL` mal escrito (debe terminar en `/api`), o el backend caído (revisa los *Logs* de Render) |
| Error de CORS en la consola del navegador | La dirección de Vercel no está en `FRONTEND_URL` de Render |
| Recargar una página da 404 en Vercel | Falta `frontend/vercel.json` o el Root Directory no es `frontend` |
| Después de cambiar `VITE_API_URL` todo sigue igual | Vercel lee esa variable al compilar: haz **Redeploy** |
