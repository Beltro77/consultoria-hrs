// Del lado del navegador: llama a las acciones del servidor (lib/acciones/subtopics.ts).
// Mismos nombres que cuando usaba Supabase, así los componentes no cambian.
import { envolver } from '@/lib/llamar'
import * as A from '@/lib/acciones/subtopics'

export const listSubtopics = envolver(A.listSubtopics)
export const createSubtopic = envolver(A.createSubtopic)
export const deleteSubtopic = envolver(A.deleteSubtopic)
