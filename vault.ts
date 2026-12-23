// The wire shape of a project vault snapshot: files and query metadata, not note bodies.
import { arr, int, method, obj, opt, Server, type Static, str, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { FilePath, FilesAdmitted } from "@earendil-works/pi-roam/v1/files";
import { basesPlugin } from "./plugin.ts";

const VaultFile = obj({
	names: arr(str()),
	size: int({ min: 0 }),
	modified: int({ min: 0 }),
	frontmatter: opt(str()),
	tags: arr(str()),
	links: arr(str()),
	embeds: arr(str()),
});

/** A candidate file; names are relative to the vault root. */
export type VaultFile = Static<typeof VaultFile>;

/** Permission-checked scan of a folder on a Pi Roam machine. */
export const Vault = basesPlugin.remote("vault", {
	version: 1,
	params: { workspace: WorkspaceId, machine: MachineId },
	hostAddress: () => Server(),
	admission: FilesAdmitted,
	methods: { scan: method(obj({ folder: FilePath }), arr(VaultFile)) },
});
