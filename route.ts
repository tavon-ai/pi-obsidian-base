// The side pane's route piece locates a base by vault-relative file names, never a machine's absolute path.
import type { RouteShape } from "@earendil-works/pi-roam/v1/web";

export type BaseRoute = { readonly kind: "vault" } | { readonly kind: "base"; readonly names: readonly string[] };

/** Read and write the app's shareable file selection. */
export const baseRoute: RouteShape<BaseRoute> = {
	parse: (piece) => {
		if (piece.length === 0) return { value: { kind: "vault" }, inner: [] };
		if (piece[0] !== "~base" || piece.length < 2) return undefined;
		try {
			const names = piece.slice(1).map((part) => decodeURIComponent(part));
			if (
				names.some((name) => name === "" || name === "." || name === ".." || /[/\0]/.test(name)) ||
				!/\.base$/i.test(names.at(-1) ?? "")
			)
				return undefined;
			return { value: { kind: "base", names }, inner: [] };
		} catch {
			return undefined;
		}
	},
	format: (route) => (route.kind === "vault" ? [] : ["~base", ...route.names.map(encodeURIComponent)]),
};
