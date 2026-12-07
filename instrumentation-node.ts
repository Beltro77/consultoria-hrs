// 1) En el VPS: si DATABASE_URL no es de este cliente, no sigue (el servidor queda con 500).
// 2) Aplica las migraciones pendientes de db/migraciones.
import { enVps, verificarCliente } from '@/lib/server/cliente-vps'
import { migrar } from '@/lib/server/migraciones'

if (process.env.DATABASE_URL) {
  if (enVps()) verificarCliente(process.env.DATABASE_URL)
  await migrar()
}
