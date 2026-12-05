// The backend side of the toolbox's two server features (src/page/toolbox.js shows them):
//
//   /backend/dopame/echo[/anything]  a test endpoint that answers with the request it got
//                                    (like echo.hoppscotch.io, but on this computer, so it
//                                    works offline and a mock/relay test needs no internet).
//                                    ?status=404 answers with that status, ?delay=500 waits.
//   /backend/dopame/monitors         scheduled checks: a request sent every N seconds by the
//                                    backend (so also while no window shows the toolbox), with
//                                    the last results, kept in the app's data folder.
//
// Only the app's own windows reach this backend (the runtime gives it a private socket).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { relay } from "./proxy.js";

const json = (response, status, body) => {
	response.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
	response.end(JSON.stringify(body));
	return true;
};

const readBody = (request, limit = 1_000_000) =>
	new Promise((resolve, reject) => {
		const chunks = [];
		let size = 0;
		request.on("data", (chunk) => {
			size += chunk.length;
			if (size > limit) {
				reject(new Error("the body is too large"));
				request.destroy();
			} else chunks.push(chunk);
		});
		request.on("end", () => resolve(Buffer.concat(chunks)));
		request.on("error", reject);
	});

// ---- echo ------------------------------------------------------------------------------

const echo = async (request, response, url) => {
	const status = Number(url.searchParams.get("status") || 200);
	const delay = Math.min(10000, Math.max(0, Number(url.searchParams.get("delay") || 0)));
	if (!Number.isInteger(status) || status < 200 || status > 599) return json(response, 400, { error: "status must be 200-599" });
	let raw;
	try {
		raw = await readBody(request);
	} catch (error) {
		return json(response, 413, { error: error.message });
	}
	const text = raw.toString("utf8");
	let parsed;
	try {
		parsed = text ? JSON.parse(text) : undefined;
	} catch {
		// not JSON
	}
	const query = {};
	for (const [key, value] of url.searchParams) query[key] = key in query ? [].concat(query[key], value) : value;
	if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
	const answer = {
		method: request.method,
		// what the caller asked for, before the /backend prefix was taken off
		url: request.dopameOriginalUrl || `/backend${request.url}`,
		path: new URL(request.dopameOriginalUrl || `/backend${request.url}`, "http://acde.local").pathname,
		query,
		headers: request.headers,
		body: text,
		json: parsed,
		bytes: raw.length,
		receivedAt: new Date().toISOString(),
	};
	if (status === 204 || status === 304 || request.method === "HEAD") {
		response.writeHead(status, { "cache-control": "no-store" });
		return response.end(), true;
	}
	return json(response, status, answer);
};

// ---- monitors --------------------------------------------------------------------------

let file = null;
let monitors = [];
const timers = new Map();
const KEEP = 30;

const save = () => file && writeFileSync(file, JSON.stringify(monitors, null, 2));

const runMonitor = async (monitor) => {
	const started = performance.now();
	const result = { at: new Date().toISOString(), status: 0, ms: 0, ok: false, error: null };
	try {
		const answer = await relay({ url: monitor.url, method: monitor.method, headers: monitor.headers, data: monitor.body });
		result.status = answer.status;
		result.ok = monitor.expectStatus ? answer.status === monitor.expectStatus : answer.status >= 200 && answer.status < 400;
	} catch (error) {
		result.error = String(error?.message || error);
	}
	result.ms = Math.round(performance.now() - started);
	monitor.results.unshift(result);
	monitor.results.length = Math.min(monitor.results.length, KEEP);
	save();
	return result;
};

const schedule = (monitor) => {
	clearTimeout(timers.get(monitor.id));
	const tick = async () => {
		if (!monitors.includes(monitor)) return;
		await runMonitor(monitor);
		timers.set(monitor.id, setTimeout(tick, monitor.everySec * 1000));
	};
	timers.set(monitor.id, setTimeout(tick, monitor.everySec * 1000));
};

export const startTools = (dataDir) => {
	file = join(dataDir, "monitors.json");
	if (existsSync(file)) {
		try {
			monitors = JSON.parse(readFileSync(file, "utf8"));
		} catch {
			monitors = [];
		}
	}
	for (const monitor of monitors) schedule(monitor);
};

const view = (monitor) => {
	const checked = monitor.results.length;
	const up = monitor.results.filter((r) => r.ok).length;
	return { ...monitor, last: monitor.results[0] || null, uptime: checked ? Math.round((up / checked) * 100) : null };
};

const METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"]);

const monitorsApi = async (request, response, url) => {
	const parts = url.pathname.split("/").filter(Boolean); // dopame, monitors, [id, [run]]
	const id = parts[2];
	if (!id && request.method === "GET") return json(response, 200, { monitors: monitors.map(view) });
	if (!id && request.method === "POST") {
		let spec;
		try {
			spec = JSON.parse((await readBody(request)).toString("utf8") || "{}");
		} catch {
			return json(response, 400, { error: "the body must be JSON" });
		}
		const method = String(spec.method || "GET").toUpperCase();
		const everySec = Number(spec.everySec ?? 60);
		let target;
		try {
			target = new URL(String(spec.url || ""));
		} catch {
			return json(response, 400, { error: "url must be a full http(s) URL" });
		}
		if (!/^https?:$/.test(target.protocol)) return json(response, 400, { error: "url must be a full http(s) URL" });
		if (!METHODS.has(method)) return json(response, 400, { error: `method must be one of ${[...METHODS].join(", ")}` });
		if (!Number.isFinite(everySec) || everySec < 5 || everySec > 86400) return json(response, 400, { error: "everySec must be 5-86400" });
		if (monitors.length >= 50) return json(response, 400, { error: "at most 50 monitors" });
		const monitor = {
			id: randomBytes(6).toString("hex"),
			name: String(spec.name || target.host).slice(0, 100),
			method,
			url: target.href,
			headers: spec.headers && typeof spec.headers === "object" ? spec.headers : {},
			body: spec.body === undefined || spec.body === null ? undefined : String(spec.body),
			everySec,
			expectStatus: spec.expectStatus ? Number(spec.expectStatus) : undefined,
			createdAt: new Date().toISOString(),
			results: [],
		};
		monitors.push(monitor);
		save();
		schedule(monitor);
		return json(response, 200, { monitor: view(monitor) });
	}
	const monitor = monitors.find((m) => m.id === id);
	if (!monitor) return json(response, 404, { error: "no such monitor" });
	if (parts[3] === "run" && request.method === "POST") {
		await runMonitor(monitor);
		return json(response, 200, { monitor: view(monitor) });
	}
	if (!parts[3] && request.method === "DELETE") {
		monitors = monitors.filter((m) => m !== monitor);
		clearTimeout(timers.get(id));
		timers.delete(id);
		save();
		return json(response, 200, { ok: true });
	}
	return json(response, 405, { error: "method not allowed" });
};

// Called by src/server.js for every /backend/dopame/... request (the prefix is already off).
export const handleTools = async (request, response) => {
	try {
		const url = new URL(request.url, "http://acde.local");
		if (/^\/dopame\/echo(\/|$)/.test(url.pathname)) return await echo(request, response, url);
		if (/^\/dopame\/monitors(\/|$)/.test(url.pathname)) return await monitorsApi(request, response, url);
		return json(response, 404, { error: "not found" });
	} catch (error) {
		return json(response, 500, { error: String(error?.message || error) });
	}
};
