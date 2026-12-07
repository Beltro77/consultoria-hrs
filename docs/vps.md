# consultoria-hrs en el VPS de Catalizar (Coolify)

Rama `vps-coolify`. **Solo se muda la app**: la base, el login (Supabase Auth) y las reglas de
seguridad (RLS) siguen en Supabase. Pasar la base a Postgres del VPS es un proyecto aparte
(reescribir login, invitaciones, recuperación de contraseña y las políticas RLS).

## Qué cambia

| Pieza | Vercel | VPS |
|---|---|---|
| Servidor | Funciones de Vercel | `next build --webpack` con `output: "standalone"` (solo fuera de Vercel) → `node server.js` en Docker. |
| Healthcheck | — | `/healthz` (no toca Supabase). |
| Deploys de Vercel | desde git | desactivados en esta rama (`vercel.json`). |

## Coolify

- Build pack **Dockerfile**, *Ports Exposes* `3000`, dominio `https://consultoria-hrs.apps.catalizar.com.ar`.
- *Inject build args to Dockerfile*: **desactivado**. El Dockerfile declara solo las `NEXT_PUBLIC_*`
  (públicas); los secretos se leen en ejecución y no quedan en la imagen.
- Variables:

| Variable | Valor |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | las del proyecto de Supabase (públicas) |
| `NEXT_PUBLIC_APP_URL` | `https://consultoria-hrs.apps.catalizar.com.ar` |
| `SUPABASE_SERVICE_ROLE_KEY` | secreta (Supabase → Settings → API) |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | par nuevo (`npx web-push generate-vapid-keys`): las suscripciones push son por dirección, así que con el dominio nuevo cada consultor vuelve a activar las notificaciones. |

## Supabase (una vez, en el panel)

*Authentication → URL Configuration*: **Site URL** `https://consultoria-hrs.apps.catalizar.com.ar`
y agregar esa dirección (con `/**`) a **Redirect URLs**. Sin esto, los mails de invitación y de
recuperar contraseña llevan a la dirección vieja.
