import { describe, expect, it } from 'vitest'

import { MESSAGE_SOCKET_AUTH_PROTOCOL, messageSocketProtocols, messageSocketUrl } from '@/lib/message-socket'

const BEARER_PREFIX = 'Bearer.'

function decodeBearer(protocol: string): string {
  return Buffer.from(protocol.slice(BEARER_PREFIX.length), 'base64url').toString('utf8')
}

describe('messageSocketUrl', () => {
  it('turns an http page into a ws endpoint under a relative API base', () => {
    expect(messageSocketUrl('/api', 'http://localhost:5173/dashboard')).toBe('ws://localhost:5173/api/websocket')
  })

  it('turns an https page into a wss endpoint under a relative API base', () => {
    expect(messageSocketUrl('/api', 'https://wdata.example/basic/project?x=1')).toBe(
      'wss://wdata.example/api/websocket'
    )
  })

  it('follows the scheme of an absolute API base', () => {
    expect(messageSocketUrl('https://api.example.com', 'http://localhost:5173/')).toBe(
      'wss://api.example.com/websocket'
    )
    expect(messageSocketUrl('http://127.0.0.1:8000', 'https://wdata.example/')).toBe('ws://127.0.0.1:8000/websocket')
  })

  it('never carries a query string, hash or credentials', () => {
    for (const [apiBaseUrl, pageHref] of [
      ['/api', 'http://localhost:5173/auth/login?redirect=%2Fdashboard'],
      ['/api', 'https://wdata.example/#/settings'],
      ['https://api.example.com', 'https://wdata.example/']
    ] as const) {
      const url = new URL(messageSocketUrl(apiBaseUrl, pageHref))
      expect(url.search).toBe('')
      expect(url.hash).toBe('')
      expect(url.pathname.endsWith('/websocket')).toBe(true)
      expect(url.username).toBe('')
      expect(url.password).toBe('')
    }
  })
})

describe('messageSocketProtocols', () => {
  it('offers the fixed protocol first and the token as a single Bearer item', () => {
    expect(messageSocketProtocols('header.payload.signature')).toEqual([
      MESSAGE_SOCKET_AUTH_PROTOCOL,
      'Bearer.aGVhZGVyLnBheWxvYWQuc2lnbmF0dXJl'
    ])
  })

  it('uses the fixed name every client and the Admin handler agree on', () => {
    expect(MESSAGE_SOCKET_AUTH_PROTOCOL).toBe('continew.auth.v1')
  })

  it('encodes the token as unpadded base64url', () => {
    expect(messageSocketProtocols('a')[1]).toBe('Bearer.YQ')
    expect(messageSocketProtocols('ab')[1]).toBe('Bearer.YWI')
    expect(decodeBearer(messageSocketProtocols('ab')[1])).toBe('ab')
  })

  it('replaces + and / with the URL-safe alphabet', () => {
    // U+FFFF is EF BF BF in UTF-8, whose standard base64 is 77+/
    expect(messageSocketProtocols('\uFFFF')[1]).toBe('Bearer.77-_')
    expect(messageSocketProtocols('\uFFFF')[1]).toMatch(/^[A-Za-z0-9._-]+$/)
  })

  it('round-trips a multi-byte token', () => {
    const token = 'unit-test-token-访问令牌-𠮷'
    const protocols = messageSocketProtocols(token)

    expect(protocols).toHaveLength(2)
    expect(protocols[0]).toBe(MESSAGE_SOCKET_AUTH_PROTOCOL)
    expect(protocols[1].startsWith(BEARER_PREFIX)).toBe(true)
    expect(decodeBearer(protocols[1])).toBe(token)
  })

  it('returns a fresh list on every call', () => {
    const first = messageSocketProtocols('token-a')
    first.push('chat.v2')

    expect(messageSocketProtocols('token-b')).toHaveLength(2)
    expect(messageSocketProtocols('token-a')).toEqual([MESSAGE_SOCKET_AUTH_PROTOCOL, 'Bearer.dG9rZW4tYQ'])
  })
})
