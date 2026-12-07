'use server'

import { q, q1, transaccion } from '@/lib/server/db'
import { ejecutar, ErrorVisible, uuid, uuidONulo, type Resultado } from '@/lib/server/accion'
import { consultor, sesion } from '@/lib/server/sesion'
import { puedeGestionarMiembro, puedeLeerProyecto } from '@/lib/server/permisos'
import type {
  Project, ProjectTopic, TopicSubtask, Meeting, ClientProfile, UserRole,
  ProjectMember, MemberLogEntry, MemberLogCategory, CategoryLevelMap, CoordinatorItem,
} from '@/lib/iso-types'

// ─── Mappers ─────────────────────────────────────────────────

function mapProject(row: any): Project {
  return {
    id: row.id,
    name: row.name,
    clientId: row.client_id ?? undefined,
    clientUserId: row.client_user_id ?? undefined,
    clientEmail: row.client_email ?? undefined,
    status: row.status,
    startDate: row.start_date ?? undefined,
    estimatedEndDate: row.estimated_end_date ?? undefined,
    createdAt: row.created_at,
  }
}

function mapSubtask(row: any): TopicSubtask {
  return {
    id: row.id,
    projectTopicId: row.project_topic_id,
    label: row.label,
    isCompleted: row.is_completed,
    completedAt: row.completed_at ?? undefined,
    orderIndex: row.order_index,
  }
}

function mapTopic(row: any, subtasks: TopicSubtask[] = []): ProjectTopic {
  return {
    id: row.id,
    projectId: row.project_id,
    topicKey: row.topic_key,
    displayName: row.display_name,
    orderIndex: row.order_index,
    isApplicable: row.is_applicable,
    subtasks,
  }
}

function mapMeeting(row: any): Meeting {
  return {
    id: row.id,
    projectId: row.project_id,
    scheduledAt: row.scheduled_at,
    summary: row.summary ?? undefined,
    nextSteps: row.next_steps ?? undefined,
    topicsCovered: row.topics_covered ?? undefined,
    participants: row.participants ?? undefined,
    createdAt: row.created_at,
  }
}

function mapMember(row: any): ProjectMember {
  return {
    id: row.id,
    projectId: row.project_id,
    memberRole: row.member_role ?? 'owner',
    processName: row.process_name,
    memberName: row.member_name,
    memberEmail: row.member_email,
    memberPosition: row.member_position ?? undefined,
    userId: row.user_id ?? undefined,
    createdAt: row.created_at,
  }
}

function mapLogEntry(row: any): MemberLogEntry {
  return {
    id: row.id,
    projectMemberId: row.project_member_id,
    category: row.category as MemberLogCategory,
    title: row.title,
    description: row.description ?? undefined,
    entryDate: row.entry_date,
    createdAt: row.created_at,
  }
}

const texto = (v: unknown) => (v === undefined || v === null || v === '' ? null : String(v))

// ─── Perfil ──────────────────────────────────────────────────

export async function getCurrentUserRole(): Promise<Resultado<UserRole | null>> {
  return ejecutar(async () => (await sesion()).rol)
}

export async function listClientProfiles(): Promise<Resultado<ClientProfile[]>> {
  return ejecutar(async () => {
    await consultor()
    const rows = await q(`SELECT id, user_id, email, role FROM profiles WHERE role = 'client'`)
    return rows.map(r => ({ id: r.id, userId: r.user_id, email: r.email ?? undefined, role: r.role as UserRole }))
  })
}

export async function findClientByEmail(email: string): Promise<Resultado<ClientProfile | null>> {
  return ejecutar(async () => {
    await consultor()
    const r = await q1(
      `SELECT id, user_id, email FROM profiles WHERE lower(email) = lower($1) AND role = 'client' LIMIT 1`,
      [String(email ?? '').trim()],
    )
    return r ? { id: r.id, userId: r.user_id, email: r.email ?? undefined, role: 'client' as const } : null
  })
}

// ─── Proyectos ───────────────────────────────────────────────

// Consultor: todos. Cliente: los suyos. Responsable de proceso: los de sus fichas.
export async function listProjects(): Promise<Resultado<Project[]>> {
  return ejecutar(async () => {
    const s = await sesion()
    const rows =
      s.rol === 'consultant'
        ? await q(`SELECT * FROM projects ORDER BY created_at DESC`)
        : s.rol === 'client'
          ? await q(`SELECT * FROM projects WHERE client_user_id = $1 ORDER BY created_at DESC`, [s.usuarioId])
          : await q(
              `SELECT * FROM projects p WHERE EXISTS (
                 SELECT 1 FROM project_members m WHERE m.project_id = p.id AND (m.user_id = $1 OR lower(m.member_email) = $2))
               ORDER BY created_at DESC`,
              [s.usuarioId, s.email],
            )
    return rows.map(mapProject)
  })
}

export async function getProject(id: string): Promise<Resultado<Project | null>> {
  return ejecutar(async () => {
    const s = await sesion()
    const pid = uuid(id)
    await puedeLeerProyecto(s, pid)
    const r = await q1(`SELECT * FROM projects WHERE id = $1`, [pid])
    return r ? mapProject(r) : null
  })
}

export async function createProject(input: {
  name: string
  clientId?: string
  clientEmail?: string
  clientUserId?: string
  status: string
  startDate?: string
  estimatedEndDate?: string
}): Promise<Resultado<Project>> {
  return ejecutar(async () => {
    await consultor()
    return transaccion(async c => {
      const r = (await c.query(
        `INSERT INTO projects (name, client_id, client_email, client_user_id, status, start_date, estimated_end_date)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [
          input.name, uuidONulo(input.clientId, 'clientId'), texto(input.clientEmail), uuidONulo(input.clientUserId, 'clientUserId'),
          input.status, texto(input.startDate), texto(input.estimatedEndDate),
        ],
      )).rows[0]
      await c.query(`SELECT seed_project_topics($1)`, [r.id])
      return mapProject(r)
    })
  })
}

export async function updateProject(id: string, fields: Partial<{
  name: string
  clientId: string
  clientEmail: string
  clientUserId: string
  status: string
  startDate: string
  estimatedEndDate: string
}>): Promise<Resultado<void>> {
  return ejecutar(async () => {
    await consultor()
    const p: Record<string, unknown> = {}
    if (fields.name !== undefined)             p.name               = fields.name
    if (fields.clientId !== undefined)         p.client_id          = uuidONulo(fields.clientId, 'clientId')
    if (fields.clientEmail !== undefined)      p.client_email       = texto(fields.clientEmail)
    if (fields.clientUserId !== undefined)     p.client_user_id     = uuidONulo(fields.clientUserId, 'clientUserId')
    if (fields.status !== undefined)           p.status             = fields.status
    if (fields.startDate !== undefined)        p.start_date         = texto(fields.startDate)
    if (fields.estimatedEndDate !== undefined) p.estimated_end_date = texto(fields.estimatedEndDate)
    const cols = Object.keys(p)
    if (!cols.length) return
    await q(
      `UPDATE projects SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')} WHERE id = $1`,
      [uuid(id), ...cols.map(c => p[c])],
    )
  })
}

export async function deleteProject(id: string): Promise<Resultado<void>> {
  return ejecutar(async () => {
    await consultor()
    await q(`DELETE FROM projects WHERE id = $1`, [uuid(id)])
  })
}

// ─── Temas y subtareas ───────────────────────────────────────

export async function getTopicsWithSubtasks(projectId: string): Promise<Resultado<ProjectTopic[]>> {
  return ejecutar(async () => {
    const s = await sesion()
    const pid = uuid(projectId)
    await puedeLeerProyecto(s, pid)
    const topics = await q(`SELECT * FROM project_topics WHERE project_id = $1 ORDER BY order_index`, [pid])
    if (!topics.length) return []
    const subtasks = await q(
      `SELECT st.* FROM topic_subtasks st JOIN project_topics t ON t.id = st.project_topic_id
        WHERE t.project_id = $1 ORDER BY st.order_index`,
      [pid],
    )
    const porTema = new Map<string, TopicSubtask[]>()
    for (const st of subtasks) {
      const arr = porTema.get(st.project_topic_id) ?? []
      arr.push(mapSubtask(st))
      porTema.set(st.project_topic_id, arr)
    }
    return topics.map(t => mapTopic(t, porTema.get(t.id) ?? []))
  })
}

export async function toggleSubtask(subtaskId: string, isCompleted: boolean): Promise<Resultado<void>> {
  return ejecutar(async () => {
    await consultor()
    await q(
      `UPDATE topic_subtasks SET is_completed = $2, completed_at = CASE WHEN $2 THEN now() ELSE NULL END WHERE id = $1`,
      [uuid(subtaskId), Boolean(isCompleted)],
    )
  })
}

export async function setTopicApplicable(topicId: string, isApplicable: boolean): Promise<Resultado<void>> {
  return ejecutar(async () => {
    await consultor()
    await q(`UPDATE project_topics SET is_applicable = $2 WHERE id = $1`, [uuid(topicId), Boolean(isApplicable)])
  })
}

// Intercambia el orden del tema con el de arriba o el de abajo (según la base, no según
// la lista que tenga el navegador).
export async function moveTopicOrder(topicId: string, direction: 'up' | 'down'): Promise<Resultado<void>> {
  return ejecutar(async () => {
    await consultor()
    const tid = uuid(topicId)
    await transaccion(async c => {
      const t = (await c.query<{ project_id: string }>(`SELECT project_id FROM project_topics WHERE id = $1`, [tid])).rows[0]
      if (!t) return
      const temas = (await c.query<{ id: string; order_index: number }>(
        `SELECT id, order_index FROM project_topics WHERE project_id = $1 ORDER BY order_index FOR UPDATE`,
        [t.project_id],
      )).rows
      const idx = temas.findIndex(x => x.id === tid)
      const otro = direction === 'up' ? idx - 1 : idx + 1
      if (idx === -1 || otro < 0 || otro >= temas.length) return
      const a = temas[idx], b = temas[otro]
      await c.query(`UPDATE project_topics SET order_index = $2 WHERE id = $1`, [a.id, b.order_index])
      await c.query(`UPDATE project_topics SET order_index = $2 WHERE id = $1`, [b.id, a.order_index])
    })
  })
}

// ─── Reuniones ───────────────────────────────────────────────

export async function listMeetings(projectId: string): Promise<Resultado<Meeting[]>> {
  return ejecutar(async () => {
    const s = await sesion()
    const pid = uuid(projectId)
    await puedeLeerProyecto(s, pid)
    return (await q(`SELECT * FROM meetings WHERE project_id = $1 ORDER BY scheduled_at`, [pid])).map(mapMeeting)
  })
}

export async function upsertMeeting(m: {
  id?: string
  projectId: string
  scheduledAt: string
  summary?: string
  nextSteps?: string
  topicsCovered?: string[]
  participants?: string[]
}): Promise<Resultado<void>> {
  return ejecutar(async () => {
    await consultor()
    const valores = [
      uuid(m.projectId, 'projectId'), m.scheduledAt, texto(m.summary), texto(m.nextSteps),
      m.topicsCovered?.length ? m.topicsCovered.map(String) : null,
      m.participants?.length ? m.participants.map(String) : null,
    ]
    if (m.id) {
      await q(
        `UPDATE meetings SET project_id = $2, scheduled_at = $3, summary = $4, next_steps = $5, topics_covered = $6, participants = $7 WHERE id = $1`,
        [uuid(m.id), ...valores],
      )
    } else {
      await q(
        `INSERT INTO meetings (project_id, scheduled_at, summary, next_steps, topics_covered, participants) VALUES ($1, $2, $3, $4, $5, $6)`,
        valores,
      )
    }
  })
}

export async function deleteMeeting(id: string): Promise<Resultado<void>> {
  return ejecutar(async () => {
    await consultor()
    await q(`DELETE FROM meetings WHERE id = $1`, [uuid(id)])
  })
}

// ─── Responsables de proceso ─────────────────────────────────

export async function listProjectMembers(projectId: string): Promise<Resultado<ProjectMember[]>> {
  return ejecutar(async () => {
    await consultor()
    return (await q(`SELECT * FROM project_members WHERE project_id = $1 ORDER BY created_at`, [uuid(projectId)])).map(mapMember)
  })
}

export async function upsertProjectMember(m: {
  id?: string
  projectId: string
  memberRole?: string
  processName: string
  memberName: string
  memberEmail: string
  memberPosition?: string
}): Promise<Resultado<void>> {
  return ejecutar(async () => {
    await consultor()
    const valores = [
      uuid(m.projectId, 'projectId'), m.memberRole ?? 'owner', m.processName, m.memberName,
      String(m.memberEmail ?? '').trim(), texto(m.memberPosition),
    ]
    if (m.id) {
      await q(
        `UPDATE project_members SET project_id = $2, member_role = $3, process_name = $4, member_name = $5, member_email = $6, member_position = $7 WHERE id = $1`,
        [uuid(m.id), ...valores],
      )
    } else {
      await q(
        `INSERT INTO project_members (project_id, member_role, process_name, member_name, member_email, member_position) VALUES ($1, $2, $3, $4, $5, $6)`,
        valores,
      )
    }
  })
}

export async function deleteProjectMember(id: string): Promise<Resultado<void>> {
  return ejecutar(async () => {
    await consultor()
    await q(`DELETE FROM project_members WHERE id = $1`, [uuid(id)])
  })
}

// ─── Pendientes de coordinadores (solo consultor) ────────────

export async function listCoordinatorItems(projectMemberId: string): Promise<Resultado<CoordinatorItem[]>> {
  return ejecutar(async () => {
    await consultor()
    const rows = await q(`SELECT * FROM coordinator_items WHERE project_member_id = $1 ORDER BY created_at`, [uuid(projectMemberId)])
    return rows.map(r => ({ id: r.id, projectMemberId: r.project_member_id, text: r.text, done: r.done, createdAt: r.created_at }))
  })
}

export async function addCoordinatorItem(projectMemberId: string, text: string): Promise<Resultado<void>> {
  return ejecutar(async () => {
    await consultor()
    await q(`INSERT INTO coordinator_items (project_member_id, text) VALUES ($1, $2)`, [uuid(projectMemberId), String(text ?? '')])
  })
}

export async function toggleCoordinatorItem(id: string, done: boolean): Promise<Resultado<void>> {
  return ejecutar(async () => {
    await consultor()
    await q(`UPDATE coordinator_items SET done = $2 WHERE id = $1`, [uuid(id), Boolean(done)])
  })
}

export async function deleteCoordinatorItem(id: string): Promise<Resultado<void>> {
  return ejecutar(async () => {
    await consultor()
    await q(`DELETE FROM coordinator_items WHERE id = $1`, [uuid(id)])
  })
}

// ─── Registros por categoría (consultor o el propio responsable) ──

export async function listLogEntries(memberId: string): Promise<Resultado<MemberLogEntry[]>> {
  return ejecutar(async () => {
    const s = await sesion()
    const mid = uuid(memberId)
    await puedeGestionarMiembro(s, mid)
    return (await q(`SELECT * FROM member_log_entries WHERE project_member_id = $1 ORDER BY entry_date DESC`, [mid])).map(mapLogEntry)
  })
}

export async function upsertLogEntry(e: {
  id?: string
  projectMemberId: string
  category: MemberLogCategory
  title: string
  description?: string
  entryDate: string
}): Promise<Resultado<void>> {
  return ejecutar(async () => {
    const s = await sesion()
    const mid = uuid(e.projectMemberId, 'projectMemberId')
    await puedeGestionarMiembro(s, mid)
    const valores = [mid, e.category, e.title, texto(e.description), e.entryDate]
    if (e.id) {
      const eid = uuid(e.id)
      const actual = await q1<{ project_member_id: string }>(`SELECT project_member_id FROM member_log_entries WHERE id = $1`, [eid])
      if (!actual) throw new ErrorVisible('Registro no encontrado.')
      await puedeGestionarMiembro(s, actual.project_member_id)
      await q(
        `UPDATE member_log_entries SET project_member_id = $2, category = $3, title = $4, description = $5, entry_date = $6 WHERE id = $1`,
        [eid, ...valores],
      )
    } else {
      await q(
        `INSERT INTO member_log_entries (project_member_id, category, title, description, entry_date) VALUES ($1, $2, $3, $4, $5)`,
        valores,
      )
    }
  })
}

export async function deleteLogEntry(id: string): Promise<Resultado<void>> {
  return ejecutar(async () => {
    const s = await sesion()
    const eid = uuid(id)
    const actual = await q1<{ project_member_id: string }>(`SELECT project_member_id FROM member_log_entries WHERE id = $1`, [eid])
    if (!actual) return
    await puedeGestionarMiembro(s, actual.project_member_id)
    await q(`DELETE FROM member_log_entries WHERE id = $1`, [eid])
  })
}

// ─── Portal del responsable ──────────────────────────────────

// La ficha del responsable que entró (vinculada por user_id o por su email).
export async function getMyMemberRecord(): Promise<Resultado<ProjectMember | null>> {
  return ejecutar(async () => {
    const s = await sesion()
    if (s.rol !== 'member') return null
    await q(`UPDATE project_members SET user_id = $1 WHERE user_id IS NULL AND lower(member_email) = $2`, [s.usuarioId, s.email])
    const r = await q1(`SELECT * FROM project_members WHERE user_id = $1 ORDER BY created_at LIMIT 1`, [s.usuarioId])
    return r ? mapMember(r) : null
  })
}

// ─── Niveles por categoría ───────────────────────────────────

export async function getCategoryLevels(memberId: string): Promise<Resultado<CategoryLevelMap>> {
  return ejecutar(async () => {
    const s = await sesion()
    const mid = uuid(memberId)
    await puedeGestionarMiembro(s, mid)
    const map: CategoryLevelMap = {}
    for (const r of await q(`SELECT category, level FROM member_category_levels WHERE project_member_id = $1`, [mid])) {
      map[r.category as MemberLogCategory] = r.level
    }
    return map
  })
}

export async function upsertCategoryLevel(memberId: string, category: MemberLogCategory, level: number): Promise<Resultado<void>> {
  return ejecutar(async () => {
    const s = await sesion()
    const mid = uuid(memberId)
    await puedeGestionarMiembro(s, mid)
    await q(
      `INSERT INTO member_category_levels (project_member_id, category, level, updated_at) VALUES ($1, $2, $3, now())
       ON CONFLICT (project_member_id, category) DO UPDATE SET level = EXCLUDED.level, updated_at = now()`,
      [mid, category, level],
    )
  })
}

export async function getCategoryLevelsForProject(projectId: string): Promise<Resultado<Record<string, CategoryLevelMap>>> {
  return ejecutar(async () => {
    await consultor()
    const pid = uuid(projectId)
    const miembros = await q<{ id: string }>(`SELECT id FROM project_members WHERE project_id = $1`, [pid])
    const result: Record<string, CategoryLevelMap> = {}
    for (const m of miembros) result[m.id] = {}
    const rows = await q(
      `SELECT l.project_member_id, l.category, l.level FROM member_category_levels l
         JOIN project_members m ON m.id = l.project_member_id WHERE m.project_id = $1`,
      [pid],
    )
    for (const r of rows) {
      result[r.project_member_id] ??= {}
      result[r.project_member_id][r.category as MemberLogCategory] = r.level
    }
    return result
  })
}
