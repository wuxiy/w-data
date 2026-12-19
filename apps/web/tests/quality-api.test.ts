import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  createQualityTask,
  listQualityColumns,
  listQualityDiscoverables,
  listQualityLogs,
  listQualityTasks,
  runQualityTask,
  updateQualityTask,
  listAssetQualityResults,
  listProblems,
  spotCheck,
  updateProblem
} from '@/lib/api/quality'
import { setForbiddenHandler } from '@/lib/http'
import { defaultRule, timeOrderColumns } from '@/lib/quality-rule-form'

afterEach(() => {
  setForbiddenHandler(null)
  vi.unstubAllGlobals()
})

function ok(data: unknown) {
  return Response.json({ success: true, code: '0', msg: '成功', data })
}

describe('quality task api requests', () => {
  it('requests the task list with paging and the name filter', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async () => ok({ list: [], total: 0 }))
    vi.stubGlobal('fetch', fetch)

    await expect(listQualityTasks({ page: 1, size: 10, name: '订单' })).resolves.toEqual({ list: [], total: 0 })
    expect(String(fetch.mock.calls[0][0])).toBe('/wdata/quality/tasks?page=1&size=10&name=%E8%AE%A2%E5%8D%95')
  })

  it('maps the discoverable sources and asks for one table’s columns', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockImplementation(async () => ok([{ id: 3, name: '分析库', type: 'Doris', database: 'wi18_modeling' }]))
    vi.stubGlobal('fetch', fetch)

    await expect(listQualityDiscoverables('5')).resolves.toEqual([
      { id: '3', name: '分析库', type: 'Doris', database: 'wi18_modeling' }
    ])
    expect(String(fetch.mock.calls[0][0])).toBe('/wdata/quality/tasks/discoverable?projectId=5')

    fetch.mockImplementation(async () => ok(['id', 'note']))
    await expect(listQualityColumns('5', '3', 'orders')).resolves.toEqual(['id', 'note'])
    expect(String(fetch.mock.calls[1][0])).toBe('/wdata/quality/tasks/columns?projectId=5&datasourceId=3&table=orders')
  })

  it('posts the whole task with its project, objects and evaluates', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async () => ok({ id: '8' }))
    vi.stubGlobal('fetch', fetch)

    await expect(
      createQualityTask({
        taskName: '订单质量',
        catCode: 'trade',
        contactId: 11,
        description: null,
        assetId: null,
        projectId: '5',
        objects: [{ name: '订单', datasourceId: '3', tableName: 'orders' }],
        evaluates: [
          {
            objectName: '订单',
            name: '金额非负',
            ruleCode: 'AMOUNT',
            ruleName: '金额规则',
            ruleType: 'NUMERIC_RANGE_VALIDATION',
            columns: ['amount'],
            rule: { minValue: 0, includeBoundary: true },
            whereClause: null,
            ruleDescription: null
          }
        ]
      })
    ).resolves.toEqual({ id: '8' })
    const [url, init] = fetch.mock.calls[0]
    expect(String(url)).toBe('/wdata/quality/tasks')
    expect(init!.method).toBe('POST')
    expect(JSON.parse(String(init!.body))).toMatchObject({
      projectId: '5',
      contactId: 11,
      objects: [{ name: '订单', tableName: 'orders' }],
      evaluates: [{ ruleType: 'NUMERIC_RANGE_VALIDATION', columns: ['amount'] }]
    })

    fetch.mockImplementation(async () => ok(null))
    await expect(
      updateQualityTask('8', {
        taskName: '订单质量',
        catCode: 'trade',
        contactId: null,
        description: null,
        assetId: null,
        projectId: '5',
        objects: [{ name: '订单', datasourceId: '3', tableName: 'orders' }],
        evaluates: []
      })
    ).resolves.toBeNull()
    expect(String(fetch.mock.calls[1][0])).toBe('/wdata/quality/tasks/8')
    expect(fetch.mock.calls[1][1]!.method).toBe('PUT')
  })

  it('reports a 403 locally without invoking the global forbidden handler', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockImplementation(async () =>
        Response.json({ success: false, code: '403', msg: '没有操作权限' }, { status: 403 })
      )
    vi.stubGlobal('fetch', fetch)
    const handled = vi.fn()
    setForbiddenHandler(handled)

    await expect(listQualityTasks({ page: 1, size: 10 })).rejects.toMatchObject({ status: 403 })
    expect(handled).not.toHaveBeenCalled()
  })
})

describe('quality rule form helpers', () => {
  it('starts each rule type with the qData defaults', () => {
    expect(defaultRule('CHARACTER_VALIDATION')).toEqual({
      useRegexFlag: false,
      allowedChars: ['1'],
      ignoreNullValue: false
    })
    expect(defaultRule('GROUP_FIELD_COMPLETENESS')).toEqual({ fillStrategy: 1 })
    expect(defaultRule('NUMERIC_RANGE_VALIDATION')).toEqual({ includeBoundary: false })
    expect(defaultRule('TIME_ORDER_VALIDATION')).toEqual({ ignoreNullValue: false, conditions: [] })
    expect(defaultRule('LENGTH_VALIDATION')).toEqual({})
  })

  it('derives the checked columns of a time-order rule from its conditions, once each', () => {
    expect(
      timeOrderColumns({
        conditions: [
          { leftField: 'start_at', operator: '<', rightField: 'end_at' },
          { leftField: 'end_at', operator: '<=', rightField: 'end_at' }
        ]
      })
    ).toEqual(['start_at', 'end_at'])
    expect(timeOrderColumns({ conditions: [] })).toEqual([])
    expect(timeOrderColumns({ conditions: 'not a list' })).toEqual([])
    expect(timeOrderColumns({})).toEqual([])
  })
})

describe('quality execution api requests', () => {
  it('posts the trigger with the current project and lists the runs', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async () => ok({ id: '31' }))
    vi.stubGlobal('fetch', fetch)

    await expect(runQualityTask('8', '5')).resolves.toEqual({ id: '31' })
    const [url, init] = fetch.mock.calls[0]
    expect(String(url)).toBe('/wdata/quality/tasks/8/run?projectId=5')
    expect(init!.method).toBe('POST')

    fetch.mockImplementation(async () => ok({ list: [], total: 0 }))
    await expect(listQualityLogs({ page: 1, size: 10, taskId: '8' })).resolves.toEqual({ list: [], total: 0 })
    expect(String(fetch.mock.calls[1][0])).toBe('/wdata/quality/logs?page=1&size=10&taskId=8')
  })
})

describe('quality problem data and spot check api requests', () => {
  it('pages the problem rows of one rule and patches a note on one row', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockImplementation(async () => ok({ list: [], total: 0, columns: ['id', 'name'] }))
    vi.stubGlobal('fetch', fetch)

    await expect(listProblems('31', '77', { page: 2, size: 10 })).resolves.toEqual({
      list: [],
      total: 0,
      columns: ['id', 'name']
    })
    expect(String(fetch.mock.calls[0][0])).toBe('/wdata/quality/logs/31/evaluates/77/problems?page=2&size=10')

    fetch.mockImplementation(async () => ok(null))
    await expect(updateProblem('9', { remark: '已核对', ignoredFlag: '1' })).resolves.toBeNull()
    const [url, init] = fetch.mock.calls[1]
    expect(String(url)).toBe('/wdata/quality/problems/9')
    expect(init!.method).toBe('PATCH')
    expect(JSON.parse(String(init!.body))).toEqual({ remark: '已核对', ignoredFlag: '1' })
  })

  it('reads the spot check with the project and the kind, and the asset quality results', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async () => ok([]))
    vi.stubGlobal('fetch', fetch)

    await expect(spotCheck('31', '77', '5', 'pass')).resolves.toEqual([])
    expect(String(fetch.mock.calls[0][0])).toBe('/wdata/quality/logs/31/evaluates/77/spot-check?projectId=5&kind=pass')

    await expect(listAssetQualityResults('4')).resolves.toEqual([])
    expect(String(fetch.mock.calls[1][0])).toBe('/wdata/quality/asset-results?assetId=4')
  })
})
