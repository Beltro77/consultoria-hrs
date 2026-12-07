import 'server-only'
import { Pool, types, type PoolClient, type QueryResultRow } from 'pg'

// Postgres compartido del VPS de Catalizar: base y usuario propios de esta app
// (DATABASE_URL, solo en el servidor). Los datos salen con la misma forma que devolvía
// Supabase, así los mapeos de lib/acciones no cambian:
// - date → 'AAAA-MM-DD' (si no, pg arma un Date a medianoche local y corre el día);
// - numeric → number;
// - timestamptz → texto ISO.
// Una sola vez por proceso: este módulo puede evaluarse más de una vez (el arranque y la app
// son paquetes distintos) y los conversores de pg son globales.
const g = globalThis as unknown as { __chrsPool?: Pool; __chrsTipos?: boolean }
if (!g.__chrsTipos) {
  g.__chrsTipos = true
  types.setTypeParser(1082, (v: string) => v)
  types.setTypeParser(1700, (v: string) => parseFloat(v))
  const parseTimestamptz = types.getTypeParser(1184)
  types.setTypeParser(1184, (v: string) => (parseTimestamptz(v) as Date).toISOString())
}

export function pool(): Pool {
  if (g.__chrsPool) return g.__chrsPool
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('Falta DATABASE_URL')
  // Pool chico: el usuario de la base tiene límite de conexiones (ver catalizar-infra).
  g.__chrsPool = new Pool({ connectionString: url, max: Number(process.env.DB_POOL_MAX ?? 3), idleTimeoutMillis: 30_000 })
  return g.__chrsPool
}

export async function q<T extends QueryResultRow = any>(texto: string, params: unknown[] = []): Promise<T[]> {
  return (await pool().query<T>(texto, params)).rows
}

export async function q1<T extends QueryResultRow = any>(texto: string, params: unknown[] = []): Promise<T | null> {
  return (await pool().query<T>(texto, params)).rows[0] ?? null
}

export async function transaccion<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool().connect()
  try {
    await c.query('BEGIN')
    const r = await fn(c)
    await c.query('COMMIT')
    return r
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {})
    throw e
  } finally {
    c.release()
  }
}

// UPDATE parcial a partir de un objeto { columna: valor } (las columnas las arma el código,
// nunca vienen del navegador). Devuelve "col1 = $n, col2 = $n+1" y los valores.
export function asignaciones(campos: Record<string, unknown>, desde = 1): { sql: string; valores: unknown[] } {
  const cols = Object.keys(campos)
  return {
    sql: cols.map((c, i) => `${c} = $${desde + i}`).join(', '),
    valores: cols.map(c => campos[c]),
  }
}

// INSERT de una fila; si el id ya existe y es del mismo dueño, la actualiza (como el
// upsert de Supabase con onConflict: 'id'). Si es de otro dueño, no toca nada.
// Las tablas y columnas las arma el código, nunca vienen del navegador.
export async function insertarOActualizar(tabla: string, campos: Record<string, unknown>, extraUpdate = ''): Promise<any | null> {
  const cols = Object.keys(campos)
  const sets = cols.filter(c => c !== 'id' && c !== 'owner_id' && c !== 'created_at').map(c => `${c} = EXCLUDED.${c}`)
  if (extraUpdate) sets.push(extraUpdate)
  const sql = `INSERT INTO ${tabla} (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')})
    ON CONFLICT (id) DO UPDATE SET ${sets.join(', ')} WHERE ${tabla}.owner_id = EXCLUDED.owner_id
    RETURNING *`
  return (await pool().query(sql, cols.map(c => campos[c]))).rows[0] ?? null
}
