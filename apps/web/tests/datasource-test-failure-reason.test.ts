import { expect, it } from 'vitest'

import { testFailureReason } from '@/lib/api/datasource'
import { ApiError } from '@/lib/http'

it('shows the server message when the error carries an http status', () => {
  expect(testFailureReason(new ApiError('数据源连接目标未获允许', { status: 502 }))).toBe('数据源连接目标未获允许')
  expect(testFailureReason(new ApiError('数据源连接繁忙，请稍后重试', { status: 503, code: '503' }))).toBe(
    '数据源连接繁忙，请稍后重试'
  )
})

it('keeps the component fallback text when the request layer generated the message', () => {
  expect(testFailureReason(new ApiError('网络连接失败，请检查您的网络'))).toBeNull()
  expect(testFailureReason(new Error('boom'))).toBeNull()
  expect(testFailureReason(null)).toBeNull()
})
