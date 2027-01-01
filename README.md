# Recall

Spaced-repetition flashcards: a React app and a REST API for **Course → Topic → Card**. People make
courses, study the cards that are due, and see their progress. Pictures on cards, study without a
connection, sessions and two-step sign-in.

| Part | Made with |
|---|---|
| `Recall.Web` | React 19, TypeScript, Vite: the web app, for phone and computer |
| `Recall.Api` | ASP.NET Core (.NET 10), EF Core, JWT: the REST API, described with OpenAPI |
| Database | PostgreSQL 16 or 17 |

Project task: [Wiki](https://github.com/tomtuz/recall/wiki). What belongs to which lab: [Labs](#labs).

## Start

Needs the .NET 10 SDK, Node.js 22 or newer, and PostgreSQL on port 25432 ([Database](#database) has one
Docker command for it; on Windows the launcher starts it).

### Windows

```ps1
./index.ps1
```

It makes a signing key, starts PostgreSQL in Docker if none answers, and opens the API and the web app in
two terminal tabs. One part alone: `backend`, `frontend`. In this console with hot reload: `watch`.
Also `setup`, `stop`, `status`, `test` and `spec`; the first lines of the file explain each.

### Any system

```sh
dotnet run --project Recall.Api
```

and in a second terminal:

```sh
npm --prefix Recall.Web ci --ignore-scripts
npm --prefix Recall.Web run dev
```

Then open the web app at <http://localhost:25173> or the API's page at <http://localhost:25080/swagger>. The
first start creates the tables and the demo data. Web app guide: [`Recall.Web/README.md`](Recall.Web/README.md).

Started this way without a configured `Jwt:Secret`, the API makes a new key at every start. After a restart
you sign in again, and two-step sign-in is switched off for accounts that had it: set it up anew. To
keep one key, run in `Recall.Api`
`dotnet user-secrets set "Jwt:Secret" "$(openssl rand -base64 64 | tr -d '\n')"`.

Hot reload: `dotnet watch run` in `Recall.Api`. If the watcher crashes on a `Program.cs` edit with
`An item with the same key has already been added`, use `dotnet watch run --no-hot-reload`.

HTTPS with `Secure` refresh cookies (development certificate):
`dotnet run --project Recall.Api --launch-profile https` → <https://localhost:25443/swagger>.

### Two copies side by side

Each copy of this folder can have its own ports. Put a file `.env` into it; Git ignores the file:

```sh
RECALL_API_PORT=15080
RECALL_WEB_PORT=15173
RECALL_DB_PORT=15432
```

`index.ps1`, the web app and the tests read it, and variables of the same names in the environment win. Each
copy then has a database container of its own. Without the launcher, `dotnet run` needs the values said:
`--urls http://localhost:15080` and `ConnectionStrings__Default`; newman needs `--env-var baseUrl=http://localhost:15080`.
Cookies do not tell ports apart: use a second browser profile to be signed in to both.

## Database

```bash
docker run -d --name recall-pg -p 127.0.0.1:25432:5432 -e POSTGRES_USER=recall -e POSTGRES_PASSWORD=recall -e POSTGRES_DB=recall postgres:16-alpine
```

The port is published on loopback only. If `docker port recall-pg` shows
`0.0.0.0:25432`, the container is reachable from the network: recreate it with
`docker rm -f recall-pg` and the command above (the Development database is
disposable).

## Demo users

| Email | Password | Role |
|---|---|---|
| `admin@recall.local` | `Admin123!` | Administrator |
| `author@recall.local` | `Author123!` | Contributor |
| `learner@recall.local` | `Learner123!` | Contributor |

Seeded in Development only. Guests (no token) can read public courses.

## Test

The unit and database tests start small PostgreSQL clusters of their own from the
programs of an installed PostgreSQL 16 or 17 and delete them afterwards. They need
no running API and no Docker. Name the folder with `initdb` unless it is
`C:\Program Files\PostgreSQL\17\bin`:

```sh
RECALL_PG_BIN=/usr/lib/postgresql/16/bin dotnet test Recall.slnx
```

(PowerShell: `$env:RECALL_PG_BIN='...'` first.) Three browser tests are skipped there. They build the web
app and use it in Chromium; the [test guide](tests/api/README.md#browser-tests) has their command.

The web app's own checks:

```sh
npm --prefix Recall.Web run lint
npm --prefix Recall.Web test
npm --prefix Recall.Web run build
```

With the API running in Development:

```bash
npx --yes newman@6 run postman/Recall.postman_collection.json
python3 labs/lab1/smoke_test.py
python3 labs/lab1/defense_probe.py
```

Contract tests with Playwright's HTTP client ([guide](tests/api/README.md)):

```sh
npm --prefix tests/api ci
npm --prefix tests/api test
```

Format and style: `dotnet tool restore`, then `dotnet csharpier check Recall.Api Recall.Api.Tests`;
`npm --prefix tests/api run lint`.

## Limits

Every limit answers `429` with the standard error envelope and `Retry-After`.

| What | Default | Setting under `RateLimiting` |
|---|---|---|
| sign-up, sign-in, refresh, sign-out and the other sign-in requests, per IP | 30 per minute (300 in Development) | `AuthPermitLimit`, `AuthWindowSeconds` |
| all other requests, per IP | bursts of 300, then 10 per second | `ApiBurst`, `ApiPerSecond` |
| pictures, per IP | bursts of 1200, then 20 per second | `MediaBurst`, `MediaPerSecond` |
| expensive requests such as import and picture upload, per account | per minute, on the endpoint | `ImportPerMinute` and so on |
| wrong passwords or codes, per IP and account | 10 in 15 minutes | none |

`RateLimiting__Enabled=false dotnet run --project Recall.Api` turns the request limits off for a
local run (PowerShell: `$env:RateLimiting__Enabled='false'`). The counters live in the memory of one
process; several instances would need a shared store.

## Structure

One folder per resource, each with its entity, its contracts (requests and answers) and its controller.

| Folder in `Recall.Api` | Holds |
|---|---|
| `Courses`, `Topics`, `Cards` | the three levels and who may see or change them |
| `Study` | reviews (a light SM-2 scheduler), the queue, progress |
| `Library` | one answer with all courses, topics and cards of a person |
| `Pictures` | card pictures and who may open them |
| `Auth`, `Account` | sign-in, sessions, CSRF, two-step sign-in, profile |
| `Recovery` | one-time links with which a person sets a new password |
| `Faults` | fault reports of a web page, forwarded only to a configured receiver |
| `Common`, `Data`, `Swagger`, `Migrations` | shared rules, database, API description |

`Recall.Web` is the web app. Its pages are the React files in `design/projects/recall/src`, a copy of
the design's own project; `src` holds what makes them an app: sign-in, the API client, offline use.
At build time `tools/adapt.mjs` changes a few of the design's files for the app, and `left-out`
gives empty stand-ins for parts of the design that the app does not have.

`tests/api` holds the contract and browser tests, `postman` the same requests as a collection, `labs` what each
lab asked for, and `scripts` what `index.ps1` runs.

## Production

Outside Development the API starts only with safe settings. Environment variables:

| Variable | Meaning |
|---|---|
| `ConnectionStrings__Default` | PostgreSQL connection |
| `Jwt__Secret` | random Base64 key for tokens, e.g. `openssl rand -base64 64` |
| `Auth__TotpKey` | a second, different key: encrypts the two-step sign-in secrets |
| `Auth__CookieSecure=true` | the refresh cookie travels over HTTPS only |
| `Auth__SignUpOpen=true` | lets people register (closed by default) |
| `Proxy__TrustForwardedHeaders=true` | behind a reverse proxy: limits count per visitor |
| `Cors__AllowedOrigins__0` | address of a web page on another origin |
| `Faults__Receiver` | address of a program of yours that collects faults (next paragraph); empty: nothing is sent |

**What `Faults__Receiver` sends.** The page's own fault reports go there with a shortened network
address (the last number of IPv4 is 0, IPv6 keeps 48 bits) and the browser's name; the account number
and device details only when that person switched on sharing. After every answer of the server one
small UDP packet follows, for a watch over automated traffic: the shortened address, the status, the
kind of request (such as `cards` or `search`, never the address of a page or a search word), the
browser's name, whether `Accept` is there, `Sec-CH-UA-Platform`, `Sec-Fetch-Mode`, `Sec-Fetch-Dest`,
and whether somebody is signed in. The receiver is not part of this repository. If you set one, say so
in the page's privacy note (`Recall.Web/design/projects/recall/src/components/PrivacyNote.tsx`).

**Forgotten password.** Nothing is sent by e-mail. An administrator finds the person under People in the
settings, makes a link and passes it on; it works once, for 20 minutes. For an administrator's own account, run the API
with `--password-link` on the server: it asks for the address of the site and the e-mail, and prints a link.

**Updating.** The first start of a new version changes the tables of the database by itself, and there
is no way back: make a copy first (`pg_dump`). The step from the first version gives every course a new
share code, so codes handed out before stop working.

## API

OpenAPI: [`api-spec.json`](api-spec.json) / [`api-spec.yaml`](api-spec.yaml)

Every error, including routing failures (404, 405, 415), uses the envelope
`{"errors":[{"code","message"}]}`. Request bodies are JSON in UTF-8: a
`Content-Type` that names any other charset gets `415 UNSUPPORTED_MEDIA_TYPE`.

Regenerate (the path is relative to `Recall.Api/`, the working directory of `dotnet run`):
```sh
dotnet run --project Recall.Api --no-launch-profile -- --export-openapi ..
```

Postman tests: [`postman/`](postman/Recall.postman_collection.json).

### Changes since the first version

What a program that uses the API may notice:

- The server chooses a course's `code` (8 characters); one that is sent is ignored.
- An administrator can no longer rate cards of somebody else's course: `403`.
- Study fields such as `state` and `dueAt` are `null` for everybody but the course's owner, and the
  filters `state` and `due` answer `400` for them.
- The `visibility` filter takes `Public` and `Private` exactly as written.
- Length limits count the text as sent, with its spaces at both ends.
- An unknown property in a request body is an error: `400`.
- One import takes up to 500 cards (before: 200).
- A body that is too large answers `413` with the code `PAYLOAD_TOO_LARGE`.
- Every request has a budget and can answer `429` ([Limits](#limits)).

## Labs

- Lab 1, REST API: [`labs/lab1/`](labs/lab1/) has the requirements, a smoke test and a defense probe.
- Lab 2, JWT, refresh-token rotation, roles: [`labs/lab2/README.md`](labs/lab2/README.md) explains tokens,
  cookies, sessions, two-step sign-in, roles and threats.
- Lab 3, web app: [`Recall.Web`](Recall.Web/README.md). Pages for courses, topics and cards, study, progress,
  settings and the administrator, in layouts for phone and computer; it uses every level of the API.
