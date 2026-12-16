import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { expect, it } from 'vitest'

import { DIRECTORY_PERMISSIONS } from '@/lib/api/project'

const controllerPath = fileURLToPath(
  new URL(
    '../../../integrations/continew-admin/overlay/continew-server/src/main/java/top/continew/admin/wdata/WdataIdentityController.java',
    import.meta.url
  )
)

function requireDirectoryPermissionBody(source: string): string {
  const begin = source.indexOf('private static void requireDirectoryPermission')
  expect(begin).toBeGreaterThan(-1)
  const open = source.indexOf('{', begin)
  expect(open).toBeGreaterThan(-1)
  let depth = 0
  for (let index = open; index < source.length; index++) {
    if (source[index] === '{') depth++
    else if (source[index] === '}') {
      depth--
      if (depth === 0) return source.slice(open, index + 1)
    }
  }
  throw new Error('requireDirectoryPermission 方法体没有闭合')
}

it('DIRECTORY_PERMISSIONS equals the whitelist literals inside requireDirectoryPermission', () => {
  const source = readFileSync(controllerPath, 'utf8')
  const body = requireDirectoryPermissionBody(source)
  const literals = [...body.matchAll(/"([^"]*)"/g)].map(match => match[1]).filter(literal => literal !== '*:*:*')
  // Set equality in both directions: an extra or missing code on either side fails.
  expect(new Set(DIRECTORY_PERMISSIONS)).toEqual(new Set(literals))
  expect(literals).toHaveLength(DIRECTORY_PERMISSIONS.length)
})

it('DIRECTORY_PERMISSIONS never contains the super-admin wildcard', () => {
  expect(DIRECTORY_PERMISSIONS).not.toContain('*:*:*')
})
