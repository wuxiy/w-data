import { afterEach, describe, expect, it, vi } from 'vitest'

import { listDataLayers } from '@/lib/api/modeling'
import { setForbiddenHandler } from '@/lib/http'

afterEach(() => {
  setForbiddenHandler(null)
  vi.unstubAllGlobals()
})

describe('modeling data-layer list requests', () => {
  it('requests the modeling endpoint and unwraps the result data', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockImplementation(async () => Response.json({ success: true, code: '0', msg: '成功', data: [] }))
    vi.stubGlobal('fetch', fetch)

    await expect(listDataLayers()).resolves.toEqual([])
    expect(fetch.mock.calls[0][0]).toBe('/wdata/modeling/data-layers')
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

    await expect(listDataLayers()).rejects.toMatchObject({ status: 403, message: '没有操作权限' })
    expect(forbidden).not.toHaveBeenCalled()
  })
})
