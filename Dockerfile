# consultoria-hrs en el VPS de Catalizar (Coolify). La base y el login siguen en Supabase:
# este contenedor solo sirve la app de Next (standalone) y sus rutas /api.
# ---------- 1) Build ----------
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Solo las NEXT_PUBLIC_* (públicas: terminan en el navegador) se usan en el build.
# Los secretos (SUPABASE_SERVICE_ROLE_KEY, VAPID_PRIVATE_KEY) NO se declaran acá: se leen
# en ejecución y no quedan en la imagen.
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY
ARG NEXT_PUBLIC_VAPID_PUBLIC_KEY
ARG NEXT_PUBLIC_APP_URL
ENV NEXT_TELEMETRY_DISABLED=1
RUN npx next build --webpack

# ---------- 2) Ejecución ----------
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/healthz >/dev/null || exit 1
CMD ["node", "server.js"]
