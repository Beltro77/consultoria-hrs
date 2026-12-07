import 'server-only'

// Las server actions de Next ocultan en producción el mensaje de los errores (el navegador
// recibe uno genérico). Por eso cada acción devuelve { ok, datos } o { ok: false, error }
// y lib/llamar.ts lo vuelve a convertir en excepción del lado del navegador.
// Solo se muestran al usuario los ErrorVisible; el resto se registra y sale genérico.

export class ErrorVisible extends Error {}
export class SinSesion extends ErrorVisible {
  constructor() { super('Tu sesión venció. Volvé a ingresar.') }
}
export class SinPermiso extends ErrorVisible {
  constructor() { super('No tenés permiso para hacer esto.') }
}

export type Resultado<T> = { ok: true; datos: T } | { ok: false; error: string; sinSesion?: boolean }

export async function ejecutar<T>(fn: () => Promise<T>): Promise<Resultado<T>> {
  try {
    return { ok: true, datos: await fn() }
  } catch (e) {
    if (e instanceof ErrorVisible) return { ok: false, error: e.message, sinSesion: e instanceof SinSesion || undefined }
    console.error('[accion]', e)
    return { ok: false, error: 'Error del servidor. Probá de nuevo en un momento.' }
  }
}

// Validaciones mínimas de lo que manda el navegador (las acciones son URLs públicas).
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export function uuid(v: unknown, campo = 'id'): string {
  if (typeof v !== 'string' || !UUID.test(v)) throw new ErrorVisible(`Dato inválido (${campo}).`)
  return v
}
export function uuidONulo(v: unknown, campo = 'id'): string | null {
  return v === undefined || v === null || v === '' ? null : uuid(v, campo)
}
