// Show a clicked .base in the native File tab, with the same editor as the Bases pane.
import { checkValue, segmentsPath, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { FilePane, type FileViewerProps } from "@earendil-works/pi-roam/v1/web/files";
import { type Route, useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { useEffect, useMemo, useState } from "react";
import styles from "./bases.module.css";
import { OpenedBase } from "./bases-pane.tsx";
import { messages } from "./messages.ts";

type FileLocation = { readonly session: WorkspaceId; readonly machine: MachineId; readonly path: string };

/** Render the selected base in a Coding session, leaving raw text as another Files viewer. */
export function BaseViewer({ file, onStatus }: FileViewerProps) {
	const { t } = useMessages(messages);
	const route = useRoute();
	const addressed = useMemo(() => fileLocation(route, file.path), [route, file.path]);
	const [last, remember] = useState<FileLocation>();
	useEffect(() => {
		if (addressed !== undefined) remember(addressed);
	}, [addressed]);
	useEffect(() => onStatus({ kind: "shown" }), [onStatus]);
	// The File tab can stay visible in a split after the URL switches to the pane that took focus.
	const location = addressed ?? (last?.path === file.path ? last : undefined);
	return location === undefined ? (
		<p className={styles.inset}>{t("noProject")}</p>
	) : (
		<OpenedBase key={`${location.session}:${location.machine}:${location.path}`} {...location} />
	);
}

function fileLocation(route: Route, path: string): FileLocation | undefined {
	// FileViewerProps supplies the resolved path but no machine or session. Take those only from this file's address.
	if (
		route.kind !== "target" ||
		route.face.kind !== "app" ||
		route.face.app !== CodingApp ||
		route.target.kind !== "workspace"
	)
		return;
	const [marker, part, machine, ...names] = route.piece;
	if (
		marker !== "~side" ||
		part !== FilePane.part ||
		segmentsPath(names) !== path ||
		machine === undefined ||
		checkValue(MachineId, machine) !== undefined
	)
		return;
	// The machine id came from the address and was checked against its schema.
	return { session: route.target.workspace, machine: machine as MachineId, path };
}
