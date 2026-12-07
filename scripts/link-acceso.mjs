// Genera un link de acceso (elegir o cambiar contraseña) desde la terminal del servidor.
// Sirve para el consultor (que no tiene a quién pedirle el link) y como recuperación.
//
// Se corre en el contenedor de la app (Coolify → la app → Terminal):
//   node scripts/link-acceso.mjs <email>                  # usuario existente
//   node scripts/link-acceso.mjs <email> --crear consultant|member|client
//
// Imprime el link una sola vez; vence en 24 h y sirve una vez. Al usarlo se cierran las
// otras sesiones de esa persona. Usa DATABASE_URL y APP_URL del contenedor.
import { createHash, randomBytes } from 'node:crypto'
import pg from 'pg'

const [email, opcion, rol] = process.argv.slice(2)
const ROLES = ['consultant', 'member', 'client']
if (!email || (opcion && (opcion !== '--crear' || !ROLES.includes(rol)))) {
  console.error('Uso: node scripts/link-acceso.mjs <email> [--crear consultant|member|client]')
  process.exit(2)
}
if (!process.env.DATABASE_URL) { console.error('Falta DATABASE_URL'); process.exit(1) }
const base = (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/$/, '')
if (!base) { console.error('Falta APP_URL (la dirección pública de la app)'); process.exit(1) }

const e = email.trim().toLowerCase()
const token = randomBytes(32).toString('base64url')
const hash = createHash('sha256').update(token).digest('hex')
const c = new pg.Client({ connectionString: process.env.DATABASE_URL })
await c.connect()
try {
  await c.query('BEGIN')
  let u = (await c.query('SELECT u.id, u.hash_contrasena, p.role FROM usuarios u LEFT JOIN profiles p ON p.user_id = u.id WHERE u.email = $1', [e])).rows[0]
  if (!u && opcion !== '--crear') throw new Error(`No existe el usuario ${e} (para crearlo: --crear <rol>)`)
  if (!u) {
    const id = (await c.query('INSERT INTO usuarios (email) VALUES ($1) RETURNING id', [e])).rows[0].id
    await c.query('INSERT INTO profiles (user_id, email, role) VALUES ($1, $2, $3)', [id, e, rol])
    u = { id, hash_contrasena: null, role: rol }
    console.log(`Usuario creado: ${e} (${rol})`)
  } else if (opcion === '--crear' && u.role !== rol) {
    throw new Error(`${e} ya existe con rol ${u.role ?? '(sin perfil)'}; no se cambia el rol desde acá`)
  }
  const tipo = u.hash_contrasena ? 'reseteo' : 'invitacion'
  await c.query('DELETE FROM tokens_acceso WHERE usuario_id = $1 AND usado_en IS NULL', [u.id])
  await c.query(
    "INSERT INTO tokens_acceso (token_hash, usuario_id, tipo, vence_en) VALUES ($1, $2, $3, now() + interval '24 hours')",
    [hash, u.id, tipo],
  )
  await c.query('COMMIT')
  console.log(`Link (${tipo}, vence en 24 h, sirve una vez):\n${base}/acceso#${token}`)
} catch (err) {
  await c.query('ROLLBACK').catch(() => {})
  console.error(err.message)
  process.exitCode = 1
} finally {
  await c.end()
}
