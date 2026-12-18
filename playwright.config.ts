import { defineConfig, devices } from '@playwright/test'

// E2E_PORT lets two checkouts run the suite at once without testing each other's build.
const port = Number(process.env.E2E_PORT) || 4173
// The build is served under the same path as on GitHub Pages, locally and in CI alike, so the service
// worker's scope and the asset URLs match the published app. Without this, CI builds under the
// repository's path (vite.config.ts) while a local build uses /, and the tests would load the app
// from / either way.
const base = '/extensive-reading-assistant/'
const url = `http://127.0.0.1:${port}${base}`

// Runs against the production build, so its Content Security Policy applies, as in #60.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    baseURL: url,
    // These flows never need the service worker, and it would hide requests from the network stub.
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    // Safari's engine, for its own IndexedDB and storage behaviour (#60).
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport: { width: 1280, height: 800 } } },
  ],
  webServer: {
    command: `npm run build && npm run preview -- --host 127.0.0.1 --port ${port} --strictPort`,
    url,
    env: { VITE_BASE: base },
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
})
