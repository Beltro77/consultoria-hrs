// Healthcheck del contenedor (VPS de Catalizar): responde sin tocar Supabase.
export const dynamic = 'force-dynamic'

export function GET() {
  return new Response('ok', { headers: { 'Cache-Control': 'no-store' } })
}
