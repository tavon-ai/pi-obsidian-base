// Open the session's Coding project as a vault in the Bases side pane.
import { Button } from "@earendil-works/elanor-react";
import { type WorkspaceId, withAbortSignal } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { Files } from "@earendil-works/pi-roam/v1/files";
import { useAction, useHeld, useLocate, useMessages, type ViewRoute } from "@earendil-works/pi-roam/v1/web";
import { useNearestDefaults } from "@earendil-works/pi-roam/v1/web/sessions";
import type { SidePartProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useMemo, useState } from "react";
import { vaultFilePath } from "./base-file.ts";
import { BaseScreen } from "./base-screen.tsx";
import styles from "./bases.module.css";
import { Choice } from "./choice.tsx";
import { messages } from "./messages.ts";
import type { BaseRoute } from "./route.ts";
import { Vault } from "./vault.ts";
import { indexVault, type VaultIndex } from "./vault-model.ts";

/** Show the project vault beside Chat without changing the session's location. */
export function BasesPane({ session, route }: SidePartProps<BaseRoute>) {
	const { t } = useMessages(messages);
	const located = useLocate({ kind: "workspace", workspace: session });
	const project = located.kind === "ready" ? located.path.findLast((row) => row.kind === Project.name) : undefined;
	return (
		<section className={styles.pane} data-bases-pane="" aria-label={t("title")}>
			{located.kind === "loading" ? (
				<output className={styles.inset}>{t("loading")}</output>
			) : located.kind === "failed" ? (
				<p className={styles.inset} role="alert">
					{located.error}
				</p>
			) : located.kind !== "ready" ? (
				<p className={styles.inset}>{t("unavailable")}</p>
			) : project === undefined ? (
				<p className={styles.inset}>{t("noProject")}</p>
			) : (
				<ProjectVault
					key={`${session}:${project.workspace}`}
					project={project.workspace}
					workspace={session}
					route={route}
				/>
			)}
		</section>
	);
}

function ProjectVault({
	project,
	workspace,
	route,
}: {
	readonly project: WorkspaceId;
	readonly workspace: WorkspaceId;
	readonly route: ViewRoute<BaseRoute>;
}) {
	const { t } = useMessages(messages);
	const nearest = useNearestDefaults(project);
	if (nearest.kind === "loading") return <output className={styles.inset}>{t("loading")}</output>;
	if (nearest.kind === "failed")
		return (
			<p className={styles.inset} role="alert">
				{nearest.error}
			</p>
		);
	const location = nearest.kind === "ready" && nearest.home === project ? nearest.defaults?.location : undefined;
	return location?.kind !== "folder" ? (
		<p className={styles.inset}>{t("noFolder")}</p>
	) : (
		<VaultScreen
			key={`${location.location.machine}:${location.location.folder}`}
			workspace={workspace}
			machine={location.location.machine}
			folder={location.location.folder}
			route={route}
		/>
	);
}

type Scan =
	| { readonly kind: "ready"; readonly index: VaultIndex }
	| { readonly kind: "failed"; readonly error: string };

function VaultScreen({
	workspace,
	machine,
	folder,
	route,
}: {
	readonly workspace: WorkspaceId;
	readonly machine: MachineId;
	readonly folder: string;
	readonly route: ViewRoute<BaseRoute>;
}) {
	const { t } = useMessages(messages);
	const held = useHeld(Vault, { workspace, machine }, []);
	const fileHeld = useHeld(Files, { workspace, machine }, ["access"]);
	const vault = held.kind === "ready" ? held.held.plain : undefined;
	const { overlap } = useAction(vault);
	const [generation, setGeneration] = useState(0);
	const [scan, setScan] = useState<{
		readonly generation: number;
		readonly vault: NonNullable<typeof vault>;
		readonly result: Scan;
	}>();
	useEffect(() => {
		if (vault === undefined) return;
		const request = new AbortController();
		void overlap((ctx) => vault.scan({ folder }, withAbortSignal(request.signal, ctx))).then((result) => {
			if (request.signal.aborted) return;
			if (result.kind === "done")
				setScan({ generation, vault, result: { kind: "ready", index: indexVault(result.value) } });
			else if (result.kind === "failed")
				setScan({ generation, vault, result: { kind: "failed", error: result.error } });
		});
		return () => request.abort();
	}, [folder, generation, overlap, vault]);
	const result = scan?.generation === generation && scan.vault === vault ? scan.result : undefined;
	const index = result?.kind === "ready" ? result.index : undefined;
	const bases = useMemo(
		() =>
			index === undefined
				? []
				: [...index.files]
						.filter(([relative]) => /\.base$/i.test(relative))
						.map(([value]) => ({ value, label: value }))
						.sort((a, b) => a.label.localeCompare(b.label)),
		[index],
	);
	const relative = route.value.kind === "base" ? route.value.names.join("/") : "";
	const found = index?.files.get(relative);
	const path = found === undefined ? undefined : vaultFilePath(folder, found.names);
	const access = fileHeld.kind === "ready" ? fileHeld.held.data.access.kind : undefined;
	const problem =
		held.kind === "failed"
			? held.error
			: fileHeld.kind === "failed"
				? fileHeld.error
				: held.kind === "unavailable"
					? (held.why ?? t("unavailable"))
					: fileHeld.kind === "unavailable"
						? (fileHeld.why ?? t("unavailable"))
						: result?.kind === "failed"
							? result.error
							: undefined;
	const picker = (
		<>
			{bases.length > 0 && (
				<Choice
					layout="toolbar"
					label={t("chooseBase")}
					value={found === undefined ? "" : relative}
					items={[{ value: "", label: t("chooseBase") }, ...bases]}
					onPick={(value) => {
						const file = index?.files.get(value);
						if (value !== relative)
							route.go(file === undefined ? { kind: "vault" } : { kind: "base", names: file.names });
					}}
				/>
			)}
			<Button
				hierarchy="secondary"
				density="compact"
				disabled={vault === undefined || result === undefined}
				onClick={() => setGeneration(generation + 1)}
			>
				{t("refresh")}
			</Button>
		</>
	);
	if (index !== undefined && fileHeld.kind === "ready" && path !== undefined && problem === undefined)
		return (
			<BaseScreen
				key={path}
				picker={picker}
				path={path}
				root={folder}
				relative={relative}
				vault={index}
				files={fileHeld.held.plain}
				draftKey={`${workspace}:${machine}:${path}`}
				writable={access === "use"}
			/>
		);
	return (
		<>
			<div className={styles.toolbar}>{picker}</div>
			{problem !== undefined ? (
				<p role="alert" className={styles.inset}>
					{problem}
				</p>
			) : index === undefined || fileHeld.kind !== "ready" ? (
				<output className={styles.inset}>{t("scanning")}</output>
			) : (
				<p className={styles.inset}>
					{relative ? t("cannotRead") : bases.length === 0 ? t("noBases") : t("chooseBase")}
				</p>
			)}
		</>
	);
}
