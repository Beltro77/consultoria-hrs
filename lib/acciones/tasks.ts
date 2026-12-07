'use server'

import { insertarOActualizar, q, q1 } from '@/lib/server/db'
import { ejecutar, uuid, uuidONulo, type Resultado } from '@/lib/server/accion'
import { consultor, type Sesion } from '@/lib/server/sesion'
import type { RecurDef, Task, TaskInput } from '@/lib/types'
import { mapRecurringDef } from '@/lib/server/mapeos'

function mapTask(row: any): Task {
  return {
    id: row.id,
    title: row.title,
    desc: row.description ?? undefined,
    date: row.date,
    originalDate: row.original_date,
    status: row.status,
    type: row.type,
    recurDefId: row.recur_def_id ?? undefined,
    createdAt: row.created_at ?? new Date().toISOString(),
  }
}

async function guardarTarea(s: Sesion, task: TaskInput): Promise<void> {
  const campos: Record<string, unknown> = {
    title: task.title,
    description: task.desc ?? null,
    date: task.date,
    original_date: task.originalDate,
    status: task.status,
    type: task.type,
    recur_def_id: uuidONulo(task.recurDefId, 'recurDefId'),
    created_at: task.createdAt ?? new Date().toISOString(),
    owner_id: s.perfilId,
  }
  if (task.id) campos.id = uuid(task.id)
  await insertarOActualizar('tasks', campos, 'updated_at = now()')
}

export async function listTasks(): Promise<Resultado<Task[]>> {
  return ejecutar(async () => {
    const s = await consultor()
    return (await q(`SELECT * FROM tasks WHERE owner_id = $1 ORDER BY date`, [s.perfilId])).map(mapTask)
  })
}

export async function getTask(id: string): Promise<Resultado<Task | null>> {
  return ejecutar(async () => {
    const s = await consultor()
    const r = await q1(`SELECT * FROM tasks WHERE id = $1 AND owner_id = $2`, [uuid(id), s.perfilId])
    return r ? mapTask(r) : null
  })
}

export async function upsertTask(task: TaskInput): Promise<Resultado<void>> {
  return ejecutar(async () => guardarTarea(await consultor(), task))
}

export async function syncRevisitarTask(clientName: string, date: string | undefined): Promise<Resultado<void>> {
  return ejecutar(async () => {
    const s = await consultor()
    const title = `Revisitar: ${clientName}`
    await q(`DELETE FROM tasks WHERE owner_id = $1 AND title = $2 AND type = 'puntual'`, [s.perfilId, title])
    if (date) {
      await guardarTarea(s, { title, date, originalDate: date, status: 'pendiente', type: 'puntual', createdAt: new Date().toISOString() })
    }
  })
}

export async function deleteTask(id: string): Promise<Resultado<void>> {
  return ejecutar(async () => {
    const s = await consultor()
    await q(`DELETE FROM tasks WHERE id = $1 AND owner_id = $2`, [uuid(id), s.perfilId])
  })
}

// Fechas "AAAA-MM-DD" en la zona del servidor (TZ=America/Argentina/Buenos_Aires en el
// Dockerfile; antes se calculaban en el navegador, también en hora de Argentina).
function toDateStr(d: Date): string {
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-')
}

// Genera las tareas de las definiciones recurrentes desde 7 días atrás hasta 45 adelante.
export async function syncRecurringTasks(): Promise<Resultado<void>> {
  return ejecutar(async () => {
    const s = await consultor()
    const defs: RecurDef[] = (await q(`SELECT * FROM recurring_defs WHERE owner_id = $1 ORDER BY start_date`, [s.perfilId])).map(mapRecurringDef)
    const existentes = await q<{ recur_def_id: string; original_date: string }>(
      `SELECT recur_def_id, original_date FROM tasks WHERE owner_id = $1 AND recur_def_id IS NOT NULL`,
      [s.perfilId],
    )
    const existing = new Set(existentes.map(t => `${t.recur_def_id}_${t.original_date}`))
    const nuevas: TaskInput[] = []

    defs.forEach(def => {
      for (let i = -7; i <= 45; i++) {
        const d = new Date()
        d.setDate(d.getDate() + i)
        const dstr = toDateStr(d)
        if (dstr < def.startDate) continue

        let match = false
        if (def.type === 'monthly-start') {
          match = d.getDate() === 1
        } else if (def.type === 'monthly-end') {
          const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
          match = d.getDate() === last
        } else if (def.type === 'monthly-last-bizday') {
          const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0)
          while (lastDay.getDay() === 0 || lastDay.getDay() === 6) lastDay.setDate(lastDay.getDate() - 1)
          match = toDateStr(d) === toDateStr(lastDay)
        } else if (def.type === 'monthly-day') {
          match = def.day !== undefined && d.getDate() === def.day
        } else if (def.type === 'monthly-first-weekday') {
          if (def.weekday !== undefined) {
            const first = new Date(d.getFullYear(), d.getMonth(), 1)
            const diff = (def.weekday - first.getDay() + 7) % 7
            match = toDateStr(d) === toDateStr(new Date(d.getFullYear(), d.getMonth(), 1 + diff))
          }
        } else if (def.type === 'monthly-last-weekday') {
          if (def.weekday !== undefined) {
            const last = new Date(d.getFullYear(), d.getMonth() + 1, 0)
            const diff = (last.getDay() - def.weekday + 7) % 7
            match = toDateStr(d) === toDateStr(new Date(d.getFullYear(), d.getMonth() + 1, 0 - diff))
          }
        } else if (def.type === 'weekly') {
          match = def.weekday !== undefined && d.getDay() === def.weekday
        }

        const key = `${def.id}_${dstr}`
        if (match && !existing.has(key)) {
          nuevas.push({
            title: def.title, desc: def.desc, date: dstr, originalDate: dstr,
            status: 'pendiente', type: 'recurrente', recurDefId: def.id, createdAt: new Date().toISOString(),
          })
          existing.add(key)
        }
      }
    })
    for (const t of nuevas) await guardarTarea(s, t)
  })
}
