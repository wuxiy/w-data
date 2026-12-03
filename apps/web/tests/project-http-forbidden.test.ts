import { afterEach, describe, expect, it, vi } from 'vitest'

import { listProjectRoles, saveProjectRole } from '@/lib/api/project'
import { http, setForbiddenHandler } from '@/lib/http'

afterEach(() => {
  setForbiddenHandler(null)
  vi.unstubAllGlobals()
})

function mockForbidden() {
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockImplementation(async () => Response.json({ success: false, code: '403', msg: '权限已撤销' }, { status: 403 }))
  vi.stubGlobal('fetch', fetch)
  return fetch
}

describe('403 handling for project requests', () => {
  it('continues invoking the global handler for ordinary requests', async () => {
    mockForbidden()
    const forbidden = vi.fn()
    setForbiddenHandler(forbidden)

    await expect(http.get('/system/role/list', { silent: true })).rejects.toMatchObject({ status: 403 })
    expect(forbidden).toHaveBeenCalledOnce()
  })

  it('reports a project 403 locally without navigating and without leaking the option to fetch', async () => {
    const fetch = mockForbidden()
    const forbidden = vi.fn()
    setForbiddenHandler(forbidden)

    await expect(listProjectRoles('5')).rejects.toMatchObject({ status: 403, message: '权限已撤销' })
    expect(forbidden).not.toHaveBeenCalled()
    expect(fetch.mock.calls[0][1]).not.toHaveProperty('handleForbiddenLocally')

    await expect(
      saveProjectRole('5', null, {
        name: '查看者',
        code: 'viewer',
        sort: 1,
        status: '0',
        description: '',
        permissions: []
      })
    ).rejects.toMatchObject({ status: 403 })
    expect(forbidden).not.toHaveBeenCalled()
  })
})
