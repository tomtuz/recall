import { courseData, expect, registerAndLogin, test } from '../fixtures';

test("progress: review state is the owner's; others copy the course to study it", async ({
  request,
  resources,
}) => {
  const owner = resources.headers;
  const course = await resources.create(
    '/api/v1/courses',
    { ...courseData('Shared deck'), visibility: 'Public' },
    'courses',
  );
  const topic = await resources.create(
    `/api/v1/courses/${course.id}/topics`,
    { title: 'Basics', position: 1 },
    'topics',
  );
  const card = await resources.create(
    `/api/v1/topics/${topic.id}/cards`,
    { question: 'Q1?', answer: 'A1' },
    'cards',
  );
  await resources.create(
    `/api/v1/topics/${topic.id}/cards`,
    { question: 'Q2?', answer: 'A2' },
    'cards',
  );
  expect(
    (
      await request.post(`/api/v1/cards/${card.id}/review`, {
        headers: owner,
        data: { rating: 'good' },
      })
    ).status(),
  ).toBe(200);

  // The owner sees the progress; a guest and another user see content only.
  const own = await (await request.get(`/api/v1/cards/${card.id}`, { headers: owner })).json();
  expect(own.state).not.toBeNull();
  expect(own.dueAt).not.toBeNull();
  const guest = await (await request.get(`/api/v1/topics/${topic.id}/cards`)).json();
  expect(guest.data.map((c: Record<string, unknown>) => [c.state, c.dueAt, c.reps])).toEqual([
    [null, null, null],
    [null, null, null],
  ]);
  expect(
    (
      await request.get(`/api/v1/topics/${topic.id}/cards`, { params: { state: 'Review' } })
    ).status(),
  ).toBe(400);
  const overview = await (await request.get(`/api/v1/courses/${course.id}/overview`)).json();
  expect(overview).toMatchObject({ cardCount: 2, dueCount: null, stateBreakdown: null });

  const other = await registerAndLogin(request);
  const seen = await (
    await request.get(`/api/v1/cards/${card.id}`, { headers: other.headers })
  ).json();
  expect(seen.state).toBeNull();
  expect((await request.post(`/api/v1/courses/${course.id}/copy`)).status()).toBe(401);
  expect(
    (await request.post(`/api/v1/courses/${course.id}/copy`, { headers: owner })).status(),
  ).toBe(409);

  const copied = await request.post(`/api/v1/courses/${course.id}/copy`, {
    headers: other.headers,
  });
  expect(copied.status()).toBe(201);
  const copy = await copied.json();
  expect(copied.headers().location).toBe(`/api/v1/courses/${copy.id}`);
  expect(copy).toMatchObject({
    copiedFromId: course.id,
    visibility: 'Private',
    ownerId: other.user.id,
    title: course.title,
  });
  try {
    expect(
      (
        await request.post(`/api/v1/courses/${course.id}/copy`, { headers: other.headers })
      ).status(),
    ).toBe(409);
    const copyOverview = await (
      await request.get(`/api/v1/courses/${copy.id}/overview`, { headers: other.headers })
    ).json();
    // Progress is never copied: the reviewed card starts over as New.
    expect(copyOverview).toMatchObject({ topicCount: 1, cardCount: 2, stateBreakdown: { New: 2 } });
    expect((await request.get(`/api/v1/courses/${copy.id}`)).status()).toBe(404);
  } finally {
    const topics = await (
      await request.get(`/api/v1/courses/${copy.id}/topics`, { headers: other.headers })
    ).json();
    for (const t of topics.data) {
      const cards = await (
        await request.get(`/api/v1/topics/${t.id}/cards`, { headers: other.headers })
      ).json();
      for (const c of cards.data)
        await request.delete(`/api/v1/cards/${c.id}`, { headers: other.headers });
      await request.delete(`/api/v1/topics/${t.id}`, { headers: other.headers });
    }
    expect(
      (await request.delete(`/api/v1/courses/${copy.id}`, { headers: other.headers })).status(),
    ).toBe(204);
  }
});
