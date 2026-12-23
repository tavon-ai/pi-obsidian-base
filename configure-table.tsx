// Edit table settings as small patches to the shared YAML draft.
import { Button, Input, TextArea } from "@earendil-works/elanor-react";
import { ArrowDownwardIcon, ArrowUpwardIcon, CloseIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useId, useState } from "react";
import { stringify } from "yaml";
import { type Base, type BaseChange, type BaseView, type PropertyOrder, readField } from "./base-format.ts";
import styles from "./bases.module.css";
import { Choice } from "./choice.tsx";
import { messages } from "./messages.ts";
import { availableProperties, columnLabel } from "./table-model.ts";
import type { VaultIndex } from "./vault-model.ts";

/** Configure a table whilst retaining advanced YAML settings that do not have controls yet. */
export function ConfigureTable({
	base,
	view,
	index,
	vault,
	change,
}: {
	readonly base: Base;
	readonly view: BaseView;
	readonly index: number;
	readonly vault: VaultIndex;
	readonly change: (change: BaseChange) => void;
}) {
	const { t } = useMessages(messages);
	const options = [
		...new Set([
			...availableProperties(base, vault),
			...(view.order ?? []),
			...view.sort.map(({ property }) => property),
			...(view.groupBy === undefined ? [] : [view.groupBy.property]),
		]),
	];
	const choices = options.map((value) => ({ value, label: value }));
	const direction = [
		{ value: "ASC", label: t("ascending") },
		{ value: "DESC", label: t("descending") },
	];
	const set = (key: string, value: unknown) => change({ kind: "view", index, key, value });
	const columns = [...new Set(view.order ?? ["file.name"])];
	const setSort = (sort: readonly PropertyOrder[]) =>
		set("sort", sort.length ? sort.map(({ property, direction }) => ({ column: property, direction })) : undefined);
	return (
		<div className={styles.form}>
			<CommitText
				label={t("viewName")}
				current={view.name}
				apply={(text) => {
					if (text.trim()) set("name", text.trim());
				}}
			/>
			<details open className={styles.settingsSection}>
				<summary>
					{t("columns")} <span>{columns.length}</span>
				</summary>
				<div className={styles.settingsBody}>
					{columns.map((property, at) => (
						<div className={styles.editorRow} key={property}>
							<code>{property}</code>
							<CommitText
								label={`${t("displayName")}: ${property}`}
								current={columnLabel(base, property)}
								apply={(text) => change({ kind: "label", property, value: text.trim() || undefined })}
							/>
							<MoveButtons
								at={at}
								length={columns.length}
								move={(to) => set("order", moved(columns, at, to))}
								remove={() =>
									set(
										"order",
										columns.filter((_, i) => i !== at),
									)
								}
							/>
						</div>
					))}
					<Choice
						label={t("addColumn")}
						value=""
						items={[
							{ value: "", label: t("addColumn") },
							...choices.filter(({ value }) => !columns.includes(value)),
						]}
						onPick={(value) => {
							if (value) set("order", [...columns, value]);
						}}
					/>
				</div>
			</details>
			<details className={styles.settingsSection}>
				<summary>
					{t("sort")} <span>{view.sort.length}</span>
				</summary>
				<div className={styles.settingsBody}>
					{view.sort.map(({ property, direction: current }, at) => (
						<div className={styles.editorRow} key={property}>
							<code>{property}</code>
							<Choice
								layout="toolbar"
								label={`${t("sort")}: ${property}`}
								value={current}
								items={direction}
								onPick={(value) =>
									setSort(
										view.sort.map((rule, i) =>
											i === at ? { property, direction: value === "DESC" ? "DESC" : "ASC" } : rule,
										),
									)
								}
							/>
							<MoveButtons
								at={at}
								length={view.sort.length}
								move={(to) => setSort(moved(view.sort, at, to))}
								remove={() => setSort(view.sort.filter((_, i) => i !== at))}
							/>
						</div>
					))}
					<Choice
						label={t("addSort")}
						value=""
						items={[
							{ value: "", label: t("addSort") },
							...choices.filter(({ value }) => !view.sort.some(({ property }) => property === value)),
						]}
						onPick={(value) => {
							if (value) setSort([...view.sort, { property: value, direction: "ASC" }]);
						}}
					/>
				</div>
			</details>
			<details className={styles.settingsSection}>
				<summary>
					{t("group")} {view.groupBy && <span>{view.groupBy.property}</span>}
				</summary>
				<div className={styles.settingsBody}>
					<Choice
						label={t("group")}
						value={view.groupBy?.property ?? ""}
						items={[{ value: "", label: t("none") }, ...choices]}
						onPick={(property) =>
							set("groupBy", property ? { property, direction: view.groupBy?.direction ?? "ASC" } : undefined)
						}
					/>
					{view.groupBy !== undefined && (
						<>
							<Choice
								label={t("sort")}
								value={view.groupBy.direction}
								items={direction}
								onPick={(value) => set("groupBy", { ...view.groupBy, direction: value })}
							/>
							<YamlField
								label={t("groupOrder")}
								value={view.groupOrder}
								commit={(value) => set("groupOrder", value)}
							/>
						</>
					)}
				</div>
			</details>
			<details className={styles.settingsSection}>
				<summary>{t("filters")}</summary>
				<div className={styles.settingsBody}>
					<YamlField
						label={t("allViews")}
						value={base.filters}
						commit={(value) => change({ kind: "base", key: "filters", value })}
					/>
					<YamlField label={t("thisView")} value={view.filters} commit={(value) => set("filters", value)} />
				</div>
			</details>
			<details className={styles.settingsSection}>
				<summary>
					{t("formulas")} <span>{Object.keys(base.formulas).length}</span>
				</summary>
				<div className={styles.settingsBody}>
					<YamlField
						label={t("formulas")}
						value={base.formulas}
						commit={(value) => change({ kind: "base", key: "formulas", value })}
					/>
				</div>
			</details>
			<CommitText
				label={t("limit")}
				current={view.limit?.toString() ?? ""}
				apply={(text) => set("limit", text.trim() === "" ? undefined : Number(text))}
			/>
		</div>
	);
}

function CommitText({
	label,
	current,
	apply,
}: {
	readonly label: string;
	readonly current: string;
	readonly apply: (text: string) => void;
}) {
	const { t } = useMessages(messages);
	const [edited, setEdited] = useState<{ readonly prior: string; readonly text: string }>();
	const text = edited?.prior === current ? edited.text : current;
	const id = useId();
	return (
		<div className={styles.textField}>
			<label htmlFor={id}>{label}</label>
			<Input id={id} value={text} onValueChange={(text) => setEdited({ prior: current, text })} />
			{text !== current && (
				<Button hierarchy="secondary" density="compact" onClick={() => apply(text)}>
					{t("apply")}
				</Button>
			)}
		</div>
	);
}

function YamlField({
	label,
	value,
	commit,
}: {
	readonly label: string;
	readonly value: unknown;
	readonly commit: (value: unknown) => void;
}) {
	const { t } = useMessages(messages);
	const id = useId();
	const current = value === undefined || value === null ? "" : stringify(value, { lineWidth: 0 });
	const [edited, setEdited] = useState<{ readonly prior: string; readonly text: string }>();
	const text = edited?.prior === current ? edited.text : current;
	const [error, setError] = useState<string>();
	return (
		<div className={styles.field}>
			<label htmlFor={id}>{label}</label>
			<TextArea
				id={id}
				monospace
				value={text}
				rows={4}
				onValueChange={(text) => {
					setError(undefined);
					setEdited({ prior: current, text });
				}}
			/>
			<Button
				hierarchy="secondary"
				disabled={text === current}
				onClick={() => {
					try {
						commit(readField(text));
						setError(undefined);
					} catch (error) {
						setError(error instanceof Error ? error.message : String(error));
					}
				}}
			>
				{t("apply")}
			</Button>
			{error && <p role="alert">{error}</p>}
		</div>
	);
}

function MoveButtons({
	at,
	length,
	move,
	remove,
}: {
	readonly at: number;
	readonly length: number;
	readonly move: (to: number) => void;
	readonly remove: () => void;
}) {
	const { t } = useMessages(messages);
	return (
		<div className={styles.actions}>
			<button
				type="button"
				aria-label={t("moveUp")}
				title={t("moveUp")}
				disabled={at === 0}
				onClick={() => move(at - 1)}
			>
				<ArrowUpwardIcon aria-hidden="true" />
			</button>
			<button
				type="button"
				aria-label={t("moveDown")}
				title={t("moveDown")}
				disabled={at === length - 1}
				onClick={() => move(at + 1)}
			>
				<ArrowDownwardIcon aria-hidden="true" />
			</button>
			<button type="button" aria-label={t("remove")} title={t("remove")} onClick={remove}>
				<CloseIcon aria-hidden="true" />
			</button>
		</div>
	);
}

function moved<T>(items: readonly T[], from: number, to: number): T[] {
	const result = [...items];
	result.splice(to, 0, ...result.splice(from, 1));
	return result;
}
