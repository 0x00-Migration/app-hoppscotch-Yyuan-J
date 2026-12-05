// Bundles the compiled Hoppscotch backend (packages/hoppscotch-backend/dist/src/main.js of
// the build copy) into one file for Bun: backend/hoppscotch-backend.js.
//
//   bun scripts/bundle-backend.mjs <path of hoppscotch-backend>
//
// NestJS and its plugins require many optional integrations only when they are used
// (fastify, mongoose, typeorm, microservices, ...), each guarded by a try/catch. Those
// packages are not installed, so every module that cannot be resolved is left external:
// it is never loaded at run time. Everything else is bundled, Prisma's generated client and
// its WebAssembly query compiler included.
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

const backend = resolve(process.argv[2] || "");
const entry = join(backend, "dist", "src", "main.js");
if (!existsSync(entry)) throw new Error(`no ${entry}: build the backend first (nest build)`);
const outdir = resolve(import.meta.dir, "..", "backend");

// @css-inline/css-inline is a native module (one .node file per platform) that the mailer's
// template adapters load at startup to inline CSS into e-mails. E-mail needs an SMTP server
// the app does not have, so it is replaced by a stand-in that leaves the HTML as it is.
const stubs = {
	name: "dopame-stubs",
	setup(build) {
		build.onResolve({ filter: /^@css-inline\/css-inline$/ }, () => ({ path: "css-inline", namespace: "dopame-stub" }));
		build.onLoad({ filter: /.*/, namespace: "dopame-stub" }, () => ({
			contents: "module.exports = { inline: (html) => html, inlineFragment: (html) => html };",
			loader: "js",
		}));
	},
};

// bcrypt is a native module too; bcryptjs is the same algorithm in JavaScript with the same
// API, as the contest's notes for this project suggest.
const aliases = {
	name: "dopame-aliases",
	setup(build) {
		build.onResolve({ filter: /^bcrypt$/ }, () => ({ path: Bun.resolveSync("bcryptjs", import.meta.dir) }));
	},
};

// argon2 (refresh-token hashes) stays a native module: it ships a prebuilt binary per
// platform, linux-x64 among them, found next to its package at run time. So it is not
// bundled but copied into backend/node_modules (scripts/build.mjs).
const external = new Set(["argon2"]);
for (let round = 0; round < 30; round++) {
	const result = await Bun.build({
		entrypoints: [entry],
		target: "bun",
		format: "cjs",
		outdir,
		naming: "hoppscotch-backend.js",
		external: [...external],
		plugins: [stubs, aliases],
		throw: false,
	});
	if (result.success) {
		console.log(`bundled into backend/hoppscotch-backend.js; left external (optional, unused): ${[...external].sort().join(", ")}`);
		process.exit(0);
	}
	let added = 0;
	for (const log of result.logs) {
		const name = String(log.message).match(/Could not resolve: "([^"]+)"/)?.[1];
		if (name && !external.has(name)) {
			external.add(name);
			added++;
		}
	}
	if (!added) {
		for (const log of result.logs) console.error(String(log));
		process.exit(1);
	}
}
throw new Error("too many rounds");
