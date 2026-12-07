// Del lado del navegador: el cálculo está en el servidor (lib/acciones/clients.ts).
import { envolver } from '@/lib/llamar'
import { getMonthlyDashboardCounts as accion } from '@/lib/acciones/clients'

export const getMonthlyDashboardCounts = envolver(accion)
