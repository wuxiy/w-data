import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  addElementAsset,
  addElementCode,
  addElementRule,
  addModelColumn,
  listBusinessCategoryModels,
  listModels,
  listStandardModels,
  changeThemeDomainStatus,
  createBusinessCategory,
  createDataElement,
  deleteDataLayer,
  deleteModelColumn,
  createMaterialization,
  listMaterializationDatasources,
  previewMaterialization,
  recheckMaterialization,
  retryMaterialization,
  createCategory,
  deleteElementCodeMap,
  getBusinessCategory,
  getCategoryTree,
  getLayerTree,
  getThemeDomainTree,
  listDataDomains,
  listDataElements,
  listDiscoverableDatasources,
  listDataLayers,
  listStandardElements,
  listStandards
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

describe('modeling data-element relation requests', () => {
  it('asks for discoverable datasources in the project and posts relations under the element', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async url => {
      const target = String(url)
      const data = target.includes('/assets/discoverable')
        ? [{ id: 31, name: '订单库', type: 'PostgreSQL' }]
        : { id: '9' }
      return Response.json({ success: true, code: '0', msg: '成功', data })
    })
    vi.stubGlobal('fetch', fetch)

    await expect(listDiscoverableDatasources('7', '5')).resolves.toEqual([
      { id: '31', name: '订单库', type: 'PostgreSQL' }
    ])
    const discoverable = new URL(String(fetch.mock.calls[0][0]), 'http://localhost')
    expect(discoverable.pathname).toBe('/wdata/modeling/data-elements/7/assets/discoverable')
    expect(discoverable.searchParams.get('projectId')).toBe('5')

    const rule = {
      type: '1' as const,
      ruleCode: 'NOT_NULL',
      ruleName: '非空校验',
      status: '1' as const,
      dimensionType: null,
      ruleDescription: null,
      errDescription: null,
      suggestion: null,
      whereClause: null,
      ruleType: null,
      remark: null
    }
    await addElementRule('7', rule)
    expect(String(fetch.mock.calls[1][0])).toBe('/wdata/modeling/data-elements/7/rules')

    await addElementAsset('7', {
      projectId: '5',
      datasourceId: '31',
      tableName: 'orders',
      columnName: 'amount',
      remark: null
    })
    expect(String(fetch.mock.calls[2][0])).toBe('/wdata/modeling/data-elements/7/assets')
    expect(JSON.parse(String(fetch.mock.calls[2][1]?.body))).toEqual({
      projectId: '5',
      datasourceId: '31',
      tableName: 'orders',
      columnName: 'amount',
      remark: null
    })
  })
})

describe('modeling standard requests', () => {
  it('lists standards by kind with a code sort and reads the elements that refer to one', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockImplementation(async () =>
        Response.json({ success: true, code: '0', msg: '成功', data: { list: [], total: 0 } })
      )
    vi.stubGlobal('fetch', fetch)

    await listStandards({ page: 1, size: 10, type: '2', sort: 'code,asc' })
    const list = new URL(String(fetch.mock.calls[0][0]), 'http://localhost')
    expect(list.pathname).toBe('/wdata/modeling/standards')
    expect(list.searchParams.get('type')).toBe('2')
    expect(list.searchParams.get('sort')).toBe('code,asc')

    await listStandardElements('8')
    expect(String(fetch.mock.calls[1][0])).toBe('/wdata/modeling/standards/8/elements')
  })

  it('sends the standard reference with the data element', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockImplementation(async () => Response.json({ success: true, code: '0', msg: '成功', data: { id: '9' } }))
    vi.stubGlobal('fetch', fetch)

    await createDataElement({
      name: '性别',
      engName: 'gender',
      catCode: 'trade',
      type: '1',
      columnType: null,
      status: null,
      ownerUserId: null,
      description: null,
      remark: null,
      documentId: '8'
    })
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toMatchObject({ documentId: '8' })
  })
})

describe('modeling model requests', () => {
  it('lists models, writes a column under its model and reads the back-references', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockImplementation(async () =>
        Response.json({ success: true, code: '0', msg: '成功', data: { list: [], total: 0 } })
      )
    vi.stubGlobal('fetch', fetch)

    await listModels({ page: 1, size: 10, tableType: '1', status: '0' })
    const list = new URL(String(fetch.mock.calls[0][0]), 'http://localhost')
    expect(list.pathname).toBe('/wdata/modeling/models')
    expect(list.searchParams.get('tableType')).toBe('1')
    expect(list.searchParams.get('status')).toBe('0')

    await addModelColumn('8', {
      engName: 'order_id',
      cnName: null,
      columnType: 'BIGINT',
      columnLength: 19,
      columnScale: null,
      defaultValue: null,
      pkFlag: '1',
      requiredFlag: '1',
      sortOrder: 0,
      dataElemId: null,
      validFlag: '1',
      remark: null
    })
    expect(String(fetch.mock.calls[1][0])).toBe('/wdata/modeling/models/8/columns')

    await listBusinessCategoryModels('3')
    expect(String(fetch.mock.calls[2][0])).toBe('/wdata/modeling/business-categories/3/models')
    await listStandardModels('5')
    expect(String(fetch.mock.calls[3][0])).toBe('/wdata/modeling/standards/5/models')
  })
})

describe('modeling materialization requests', () => {
  it('previews, starts, retries and rechecks with the project on every request', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async url => {
      const target = String(url)
      const data = target.includes('/preview')
        ? { database: 'analytics', table: 'dwd_order', ddl: 'CREATE TABLE `analytics`.`dwd_order` (', present: false }
        : target.includes('/discoverable')
          ? [{ id: 31, name: '分析库', type: 'Doris', database: 'analytics' }]
          : { id: '9', status: '3' }
      return Response.json({ success: true, code: '0', msg: '成功', data })
    })
    vi.stubGlobal('fetch', fetch)

    const input = { modelId: '8', datasourceId: '31', projectId: '5' }
    await expect(previewMaterialization(input)).resolves.toMatchObject({ database: 'analytics', present: false })
    expect(String(fetch.mock.calls[0][0])).toBe('/wdata/modeling/model-materializations/preview')
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toEqual(input)

    await expect(listMaterializationDatasources('5')).resolves.toEqual([
      { id: '31', name: '分析库', type: 'Doris', database: 'analytics' }
    ])
    expect(String(fetch.mock.calls[1][0])).toBe('/wdata/modeling/model-materializations/discoverable?projectId=5')

    await createMaterialization(input)
    expect(String(fetch.mock.calls[2][0])).toBe('/wdata/modeling/model-materializations')

    await retryMaterialization('9', '5')
    expect(String(fetch.mock.calls[3][0])).toBe('/wdata/modeling/model-materializations/9/retry')
    expect(JSON.parse(String(fetch.mock.calls[3][1]?.body))).toEqual({ projectId: '5' })

    await recheckMaterialization('9', '5')
    expect(String(fetch.mock.calls[4][0])).toBe('/wdata/modeling/model-materializations/9/recheck')
  })
})

describe('modeling delete requests', () => {
  it('sends one DELETE to the record it names', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockImplementation(async () => Response.json({ success: true, code: '0', msg: '成功', data: null }))
    vi.stubGlobal('fetch', fetch)

    await deleteDataLayer('7')
    expect(String(fetch.mock.calls[0][0])).toBe('/wdata/modeling/data-layers/7')
    expect(fetch.mock.calls[0][1]?.method).toBe('DELETE')
    await deleteModelColumn('7', '9')
    expect(String(fetch.mock.calls[1][0])).toBe('/wdata/modeling/models/7/columns/9')
    expect(fetch.mock.calls[1][1]?.method).toBe('DELETE')
  })
})
