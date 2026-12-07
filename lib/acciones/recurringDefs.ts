'use server'

import { insertarOActualizar, q, q1 } from '@/lib/server/db'
import { ejecutar, uuid, type Resultado } from '@/lib/server/accion'
import { consultor } from '@/lib/server/sesion'
import { mapRecurringDef } from '@/lib/server/mapeos'
import type { RecurDef, RecurDefInput } from '@/lib/types'

export async function listRecurringDefs(): Promise<Resultado<RecurDef[]>> {
  return ejecutar(async () => {
    const s = await consultor()
    return (await q(`SELECT * FROM recurring_defs WHERE owner_id = $1 ORDER BY start_date`, [s.perfilId])).map(mapRecurringDef)
  })
}

export async function getRecurringDef(id: string): Promise<Resultado<RecurDef | null>> {
  return ejecutar(async () => {
    const s = await consultor()
    const r = await q1(`SELECT * FROM recurring_defs WHERE id = $1 AND owner_id = $2`, [uuid(id), s.perfilId])
    return r ? mapRecurringDef(r) : null
  })
}

export async function upsertRecurringDef(def: RecurDefInput): Promise<Resultado<void>> {
  return ejecutar(async () => {
    const s = await consultor()
    const campos: Record<string, unknown> = {
      title: def.title,
      description: def.desc ?? null,
      type: def.type,
      day: def.day ?? null,
      weekday: def.weekday ?? null,
      start_date: def.startDate,
      active: def.active ?? true,
      created_at: def.createdAt ?? new Date().toISOString(),
      owner_id: s.perfilId,
    }
    if (def.id) campos.id = uuid(def.id)
    await insertarOActualizar('recurring_defs', campos, 'updated_at = now()')
  })
}

export async function deleteRecurringDef(id: string): Promise<Resultado<void>> {
  return ejecutar(async () => {
    const s = await consultor()
    await q(`DELETE FROM recurring_defs WHERE id = $1 AND owner_id = $2`, [uuid(id), s.perfilId])
  })
}
