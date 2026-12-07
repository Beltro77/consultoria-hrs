# consultoria-hrs en el VPS de Catalizar (Coolify)

Ramas:
- `vps-coolify`: la app corre en el VPS, la base y el login siguen en Supabase (en producción hoy).
- `vps-db`: base y login propios en el Postgres del VPS. Sin Supabase (solo `scripts/migrar-desde-supabase.mjs`, para la copia del corte).

## Arquitectura (rama `vps-db`)

| Pieza | Supabase (antes) | VPS |
|---|---|---|
| Datos | Postgres de Supabase, consultas desde el navegador con RLS | Postgres compartido del VPS (`catalizar-pg`), base `consultoria_hrs`. Solo el servidor tiene `DATABASE_URL`. |
| Autorización | políticas RLS | código del servidor: cada acción controla la sesión y el rol (`lib/server/sesion.ts`, `lib/server/permisos.ts`). |
| Login | Supabase Auth | propio: contraseñas con scrypt, sesión en cookie HttpOnly + tabla `sesiones` (12 h; se corta a los 30 min sin uso; la app además cierra a los 5 min de inactividad). Límite: 10 intentos fallidos por email (30 por IP) cada 15 min. |
| Invitaciones y contraseñas olvidadas | mails de Supabase | **links para copiar** (sin proveedor de email): `/acceso#<token>`, de un solo uso. Invitación: 7 días; cambio de contraseña: 24 h. En la app: Proyectos → responsable → "Enviar acceso", y Proyectos → Contacto → "Link de acceso" (cliente). El link se copia solo y se muestra para mandarlo. |
| Esquema | editor SQL de Supabase + `supabase/*.sql` | `db/migraciones/*.sql`, se aplican solos al arrancar (`instrumentation-node.ts`). `supabase/` queda como historia. |
| Historial de estados de clientes | disparador en Supabase | `lib/server/clientes.ts` |
| Aviso push de leads | `/api/notify-lead` con la service role key | directo desde el servidor al guardar el lead (`lib/server/push.ts`). |

### Cómo llaman las pantallas al servidor

- `lib/acciones/*.ts` (`'use server'`): las consultas, con control de sesión y permisos.
  Devuelven `{ ok, datos }` o `{ ok: false, error }` (`lib/server/accion.ts`): en producción
  Next oculta el texto de las excepciones, y así los mensajes para el usuario llegan.
- `lib/services/*.service.ts`: del lado del navegador, mismos nombres que antes; convierten
  el resultado en valor o excepción (`lib/llamar.ts`).

### Roles

| Rol | Ve y hace |
|---|---|
| `consultant` | todo lo suyo (clientes, horas, tareas, ideas, leads) y todo el módulo ISO. Genera links de acceso. |
| `member` (responsable de proceso) | su proyecto (lectura) y su ficha: registros y niveles por categoría. |
| `client` | sus proyectos (lectura): temas, avance y reuniones. |

## Coolify

- Build pack **Dockerfile**, *Ports Exposes* `3000`, dominio `https://consultoria-hrs.apps.catalizar.com.ar`.
- *Inject build args to Dockerfile*: **desactivado**. El Dockerfile declara solo las `NEXT_PUBLIC_*`
  (públicas); los secretos se leen en ejecución y no quedan en la imagen.
- Variables (rama `vps-db`):

| Variable | Valor |
|---|---|
| `DATABASE_URL` | la que imprime `crear-cliente-db.sh consultoria_hrs` (secreta) |
| `CLIENTE` | `consultoria_hrs` (si `DATABASE_URL` es de otra base, la app no arranca) |
| `APP_URL`, `NEXT_PUBLIC_APP_URL` | `https://consultoria-hrs.apps.catalizar.com.ar` |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | las que ya están |
| `NEXT_PUBLIC_SUPABASE_*`, `SUPABASE_SERVICE_ROLE_KEY` | ya no se usan: se borran de Coolify en el corte |

## Deploy automático

Coolify entra al repo con deploy key: clona, pero no recibe avisos de los push. El deploy lo
pide GitHub Actions (job `deploy` de `.github/workflows/ci.yml`) **solo si los chequeos
pasaron** y el push es a `master`. Sin los secretos, el job avisa y no publica (queda el
Redeploy a mano).

- Secretos del repo: `COOLIFY_WEBHOOK` (Deploy webhook URL de la app, pestaña *Webhooks*) y
  `COOLIFY_TOKEN` (token compartido "github-actions catalizar": permiso **deploy** solamente).
  Se cargan con `scripts/deploy-auto-github.sh` de catalizar-infra.
- En Coolify, *Advanced → Deployment → Auto deploy* queda en **Manual deployments only**: si
  se activara "Deploy on push" con un webhook de GitHub, cada push se publicaría dos veces.

## Terminal del servidor (Coolify → la app → Terminal)

```sh
# Link para elegir o cambiar la contraseña (por ejemplo, la del consultor al migrar o si la olvida)
node scripts/link-acceso.mjs <email>
# Crear un usuario nuevo con su rol y darle el link
node scripts/link-acceso.mjs <email> --crear consultant|member|client
```

El link se imprime una vez, vence en 24 h y sirve una sola vez.

## Migración de datos desde Supabase (una vez, en el corte)

Con la base nueva recién creada (la app ya arrancó y aplicó el esquema, tablas vacías):

```sh
SUPABASE_URL=https://<proyecto>.supabase.co node scripts/migrar-desde-supabase.mjs
```

Pide la service role key por teclado (no queda en el historial). Copia usuarios (sin
contraseñas: Supabase no las expone) y las 20 tablas en una transacción, conservando los ids,
y verifica cantidad e ids por tabla; si algo no coincide, no queda nada copiado.
Ensayado en local el 7-dic-2026: 592 filas + 1 usuario; 6.233 valores comparados con Supabase,
sin diferencias.

## Diferencias de esquema con Supabase (`db/migraciones/001_esquema.sql`)

- El esquema original se creó en parte a mano en Supabase. Se reconstruyó con la estructura que
  publica la API de Supabase y los archivos `supabase/*.sql`. Lo que no estaba en ninguna de las
  dos fuentes (qué pasa al borrar en algunas claves foráneas) está marcado "decidido".
- Enums → `text` con `CHECK`. `recurring_defs.type` acepta los 7 tipos que ofrece la app: en
  Supabase el enum tenía 4 y guardar los otros 3 fallaba.
- Se descarta `recur_defs` (tabla vieja sin uso, 0 filas).
