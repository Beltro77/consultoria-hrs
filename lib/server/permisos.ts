import 'server-only'
import { q1 } from './db'
import { SinPermiso } from './accion'
import type { Sesion } from './sesion'

// Quién ve qué en el módulo ISO (lo que hacían las políticas RLS de supabase/v7..v11):
// - consultor: todo;
// - cliente (client): solo lectura de sus proyectos (projects.client_user_id);
// - responsable de proceso (member): lectura de su proyecto y gestión de SU ficha
//   (registros y niveles), vinculado por user_id o por su email.

export async function puedeLeerProyecto(s: Sesion, projectId: string): Promise<void> {
  if (s.rol === 'consultant') return
  const r = s.rol === 'client'
    ? await q1(`SELECT 1 FROM projects WHERE id = $1 AND client_user_id = $2`, [projectId, s.usuarioId])
    : await q1(
        `SELECT 1 FROM project_members WHERE project_id = $1 AND (user_id = $2 OR lower(member_email) = $3)`,
        [projectId, s.usuarioId, s.email],
      )
  if (!r) throw new SinPermiso()
}

export async function puedeGestionarMiembro(s: Sesion, memberId: string): Promise<void> {
  if (s.rol === 'consultant') return
  if (s.rol !== 'member') throw new SinPermiso()
  const r = await q1(
    `SELECT 1 FROM project_members WHERE id = $1 AND (user_id = $2 OR lower(member_email) = $3)`,
    [memberId, s.usuarioId, s.email],
  )
  if (!r) throw new SinPermiso()
}
