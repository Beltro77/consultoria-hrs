'use server'

import { insertarOActualizar, q, q1 } from '@/lib/server/db'
import { ejecutar, uuid, uuidONulo, type Resultado } from '@/lib/server/accion'
import { consultor } from '@/lib/server/sesion'
import type { HourEntry, HourEntryInput } from '@/lib/types'

function mapHourEntry(row: any): HourEntry {
  const taskName = row.task_name ?? undefined
  return {
    id: row.id,
    clientId: row.client_id,
    subtopicId: row.subtopic_id ?? undefined,
    taskId: row.task_id ?? undefined,
    taskName,
    task: taskName,
    detail: row.detail ?? undefined,
    hours: row.hours,
    date: row.date,
    createdAt: row.created_at ?? new Date().toISOString(),
  }
}

export async function listEntries(): Promise<Resultado<HourEntry[]>> {
  return ejecutar(async () => {
    const s = await consultor()
    return (await q(`SELECT * FROM hour_entries WHERE owner_id = $1 ORDER BY date DESC`, [s.perfilId])).map(mapHourEntry)
  })
}

export async function getEntry(id: string): Promise<Resultado<HourEntry | null>> {
  return ejecutar(async () => {
    const s = await consultor()
    const r = await q1(`SELECT * FROM hour_entries WHERE id = $1 AND owner_id = $2`, [uuid(id), s.perfilId])
    return r ? mapHourEntry(r) : null
  })
}

export async function upsertEntry(entry: HourEntryInput): Promise<Resultado<void>> {
  return ejecutar(async () => {
    const s = await consultor()
    const campos: Record<string, unknown> = {
      client_id: uuidONulo(entry.clientId, 'clientId'),
      subtopic_id: uuidONulo(entry.subtopicId, 'subtopicId'),
      task_id: uuidONulo(entry.taskId, 'taskId'),
      task_name: entry.taskName ?? entry.task ?? null,
      detail: entry.detail ?? null,
      hours: entry.hours,
      date: entry.date,
      created_at: entry.createdAt ?? new Date().toISOString(),
      owner_id: s.perfilId,
    }
    if (entry.id) campos.id = uuid(entry.id)
    await insertarOActualizar('hour_entries', campos)
  })
}

export async function deleteEntry(id: string): Promise<Resultado<void>> {
  return ejecutar(async () => {
    const s = await consultor()
    await q(`DELETE FROM hour_entries WHERE id = $1 AND owner_id = $2`, [uuid(id), s.perfilId])
  })
}
