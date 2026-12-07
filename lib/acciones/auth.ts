'use server'

// Login propio (reemplaza a Supabase Auth). Sin proveedor de email: las invitaciones y los
// cambios de contraseña son links que el consultor copia y manda por el medio que quiera.
import { headers } from 'next/headers'
import { q, q1, transaccion } from '@/lib/server/db'
import { ejecutar, ErrorVisible, type Resultado } from '@/lib/server/accion'
import { hashContrasena, sha256, tokenNuevo, validarContrasena, verificarContrasena } from '@/lib/server/contrasenas'
import { cerrarSesionActual, consultor, crearSesion, ipDelPedido, leerSesion, type Rol } from '@/lib/server/sesion'
import { loginBloqueado, registrarLoginFallido } from '@/lib/server/limites'

export interface SesionPublica {
  userId: string
  email: string
  role: Rol
}

const normalizarEmail = (v: unknown): string => {
  const e = typeof v === 'string' ? v.trim().toLowerCase() : ''
  if (!e || e.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new ErrorVisible('Email inválido.')
  return e
}

// Al entrar: un miembro queda vinculado a su ficha de responsable y un cliente a sus
// proyectos, por email (lo hacía link_member_by_email en Supabase).
async function vincularPorEmail(usuarioId: string, email: string, rol: Rol): Promise<void> {
  if (rol === 'member') {
    await q(`UPDATE project_members SET user_id = $1 WHERE user_id IS NULL AND lower(member_email) = $2`, [usuarioId, email])
  } else if (rol === 'client') {
    // Por el email del proyecto o por el email de contacto de su cliente (el que usa el
    // botón "Link de acceso" del proyecto).
    await q(
      `UPDATE projects SET client_user_id = $1
        WHERE client_user_id IS NULL
          AND (lower(client_email) = $2
               OR client_id IN (SELECT id FROM clients WHERE lower(contact_email) = $2))`,
      [usuarioId, email],
    )
  }
}

export async function obtenerSesion(): Promise<Resultado<SesionPublica | null>> {
  return ejecutar(async () => {
    const s = await leerSesion()
    if (!s) return null
    await vincularPorEmail(s.usuarioId, s.email, s.rol)
    return { userId: s.usuarioId, email: s.email, role: s.rol }
  })
}

export async function iniciarSesion(email: string, contrasena: string): Promise<Resultado<SesionPublica>> {
  return ejecutar(async () => {
    const e = normalizarEmail(email)
    const ip = await ipDelPedido()
    if (await loginBloqueado(e, ip)) throw new ErrorVisible('Demasiados intentos. Esperá 15 minutos y probá de nuevo.')
    const u = await q1<{ id: string; hash_contrasena: string | null; activo: boolean; role: Rol | null }>(
      `SELECT u.id, u.hash_contrasena, u.activo, p.role FROM usuarios u LEFT JOIN profiles p ON p.user_id = u.id WHERE u.email = $1`,
      [e],
    )
    const ok = await verificarContrasena(String(contrasena ?? ''), u?.hash_contrasena ?? null)
    if (!u || !ok || !u.activo || !u.role) {
      await registrarLoginFallido(e, ip)
      throw new ErrorVisible('Email o contraseña incorrectos.')
    }
    await crearSesion(u.id)
    await vincularPorEmail(u.id, e, u.role)
    return { userId: u.id, email: e, role: u.role }
  })
}

export async function cerrarSesion(): Promise<Resultado<void>> {
  return ejecutar(() => cerrarSesionActual())
}

// ── Links de acceso ──────────────────────────────────────────

const VIGENCIA_H = { invitacion: 7 * 24, reseteo: 24 } as const

async function urlBase(): Promise<string> {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, '')
  const h = await headers()
  return `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('host')}`
}

// El consultor genera un link para que un responsable de proceso (member) o un cliente
// (client) elija su contraseña. Si la persona no tiene usuario, se crea (invitación); si ya
// tiene, el link sirve para cambiar la contraseña. Devuelve la URL para copiar.
export async function crearLinkAcceso(email: string, rol: 'member' | 'client'): Promise<Resultado<string>> {
  return ejecutar(async () => {
    const s = await consultor()
    if (rol !== 'member' && rol !== 'client') throw new ErrorVisible('Rol inválido.')
    const e = normalizarEmail(email)
    const token = tokenNuevo()
    await transaccion(async c => {
      let u = (await c.query<{ id: string; hash_contrasena: string | null; role: Rol | null }>(
        `SELECT u.id, u.hash_contrasena, p.role FROM usuarios u LEFT JOIN profiles p ON p.user_id = u.id WHERE u.email = $1 FOR UPDATE OF u`,
        [e],
      )).rows[0]
      if (!u) {
        const id = (await c.query<{ id: string }>(`INSERT INTO usuarios (email) VALUES ($1) RETURNING id`, [e])).rows[0].id
        await c.query(`INSERT INTO profiles (user_id, email, role) VALUES ($1, $2, $3)`, [id, e, rol])
        u = { id, hash_contrasena: null, role: rol }
      }
      if (u.role === 'consultant') throw new ErrorVisible('Ese email es de un consultor: su contraseña no se cambia desde acá.')
      if (!u.role) await c.query(`INSERT INTO profiles (user_id, email, role) VALUES ($1, $2, $3)`, [u.id, e, rol])
      const tipo = u.hash_contrasena ? 'reseteo' : 'invitacion'
      // Un solo link vigente por persona: el anterior deja de servir.
      await c.query(`DELETE FROM tokens_acceso WHERE usuario_id = $1 AND usado_en IS NULL`, [u.id])
      await c.query(
        `INSERT INTO tokens_acceso (token_hash, usuario_id, tipo, vence_en, creado_por)
         VALUES ($1, $2, $3, now() + make_interval(hours => $4), $5)`,
        [sha256(token), u.id, tipo, VIGENCIA_H[tipo], s.usuarioId],
      )
    })
    // El token va en el fragmento (#): el navegador no lo manda al servidor ni queda en logs.
    return `${await urlBase()}/acceso#${token}`
  })
}

async function tokenVigente(token: unknown) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 100) throw new ErrorVisible('Link inválido.')
  const t = await q1<{ usuario_id: string; tipo: 'invitacion' | 'reseteo'; email: string }>(
    `SELECT t.usuario_id, t.tipo, u.email FROM tokens_acceso t JOIN usuarios u ON u.id = t.usuario_id
      WHERE t.token_hash = $1 AND t.usado_en IS NULL AND t.vence_en > now() AND u.activo`,
    [sha256(token)],
  )
  if (!t) throw new ErrorVisible('El link venció o ya se usó. Pedí uno nuevo.')
  return t
}

export async function verLinkAcceso(token: string): Promise<Resultado<{ email: string; tipo: 'invitacion' | 'reseteo' }>> {
  return ejecutar(async () => {
    const t = await tokenVigente(token)
    return { email: t.email, tipo: t.tipo }
  })
}

// Elige la contraseña con el link, cierra las otras sesiones de esa persona e inicia una.
export async function usarLinkAcceso(token: string, contrasena: string): Promise<Resultado<SesionPublica>> {
  return ejecutar(async () => {
    const clave = validarContrasena(contrasena)
    const t = await tokenVigente(token)
    const hash = await hashContrasena(clave)
    const usado = await transaccion(async c => {
      const r = await c.query(`UPDATE tokens_acceso SET usado_en = now() WHERE token_hash = $1 AND usado_en IS NULL`, [sha256(token)])
      if (r.rowCount !== 1) return false
      await c.query(`UPDATE usuarios SET hash_contrasena = $1, actualizado_en = now() WHERE id = $2`, [hash, t.usuario_id])
      await c.query(`DELETE FROM sesiones WHERE usuario_id = $1`, [t.usuario_id])
      return true
    })
    if (!usado) throw new ErrorVisible('El link ya se usó. Pedí uno nuevo.')
    await crearSesion(t.usuario_id)
    const p = await q1<{ role: Rol }>(`SELECT role FROM profiles WHERE user_id = $1`, [t.usuario_id])
    await vincularPorEmail(t.usuario_id, t.email, p!.role)
    return { userId: t.usuario_id, email: t.email, role: p!.role }
  })
}
