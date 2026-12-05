// Backend entry of Hoppscotch for Dopame OS.
//
// One process does what upstream's all-in-one container does with Caddy, PostgreSQL and
// the NestJS backend:
//   1. the database: PGlite in the app's data folder, reachable over the PostgreSQL wire
//      protocol (src/db.js), with upstream's migrations applied;
//   2. the Hoppscotch backend itself (backend/hoppscotch-backend.js, upstream's NestJS
//      server with patches/ applied and bundled by scripts/bundle-backend.mjs);
//   3. Caddy's job in subpath mode: the page is the app's own files (web/), and requests
//      under /backend go to the backend with the prefix taken off.
//
// The backend calls listen(PORT); the Dopame runtime turns that into the app's private
// socket, so only this app's windows reach it.
import http from "node:http";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { startDatabase } from "./db.js";
import { handleProxy } from "./proxy.js";
import { handleTools, startTools } from "./tools.js";

const here = import.meta.dir ?? dirname(fileURLToPath(import.meta.url));
// In the project this file is src/server.js; in the package backend/src/server.js, with
// backend/ (the bundle) and migrations/ next to src/ (backend.files). Both are ../.
const root = join(here, "..");
const data = process.env.ACDE_APP_DATA || join(root, ".data");
mkdirSync(data, { recursive: true });

const PORT = Number(process.env.PORT || 3170);
const ORIGIN = "http://acde.local";

// A secret made on first start and kept: it encrypts what the backend stores encrypted.
const keyFile = join(data, "data-encryption-key");
if (!existsSync(keyFile)) writeFileSync(keyFile, randomBytes(16).toString("hex"), { mode: 0o600 });
const dataEncryptionKey = readFileSync(keyFile, "utf8").trim();

// 1. The database, reached through in-memory connections (src/db.js); patch 0003 makes
//    PrismaService use them.
const { connect, migrations } = await startDatabase({
	dataDir: join(data, "pgdata"),
	migrationsDir: join(root, "migrations"),
});
startTools(data);
globalThis.__dopamePgStream = () => connect();
console.log(`[hoppscotch] database ready (${migrations.total} migrations, ${migrations.applied.length} applied now)`);
// 2. The backend's configuration: upstream reads it from the environment (.env.example).
Object.assign(process.env, {
	// Host and port are not used: the connections are in memory (globalThis.__dopamePgStream).
	DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/postgres?connection_limit=10",
	DATA_ENCRYPTION_KEY: dataEncryptionKey,
	PORT: String(PORT),
	PRODUCTION: "true",
	WHITELISTED_ORIGINS: ORIGIN,
	VITE_BASE_URL: ORIGIN,
	VITE_SHORTCODE_BASE_URL: ORIGIN,
	VITE_ADMIN_URL: `${ORIGIN}/admin`,
	VITE_BACKEND_API_URL: `${ORIGIN}/backend/v1`,
	ENABLE_SUBPATH_BASED_ACCESS: "true",
	TRUST_PROXY: "false",
	// The app's local sign-in (patch: AuthService.signInLocal).
	DOPAME_LOCAL_SIGN_IN: "true",
	// The request relay (src/proxy.js), offered to the web app's Proxy interceptor.
	PROXY_APP_URL: `${ORIGIN}/backend/proxy/`,
	// No analytics, no update checks.
	ALLOW_ANALYTICS_COLLECTION: "false",
});

// 3. /backend/... -> /... for the backend, as Caddy's handle_path does upstream. Any other
//    path that reaches the backend is not a file of the app (the runtime serves those), so
//    it is an address of the single-page app: send the window to the app's start page.
const emit = http.Server.prototype.emit;
http.Server.prototype.emit = function (event, request, ...rest) {
	if ((event === "request" || event === "upgrade") && request?.url) {
		if (request.url === "/backend" || request.url.startsWith("/backend/") || request.url.startsWith("/backend?")) {
			// the echo (src/tools.js) reports the address as the caller used it
			request.dopameOriginalUrl = request.url;
			request.url = request.url.slice("/backend".length) || "/";
			// The page asks this before it starts the web app (src/page/wait-for-backend.js).
			if (event === "request" && request.url === "/__ready") {
				rest[0].writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
				rest[0].end(JSON.stringify({ ready: listening && !restarting }));
				return true;
			}
			if (event === "request" && /^\/proxy\/?(\?|$)/.test(request.url)) {
				handleProxy(request, rest[0]);
				return true;
			}
			// The toolbox's echo endpoint and monitors (src/tools.js).
			if (event === "request" && /^\/dopame\//.test(request.url)) {
				handleTools(request, rest[0]);
				return true;
			}
		} else if (event === "request") {
			const response = rest[0];
			response.writeHead(302, { location: "/", "cache-control": "no-store" });
			response.end();
			return true;
		}
	}
	return emit.call(this, event, request, ...rest);
};

// The backend's CommonJS bundle, loaded from a computed path so that bundling this file
// leaves it as a file of its own.
const require = createRequire(import.meta.url);
const bundle = join(root, "backend", "hoppscotch-backend.js");
// Upstream stops the whole process when its configuration changes (on the very first start,
// and when the admin dashboard saves settings) and lets Docker start it again: modules
// such as AuthModule read the configuration only when the backend starts. The Dopame
// runtime does the same for an app backend that exits (backend.md: it is started again,
// up to 4 times a minute), so patch 0001 asks for this: close the app, then exit.
let restarting = null;
let listening = false;
globalThis.__hoppscotchRestart = () => {
	restarting ??= (async () => {
		const app = await globalThis.__hoppscotchApp?.catch(() => null);
		console.log("[hoppscotch] configuration changed: the backend restarts to read it");
		await app?.close();
		process.exit(75);
	})();
	return restarting;
};

require(bundle);
// The app is listening once bootstrap() (patch 0001 keeps its promise) has resolved; a
// backend that asked to start again by then is not the one the page should start with.
globalThis.__hoppscotchApp?.then(() => (listening = true)).catch(() => {});
