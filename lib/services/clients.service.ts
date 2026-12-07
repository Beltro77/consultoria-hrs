// Del lado del navegador: llama a las acciones del servidor (lib/acciones/clients.ts).
// Mismos nombres que cuando usaba Supabase, así los componentes no cambian.
import { envolver } from '@/lib/llamar'
import * as A from '@/lib/acciones/clients'

export const listClients = envolver(A.listClients)
export const getClient = envolver(A.getClient)
export const upsertClient = envolver(A.upsertClient)
export const createClientFromLead = envolver(A.createClientFromLead)
export const updateClient = envolver(A.updateClient)
export const deleteClient = envolver(A.deleteClient)
export const ensureInternalData = envolver(A.ensureInternalData)
