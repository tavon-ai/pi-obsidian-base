// Names owned by the Bases plugin.
import { plugin } from "@earendil-works/pi-roam/v1";

/** Makes the plugin's names on all hosts. */
export const basesPlugin = plugin("tavonai.bases");

/** The project Bases app. */
export const BasesApp = basesPlugin.app("app");
