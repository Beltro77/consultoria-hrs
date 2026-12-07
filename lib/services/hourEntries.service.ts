// Del lado del navegador: llama a las acciones del servidor (lib/acciones/hourEntries.ts).
// Mismos nombres que cuando usaba Supabase, así los componentes no cambian.
import { envolver } from '@/lib/llamar'
import * as A from '@/lib/acciones/hourEntries'

export const listEntries = envolver(A.listEntries)
export const getEntry = envolver(A.getEntry)
export const upsertEntry = envolver(A.upsertEntry)
export const deleteEntry = envolver(A.deleteEntry)
