// Names the icon-only buttons of the web app for assistive technology and for the system agent.
//
// scripts/build.mjs copies this file into web/ as dopame-a11y.js and adds it to the page.
//
// Hoppscotch draws many buttons as an icon with a tooltip (v-tippy). The tooltip text is the
// only text those buttons have: the tooltip library takes the title attribute away, so the
// button has no accessible name and shows up as a bare "button" in the accessibility tree. This
// script gives such a button an aria-label equal to its tooltip text. It never changes a
// button that has a name, and never changes how the page looks or works.

const plain = (content) => {
	if (typeof content === "function") return "";
	if (content instanceof Element) return (content.textContent || "").replace(/\s+/g, " ").trim();
	const holder = document.createElement("div");
	holder.innerHTML = String(content ?? "");
	// "Support <kbd>?</kbd>": the shortcut is not part of the name
	holder.querySelectorAll("kbd").forEach((k) => k.remove());
	return (holder.textContent || "").replace(/\s+/g, " ").trim();
};

const hasName = (el) => {
	if (el.hasAttribute("data-dopame-label")) return false; // our own label: refreshed below
	const label = (el.getAttribute("aria-label") || "").trim();
	if (label && label.toLowerCase() !== "button") return true;
	if ((el.getAttribute("aria-labelledby") || "").trim()) return true;
	if ((el.getAttribute("title") || "").trim()) return true;
	if ((el.textContent || "").trim()) return true;
	if (el.labels && el.labels.length && [...el.labels].some((l) => (l.textContent || "").trim())) return true;
	if ((el.getAttribute("placeholder") || "").trim()) return true;
	return !!el.querySelector('img[alt]:not([alt=""]), svg title');
};

const SELECTOR = 'button, [role="button"], a[href], input:not([type="hidden"]), textarea, select';

const nameThem = () => {
	for (const el of document.querySelectorAll(SELECTOR)) {
		if (!hasName(el)) {
			const text = plain(el._tippy?.props?.content);
			if (text) {
				// The "+" that opens a request tab has the tooltip "New", the same as the text button that
				// makes a collection; name it for what it does so the two can be told apart.
				el.setAttribute("aria-label", text === "New" ? "New tab" : text);
				el.setAttribute("data-dopame-label", "");
			}
		}
	}
};

let timer = null;
const later = () => {
	clearTimeout(timer);
	timer = setTimeout(nameThem, 250);
};

new MutationObserver(later).observe(document.body, { childList: true, subtree: true });
later();
