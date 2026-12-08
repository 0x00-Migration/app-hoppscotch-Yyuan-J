// Builds what the Dopame app ships from upstream/ (Hoppscotch 2026.11.1) + patches/:
//
//   bun scripts/build.mjs
//
//   web/                          the web app (packages/hoppscotch-selfhost-web), the app's page,
//                                 plus dopame-wait/-actions/-toolbox.js from src/page/
//   backend/hoppscotch-backend.js the NestJS backend, bundled for Bun (scripts/bundle-backend.mjs)
//   backend/node_modules/         what cannot be bundled: argon2 (a native module with a
//                                 prebuilt binary per platform) and PGlite (WebAssembly)
//   migrations/                   upstream's Prisma migrations, applied by src/db.js
//
// These are committed, so `acdev build` (and the contest's CI) package them without this
// step, which needs Node.js, pnpm and the network.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const upstream = join(root, "upstream");
const work = join(root, ".build", "hoppscotch");
const shell = process.platform === "win32";

const run = (command, args, cwd, env = {}) => {
	console.log(`> ${command} ${args.join(" ")}  (in ${cwd})`);
	execFileSync(command, args, { cwd, stdio: "inherit", shell, env: { ...process.env, ...env } });
};

const commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: upstream }).toString().trim();
const pnpm = JSON.parse(readFileSync(join(upstream, "package.json"), "utf8")).packageManager;

// 1. A clean copy of upstream at the pinned commit, with the patches.
rmSync(work, { recursive: true, force: true });
run("git", ["clone", "--quiet", "--shared", "--no-checkout", upstream, work], root);
run("git", ["-c", "advice.detachedHead=false", "checkout", "--quiet", commit], work);
const patches = readdirSync(join(root, "patches")).filter((f) => f.endsWith(".patch")).sort();
for (const patch of patches) run("git", ["apply", "--whitespace=nowarn", join(root, "patches", patch)], work);

// 2. The web app talks to the backend on the app's own origin, under /backend, as in
//    upstream's subpath mode (src/server.js takes the prefix off).
writeFileSync(
	join(work, ".env"),
	[
		"VITE_BASE_URL=http://acde.local",
		"VITE_SHORTCODE_BASE_URL=http://acde.local",
		"VITE_ADMIN_URL=http://acde.local/admin",
		"VITE_BACKEND_GQL_URL=http://acde.local/backend/graphql",
		"VITE_BACKEND_WS_URL=ws://acde.local/backend/graphql",
		"VITE_BACKEND_API_URL=http://acde.local/backend/v1",
		"VITE_APP_TOS_LINK=",
		"VITE_APP_PRIVACY_POLICY_LINK=",
		"VITE_PROXYSCOTCH_ACCESS_TOKEN=",
		"ENABLE_SUBPATH_BASED_ACCESS=true",
		// only for `prisma generate` during install, as upstream's Dockerfile does
		"DATABASE_URL=postgresql://placeholder:placeholder@localhost:5432/placeholder",
		"",
	].join("\n"),
);

// 3. Dependencies, the backend and the web app, as upstream's Dockerfile builds them.
run("npx", ["-y", pnpm, "install", "--frozen-lockfile"], work);
const backendDir = join(work, "packages", "hoppscotch-backend");
run("npx", ["-y", pnpm, "exec", "nest", "build"], backendDir);
const webDir = join(work, "packages", "hoppscotch-selfhost-web");
run("npx", ["-y", pnpm, "run", "build"], webDir);

// 4. backend/: the bundle, then the two packages that stay files.
rmSync(join(root, "backend"), { recursive: true, force: true });
run(process.execPath, [join(root, "scripts", "bundle-backend.mjs"), backendDir], root);
const store = join(work, "node_modules", ".pnpm");
const fromStore = (prefix, name) => {
	const entry = readdirSync(store).find((dir) => dir.startsWith(prefix));
	if (!entry) throw new Error(`${prefix} is not in the pnpm store`);
	return join(store, entry, "node_modules", name);
};
const modules = join(root, "backend", "node_modules");
const copy = (from, to, skip = /\.map$/) =>
	cpSync(from, join(modules, to), { recursive: true, filter: (path) => !skip.test(path) });
copy(fromStore("argon2@", "argon2"), "argon2", /\.map$|[\\/](build|node_modules)$/);
copy(fromStore("node-gyp-build@", "node-gyp-build"), "node-gyp-build");
copy(fromStore("@phc+format@", "@phc/format"), "@phc/format");
// PGlite comes from this project's own dependencies (package.json), not upstream's.
copy(join(root, "node_modules", "@electric-sql", "pglite"), "@electric-sql/pglite");
copy(join(root, "node_modules", "@electric-sql", "pglite-socket"), "@electric-sql/pglite-socket");

// 5. migrations/
rmSync(join(root, "migrations"), { recursive: true, force: true });
cpSync(join(backendDir, "prisma", "migrations"), join(root, "migrations"), { recursive: true });

// 6. web/: the built web app, without source maps, the service worker and site files.
const web = join(root, "web");
const skip = /\.map$|^sw\.js$|^workbox-.*\.js$|^sitemap\.xml$|^robots\.txt$|^CNAME$/;
rmSync(web, { recursive: true, force: true });
cpSync(join(webDir, "dist"), web, { recursive: true, filter: (path) => !skip.test(path.split(/[\\/]/).pop()) });
if (!existsSync(join(web, "index.html"))) throw new Error("web/index.html is missing");
// The web app starts once the backend is ready (src/page/wait-for-backend.js).
cpSync(join(root, "src", "page", "wait-for-backend.js"), join(web, "dopame-wait.js"));
const page = readFileSync(join(web, "index.html"), "utf8");
const entry = /<script type="module" crossorigin src="(\/assets\/index-[^"]+\.js)"><\/script>/;
if (!entry.test(page)) throw new Error("web/index.html: the web app's module script was not found");
// The agent's actions (src/page/actions.js) and the toolbox (src/page/toolbox.js): two more
// module scripts of the page; acdev bundles them and keeps their acde:* imports external.
cpSync(join(root, "src", "page", "actions.js"), join(web, "dopame-actions.js"));
cpSync(join(root, "src", "page", "toolbox.js"), join(web, "dopame-toolbox.js"));
cpSync(join(root, "src", "page", "a11y.js"), join(web, "dopame-a11y.js"));
const scripts = '<script type="module" src="/dopame-actions.js"></script><script type="module" src="/dopame-toolbox.js"></script><script type="module" src="/dopame-a11y.js"></script>';
writeFileSync(
	join(web, "index.html"),
	page.replace(entry, '<script src="/dopame-wait.js" data-entry="$1"></script>').replace("</head>", `${scripts}</head>`),
);
mkdirSync(join(root, "backend"), { recursive: true });
console.log(`built from Hoppscotch ${commit.slice(0, 7)} with ${patches.length} patches`);
