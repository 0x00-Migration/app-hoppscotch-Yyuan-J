// The app's actions for the system agent (declared in acde.config.jsonc, "actions").
//
// scripts/build.mjs copies this file into web/ as dopame-actions.js and adds it to the page
// as a module script; acdev bundles it and keeps the acde:actions import external.
//
// Every action does what the same thing does in the window, through the same backend
// the window uses: the GraphQL API at /backend/graphql (with the window's own sign-in
// cookies) and the request relay at /backend/proxy/. So what an action creates shows in
// the open window by the live sync, without a reload. Only switch_workspace works on the
// page itself (it clicks the workspace menu), because the selected workspace is page state.
//
// The helpers are also put on window.hoppscotchDopame for the toolbox (toolbox.js).

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ---- the backend --------------------------------------------------------------------

const gql = async (query, variables = {}) => {
	const response = await fetch("/backend/graphql", {
		method: "POST",
		credentials: "include",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ query, variables }),
	});
	const result = JSON.parse(await response.text());
	if (result.errors?.length) {
		throw new Error(result.errors.map((e) => e.message).join("; "));
	}
	return result.data;
};

// The window is signed in with the "Continue on this computer" button, or by the cookies
// of an earlier sign-in. An action does not need the window to be signed in: with no
// session it signs in as the app's local account itself (POST /v1/auth/local, the request
// that button sends), so the agent can work before anyone has clicked Login. The open
// window then shows the signed-in state the next time it starts.
const me = async () => {
	try {
		return (await gql("{ me { uid email } }")).me;
	} catch {
		return null;
	}
};
const signedIn = async () => {
	let user = await me();
	if (user) return user;
	// the window may be about to renew its own session from the cookies
	await wait(1500);
	user = await me();
	if (user) return user;
	await fetch("/backend/v1/auth/local", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: "{}" });
	user = await me();
	if (!user) throw new Error("could not sign in as the local account");
	return user;
};

// Sends a request through the app's relay (src/proxy.js), as the web app's Proxy
// interceptor does, so a cross-origin API answers like it does for the window.
const send = async ({ method = "GET", url, headers = {}, body, params = {} }) => {
	if (!url) throw new Error("url is required");
	const started = performance.now();
	const response = await fetch("/backend/proxy/", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({
			url,
			method: String(method).toUpperCase(),
			headers: headerObject(headers),
			params,
			data: body === undefined || body === null ? undefined : typeof body === "string" ? body : JSON.stringify(body),
			wantsBinary: false,
		}),
	});
	const reply = await response.json();
	if (!reply.success) throw new Error(`the request failed: ${reply.data}`);
	return {
		status: reply.status,
		statusText: reply.statusText,
		headers: reply.headers,
		body: reply.data,
		durationMs: Math.round(performance.now() - started),
	};
};

// ---- requests ------------------------------------------------------------------------

// Headers come as {name: value} or as [{key, value}]; the relay takes an object.
const headerObject = (headers) => {
	if (!headers) return {};
	if (Array.isArray(headers)) return Object.fromEntries(headers.map((h) => [h.key, h.value]));
	return Object.fromEntries(Object.entries(headers).map(([key, value]) => [key, String(value)]));
};
const headerList = (headers) =>
	Object.entries(headerObject(headers)).map(([key, value]) => ({ key, value, active: true, description: "" }));

// The body as the request editor keeps it: an object or JSON text is application/json.
const bodyOf = (body, contentType) => {
	if (body === undefined || body === null || body === "") return { contentType: null, body: null };
	if (typeof body !== "string") return { contentType: contentType || "application/json", body: JSON.stringify(body, null, 2) };
	if (contentType) return { contentType, body };
	try {
		JSON.parse(body);
		return { contentType: "application/json", body };
	} catch {
		return { contentType: "text/plain", body };
	}
};

// A saved request in the format of Hoppscotch's request editor (HoppRESTRequest v17).
const buildRequest = ({ name, method = "GET", url, headers, body, contentType }) => ({
	v: "17",
	name,
	endpoint: url,
	method: String(method).toUpperCase(),
	params: [],
	headers: headerList(headers),
	auth: { authType: "inherit", authActive: true },
	preRequestScript: "",
	testScript: "",
	body: bodyOf(body, contentType),
	requestVariables: [],
	description: null,
	responses: {},
});

const summary = (request) => {
	const r = typeof request === "string" ? JSON.parse(request) : request;
	return { method: r.method, url: r.endpoint, headers: r.headers?.filter((h) => h.active !== false).map((h) => ({ key: h.key, value: h.value })) || [], body: r.body?.body ?? null };
};

// ---- personal and team workspaces ------------------------------------------------------

const teams = async () => (await gql("{ myTeams { id name myRole } }")).myTeams;

const findTeam = async (team) => {
	const all = await teams();
	const found = all.find((t) => t.id === team || t.name === team);
	if (!found) throw new Error(`no team ${team}: must be one of ${all.map((t) => t.name).join(", ") || "(none)"}`);
	return found;
};

// The API limits the cost of a query, so a collection's children and requests are read one
// collection at a time (and the sub-collections of a level together).
const personalTree = async (collection) => {
	const { userCollection: c } = await gql(
		"query($id: ID!) { userCollection(userCollectionID: $id) { id title requests(take: 100) { id title request } childrenREST(take: 100) { id title } } }",
		{ id: collection.id },
	);
	return {
		id: c.id,
		title: c.title,
		requests: c.requests.map((r) => ({ id: r.id, name: r.title, ...summary(r.request) })),
		children: await Promise.all((c.childrenREST || []).map(personalTree)),
	};
};
const teamTree = async (collection) => {
	const { collection: c } = await gql(
		"query($id: ID!) { collection(collectionID: $id) { id title children(take: 100) { id title } } }",
		{ id: collection.id },
	);
	const { requestsInCollection } = await gql(
		"query($id: ID!) { requestsInCollection(collectionID: $id, take: 100) { id title request } }",
		{ id: collection.id },
	);
	return {
		id: c.id,
		title: c.title,
		requests: requestsInCollection.map((r) => ({ id: r.id, name: r.title, ...summary(r.request) })),
		children: await Promise.all((c.children || []).map(teamTree)),
	};
};

const collectionTree = async (team) => {
	if (!team) {
		const { rootRESTUserCollections } = await gql("{ rootRESTUserCollections(take: 100) { id title } }");
		return Promise.all(rootRESTUserCollections.map(personalTree));
	}
	const { rootCollectionsOfTeam } = await gql(
		"query($t: ID!) { rootCollectionsOfTeam(teamID: $t, take: 100) { id title } }",
		{ t: team.id },
	);
	return Promise.all(rootCollectionsOfTeam.map(teamTree));
};

const flatten = (tree, path = "") =>
	tree.flatMap((c) => [{ id: c.id, title: c.title, path: `${path}${c.title}`, requests: c.requests }, ...flatten(c.children, `${path}${c.title}/`)]);

// A collection by its id, its name or its path (Shop/Orders).
const findCollection = async (ref, team) => {
	const all = flatten(await collectionTree(team));
	const found = all.find((c) => c.id === ref) || all.find((c) => c.path === ref) || all.find((c) => c.title === ref);
	if (!found) throw new Error(`no collection ${ref}: must be one of ${all.map((c) => c.path).join(", ") || "(none)"}`);
	return found;
};

const teamOf = async (team) => (team ? findTeam(team) : null);

// ---- workspace switching (page state: the workspace menu in the header) ------------------

const visible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
const textOf = (el) => (el.getAttribute("aria-label") || el.textContent || "").replace(/\s+/g, " ").trim();
const PERSONAL = /^(Personal Workspace|\u4E2A\u4EBA\u5DE5\u4F5C\u533A)$/;

const clickable = (selector, test) =>
	[...document.querySelectorAll(selector)].filter(visible).find((el) => test(textOf(el)));

const currentWorkspace = (names) => {
	const button = clickable("header button, button", (text) => PERSONAL.test(text) || names.includes(text));
	return button ? textOf(button) : null;
};

const switchWorkspace = async (name, names) => {
	const target = /^(personal|personal workspace|\u4E2A\u4EBA\u5DE5\u4F5C\u533A)$/i.test(name) ? "personal" : name;
	const isTarget = (text) => (target === "personal" ? PERSONAL.test(text) : text === target);
	if (currentWorkspace(names) && isTarget(currentWorkspace(names))) return;
	const opener = clickable("button", (text) => PERSONAL.test(text) || names.includes(text));
	if (!opener) throw new Error("the workspace menu is not on the page: sign in first");
	opener.click();
	for (let i = 0; i < 60; i++) {
		const item = clickable('[role="menuitem"], [role="option"]', (text) => (target === "personal" ? PERSONAL.test(text) : text === target || text.startsWith(`${target} `)));
		if (item) {
			item.click();
			break;
		}
		await wait(50);
	}
	for (let i = 0; i < 100; i++) {
		const now = currentWorkspace(names);
		if (now && isTarget(now)) return;
		await wait(50);
	}
	throw new Error(`could not switch to ${name}: the workspace menu has no such item`);
};

// ---- the actions -----------------------------------------------------------------------

const variablesOf = (variables) => {
	const list = Array.isArray(variables)
		? variables
		: Object.entries(variables || {}).map(([key, value]) => ({ key, value: String(value) }));
	return JSON.stringify(
		list.map((v) => ({
			key: v.key,
			initialValue: String(v.initialValue ?? v.value ?? ""),
			currentValue: String(v.currentValue ?? v.value ?? v.initialValue ?? ""),
			secret: !!v.secret,
		})),
	);
};

// A second window of this app (the "open" capability in acde.config.jsonc). It throws when the
// runtime cannot open one (for example the single-app session of acdev test).
const openNewWindow = async () => {
	const { open } = await import("acde:open");
	const opened = await open("hoppscotch");
	return opened?.window?.id ?? null;
};

const handlers = {
	async open_new_window() {
		return { opened: true, window: await openNewWindow() };
	},
	async send_request({ method, url, headers, body, contentType, saveToHistory = true }) {
		await signedIn();
		const request = buildRequest({ name: url, method, url, headers, body, contentType });
		const result = await send({ method: request.method, url, headers, body: request.body.body ?? undefined });
		let historyId = null;
		if (saveToHistory) {
			const { createUserHistory } = await gql(
				"mutation($r: String!, $m: String!) { createUserHistory(reqData: $r, resMetadata: $m, reqType: REST) { id } }",
				{ r: JSON.stringify(request), m: JSON.stringify({ duration: result.durationMs, statusCode: result.status }) },
			).catch(() => ({ createUserHistory: null }));
			historyId = createUserHistory?.id ?? null;
		}
		let json;
		try {
			json = JSON.parse(result.body);
		} catch {
			// not JSON
		}
		return { ...result, json, historyId };
	},

	async create_collection({ name, parent, team }) {
		await signedIn();
		const t = await teamOf(team);
		const parentCollection = parent ? await findCollection(parent, t) : null;
		if (t) {
			const created = parentCollection
				? (await gql("mutation($c: ID!, $t: String!) { createChildCollection(collectionID: $c, childTitle: $t) { id title } }", { c: parentCollection.id, t: name })).createChildCollection
				: (await gql("mutation($t: ID!, $n: String!) { createRootCollection(teamID: $t, title: $n) { id title } }", { t: t.id, n: name })).createRootCollection;
			return { collection: created, team: t.name };
		}
		const created = parentCollection
			? (await gql("mutation($p: ID!, $t: String!) { createRESTChildUserCollection(parentUserCollectionID: $p, title: $t) { id title } }", { p: parentCollection.id, t: name })).createRESTChildUserCollection
			: (await gql("mutation($t: String!) { createRESTRootUserCollection(title: $t) { id title } }", { t: name })).createRESTRootUserCollection;
		return { collection: created };
	},

	async save_request({ collection, name, method, url, headers, body, contentType, team }) {
		await signedIn();
		const t = await teamOf(team);
		const target = await findCollection(collection, t);
		const request = buildRequest({ name, method, url, headers, body, contentType });
		const saved = t
			? (await gql("mutation($c: ID!, $d: CreateTeamRequestInput!) { createRequestInCollection(collectionID: $c, data: $d) { id title } }", { c: target.id, d: { teamID: t.id, title: name, request: JSON.stringify(request) } })).createRequestInCollection
			: (await gql("mutation($c: ID!, $t: String!, $r: String!) { createRESTUserRequest(collectionID: $c, title: $t, request: $r) { id title } }", { c: target.id, t: name, r: JSON.stringify(request) })).createRESTUserRequest;
		return { request: { id: saved.id, name: saved.title, collection: target.path, method: request.method, url } };
	},

	async list_collections({ team } = {}) {
		await signedIn();
		const t = await teamOf(team);
		const tree = await collectionTree(t);
		const all = flatten(tree);
		return {
			workspace: t ? t.name : "personal",
			collections: tree,
			collectionCount: all.length,
			requestCount: all.reduce((n, c) => n + c.requests.length, 0),
		};
	},

	async create_environment({ name, variables, team }) {
		await signedIn();
		const t = await teamOf(team);
		const vars = variablesOf(variables);
		if (t) {
			const { createTeamEnvironment: e } = await gql(
				"mutation($n: String!, $t: ID!, $v: String!) { createTeamEnvironment(name: $n, teamID: $t, variables: $v) { id name variables } }",
				{ n: name, t: t.id, v: vars },
			);
			return { environment: { id: e.id, name: e.name, variables: JSON.parse(e.variables) }, team: t.name };
		}
		const { createUserEnvironment: e } = await gql(
			"mutation($n: String!, $v: String!) { createUserEnvironment(name: $n, variables: $v) { id name variables } }",
			{ n: name, v: vars },
		);
		return { environment: { id: e.id, name: e.name, variables: JSON.parse(e.variables) } };
	},

	async list_environments({ team } = {}) {
		await signedIn();
		const t = await teamOf(team);
		if (t) {
			const { team: found } = await gql("query($t: ID!) { team(teamID: $t) { teamEnvironments { id name variables } } }", { t: t.id });
			return { environments: found.teamEnvironments.map((e) => ({ id: e.id, name: e.name, variables: JSON.parse(e.variables) })), team: t.name };
		}
		const { me } = await gql("{ me { environments { id name variables } } }");
		return { environments: me.environments.map((e) => ({ id: e.id, name: e.name, variables: JSON.parse(e.variables) })) };
	},

	async list_workspaces() {
		await signedIn();
		const all = await teams();
		return { workspaces: [{ name: "personal", type: "personal" }, ...all.map((t) => ({ name: t.name, id: t.id, type: "team", role: t.myRole }))], current: currentWorkspace(all.map((t) => t.name)) };
	},

	async create_team({ name }) {
		await signedIn();
		const { createTeam } = await gql("mutation($n: String!) { createTeam(name: $n) { id name } }", { n: name });
		return { team: createTeam };
	},

	async switch_workspace({ name }) {
		await signedIn();
		const all = await teams();
		const wanted = /^(personal|personal workspace|\u4E2A\u4EBA\u5DE5\u4F5C\u533A)$/i.test(name) ? "personal" : name;
		if (wanted !== "personal" && !all.some((t) => t.name === name)) {
			throw new Error(`no workspace ${name}: must be one of personal, ${all.map((t) => t.name).join(", ")}`);
		}
		// Give the page the moment it needs to show the workspace menu after it starts.
		await wait(500);
		await switchWorkspace(name, all.map((t) => t.name));
		return { current: currentWorkspace(all.map((t) => t.name)) };
	},

	async create_mock_server({ name, collection, delayInMs = 0, isPublic = true, team }) {
		await signedIn();
		const t = await teamOf(team);
		const target = await findCollection(collection, t);
		const input = { name, collectionID: target.id, workspaceType: t ? "TEAM" : "USER", delayInMs, isPublic };
		if (t) input.workspaceID = t.id;
		const { createMockServer: m } = await gql(
			"mutation($i: CreateMockServerInput!) { createMockServer(input: $i) { id name serverUrlPathBased isActive isPublic delayInMs } }",
			{ i: input },
		);
		return { mockServer: { id: m.id, name: m.name, url: m.serverUrlPathBased, isActive: m.isActive, isPublic: m.isPublic, delayInMs: m.delayInMs, collection: target.path } };
	},

	async delete_collection({ collection, team }) {
		await signedIn();
		const t = await teamOf(team);
		const target = await findCollection(collection, t);
		const mutation = t
			? "mutation($id: ID!) { deleteCollection(collectionID: $id) }"
			: "mutation($id: ID!) { deleteUserCollection(userCollectionID: $id) }";
		const result = await gql(mutation, { id: target.id });
		const deleted = t ? result.deleteCollection : result.deleteUserCollection;
		if (!deleted) throw new Error(`could not delete the collection ${target.path}`);
		return { deleted: { id: target.id, collection: target.path, requests: target.requests.length }, ...(t ? { team: t.name } : {}) };
	},

	async delete_environment({ environment, team }) {
		await signedIn();
		const t = await teamOf(team);
		let list;
		if (t) {
			const { team: found } = await gql("query($t: ID!) { team(teamID: $t) { teamEnvironments { id name } } }", { t: t.id });
			list = found.teamEnvironments;
		} else {
			list = (await gql("{ me { environments { id name } } }")).me.environments;
		}
		const found = list.find((e) => e.id === environment) || list.find((e) => e.name === environment);
		if (!found) throw new Error(`no environment ${environment}: must be one of ${list.map((e) => e.name).join(", ") || "(none)"}`);
		const result = t
			? (await gql("mutation($id: ID!) { deleteTeamEnvironment(id: $id) }", { id: found.id })).deleteTeamEnvironment
			: (await gql("mutation($id: ID!) { deleteUserEnvironment(id: $id) }", { id: found.id })).deleteUserEnvironment;
		if (!result) throw new Error(`could not delete the environment ${found.name}`);
		return { deleted: { id: found.id, environment: found.name }, ...(t ? { team: t.name } : {}) };
	},

	async read_history({ limit = 20 } = {}) {
		await signedIn();
		const take = Math.max(1, Math.min(100, Number(limit) || 20));
		const { me } = await gql("query($n: Int) { me { RESTHistory(take: $n) { id request responseMetadata isStarred executedOn } } }", { n: take });
		return {
			history: me.RESTHistory.map((h) => {
				const meta = JSON.parse(h.responseMetadata || "{}");
				return { id: h.id, ...summary(h.request), status: meta.statusCode ?? null, durationMs: meta.duration ?? null, starred: h.isStarred, at: h.executedOn };
			}),
		};
	},
};

window.hoppscotchDopame = { openNewWindow, gql, send, signedIn, buildRequest, collectionTree, flatten, handlers };

import("acde:actions")
	.then((module) => {
		const actions = module.actions || module.default;
		if (!actions?.handle) return;
		// The runtime wants { ok, output } or { error: { code, message } }.
		for (const [name, run] of Object.entries(handlers)) {
			actions.handle(name, async (args) => {
				try {
					return { ok: true, output: await run(args || {}) };
				} catch (error) {
					const message = String(error?.message || error);
					const code = /must be one of|is required|no collection|no environment|no team|no workspace/.test(message) ? "invalid_args" : "failed";
					return { error: { code, message } };
				}
			});
		}
	})
	.catch(() => {
		// outside Dopame OS (a plain browser on the backend's port) there are no actions
	});
