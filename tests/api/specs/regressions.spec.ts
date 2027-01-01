import { courseData, expect, registerAndLogin, test } from '../fixtures';

// Regression cases: they pin failure modes that previously slipped through
// (stale-token logout, NUL text, route variants, charsets, headers, bodiless errors).

test('logout revokes successors of the presented token', async ({ request }) => {
  const session = await registerAndLogin(request);

  // Rotate once: the presented token now has a live successor.
  const refresh = await request.post('/api/v1/auth/refresh', {
    data: { refreshToken: session.refreshToken },
  });
  expect(refresh.status()).toBe(200);
  const successor = await refresh.json();

  // Logout presents the OLD (already rotated) token.
  const logout = await request.post('/api/v1/auth/logout', {
    headers: session.headers,
    data: { refreshToken: session.refreshToken },
  });
  expect(logout.status()).toBe(204);

  // The successor must be revoked too.
  const retry = await request.post('/api/v1/auth/refresh', {
    data: { refreshToken: successor.refreshToken },
  });
  expect(retry.status()).toBe(401);
});

test('NUL input returns 400 rather than 500', async ({ request, resources }) => {
  const response = await request.post('/api/v1/courses', {
    headers: resources.headers,
    data: { ...courseData(), title: 'A\u0000B' },
  });
  expect(response.status()).toBe(400);
  expect((await response.json()).errors[0].code).toBe('VALIDATION_ERROR');
});

test('course description over 2000 characters returns 400', async ({ request, resources }) => {
  const response = await request.post('/api/v1/courses', {
    headers: resources.headers,
    data: { ...courseData(), description: 'x'.repeat(2001) },
  });
  expect(response.status()).toBe(400);
  expect((await response.json()).errors[0].code).toBe('VALIDATION_ERROR');
});

test('import row with a hint over 500 characters returns 400 ROW_INVALID', async ({
  request,
  resources,
}) => {
  const course = await resources.create('/api/v1/courses', courseData(), 'courses');
  const topic = await resources.create(
    `/api/v1/courses/${course.id}/topics`,
    { title: 'Import parity topic' },
    'topics',
  );
  const response = await request.post(`/api/v1/topics/${topic.id}/cards/import`, {
    headers: resources.headers,
    data: { cards: [{ question: 'Q', answer: 'A', hint: 'h'.repeat(501) }] },
  });
  expect(response.status()).toBe(400);
  const body = await response.json();
  expect(body.errors[0].code).toBe('ROW_INVALID');
  expect(body.errors[0].message).toContain('Row 1');
});

test('malformed JSON body returns the sanitized BAD_REQUEST envelope', async ({
  request,
  resources,
}) => {
  const response = await request.fetch('/api/v1/courses', {
    method: 'POST',
    headers: { ...resources.headers, 'Content-Type': 'application/json' },
    data: '{not json',
  });
  expect(response.status()).toBe(400);
  const body = await response.json();
  expect(body.errors[0].code).toBe('BAD_REQUEST');
});

test('auth route variants retain the origin gate', async ({ request }) => {
  for (const path of [
    '/api/v1/auth/refresh',
    '/api/v1/auth/REFRESH',
    '/api/v1/auth/refresh/',
    '/api/v1/auth/LOGOUT',
  ]) {
    const response = await request.post(path, {
      headers: { Origin: 'https://untrusted.example' },
    });
    expect(response.status()).toBe(403);
    expect((await response.json()).errors[0].code).toBe('FORBIDDEN_ORIGIN');
  }
});

test('bodiless routing errors carry the standard envelope', async ({ request }) => {
  for (const [method, path, status, code] of [
    ['PUT', '/api/v1/courses/1', 405, 'METHOD_NOT_ALLOWED'],
    ['GET', '/api/v1/no-such-route', 404, 'NOT_FOUND'],
  ] as const) {
    const response = await request.fetch(path, { method });
    expect(response.status()).toBe(status);
    expect((await response.json()).errors[0].code).toBe(code);
  }
});

test('JSON bodies must declare UTF-8 or no charset (415, never 500)', async ({
  request,
  resources,
}) => {
  for (const charset of ['bogus', '"utf-8"', 'utf8', 'utf-7', 'utf-16', 'iso-8859-1']) {
    const response = await request.fetch('/api/v1/courses', {
      method: 'POST',
      headers: { ...resources.headers, 'Content-Type': `application/json; charset=${charset}` },
      data: JSON.stringify(courseData()),
    });
    expect(response.status(), charset).toBe(415);
    expect((await response.json()).errors[0].code, charset).toBe('UNSUPPORTED_MEDIA_TYPE');
  }
  const plain = await request.post('/api/v1/courses', {
    headers: { ...resources.headers, 'Content-Type': 'text/plain' },
    data: 'hello',
  });
  expect(plain.status()).toBe(415);
  expect((await plain.json()).errors[0].code).toBe('UNSUPPORTED_MEDIA_TYPE');
});

test('card state filter rejects flag-list aliases', async ({ request, resources }) => {
  const course = await resources.create('/api/v1/courses', courseData(), 'courses');
  const topic = await resources.create(
    `/api/v1/courses/${course.id}/topics`,
    { title: 'State filter topic' },
    'topics',
  );
  for (const state of ['New,Review', '3', ' New']) {
    const response = await request.get(
      `/api/v1/topics/${topic.id}/cards?state=${encodeURIComponent(state)}`,
      { headers: resources.headers },
    );
    expect(response.status(), state).toBe(400);
  }
  const valid = await request.get(`/api/v1/topics/${topic.id}/cards?state=review`, {
    headers: resources.headers,
  });
  expect(valid.status()).toBe(200);
});

test('every response, errors included, sends X-Content-Type-Options: nosniff', async ({
  request,
}) => {
  for (const response of [
    await request.get('/api/v1/courses?pageSize=1'),
    await request.get('/api/v1/no-such-route'),
    await request.post('/api/v1/courses', { data: {} }),
    await request.post('/api/v1/auth/login', {
      data: { email: 'nobody@example.test', password: 'x' },
    }),
  ]) {
    expect(response.headers()['x-content-type-options'], response.url()).toBe('nosniff');
  }
});

test('auth responses are never cached', async ({ request }) => {
  const session = await registerAndLogin(request);
  const login = await request.post('/api/v1/auth/login', {
    data: { email: session.credentials.email, password: session.credentials.password },
  });
  expect(login.status()).toBe(200);
  expect(login.headers()['cache-control']).toBe('no-store');
  const sessions = await request.get('/api/v1/auth/sessions', { headers: session.headers });
  expect(sessions.headers()['cache-control']).toBe('no-store');
});
