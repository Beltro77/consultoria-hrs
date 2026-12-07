import type { RecurDef } from '@/lib/types'

export function mapRecurringDef(row: any): RecurDef {
  return {
    id: row.id,
    title: row.title,
    desc: row.description ?? undefined,
    type: row.type,
    day: row.day ?? undefined,
    weekday: row.weekday ?? undefined,
    startDate: row.start_date,
    active: row.active ?? true,
    createdAt: row.created_at ?? new Date().toISOString(),
    updatedAt: row.updated_at ?? new Date().toISOString(),
  }
}
