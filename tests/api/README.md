# Recall API tests (Playwright)

End-to-end tests that call the real API over HTTP with Playwright's `request`
fixture. They start no browser; the three [browser tests](#browser-tests) are separate.

## Run

From the repository root:

```powershell
.\index.ps1 test
```

or manually:

```powershell
cd tests/api
npm ci
npm test
npm run show-report   # HTML report: tests/api/playwright-report/index.html
```

## Server lifecycle

- Prerequisites: Node.js/npm, the .NET 10 SDK and PostgreSQL on port 25432
  ([how to start it](https://github.com/tomtuz/recall/wiki/Running)).
- An API already running on port 25080 is reused. Otherwise Playwright starts one
  (`dotnet run --project ../../Recall.Api --urls http://localhost:25080`), waits
  for a database-backed response and stops it afterwards. In CI (`CI` set) it always
  starts its own.
- `RECALL_API_URL` names another address; a folder with its own ports in `.env` needs nothing.
- Use a local development database only: the API applies migrations and the
  Development seed at startup.

## Coverage

| Spec | Checks |
|---|---|
| `auth.spec.ts` | register/login, refresh-cookie rotation, token replay → 401 `REFRESH_TOKEN_REUSED`, 400/401 on bad input |
| `courses.spec.ts` | course CRUD, code drawn by the server; search, sorting, pagination metadata and next-page link |
| `hierarchy.spec.ts` | Course → Topic → Card nesting, card filtering, one topic, one card and the cards through their course (404 for a topic or card of another parent), `links`, `/courses/{id}/overview` aggregates, updates, parent-delete 409 |
| `errors.spec.ts` | private-course ownership (404 on reads and all 11 writes, 403 on writes to a public one), 401 unauthenticated mutation, 404 unknown resources, 400 validation |
| `integrity.spec.ts` | 5 concurrent reviews end in the same scheduler state as 5 sequential ones, topic position overflow → 409, text stored trimmed as validated, unknown filter/sort values → 400, import (500 cards) and password (128 chars) caps, `WWW-Authenticate` on 401 |
| `regressions.spec.ts` | logout revokes the token family, NUL input, text limits, malformed JSON, origin gate on auth routes, 404/405 envelope, charsets and `text/plain` → 415, state aliases → 400, `nosniff` on every response, `no-store` on auth |
| `progress.spec.ts` | review progress belongs to one person |
| `security.spec.ts` | session-bound CSRF token on cookie refresh, `sid` claim vs `/auth/sessions`, TOTP setup/enable/login/replay/disable |
| `ratelimit.spec.ts` | skipped unless `RECALL_AUTH_PERMIT_LIMIT` names the API's low `RateLimiting__AuthPermitLimit`; then register/login/refresh hit 429 `RATE_LIMITED` + `Retry-After` |

`npm run lint` (Biome, oxlint) and `npm run typecheck` check the code; `npm run fix` formats it.

## Browser tests

Three server tests use Chromium: registration and moving a card in the built web app, and a picture
in the browser's cache. `dotnet test` alone skips them. Once, from the root:

```sh
npm --prefix Recall.Web ci --ignore-scripts
npm --prefix tests/api ci --ignore-scripts
node tests/api/node_modules/@playwright/test/cli.js install --only-shell chromium
```

Then all server tests with these three (`RECALL_PG_BIN` names the folder with PostgreSQL's `initdb`):

```sh
npm --prefix tests/api run test:registration -- --all
```

`RECALL_PWA=on` builds the app with its service worker and also checks that a reload is served by it.

## Isolation

Each test registers its own user and deletes only the resources it created
(children before parents), even after a failure; a failed cleanup fails the
test. Seeded data is never modified. Test accounts remain, since the API has
no user-deletion endpoint. Traces are off, so no tokens or cookies are written
to the report.
