// Opciones y tipos del formulario público /intake (compartidos por el navegador y el servidor).
import type { ClientServiceCategory } from '@/lib/types'

// Claves compartidas con las 3 primeras opciones de ClientServiceCategory
// (lib/types.ts), así la respuesta del intake mapea directo al cliente al convertir.
export const NECESIDAD_OPTIONS: { value: string; label: string }[] = [
  { value: 'iso9001',           label: 'Implementación ISO 9001' },
  { value: 'upgrade_iso2026',   label: 'Migración a ISO 9001 2026' },
  { value: 'auditoria_interna', label: 'Auditoría interna' },
  { value: 'otra',              label: 'Otra' },
]

const NECESIDAD_LABELS: Record<string, string> = Object.fromEntries(
  NECESIDAD_OPTIONS.map(o => [o.value, o.label])
)

export function necesidadLabel(value: string): string {
  return NECESIDAD_LABELS[value] ?? value
}

export const NECESIDAD_TO_SERVICE_CATEGORY: Record<string, ClientServiceCategory> = {
  iso9001: 'iso9001',
  upgrade_iso2026: 'upgrade_iso2026',
  auditoria_interna: 'auditoria_interna',
}

export interface IntakeLeadInput {
  empresa: string
  contactoNombre: string
  contactoEmail: string
  contactoPosicion?: string
  sitioWeb?: string
  direccion?: string
  cantidadSucursales?: string
  cantidadPersonal?: string
  plazoProyecto?: string
  necesidad: string
  observaciones?: string
  latitud?: number
  longitud?: number
  leadRef?: string | null
}

export interface IntakeLead {
  id: string
  createdAt: string
  empresa: string
  contactoNombre: string
  contactoEmail?: string
  contactoPosicion?: string
  sitioWeb?: string
  direccion?: string
  cantidadSucursales?: string
  cantidadPersonal?: string
  plazoProyecto?: string
  necesidad: string
  observaciones?: string
  latitud?: number
  longitud?: number
  leadRef?: string
  convertedClientId?: string
}
