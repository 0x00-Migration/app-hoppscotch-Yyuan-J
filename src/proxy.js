// The app's request relay, compatible with proxyscotch (https://github.com/hoppscotch/proxyscotch),
// the proxy Hoppscotch's "Proxy" interceptor talks to.
//
// A page sends requests to other sites from the browser, where CORS blocks most APIs. The
// web app's Proxy interceptor (the default in this app, patch 0006) instead POSTs the
// request as JSON to /backend/proxy/, and this backend sends it (a backend's outgoing
// connections are not limited by CORS) and answers with the response as JSON:
//   in:  { url, method, headers, params, data, wantsBinary, auth? }
//        (multipart/form-data: the JSON is the form field the `multipart-part-key` header
//        names, the other fields are the request's own form)
//   out: { success, isBinary, status, statusText, headers, data }  (data base64 if isBinary)
// Only the app's own windows reach this backend, so it relays only for them.

import { join } from "node:path";

const readBody = (request) =>
	new Promise((resolve, reject) => {
		const chunks = [];
		request.on("data", (chunk) => chunks.push(chunk));
		request.on("end", () => resolve(Buffer.concat(chunks)));
		request.on("error", reject);
	});

const answer = (response, body) => {
	response.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
	response.end(JSON.stringify(body));
};

const fail = (response, message) =>
	answer(response, { success: false, isBinary: false, status: 0, statusText: "", headers: {}, data: String(message) });

// Headers a relayed request must not take from the page: they describe the hop between
// the page and this backend, not the request to the target.
const HOP_HEADERS = new Set(["host", "connection", "content-length", "transfer-encoding", "keep-alive", "upgrade"]);

// Requests to the app's own address (a mock server's URL is http://acde.local/backend/mock/…)
// go to this backend itself. Its listen() is the runtime's socket file, not a TCP port
// (backend.md), so a request to acde.local or localhost from here would reach nothing:
// send it over that socket instead (Bun's fetch `unix` option), or to the TCP port when
// the backend runs on its own (bun src/server.js, no ACDE_APP_SOCKETS).
const OWN_HOSTS = new Set(["acde.local", "localhost", "127.0.0.1", "[::1]"]);
const ownBackend = (target) => {
	if (!OWN_HOSTS.has(target.hostname)) return [target];
	if (target.hostname !== "acde.local" && target.port && target.port !== String(process.env.PORT || 3170)) return [target];
	const sockets = process.env.ACDE_APP_SOCKETS;
	const port = process.env.PORT || 3170;
	const path = `${target.pathname}${target.search}`;
	if (sockets) return [`http://localhost${path}`, { unix: join(sockets, `${port}.sock`) }];
	return [`http://127.0.0.1:${port}${path}`];
};

export const relay = async (spec, formBody) => {
	const target = new URL(spec.url);
	for (const [key, value] of Object.entries(spec.params || {})) target.searchParams.append(key, value);
	const headers = new Headers();
	for (const [key, value] of Object.entries(spec.headers || {})) {
		if (!HOP_HEADERS.has(key.toLowerCase())) headers.set(key, String(value));
	}
	if (spec.auth?.username !== undefined) {
		headers.set("authorization", `Basic ${Buffer.from(`${spec.auth.username}:${spec.auth.password ?? ""}`).toString("base64")}`);
	}
	const method = String(spec.method || "GET").toUpperCase();
	let body;
	if (formBody) {
		body = formBody;
		headers.delete("content-type"); // fetch writes the multipart boundary itself
	} else if (spec.data !== undefined && spec.data !== null && spec.data !== "" && method !== "GET" && method !== "HEAD") {
		body = spec.data;
	}
	const [url, extra] = ownBackend(target);
	const reply = await fetch(url, { ...extra, method, headers, body, redirect: "follow" });
	const replyHeaders = {};
	reply.headers.forEach((value, key) => {
		replyHeaders[key] = key in replyHeaders ? `${replyHeaders[key]}, ${value}` : value;
	});
	const bytes = Buffer.from(await reply.arrayBuffer());
	const isBinary = !!spec.wantsBinary;
	return {
		success: true,
		isBinary,
		status: reply.status,
		statusText: reply.statusText,
		headers: replyHeaders,
		data: isBinary ? bytes.toString("base64") : bytes.toString("utf8"),
	};
};

export const handleProxy = async (request, response) => {
	try {
		if (request.method === "OPTIONS") {
			response.writeHead(204);
			return response.end();
		}
		if (request.method !== "POST") return fail(response, "the relay takes POST requests");
		const raw = await readBody(request);
		const type = String(request.headers["content-type"] || "");
		if (type.startsWith("multipart/form-data")) {
			const key = String(request.headers["multipart-part-key"] || "");
			const form = await new Request("http://relay/", { method: "POST", headers: { "content-type": type }, body: raw }).formData();
			const spec = JSON.parse(String(form.get(key) ?? "{}"));
			form.delete(key);
			return answer(response, await relay(spec, form));
		}
		return answer(response, await relay(JSON.parse(raw.toString("utf8") || "{}")));
	} catch (error) {
		return fail(response, error?.message || error);
	}
};
