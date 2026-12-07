'use server'

import { asignaciones, q, q1 } from '@/lib/server/db'
import { ejecutar, ErrorVisible, uuid, type Resultado } from '@/lib/server/accion'
import { consultor } from '@/lib/server/sesion'
import type { ClientInteraction, ClientInteractionInput } from '@/lib/types'

function mapInteraction(row: any): ClientInteraction {
  return {
    id:             row.id,
    clientId:       row.client_id,
    date:           row.date,
    type:           row.type,
    summary:        row.summary ?? undefined,
    clientResponse: row.client_response ?? undefined,
    nextSteps:      row.next_steps ?? undefined,
    status:         row.status ?? 'abierto',
    priority:       row.priority ?? 'normal',
    nextActionDate: row.next_action_date ?? undefined,
    notes:          row.notes ?? undefined,
    createdAt:      row.created_at ?? new Date().toISOString(),
    updatedAt:      row.updated_at ?? new Date().toISOString(),
  }
}

export async function listInteractions(clientId: string): Promise<Resultado<ClientInteraction[]>> {
  return ejecutar(async () => {
    const s = await consultor()
    return (await q(`SELECT * FROM client_interactions WHERE client_id = $1 AND owner_id = $2 ORDER BY date DESC`, [uuid(clientId), s.perfilId])).map(mapInteraction)
  })
}

export async function createInteraction(input: ClientInteractionInput): Promise<Resultado<ClientInteraction>> {
  return ejecutar(async () => {
    const s = await consultor()
    const r = await q1(
      `INSERT INTO client_interactions (client_id, date, type, summary, client_response, next_steps, status, priority,
                                        next_action_date, notes, owner_id)
       SELECT id, $2, $3, $4, $5, $6, $7, $8, $9, $10, owner_id FROM clients WHERE id = $1 AND owner_id = $11
       RETURNING *`,
      [
        uuid(input.clientId, 'clientId'), input.date, input.type, input.summary ?? null, input.clientResponse ?? null,
        input.nextSteps ?? null, input.status ?? 'abierto', input.priority ?? 'normal', input.nextActionDate || null,
        input.notes ?? null, s.perfilId,
      ],
    )
    if (!r) throw new ErrorVisible('Cliente no encontrado.')
    return mapInteraction(r)
  })
}

export async function updateInteraction(id: string, input: Partial<ClientInteractionInput>): Promise<Resultado<void>> {
  return ejecutar(async () => {
    const s = await consultor()
    const p: Record<string, unknown> = { updated_at: new Date().toISOString() }
    if (input.date !== undefined)           p.date             = input.date
    if (input.type !== undefined)           p.type             = input.type
    if (input.summary !== undefined)        p.summary          = input.summary
    if (input.clientResponse !== undefined) p.client_response  = input.clientResponse
    if (input.nextSteps !== undefined)      p.next_steps       = input.nextSteps
    if (input.status !== undefined)         p.status           = input.status
    if (input.priority !== undefined)       p.priority         = input.priority
    if (input.nextActionDate !== undefined) p.next_action_date = input.nextActionDate || null
    if (input.notes !== undefined)          p.notes            = input.notes
    const a = asignaciones(p, 3)
    await q(`UPDATE client_interactions SET ${a.sql} WHERE id = $1 AND owner_id = $2`, [uuid(id), s.perfilId, ...a.valores])
  })
}

export async function deleteInteraction(id: string): Promise<Resultado<void>> {
  return ejecutar(async () => {
    const s = await consultor()
    await q(`DELETE FROM client_interactions WHERE id = $1 AND owner_id = $2`, [uuid(id), s.perfilId])
  })
}
