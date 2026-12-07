'use server'

import { q } from '@/lib/server/db'
import { ejecutar, ErrorVisible, type Resultado } from '@/lib/server/accion'
import { consultor } from '@/lib/server/sesion'

// Guarda la suscripción push del navegador del consultor (para los avisos de leads nuevos).
export async function guardarSuscripcionPush(sub: { endpoint?: string; p256dh?: string; auth?: string }): Promise<Resultado<void>> {
  return ejecutar(async () => {
    const s = await consultor()
    const { endpoint, p256dh, auth } = sub ?? {}
    const valida =
      typeof endpoint === 'string' && /^https:\/\//.test(endpoint) && endpoint.length <= 1000 &&
      typeof p256dh === 'string' && p256dh.length <= 200 &&
      typeof auth === 'string' && auth.length <= 100
    if (!valida) throw new ErrorVisible('Suscripción push inválida.')
    await q(
      `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ($1, $2, $3, $4)
       ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth`,
      [s.usuarioId, endpoint, p256dh, auth],
    )
  })
}
