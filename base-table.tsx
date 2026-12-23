// Draw a table and its groups, with bounded DOM work and safe typed cell rendering.
import { Button, Input } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { type RuntimeValue, stringifyValue } from "obsidian-bases-expression";
import { useMemo, useState } from "react";
import styles from "./bases.module.css";
import { messages } from "./messages.ts";
import type { Table } from "./table-model.ts";

const PAGE = 200;

/** Render the selected view and let the reader open indexed files without interpreting HTML from formulas. */
export function BaseTable({
	table,
	openFile,
	rowHeight,
}: {
	readonly table: Table;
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
	const count = groups.reduce((total, { rows }) => total + rows.length, 0);
	let remaining = end;
	return (
		<>
			<div className={styles.toolbar}>
				<output aria-live="polite">{t("results", count)}</output>
				<Input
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
				<table data-row-height={rowHeight}>
					<thead>
						<tr>
							{table.columns.map(({ property, label, width }) => (
								<th
									key={property}
									scope="col"
									style={width === undefined ? undefined : { minWidth: Math.min(width, 1200) }}
								>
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
								{label !== undefined && aggregates && <Summary columns={table.columns} values={summary} />}
								{visible.map(({ relative, cells }) => (
									<tr key={relative} data-scroll-anchor={relative}>
										{table.columns.map(({ property }, at) => (
											<td key={property}>
												{property === "file.name" ||
												property === "file.path" ||
												property === "file.basename" ? (
													<Button
														hierarchy="tertiary"
														className={styles.fileLink}
														onClick={() => openFile(relative)}
													>
														{stringifyValue(cells[at]!)}
													</Button>
												) : (
													<Cell
														value={cells[at]!}
														tags={
															property === "file.tags" || property === "tags" || property === "note.tags"
														}
													/>
												)}
											</td>
										))}
									</tr>
								))}
								{label === undefined && aggregates && <Summary columns={table.columns} values={summary} />}
							</tbody>
						);
					})}
				</table>
				{count > end && <Button onClick={() => setEnd(end + PAGE)}>{t("showMoreRows")}</Button>}
			</section>
		</>
	);
}

function Summary({ columns, values }: { readonly columns: Table["columns"]; readonly values: TableGroupSummary }) {
	return (
		<tr className={styles.group}>
			{columns.map(({ property }, index) => {
				const value = values[index];
				return <td key={property}>{value === undefined ? null : <Cell value={value} tags={false} />}</td>;
			})}
		</tr>
	);
}

type TableGroupSummary = Table["groups"][number]["summary"];

function Cell({ value, tags }: { readonly value: RuntimeValue; readonly tags: boolean }) {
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
			return new Intl.DateTimeFormat(
				undefined,
				value.dateOnly ? { dateStyle: "short" } : { dateStyle: "short", timeStyle: "short" },
			).format(value.value);
		case "List":
			return tags ? (
				<span className={styles.tags}>
					{[...new Set(value.value.map(stringifyValue))].map((tag) => (
						<span className={styles.tag} key={tag}>
							{tag}
						</span>
					))}
				</span>
			) : (
				value.value.map(stringifyValue).join(", ")
			);
		case "Error":
			return <span className={styles.cellError}>{value.value.message}</span>;
		default:
			return stringifyValue(value);
	}
}
