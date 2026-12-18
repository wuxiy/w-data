import { afterEach, describe, expect, it, vi } from 'vitest'

import { listAssets, previewAsset, registerAssets, runDataQuery, updateAssetColumn } from '@/lib/api/asset'
import { setForbiddenHandler } from '@/lib/http'

afterEach(() => {
  setForbiddenHandler(null)
  vi.unstubAllGlobals()
})

function ok(data: unknown) {
  return Response.json({ success: true, code: '0', msg: '成功', data })
}

describe('asset api requests', () => {
  it('requests the catalog list with paging and the name filter', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async () => ok({ list: [], total: 0 }))
    vi.stubGlobal('fetch', fetch)

    await expect(listAssets({ page: 2, size: 12, name: '客户' })).resolves.toEqual({ list: [], total: 0 })
    expect(String(fetch.mock.calls[0][0])).toBe('/wdata/assets?page=2&size=12&name=%E5%AE%A2%E6%88%B7')
  })

  it('posts the batch registration with the project and the picked tables', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async () => ok([{ id: '4' }]))
    vi.stubGlobal('fetch', fetch)

    await expect(
      registerAssets({
        projectId: '5',
        datasourceId: '3',
        catCode: null,
        tableType: '1',
        dataLayerId: null,
        dataDomainId: null,
        businessCategoryId: null,
        themeDomainId: null,
        description: null,
        items: [{ tableName: 'customer_%', assetName: null, tableComment: null }]
      })
    ).resolves.toEqual([{ id: '4' }])
    const [url, init] = fetch.mock.calls[0]
    expect(String(url)).toBe('/wdata/assets')
    expect(init!.method).toBe('POST')
    expect(JSON.parse(String(init!.body))).toMatchObject({
      projectId: '5',
      datasourceId: '3',
      items: [{ tableName: 'customer_%' }]
    })
  })

  it('posts the preview with the current project', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockImplementation(async () =>
        ok({ columns: [{ name: 'id', type: 'bigint' }], rows: [['1']], truncated: false })
      )
    vi.stubGlobal('fetch', fetch)

    await expect(previewAsset('4', '5')).resolves.toEqual({
      columns: [{ name: 'id', type: 'bigint' }],
      rows: [['1']],
      truncated: false
    })
    const [url, init] = fetch.mock.calls[0]
    expect(String(url)).toBe('/wdata/assets/4/preview')
    expect(init!.method).toBe('POST')
    expect(String(init!.body)).toBe('{"projectId":"5"}')
  })

  it('posts the data query with the statement and the row cap', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async () =>
      ok({
        outcome: 'REFUSED',
        columns: null,
        rows: null,
        truncated: false,
        reason: '只接受一条只读查询语句',
        vendorCode: null
      })
    )
    vi.stubGlobal('fetch', fetch)

    const result = await runDataQuery({ projectId: '5', datasourceId: '3', statement: 'SELECT 1', maxRows: 1000 })
    expect(result.outcome).toBe('REFUSED')
    const [url, init] = fetch.mock.calls[0]
    expect(String(url)).toBe('/wdata/assets/query')
    expect(JSON.parse(String(init!.body))).toEqual({
      projectId: '5',
      datasourceId: '3',
      statement: 'SELECT 1',
      maxRows: 1000
    })
  })

  it('patches a column snapshot and reports a 403 locally', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async () => ok(null))
    vi.stubGlobal('fetch', fetch)

    await expect(
      updateAssetColumn('9', {
        columnComment: '客户编号',
        nullableFlag: '1',
        pkFlag: '0',
        dataElemId: null,
        description: null
      })
    ).resolves.toBeNull()
    const [url, init] = fetch.mock.calls[0]
    expect(String(url)).toBe('/wdata/assets/columns/9')
    expect(init!.method).toBe('PATCH')

    const forbidden = vi
      .fn<typeof globalThis.fetch>()
      .mockImplementation(async () =>
        Response.json({ success: false, code: '403', msg: '没有操作权限' }, { status: 403 })
      )
    vi.stubGlobal('fetch', forbidden)
    const handled = vi.fn()
    setForbiddenHandler(handled)
    await expect(listAssets({ page: 1, size: 12 })).rejects.toMatchObject({ status: 403 })
    expect(handled).not.toHaveBeenCalled()
  })
})
