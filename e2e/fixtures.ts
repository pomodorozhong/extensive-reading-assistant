import { test as base, expect } from '@playwright/test'

/**
 * Every test gets a fresh browser context, so its localStorage starts empty. The network is stubbed:
 * requests to the preview server go through, and anything else, such as the Gemini API, is aborted and
 * recorded, so no test needs an API key or can reach a real provider. Console errors, including
 * Content Security Policy violations, fail the test.
 */
export const test = base.extend<{ outsideRequests: string[]; consoleErrors: string[] }>({
  outsideRequests: [
    async ({ context, baseURL }, use) => {
      const origin = new URL(baseURL!).origin
      const outside: string[] = []
      await context.route('**/*', (route) => {
        const url = route.request().url()
        if (url.startsWith(origin)) return route.continue()
        outside.push(url)
        return route.abort('blockedbyclient')
      })
      await use(outside)
      expect(outside, 'requests outside the app').toEqual([])
    },
    { auto: true },
  ],
  consoleErrors: [
    async ({ page }, use) => {
      const errors: string[] = []
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text())
      })
      page.on('pageerror', (error) => errors.push(error.message))
      await use(errors)
      expect(errors, 'console errors').toEqual([])
    },
    { auto: true },
  ],
})

export { expect }
