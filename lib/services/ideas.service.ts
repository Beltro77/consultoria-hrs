// Del lado del navegador: llama a las acciones del servidor (lib/acciones/ideas.ts).
// Mismos nombres que cuando usaba Supabase, así los componentes no cambian.
import { envolver } from '@/lib/llamar'
import * as A from '@/lib/acciones/ideas'

export const listIdeas = envolver(A.listIdeas)
export const createIdea = envolver(A.createIdea)
export const updateIdea = envolver(A.updateIdea)
export const deleteIdea = envolver(A.deleteIdea)
