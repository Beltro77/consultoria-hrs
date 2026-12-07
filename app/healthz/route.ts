// Healthcheck del contenedor (VPS de Catalizar). Prueba la base: si no responde (o el
// arranque falló, ver instrumentation.ts), Docker marca el contenedor como unhealthy y en
// un deploy Coolify mantiene la versión anterior.
import { q } from '@/lib/server/db'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    await q('SELECT 1')
    return new Response('ok', { headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return new Response('sin base', { status: 503, headers: { 'Cache-Control': 'no-store' } })
  }
}
