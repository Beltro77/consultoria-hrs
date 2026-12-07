// Del lado del navegador: llama a las acciones del servidor (lib/acciones/intakeLeads.ts).
// Mismos nombres que cuando usaba Supabase, así los componentes no cambian.
import { envolver } from '@/lib/llamar'
import * as A from '@/lib/acciones/intakeLeads'

import type { IntakeLead } from '@/lib/intake'

export { NECESIDAD_OPTIONS, necesidadLabel } from '@/lib/intake'
export type { IntakeLead, IntakeLeadInput } from '@/lib/intake'

export const submitIntakeLead = envolver(A.submitIntakeLead)
export const listPendingIntakeLeads = envolver(A.listPendingIntakeLeads)
export const dismissIntakeLead = envolver(A.dismissIntakeLead)

const convertir = envolver(A.convertIntakeLeadToClient)
// Se manda solo el id: el servidor arma el cliente con los datos guardados del lead.
export const convertIntakeLeadToClient = (lead: IntakeLead) => convertir(lead.id)
