# Recall

Spaced-repetition flashcards: REST API for **Course → Topic → Card**
(ASP.NET Core .NET 10, EF Core, PostgreSQL, JWT).

Project task: [Wiki](https://github.com/tomtuz/recall/wiki).

## Start

Requires the .NET 10 SDK and PostgreSQL.

```sh
cd Recall.Api
dotnet watch run
```

Open <http://localhost:15080/swagger>. The first start creates the tables and the demo data.

If the .NET 10 watcher crashes on a `Program.cs` edit with
`An item with the same key has already been added`, run
`dotnet watch run --no-hot-reload` (restart-on-change without the Roslyn delta)
or `dotnet run --project Recall.Api`. The API itself is unaffected.

HTTPS with `Secure` refresh cookies (development certificate):
`dotnet run --project Recall.Api --launch-profile https` → <https://localhost:15443/swagger>.

## Windows

```ps1
./index.ps1 -|watch|stop|status|test|spec
```

- Uses Docker
- Keeps a fixed signing key in user secrets

## Database

```bash
docker run -d --name recall-pg -p 127.0.0.1:15432:5432 -e POSTGRES_USER=recall -e POSTGRES_PASSWORD=recall -e POSTGRES_DB=recall postgres:16-alpine
```

A container created before this change with `-p 15432:5432` publishes the port on
every interface; recreate it when convenient (the Development database is
disposable).

## Demo users

| Email | Password | Role |
|---|---|---|
| `admin@recall.local` | `Admin123!` | Administrator |
| `author@recall.local` | `Author123!` | Contributor |
| `learner@recall.local` | `Learner123!` | Contributor |

Seeded in Development only. Guests (no token) can read public courses.
Development signs tokens with a new random key on each start, so log in again after a restart.

## Test

With the API running:

```bash
npx --yes newman@6 run postman/Recall.postman_collection.json
```

More:
```sh
# (unit)
dotnet test Recall.slnx --artifacts-path .artifacts
npm --prefix tests/api ci

# (Playwright)
npm --prefix tests/api test
python3 labs/lab1/smoke_test.py
python3 labs/lab1/defense_probe.py
```

## Rate limiting

`POST /auth/register`, `/auth/login`, `/auth/refresh` and `/auth/logout` are
limited per client IP with a fixed 60-second window. The defaults are 30
requests/minute outside Development and 300 requests/minute in Development so
the test suites can run normally.

```powershell
# disable for a local test run
$env:RateLimiting__Enabled='false'; dotnet run --project Recall.Api

# or change the window/limit
$env:RateLimiting__AuthPermitLimit='10'
$env:RateLimiting__AuthWindowSeconds='60'
```

Rejected requests get `429` with the standard error envelope and `Retry-After`.
Behind a reverse proxy, configure forwarded headers so the limiter partitions by
the real client IP rather than by the proxy. The limiter is in-memory per
process; a multi-instance deployment would need a distributed store.

## API

OpenAPI: [`api-spec.json`](api-spec.json) / [`api-spec.yaml`](api-spec.yaml)

Regenerate: 
```sh
dotnet run --project Recall.Api --no-launch-profile -- --export-openapi .
```

Postman tests: [`postman/`](postman/Recall.postman_collection.json).

## Labs

- Lab 1 (REST API): `labs/lab1/` — smoke test and defense probe.
- Lab 2 (JWT, refresh-token rotation, roles): [`labs/lab2/README.md`](labs/lab2/README.md) —
  tokens, cookies, roles and threats.
- Cloud deployment: planned (Azure for Students), not deployed yet.
