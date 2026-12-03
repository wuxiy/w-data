import { fileURLToPath } from 'node:url'

import { loadEnv } from 'vite'
import { expect, it } from 'vitest'

it('routes the default production login, project and socket requests to the same origin', () => {
  const apiBase = process.env.VITE_API_BASE_URL
  const apiPrefix = process.env.VITE_API_PREFIX
  delete process.env.VITE_API_BASE_URL
  delete process.env.VITE_API_PREFIX

  try {
    const root = fileURLToPath(new URL('..', import.meta.url))
    const env = loadEnv('production', root, 'VITE_')
    const base = (env.VITE_API_PREFIX || env.VITE_API_BASE_URL || '').replace(/\/+$/, '')
    const origin = 'https://wdata.example'
    for (const path of ['/auth/login', '/wdata/projects', '/websocket']) {
      const url = new URL(`${base}${path}`, origin)
      expect(url.origin).toBe(origin)
      expect(url.pathname).toBe(`/api${path}`)
    }
  } finally {
    if (apiBase === undefined) delete process.env.VITE_API_BASE_URL
    else process.env.VITE_API_BASE_URL = apiBase
    if (apiPrefix === undefined) delete process.env.VITE_API_PREFIX
    else process.env.VITE_API_PREFIX = apiPrefix
  }
})
