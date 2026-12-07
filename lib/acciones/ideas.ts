'use server'

import { asignaciones, q, q1 } from '@/lib/server/db'
import { ejecutar, uuid, uuidONulo, type Resultado } from '@/lib/server/accion'
import { consultor } from '@/lib/server/sesion'
import type { Idea, IdeaInput } from '@/lib/types'

function mapIdea(row: any): Idea {
  return {
    id:               row.id,
    itemType:         row.item_type ?? 'idea',
    clientId:         row.client_id ?? null,
    subtopicId:       row.subtopic_id ?? null,
    title:            row.title,
    description:      row.description ?? undefined,
    category:         row.category ?? undefined,
    impactEstimated:  row.impact_estimated ?? undefined,
    effortEstimated:  row.effort_estimated ?? undefined,
    priority:         row.priority ?? 'normal',
    status:           row.status ?? 'nueva',
    dueDate:          row.due_date ?? undefined,
    nextStep:         row.next_step ?? undefined,
    notes:            row.notes ?? undefined,
    createdAt:        row.created_at ?? new Date().toISOString(),
    updatedAt:        row.updated_at ?? new Date().toISOString(),
  }
}

export async function listIdeas(): Promise<Resultado<Idea[]>> {
  return ejecutar(async () => {
    const s = await consultor()
    return (await q(`SELECT * FROM ideas WHERE owner_id = $1 ORDER BY created_at DESC`, [s.perfilId])).map(mapIdea)
  })
}

export async function createIdea(input: IdeaInput): Promise<Resultado<Idea>> {
  return ejecutar(async () => {
    const s = await consultor()
    const r = await q1(
      `INSERT INTO ideas (owner_id, item_type, client_id, subtopic_id, title, description, category,
                          impact_estimated, effort_estimated, priority, status, due_date, next_step, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING *`,
      [
        s.perfilId, input.itemType ?? 'idea', uuidONulo(input.clientId, 'clientId'), uuidONulo(input.subtopicId, 'subtopicId'),
        input.title, input.description ?? null, input.category ?? null, input.impactEstimated ?? null,
        input.effortEstimated ?? null, input.priority ?? 'normal', input.status ?? 'nueva', input.dueDate || null,
        input.nextStep ?? null, input.notes ?? null,
      ],
    )
    return mapIdea(r)
  })
}

export async function updateIdea(id: string, input: Partial<IdeaInput>): Promise<Resultado<void>> {
  return ejecutar(async () => {
    const s = await consultor()
    const p: Record<string, unknown> = { updated_at: new Date().toISOString() }
    if (input.title !== undefined)            p.title            = input.title
    if (input.description !== undefined)      p.description      = input.description
    if (input.category !== undefined)         p.category         = input.category
    if (input.impactEstimated !== undefined)  p.impact_estimated = input.impactEstimated
    if (input.effortEstimated !== undefined)  p.effort_estimated = input.effortEstimated
    if (input.priority !== undefined)         p.priority         = input.priority
    if (input.status !== undefined)           p.status           = input.status
    if (input.dueDate !== undefined)          p.due_date         = input.dueDate || null
    if (input.nextStep !== undefined)         p.next_step        = input.nextStep
    if (input.notes !== undefined)            p.notes            = input.notes
    if (input.itemType !== undefined)         p.item_type        = input.itemType
    if (input.clientId !== undefined)         p.client_id        = uuidONulo(input.clientId, 'clientId')
    if (input.subtopicId !== undefined)       p.subtopic_id      = uuidONulo(input.subtopicId, 'subtopicId')
    const a = asignaciones(p, 3)
    await q(`UPDATE ideas SET ${a.sql} WHERE id = $1 AND owner_id = $2`, [uuid(id), s.perfilId, ...a.valores])
  })
}

export async function deleteIdea(id: string): Promise<Resultado<void>> {
  return ejecutar(async () => {
    const s = await consultor()
    await q(`DELETE FROM ideas WHERE id = $1 AND owner_id = $2`, [uuid(id), s.perfilId])
  })
}
