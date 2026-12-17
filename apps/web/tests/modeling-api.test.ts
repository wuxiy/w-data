import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  addElementCode,
  changeThemeDomainStatus,
  createBusinessCategory,
  createCategory,
  deleteElementCodeMap,
  getBusinessCategory,
  getCategoryTree,
  getLayerTree,
  getThemeDomainTree,
  listDataDomains,
  listDataElements,
  listDataLayers
} from '@/lib/api/modeling'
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

describe('modeling theme-domain requests', () => {
  it('loads the theme tree and the layer tree from their own endpoints', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockImplementation(async () => Response.json({ success: true, code: '0', msg: '成功', data: [] }))
    vi.stubGlobal('fetch', fetch)

    await expect(getThemeDomainTree()).resolves.toEqual([])
    await expect(getLayerTree()).resolves.toEqual([])
    expect(String(fetch.mock.calls[0][0])).toBe('/wdata/modeling/theme-domains')
    expect(String(fetch.mock.calls[1][0])).toBe('/wdata/modeling/data-layers/tree')
  })

  it('encodes the node id and the flag on the status request', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockImplementation(async () => Response.json({ success: true, code: '0', msg: '成功', data: null }))
    vi.stubGlobal('fetch', fetch)

    await changeThemeDomainStatus('12', '0')
    const [url, init] = fetch.mock.calls[0]
    expect(String(url)).toBe('/wdata/modeling/theme-domains/12/status')
    expect(init?.method).toBe('PATCH')
    expect(JSON.parse(String(init?.body))).toEqual({ validFlag: '0' })
  })
})

describe('modeling data-domain requests', () => {
  it('sends the name and abbreviation filters with the page', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockImplementation(async () =>
        Response.json({ success: true, code: '0', msg: '成功', data: { list: [], total: 0 } })
      )
    vi.stubGlobal('fetch', fetch)

    await listDataDomains({ page: 1, size: 10, name: '客户', engName: 'customer' })
    const url = new URL(String(fetch.mock.calls[0][0]), 'http://localhost')
    expect(url.pathname).toBe('/wdata/modeling/data-domains')
    expect(url.searchParams.get('name')).toBe('客户')
    expect(url.searchParams.get('engName')).toBe('customer')
  })
})

describe('modeling category requests', () => {
  it('loads the category tree and sends the parent and sort order on create', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockImplementation(async () => Response.json({ success: true, code: '0', msg: '成功', data: [] }))
    vi.stubGlobal('fetch', fetch)

    await expect(getCategoryTree()).resolves.toEqual([])
    expect(String(fetch.mock.calls[0][0])).toBe('/wdata/modeling/categories')

    await createCategory({ code: 'trade', name: '交易', parentId: '0', sortOrder: 5, description: null, remark: null })
    const [, init] = fetch.mock.calls[1]
    expect(JSON.parse(String(init?.body))).toEqual({
      code: 'trade',
      name: '交易',
      parentId: '0',
      sortOrder: 5,
      description: null,
      remark: null
    })
  })
})

describe('modeling business-category requests', () => {
  it('sends the related data domains with the create request and loads the detail by id', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockImplementation(async () => Response.json({ success: true, code: '0', msg: '成功', data: { id: '7' } }))
    vi.stubGlobal('fetch', fetch)

    await createBusinessCategory({
      parentId: '0',
      name: '交易',
      engName: 'trade',
      dataDomainIds: ['3', '5'],
      sortOrder: 0,
      ownerUserId: '11',
      description: null,
      remark: null
    })
    expect(String(fetch.mock.calls[0][0])).toBe('/wdata/modeling/business-categories')
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toMatchObject({ dataDomainIds: ['3', '5'] })

    await getBusinessCategory('7')
    expect(String(fetch.mock.calls[1][0])).toBe('/wdata/modeling/business-categories/7')
  })
})

describe('modeling data-element requests', () => {
  it('sends the list filters and writes a code row under its element', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockImplementation(async () =>
        Response.json({ success: true, code: '0', msg: '成功', data: { list: [], total: 0 } })
      )
    vi.stubGlobal('fetch', fetch)

    await listDataElements({ page: 1, size: 10, type: '2', catCode: 'trade' })
    const url = new URL(String(fetch.mock.calls[0][0]), 'http://localhost')
    expect(url.pathname).toBe('/wdata/modeling/data-elements')
    expect(url.searchParams.get('type')).toBe('2')
    expect(url.searchParams.get('catCode')).toBe('trade')

    await addElementCode('7', { codeValue: '1', codeName: '男', remark: null })
    expect(String(fetch.mock.calls[1][0])).toBe('/wdata/modeling/data-elements/7/codes')

    await deleteElementCodeMap('7', '9')
    const [, init] = fetch.mock.calls[2]
    expect(String(fetch.mock.calls[2][0])).toBe('/wdata/modeling/data-elements/7/code-maps/9')
    expect(init?.method).toBe('DELETE')
  })
})
