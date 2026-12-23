// The Coding projects the person can select in the Bases app.
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { basesPlugin } from "./plugin.ts";

/** A paged list of visible Coding projects below Global. */
export const Projects = basesPlugin.selection("projects", {
	kinds: [Project],
	depth: "below",
	sort: [{ by: "name", dir: "asc" }],
});
