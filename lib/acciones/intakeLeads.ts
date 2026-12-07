'use server'

import { q, transaccion } from '@/lib/server/db'
import { ejecutar, ErrorVisible, uuid, type Resultado } from '@/lib/server/accion'
import { consultor, ipDelPedido } from '@/lib/server/sesion'
import { intakeExcedido } from '@/lib/server/limites'
import { avisarLeadNuevo } from '@/lib/server/push'
import { crearClienteDesdeLead } from '@/lib/server/clientes'
import { NECESIDAD_TO_SERVICE_CATEGORY, necesidadLabel, type IntakeLead, type IntakeLeadInput } from '@/lib/intake'

function mapIntakeLead(row: any): IntakeLead {
  return {
    id:                 row.id,
    createdAt:          row.created_at,
    empresa:            row.empresa,
    contactoNombre:     row.contacto_nombre,
    contactoEmail:      row.contacto_email ?? undefined,
    contactoPosicion:   row.contacto_posicion ?? undefined,
    sitioWeb:           row.sitio_web ?? undefined,
    direccion:          row.direccion ?? undefined,
    cantidadSucursales: row.cantidad_sucursales ?? undefined,
    cantidadPersonal:   row.cantidad_personal ?? undefined,
    plazoProyecto:      row.plazo_proyecto ?? undefined,
    necesidad:          row.necesidad,
    observaciones:      row.observaciones ?? undefined,
    latitud:            row.latitud ?? undefined,
    longitud:           row.longitud ?? undefined,
    leadRef:            row.lead_ref ?? undefined,
    convertedClientId:  row.converted_client_id ?? undefined,
  }
}

// Texto del formulario público: recortado y con largo máximo (lo puede mandar cualquiera).
function texto(v: unknown, max: number, obligatorio = false): string | null {
  const t = typeof v === 'string' ? v.trim() : v === undefined || v === null ? '' : String(v).trim()
  if (!t) {
    if (obligatorio) throw new ErrorVisible('Faltan datos obligatorios.')
    return null
  }
  return t.slice(0, max)
}
function numero(v: unknown, min: number, max: number): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null
}

// Formulario público /intake: no pide sesión. Límite de envíos por IP (lib/server/limites.ts).
export async function submitIntakeLead(input: IntakeLeadInput): Promise<Resultado<void>> {
  return ejecutar(async () => {
    if (await intakeExcedido(await ipDelPedido())) throw new ErrorVisible('Recibimos varios envíos seguidos. Probá de nuevo en unos minutos.')
    const fila = {
      empresa:             texto(input?.empresa, 200, true)!,
      contacto_nombre:     texto(input?.contactoNombre, 200, true)!,
      contacto_email:      texto(input?.contactoEmail, 254, true),
      contacto_posicion:   texto(input?.contactoPosicion, 200),
      sitio_web:           texto(input?.sitioWeb, 300),
      direccion:           texto(input?.direccion, 300),
      cantidad_sucursales: texto(input?.cantidadSucursales, 50),
      cantidad_personal:   texto(input?.cantidadPersonal, 50),
      plazo_proyecto:      texto(input?.plazoProyecto, 200),
      necesidad:           texto(input?.necesidad, 100, true)!,
      observaciones:       texto(input?.observaciones, 5000),
      latitud:             numero(input?.latitud, -90, 90),
      longitud:            numero(input?.longitud, -180, 180),
      lead_ref:            texto(input?.leadRef, 100),
    }
    const cols = Object.keys(fila) as (keyof typeof fila)[]
    await q(
      `INSERT INTO intake_leads (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')})`,
      cols.map(c => fila[c]),
    )
    // Se espera el aviso (sin romper el envío si falla) para que no quede a mitad de camino
    // si el prospecto cierra la pestaña apenas ve el "gracias".
    await avisarLeadNuevo(fila.empresa, fila.contacto_nombre)
  })
}

export async function listPendingIntakeLeads(): Promise<Resultado<IntakeLead[]>> {
  return ejecutar(async () => {
    await consultor()
    return (await q(`SELECT * FROM intake_leads WHERE converted_client_id IS NULL AND NOT dismissed ORDER BY created_at DESC`)).map(mapIntakeLead)
  })
}

export async function dismissIntakeLead(id: string): Promise<Resultado<void>> {
  return ejecutar(async () => {
    await consultor()
    await q(`UPDATE intake_leads SET dismissed = true WHERE id = $1`, [uuid(id)])
  })
}

// Convierte el lead en cliente (estado "lead") con los datos guardados en la base, no con
// los que manda el navegador.
export async function convertIntakeLeadToClient(leadId: string): Promise<Resultado<string>> {
  return ejecutar(async () => {
    const s = await consultor()
    return transaccion(async c => {
      const row = (await c.query(`SELECT * FROM intake_leads WHERE id = $1 FOR UPDATE`, [uuid(leadId)])).rows[0]
      if (!row) throw new ErrorVisible('Lead no encontrado.')
      if (row.converted_client_id) throw new ErrorVisible('Ese lead ya se convirtió en cliente.')
      const lead = mapIntakeLead(row)
      const necesidadTxt = necesidadLabel(lead.necesidad)
      // El resumen prioriza lo que el prospecto escribió; si no puso nada, la necesidad elegida.
      const description = lead.observaciones || necesidadTxt
      const notes = [
        lead.observaciones && `Necesidad: ${necesidadTxt}`,
        lead.plazoProyecto && `Plazo estimado: ${lead.plazoProyecto}`,
        lead.direccion && `Dirección: ${lead.direccion}`,
        lead.cantidadSucursales && `Sucursales: ${lead.cantidadSucursales}`,
        lead.cantidadPersonal && `Personal: ${lead.cantidadPersonal}`,
        lead.latitud != null && lead.longitud != null && `Ubicación (GPS): https://maps.google.com/?q=${lead.latitud},${lead.longitud}`,
        lead.leadRef && `Ref. de envío: ${lead.leadRef}`,
      ].filter(Boolean).join('\n')
      const clientId = await crearClienteDesdeLead(c, s.perfilId, s.usuarioId, {
        name: lead.empresa,
        contactName: lead.contactoNombre,
        contactEmail: lead.contactoEmail,
        contactPosition: lead.contactoPosicion,
        website: lead.sitioWeb,
        serviceCategory: NECESIDAD_TO_SERVICE_CATEGORY[lead.necesidad],
        description,
        notes: notes || undefined,
      })
      await c.query(`UPDATE intake_leads SET converted_client_id = $1 WHERE id = $2`, [clientId, lead.id])
      return clientId
    })
  })
}
