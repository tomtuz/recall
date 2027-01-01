# Recall.Web

The React app of Recall: TypeScript (strict in `src/`; the design in `design/` is checked without `strict`), Vite, no state library. It talks to `Recall.Api` under `/api/v1`.

## Run

Needs Node.js 22 or newer and the API on port 25080 ([how to start it](https://github.com/tomtuz/recall/wiki/Running), also on other ports).

```sh
npm ci --ignore-scripts
npm run dev
```

Open <http://localhost:25173>. Vite passes `/api` on to the API, so both share one address.

| Command | What it does |
|---|---|
| `npm run typecheck`, `npm run lint` | TypeScript, Biome |
| `npm test` | unit tests of the app and of its pages (Vitest) |
| `npm run build` | type check and release build in `dist/` |

The API serves a release build by itself when it lies in its `wwwroot` folder. Then page and API have one
address, and the refresh cookie needs no cross-site rule.

## Three folders read as one

The pages were designed first, as an app with sample data. That design is kept as it is, and the
real app is put around it. Where a comment says "the studio", it means the workshop the design was
made in, a project of its own that is not part of this repository.

| Folder | Holds |
|---|---|
| `design/projects/recall/src/` | the pages, their parts and styles. Not edited here |
| `src/` | the app's own part: API client, controller, offline queue, start of the page |
| `left-out/` | empty stand-ins for what the design has only for reviewing |

A design file's `./media.ts` is looked for in `src/`, then `left-out/`, then in the design
(`tools/overlay.mjs`; `rootDirs` in `tsconfig.json` tells the compiler the same).

- `src/useRecallApp.ts` is the controller: it gives the pages their data and actions.
- Pictures and fonts are here in the size the page loads. `made/list.json` names them, and
  `tools/app/small.mjs` in the design puts them where a page asks for the original.
- `tools/adapt.mjs` holds the few texts the app says otherwise. Each must match exactly once.
- `src/accountData.ts` gives every account its own part of this browser's storage.
- `tools/ahead-file.mjs` moves the page's early script into a file, because the server allows no script
  inside the page.

## Kept in this browser only

The server has no field for the theme, a course's cover and card paper, and the history the statistics
are drawn from. They stay on the device, separate for each account.

## Work of others

Fonts, dictionaries, the spelling engine and the map have licences of their own. The texts lie beside the
files (`*-OFL.txt`, `LICENCES.txt`), and the build puts them into `/licences.txt`.
