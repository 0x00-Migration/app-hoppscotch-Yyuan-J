// Starts the web app once the app's backend is ready for it (scripts/build.mjs puts this
// script in web/index.html in place of the web app's own module script).
//
// On its very first start the Hoppscotch backend writes its configuration and starts again
// to read it (src/server.js). A page that starts meanwhile loses its first requests and
// its live connection, and the web app does not recover from that: it shows a signed-out,
// unsynced state until it is opened again. /backend/__ready answers {"ready":true} only
// from a backend that stays, so the web app starts against that one.
(() => {
	const script = document.currentScript;
	const entry = script.dataset.entry;
	const start = () => {
		const module = document.createElement("script");
		module.type = "module";
		module.crossOrigin = "";
		module.src = entry;
		document.head.appendChild(module);
	};
	const began = Date.now();
	const check = () =>
		fetch("/backend/__ready", { cache: "no-store" })
			.then((response) => response.json())
			.then((state) => (state.ready ? start() : retry()))
			.catch(retry);
	// Never wait forever: after a minute start anyway and let the web app show its error.
	const retry = () => (Date.now() - began > 60000 ? start() : setTimeout(check, 250));
	check();
})();
