// Copia los datos de Supabase (API REST con la service role key) a la base del VPS.
// Conserva los ids (también los de usuario). No copia contraseñas: Supabase no las expone;
// cada persona elige una nueva con un link (scripts/link-acceso.mjs o desde la app).
//
// Se corre UNA vez, con la base nueva recién migrada (tablas vacías), en el contenedor de
// la app (tiene DATABASE_URL):
//   SUPABASE_URL=https://<proyecto>.supabase.co node scripts/migrar-desde-supabase.mjs
// La service role key se pide por teclado (no queda en el historial ni en variables).
// Todo va en una transacción: si algo no coincide (cantidad de filas o ids), no queda nada.
import { createInterface } from 'node:readline'
import pg from 'pg'

// Orden de carga (claves foráneas). recur_defs no se copia (tabla vieja sin uso).
const TABLAS = [
  'profiles', 'clients', 'client_status_history', 'client_subtopics', 'client_topics',
  'recurring_defs', 'tasks', 'hour_entries', 'client_interactions', 'ideas', 'intake_leads',
  'push_subscriptions', 'projects', 'project_topics', 'topic_subtasks', 'meetings',
  'project_members', 'coordinator_items', 'member_log_entries', 'member_category_levels',
]

async function pedirClave() {
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) return process.env.SUPABASE_SERVICE_ROLE_KEY
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true })
  rl._writeToOutput = s => { if (s.includes('service role')) process.stdout.write(s) }
  const clave = await new Promise(ok => rl.question('Pegá la service role key de Supabase (no se muestra): ', ok))
  rl.close()
  process.stdout.write('\n')
  return clave.trim()
}

const URL_SB = (process.env.SUPABASE_URL || '').replace(/\/$/, '')
if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(URL_SB)) { console.error('Falta SUPABASE_URL (https://<proyecto>.supabase.co)'); process.exit(2) }
if (!process.env.DATABASE_URL) { console.error('Falta DATABASE_URL'); process.exit(2) }
const KEY = await pedirClave()
const H = { apikey: KEY, Authorization: `Bearer ${KEY}` }

async function leerTabla(t) {
  const filas = []
  for (let desde = 0; ; desde += 1000) {
    const r = await fetch(`${URL_SB}/rest/v1/${t}?select=*&order=id&limit=1000&offset=${desde}`, { headers: H })
    if (!r.ok) throw new Error(`Supabase ${t}: HTTP ${r.status}`)
    const lote = await r.json()
    filas.push(...lote)
    if (lote.length < 1000) return filas
  }
}

async function leerUsuarios() {
  const out = []
  for (let page = 1; ; page++) {
    const r = await fetch(`${URL_SB}/auth/v1/admin/users?page=${page}&per_page=1000`, { headers: H })
    if (!r.ok) throw new Error(`Supabase usuarios: HTTP ${r.status}`)
    const { users } = await r.json()
    out.push(...users.map(u => ({ id: u.id, email: String(u.email).trim().toLowerCase(), creado_en: u.created_at })))
    if (users.length < 1000) return out
  }
}

const viejas = await leerTabla('recur_defs').catch(() => [])
if (viejas.length) throw new Error(`recur_defs tiene ${viejas.length} filas: revisar antes de migrar`)

console.log('Leyendo Supabase...')
const usuarios = await leerUsuarios()
const datos = {}
for (const t of TABLAS) datos[t] = await leerTabla(t)

const c = new pg.Client({ connectionString: process.env.DATABASE_URL })
await c.connect()
try {
  await c.query('BEGIN')
  // Fechas sin zona de Supabase (client_subtopics.created_at) son UTC.
  await c.query("SET LOCAL TimeZone = 'UTC'")
  for (const t of ['usuarios', ...TABLAS]) {
    const n = (await c.query(`SELECT count(*)::int AS n FROM ${t}`)).rows[0].n
    if (n) throw new Error(`La tabla ${t} ya tiene ${n} filas: la base de destino tiene que estar vacía`)
  }
  await c.query(
    `INSERT INTO usuarios (id, email, creado_en) SELECT id, email, creado_en FROM json_populate_recordset(NULL::usuarios, $1::json)`,
    [JSON.stringify(usuarios)],
  )
  const resumen = [['usuarios', usuarios.length]]
  for (const t of TABLAS) {
    const filas = datos[t]
    if (filas.length) {
      const destino = (await c.query(
        `SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1`, [t],
      )).rows.map(r => r.column_name)
      const origen = Object.keys(filas[0])
      const faltan = origen.filter(k => !destino.includes(k))
      if (faltan.length) throw new Error(`${t}: columnas de Supabase sin lugar en el destino: ${faltan.join(', ')}`)
      const cols = origen.map(k => `"${k}"`).join(', ')
      await c.query(`INSERT INTO ${t} (${cols}) SELECT ${cols} FROM json_populate_recordset(NULL::${t}, $1::json)`, [JSON.stringify(filas)])
    }
    // Verificación: misma cantidad y mismos ids.
    const ids = (await c.query(`SELECT id::text FROM ${t} ORDER BY id`)).rows.map(r => r.id)
    const esperados = filas.map(f => String(f.id)).sort()
    if (ids.length !== esperados.length || ids.some((id, i) => id !== esperados[i])) {
      throw new Error(`${t}: no coinciden las filas copiadas (${ids.length} de ${esperados.length})`)
    }
    resumen.push([t, filas.length])
  }
  await c.query('COMMIT')
  for (const [t, n] of resumen) console.log(`  ${t.padEnd(24)} ${n}`)
  console.log(`Listo: ${resumen.reduce((a, [, n]) => a + n, 0)} filas copiadas y verificadas.`)
} catch (err) {
  await c.query('ROLLBACK').catch(() => {})
  console.error(`No se copió nada: ${err.message}`)
  process.exitCode = 1
} finally {
  await c.end()
}
