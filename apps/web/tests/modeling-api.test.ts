import { afterEach, describe, expect, it, vi } from 'vitest'

import { listDataLayers } from '@/lib/api/modeling'
import { setForbiddenHandler } from '@/lib/http'

afterEach(() => {
  setForbiddenHandler(null)
  vi.unstubAllGlobals()
})

describe('modeling data-layer list requests', () => {
  it('requests the modeling endpoint and unwraps the paged result', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockImplementation(async () =>
        Response.json({ success: true, code: '0', msg: '成功', data: { list: [], total: 0 } })
      )
    vi.stubGlobal('fetch', fetch)

    await expect(listDataLayers({ page: 1, size: 10 })).resolves.toEqual({ list: [], total: 0 })
    expect(String(fetch.mock.calls[0][0])).toBe('/wdata/modeling/data-layers?page=1&size=10')
  })

  it('reports a 403 locally without invoking the global forbidden handler', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockImplementation(async () =>
        Response.json({ success: false, code: '403', msg: '没有操作权限' }, { status: 403 })
      )
    vi.stubGlobal('fetch', fetch)
    const forbidden = vi.fn()
    setForbiddenHandler(forbidden)

    await expect(listDataLayers({ page: 1, size: 10 })).rejects.toMatchObject({ status: 403, message: '没有操作权限' })
    expect(forbidden).not.toHaveBeenCalled()
  })
})
