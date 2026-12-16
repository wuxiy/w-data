import { http, type RequestOptions } from '@/lib/http'
import { hasPermission } from '@/lib/permission'

const projectRequest = { handleForbiddenLocally: true } as const
type PeopleRequestOptions = Pick<RequestOptions, 'silent' | 'handleForbiddenLocally' | 'signal'>

export type SchedulerProjectStatus = 'PENDING' | 'UNKNOWN' | 'LINKED' | 'FAILED' | 'LEGACY'

export function schedulerProjectStatusLabel(status: SchedulerProjectStatus | null | undefined) {
  switch (status) {
    case 'PENDING':
      return '待关联'
    case 'UNKNOWN':
      return '结果待确认'
    case 'LINKED':
      return '已关联'
    case 'FAILED':
      return '关联冲突'
    case 'LEGACY':
      return '历史关联待核验'
    default:
      return '—'
  }
}

export type Project = {
  id: string
  name: string
  managerId: string
  description: string | null
  validFlag: '0' | '1'
  remark: string | null
  code: string | null
  createBy: string | null
  createTime: string
  updateBy: string | null
  updateTime: string
  schedulerStatus: SchedulerProjectStatus | null
  schedulerCanRecheck: boolean
  /** Effective platform and project permissions for this project. */
  permissions: string[]
}

export function hasProjectPermission(project: Project, code: string) {
  return hasPermission(project.permissions ?? [], code)
}

export type ProjectInput = {
  name: string
  managerId: string
  description: string
  validFlag: '0' | '1'
  remark: string
}

export type Person = { id: string; username: string; nickname: string; phone: string | null }

/**
 * Platform permissions that allow reading the people directory; mirrors
 * WdataIdentityController.requireDirectoryPermission. `tests/datasource-directory-permissions.test.ts`
 * compares the two, so any change here or there fails the test until both move together.
 */
export const DIRECTORY_PERMISSIONS = [
  'att:project:list',
  'att:project:add',
  'att:project:edit',
  'att:projectUserRel:list',
  'att:projectUserRel:add',
  'att:project:project:add'
] as const
export type ProjectRoleSummary = { id: string; name: string; code: string }
export type Member = {
  id: string
  projectId: string
  userId: string
  validFlag: string
  createTime: string
  roles: ProjectRoleSummary[]
}

/** qData role status: 0 is enabled, 1 is disabled. */
export type ProjectRoleStatus = '0' | '1'
export type ProjectRole = ProjectRoleSummary & {
  sort: number
  status: ProjectRoleStatus
  description: string | null
  permissions: string[]
  system: boolean
}
export type ProjectRoleInput = {
  name: string
  code: string
  sort: number
  status: ProjectRoleStatus
  description: string
  permissions: string[]
}
export type ProjectRolePermission = { code: string; label: string; group: string }
export type Page<T> = { list: T[]; total: number }

export function listProjects(query: { page: number; size: number; name?: string; managerId?: string }) {
  return http.get<Page<Project>>('/wdata/projects', { query, ...projectRequest })
}

export type CurrentProjectListQuery = {
  page: number
  size: number
  name?: string
  managerId?: string
}

export function currentProjects(page = 1) {
  return http.get<Page<Project>>('/wdata/projects/current', { query: { page, size: 100 }, ...projectRequest })
}

export function listCurrentProjects(query: CurrentProjectListQuery, signal?: AbortSignal) {
  return http.get<Page<Project>>('/wdata/projects/current', { query, signal, ...projectRequest })
}

export function saveProject(id: string | null, input: ProjectInput) {
  return id
    ? http.put<void>(`/wdata/projects/${id}`, input, projectRequest)
    : http.post<{ id: string }>('/wdata/projects', input, projectRequest)
}

export function getProject(id: string) {
  return http.get<Project>(`/wdata/projects/${id}`, projectRequest)
}

export function changeProjectStatus(id: string, validFlag: '0' | '1') {
  return http.patch<void>(`/wdata/projects/${id}/status`, { validFlag }, projectRequest)
}

export function deleteProject(id: string) {
  return http.del<void>(`/wdata/projects/${id}`, projectRequest)
}

export function recheckSchedulerProject(id: string) {
  return http.post<void>(`/wdata/projects/${id}/scheduler/recheck`, undefined, projectRequest)
}

export function listMembers(id: string) {
  return http.get<Member[]>(`/wdata/projects/${id}/members`, projectRequest)
}

export function addMember(id: string, userId: string) {
  return http.post<void>(`/wdata/projects/${id}/members`, { userId }, projectRequest)
}

export function removeMember(id: string, userId: string) {
  return http.del<void>(`/wdata/projects/${id}/members/${userId}`, projectRequest)
}

export function listProjectRoles(id: string) {
  return http.get<ProjectRole[]>(`/wdata/projects/${id}/roles`, projectRequest)
}

export function listProjectRolePermissions(id: string) {
  return http.get<ProjectRolePermission[]>(`/wdata/projects/${id}/role-permissions`, projectRequest)
}

export async function saveProjectRole(id: string, roleId: string | null, input: ProjectRoleInput): Promise<void> {
  if (roleId) {
    await http.put<void>(`/wdata/projects/${id}/roles/${roleId}`, input, projectRequest)
  } else {
    await http.post<{ id: string }>(`/wdata/projects/${id}/roles`, input, projectRequest)
  }
}

export function deleteProjectRole(id: string, roleId: string) {
  return http.del<void>(`/wdata/projects/${id}/roles/${roleId}`, projectRequest)
}

export function assignProjectMemberRoles(id: string, userId: string, roleIds: string[]) {
  return http.put<void>(`/wdata/projects/${id}/members/${userId}/roles`, { roleIds }, projectRequest)
}

export function searchPeople(keyword: string, page = 1, options?: PeopleRequestOptions) {
  return http.get<Page<Person>>('/wdata-identity/users', { query: { keyword, page }, ...options })
}

export async function lookupPeople(ids: string[], options?: PeopleRequestOptions) {
  const batches = Array.from({ length: Math.ceil(ids.length / 100) }, (_, index) =>
    ids.slice(index * 100, (index + 1) * 100)
  )
  return (
    await Promise.all(
      batches.map(batch =>
        http.get<Person[]>('/wdata-identity/users/lookup', { query: { ids: batch.join(',') }, ...options })
      )
    )
  ).flat()
}
