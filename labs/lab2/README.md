# Recall — Lab 2: JWT authorization

Authentication and authorization are implemented in the API and covered by
`labs/lab1/smoke_test.py` (register, login, refresh rotation, replay
detection, family revocation, logout, ownership 403, admin override).
Line numbers below refer to `Recall.Api/` in this repository.

## Token structure

The access token is a JWT (`header.payload.signature`, Base64URL parts):

```json
{ "alg": "HS256", "typ": "JWT" }
{ "sub": "2", "role": "Contributor", "email": "author@recall.local",
  "iss": "recall-api", "aud": "recall-api", "exp": 1791400000 }
```

| Claim | Meaning | Created at |
|---|---|---|
| `sub` | user id (ownership checks) | `Auth/JwtTokenService.cs:17` |
| `role` | `Contributor` or `Administrator` (admin override) | `Auth/JwtTokenService.cs:18` |
| `email` | display only | `Auth/JwtTokenService.cs:19` |
| `iss`, `aud`, `exp` | issuer, audience, 15-minute expiry | `Auth/JwtTokenService.cs:23-29`, lifetime `Auth/JwtTokenService.cs:10` |

Putting the role in the token lets every request be authorized without a
database lookup; the server can trust it because the token is signed.
The payload is only encoded, not encrypted: anyone can read it, so it holds
no secrets. Changing `role` in the payload breaks the signature → 401.

## Signing and validation

- **Signing:** HMAC-SHA256 with a symmetric key, `Auth/JwtTokenService.cs:21-30`
  (`SecurityAlgorithms.HmacSha256`).
- **Key:** 512-bit random secret, Base64, read from configuration `Jwt:Secret`
  (`Auth/AuthSetup.cs:28`). It comes from user secrets locally
  (`scripts/init.ps1` generates it) and from the `Jwt__Secret` environment
  variable in production; it is never committed.
- **Validation:** `Auth/AuthSetup.cs:66-85` — signature, issuer, audience and
  lifetime are all checked (`ValidateIssuerSigningKey`, `ValidateLifetime`);
  `MapInboundClaims = false` keeps the raw `sub`/`role` names.
  `app.UseAuthentication()` runs it for every request (`Program.cs:28`).
- **How it could be broken:** a leaked secret lets an attacker forge tokens
  (keep it out of git, rotate it by changing the variable — all tokens become
  invalid); a weak secret could be brute-forced offline (512 random bits
  prevent that); `alg: none` or a changed algorithm is rejected because a
  signing key is required.

## Transport

| Token | Sent as | Why |
|---|---|---|
| Access (15 min) | `Authorization: Bearer <jwt>` header | not sent automatically by the browser → no CSRF; the SPA keeps it in memory only |
| Refresh (7 days) | cookie `recall_refresh`, `HttpOnly`, `Secure` (HTTPS), `SameSite=Lax`, `Path=/api/v1/auth` (`Auth/AuthController.cs:266-278`) | JavaScript cannot read it (XSS cannot steal it); sent only to the auth endpoints |

Browser requests (with an `Origin` header) never receive the refresh token in
JSON (`Auth/AuthController.cs:259`, refresh `:180-184`); Postman gets it in the body for testing.
`Secure` is required outside Development (`Auth/AuthSetup.cs:38-40`).

**Show the flags live:** `dotnet run --project Recall.Api --launch-profile https`
(https://localhost:15443, dev certificate, `Auth__CookieSecure=true`), log in,
then DevTools → Application → Cookies, or:

```text
Set-Cookie: recall_refresh=<token>; expires=...; path=/api/v1/auth; secure; samesite=lax; httponly
```

Header vs cookie: a header needs JavaScript access to the token (XSS risk) but
is immune to CSRF; a cookie is hidden from JavaScript but sent automatically
(CSRF risk, mitigated by `SameSite` and the narrow path).

## Refresh strategy

- Refresh token: 64 random bytes (`Auth/JwtTokenService.cs:35`); the database stores only its
  SHA-256 hash (`Auth/JwtTokenService.cs:41`), so a database leak does not leak sessions.
- `POST /auth/refresh` (`Auth/AuthController.cs:118`): every refresh **rotates** — the old
  token is revoked and a new one issued in one transaction (`Auth/AuthController.cs:139`, `:155-177`).
- **Replay detection:** presenting an already-rotated token revokes the whole
  token family (one family per login) → 401 `REFRESH_TOKEN_REUSED`
  (`Auth/AuthController.cs:142-148`, `:167-172`). A stolen token is useless after the victim's next
  refresh, and its use logs everyone out of that login.
- Concurrent refresh/logout calls for a user are serialized with a row lock
  (`SELECT ... FOR UPDATE`, `Auth/AuthController.cs:280-286`).
- Result: the user stays signed in for up to 7 days without logging in again,
  while a leaked access token is valid for at most 15 minutes.

## Register, login, logout

| Endpoint | Line | Notes |
|---|---|---|
| `POST /api/v1/auth/register` | `Auth/AuthController.cs:29` | new users are always `Contributor` (`:60`) — the role cannot be chosen; duplicate email → 409 |
| `POST /api/v1/auth/login` | `Auth/AuthController.cs:83` | PBKDF2-SHA256 password hash, 100 000 iterations, constant-time compare (`Auth/PasswordHasher.cs:11-48`); wrong password → 401 |
| `POST /api/v1/auth/refresh` | `Auth/AuthController.cs:118` | see above |
| `POST /api/v1/auth/logout` | `Auth/AuthController.cs:190` | revokes the refresh token's whole family and deletes the cookie; works with a valid refresh cookie even after the access token expired |

## Roles and ownership

| Role | How | Can |
|---|---|---|
| Guest | no token | read public courses/topics/cards |
| Contributor | `role=Contributor` | + create courses; edit/delete **own** courses, topics, cards; review; dashboard |
| Administrator | `role=Administrator` | + edit/delete any course, see private courses |

The role alone cannot stop a contributor from editing someone else's data, so
every mutation also checks the owner: `course.IsEditableBy(User)` (owner or admin,
`Courses/CourseAccess.cs:28-29`) → otherwise `Deny` (`Common/ApiControllerBase.cs:39-42`;
used in `Courses/CoursesController.cs:143-144`, `:183-184`, and the topic/card equivalents):
403 on a public course, 404 on a private one. Reads go through `VisibleTo` (`Courses/CourseAccess.cs:10-21`),
so another user's private course is 404 for every method and its existence is not revealed.
Helpers: `UserId()` / `IsAdmin()` read the claims (`Common/ClaimsPrincipalExtensions.cs:8-12`).

## Status codes to demonstrate

| Case | Code |
|---|---|
| No token / bad signature / expired token on a protected endpoint | 401 |
| Wrong password, reused or invalid refresh token | 401 |
| Editing another user's public course | 403 |
| Another user's private course (read or write) | 404 |
| Duplicate email on register | 409 |
| Successful logout | 204 |
| Too many register/login/refresh/logout requests from one IP | 429 + `Retry-After` |

`python labs/lab1/smoke_test.py` runs all of them; the Postman collection's
Auth folder shows them one by one.

## Threats and mitigations

| Threat | Mitigation | Where |
|---|---|---|
| SQL injection | EF Core LINQ queries are parameterized; the one raw query uses `FromSqlInterpolated` (parameters, not string concatenation) | `Auth/AuthController.cs:282` |
| Privilege escalation | role comes only from the signed token; registration cannot set it; ownership checks on every mutation | `Auth/AuthController.cs:60`, `Courses/CoursesController.cs:143` |
| Token forgery | HS256 signature + issuer/audience/lifetime validation | `Auth/AuthSetup.cs:66-85` |
| Token theft (XSS) | refresh token only in an `HttpOnly` cookie; short access lifetime | `Auth/AuthController.cs:266-278` |
| Refresh token replay | rotation + family revocation | `Auth/AuthController.cs:142-148`, `:167-172` |
| CSRF | access token in a header; refresh cookie `SameSite=Lax`, path `/api/v1/auth` | `Auth/AuthController.cs:274` |
| Password database leak | salted PBKDF2, 100 000 iterations | `Auth/PasswordHasher.cs:11-48` |
| Information leakage | generic JSON errors, no stack traces; malformed input → 400 | `Common/ErrorEnvelopeMiddleware.cs:14-67` |
| Brute-force login | register, login, refresh and logout share a fixed 60 s window per client IP: 30 requests (300 in Development) → 429 with `Retry-After`; counters are in memory, per API instance | `Auth/AuthRateLimiter.cs:20-58`, `Auth/AuthController.cs:16` |

## Rubric mapping

| Criterion | Evidence |
|---|---|
| OAuth/JWT; endpoints only for signed-in users; role and id in the token | Bearer JWT with `sub` + `role`; protected endpoints return 401 without it |
| Refresh strategy; short access, longer refresh | 15 min access, 7 day rotating refresh |
| Register, login, logout; logout invalidates tokens | `/auth/*`; logout revokes the token family |
| ≥3 roles; authorization by role and id | Guest / Contributor / Administrator + ownership 403 |
| Two-factor authentication (bonus) | not implemented |

## Deployment

Cloud hosting is planned, not deployed yet: Azure for Students (Azure Container
App with the SPA and API on one HTTPS origin + Azure Database for PostgreSQL
Flexible Server). Production sets `Jwt__Secret`, `ConnectionStrings__Default`
and `Auth__CookieSecure=true` as environment variables.
