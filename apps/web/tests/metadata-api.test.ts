import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  changeMetadataTableStatus,
  createCollectionTask,
  linkMetadataColumn,
  listCollectionInstances,
  listCollectionTasks,
  listDiscoverables,
  listInstanceLogs,
  listMetadataDbs,
  listMetadataTableColumns,
  listMetadataTableVersions,
  listMetadataTables,
  listReleasedMetadataTables,
  registerMetadataTable,
  runCollectionTask,
  updateCollectionTask,
  updateMetadataTable
} from '@/lib/api/metadata'
import { setForbiddenHandler } from '@/lib/http'

afterEach(() => {
  setForbiddenHandler(null)
  vi.unstubAllGlobals()
})

function ok(data: unknown) {
  return Response.json({ success: true, code: '0', msg: '成功', data })
}

describe('metadata collection api requests', () => {
  it('requests the task list endpoint with paging and filter', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async () => ok({ list: [], total: 0 }))
    vi.stubGlobal('fetch', fetch)

    await expect(listCollectionTasks({ page: 2, size: 20, name: '客户' })).resolves.toEqual({ list: [], total: 0 })
    expect(String(fetch.mock.calls[0][0])).toBe(
      '/wdata/metadata/collection-tasks?page=2&size=20&name=%E5%AE%A2%E6%88%B7'
    )
  })

  it('sends the create request with the project query and the form body', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async () => ok({ id: '7' }))
    vi.stubGlobal('fetch', fetch)

    await expect(
      createCollectionTask(
        {
          name: '客户库采集',
          datasourceId: '3',
          collectionScope: '1',
          scopes: [{ dbName: 'wdata', schemaName: 'fixture' }],
          leaderUserId: '11',
          description: null,
          remark: null
        },
        '5'
      )
    ).resolves.toEqual({ id: '7' })
    expect(String(fetch.mock.calls[0][0])).toBe('/wdata/metadata/collection-tasks?projectId=5')
    const init = fetch.mock.calls[0][1]!
    expect(init.method).toBe('POST')
    expect(String(init.body)).toContain('"collectionScope":"1"')
    expect(String(init.body)).toContain('"dbName":"wdata"')
  })

  it('sends the update request against the task path with the project query', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async () => ok(null))
    vi.stubGlobal('fetch', fetch)

    await expect(
      updateCollectionTask(
        '9',
        {
          name: '改名',
          datasourceId: '3',
          collectionScope: '2',
          scopes: null,
          leaderUserId: null,
          description: null,
          remark: null
        },
        '5'
      )
    ).resolves.toBeNull()
    expect(String(fetch.mock.calls[0][0])).toBe('/wdata/metadata/collection-tasks/9?projectId=5')
    expect(fetch.mock.calls[0][1]!.method).toBe('PUT')
  })

  it('posts the run trigger to the task path and the instance list reads its own endpoint', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async () => ok({ id: '12' }))
    vi.stubGlobal('fetch', fetch)

    await expect(runCollectionTask('9', '5')).resolves.toEqual({ id: '12' })
    expect(String(fetch.mock.calls[0][0])).toBe('/wdata/metadata/collection-tasks/9/run?projectId=5')
    expect(fetch.mock.calls[0][1]!.method).toBe('POST')

    await expect(listCollectionInstances({ page: 1, size: 10, taskId: '9' })).resolves.toEqual({ id: '12' })
    expect(String(fetch.mock.calls[1][0])).toBe('/wdata/metadata/collection-instances?page=1&size=10&taskId=9')

    await expect(listInstanceLogs('12')).resolves.toEqual({ id: '12' })
    expect(String(fetch.mock.calls[2][0])).toBe('/wdata/metadata/collection-instances/12/logs')
  })

  it('maps the discoverable candidates and reports a 403 locally', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockImplementation(async () => ok([{ id: 3, name: '分析库', type: 'Doris', database: 'wi18_modeling' }]))
    vi.stubGlobal('fetch', fetch)

    await expect(listDiscoverables('5')).resolves.toEqual([
      { id: '3', name: '分析库', type: 'Doris', database: 'wi18_modeling' }
    ])
    expect(String(fetch.mock.calls[0][0])).toBe('/wdata/metadata/collection-discoverables?projectId=5')

    const forbidden = vi
      .fn<typeof globalThis.fetch>()
      .mockImplementation(async () =>
        Response.json({ success: false, code: '403', msg: '没有操作权限' }, { status: 403 })
      )
    vi.stubGlobal('fetch', forbidden)
    const handled = vi.fn()
    setForbiddenHandler(handled)
    await expect(listDiscoverables('5')).rejects.toMatchObject({ status: 403, message: '没有操作权限' })
    expect(handled).not.toHaveBeenCalled()
  })
})

describe('metadata structured api requests', () => {
  it('requests the db tree and the table list with their filters', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async () => ok([]))
    vi.stubGlobal('fetch', fetch)

    await expect(listMetadataDbs()).resolves.toEqual([])
    expect(String(fetch.mock.calls[0][0])).toBe('/wdata/metadata/metadata-dbs')

    await expect(listMetadataTables({ page: 1, size: 10, dbId: '4', name: 'dwd', status: '0' })).resolves.toEqual([])
    expect(String(fetch.mock.calls[1][0])).toBe(
      '/wdata/metadata/metadata-tables?page=1&size=10&dbId=4&name=dwd&status=0'
    )
  })

  it('sends the register and update requests with the form body', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async () => ok({ id: '3' }))
    vi.stubGlobal('fetch', fetch)

    await expect(
      registerMetadataTable({ dbId: '4', tableName: 'dwd_x', tableComment: '注释', description: null, remark: null })
    ).resolves.toEqual({ id: '3' })
    expect(String(fetch.mock.calls[0][0])).toBe('/wdata/metadata/metadata-tables')
    expect(fetch.mock.calls[0][1]!.method).toBe('POST')

    await expect(
      updateMetadataTable('3', { dbId: '4', tableName: 'dwd_x', tableComment: null, description: null, remark: null })
    ).resolves.toEqual({ id: '3' })
    expect(String(fetch.mock.calls[1][0])).toBe('/wdata/metadata/metadata-tables/3')
    expect(fetch.mock.calls[1][1]!.method).toBe('PUT')
  })

  it('sends the publish toggle as a patch with the status query', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async () => ok(null))
    vi.stubGlobal('fetch', fetch)

    await expect(changeMetadataTableStatus('3', '1')).resolves.toBeNull()
    expect(String(fetch.mock.calls[0][0])).toBe('/wdata/metadata/metadata-tables/3/status?status=1')
    expect(fetch.mock.calls[0][1]!.method).toBe('PATCH')
  })
})

describe('metadata detail and released api requests', () => {
  it('requests detail columns versions and the released list', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async () => ok([]))
    vi.stubGlobal('fetch', fetch)

    await expect(listMetadataTableColumns('7')).resolves.toEqual([])
    expect(String(fetch.mock.calls[0][0])).toBe('/wdata/metadata/metadata-tables/7/columns')
    await expect(listMetadataTableVersions('7')).resolves.toEqual([])
    expect(String(fetch.mock.calls[1][0])).toBe('/wdata/metadata/metadata-tables/7/versions')
    await expect(listReleasedMetadataTables({ page: 2, size: 10, name: 'dwd' })).resolves.toEqual([])
    expect(String(fetch.mock.calls[2][0])).toBe('/wdata/metadata/released-metadata-tables?page=2&size=10&name=dwd')
  })

  it('patches the data-element association on a column', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async () => ok(null))
    vi.stubGlobal('fetch', fetch)

    await expect(linkMetadataColumn('9', '42')).resolves.toBeNull()
    const [url, init] = fetch.mock.calls[0]
    expect(String(url)).toBe('/wdata/metadata/metadata-columns/9')
    expect(init!.method).toBe('PATCH')
    expect(String(init!.body)).toBe('{"dataElemId":"42"}')
  })
})
