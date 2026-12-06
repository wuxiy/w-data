import { afterEach, describe, expect, it, vi } from 'vitest'

import { countUnreadMessages, getMessage, listUnreadNoticeIds } from '@/lib/api/message'
import { ApiError } from '@/lib/http'

afterEach(() => {
  vi.unstubAllGlobals()
})

function mockServerError() {
  return vi
    .fn<typeof globalThis.fetch>()
    .mockImplementation(async () =>
      Response.json({ success: false, code: '500', msg: '服务器内部错误' }, { status: 500 })
    )
}

async function thrownBy(request: Promise<unknown>): Promise<ApiError> {
  const thrown = await request.then(
    () => null,
    (error: unknown) => error
  )
  expect(thrown).toBeInstanceOf(ApiError)
  return thrown as ApiError
}

describe('silent flag on background message requests', () => {
  it('fails the login popup unread query without notifying', async () => {
    vi.stubGlobal('fetch', mockServerError())

    const error = await thrownBy(listUnreadNoticeIds('POPUP'))

    expect(error.notified).toBe(false)
  })

  it('keeps the unread badge counts quiet like their existing silent declarations', async () => {
    vi.stubGlobal('fetch', mockServerError())

    const messages = await thrownBy(countUnreadMessages())
    const notices = await thrownBy(listUnreadNoticeIds('SYSTEM_MESSAGE'))

    expect(messages.notified).toBe(false)
    expect(notices.notified).toBe(false)
  })

  it('still notifies for a foreground request so the assertion can tell the difference', async () => {
    vi.stubGlobal('fetch', mockServerError())

    const error = await thrownBy(getMessage('7'))

    expect(error.notified).toBe(true)
  })
})
