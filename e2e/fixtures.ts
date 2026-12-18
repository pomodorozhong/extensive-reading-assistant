import { test as base, expect, type Page } from '@playwright/test'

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
    async ({ page, baseURL }, use) => {
      const errors: string[] = []
      const host = new URL(baseURL!).host
      // WebKit reports a same-origin fetch that a reload cancels, such as a dictionary shard still
      // loading, as an access-control failure ("/127.0.0.1:4173/.../dictionary/t.json due to access
      // control checks."), sometimes as a page error while the old page is torn down. The app
      // catches every shard load, and same-origin requests have no CORS checks to fail, so this is
      // not an error in the app.
      const cancelledFetch = (text: string) => text.includes(`${host}/`) && text.endsWith(' due to access control checks.')
      page.on('console', (message) => {
        if (message.type() === 'error' && !cancelledFetch(message.text())) errors.push(message.text())
      })
      page.on('pageerror', (error) => {
        if (!cancelledFetch(error.message)) errors.push(error.message)
      })
      await use(errors)
      expect(errors, 'console errors').toEqual([])
    },
    { auto: true },
  ],
})

export { expect }

export const GEMINI_ORIGIN = 'https://generativelanguage.googleapis.com'

export type GeminiCall = { url: string; key: string | null; prompt: string }

/**
 * Answers the app's Gemini requests in this page with `reply` (a response body, or a status and
 * body), so a story can be generated without a key or a connection. Page routes run before the
 * context's catch-all above, so these requests never leave the machine. Returns the calls made.
 */
export async function stubGemini(
  page: Page,
  reply: (call: GeminiCall) => { status?: number; body: unknown },
): Promise<GeminiCall[]> {
  const calls: GeminiCall[] = []
  await page.route(`${GEMINI_ORIGIN}/**`, async (route) => {
    const request = route.request()
    // The browser's CORS preflight; the real API answers it the same way.
    if (request.method() === 'OPTIONS') {
      return route.fulfill({
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-headers': 'content-type, x-goog-api-key',
          'access-control-allow-methods': 'POST',
        },
      })
    }
    const body = request.postDataJSON() as { contents: Array<{ parts: Array<{ text: string }> }> }
    const call = { url: request.url(), key: request.headers()['x-goog-api-key'] ?? null, prompt: body.contents[0].parts[0].text }
    calls.push(call)
    const { status = 200, body: response } = reply(call)
    return route.fulfill({
      status,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify(response),
    })
  })
  return calls
}

/** A Gemini response whose text is `text`, finished normally. */
export function geminiText(text: string) {
  return { candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }] }
}
