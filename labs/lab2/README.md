# Recall — Lab 2: JWT authorization

Authentication and authorization are implemented in the API and covered by
`labs/lab1/smoke_test.py` (register, login, refresh rotation, replay
detection, family revocation, logout, ownership 403, admin override), the
Playwright specs `tests/api/specs/auth.spec.ts`, `security.spec.ts` (CSRF,
sessions, TOTP) and `regressions.spec.ts` (logout revocation, origin gate) and the Postman folder "10. Security (Lab 2: JWT, CSRF, TOTP)".
Line numbers below refer to `Recall.Api/` in this repository.

## Token structure

The access token is a JWT (`header.payload.signature`, Base64URL parts):

```json
{ "alg": "HS256", "typ": "JWT" }
{ "sub": "2", "role": "Contributor", "email": "author@recall.local",
  "sid": "5f0c…", "jti": "a81d…", "auth_time": 1791399100,
  "iss": "recall-api", "aud": "recall-api", "exp": 1791400000 }
```

| Claim | Meaning | Created at |
|---|---|---|
| `sub` | user id (ownership checks) | <!--@claim-sub-->`JwtTokenService.cs:19` |
| `role` | `Contributor` or `Administrator` (admin override) | <!--@claim-role-->`JwtTokenService.cs:20` |
| `email` | display only | <!--@claim-email-->`JwtTokenService.cs:21` |
| `sid` | session id = refresh-token family of this login; the token is accepted only while this session is live | <!--@claim-sid-->`JwtTokenService.cs:22` |
| `jti` | unique token id — changes on every rotation | <!--@claim-jti-->`JwtTokenService.cs:23` |
| `auth_time` | when the password (and 2FA code) were proven; kept across refreshes; 2FA setup needs < 10 min | <!--@claim-auth-time-->`JwtTokenService.cs:24` |
| `iss`, `aud`, `exp` | issuer, audience, 15-minute expiry | <!--@jwt-signing-->`JwtTokenService.cs:32-39`, lifetime <!--@access-lifetime-->`JwtTokenService.cs:10` |

The role stands in the token, so no request has to look it up; the server can trust it
because the token is signed. One indexed lookup per request remains: whether the session is
still live (see Revocation below).
The payload is only encoded, not encrypted: anyone can read it, so it holds
no secrets. Changing `role` in the payload breaks the signature → 401.

## Signing and validation

- **Signing:** HMAC-SHA256 with a symmetric key, <!--@jwt-signing-->`JwtTokenService.cs:32-39`
  (`SecurityAlgorithms.HmacSha256`).
- **Key:** 512-bit random secret, Base64, read from configuration `Jwt:Secret`
  (<!--@jwt-secret-->`AuthSetup.cs:29`). It comes from user secrets locally
  (`scripts/init.ps1` generates it) and from the `Jwt__Secret` environment
  variable in production; it is never committed.
- **Validation:** <!--@jwt-bearer-->`AuthSetup.cs:113-151` — signature, issuer, audience and
  lifetime are all checked (`ValidateIssuerSigningKey`, `ValidateLifetime`)
  with an explicit `ClockSkew` of 30 seconds (<!--@clock-skew-->`AuthSetup.cs:132`; the library
  default would be 5 minutes). `MapInboundClaims = false` keeps the raw
  `sub`/`role` names. `app.UseAuthentication()` runs it for every request
  (<!--@use-authentication-->`Program.cs:52`).
- **Revocation:** after the signature checks, `OnTokenValidated`
  (<!--@on-token-validated-->`AuthSetup.cs:137`) accepts the token only if its `sid` session still has a
  live refresh token (<!--@session-live-->`SessionGuard.cs:26`). Logout or `DELETE
  /auth/sessions/{id}` therefore ends the access token at once (401
  `invalid_token`), at the cost of one indexed lookup per request.
- **401 challenge:** every 401 carries `WWW-Authenticate: Bearer` (with
  `error="invalid_token"` when a bearer was sent but rejected), RFC 9110 /
  RFC 6750 (<!--@www-authenticate-->`AuthMiddleware.cs:24`).
- **How it could be broken:** a leaked secret lets an attacker forge tokens
  (keep it out of git, rotate it by changing the variable — all tokens become
  invalid); a weak secret could be brute-forced offline (512 random bits
  prevent that); `alg: none` or a changed algorithm is rejected because a
  signing key is required.

## Transport

| Token | Sent as | Why |
|---|---|---|
| Access (15 min) | `Authorization: Bearer <jwt>` header | not sent automatically by the browser → no CSRF; the web app keeps it in memory only |
| Refresh (7 days) | cookie `recall_refresh`, `HttpOnly`, `Secure` (HTTPS), `SameSite=Lax`, `Path=/api/v1/auth` (<!--@refresh-cookie-->`SessionCookies.cs:13-24`) | JavaScript cannot read it (XSS cannot steal it); sent only to the auth endpoints |
| CSRF | cookie `recall_csrf` (readable, `Path=/`) + the same value in the `X-CSRF-Token` header | proves the cookie request comes from our own page (see below) |

Browser requests (with an `Origin` header) never receive the refresh token in
JSON (<!--@register-no-token-json-->`AuthController.cs:345`); Postman gets it in the body for testing.
`Secure` is required outside Development (<!--@cookie-secure-required-->`AuthSetup.cs:40`).

**Show the flags live:** `dotnet run --project Recall.Api --launch-profile https`
(https://localhost:25443, dev certificate, `Auth__CookieSecure=true`), log in,
then DevTools → Application → Cookies, or:

```text
Set-Cookie: recall_refresh=<token>; expires=...; path=/api/v1/auth; secure; samesite=lax; httponly
```

Header vs cookie: a header needs JavaScript access to the token (XSS risk) but
is immune to CSRF; a cookie is hidden from JavaScript but sent automatically
(CSRF risk, mitigated by the CSRF token, `SameSite` and the narrow path).

## CSRF token (signed double submit)

CSRF = another site makes the victim's browser send a request that carries
our cookie automatically. The refresh cookie is such an ambient credential.

1. Login/register/refresh return `csrfToken` in JSON and set the same value
   as cookie `recall_csrf` (<!--@cookies-set-->`SessionCookies.cs:9-39`).
2. Token = `nonce.HMAC-SHA256(sessionId.nonce)` with a key derived from the
   JWT secret by HKDF (<!--@csrf-create-->`CsrfTokenService.cs:17-31`).
3. A refresh, or a logout without a bearer, that uses the **cookie** must send header
   `X-CSRF-Token`; the server checks header == cookie and the HMAC against the
   session (family) of the presented refresh token (<!--@csrf-validate-->`CsrfTokenService.cs:34-42`,
   <!--@refresh-csrf-->`AuthController.cs:179-180`, <!--@logout-csrf-->`307-312`). Failure → 403 `CSRF_TOKEN_INVALID`, checked
   before any side effect.
4. Why an attacker fails: a cross-site page cannot read our cookie or response,
   cannot set a custom header on a cross-site request without CORS approval,
   and cannot forge the HMAC. A token copied from another session fails too.
5. Clients that send the refresh token in the **body** (Postman, scripts) are
   not exposed to CSRF (no ambient credential), so the header is not required
   there.
6. Several tabs share one cookie: the web app reads the newest CSRF token before each refresh and
   lets only one tab refresh at a time (`Recall.Web/src/api.ts`).

Defense in depth: the Origin gate rejects auth POSTs from foreign origins
(<!--@origin-gate-->`AuthMiddleware.cs:39-97`) and the cookie is `SameSite=Lax`.

## Two-factor authentication (TOTP, bonus)

TOTP (RFC 6238) = HMAC-SHA1(secret, ⌊unix time / 30⌋), dynamically truncated to
6 digits. Phone and server share the secret and the clock, so both compute the
same code without talking to each other. Libraries: Otp.NET (codes), QRCoder
(QR image).

| Step | Endpoint | Line |
|---|---|---|
| Status | `GET /api/v1/auth/totp` | <!--@totp-status-->`TotpController.cs:12` |
| Setup: new Base32 secret (pending), `otpauth://` URI + QR PNG; needs a login from the last 10 minutes, else 401 `REAUTH_REQUIRED` | `POST /api/v1/auth/totp/setup` | <!--@totp-setup-->`TotpController.cs:33`, step-up <!--@totp-step-up-->`:43` |
| Enable: prove one code | `POST /api/v1/auth/totp/enable` `{ "code": "123456" }` | <!--@totp-enable-->`TotpController.cs:67` |
| Login: password first, then `totpCode`; missing → 401 `TOTP_REQUIRED`, wrong → 401 `TOTP_INVALID` | `POST /api/v1/auth/login` | <!--@login-totp-->`AuthController.cs:128`, <!--@totp-login-->`LoginTotp.cs:15-66` |
| Disable: needs a valid code | `POST /api/v1/auth/totp/disable` | <!--@totp-disable-->`TotpController.cs:112` |

- Clock drift: the previous and next 30 s step are also accepted
  (<!--@totp-window-->`TotpService.cs:36`).
- Replay: the last used step is stored (`TotpLastStep`); a code is accepted
  only for a newer step, claimed with a conditional `UPDATE` so two parallel
  logins cannot both use it (<!--@totp-step-claim-->`LoginTotp.cs:51-58`).
- Setup, enable and disable lock the user row and re-check the caller's
  session inside one transaction (<!--@totp-lock-account-->`TotpController.cs:174-182`), so a
  concurrent setup cannot swap the secret that enable is proving, and a
  revoked bearer cannot enroll 2FA.
- The second factor is checked only after the password matched, so the 2FA
  status of an account is not revealed to someone without the password.
- 2FA codes are throttled (at most 10 unsuccessful attempts / 15 min, each reserved before verification → 429, <!--@throttle-->`AttemptThrottle.cs:13`).
- The database holds the secret only encrypted (`TotpVault`): the key comes from
  `Auth:TotpKey`, must differ from `Jwt:Secret`, and the user id is part of what is
  authenticated, so a secret copied to another account does not open.

## Sessions

One login = one refresh-token family = one session. `GET /api/v1/auth/sessions`
lists them (start, rotations, expiry, active, `current` via the `sid` claim);
`DELETE /api/v1/auth/sessions/{id}` revokes one, e.g. "sign out that other
device" (<!--@sessions-list-->`SessionsController.cs:14`, <!--@sessions-revoke-->`62`). The revoke takes the same
user-row lock as refresh and logout, so a refresh racing it cannot leave a
live successor, and the revoked session's access tokens stop working.

## Refresh strategy

- Refresh token: 64 random bytes (<!--@refresh-random-->`JwtTokenService.cs:46`); the database stores only its
  SHA-256 hash (<!--@refresh-hash-->`JwtTokenService.cs:52`), so a database leak does not leak sessions.
- `POST /auth/refresh` (<!--@refresh-endpoint-->`AuthController.cs:149`): every refresh **rotates** — the old
  token is revoked and a new one issued in one transaction (<!--@refresh-rotation-->`AuthController.cs:222`).
- **Replay detection:** presenting an already-rotated token revokes the whole
  token family (one family per login) → 401 `REFRESH_TOKEN_REUSED`
  (<!--@refresh-reuse-->`AuthController.cs:194-202`). A stolen token is useless after the victim's next
  refresh, and its use logs everyone out of that login.
- Concurrent refresh, logout, session revoke and 2FA changes for a user are
  serialized with a row lock (`SELECT ... FOR UPDATE`, <!--@lock-user-->`SessionGuard.cs:61`,
  used at <!--@refresh-lock-->`AuthController.cs:192`).
- Result: the user stays signed in for up to 7 days without logging in again,
  while a leaked access token is valid for at most 15 minutes and only while
  its session is live.

## Register, login, logout

| Endpoint | Line | Notes |
|---|---|---|
| `POST /api/v1/auth/register` | <!--@register-endpoint-->`AuthController.cs:25` | new users are always `Contributor` (<!--@register-role-->`:57`) — the role cannot be chosen; password 8-128 characters; duplicate email → 409 |
| `POST /api/v1/auth/login` | <!--@login-endpoint-->`AuthController.cs:83` | PBKDF2-SHA256, 600 000 iterations, versioned `iterations.salt.key` hashes, constant-time compare (<!--@password-hasher-->`PasswordHasher.cs:12-66`); older hashes are upgraded at the next login (<!--@login-rehash-->`AuthController.cs:133`); wrong password → 401; at most 10 unsuccessful attempts per IP + account in 15 min, each reserved before the hash so a concurrent burst cannot overshoot → 429 (<!--@login-throttle-->`:104`) |
| `POST /api/v1/auth/refresh` | <!--@refresh-endpoint-->`AuthController.cs:149` | see above; cookie flow needs the CSRF header (<!--@refresh-csrf-->`:179-180`) |
| `POST /api/v1/auth/logout` | <!--@logout-endpoint-->`AuthController.cs:275` | revokes the presented token's family **and** the bearer's own `sid` session, deletes the cookies; works with a bearer only, or with a valid refresh cookie even after the access token expired |

## Roles and ownership

| Role | How | Can |
|---|---|---|
| Guest | no token | read public courses/topics/cards |
| Contributor | `role=Contributor` | + create courses; edit/delete **own** courses, topics, cards; review; dashboard |
| Administrator | `role=Administrator` | + edit/delete any course, see private courses |

The role alone cannot stop a contributor from editing someone else's data, so
every mutation also checks the owner: `course.IsEditableBy(User)`, else `Deny`
 (<!--@course-owner-patch-->`CoursesController.cs:159`, <!--@course-owner-delete-->`213`, <!--@topic-owner-create-->`TopicsController.cs:67`, and the topic/card equivalents):
403 on a public course, 404 on a private one. Reads go through `VisibleTo` (<!--@scope-courses-->`CourseAccess.cs:21`),
so another user's private course is 404 for every method and its existence is not revealed.
Helpers: `UserId()` / `IsAdmin()` read the claims (<!--@claim-helpers-->`ClaimsPrincipalExtensions.cs:9-13`).

## Status codes to demonstrate

| Case | Code |
|---|---|
| No token / bad signature / expired token / ended session on a protected endpoint | 401 + `WWW-Authenticate` |
| 2FA setup with a login older than 10 minutes | 401 `REAUTH_REQUIRED` |
| Too many failed logins or 2FA codes for one account | 429 `TOO_MANY_ATTEMPTS` + `Retry-After` |
| More than 30 auth requests per minute from one IP (300 in Development) | 429 `RATE_LIMITED` + `Retry-After` |
| Wrong password, reused or invalid refresh token | 401 |
| Missing / wrong / replayed TOTP code on login | 401 |
| Cookie refresh without or with a forged `X-CSRF-Token` | 403 |
| Editing another user's public course | 403 |
| Another user's private course (read or write) | 404 |
| Duplicate email on register | 409 |
| Successful logout | 204 |

`python labs/lab1/smoke_test.py` runs most of them; the Postman collection's
folders "9. Tokens" and "10. Security (Lab 2: JWT, CSRF, TOTP)" show them one by one (Visualize tab: the
decoded JWT, the session table and the TOTP QR code; the folder computes TOTP
codes itself with CryptoJS, so "Run folder" needs no phone).

## Threats and mitigations

| Threat | Mitigation | Where |
|---|---|---|
| SQL injection | EF Core LINQ queries are parameterized; the raw lock queries use `ExecuteSqlInterpolated` (parameters, not string concatenation) | <!--@lock-user-->`SessionGuard.cs:61`, <!--@review-lock-->`StudyController.cs:268` |
| Privilege escalation | role comes only from the signed token; registration cannot set it; ownership checks on every mutation | <!--@register-role-->`AuthController.cs:57`, <!--@course-owner-patch-->`CoursesController.cs:159` |
| Token forgery | HS256 signature + issuer/audience/lifetime validation, 30 s skew | <!--@jwt-bearer-->`AuthSetup.cs:113-151` |
| Token theft (XSS) | refresh token only in an `HttpOnly` cookie; short access lifetime; revocable session | <!--@refresh-cookie-->`SessionCookies.cs:13-24`, <!--@on-token-validated-->`AuthSetup.cs:137` |
| Refresh token replay | rotation + family revocation | <!--@refresh-reuse-->`AuthController.cs:194-202` |
| Logout / revoke races | one user-row lock for refresh, logout, revoke, 2FA | <!--@lock-user-->`SessionGuard.cs:61` |
| CSRF | access token in a header; cookie refresh/logout need the signed `X-CSRF-Token` (double submit, session-bound); `SameSite=Lax`; Origin gate | <!--@refresh-csrf-->`AuthController.cs:179-180`, <!--@csrf-token-->`CsrfTokenService.cs:27-42`, <!--@origin-gate-->`AuthMiddleware.cs:39-97` |
| Password database leak | salted PBKDF2, 600 000 iterations, rehash on login | <!--@password-hasher-->`PasswordHasher.cs:12-66` |
| Information leakage | generic JSON errors, no stack traces; malformed input → 400 | <!--@error-handler-->`ErrorEnvelopeMiddleware.cs:13-105` |
| Stolen password | optional TOTP second factor; each code accepted once | <!--@totp-login-->`LoginTotp.cs:15-66` |
| Brute-force login / TOTP guessing | at most 10 unsuccessful attempts per IP + account (or per user for 2FA) in 15 min, reserved atomically → 429; in memory, per API instance | <!--@throttle-->`AttemptThrottle.cs:13`, <!--@login-throttle-->`AuthController.cs:104` |

## Rubric mapping

| Criterion | Evidence |
|---|---|
| OAuth/JWT; endpoints only for signed-in users; role and id in the token | Bearer JWT with `sub` + `role`; protected endpoints return 401 without it |
| Refresh strategy; short access, longer refresh | 15 min access, 7 day rotating refresh |
| Register, login, logout; logout invalidates tokens | `/auth/*`; logout revokes the token family |
| ≥3 roles; authorization by role and id | Guest / Contributor / Administrator + ownership 403 |
| Two-factor authentication (bonus) | TOTP (RFC 6238): setup with QR code, enable, login with code, disable — see above |

## Production

The API runs as one process behind an HTTPS reverse proxy with PostgreSQL. It needs
`Jwt__Secret`, `Auth__TotpKey` (a second, different key), `ConnectionStrings__Default` and
`Auth__CookieSecure=true` as environment variables, and `Proxy__TrustForwardedHeaders=true` so that the limits
count per visitor and not per proxy.
