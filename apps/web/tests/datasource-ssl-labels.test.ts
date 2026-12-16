import { expect, it } from 'vitest'

import { dataSourceSslModeLabels } from '@/lib/api/datasource'

it('maps exactly the three ssl modes to the shared Chinese labels', () => {
  expect(Object.keys(dataSourceSslModeLabels).sort()).toEqual(['disable', 'require', 'verify-full'])
  expect(dataSourceSslModeLabels.disable).toBe('不启用')
  expect(dataSourceSslModeLabels.require).toBe('加密连接')
  expect(dataSourceSslModeLabels['verify-full']).toBe('验证服务器证书和主机名')
})
