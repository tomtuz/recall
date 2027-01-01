import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

// The ports of this folder, if it has its own; what the environment already says stays.
const own = join(__dirname, '../../.env');
if (existsSync(own)) process.loadEnvFile(own);
const baseURL =
  process.env.RECALL_API_URL ?? `http://localhost:${process.env.RECALL_API_PORT ?? 25080}`;

export default defineConfig({
  testDir: './specs',
  fullyParallel: true,
  workers: 2,
  retries: 0,
  timeout: 30_000,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL, trace: 'off' },
  webServer: {
    cwd: __dirname,
    command: `dotnet run --project ../../Recall.Api --urls ${baseURL}`,
    url: `${baseURL}/api/v1/courses?pageSize=1`,
    timeout: 120_000,
    // Locally, test an API that is already running; RECALL_REUSE_API=1 says so in CI too.
    reuseExistingServer: !process.env.CI || process.env.RECALL_REUSE_API === '1',
    env: { ASPNETCORE_ENVIRONMENT: 'Development' },
  },
});
