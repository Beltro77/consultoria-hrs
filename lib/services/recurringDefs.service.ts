// Del lado del navegador: llama a las acciones del servidor (lib/acciones/recurringDefs.ts).
// Mismos nombres que cuando usaba Supabase, así los componentes no cambian.
import { envolver } from '@/lib/llamar'
import * as A from '@/lib/acciones/recurringDefs'

export const listRecurringDefs = envolver(A.listRecurringDefs)
export const getRecurringDef = envolver(A.getRecurringDef)
export const upsertRecurringDef = envolver(A.upsertRecurringDef)
export const deleteRecurringDef = envolver(A.deleteRecurringDef)
