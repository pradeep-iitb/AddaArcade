import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests run against the dev server and a local PeerJS broker, so they don't depend on
 * the public PeerJS cloud. WebRTC between browser contexts on one machine uses host candidates.
 */
const APP_PORT = 5174;
const PEER_PORT = 9001;

export default defineConfig({
  testDir: 'e2e',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${APP_PORT}`,
    ...devices['Pixel 7'],
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'mobile-chromium', use: { browserName: 'chromium' } }],
  webServer: [
    {
      command: 'node scripts/peer-server.mjs',
      env: { PEER_PORT: String(PEER_PORT) },
      port: PEER_PORT,
      reuseExistingServer: true,
    },
    {
      command: `npx vite --port ${APP_PORT} --strictPort --bypass-lock`,
      env: { VITE_PEER_HOST: 'localhost', VITE_PEER_PORT: String(PEER_PORT), VITE_PEER_SECURE: 'false' },
      port: APP_PORT,
      reuseExistingServer: false,
    },
  ],
});
