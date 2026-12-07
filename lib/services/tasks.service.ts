// Del lado del navegador: llama a las acciones del servidor (lib/acciones/tasks.ts).
// Mismos nombres que cuando usaba Supabase, así los componentes no cambian.
import { envolver } from '@/lib/llamar'
import * as A from '@/lib/acciones/tasks'

export const listTasks = envolver(A.listTasks)
export const getTask = envolver(A.getTask)
export const upsertTask = envolver(A.upsertTask)
export const syncRevisitarTask = envolver(A.syncRevisitarTask)
export const deleteTask = envolver(A.deleteTask)
export const syncRecurringTasks = envolver(A.syncRecurringTasks)
