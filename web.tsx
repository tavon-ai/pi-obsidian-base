// Register Bases in the same Coding session pane menu as Files.
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { plugin, ViewAgendaIcon } from "@earendil-works/pi-roam/v1/web";
import { SessionParts, sidePart } from "@earendil-works/pi-roam/v1/web/transcript";
import { BasesPane } from "./bases-pane.tsx";
import { messages } from "./messages.ts";
import { basesPlugin } from "./plugin.ts";
import { type BaseRoute, baseRoute } from "./route.ts";

const Bases = plugin(basesPlugin.name).sidePart<BaseRoute>("pane");

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	self.contribute(SessionParts, [
		sidePart({
			token: Bases,
			title: messages.message("title"),
			icon: ViewAgendaIcon,
			component: BasesPane,
			route: baseRoute,
			// Like Files, keep the index and scroll position when another tab shows.
			keepMounted: true,
		}),
	]);
});
