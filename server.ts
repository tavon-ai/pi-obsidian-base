// Admit the vault scan exactly as Pi Roam Files admits a person on the project machine.
import { allow, constant, defineFacet, deny, invalid } from "@earendil-works/pi-roam/v1";
import { callerOfPrincipal, serveSelections, Things } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections, reachMachine } from "@earendil-works/pi-roam/v1/server/environments";
import { foldersNow, PlaceFoldersOf, placeAccess, reachablePath } from "@earendil-works/pi-roam/v1/server/files";
import { Projects } from "./projects.ts";
import { Vault } from "./vault.ts";
import { scanVault } from "./vault-scan.ts";

export default defineFacet((host) => {
	serveSelections(host, [Projects]);
	host.serve(
		Vault,
		({ workspace, machine }, _principal, { access }, self) => {
			const things = self.get(Things, {});
			const machines = self.registry(MachineConnections);
			const place = access === "read" ? self.get(PlaceFoldersOf, { workspace, machine }) : undefined;
			return {
				scan: async ({ folder }, ctx) => {
					const reach =
						place === undefined
							? ({ kind: "use" } as const)
							: ({ kind: "read", folders: await foldersNow(place, ctx) } as const);
					const at = await reachMachine(things, machines.value, workspace, machine, ctx);
					if (at === undefined) throw invalid("args", "tavonai.bases: Couldn't reach the project machine.");
					const root = await reachablePath(at, reach, workspace, folder, ctx);
					if (root !== folder)
						throw invalid("args", "tavonai.bases: The vault folder moved or is a symbolic link.");
					return scanVault(
						at.env,
						root,
						(path, context) => reachablePath(at, reach, workspace, path, context),
						ctx,
					);
				},
			};
		},
		{
			admit: (params, principal, self) => {
				const caller = callerOfPrincipal(principal);
				if (caller.kind !== "person") return constant(deny("Only people can scan a vault."));
				return self.derive([placeAccess(params, caller, self)], ([access]) =>
					access.kind === "none"
						? deny(access.denial.text, access.denial.message)
						: allow({ access: access.kind }),
				);
			},
		},
	);
});
