'use server'

import { q, q1 } from '@/lib/server/db'
import { ejecutar, uuid, type Resultado } from '@/lib/server/accion'
import { consultor } from '@/lib/server/sesion'
import type { Subtopic } from '@/lib/types'

function mapSubtopic(row: any): Subtopic {
  return { id: row.id, name: row.name, clientId: row.client_id, createdAt: row.created_at ?? new Date().toISOString() }
}

export async function listSubtopics(clientId: string): Promise<Resultado<Subtopic[]>> {
  return ejecutar(async () => {
    const s = await consultor()
    return (await q(`SELECT * FROM client_subtopics WHERE client_id = $1 AND owner_id = $2 ORDER BY name`, [uuid(clientId), s.perfilId])).map(mapSubtopic)
  })
}

export async function createSubtopic(name: string, clientId: string): Promise<Resultado<Subtopic>> {
  return ejecutar(async () => {
    const s = await consultor()
    const r = await q1(
      `INSERT INTO client_subtopics (name, client_id, owner_id)
       SELECT $1, id, owner_id FROM clients WHERE id = $2 AND owner_id = $3 RETURNING *`,
      [String(name ?? '').trim(), uuid(clientId), s.perfilId],
    )
    if (!r) throw new Error('Cliente no encontrado')
    return mapSubtopic(r)
  })
}

export async function deleteSubtopic(id: string): Promise<Resultado<void>> {
  return ejecutar(async () => {
    const s = await consultor()
    await q(`DELETE FROM client_subtopics WHERE id = $1 AND owner_id = $2`, [uuid(id), s.perfilId])
  })
}
