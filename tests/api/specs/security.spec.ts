import { createHmac } from 'node:crypto';
import { expect, registerAndLogin, test } from '../fixtures';

// RFC 6238 TOTP (HMAC-SHA1, 6 digits, 30 s) from a Base32 secret.
function totp(secret: string, offsetSteps = 0) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const ch of secret.replace(/=+$/, ''))
    bits += alphabet.indexOf(ch).toString(2).padStart(5, '0');
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 1000 / 30) + offsetSteps));
  const mac = createHmac('sha1', key).update(counter).digest();
  const o = mac[mac.length - 1] & 0x0f;
  return String((mac.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

test('csrf: cookie refresh needs a matching, session-bound X-CSRF-Token', async ({ request }) => {
  const session = await registerAndLogin(request);
  expect(session.csrfToken).toMatch(/^[\w-]+\.[\w-]+$/);

  const missing = await request.post('/api/v1/auth/refresh');
  expect(missing.status()).toBe(403);
  expect((await missing.json()).errors[0].code).toBe('CSRF_TOKEN_INVALID');
  const forged = await request.post('/api/v1/auth/refresh', {
    headers: { 'X-CSRF-Token': 'forged.c2ln' },
  });
  expect(forged.status()).toBe(403);

  // A rejected attempt has no side effects: the valid header still rotates.
  const ok = await request.post('/api/v1/auth/refresh', {
    headers: { 'X-CSRF-Token': session.csrfToken },
  });
  expect(ok.status()).toBe(200);
  const rotated = await ok.json();
  expect(rotated.csrfToken).not.toBe(session.csrfToken);

  // Logout through the cookie needs the header as well.
  expect((await request.post('/api/v1/auth/logout')).status()).toBe(403);
  expect(
    (
      await request.post('/api/v1/auth/logout', { headers: { 'X-CSRF-Token': rotated.csrfToken } })
    ).status(),
  ).toBe(204);
});

test('jwt: sid claim names the session listed by /auth/sessions', async ({ request }) => {
  const session = await registerAndLogin(request);
  const claims = JSON.parse(Buffer.from(session.accessToken.split('.')[1], 'base64url').toString());
  expect(claims.sub).toBe(String(session.user.id));
  expect(claims.role).toBe('Contributor');

  const sessions = await (
    await request.get('/api/v1/auth/sessions', { headers: session.headers })
  ).json();
  expect(sessions.length).toBe(2); // register + login
  const current = sessions.find((s: { current: boolean }) => s.current);
  expect(current.id).toBe(claims.sid);

  const other = sessions.find((s: { current: boolean }) => !s.current);
  expect(
    (
      await request.delete(`/api/v1/auth/sessions/${other.id}`, { headers: session.headers })
    ).status(),
  ).toBe(204);
  const after = await (
    await request.get('/api/v1/auth/sessions', { headers: session.headers })
  ).json();
  expect(after.find((s: { id: string }) => s.id === other.id).active).toBe(false);
});

test('totp: setup, enable, login needs the code, a code works once, disable', async ({
  request,
}) => {
  const session = await registerAndLogin(request);
  const { email, password } = session.credentials;
  const auth = { headers: session.headers };

  const setup = await (await request.post('/api/v1/auth/totp/setup', auth)).json();
  expect(setup.otpAuthUri).toContain(`secret=${setup.secret}`);
  expect(setup.qrCodeDataUri).toMatch(/^data:image\/png;base64,/);

  const wrong = await request.post('/api/v1/auth/totp/enable', {
    ...auth,
    data: { code: '000000' },
  });
  expect([400]).toContain(wrong.status());
  // Previous step: still inside the ±1 window, and leaves the current step free for login.
  const enable = await request.post('/api/v1/auth/totp/enable', {
    ...auth,
    data: { code: totp(setup.secret, -1) },
  });
  expect(enable.status()).toBe(200);
  expect((await enable.json()).enabled).toBe(true);

  const noCode = await request.post('/api/v1/auth/login', { data: { email, password } });
  expect(noCode.status()).toBe(401);
  expect((await noCode.json()).errors[0].code).toBe('TOTP_REQUIRED');

  const code = totp(setup.secret);
  expect(
    (
      await request.post('/api/v1/auth/login', { data: { email, password, totpCode: code } })
    ).status(),
  ).toBe(200);
  const replay = await request.post('/api/v1/auth/login', {
    data: { email, password, totpCode: code },
  });
  expect(replay.status()).toBe(401);
  expect((await replay.json()).errors[0].code).toBe('TOTP_INVALID');

  const disable = await request.post('/api/v1/auth/totp/disable', {
    ...auth,
    data: { code: totp(setup.secret, 1) },
  });
  expect(disable.status()).toBe(200);
  expect((await request.post('/api/v1/auth/login', { data: { email, password } })).status()).toBe(
    200,
  );
});
