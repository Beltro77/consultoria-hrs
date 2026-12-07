import 'server-only'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { pool } from './db'

// Aplica en orden los archivos de db/migraciones que falten, cada uno en su transacción.
// Corre al arrancar el servidor (instrumentation.ts). El candado evita que dos contenedores
// (Coolify levanta el nuevo antes de bajar el viejo) migren a la vez.
const CANDADO = 727_001

export async function migrar(): Promise<void> {
  const dir = path.join(process.cwd(), 'db', 'migraciones')
  const archivos = (await readdir(dir)).filter(f => /^\d{3}_.+\.sql$/.test(f)).sort()
  const c = await pool().connect()
  try {
    await c.query('SELECT pg_advisory_lock($1)', [CANDADO])
    await c.query('CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, aplicada_en timestamptz NOT NULL DEFAULT now())')
    const hechas = new Set((await c.query<{ version: string }>('SELECT version FROM schema_migrations')).rows.map(r => r.version))
    for (const f of archivos) {
      const version = f.slice(0, 3)
      if (hechas.has(version)) continue
      const sql = await readFile(path.join(dir, f), 'utf8')
      try {
        await c.query('BEGIN')
        await c.query(sql)
        await c.query('INSERT INTO schema_migrations (version) VALUES ($1)', [version])
        await c.query('COMMIT')
        console.log(`[migraciones] aplicada ${f}`)
      } catch (e) {
        await c.query('ROLLBACK').catch(() => {})
        throw new Error(`[migraciones] falló ${f}: ${(e as Error).message}`)
      }
    }
  } finally {
    await c.query('SELECT pg_advisory_unlock($1)', [CANDADO]).catch(() => {})
    c.release()
  }
}
