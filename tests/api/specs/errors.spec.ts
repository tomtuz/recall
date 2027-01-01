import type { APIResponse } from '@playwright/test';
import { courseData, expect, registerAndLogin, test } from '../fixtures';

test('ownership: a private course is 404 to another user for reads and writes alike', async ({
  request,
  resources,
  playwright,
  baseURL,
}) => {
  const course = await resources.create('/api/v1/courses', courseData(), 'courses');
  const topic = await resources.create(
    `/api/v1/courses/${course.id}/topics`,
    { title: 'Private topic' },
    'topics',
  );
  const card = await resources.create(
    `/api/v1/topics/${topic.id}/cards`,
    { question: 'Q', answer: 'A' },
    'cards',
  );
  const outsider = await playwright.request.newContext({ baseURL });
  try {
    const { headers } = await registerAndLogin(outsider);
    const path = `/api/v1/courses/${course.id}`;
    const attempts: [string, () => Promise<APIResponse>][] = [
      ['GET course', () => outsider.get(path, { headers })],
      ['PATCH course', () => outsider.patch(path, { headers, data: { title: 'Not allowed' } })],
      ['DELETE course', () => outsider.delete(path, { headers })],
      [
        'POST topic',
        () => outsider.post(`${path}/topics`, { headers, data: { title: 'Not allowed' } }),
      ],
      [
        'PATCH topic',
        () =>
          outsider.patch(`/api/v1/topics/${topic.id}`, { headers, data: { title: 'Not allowed' } }),
      ],
      ['DELETE topic', () => outsider.delete(`/api/v1/topics/${topic.id}`, { headers })],
      [
        'POST card',
        () =>
          outsider.post(`/api/v1/topics/${topic.id}/cards`, {
            headers,
            data: { question: 'Q', answer: 'A' },
          }),
      ],
      [
        'import cards',
        () =>
          outsider.post(`/api/v1/topics/${topic.id}/cards/import`, {
            headers,
            data: { cards: [{ question: 'Q', answer: 'A' }] },
          }),
      ],
      [
        'PATCH card',
        () =>
          outsider.patch(`/api/v1/cards/${card.id}`, { headers, data: { answer: 'Not allowed' } }),
      ],
      ['DELETE card', () => outsider.delete(`/api/v1/cards/${card.id}`, { headers })],
      [
        'review card',
        () =>
          outsider.post(`/api/v1/cards/${card.id}/review`, { headers, data: { rating: 'good' } }),
      ],
    ];
    for (const [name, attempt] of attempts) {
      const response = await attempt();
      expect(response.status(), name).toBe(404);
      expect((await response.json()).errors[0].code, name).toBe('NOT_FOUND');
    }
    expect((await request.get(path, { headers: resources.headers })).status()).toBe(200);
  } finally {
    await outsider.dispose();
  }
});

test('ownership: a public course is readable but writes by another user are 403', async ({
  request,
  resources,
  playwright,
  baseURL,
}) => {
  const course = await resources.create(
    '/api/v1/courses',
    { ...courseData(), visibility: 'Public' },
    'courses',
  );
  const outsider = await playwright.request.newContext({ baseURL });
  try {
    const { headers } = await registerAndLogin(outsider);
    const path = `/api/v1/courses/${course.id}`;
    expect((await outsider.get(path, { headers })).status()).toBe(200);
    const patch = await outsider.patch(path, { headers, data: { title: 'Not allowed' } });
    expect(patch.status()).toBe(403);
    expect((await patch.json()).errors[0].code).toBe('FORBIDDEN');
    expect((await outsider.delete(path, { headers })).status()).toBe(403);
    expect((await request.get(path, { headers: resources.headers })).status()).toBe(200);
  } finally {
    await outsider.dispose();
  }
});

test('status codes: unauthenticated mutation is 401 and unknown resources are 404', async ({
  request,
}) => {
  const unauthorized = await request.post('/api/v1/courses', { data: courseData() });
  expect(unauthorized.status()).toBe(401);
  expect((await unauthorized.json()).errors[0].code).toBe('UNAUTHORIZED');
  for (const path of [
    'courses/-1',
    'topics/-1',
    'cards/-1',
    'courses/-1/topics',
    'topics/-1/cards',
  ]) {
    await test.step(`GET ${path} returns 404`, async () => {
      const response = await request.get(`/api/v1/${path}`);
      expect(response.status()).toBe(404);
      expect((await response.json()).errors[0].code).toBe('NOT_FOUND');
    });
  }
});

test('validation: invalid course, topic and card bodies return 400', async ({
  request,
  resources,
}) => {
  const headers = resources.headers;
  const invalidCourse = await request.post('/api/v1/courses', { headers, data: { title: '' } });
  expect(invalidCourse.status()).toBe(400);
  expect((await invalidCourse.json()).errors[0].code).toBe('VALIDATION_ERROR');
  const course = await resources.create('/api/v1/courses', courseData(), 'courses');
  const topicsPath = `/api/v1/courses/${course.id}/topics`;
  const invalidTopic = await request.post(topicsPath, {
    headers,
    data: { title: 'Invalid', position: 0 },
  });
  expect(invalidTopic.status()).toBe(400);
  expect((await invalidTopic.json()).errors[0].code).toBe('VALIDATION_ERROR');
  const topic = await resources.create(topicsPath, { title: 'Valid topic' }, 'topics');
  const invalidCard = await request.post(`/api/v1/topics/${topic.id}/cards`, {
    headers,
    data: { question: 'Q', answer: 'A', difficulty: 6 },
  });
  expect(invalidCard.status()).toBe(400);
  expect((await invalidCard.json()).errors[0].code).toBe('VALIDATION_ERROR');
});
