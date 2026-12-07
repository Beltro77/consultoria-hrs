// Del lado del navegador: llama a las acciones del servidor (lib/acciones/clientInteractions.ts).
// Mismos nombres que cuando usaba Supabase, así los componentes no cambian.
import { envolver } from '@/lib/llamar'
import * as A from '@/lib/acciones/clientInteractions'

export const listInteractions = envolver(A.listInteractions)
export const createInteraction = envolver(A.createInteraction)
export const updateInteraction = envolver(A.updateInteraction)
export const deleteInteraction = envolver(A.deleteInteraction)
