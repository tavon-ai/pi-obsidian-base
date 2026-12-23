// Draw a compact, scrollable table with safe typed cell rendering.
import { Button, Input } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { type RuntimeValue, stringifyValue } from "obsidian-bases-expression";
import { type ReactNode, useMemo, useState } from "react";
import styles from "./bases.module.css";
import { messages } from "./messages.ts";
import type { Column, Table, TableGroup } from "./table-model.ts";

const PAGE = 200;

/** Render the selected view and let the reader open indexed files without interpreting HTML from formulas. */
export function BaseTable({
	table,
	controls,
	openFile,
	rowHeight,
}: {
	readonly table: Table;
	readonly controls: ReactNode;
	readonly openFile: (relative: string) => void;
	readonly rowHeight: string | number | undefined;
}) {
	const { t } = useMessages(messages);
	const [query, setQuery] = useState("");
	const [end, setEnd] = useState(PAGE);
	const groups = useMemo(() => {
		const search = query.trim().toLocaleLowerCase();
		return search === ""
			? table.groups
			: table.groups
					.map((group) => ({
						...group,
						rows: group.rows.filter((row) =>
							row.cells.some((value) => stringifyValue(value).toLocaleLowerCase().includes(search)),
						),
					}))
					.filter(({ rows }) => rows.length > 0);
	}, [query, table]);
	const widths = table.columns.map(columnWidth);
	const count = groups.reduce((total, { rows }) => total + rows.length, 0);
	let remaining = end;
	return (
		<>
			<div className={styles.toolbar}>
				{controls}
				<output className={styles.resultCount} aria-live="polite">
					{t("results", count)}
				</output>
				<Input
					className={styles.search}
					value={query}
					onValueChange={(next) => {
						setEnd(PAGE);
						setQuery(next);
					}}
					aria-label={t("search")}
					placeholder={t("search")}
				/>
			</div>
			{table.diagnostics.length > 0 && (
				<details className={styles.inset}>
					<summary>{t("diagnostics")}</summary>
					<ul>
						{table.diagnostics.map((line) => (
							<li key={line}>{line}</li>
						))}
					</ul>
				</details>
			)}
			{count === 0 && <p className={styles.inset}>{t("noResults")}</p>}
			{/* biome-ignore lint/a11y/noNoninteractiveTabindex: keyboard readers must be able to scroll wide tables. */}
			<section className={styles.grid} aria-label={t("table")} tabIndex={0} data-selectable="">
				<table
					data-row-height={rowHeight}
					style={{ inlineSize: widths.reduce((total, width) => total + width, 0) }}
				>
					<colgroup>
						{table.columns.map(({ property }, at) => (
							<col key={property} style={{ width: widths[at] }} />
						))}
					</colgroup>
					<thead>
						<tr>
							{table.columns.map(({ property, label }) => (
								<th key={property} scope="col" title={label}>
									{label}
								</th>
							))}
						</tr>
					</thead>
					{groups.map(({ key, label, rows, summary }) => {
						if (remaining <= 0) return null;
						const visible = rows.slice(0, remaining);
						remaining -= visible.length;
						const aggregates = summary.some((value) => value !== undefined);
						return (
							<tbody key={key}>
								{label !== undefined && (
									<tr className={styles.group}>
										<th scope="rowgroup" colSpan={Math.max(table.columns.length, 1)}>
											{label || t("emptyGroup")}
										</th>
									</tr>
								)}
								{label !== undefined && aggregates && (
									<Summary columns={table.columns} values={summary} openFile={openFile} />
								)}
								{visible.map(({ relative, cells }) => (
									<tr key={relative} data-scroll-anchor={relative}>
										{table.columns.map(({ property }, at) => {
											const value = cells[at]!;
											return (
												<td key={property} className={value.type === "Number" ? styles.number : undefined}>
													{property === "file.name" ||
													property === "file.path" ||
													property === "file.basename" ? (
														<FileLink text={stringifyValue(value)} open={() => openFile(relative)} />
													) : (
														<Cell value={value} tags={isTags(property)} openFile={openFile} />
													)}
												</td>
											);
										})}
									</tr>
								))}
								{label === undefined && aggregates && (
									<Summary columns={table.columns} values={summary} openFile={openFile} />
								)}
							</tbody>
						);
					})}
				</table>
				{count > end && <Button onClick={() => setEnd(end + PAGE)}>{t("showMoreRows")}</Button>}
			</section>
		</>
	);
}

function columnWidth({ property, width }: Column): number {
	const fallback = isTags(property) ? 250 : property === "priority" || property === "note.priority" ? 90 : 175;
	return Math.max(48, Math.min(480, width ?? fallback));
}

function isTags(property: string): boolean {
	return property === "file.tags" || property === "tags" || property === "note.tags";
}

function Summary({
	columns,
	values,
	openFile,
}: {
	readonly columns: Table["columns"];
	readonly values: TableGroup["summary"];
	readonly openFile: (relative: string) => void;
}) {
	return (
		<tr className={styles.group}>
			{columns.map(({ property }, index) => {
				const value = values[index];
				return (
					<td key={property} className={value?.type === "Number" ? styles.number : undefined}>
						{value === undefined ? null : <Cell value={value} tags={false} openFile={openFile} />}
					</td>
				);
			})}
		</tr>
	);
}

function Cell({
	value,
	tags,
	openFile,
}: {
	readonly value: RuntimeValue;
	readonly tags: boolean;
	readonly openFile: (relative: string) => void;
}) {
	switch (value.type) {
		case "Null":
			return null;
		case "Boolean":
			return (
				<span role="img" aria-label={String(value.value)}>
					{value.value ? "✓" : "–"}
				</span>
			);
		case "Date":
			// The expression runtime can return an invalid Date, which Intl would throw on.
			if (!Number.isFinite(value.value.getTime()))
				return <span className={styles.cellError}>{stringifyValue(value)}</span>;
			return new Intl.DateTimeFormat(
				undefined,
				value.dateOnly ? { dateStyle: "short" } : { dateStyle: "short", timeStyle: "short" },
			).format(value.value);
		case "Link": {
			const { display, path, resolvedPath, external } = value.value;
			const text = display === undefined ? path : stringifyValue(display);
			return resolvedPath && !external ? (
				<FileLink text={text} open={() => openFile(resolvedPath)} />
			) : (
				<span title={text}>{text}</span>
			);
		}
		case "List": {
			const items = value.value.map(stringifyValue);
			return tags ? (
				<span className={styles.tags} title={items.join(", ")}>
					{[...new Set(items)].map((tag) => (
						<span className={styles.tag} key={tag}>
							{tag}
						</span>
					))}
				</span>
			) : (
				<span title={items.join(", ")}>{items.join(", ")}</span>
			);
		}
		case "Error":
			return (
				<span className={styles.cellError} title={value.value.message}>
					{value.value.message}
				</span>
			);
		default: {
			const text = stringifyValue(value);
			return <span title={text}>{text}</span>;
		}
	}
}

function FileLink({ text, open }: { readonly text: string; readonly open: () => void }) {
	return (
		<button type="button" className={styles.fileLink} title={text} onClick={open}>
			{text}
		</button>
	);
}
