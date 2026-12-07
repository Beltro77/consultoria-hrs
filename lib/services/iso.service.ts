// Del lado del navegador: llama a las acciones del servidor (lib/acciones/iso.ts).
// Mismos nombres que cuando usaba Supabase, así los componentes no cambian.
import { envolver } from '@/lib/llamar'
import * as A from '@/lib/acciones/iso'

import { crearLinkAcceso } from '@/lib/acciones/auth'
import type { ProjectTopic } from '@/lib/iso-types'

export const getCurrentUserRole = envolver(A.getCurrentUserRole)
export const listClientProfiles = envolver(A.listClientProfiles)
export const findClientByEmail = envolver(A.findClientByEmail)
export const listProjects = envolver(A.listProjects)
export const getProject = envolver(A.getProject)
export const createProject = envolver(A.createProject)
export const updateProject = envolver(A.updateProject)
export const deleteProject = envolver(A.deleteProject)
export const getTopicsWithSubtasks = envolver(A.getTopicsWithSubtasks)
export const toggleSubtask = envolver(A.toggleSubtask)
export const setTopicApplicable = envolver(A.setTopicApplicable)
export const listMeetings = envolver(A.listMeetings)
export const upsertMeeting = envolver(A.upsertMeeting)
export const deleteMeeting = envolver(A.deleteMeeting)
export const listProjectMembers = envolver(A.listProjectMembers)
export const upsertProjectMember = envolver(A.upsertProjectMember)
export const deleteProjectMember = envolver(A.deleteProjectMember)
export const listCoordinatorItems = envolver(A.listCoordinatorItems)
export const addCoordinatorItem = envolver(A.addCoordinatorItem)
export const toggleCoordinatorItem = envolver(A.toggleCoordinatorItem)
export const deleteCoordinatorItem = envolver(A.deleteCoordinatorItem)
export const listLogEntries = envolver(A.listLogEntries)
export const upsertLogEntry = envolver(A.upsertLogEntry)
export const deleteLogEntry = envolver(A.deleteLogEntry)
export const getMyMemberRecord = envolver(A.getMyMemberRecord)
export const getCategoryLevels = envolver(A.getCategoryLevels)
export const upsertCategoryLevel = envolver(A.upsertCategoryLevel)
export const getCategoryLevelsForProject = envolver(A.getCategoryLevelsForProject)

const mover = envolver(A.moveTopicOrder)
// El servidor reordena según la base; la lista del navegador ya no hace falta.
export const moveTopicOrder = (topicId: string, direction: 'up' | 'down', _topics?: ProjectTopic[]) => mover(topicId, direction)

const linkAcceso = envolver(crearLinkAcceso)
// Sin proveedor de email: devuelve el link de acceso (invitación o cambio de contraseña)
// para que el consultor lo copie y se lo mande al responsable.
export const sendMemberAccess = (email: string) => linkAcceso(email, 'member')
export const sendClientAccess = (email: string) => linkAcceso(email, 'client')
