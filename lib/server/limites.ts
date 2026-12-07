import 'server-only'
import { q, q1 } from './db'

// Límites contra abuso, contados en la tabla `intentos` (sirve con varios contenedores y
// sobrevive a un reinicio). Valores: estimaciones razonables para una app de 1 a 10 usuarios.
const VENTANA_MIN = 15
const LOGIN_POR_EMAIL = 10   // intentos fallidos por email en la ventana
const LOGIN_POR_IP = 30      // más alto: una oficina puede salir por una sola IP
const INTAKE_POR_IP = 5      // envíos del formulario público por IP en la ventana

export async function loginBloqueado(email: string, ip: string | null): Promise<boolean> {
  const r = await q1<{ por_email: number; por_ip: number }>(
    `SELECT count(*) FILTER (WHERE clave = $1)::int AS por_email,
            count(*) FILTER (WHERE $2::text IS NOT NULL AND ip = $2)::int AS por_ip
       FROM intentos
      WHERE tipo = 'login' AND creado_en > now() - make_interval(mins => $3)`,
    [email, ip, VENTANA_MIN],
  )
  return (r?.por_email ?? 0) >= LOGIN_POR_EMAIL || (r?.por_ip ?? 0) >= LOGIN_POR_IP
}

export async function registrarLoginFallido(email: string, ip: string | null): Promise<void> {
  await q(`INSERT INTO intentos (tipo, clave, ip) VALUES ('login', $1, $2)`, [email, ip])
  await q(`DELETE FROM intentos WHERE creado_en < now() - interval '24 hours'`)
}

// Registra el envío y dice si se pasó del límite (cuenta este también).
export async function intakeExcedido(ip: string | null): Promise<boolean> {
  if (!ip) return false
  await q(`INSERT INTO intentos (tipo, ip) VALUES ('intake', $1)`, [ip])
  const r = await q1<{ n: number }>(
    `SELECT count(*)::int AS n FROM intentos WHERE tipo = 'intake' AND ip = $1 AND creado_en > now() - make_interval(mins => $2)`,
    [ip, VENTANA_MIN],
  )
  return (r?.n ?? 0) > INTAKE_POR_IP
}
