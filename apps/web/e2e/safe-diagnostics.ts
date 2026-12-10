import type { Locator, Page, TestInfo, TestInfoError } from '@playwright/test'

// Playwright includes fill arguments in failed step reports; never propagate that error.
export async function fillPasswordSafely(locator: Locator, password: string, timeout = 10_000): Promise<void> {
  try {
    await locator.fill(password, { timeout })
  } catch {
    throw new Error('密码输入失败')
  }
}

// Response body fields are untrusted and can echo request credentials.
export function responseFailure(context: string, status: number): Error {
  return new Error(`${context}：HTTP ${status}`)
}

/*
 * Playwright attaches an ARIA snapshot to every failed web-first assertion and writes it, plus a whole-page
 * snapshot, to test-results/<test>/error-context.md. The snapshot is read from the live DOM: it carries
 * whatever the page shows at that moment, including the value of a password field and server messages
 * rendered as toasts. A failed run must not keep any of it.
 *
 * Must be called from `afterEach`: hooks run before the artifact writer reads the recorded errors, and the
 * page is closed afterwards because a timed-out test delivers its assertion error only after `afterEach`.
 */
export async function discardPageContentOnFailure(page: Page, testInfo: TestInfo): Promise<void> {
  if (testInfo.status === testInfo.expectedStatus) return
  const visit = (error: TestInfoError): void => {
    delete error.errorContext
    if (error.cause) visit(error.cause)
  }
  for (const error of testInfo.errors) visit(error)
  await page.close().catch(() => {})
}
