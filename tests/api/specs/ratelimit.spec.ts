import { randomUUID } from 'node:crypto';
import type { APIResponse } from '@playwright/test';
import { expect, test } from '../fixtures';

// Needs an API started with a low limit, e.g. RateLimiting__AuthPermitLimit=20; the
// Development limit of 300/min would take too many requests here.
const limit = Number(process.env.RECALL_AUTH_PERMIT_LIMIT ?? 0);

test('sign-up, wrong log-ins and made-up refresh tokens each hit 429', async ({ request }) => {
  test.skip(!limit, "set RECALL_AUTH_PERMIT_LIMIT to the API's configured permit limit");
  const attempts = [
    () =>
      request.post('/api/v1/auth/register', {
        data: {
          email: `rl-${randomUUID()}@example.test`,
          password: randomUUID(),
          displayName: 'rate limit',
        },
      }),
    () =>
      request.post('/api/v1/auth/login', {
        data: { email: `spray-${randomUUID()}@example.test`, password: 'x' },
      }),
    () => request.post('/api/v1/auth/refresh', { data: { refreshToken: 'x'.repeat(40) } }),
  ];
  // Each has a count of its own.
  for (const attempt of attempts) {
    let limited: APIResponse | undefined;
    for (let i = 0; i <= limit && !limited; i++) {
      const response = await attempt();
      if (response.status() === 429) limited = response;
    }
    if (!limited) throw new Error(`no 429 within ${limit + 1} requests`);
    expect((await limited.json()).errors[0].code).toBe('RATE_LIMITED');
    expect(Number(limited.headers()['retry-after'])).toBeGreaterThanOrEqual(1);
  }
  // Only these are limited; the rest of the API still answers.
  expect((await request.get('/api/v1/courses?pageSize=1')).status()).toBe(200);
});
