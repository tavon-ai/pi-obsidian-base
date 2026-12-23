// Load an existing base, keep its unsaved draft in the page, and bind table and YAML editors.
import { Button, TextArea } from "@earendil-works/elanor-react";
import { withAbortSignal } from "@earendil-works/pi-roam/v1";
import type { Files } from "@earendil-works/pi-roam/v1/files";
import {
	type PlainAccess,
	plugin,
	SheetFrame,
	useAction,
	useMessages,
	usePageSlot,
	useSheet,
} from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { readSource, type Source, saveSource, vaultFilePath } from "./base-file.ts";
import { type Base, type BaseChange, changeBase, readBase } from "./base-format.ts";
import { BaseTable } from "./base-table.tsx";
import styles from "./bases.module.css";
import { Choice } from "./choice.tsx";
import { ConfigureTable } from "./configure-table.tsx";
import { messages } from "./messages.ts";
import { basesPlugin } from "./plugin.ts";
import { evaluateTable } from "./table-model.ts";
import type { VaultIndex } from "./vault-model.ts";

type FileCalls = PlainAccess<typeof Files>;
type Draft = { readonly original: Source; readonly text: string };
type Load =
	| { readonly kind: "loading" }
	| { readonly kind: "failed"; readonly error?: string }
	| { readonly kind: "ready"; readonly source: Source };
const DraftSlot = plugin(basesPlugin.name).pageSlot<Draft | undefined>("draft", { initial: undefined });

/** Open one selected base. Re-key when the project machine or file changes. */
export function BaseScreen({
	picker,
	files,
	path,
	root,
	relative,
	vault,
	draftKey,
	writable,
}: {
	readonly picker: ReactNode;
	readonly files: FileCalls;
	readonly path: string;
	readonly root: string;
	readonly relative: string;
	readonly vault: VaultIndex;
	readonly draftKey: string;
	readonly writable: boolean;
}) {
	const { t } = useMessages(messages);
	const [draft, setDraft] = usePageSlot(DraftSlot, draftKey);
	const [reload, setReload] = useState(0);
	const [loaded, setLoaded] = useState<{ readonly generation: number; readonly load: Load }>();
	const source = useSource(files, path, reload, loaded, setLoaded);
	const { run, pending, error } = useAction(files);
	const [status, setStatus] = useState<"saved" | "changed" | "tooLarge">();
	if (draft === undefined && source.kind !== "ready")
		return (
			<>
				<div className={styles.toolbar}>{picker}</div>
				<div className={styles.inset}>
					{source.kind === "loading" ? (
						<output>{t("loading")}</output>
					) : (
						<>
							<p role="alert">{source.error ?? t("cannotRead")}</p>
							<Button onClick={() => setReload(reload + 1)}>{t("refresh")}</Button>
						</>
					)}
				</div>
			</>
		);
	const original = draft?.original ?? (source.kind === "ready" ? source.source : undefined);
	if (original === undefined) return null;
	const text = draft?.text ?? original.text;
	const statusControls = (
		<>
			{!writable && <span>{t("readOnly")}</span>}
			{draft !== undefined && (
				<>
					<span>{t("unsaved")}</span>
					<Button
						hierarchy="secondary"
						density="compact"
						disabled={pending}
						onClick={() => {
							setStatus(undefined);
							setDraft(undefined);
							setReload(reload + 1);
						}}
					>
						{t("discard")}
					</Button>
				</>
			)}
			{status === "saved" && <output>{t("saved")}</output>}
		</>
	);
	return (
		<>
			{(error || status === "changed" || status === "tooLarge") && (
				<p className={styles.inset} role="alert">
					{error ?? t(status === "changed" ? "changed" : "tooLarge")}
				</p>
			)}
			<BaseContents
				key={reload}
				picker={picker}
				statusControls={statusControls}
				text={text}
				readOnly={!writable || pending}
				dirty={draft !== undefined}
				vault={vault}
				relative={relative}
				files={files}
				root={root}
				update={(next) => {
					setStatus(undefined);
					setDraft(next === original.text ? undefined : { original, text: next });
				}}
				save={() => {
					void run((ctx) => saveSource(files, path, original, text, ctx)).then((result) => {
						if (result.kind !== "done") return;
						setStatus(result.value.kind);
						if (result.value.kind === "saved") {
							setLoaded({ generation: reload, load: { kind: "ready", source: result.value.source } });
							setDraft((current) => (current === draft ? undefined : current));
						}
					});
				}}
			/>
		</>
	);
}

function useSource(
	files: FileCalls,
	path: string,
	generation: number,
	loaded: { readonly generation: number; readonly load: Load } | undefined,
	setLoaded: (next: { readonly generation: number; readonly load: Load }) => void,
): Load {
	const { overlap } = useAction(files);
	const fresh = loaded?.generation === generation;
	useEffect(() => {
		if (fresh) return;
		const request = new AbortController();
		void overlap((ctx) => readSource(files, path, withAbortSignal(request.signal, ctx))).then((result) => {
			if (request.signal.aborted) return;
			if (result.kind === "failed") setLoaded({ generation, load: { kind: "failed", error: result.error } });
			else if (result.kind === "done")
				setLoaded({
					generation,
					load: result.value === undefined ? { kind: "failed" } : { kind: "ready", source: result.value },
				});
		});
		return () => request.abort();
	}, [files, fresh, generation, overlap, path, setLoaded]);
	return fresh ? loaded.load : { kind: "loading" };
}

type Parsed = { readonly kind: "parsed"; readonly base: Base } | { readonly kind: "invalid"; readonly detail: string };

function BaseContents({
	picker,
	statusControls,
	text,
	readOnly,
	dirty,
	vault,
	relative,
	files,
	root,
	update,
	save,
}: {
	readonly picker: ReactNode;
	readonly statusControls: ReactNode;
	readonly text: string;
	readonly readOnly: boolean;
	readonly dirty: boolean;
	readonly vault: VaultIndex;
	readonly relative: string;
	readonly files: FileCalls;
	readonly root: string;
	readonly update: (next: string) => void;
	readonly save: () => void;
}) {
	const { t } = useMessages(messages);
	const sheet = useSheet();
	const [index, setIndex] = useState(0);
	const [preview, setPreview] = useState<string>();
	const [error, setError] = useState<string>();
	const parsed: Parsed = useMemo(() => {
		try {
			return { kind: "parsed", base: readBase(text) };
		} catch (error) {
			return { kind: "invalid", detail: error instanceof Error ? error.message : String(error) };
		}
	}, [text]);
	const base = parsed.kind === "parsed" ? parsed.base : undefined;
	const chosen = Math.min(index, Math.max((base?.views.length ?? 1) - 1, 0));
	const view = base?.views[chosen];
	const table = useMemo(
		() => (base !== undefined && view?.type === "table" ? evaluateTable(base, view, vault, relative) : undefined),
		[base, view, vault, relative],
	);
	const patch = (change: BaseChange) => {
		try {
			const next = changeBase(text, change);
			readBase(next);
			update(next);
			setError(undefined);
			return true;
		} catch (error) {
			setError(error instanceof Error ? error.message : String(error));
			return false;
		}
	};
	const controls = (
		<>
			{picker}
			{base !== undefined && view !== undefined && (
				<Choice
					layout="toolbar"
					label={t("view")}
					value={String(chosen)}
					items={base.views.map(({ name }, i) => ({ value: String(i), label: name }))}
					onPick={(value) => setIndex(Number(value))}
				/>
			)}
			{base !== undefined && !readOnly && (
				<Button
					hierarchy="secondary"
					density="compact"
					onClick={() => {
						let name = t("table");
						for (let suffix = 2; base.views.some((view) => view.name === name); suffix++)
							name = `${t("table")} ${suffix}`;
						if (patch({ kind: "addView", name })) setIndex(base.views.length);
					}}
				>
					{t("addView")}
				</Button>
			)}
			{view?.type === "table" && !readOnly && (
				<Button hierarchy="secondary" density="compact" onClick={() => sheet.open("configure")}>
					{t("configure")}
				</Button>
			)}
			<Button hierarchy="secondary" density="compact" onClick={() => sheet.open("source")}>
				{t("source")}
			</Button>
			<Button density="compact" disabled={readOnly || !dirty || parsed.kind === "invalid"} onClick={save}>
				{t("save")}
			</Button>
			{statusControls}
		</>
	);
	return (
		<>
			{table === undefined && <div className={styles.toolbar}>{controls}</div>}
			{parsed.kind === "invalid" && (
				<p className={styles.inset} role="alert">
					{parsed.detail}
				</p>
			)}
			{error && (
				<p className={styles.inset} role="alert">
					{error}
				</p>
			)}
			{base !== undefined && view === undefined && <p className={styles.inset}>{t("noViews")}</p>}
			{view !== undefined && view.type !== "table" && <p className={styles.inset}>{t("unsupported", view.type)}</p>}
			{table !== undefined && (
				<BaseTable
					key={chosen}
					table={table}
					controls={controls}
					rowHeight={view?.rowHeight}
					openFile={(relative) => {
						if (!vault.files.has(relative)) return;
						setPreview(relative);
						sheet.open("preview");
					}}
				/>
			)}
			{sheet.isOpen("configure") && base !== undefined && view !== undefined && !readOnly && (
				<SheetFrame title={t("configureTitle")} onClose={sheet.close}>
					{error && <p role="alert">{error}</p>}
					<ConfigureTable key={chosen} base={base} view={view} index={chosen} vault={vault} change={patch} />
					<div className={styles.sheetActions}>
						<Button
							disabled={!dirty || error !== undefined}
							onClick={() => {
								sheet.close();
								save();
							}}
						>
							{t("save")}
						</Button>
					</div>
				</SheetFrame>
			)}
			{sheet.isOpen("source") && (
				<SheetFrame title={t("source")} onClose={sheet.close}>
					<div className={styles.form}>
						<TextArea
							aria-label={t("source")}
							rows={18}
							monospace
							spellCheck={false}
							readOnly={readOnly}
							value={text}
							onValueChange={(next) => {
								update(
									text.includes("\r\n") && !/(?<!\r)\n/.test(text) ? next.replaceAll(/\r?\n/g, "\r\n") : next,
								);
							}}
						/>
						{parsed.kind === "invalid" && <p role="alert">{parsed.detail}</p>}
						<Button
							disabled={readOnly || !dirty || parsed.kind === "invalid"}
							onClick={() => {
								sheet.close();
								save();
							}}
						>
							{t("save")}
						</Button>
					</div>
				</SheetFrame>
			)}
			{sheet.isOpen("preview") && preview !== undefined && (
				<SheetFrame title={t("preview")} onClose={sheet.close}>
					<Preview
						key={preview}
						files={files}
						relative={preview}
						path={vaultFilePath(root, vault.files.get(preview)?.names ?? [])}
					/>
				</SheetFrame>
			)}
		</>
	);
}

function Preview({
	files,
	path,
	relative,
}: {
	readonly files: FileCalls;
	readonly path: string | undefined;
	readonly relative: string;
}) {
	const { t } = useMessages(messages);
	const [loaded, setLoaded] = useState<{ readonly generation: number; readonly load: Load }>();
	const source = useSource(files, path ?? "", 0, loaded, setLoaded);
	return (
		<div className={styles.form}>
			<strong>{relative}</strong>
			{source.kind === "ready" ? (
				<pre className={styles.preview} data-selectable="">
					{source.source.text}
				</pre>
			) : source.kind === "loading" ? (
				<output>{t("loading")}</output>
			) : (
				<p role="alert">{source.error ?? t("cannotRead")}</p>
			)}
		</div>
	);
}
