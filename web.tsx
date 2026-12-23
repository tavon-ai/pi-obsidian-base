// Register the standalone app; project and note storage remain with Pi Roam Files.
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, FolderIcon } from "@earendil-works/pi-roam/v1/web";
import { BasesScreen } from "./app.tsx";
import { messages } from "./messages.ts";
import { BasesApp } from "./plugin.ts";
import { baseRoute } from "./route.ts";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	appView(self, {
		id: BasesApp,
		title: messages.message("app"),
		icon: FolderIcon,
		component: BasesScreen,
		route: baseRoute,
	});
});
