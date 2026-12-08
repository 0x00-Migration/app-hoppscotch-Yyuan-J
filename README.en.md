# Hoppscotch for Dopame OS

[中文](README.md) | English

> Status: migration finished, waiting for the organizers' review. 2026-12-09, code commit be7f820: it packages with acdev 1.2.3-ces.7 (`acdev check`, `acdev build`), and the 15 end-to-end tests run twice in a row in the real runtime, 15 passed and 0 failed both times (see "End-to-end tests").

[Hoppscotch](https://github.com/hoppscotch/hoppscotch) (an open-source Postman) as a Dopame app: send HTTP and GraphQL requests, keep them in collections, use environment variables, make team workspaces, run mock servers, read the history. Sign-in, database and backend are inside the app, and the data stays on this computer: no network, no PostgreSQL, no Docker, no other service to install.

## Upstream

| Item | Value |
|---|---|
| Project | Hoppscotch (API client), the self-host web app `hoppscotch-selfhost-web` and the backend `hoppscotch-backend` |
| Version | tag `2026.11.1`, commit [`f690151`](https://github.com/hoppscotch/hoppscotch/commit/f690151) |
| Submodule | `upstream/` points at that commit, unchanged; every change is in `patches/` (0001 to 0007) |
| License | MIT (see `LICENSE`, credited to Hoppscotch) |

## Install and use

```sh
git clone --recursive https://github.com/0x00-Migration/app-hoppscotch-Yyuan-J.git
cd app-hoppscotch-Yyuan-J
acdev build          # makes .acde/, no network needed
acdev install        # installs it in Dopame OS
```

Open the app, click "Login" at the top right, then "Continue on this computer". On the very first start the backend sets up the database and restarts once; the page waits until it is ready, a few seconds. The page, the backend and the database migrations are already built into `web/`, `backend/` and `migrations/`, so `acdev build` needs neither Node.js nor pnpm.

How it is used:

- "Collections" on the left: make collections and save requests; type the address in the middle and press "Send"; read the response on the right.
- The workspace menu at the top left makes teams; a team has its own collections and environments.
- "工具箱 Toolbox" at the bottom right holds the four features this app adds (see "New features").
- The system agent in Dopame can use the app too, through 14 actions (see "Agent actions").

## The five core functions and how to check them

1. **Sign in on this computer; every window shares the sign-in**
   - "Login" then "Continue on this computer". The account is `you@dopame.local`: no e-mail, no OAuth. The sign-in cookies are shared by all windows of the app.
   - Check: open another Hoppscotch window; it is signed in without asking.
2. **A collection and a saved request reach the other window without a refresh**
   - Window A: "New", collection `Shop API`, save a request in it.
   - Check: window B shows the collection and the request at once (GraphQL subscriptions over a WebSocket).
3. **A team workspace keeps its own collections**
   - Workspace menu at the top left, "Create new workspace", `Backend team`, make the collection `Team API` in it.
   - Check: it is not in the personal workspace; back in the team it is there again.
4. **A mock server answers with a saved example and logs each call**
   - Save a response example (200, JSON) on a request of a collection, make a mock server for the collection, and take its address `http://acde.local/backend/mock/<id>`.
   - Check: send that address plus a path from the request bar: `200 OK` and the example's body come back, and the mock server's log has the call.
5. **History and environment variables stay after signing out and in**
   - Send a request, make an environment `Staging` (variable `baseUrl`), sign out, then "Continue on this computer" again.
   - Check: "History" has the request, "Environments" has `Staging` with its variable.

## New features (four)

All four are in the "工具箱 Toolbox" panel at the bottom right. The labels are Chinese and English side by side, so they read the same in any window language. Each has a UI and its own end-to-end test (`e2e/features.e2e.ts`).

Why these: they fill gaps that matter most on Dopame, which is local, offline, and has no address bar. A test endpoint needed the internet (echo.hoppscotch.io), a backup needed the browser's downloads, and there was no repeat sending or scheduled checking. All four use only this app's backend and `acde:fs`, are safe to build in a day, and leave upstream's UI code alone (so no merge conflicts when upstream is upgraded).

1. **Local echo (本地回显)**: the backend serves `http://acde.local/backend/dopame/echo`, which answers with the method, path, query, headers and body it received. `?status=404` makes it answer with that status, `?delay=500` makes it wait. It works offline. `method`, `path` and `url` in the answer are what the caller really used (for example `GET /backend/dopame/echo?status=404`). The panel has a method choice (GET by default), a status and delay choice, "Copy URL", "Use in request bar" (types the address into Hoppscotch's own URL bar) and "Try it".
   - Check: Toolbox, "Echo", choose status 404, "Use in request bar", close the panel, press "Send": the response shows `404 • Not Found`.
2. **Export / Import all collections (导出导入)**: "Export all collections" writes every collection (sub-collections and requests included) to `hoppscotch-collections-<date>.json` in the Downloads folder (through `acde:fs`; the config declares the `fs` capability with `downloads`). "Import the selected file" or "Choose another file…" reads one back. For backups and moving to another computer.
   - Check: make a few collections, export (the panel says "Exported N collections"), delete them, import: collections and requests are back.
3. **Repeat runner (重复运行)**: sends one request N times (1 to 200, 0 to 5000 ms apart) and shows how many finished, how many succeeded and failed, the minimum, average, maximum and P95 time, and how many of each status code. A saved request can be loaded into it. A simple stability or load test.
   - Check: URL = the local echo, times 6, "Run": `Done: 6/6`, `OK: 6`, `200×6`; with `?status=503` every run fails.
4. **Monitors (定时监控)**: every N seconds (at least 5) the backend itself sends a request and records whether it is up, the status, the time and the uptime. It goes on when the panel is closed, is kept in `monitors.json` in the app's data folder, and continues after the app restarts. "Check now" and "Delete" are on each monitor.
   - Check: add a monitor on the local echo with 5 seconds; without clicking anything the count after the uptime keeps growing; a monitor on `?status=500` shows `DOWN`.

## Screenshots

The main screen after sign-in, collections and requests, and a response, at 1280x800 and 800x600; below, the four Toolbox features (one image each at 1280x800 and 800x600). All were taken in the local runtime of `acdev test`.

![Main screen after sign-in](docs/screenshots/main-signed-in-1280x800.png)

![Collections and requests](docs/screenshots/main-collections-1280x800.png)

![Sending a request and reading the response](docs/screenshots/main-request-response-1280x800.png)

![The small 800x600 window](docs/screenshots/main-request-response-800x600.png)

| Toolbox | 1280x800 | 800x600 |
|---|---|---|
| Local echo | ![Local echo](docs/screenshots/toolbox-echo-filled-1280x800-v3.png) | ![Local echo 800x600](docs/screenshots/toolbox-echo-filled-800x600-v3.png) |
| Export and import | ![Export and import](docs/screenshots/toolbox-export-filled-1280x800-v2.png) | ![Export and import 800x600](docs/screenshots/toolbox-export-filled-800x600-v2.png) |
| Repeat runner | ![Repeat runner](docs/screenshots/toolbox-runner-filled-1280x800-v2.png) | ![Repeat runner 800x600](docs/screenshots/toolbox-runner-filled-800x600-v2.png) |
| Monitors | ![Monitors](docs/screenshots/toolbox-monitors-filled-1280x800-v2.png) | ![Monitors 800x600](docs/screenshots/toolbox-monitors-filled-800x600-v2.png) |

## Agent actions

`acde.config.jsonc` declares 14 actions, which the page answers through `acde:actions` (`src/page/actions.js`). Each does what the same thing does in the window, through the backend interfaces the window itself uses, so the open window shows the result at once without a reload. When nobody has signed in yet, an action signs in as the local account itself. `team` is the name or id of a team workspace; without it the action works in the personal workspace.

| action | What it does | Read only | Changes or deletes data | Parameters |
|---|---|---|---|---|
| `send_request` | Sends an HTTP request (through the app's relay, so CORS does not apply) and returns status, headers, body (JSON is also parsed as `json`) and duration; the request is put in the history | no | No | `url` (required), `method`, `headers`, `body` (text or object), `contentType`, `saveToHistory` |
| `create_collection` | Creates a collection, optionally inside another | no | No | `name` (required), `parent` (name, path `Shop/Orders` or id), `team` |
| `save_request` | Saves a request in a collection | no | No | `collection`, `name`, `url` (required), `method`, `headers`, `body`, `contentType`, `team` |
| `list_collections` | The tree of collections, each with its requests (name, method, URL, headers, body), and the counts | yes | No | `team` |
| `create_environment` | Creates an environment with variables | no | No | `name`, `variables` (an object `{name: value}` or `[{key, value, secret}]`), `team` |
| `list_environments` | Lists the environments and their variables | yes | No | `team` |
| `list_workspaces` | The personal workspace and the teams, and which one the window shows | yes | No | none |
| `create_team` | Creates a team workspace | no | No | `name` |
| `switch_workspace` | Makes the window show a workspace (clicks the workspace menu) | no | No | `name` (`personal` or a team's name) |
| `create_mock_server` | Creates a mock server for a collection and returns its address | no | No | `name`, `collection` (required), `delayInMs`, `isPublic`, `team` |
| `read_history` | The latest requests: method, URL, status, duration, time, newest first | yes | No | `limit` (1 to 100, default 20) |
| `delete_collection` | Deletes a collection with its sub-collections, saved requests and their mock servers. **It cannot be undone** | no | **Yes** | `collection` (required; name, path `Shop/Orders` or id), `team` |
| `delete_environment` | Deletes an environment and its variables. **It cannot be undone** | no | **Yes** | `environment` (required; name or id), `team` |
| `open_new_window` | Opens a second window of the app (the same as the Toolbox's "New window" button) | no | No | none |

`delete_collection` and `delete_environment` delete data and carry `"destructive": true` in `acde.config.jsonc`: Dopame stops at a system confirm dialog and runs them only after the user confirms (FAQ Q22). The other 12 actions do not change or delete existing data: the create actions only add (`save_request` with the same name saves another copy, nothing is overwritten), `send_request` only adds a history entry, and `switch_workspace` only changes which workspace the window shows, so they run directly. A name that does not match gives `invalid_args` with the list of choices, like every other action, so nothing else is deleted by mistake.

A name that does not exist is answered with `invalid_args`, listing what exists (for example `no collection Nope: must be one of ...`). Buttons, inputs, menu items and tabs in the UI have names, so the agent can also click through the UI.

### How to test each action (for the system agent's review)

Call them in this order on a freshly installed app. You do not have to click "Login" first: an action signs in as the local account itself. The end-to-end test `e2e/readme-actions.e2e.ts` calls the steps of this table in order and checks every result. `ECHO` is `http://acde.local/backend/dopame/echo` (the app's own local echo, works offline).

| Step | action | Core function | Test data | Expected result |
|---|---|---|---|---|
| 1 | `list_workspaces` | 3. team workspace | `{}` | `workspaces` is `[{"name":"personal","type":"personal"}]` |
| 2 | `send_request` | 5. history; new feature: local echo | `{"method":"POST","url":"ECHO/orders?status=201","headers":{"x-agent":"dopame"},"body":{"item":"tea","qty":2}}` | `status` is `201`; `json.method` is `POST`, `json.path` is `/backend/dopame/echo/orders`, `json.headers["x-agent"]` is `dopame`, `json.json` is `{"item":"tea","qty":2}` |
| 3 | `read_history` | 5. history is kept | `{"limit":10}` | `history` has 1 entry: `POST`, status `201`, the URL of step 2 |
| 4 | `create_collection` | 2. create a collection | `{"name":"Shop API"}` | `collection.title` is `Shop API`; it appears in the "Collections" list of the window without a reload |
| 5 | `save_request` | 2. save a request | `{"collection":"Shop API","name":"Create order","method":"POST","url":"ECHO/orders","body":{"item":"tea"}}` | `request` has `name` `Create order`, `collection` `Shop API`, `method` `POST` |
| 6 | `list_collections` | 2. collection and request are there | `{}` | `workspace` is `personal`, `collectionCount` is `1`, `requestCount` is `1`; `Shop API` holds the request `Create order` (`POST`, the URL of step 5) |
| 7 | `create_environment` | 5. environment variables | `{"name":"Staging","variables":{"baseUrl":"https://staging.example.com"}}` | the names in `environment.variables` are `["baseUrl"]` |
| 8 | `list_environments` | 5. environment is kept | `{}` | the names in `environments` are `["Staging"]` |
| 9 | `create_mock_server` | 4. mock server | `{"name":"Shop mock","collection":"Shop API"}` | `mockServer.url` looks like `http://acde.local/backend/mock/<id>`, `mockServer.collection` is `Shop API` |
| 10 | `send_request` | 4. call the mock | `{"url":"<mockServer.url of step 9>/ping","saveToHistory":false}` | `status` is `200` or `404`; the call goes into the mock server's log and not into the history |
| 11 | `create_team` | 3. team workspace | `{"name":"Backend team"}` | `team.name` is `Backend team` |
| 12 | `list_workspaces` | 3. team workspace | `{}` | the names in `workspaces` are `["personal","Backend team"]`; the second has `type` `team` and `role` `OWNER` |
| 13 | `create_collection` | 3. the team has its own collections | `{"name":"Team API","team":"Backend team"}` | `collection.title` is `Team API` |
| 14 | `list_collections` | 3. personal and team are separate | `{"team":"Backend team"}`; then `{}` | team: `workspace` is `Backend team`, `collectionCount` is `1`; personal: `collectionCount` is still `1` (only `Shop API`) |
| 15 | `switch_workspace` | 3. switch to the team | `{"name":"Backend team"}` | `current` is `Backend team`; the workspace button of the window reads `Backend team` and the collections show `Team API` |
| 16 | `switch_workspace` | 3. switch back | `{"name":"personal"}` | `current` is the personal workspace ("Personal Workspace" in the UI); `Team API` is no longer shown |
| 17 | `switch_workspace` | errors | `{"name":"Nowhere"}` | error `invalid_args` saying `must be one of personal, Backend team` |
| 18 | `delete_environment` (deletes data) | 5. environment variables | `{"environment":"Staging"}`; first try `{"environment":"Nope"}` | `Nope` gives `invalid_args` with `must be one of Staging`; for `Staging`, `deleted.environment` is `Staging`; then `list_environments` returns `environments` as `[]` |
| 19 | `delete_collection` (deletes data) | 2. collections and requests | `{"collection":"Shop API"}` | `deleted.collection` is `Shop API` and `deleted.requests` is `1`; `list_collections` gives `collectionCount` `0`; `Shop API` disappears from the window's Collections without a reload |
| 20 | `open_new_window` | two windows (core functions 1, 2) | `{}` | opens a second window in Dopame; the single-app session of `acdev test` cannot, and answers with an error that says why (`apps.open is not supported in this session`), not "forbidden" |

Core function 1 (local sign-in) and the "sign out and sign in again" part of 5 have no action; do them in the UI. `e2e/app.e2e.ts` covers them.

### The system agent can operate the UI

The agent works through the roles and names in the page's semantic tree, never by pixel position (names below are for the English interface; the interface follows the system language):

- Sign in: **Login** (top right) is a button, and after it opens, **Continue on this computer**. Patch 0005 fixed the button names: the link buttons of `@hoppscotch/ui` used to have a hard-coded `aria-label="button"`, and now take their name from their text.
- Control names: many icon buttons of the main screen had only a tooltip and no name. `src/page/a11y.js` writes the tooltip text as their `aria-label` (every button, link or field that has a tooltip but no name); named controls are left alone and the page looks and works the same. `e2e/a11y.e2e.ts` scans the main screen after sign-in and fails on any visible control with no name, or named just `button`.
- Workspace: the workspace button at the top left is named after the current workspace (**Personal Workspace** or a team's name); the menu that opens has `menuitem`s: **Create new workspace**, the personal workspace and each team; the create dialog is a `dialog` with a text box.
- Collections and requests: the **New** button creates a collection, and the text box in its dialog takes the name; the request URL bar is a text box named "Enter a URL", and **Send** is a button.
- **History**, **Environments** and the other items on the left are buttons.
- Toolbox: **工具箱 Toolbox** at the bottom right is a button; it opens a `region` named "工具箱 Toolbox panel" with four `tab`s; the echo URL ("回显地址 Echo URL"), the echo result, the URL, the saved requests, the statistics, the monitor name and URL and the file to import are named inputs, selects or result areas; **新窗口 New window** (the button at the bottom of the panel; it opens a second window in Dopame); the buttons have Chinese and English side by side in their names, such as "导出全部集合 Export all collections", "导入所选文件 Import the selected file", "开始运行 Run", "添加监控 Add monitor", "试一下 Try it" and "填入请求栏 Use in request bar"; each monitor has "Check now name" and "Delete name" buttons; status text is a paragraph with `aria-live="polite"`.

The end-to-end tests (`e2e/`) find controls by these roles and names.
## What was changed from upstream, and why

### Structure of the app

| Part | Files | What it does |
|---|---|---|
| Page | `web/` (built by `scripts/build.mjs`) | The Vite build of `hoppscotch-selfhost-web` with the `patches/`. In the config: `"public": "web"`, `"entry": "web/index.html"`. `web/dopame-wait.js` starts the page once the backend is ready |
| Backend | `src/server.js` + `backend/hoppscotch-backend.js` | One process does the work of the three things in the original Docker image: the database (PGlite), the Hoppscotch backend (NestJS, bundled into one file and run by Bun), and Caddy's subpath routing (`/backend/...` loses its prefix and goes to the backend) |
| Database | `src/db.js` + `migrations/` | PGlite (PostgreSQL in WebAssembly, with pg_trgm), data in `pgdata/` of the app's data folder; it applies upstream's 22 Prisma migrations at start; in-memory connections, no port |
| Request relay | `src/proxy.js` | A proxyscotch-compatible relay: the page hands requests to the backend, which sends them, so CORS does not apply; requests to the app's own address (mock servers, local echo) go over the app's socket |
| Toolbox backend | `src/tools.js` | Local echo and monitors |
| Agent actions | `src/page/actions.js` → `web/dopame-actions.js` | 14 actions |
| Control names | `src/page/a11y.js` → `web/dopame-a11y.js` | gives icon-only buttons their tooltip text as `aria-label` (see "The system agent can operate the UI") |
| Toolbox UI | `src/page/toolbox.js` → `web/dopame-toolbox.js` | The panel of the four new features |

### Patches (`patches/`, applied to `upstream/` in order, conventional commit messages)

| Patch | What it changes | Why |
|---|---|---|
| 0001 `feat(dopame): restart the backend through the app's launcher when its config changes` | When the configuration changes (first start, settings saved on the admin page) the backend closes itself and exits with 75; `bootstrap()` keeps the app's promise for the launcher | The Hoppscotch backend writes its configuration on the first start and must restart to read it; upstream relies on Docker for that. The Dopame runtime starts a backend that exits again, so it exits |
| 0002 `feat(dopame): sign in as the app's local account, without e-mail or OAuth` | Backend: `POST /v1/auth/local` and the provider `DOPAME_LOCAL` (only with `DOPAME_LOCAL_SIGN_IN=true`); front end: "Continue on this computer" on the login page | Signing in needed a magic-link e-mail or OAuth, both needing the network and a mail service. Only this app's windows reach the backend, so the local account is whoever uses the app |
| 0003 `feat(dopame): connect to the database through a stream the app's launcher provides` | `PrismaService` uses the in-memory connection the launcher provides | The Dopame runtime takes over `listen`, so the backend cannot open a PostgreSQL port |
| 0004 `fix(backend): read the user from the request on REST routes in GqlUser` | The `GqlUser` decorator reads the user from the request on REST routes | `auth/refresh` and `auth/verify-token` answered 500 or 404, and the front end took that as signed out |
| 0005 `fix(ui): let link buttons take their name from their label, not 'button'` | A pnpm `patchedDependencies` patch of `@hoppscotch/ui`: buttons no longer hard-code `aria-label="button"` | Every button in the UI was named `button`, so the agent and accessibility tools could not tell them apart |
| 0006 `feat(dopame): send requests through the app's backend relay by default` | The web app uses the "Proxy" interceptor by default | The browser's own requests are blocked by CORS; by default they go through the relay in `src/proxy.js` |
| 0007 `fix(backend): accept mockServerLogs pagination arguments so its logs can be read` | The pagination of `mockServerLogs` is taken as separate arguments | The global ValidationPipe rejected the original form, so mock logs could not be read |

Also: bcrypt is replaced by bcryptjs and css-inline by a stand-in (done while bundling, `scripts/bundle-backend.mjs`); argon2 and PGlite stay files in `backend/node_modules/`. No other program is shipped.

### What is shipped and how it talks

| Part | How it is shipped | Communication |
|---|---|---|
| Backend (run by Bun) | `backend.entry: "src/server.js"`, `backend.files: ["backend", "migrations"]` | The backend calls `listen(3170)`, which the runtime turns into the app's own socket. The page uses `fetch('/backend/...')` and a WebSocket (`/backend/graphql`) |

Bundled: the backend, the PGlite database, argon2 and the page, all in the package. Installed on site: nothing (no PostgreSQL, Caddy, Docker or any other service). Memory: the app sets `heapMb: 1024` in `acde.config.jsonc`; the sandbox memory cap is 4 × heapMb, which is 4 GiB (FAQ Q19; 1 GiB without it). How the backend, the database and the page talk is in the table above and in the app structure.

## How to build

`web/`, `backend/` and `migrations/` are committed, and `acdev build` uses them as they are. To rebuild them from source (Node.js, Bun and a network are needed):

```sh
git submodule update --init
bun scripts/build.mjs
```

It copies `upstream/` to `.build/hoppscotch`, applies `patches/`, writes `.env` (backend address `http://acde.local/backend/...`, `ENABLE_SUBPATH_BASED_ACCESS=true`), runs `pnpm install --frozen-lockfile`, `nest build` for the backend, builds `hoppscotch-selfhost-web`, bundles the backend into one file with `scripts/bundle-backend.mjs`, copies argon2 and PGlite, copies the migrations, copies the page (without source maps and the service worker) and adds `dopame-wait.js`, `dopame-actions.js` and `dopame-toolbox.js`.

## End-to-end tests

15 tests in `e2e/`, run in the real runtime (`acdev test`). Each starts with an empty data folder, so each also covers a first start:

| File | Tests |
|---|---|
| `app.e2e.ts` | 1 to 5: the five core functions |
| `actions.e2e.ts` | calling and sending before sign-in; collections, requests, environments, mock server and history made by the agent, with the window showing them at once; a team, switching workspace, and the team's collections and environments |
| `features.e2e.ts` | local echo; export then import; repeat runner; monitors |
| `a11y.e2e.ts` | after sign-in, every visible button, link and field of the main screen has a name, and none is called just `button` |
| `readme-actions.e2e.ts` | the action table: calls the 20 steps of "How to test each action" in order; every result is the one the table gives; another test clicks the Toolbox's "New window" button and sees no forbidden error |

```sh
acdev test
```

**Two windows**: `acdev test` runs one app window at a time and cannot open a second one. So "the other window" in core functions 1 and 2 is a second client of the same backend (the page sends GraphQL requests itself, exactly what a second Hoppscotch window sends), and the page must show its changes without a reload. In tests `app.reload()` clears cookies (the test storage is in memory only), which is why the sign-out and sign-in test signs in again through the page instead of relying on the cookies.

## Differences from upstream

- The only sign-in is "Continue on this computer" (the local account, an admin); no e-mail or OAuth sign-in, no invitation mails.
- The database is PGlite inside the app, not PostgreSQL; the data stays on this computer and does not sync with hoppscotch.io.
- No analytics and no update checks; no PWA (service worker).
- Requests are sent through the app's own relay by default, not by the browser.

## FAQ

- **A few blank seconds on the first start?** The first time the backend sets up the database, writes its configuration and restarts once; the page waits for it. Later starts are quick.
- **A request cannot be sent, "connection failed"?** The backend sends it, so the address must be reachable from this computer. An address of the app itself (`acde.local`) goes over the app's socket and reaches only the app's own interfaces (mock servers, local echo).
- **Where is the exported file?** In the Downloads folder as `hoppscotch-collections-<date>.json`; when there is no Downloads folder it is in the app's own folder, and the panel says which.
- **A monitor did not run on time?** The backend sends only while the app runs; it stops when the app is closed and goes on the next time it is opened.

## Known issues

- **Two real windows could not be checked, and a second window does not open in the VM either**: `acdev test` runs one app window at a time and cannot open a second one; in a VM on the `dopameos-20261205` image, even apps that declare the `open` capability (trek, agar-io-clone) get no second window from `open`, because the platform closes the only window and opens it again (a platform issue, not the app's). This app declares `open` too (`capabilities.open` in the config), has a **New window** button in the Toolbox and the `open_new_window` action, and on this image it does not open a second window either. "The other window" in core functions 1 and 2 was checked with a second client of the same backend (the page sends GraphQL requests itself, exactly what a second Hoppscotch window sends).
- **Requests to the internet need the internet**: the app's backend sends them, so a public address needs this computer to be online; the local echo, mock servers and addresses on this computer do not. Offline, sign-in, collections, environments, history and monitors of local addresses work as usual.
- **Signing in takes a click**: the app does not sign in on its own at the first start; click "Login" at the top right, then "Continue on this computer" (no password, no e-mail). On the first start the backend sets up the database and restarts itself once, so the page is blank for a few seconds.
- **Only the local account**: no e-mail sign-in, no OAuth, no invitation mails, and no sync with hoppscotch.io.
- **Monitors run only while the app is open**: they stop when it is closed and go on the next time it is opened.
- Data: closing and reopening the app keeps its data (the database and monitors in the app data folder). Verified in a Dopame VM (image dopameos-20261205: the data was there after quitting the app and after restarting the session). Memory: without heapMb the cap is 1 GiB, with heapMb: 1024 it is 4 GiB (FAQ Q19); this app sets `heapMb: 1024`, so the cap is 4 GiB.

## AI tools

- Kiro (Claude): read the Hoppscotch source and wrote the patches, backend, toolbox, agent actions, end-to-end tests and this README; a person checked the interface and the test results.