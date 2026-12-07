import 'server-only'
import type { PoolClient } from 'pg'
import { asignaciones } from './db'
import { ErrorVisible } from './accion'

// Lo que en Supabase hacía un disparador (supabase/v13, creado a mano en el editor):
// cada alta o cambio de estado queda en client_status_history, y al pasar a activo o
// confirmado sin fecha de inicio, since_date toma la fecha del día (hora de Argentina).
// Reconstruido a partir de los datos (29 filas de historial); el texto original no estaba.
const HOY_AR = `(now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date`

async function registrarEstado(c: PoolClient, clientId: string, viejo: string | null, nuevo: string | null, usuarioId: string) {
  if (nuevo === null || nuevo === viejo) return
  await c.query(
    `INSERT INTO client_status_history (client_id, old_status, new_status, changed_by) VALUES ($1, $2, $3, $4)`,
    [clientId, viejo, nuevo, usuarioId],
  )
  if (nuevo === 'activo' || nuevo === 'confirmado') {
    await c.query(`UPDATE clients SET since_date = ${HOY_AR} WHERE id = $1 AND since_date IS NULL`, [clientId])
  }
}

export async function insertarCliente(c: PoolClient, campos: Record<string, unknown>, usuarioId: string): Promise<string> {
  const cols = Object.keys(campos)
  const r = await c.query<{ id: string; status: string | null }>(
    `INSERT INTO clients (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id, status`,
    cols.map(k => campos[k]),
  )
  await registrarEstado(c, r.rows[0].id, null, r.rows[0].status, usuarioId)
  return r.rows[0].id
}

// Actualiza un cliente propio; si cambió el estado, lo registra.
export async function actualizarCliente(c: PoolClient, id: string, perfilId: string, campos: Record<string, unknown>, usuarioId: string) {
  const antes = await c.query<{ status: string | null }>(`SELECT status FROM clients WHERE id = $1 AND owner_id = $2 FOR UPDATE`, [id, perfilId])
  if (!antes.rows[0]) throw new ErrorVisible('Cliente no encontrado.')
  const a = asignaciones(campos, 3)
  await c.query(`UPDATE clients SET ${a.sql} WHERE id = $1 AND owner_id = $2`, [id, perfilId, ...a.valores])
  if ('status' in campos) await registrarEstado(c, id, antes.rows[0].status, campos.status as string | null, usuarioId)
}

// Cliente nuevo en estado "lead" (alta manual o conversión de un lead del formulario).
export async function crearClienteDesdeLead(
  c: PoolClient,
  perfilId: string,
  usuarioId: string,
  input: { name: string; contactName?: string; contactPosition?: string; contactEmail?: string; website?: string; serviceCategory?: string; description?: string; notes?: string },
): Promise<string> {
  return insertarCliente(c, {
    name: input.name,
    color_index: 0,
    owner_id: perfilId,
    status: 'lead',
    contact_name: input.contactName ?? null,
    contact_position: input.contactPosition ?? null,
    contact_email: input.contactEmail ?? null,
    website: input.website ?? null,
    service_category: input.serviceCategory ?? null,
    description: input.description ?? null,
    notes: input.notes ?? null,
  }, usuarioId)
}
