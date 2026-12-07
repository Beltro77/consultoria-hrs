# consultoria-hrs en el VPS de Catalizar (Coolify): app de Next (standalone) con login propio
# y la base en el Postgres compartido del VPS (DATABASE_URL, solo en ejecución).
# Al arrancar aplica las migraciones de db/migraciones (instrumentation-node.ts).
# ---------- 1) Build ----------
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Solo las NEXT_PUBLIC_* (públicas: terminan en el navegador) se usan en el build.
# Los secretos (DATABASE_URL, VAPID_PRIVATE_KEY) NO se declaran acá: se leen en ejecución
# y no quedan en la imagen.
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY
ARG NEXT_PUBLIC_VAPID_PUBLIC_KEY
ARG NEXT_PUBLIC_APP_URL
ENV NEXT_TELEMETRY_DISABLED=1
RUN npx next build --webpack

# ---------- 2) Ejecución ----------
FROM node:24-alpine
WORKDIR /app
# Hora de Argentina para las fechas que arma el servidor (tareas recurrentes, tablero).
RUN apk add --no-cache tzdata
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0 TZ=America/Argentina/Buenos_Aires
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
# Migraciones (se aplican al arrancar) y scripts de terminal (link-acceso, migrar-desde-supabase).
COPY --from=build --chown=node:node /app/db ./db
COPY --from=build --chown=node:node /app/scripts ./scripts
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/healthz >/dev/null || exit 1
CMD ["node", "server.js"]
