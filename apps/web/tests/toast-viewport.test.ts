import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { ToastProvider, ToastViewport } from '@/components/ui/toast'

describe('toast viewport placement', () => {
  it('anchors to the bottom center on every breakpoint so drawer footers stay clickable', () => {
    const markup = renderToStaticMarkup(createElement(ToastProvider, null, createElement(ToastViewport)))

    expect(markup).toContain('data-slot="toast-viewport"')
    expect(markup).toContain('fixed')
    expect(markup).toContain('inset-x-4')
    expect(markup).toContain('bottom-4')
    expect(markup).toContain('mx-auto')
    expect(markup).toContain('max-w-sm')
    expect(markup).not.toContain('sm:right-4')
    expect(markup).not.toContain('sm:left-auto')
    expect(markup).not.toContain('sm:mx-0')
  })
})
