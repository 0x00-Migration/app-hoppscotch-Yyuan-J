// The database of Hoppscotch for Dopame OS: PGlite (PostgreSQL compiled to WebAssembly)
// instead of a PostgreSQL server, so nothing has to be installed or bundled as a program.
//
// PGlite keeps its files in the app's data folder. pglite-socket speaks the PostgreSQL wire
// protocol, so the backend's own driver (pg + @prisma/adapter-pg) talks to it unchanged.
// The connection is a pair of in-memory streams, not a socket: the Dopame runtime takes
// over a backend's listen() calls (only the backend's own port is reachable), and in
// memory nothing outside the process can connect anyway. pg takes such a stream as its
// stream option (patch 0003 passes it in PrismaService). Upstream's Prisma migrations (prisma/migrations/*/migration.sql) are applied
// here in order, as `prisma migrate deploy` would, since Prisma's schema engine (a native
// program) is not shipped.
import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { Duplex } from "node:stream";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// PGlite loads its WebAssembly module and data files from next to its own package, so it
// is not bundled: scripts/build.mjs copies it into backend/node_modules, and it is loaded
// from there by a computed path (which the bundler leaves alone).
const here = import.meta.dir ?? dirname(fileURLToPath(import.meta.url));
const requireBackend = createRequire(join(here, "..", "backend", "index.js"));
const load = (name) => import(pathToFileURL(requireBackend.resolve(name)).href);
const { PGlite } = await load("@electric-sql/pglite");
const { pg_trgm } = await load("@electric-sql/pglite/contrib/pg_trgm");
const { PGLiteSocketServer } = await load("@electric-sql/pglite-socket");

const MIGRATIONS_TABLE = "_dopame_migrations";

const applyMigrations = async (db, migrationsDir) => {
	await db.exec(
		`CREATE TABLE IF NOT EXISTS "${MIGRATIONS_TABLE}" (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`,
	);
	const done = new Set((await db.query(`SELECT name FROM "${MIGRATIONS_TABLE}"`)).rows.map((row) => row.name));
	const names = readdirSync(migrationsDir, { withFileTypes: true })
		.filter((entry) => entry.isDirectory() && existsSync(join(migrationsDir, entry.name, "migration.sql")))
		.map((entry) => entry.name)
		.sort();
	const applied = [];
	for (const name of names) {
		if (done.has(name)) continue;
		const sql = readFileSync(join(migrationsDir, name, "migration.sql"), "utf8");
		// One transaction per migration: a migration that fails leaves nothing behind.
		await db.transaction(async (tx) => {
			await tx.exec(sql);
			await tx.query(`INSERT INTO "${MIGRATIONS_TABLE}" (name) VALUES ($1)`, [name]);
		});
		applied.push(name);
	}
	return { total: names.length, applied };
};

// Two in-memory streams joined back to back: what one side writes, the other reads. Each
// side also answers the few net.Socket calls pg and pglite-socket make.
const streamPair = () => {
	const sides = [];
	const make = (other) => {
		const side = new Duplex({
			read() {},
			write(chunk, _encoding, done) {
				sides[other].push(chunk);
				done();
			},
			final(done) {
				sides[other].push(null);
				done();
			},
		});
		Object.assign(side, { remoteAddress: "in-process", remotePort: 0 });
		for (const name of ["setNoDelay", "setKeepAlive", "setTimeout", "ref", "unref"]) side[name] = () => side;
		side.once("close", () => sides[other].destroy());
		return side;
	};
	sides.push(make(1), make(0));
	const [client, server] = sides;
	// pg "connects" the stream it was given; there is nothing to wait for.
	client.connect = () => {
		queueMicrotask(() => client.emit("connect"));
		return client;
	};
	return { client, server };
};

export const startDatabase = async ({ dataDir, migrationsDir }) => {
	mkdirSync(dataDir, { recursive: true });
	const db = await PGlite.create({ dataDir, extensions: { pg_trgm } });
	await db.exec("CREATE EXTENSION IF NOT EXISTS pg_trgm");
	const migrations = await applyMigrations(db, migrationsDir);
	// The server's multiplexer queues the connections' queries on the one PGlite instance;
	// it is handed each connection directly instead of listening for them.
	const server = new PGLiteSocketServer({ db, maxConnections: 20 });
	server.active = true;
	const connect = () => {
		const { client, server: side } = streamPair();
		server.handleConnection(side);
		return client;
	};
	return { db, connect, migrations };
};