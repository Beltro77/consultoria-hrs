'use server'

import { q, q1, transaccion } from '@/lib/server/db'
import { ejecutar, ErrorVisible, uuid, type Resultado } from '@/lib/server/accion'
import { consultor } from '@/lib/server/sesion'
import { actualizarCliente, crearClienteDesdeLead, insertarCliente } from '@/lib/server/clientes'
import {
  INTERNAL_CLIENT_NAME_ALIASES,
  INTERNAL_CLIENT_PRESETS,
  INTERNAL_CLIENT_ROOT_NAME,
  INTERNAL_CLIENT_SUBTOPICS,
  type Client,
  type ClientInput,
  type ClientServiceCategory,
  type ClientSourceType,
} from '@/lib/types'

function mapClient(row: any): Client {
  return {
    id: row.id,
    name: row.name,
    rate: row.rate ?? undefined,
    colorIndex: row.color_index ?? 0,
    status: row.status ?? undefined,
    sourceType: (row.source_type as ClientSourceType) ?? undefined,
    description: row.description ?? undefined,
    serviceCategory: (row.service_category as ClientServiceCategory) ?? undefined,
    notes: row.notes ?? undefined,
    sinceDate: row.since_date ?? undefined,
    nextActionDate: row.next_action_date ?? undefined,
    contactName: row.contact_name ?? undefined,
    contactPosition: row.contact_position ?? undefined,
    contactEmail: row.contact_email ?? undefined,
    contactPhone: row.contact_phone ?? undefined,
    website: row.website ?? undefined,
  }
}

export async function listClients(): Promise<Resultado<Client[]>> {
  return ejecutar(async () => {
    const s = await consultor()
    return (await q(`SELECT * FROM clients WHERE owner_id = $1 ORDER BY name`, [s.perfilId])).map(mapClient)
  })
}

export async function getClient(id: string): Promise<Resultado<Client | null>> {
  return ejecutar(async () => {
    const s = await consultor()
    const r = await q1(`SELECT * FROM clients WHERE id = $1 AND owner_id = $2`, [uuid(id), s.perfilId])
    return r ? mapClient(r) : null
  })
}

export async function upsertClient(client: ClientInput): Promise<Resultado<void>> {
  return ejecutar(async () => {
    const s = await consultor()
    if (INTERNAL_CLIENT_NAME_ALIASES.has(String(client.name ?? '').trim())) {
      throw new ErrorVisible('Ese nombre está reservado para el cliente interno Catalizar.')
    }
    const campos: Record<string, unknown> = {
      name: client.name,
      rate: client.rate ?? null,
      color_index: client.colorIndex ?? 0,
      status: client.status ?? null,
      source_type: client.sourceType ?? null,
      description: client.description ?? null,
      service_category: client.serviceCategory ?? null,
      contact_name: client.contactName ?? null,
      contact_position: client.contactPosition ?? null,
      contact_email: client.contactEmail ?? null,
      contact_phone: client.contactPhone ?? null,
    }
    await transaccion(async c => {
      if (client.id) {
        const id = uuid(client.id)
        const existe = await c.query(`SELECT owner_id FROM clients WHERE id = $1`, [id])
        if (existe.rows[0]) return actualizarCliente(c, id, s.perfilId, campos, s.usuarioId)
        await insertarCliente(c, { id, owner_id: s.perfilId, ...campos }, s.usuarioId)
      } else {
        await insertarCliente(c, { owner_id: s.perfilId, ...campos }, s.usuarioId)
      }
    })
  })
}

export async function createClientFromLead(input: {
  name: string
  contactName?: string
  contactPosition?: string
  contactEmail?: string
  website?: string
  serviceCategory?: ClientServiceCategory
  description?: string
  notes?: string
}): Promise<Resultado<string>> {
  return ejecutar(async () => {
    const s = await consultor()
    return transaccion(c => crearClienteDesdeLead(c, s.perfilId, s.usuarioId, input))
  })
}

export async function updateClient(client: Client): Promise<Resultado<void>> {
  return ejecutar(async () => {
    const s = await consultor()
    const p: Record<string, unknown> = { updated_at: new Date().toISOString() }
    if (client.rate !== undefined)            p.rate             = client.rate
    if (client.colorIndex !== undefined)      p.color_index      = client.colorIndex
    if (client.status !== undefined)          p.status           = client.status
    if (client.sourceType !== undefined)      p.source_type      = client.sourceType
    if (client.description !== undefined)     p.description      = client.description
    if (client.serviceCategory !== undefined) p.service_category = client.serviceCategory
    if (client.notes !== undefined)           p.notes            = client.notes
    if (client.sinceDate !== undefined)       p.since_date       = client.sinceDate || null
    if (client.nextActionDate !== undefined)  p.next_action_date = client.nextActionDate || null
    if (client.contactName !== undefined)     p.contact_name     = client.contactName
    if (client.contactPosition !== undefined) p.contact_position = client.contactPosition
    if (client.contactEmail !== undefined)    p.contact_email    = client.contactEmail
    if (client.contactPhone !== undefined)    p.contact_phone    = client.contactPhone
    if (client.website !== undefined)         p.website          = client.website
    await transaccion(c => actualizarCliente(c, uuid(client.id), s.perfilId, p, s.usuarioId))
  })
}

export async function deleteClient(id: string): Promise<Resultado<void>> {
  return ejecutar(async () => {
    const s = await consultor()
    const cid = uuid(id)
    await transaccion(async c => {
      const cli = (await c.query<{ name: string }>(`SELECT name FROM clients WHERE id = $1 AND owner_id = $2 FOR UPDATE`, [cid, s.perfilId])).rows[0]
      if (!cli) throw new ErrorVisible('Cliente no encontrado.')
      if (INTERNAL_CLIENT_NAME_ALIASES.has(cli.name)) throw new ErrorVisible('No se puede eliminar un cliente interno.')
      const n = (await c.query<{ n: number }>(`SELECT count(*)::int AS n FROM hour_entries WHERE client_id = $1`, [cid])).rows[0].n
      if (n > 0) throw new ErrorVisible('No se puede eliminar un cliente con registros asociados.')
      await c.query(`DELETE FROM clients WHERE id = $1 AND owner_id = $2`, [cid, s.perfilId])
    })
  })
}

// Crea los clientes internos (Catalizar y sus áreas) y los subtemas de Catalizar si faltan.
// Antes eran dos llamadas desde el navegador al iniciar; ahora una sola.
export async function ensureInternalData(): Promise<Resultado<void>> {
  return ejecutar(async () => {
    const s = await consultor()
    await transaccion(async c => {
      for (const preset of INTERNAL_CLIENT_PRESETS) {
        const existe = await c.query(`SELECT 1 FROM clients WHERE owner_id = $1 AND name = $2 LIMIT 1`, [s.perfilId, preset.name])
        if (existe.rowCount) continue
        await insertarCliente(c, { name: preset.name, rate: null, color_index: preset.colorIndex, owner_id: s.perfilId }, s.usuarioId)
      }
      const cat = (await c.query<{ id: string }>(
        `SELECT id FROM clients WHERE owner_id = $1 AND name = $2 ORDER BY created_at LIMIT 1`,
        [s.perfilId, INTERNAL_CLIENT_ROOT_NAME],
      )).rows[0]
      if (!cat) return
      for (const nombre of INTERNAL_CLIENT_SUBTOPICS) {
        await c.query(
          `INSERT INTO client_subtopics (name, client_id, owner_id)
           SELECT $1, $2, $3 WHERE NOT EXISTS (SELECT 1 FROM client_subtopics WHERE client_id = $2 AND name = $1 AND owner_id = $3)`,
          [nombre, cat.id, s.perfilId],
        )
      }
    })
  })
}

// Tablero: altas del mes y clientes que pasaron a activo/confirmado en el mes (hora de Argentina).
export async function getMonthlyDashboardCounts(): Promise<Resultado<{ leadsDelMes: number; clientesNuevosDelMes: number }>> {
  return ejecutar(async () => {
    const s = await consultor()
    const r = await q1<{ leads: number; nuevos: number }>(
      `WITH mes AS (
         SELECT m AT TIME ZONE 'America/Argentina/Buenos_Aires' AS desde,
                (m + interval '1 month') AT TIME ZONE 'America/Argentina/Buenos_Aires' AS hasta
           FROM date_trunc('month', now() AT TIME ZONE 'America/Argentina/Buenos_Aires') AS m
       )
       SELECT
         (SELECT count(*)::int FROM clients, mes WHERE owner_id = $1 AND created_at >= mes.desde AND created_at < mes.hasta) AS leads,
         (SELECT count(DISTINCT h.client_id)::int FROM client_status_history h JOIN clients c ON c.id = h.client_id, mes
           WHERE c.owner_id = $1 AND h.new_status IN ('activo', 'confirmado')
             AND h.changed_at >= mes.desde AND h.changed_at < mes.hasta) AS nuevos`,
      [s.perfilId],
    )
    return { leadsDelMes: r?.leads ?? 0, clientesNuevosDelMes: r?.nuevos ?? 0 }
  })
}
