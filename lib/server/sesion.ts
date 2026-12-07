import 'server-only'
import { cookies, headers } from 'next/headers'
import { q, q1 } from './db'
import { sha256, tokenNuevo } from './contrasenas'
import { SinPermiso, SinSesion } from './accion'

// Sesiones del lado del servidor: la cookie (HttpOnly) lleva un token al azar y la tabla
// `sesiones` su sha256. Cerrar sesión la borra de verdad.
// - Vence a las 12 h aunque se use.
// - Se corta tras 30 min sin pedidos (la app además cierra sola a los 5 min de inactividad).
const COOKIE = process.env.NODE_ENV === 'production' ? '__Host-chrs-sesion' : 'chrs-sesion'
const DURACION_H = 12
const INACTIVIDAD_MIN = 30

export type Rol = 'consultant' | 'member' | 'client'

export interface Sesion {
  usuarioId: string
  email: string
  perfilId: string
  rol: Rol
}

export async function crearSesion(usuarioId: string): Promise<void> {
  const token = tokenNuevo()
  await q(
    `INSERT INTO sesiones (token_hash, usuario_id, vence_en) VALUES ($1, $2, now() + make_interval(hours => $3))`,
    [sha256(token), usuarioId, DURACION_H],
  )
  // Limpieza de paso: sesiones vencidas de cualquier usuario.
  await q(`DELETE FROM sesiones WHERE vence_en < now() OR ultimo_uso < now() - make_interval(mins => $1)`, [INACTIVIDAD_MIN])
  ;(await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: DURACION_H * 3600,
  })
}

export async function cerrarSesionActual(): Promise<void> {
  const jar = await cookies()
  const token = jar.get(COOKIE)?.value
  if (token) await q('DELETE FROM sesiones WHERE token_hash = $1', [sha256(token)])
  jar.delete(COOKIE)
}

// Sesión del pedido, o null. Renueva "ultimo_uso" como mucho una vez por minuto.
export async function leerSesion(): Promise<Sesion | null> {
  const token = (await cookies()).get(COOKIE)?.value
  if (!token) return null
  const h = sha256(token)
  const r = await q1<{ usuario_id: string; email: string; perfil_id: string | null; rol: Rol | null; renovar: boolean }>(
    `SELECT u.id AS usuario_id, u.email, p.id AS perfil_id, p.role AS rol,
            s.ultimo_uso < now() - interval '1 minute' AS renovar
       FROM sesiones s
       JOIN usuarios u ON u.id = s.usuario_id AND u.activo
       LEFT JOIN profiles p ON p.user_id = u.id
      WHERE s.token_hash = $1 AND s.vence_en > now()
        AND s.ultimo_uso > now() - make_interval(mins => $2)`,
    [h, INACTIVIDAD_MIN],
  )
  if (!r || !r.perfil_id || !r.rol) return null
  if (r.renovar) await q('UPDATE sesiones SET ultimo_uso = now() WHERE token_hash = $1', [h])
  return { usuarioId: r.usuario_id, email: r.email, perfilId: r.perfil_id, rol: r.rol }
}

export async function sesion(): Promise<Sesion> {
  const s = await leerSesion()
  if (!s) throw new SinSesion()
  return s
}

export async function consultor(): Promise<Sesion> {
  const s = await sesion()
  if (s.rol !== 'consultant') throw new SinPermiso()
  return s
}

// IP del pedido. Detrás de Traefik (VPS) el navegador puede mandar un X-Forwarded-For
// falso al principio: la confiable es la última, la que agrega el proxy.
export async function ipDelPedido(): Promise<string | null> {
  const f = (await headers()).get('x-forwarded-for')
  const ips = f?.split(',').map(s => s.trim()).filter(Boolean) ?? []
  return ips[ips.length - 1] ?? null
}
