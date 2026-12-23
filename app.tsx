// Choose a Coding project and open a vault snapshot with the reader's machine access.
import { Button } from "@earendil-works/elanor-react";
import { PI_WORKSPACE, type WorkspaceId, withAbortSignal } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { Files } from "@earendil-works/pi-roam/v1/files";
import {
	type AppProps,
	useAction,
	useHeld,
	useLinks,
	useMessages,
	useSelection,
	type ViewRoute,
} from "@earendil-works/pi-roam/v1/web";
import { useNearestDefaults } from "@earendil-works/pi-roam/v1/web/sessions";
import { useEffect, useMemo, useState } from "react";
import { vaultFilePath } from "./base-file.ts";
import { BaseScreen } from "./base-screen.tsx";
import styles from "./bases.module.css";
import { Choice } from "./choice.tsx";
import { messages } from "./messages.ts";
import { BasesApp } from "./plugin.ts";
import { Projects } from "./projects.ts";
import type { BaseRoute } from "./route.ts";
import { Vault } from "./vault.ts";
import { indexVault, type VaultIndex } from "./vault-model.ts";

/** Entry point for Switch app → Obsidian Bases. */
export function BasesScreen({ path, route }: AppProps<BaseRoute>) {
	const { t } = useMessages(messages);
	const workspace = path.findLast((row) => row.kind === Project.name)?.workspace;
	return (
		<div className={styles.app}>
			<header className={styles.toolbar}>
				<h1>{t("app")}</h1>
				<ProjectChoice selected={workspace} />
			</header>
			{workspace === undefined ? (
				<p className={styles.inset}>{t("chooseProject")}</p>
			) : (
				<ProjectVault key={workspace} workspace={workspace} route={route} />
			)}
		</div>
	);
}

function ProjectChoice({ selected }: { readonly selected: WorkspaceId | undefined }) {
	const { t } = useMessages(messages);
	const projects = useSelection(Projects, { workspace: PI_WORKSPACE, screen: BasesApp });
	const action = useAction();
	const links = useLinks();
	switch (projects.kind) {
		case "loading":
			return <output>{t("loading")}</output>;
		case "failed":
			return <p role="alert">{projects.error}</p>;
		case "unavailable":
			return <p>{projects.why ?? t("noProjects")}</p>;
		case "ready":
			return projects.rows.length === 0 ? (
				<p>{t("noProjects")}</p>
			) : (
				<>
					<Choice
						label={t("projects")}
						value={selected ?? ""}
						items={[
							{ value: "", label: t("projects") },
							...projects.rows.map(({ row, name }) => ({ value: row, label: name })),
						]}
						onPick={(value) => {
							const workspace = projects.rows.find(({ row }) => row === value)?.row;
							if (workspace !== undefined && workspace !== selected)
								links.open({ kind: "workspace", workspace }, { kind: "app", app: BasesApp });
						}}
					/>
					{projects.moreAfter && (
						<Button disabled={action.pending} onClick={() => void action.run(projects.more)}>
							{t("more")}
						</Button>
					)}
					{action.error && <p role="alert">{action.error}</p>}
				</>
			);
	}
}

function ProjectVault({ workspace, route }: { readonly workspace: WorkspaceId; readonly route: ViewRoute<BaseRoute> }) {
	const { t } = useMessages(messages);
	const nearest = useNearestDefaults(workspace);
	if (nearest.kind === "loading") return <output className={styles.inset}>{t("loading")}</output>;
	if (nearest.kind === "failed")
		return (
			<p className={styles.inset} role="alert">
				{nearest.error}
			</p>
		);
	const location = nearest.kind === "ready" && nearest.home === workspace ? nearest.defaults?.location : undefined;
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
	return (
		<>
			<div className={styles.toolbar}>
				{bases.length > 0 && (
					<Choice
						label={t("chooseBase")}
						value={found === undefined ? "" : relative}
						items={[{ value: "", label: t("chooseBase") }, ...bases]}
						onPick={(value) => {
							const file = index?.files.get(value);
							if (value !== relative)
								route.go(file === undefined ? { kind: "project" } : { kind: "base", names: file.names });
						}}
					/>
				)}
				<Button
					hierarchy="secondary"
					disabled={vault === undefined || result === undefined}
					onClick={() => setGeneration(generation + 1)}
				>
					{t("refresh")}
				</Button>
			</div>
			{problem !== undefined ? (
				<p role="alert" className={styles.inset}>
					{problem}
				</p>
			) : index === undefined || fileHeld.kind !== "ready" ? (
				<output className={styles.inset}>{t("scanning")}</output>
			) : path !== undefined ? (
				<BaseScreen
					key={path}
					path={path}
					root={folder}
					relative={relative}
					vault={index}
					files={fileHeld.held.plain}
					draftKey={`${workspace}:${machine}:${path}`}
					writable={access === "use"}
				/>
			) : (
				<p className={styles.inset}>
					{relative ? t("cannotRead") : bases.length === 0 ? t("noBases") : t("chooseBase")}
				</p>
			)}
		</>
	);
}
