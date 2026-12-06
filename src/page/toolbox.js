// The toolbox: four features Dopame OS adds to Hoppscotch, in a panel opened by the
// "工具箱 Toolbox" button at the bottom right of the window.
//
// scripts/build.mjs copies this file into web/ as dopame-toolbox.js and adds it to the page
// as a module script (acdev bundles it and keeps the acde:fs import external). It uses what
// actions.js puts on window.hoppscotchDopame (the GraphQL API and the request relay).
//
//   1. 本地回显 Local echo      a test endpoint on this computer that answers with the request
//                               it got (?status=, ?delay=); works offline.   (src/tools.js)
//   2. 导出/导入 Export/Import  all collections to a file in Downloads (acde:fs) and back.
//   3. 重复运行 Repeat runner   one request sent N times, with timing and status statistics.
//   4. 定时监控 Monitors        a request sent every N seconds by the backend, with uptime.
//
// Labels are in Chinese and English together, so they are the same in any window language.
// The look follows Hoppscotch's own (its colour variables, 12px Inter, 4px radius, accent
// colour, semibold buttons), so the panel also follows its light and dark themes.

const ECHO_URL = "http://acde.local/backend/dopame/echo";
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const hook = async () => {
	for (let i = 0; i < 200; i++) {
		if (window.hoppscotchDopame) return window.hoppscotchDopame;
		await wait(50);
	}
	throw new Error("Hoppscotch actions have not started");
};

// ---- a tiny DOM helper -------------------------------------------------------------------

const h = (tag, attrs = {}, ...children) => {
	const el = document.createElement(tag);
	for (const [key, value] of Object.entries(attrs)) {
		if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
		else if (value !== false && value !== undefined) el.setAttribute(key, value === true ? "" : value);
	}
	for (const child of children.flat()) if (child !== null && child !== undefined && child !== "") el.append(child);
	return el;
};

// Chinese on top, English small below (buttons and tabs); the accessible name stays
// "中文 English" in one line.
const two = (zh, en) => [h("span", { class: "zh" }, zh), h("span", { class: "en" }, en)];
// Chinese and English on one line (field labels).
const one = (zh, en) => h("span", {}, zh, " ", h("span", { class: "en" }, en));
const button = (zh, en, onclick, extra = "", label = `${zh} ${en}`) =>
	h("button", { class: `act ${extra}`.trim(), "aria-label": label, onclick }, two(zh, en));
const note = (zh, en) => h("p", { class: "note" }, zh, h("br"), h("span", { class: "en" }, en));

const css = `
#dopame-toolbox, #dopame-toolbox *, #dopame-toolbox-button, #dopame-toolbox-button * { box-sizing: border-box; }
#dopame-toolbox, #dopame-toolbox-button { font: 12px/1.4 "Inter Variable", Inter, system-ui, "Segoe UI", sans-serif; color: var(--secondary-color, #6b7280); }
#dopame-toolbox-button { position: fixed; right: 16px; bottom: 44px; z-index: 1000; height: 28px; padding: 0 10px; display: inline-flex; align-items: center; gap: 6px;
  border-radius: 4px; cursor: pointer; font-weight: 600; color: var(--secondary-dark-color, #111827); border: 1px solid var(--divider-dark-color, #e5e7eb);
  background: var(--primary-color, #fff); box-shadow: 0 1px 3px rgba(0,0,0,.12); }
#dopame-toolbox-button:hover, #dopame-toolbox-button[aria-expanded="true"] { background: var(--primary-light-color, #f9fafb); }
#dopame-toolbox-button svg { width: 14px; height: 14px; flex: none; }
#dopame-toolbox { position: fixed; right: 16px; bottom: 80px; z-index: 1000; width: min(560px, calc(100vw - 32px)); max-height: calc(100vh - 96px);
  display: flex; flex-direction: column; overflow: hidden; border: 1px solid var(--divider-dark-color, #e5e7eb); border-radius: 8px;
  background: var(--primary-color, #fff); box-shadow: 0 20px 25px -5px rgba(0,0,0,.15), 0 8px 10px -6px rgba(0,0,0,.1); }
#dopame-toolbox[hidden] { display: none; }
#dopame-toolbox .en { font-size: 10px; font-weight: 500; opacity: .75; }
#dopame-toolbox .tabs { flex: none; display: grid; grid-template-columns: repeat(4, 1fr); border-bottom: 1px solid var(--divider-color, #f3f4f6); }
#dopame-toolbox .tabs button { min-width: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px; padding: 7px 4px 5px;
  border: 0; border-bottom: 2px solid transparent; background: none; cursor: pointer; color: inherit; line-height: 1.25; }
#dopame-toolbox .tabs button:hover { background: var(--primary-light-color, #f9fafb); color: var(--secondary-dark-color, #111827); }
#dopame-toolbox .tabs button[aria-selected="true"] { border-bottom-color: var(--accent-color, #6366f1); color: var(--accent-color, #6366f1); }
#dopame-toolbox .tabs .zh { font-size: 12px; font-weight: 600; white-space: nowrap; }
#dopame-toolbox .tabs .en { white-space: nowrap; }
#dopame-toolbox .page { flex: 1 1 auto; min-height: 0; overflow: auto; padding: 12px 16px 16px; display: flex; flex-direction: column; gap: 10px; }
#dopame-toolbox .page[hidden] { display: none; }
#dopame-toolbox .page > * { flex: none; }
#dopame-toolbox .note { margin: 0; font-size: 12px; line-height: 1.5; }
#dopame-toolbox label { display: flex; flex-direction: column; justify-content: flex-end; gap: 4px; min-width: 0; font-weight: 600; font-size: 12px; }
#dopame-toolbox label .en { font-weight: 500; }
#dopame-toolbox input, #dopame-toolbox select, #dopame-toolbox textarea { width: 100%; min-width: 0; font: inherit; color: var(--secondary-dark-color, #111827);
  border: 1px solid var(--divider-dark-color, #e5e7eb); border-radius: 4px; background: var(--primary-light-color, #f9fafb); }
#dopame-toolbox input, #dopame-toolbox select { height: 32px; padding: 0 8px; }
#dopame-toolbox textarea { min-height: 56px; padding: 6px 8px; resize: vertical; }
#dopame-toolbox input:focus, #dopame-toolbox select:focus, #dopame-toolbox textarea:focus { outline: none; border-color: var(--accent-color, #6366f1); }
#dopame-toolbox input[readonly] { font-family: ui-monospace, Consolas, monospace; font-size: 11px; }
#dopame-toolbox .row { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; align-items: end; }
#dopame-toolbox .row.three { grid-template-columns: 96px minmax(0, 1fr) minmax(0, 1fr); }
#dopame-toolbox .row.method { grid-template-columns: 112px minmax(0, 1fr); }
#dopame-toolbox .actions { display: flex; flex-wrap: wrap; gap: 8px; }
#dopame-toolbox .act { min-height: 34px; padding: 4px 14px; display: inline-flex; flex-direction: column; align-items: center; justify-content: center; gap: 0; line-height: 1.25;
  border-radius: 4px; cursor: pointer; border: 1px solid var(--divider-dark-color, #e5e7eb); background: var(--primary-light-color, #f9fafb); color: var(--secondary-dark-color, #111827); }
#dopame-toolbox .act:hover { background: var(--primary-dark-color, #f3f4f6); }
#dopame-toolbox .act .zh { font-size: 12px; font-weight: 600; white-space: nowrap; }
#dopame-toolbox .act .en { white-space: nowrap; }
#dopame-toolbox .act.main { background: var(--accent-color, #6366f1); border-color: transparent; color: var(--accent-contrast-color, #fff); }
#dopame-toolbox .act.main:hover { background: var(--accent-dark-color, #4f46e5); }
#dopame-toolbox .act.main .en { opacity: .85; }
#dopame-toolbox .foot { flex: none; display: flex; align-items: center; gap: 10px; padding: 8px 16px; border-top: 1px solid var(--divider-color, #f3f4f6); }
#dopame-toolbox .foot .status { flex: 1 1 auto; min-width: 0; }
#dopame-toolbox .status { margin: 0; min-height: 0; font-size: 12px; }
#dopame-toolbox .status:empty, #dopame-toolbox pre:empty { display: none; }
#dopame-toolbox pre { margin: 0; padding: 8px; max-height: 200px; overflow: auto; white-space: pre-wrap; word-break: break-all; font: 11px/1.5 ui-monospace, Consolas, monospace;
  color: var(--secondary-dark-color, #111827); border: 1px solid var(--divider-dark-color, #e5e7eb); border-radius: 4px; background: var(--primary-light-color, #f9fafb); }
#dopame-toolbox .list { display: flex; flex-direction: column; gap: 8px; }
#dopame-toolbox .monitor { display: flex; flex-direction: column; gap: 4px; padding: 8px 10px; border: 1px solid var(--divider-dark-color, #e5e7eb); border-radius: 6px; }
#dopame-toolbox .monitor strong { color: var(--secondary-dark-color, #111827); font-size: 12px; }
#dopame-toolbox .monitor .url { overflow-wrap: anywhere; font-size: 11px; }
#dopame-toolbox .monitor .actions { margin-top: 2px; }
#dopame-toolbox .ok { color: #10b981; } #dopame-toolbox .bad { color: #ef4444; }
`;

const api = (path, init) =>
	fetch(`/backend/dopame/${path}`, init).then(async (r) => {
		const body = await r.json();
		if (!r.ok) throw new Error(body.error || r.statusText);
		return body;
	});

const pad = (n) => String(n).padStart(2, "0");
const stamp = () => {
	const d = new Date();
	return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
};

const parseHeaders = (text) =>
	Object.fromEntries(
		String(text || "")
			.split(/\r?\n/)
			.map((line) => line.match(/^\s*([^:\s][^:]*?)\s*:\s*(.*)$/))
			.filter(Boolean)
			.map((m) => [m[1], m[2]]),
	);

const pretty = (text) => {
	try {
		return JSON.stringify(JSON.parse(text), null, 2);
	} catch {
		return text;
	}
};

const field = (label, control) => h("label", {}, label, control);

// ---- 1. local echo -----------------------------------------------------------------------

const echoPage = () => {
	const method = h("select", { id: "echo-method" }, ...["GET", "POST", "PUT", "PATCH", "DELETE"].map((m) => h("option", { value: m }, m)));
	const status = h("select", { id: "echo-status" }, ...[200, 201, 400, 401, 404, 429, 500, 503].map((s) => h("option", { value: s }, String(s))));
	const delay = h("input", { id: "echo-delay", type: "number", min: 0, max: 10000, value: 0 });
	const message = h("p", { class: "status", "aria-live": "polite" });
	const out = h("pre", { "aria-label": "回显结果 Echo result" });
	const url = () => {
		const q = new URLSearchParams();
		if (status.value !== "200") q.set("status", status.value);
		if (Number(delay.value) > 0) q.set("delay", String(Math.min(10000, Number(delay.value))));
		return q.size ? `${ECHO_URL}?${q}` : ECHO_URL;
	};
	const shown = h("input", { readonly: true, "aria-label": "回显地址 Echo URL", value: ECHO_URL });
	const refresh = () => (shown.value = url());
	status.addEventListener("change", refresh);
	delay.addEventListener("input", refresh);
	return h(
		"div",
		{ class: "page" },
		note("本机的测试地址：收到什么请求就原样返回，不用联网。把它填进请求栏即可。", "A test URL on this computer: it answers with the request it got, offline."),
		shown,
		h("div", { class: "row three" }, field(one("方法", "Method"), method), field(one("返回状态码", "Status"), status), field(one("延迟(毫秒)", "Delay (ms)"), delay)),
		h("div", { class: "actions" },
			button("复制地址", "Copy URL", async () => {
				try { await navigator.clipboard.writeText(url()); message.textContent = "已复制 Copied"; } catch { shown.select(); message.textContent = "请按 Ctrl+C 复制 Press Ctrl+C to copy"; }
			}),
			button("填入请求栏", "Use in request bar", () => {
				// the request bar is a text editor: select what is in it and type the address
				const bar = [...document.querySelectorAll('[role="textbox"], [contenteditable="true"], input')].find((el) => !el.closest("#dopame-toolbox") && /url/i.test(el.getAttribute("aria-label") || el.getAttribute("placeholder") || ""));
				if (!bar) return void (message.textContent = "找不到请求栏 The request bar is not on this page");
				bar.focus();
				document.execCommand("selectAll", false);
				document.execCommand("insertText", false, url());
				message.textContent = "已填入请求栏 Put in the request bar";
			}),
			button("试一下", "Try it", async () => {
				message.textContent = "发送中… Sending…";
				try {
					// a GET unless another method is picked; the others carry a small JSON body
					const withBody = method.value !== "GET";
					const r = await (await hook()).send({ method: method.value, url: url(), headers: withBody ? { "content-type": "application/json" } : {}, body: withBody ? { hello: "dopame" } : undefined });
					message.textContent = `${r.status} ${r.statusText} · ${r.durationMs} ms`;
					out.textContent = pretty(r.body) || "(empty)";
				} catch (error) { message.textContent = String(error.message || error); }
			}, "main"),
		),
		message,
		out,
	);
};

// ---- 2. export / import ------------------------------------------------------------------

const exportPage = () => {
	const message = h("p", { class: "status", "aria-live": "polite" });
	const files = h("select", { id: "import-file", "aria-label": "要导入的文件 File to import" });
	let fs = null;
	const roots = ["downloads", "private"];

	const getFs = async () => {
		if (fs) return fs;
		fs = (await import("acde:fs")).fs;
		return fs;
	};
	const countCollections = (list) => list.reduce((n, c) => n + 1 + countCollections(c.folders || []), 0);

	const refreshFiles = async () => {
		files.replaceChildren();
		try {
			const f = await getFs();
			for (const root of roots) {
				const { entries } = await f.list(root, "").catch(() => ({ entries: [] }));
				for (const entry of entries) {
					if (entry.kind === "file" && /^hoppscotch-.*\.json$/i.test(entry.name)) files.append(h("option", { value: `${root}/${entry.name}` }, `${root === "downloads" ? "下载 Downloads" : "应用 App"}/${entry.name}`));
				}
			}
		} catch (error) { message.textContent = String(error.message || error); }
		if (!files.children.length) files.append(h("option", { value: "" }, "（没有文件 No files）"));
	};

	const exportAll = async () => {
		message.textContent = "导出中… Exporting…";
		try {
			const { gql } = await hook();
			const { exportUserCollectionsToJSON: out } = await gql("query { exportUserCollectionsToJSON(collectionType: REST) { exportedCollection } }");
			const list = JSON.parse(out.exportedCollection);
			const name = `hoppscotch-collections-${stamp()}.json`;
			const f = await getFs();
			let where = "downloads";
			try { await f.writeFile("downloads", name, JSON.stringify(list, null, 2)); } catch { where = "private"; await f.writeFile("private", name, JSON.stringify(list, null, 2), { mkdirs: true }); }
			message.textContent = `已导出 ${countCollections(list)} 个集合到 ${where === "downloads" ? "下载" : "应用目录"}/${name}  Exported ${countCollections(list)} collections to ${where}/${name}`;
			await refreshFiles();
			files.value = `${where}/${name}`;
		} catch (error) { message.textContent = `导出失败 Export failed: ${error.message || error}`; }
	};

	const importText = async (text, label) => {
		const list = JSON.parse(text);
		if (!Array.isArray(list)) throw new Error("不是集合文件 Not a collections file");
		const { gql } = await hook();
		await gql("mutation($j: String!) { importUserCollectionsFromJSON(jsonString: $j, reqType: REST) { exportedCollection } }", { j: JSON.stringify(list) });
		message.textContent = `已导入 ${countCollections(list)} 个集合（${label}）  Imported ${countCollections(list)} collections (${label})`;
	};

	const importSelected = async () => {
		if (!files.value) return void (message.textContent = "先导出，或选择文件 Export first, or choose a file");
		try {
			const [root, ...rest] = files.value.split("/");
			const { text } = await (await getFs()).readText(root, rest.join("/"));
			await importText(text, rest.join("/"));
		} catch (error) { message.textContent = `导入失败 Import failed: ${error.message || error}`; }
	};

	const choose = async () => {
		try {
			const [handle] = await window.showOpenFilePicker({ types: [{ description: "JSON", accept: { "application/json": [".json"] } }] });
			await importText(await (await handle.getFile()).text(), handle.name);
		} catch (error) {
			if (error?.name !== "AbortError") message.textContent = `导入失败 Import failed: ${error.message || error}`;
		}
	};

	const page = h(
		"div",
		{ class: "page" },
		note("把全部集合（含请求）存成一个文件放进「下载」文件夹，也可以从文件再导入，用来备份或换电脑。", "Save all collections with their requests to a file in Downloads, and import them back: for backups and moving."),
		h("div", { class: "actions" }, button("导出全部集合", "Export all collections", exportAll, "main")),
		field(one("从文件导入", "Import from file"), files),
		h("div", { class: "actions" },
			button("导入所选文件", "Import the selected file", importSelected),
			button("选择其他文件…", "Choose another file…", choose)),
		message,
	);
	page.refresh = refreshFiles;
	return page;
};

// ---- 3. repeat runner --------------------------------------------------------------------

const runnerPage = () => {
	const method = h("select", { id: "run-method" }, ...["GET", "POST", "PUT", "PATCH", "DELETE"].map((m) => h("option", { value: m }, m)));
	const url = h("input", { id: "run-url", value: ECHO_URL, "aria-label": "地址 URL" });
	const headers = h("textarea", { id: "run-headers", rows: 2, placeholder: "Name: value" });
	const body = h("textarea", { id: "run-body", rows: 2 });
	const count = h("input", { id: "run-count", type: "number", min: 1, max: 200, value: 5 });
	const gap = h("input", { id: "run-gap", type: "number", min: 0, max: 5000, value: 100 });
	const none = () => h("option", { value: "" }, "（不载入 none）");
	const saved = h("select", { id: "run-saved", "aria-label": "已保存的请求 Saved requests" }, none());
	const message = h("p", { class: "status", "aria-live": "polite" });
	const stats = h("pre", { "aria-label": "统计 Statistics" });
	let requests = [];
	let stop = false;
	let running = false;

	const load = async () => {
		try {
			const { collectionTree, flatten, signedIn } = await hook();
			await signedIn();
			requests = flatten(await collectionTree(null)).flatMap((c) => c.requests.map((r) => ({ ...r, path: `${c.path}/${r.name}` })));
			saved.replaceChildren(none(), ...requests.map((r, i) => h("option", { value: i }, `${r.method} ${r.path}`)));
		} catch { /* not signed in */ }
	};
	saved.addEventListener("change", () => {
		const r = requests[Number(saved.value)];
		if (!r) return;
		method.value = r.method;
		url.value = r.url;
		headers.value = r.headers.map((x) => `${x.key}: ${x.value}`).join("\n");
		body.value = r.body || "";
	});

	const percentile = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
	const show = (results, total) => {
		const times = results.map((r) => r.ms).sort((a, b) => a - b);
		const ok = results.filter((r) => r.ok).length;
		const codes = {};
		for (const r of results) codes[r.status || "error"] = (codes[r.status || "error"] || 0) + 1;
		stats.textContent = results.length
			? [
					`完成 Done: ${results.length}/${total}   成功 OK: ${ok}   失败 Failed: ${results.length - ok}`,
					`最短 Min: ${times[0]} ms   平均 Avg: ${Math.round(times.reduce((a, b) => a + b, 0) / times.length)} ms   最长 Max: ${times[times.length - 1]} ms   P95: ${percentile(times, 95)} ms`,
					`状态码 Status: ${Object.entries(codes).map(([c, n]) => `${c}×${n}`).join("  ")}`,
				].join("\n")
			: "";
	};

	const run = async () => {
		if (running) return;
		running = true;
		stop = false;
		const total = Math.max(1, Math.min(200, Number(count.value) || 1));
		const results = [];
		const { send } = await hook();
		for (let i = 0; i < total && !stop; i++) {
			const started = performance.now();
			try {
				const r = await send({ method: method.value, url: url.value, headers: parseHeaders(headers.value), body: body.value || undefined });
				results.push({ status: r.status, ms: Math.round(performance.now() - started), ok: r.status >= 200 && r.status < 400 });
			} catch {
				results.push({ status: 0, ms: Math.round(performance.now() - started), ok: false });
			}
			show(results, total);
			message.textContent = `运行中… Running… ${results.length}/${total}`;
			if (Number(gap.value) > 0 && i < total - 1) await wait(Math.min(5000, Number(gap.value)));
		}
		message.textContent = stop ? "已停止 Stopped" : "完成 Finished";
		running = false;
	};

	const page = h(
		"div",
		{ class: "page" },
		note("把一个请求连续发 N 次，看成功率和耗时（简单的压力或稳定性测试）。", "Send one request N times and see the success rate and timing."),
		field(one("载入已保存的请求", "Load a saved request"), saved),
		h("div", { class: "row method" }, field(one("方法", "Method"), method), field(one("地址", "URL"), url)),
		field(one("请求头（每行 名称: 值）", "Headers (Name: value per line)"), headers),
		field(one("请求体", "Body"), body),
		h("div", { class: "row" }, field(one("次数", "Times"), count), field(one("间隔(毫秒)", "Gap (ms)"), gap)),
		h("div", { class: "actions" },
			button("开始运行", "Run", run, "main"),
			button("停止", "Stop", () => { stop = true; })),
		message,
		stats,
	);
	page.refresh = load;
	return page;
};

// ---- 4. monitors -------------------------------------------------------------------------

const monitorPage = () => {
	const name = h("input", { id: "mon-name", "aria-label": "名称 Name" });
	const method = h("select", { id: "mon-method" }, ...["GET", "POST", "HEAD"].map((m) => h("option", { value: m }, m)));
	const url = h("input", { id: "mon-url", value: ECHO_URL, "aria-label": "监控地址 Monitor URL" });
	const every = h("input", { id: "mon-every", type: "number", min: 5, max: 86400, value: 60 });
	const message = h("p", { class: "status", "aria-live": "polite" });
	const list = h("div", { class: "list" });

	const draw = (monitors) => {
		list.replaceChildren(
			...(monitors.length
				? monitors.map((m) =>
						h("div", { class: "monitor", "data-monitor": m.name },
							h("strong", {}, m.name),
							h("span", { class: "url" }, `${m.method} ${m.url} · 每 ${m.everySec} 秒 every ${m.everySec}s`),
							h("span", { class: m.last ? (m.last.ok ? "ok" : "bad") : "" },
								m.last
									? `${m.last.ok ? "正常 UP" : "异常 DOWN"} · ${m.last.status || m.last.error} · ${m.last.ms} ms · 可用率 Uptime ${m.uptime}% (${m.results.length})`
									: "还没有检查 Not checked yet"),
							h("div", { class: "actions" },
								button("立即检查", "Check now", async () => { await api(`monitors/${m.id}/run`, { method: "POST" }); refresh(); }, "", `立即检查 Check now ${m.name}`),
								button("删除", "Delete", async () => { await api(`monitors/${m.id}`, { method: "DELETE" }); refresh(); }, "", `删除 Delete ${m.name}`))))
				: [note("还没有监控", "No monitors yet")]),
		);
	};
	const refresh = async () => {
		try { draw((await api("monitors")).monitors); } catch (error) { message.textContent = String(error.message || error); }
	};
	const add = async () => {
		try {
			await api("monitors", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: name.value || undefined, method: method.value, url: url.value, everySec: Number(every.value) }) });
			message.textContent = "已添加，之后由后端定时发送。 Added: the backend now sends it on schedule.";
			name.value = "";
			refresh();
		} catch (error) { message.textContent = `添加失败 Failed: ${error.message || error}`; }
	};

	const page = h(
		"div",
		{ class: "page" },
		note("每隔一段时间由后端自动发一次请求，记录是否正常和耗时（关掉这个面板也继续）。", "The backend sends a request on a schedule and records whether it is up and how long it took, also when this panel is closed."),
		field(one("名称", "Name"), name),
		h("div", { class: "row method" }, field(one("方法", "Method"), method), field(one("地址", "URL"), url)),
		field(one("间隔(秒，最少 5)", "Every (seconds, at least 5)"), every),
		h("div", { class: "actions" }, button("添加监控", "Add monitor", add, "main")),
		message,
		list,
	);
	page.refresh = refresh;
	return page;
};

// ---- the panel ---------------------------------------------------------------------------

const icon = () => {
	const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
	svg.setAttribute("viewBox", "0 0 24 24");
	svg.setAttribute("fill", "none");
	svg.setAttribute("stroke", "currentColor");
	svg.setAttribute("stroke-width", "2");
	svg.setAttribute("stroke-linecap", "round");
	svg.setAttribute("stroke-linejoin", "round");
	svg.setAttribute("aria-hidden", "true");
	// a toolbox: handle, body and the clasp line
	for (const d of ["M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2", "M3 8a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z", "M3 13h18"]) {
		const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
		path.setAttribute("d", d);
		svg.append(path);
	}
	return svg;
};

const start = () => {
	if (document.getElementById("dopame-toolbox-button")) return;
	document.head.append(h("style", {}, css));
	const pages = [
		[["本地回显", "Echo"], echoPage()],
		[["导出导入", "Export"], exportPage()],
		[["重复运行", "Runner"], runnerPage()],
		[["定时监控", "Monitors"], monitorPage()],
	];
	const tabs = h("div", { class: "tabs", role: "tablist" });
	// A second window of the app (acde:open, the "open" capability); acdev test cannot show one.
	const windowStatus = h("p", { class: "status", "aria-live": "polite" });
	const windowFoot = h("div", { class: "foot" },
		button("新窗口", "New window", async () => {
			windowStatus.textContent = "";
			try {
				await (await hook()).openNewWindow();
			} catch (error) {
				windowStatus.textContent = `这里打不开第二个窗口 A second window cannot be opened here: ${error?.message ?? error}`;
			}
		}),
		windowStatus);
	const panel = h("section", { id: "dopame-toolbox", role: "region", "aria-label": "工具箱 Toolbox panel", hidden: true }, tabs, ...pages.map(([, p]) => p), windowFoot);
	let timer = null;
	const select = (index) => {
		pages.forEach(([, p], i) => (p.hidden = i !== index));
		[...tabs.children].forEach((t, i) => t.setAttribute("aria-selected", String(i === index)));
		pages[index][1].refresh?.();
		clearInterval(timer);
		// the monitors page follows what the backend records
		if (index === 3) timer = setInterval(() => pages[3][1].refresh(), 5000);
	};
	pages.forEach(([[zh, en]], i) => tabs.append(h("button", { role: "tab", "aria-selected": "false", "aria-label": `${zh} ${en}`, onclick: () => select(i) }, two(zh, en))));
	const toggle = h("button", { id: "dopame-toolbox-button", "aria-expanded": "false", onclick: () => {
		panel.hidden = !panel.hidden;
		toggle.setAttribute("aria-expanded", String(!panel.hidden));
		if (panel.hidden) clearInterval(timer);
		else select(Number(panel.dataset.tab || 0));
	} }, icon(), "工具箱 Toolbox");
	tabs.addEventListener("click", (event) => {
		const i = [...tabs.children].indexOf(event.target.closest("button"));
		if (i >= 0) panel.dataset.tab = String(i);
	});
	document.body.append(panel, toggle);
	select(0);
};

if (document.body) start();
else document.addEventListener("DOMContentLoaded", start);
