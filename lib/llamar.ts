// Del lado del navegador: convierte el resultado de una server action ({ ok, datos } o
// { ok: false, error }) en el valor o en una excepción, como devolvían los servicios con
// Supabase. Si la sesión venció, avisa a AppShell (evento "sesion-vencida").
import type { Resultado } from '@/lib/server/accion'

export const SESION_VENCIDA = 'sesion-vencida'

export function envolver<A extends unknown[], T>(accion: (...args: A) => Promise<Resultado<T>>): (...args: A) => Promise<T> {
  return async (...args: A) => {
    const r = await accion(...args)
    if (r.ok) return r.datos
    if (r.sinSesion && typeof window !== 'undefined') window.dispatchEvent(new Event(SESION_VENCIDA))
    throw new Error(r.error)
  }
}
