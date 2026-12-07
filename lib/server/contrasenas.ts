import 'server-only'
import { randomBytes, scrypt as scryptCb, timingSafeEqual, createHash, type ScryptOptions } from 'node:crypto'
import { ErrorVisible } from './accion'

// Contraseñas con scrypt (node:crypto, sin dependencias). Formato guardado:
// "scrypt$N$r$p$sal$hash" (base64url), así se pueden subir los costos más adelante sin
// invalidar las contraseñas existentes.
// Costo: N=2^15, r=8 → ~32 MiB y ~100 ms por intento (estimación; depende del VPS).
const N = 2 ** 15, R = 8, P = 1, LARGO = 32
export const MIN_CONTRASENA = 10

function scrypt(clave: string, sal: Buffer, n: number, r: number, p: number): Promise<Buffer> {
  const opciones: ScryptOptions = { N: n, r, p, maxmem: 128 * n * r * p * 2 }
  return new Promise((ok, mal) => scryptCb(clave.normalize('NFKC'), sal, LARGO, opciones, (e, k) => (e ? mal(e) : ok(k))))
}

export async function hashContrasena(clave: string): Promise<string> {
  const sal = randomBytes(16)
  const k = await scrypt(clave, sal, N, R, P)
  return ['scrypt', N, R, P, sal.toString('base64url'), k.toString('base64url')].join('$')
}

// Hash de relleno: si el email no existe se verifica igual contra esto, para que la
// respuesta tarde lo mismo y no revele qué emails tienen cuenta.
let relleno: Promise<string> | null = null

export async function verificarContrasena(clave: string, guardado: string | null): Promise<boolean> {
  const h = guardado ?? (await (relleno ??= hashContrasena(randomBytes(16).toString('hex'))))
  const [alg, n, r, p, sal, hash] = h.split('$')
  if (alg !== 'scrypt' || !sal || !hash) return false
  const esperado = Buffer.from(hash, 'base64url')
  const k = await scrypt(clave, Buffer.from(sal, 'base64url'), Number(n), Number(r), Number(p))
  return guardado !== null && k.length === esperado.length && timingSafeEqual(k, esperado)
}

export function validarContrasena(clave: unknown): string {
  if (typeof clave !== 'string' || clave.length < MIN_CONTRASENA) {
    throw new ErrorVisible(`La contraseña tiene que tener al menos ${MIN_CONTRASENA} caracteres.`)
  }
  if (clave.length > 200) throw new ErrorVisible('La contraseña es demasiado larga.')
  return clave
}

// Tokens al azar (sesión, links de acceso): el navegador recibe el token; la base, su sha256.
export const tokenNuevo = () => randomBytes(32).toString('base64url')
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex')
