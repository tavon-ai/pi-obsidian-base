// Evaluate a Bases table independently of React, retaining typed values for rendering and summaries.
import {
	compileExpression,
	compileFilter,
	compileFormulaSet,
	durationToMilliseconds,
	Evaluator,
	type Expression,
	type FilterExpression,
	fromJs,
	isEmpty,
	listValue,
	nullValue,
	numberValue,
	type RuntimeValue,
	stringifyValue,
} from "obsidian-bases-expression";
import { type Base, type BaseFilter, type BaseView, propertyKey } from "./base-format.ts";
import type { VaultIndex } from "./vault-model.ts";

export type Column = { readonly property: string; readonly label: string; readonly width: number | undefined };
export type TableRow = { readonly relative: string; readonly cells: readonly RuntimeValue[] };
export type TableGroup = {
	readonly key: string;
	readonly label: string | undefined;
	readonly rows: readonly TableRow[];
	readonly summary: readonly (RuntimeValue | undefined)[];
};
export type Table = {
	readonly columns: readonly Column[];
	readonly groups: readonly TableGroup[];
	readonly count: number;
	readonly diagnostics: readonly string[];
};

type QueryRow = TableRow & { readonly sort: readonly RuntimeValue[]; readonly group: RuntimeValue };
const COLLATOR = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/** Properties available to the visual editor. */
export function availableProperties(base: Base, vault: VaultIndex): string[] {
	return [
		"file.name",
		"file.basename",
		"file.path",
		"file.folder",
		"file.ext",
		"file.size",
		"file.mtime",
		"file.tags",
		"file.links",
		"file.embeds",
		"file.backlinks",
		...vault.noteColumns,
		...Object.keys(base.formulas).map((name) => `formula.${name}`),
	];
}

/** Resolve a label; note aliases may use either the bare name or the note-prefixed form. */
export function columnLabel(base: Base, property: string): string {
	const canonical = propertyKey(property);
	const short = canonical.startsWith("note.") ? canonical.slice(5) : canonical;
	return base.labels.get(property) ?? base.labels.get(canonical) ?? base.labels.get(short) ?? short;
}

/** Apply global and local filters, view sort and grouping, row limit, and summaries. */
export function evaluateTable(base: Base, view: BaseView, vault: VaultIndex, baseFile: string): Table {
	const properties = view.order ?? ["file.name"];
	const columns = [...new Set(properties)].map((property) => ({
		property,
		label: columnLabel(base, property),
		width: view.widths.get(propertyKey(property)),
	}));
	const global = compileFilter(runtimeFilter(base.filters));
	const local = compileFilter(runtimeFilter(view.filters));
	const formulas = compileFormulaSet(base.formulas);
	const diagnostics = new Set([
		...vault.diagnostics,
		...global.diagnostics.map(({ message }) => message),
		...local.diagnostics.map(({ message }) => message),
		...formulas.diagnostics.map(({ message }) => message),
	]);
	if (!global.valid || !local.valid) return { columns, groups: [], count: 0, diagnostics: [...diagnostics] };
	const formulaAst = Object.fromEntries(
		Object.entries(formulas.formulas).filter((entry): entry is [string, Expression] => entry[1] !== null),
	);
	const lookups = new Map<string, Expression | null>();
	for (const property of [
		...properties,
		...view.sort.map((rule) => rule.property),
		...(view.groupBy === undefined ? [] : [view.groupBy.property]),
	]) {
		const key = propertyKey(property);
		const dot = key.indexOf(".");
		const access = compileExpression(`${key.slice(0, dot)}.property`).ast;
		// Use a literal member name even for formula names with spaces; the runtime only resolves formulas on dot access.
		lookups.set(property, access?.type === "Member" ? { ...access, property: key.slice(dot + 1) } : null);
	}
	const now = new Date();
	const thisFile = vault.byPath.get(baseFile) ?? { path: baseFile };
	const rows: QueryRow[] = [];
	for (const file of vault.rows) {
		const context = {
			file,
			note: file.properties ?? {},
			thisFile,
			files: vault.rows,
			linkResolutions: vault.resolutions,
			formulas: formulaAst,
			now,
		};
		const shared = global.evaluate(context);
		for (const { message } of shared.diagnostics) diagnostics.add(message);
		if (!shared.matches || shared.diagnostics.length > 0) continue;
		const matches = local.evaluate(context);
		for (const { message } of matches.diagnostics) diagnostics.add(message);
		if (!matches.matches || matches.diagnostics.length > 0) continue;
		const evaluator = new Evaluator(context);
		const read = (property: string) => {
			const ast = lookups.get(property);
			return ast ? evaluator.eval(ast) : nullValue();
		};
		const cells = columns.map(({ property }) => read(property));
		rows.push({
			relative: file.path,
			cells,
			sort: view.sort.map(({ property }) => read(property)),
			group: view.groupBy === undefined ? nullValue() : read(view.groupBy.property),
		});
	}
	rows.sort((a, b) => {
		for (let index = 0; index < view.sort.length; index++) {
			const result = compare(a.sort[index]!, b.sort[index]!);
			if (result !== 0) return view.sort[index]?.direction === "DESC" ? -result : result;
		}
		return COLLATOR.compare(a.relative, b.relative);
	});
	const grouped = groupsOf(rows, view);
	let remaining = view.limit ?? Infinity;
	let count = 0;
	const groups = grouped.flatMap(({ key, value, rows }) => {
		if (remaining === 0 && rows.length > 0) return [];
		const visible = rows.length > remaining ? rows.slice(0, remaining) : rows;
		count += visible.length;
		remaining -= visible.length;
		return [
			{
				key,
				label: view.groupBy === undefined ? undefined : value.type === "Null" ? "" : stringifyValue(value),
				rows: visible,
				summary: columns.map(({ property }, index) => {
					const summary = view.summaries.get(propertyKey(property));
					return summary === undefined
						? undefined
						: summarize(
								visible.map((row) => row.cells[index]!),
								summary,
								base.summaries,
							);
				}),
			},
		];
	});
	return { columns, groups, count, diagnostics: [...diagnostics] };
}

// The runtime negates an AND list. The Bases Views documentation defines `not` as none-of.
function runtimeFilter(value: BaseFilter): FilterExpression {
	if (value === undefined || value === null || typeof value === "string") return value;
	if (value.and !== undefined) return { and: value.and.map(runtimeFilter) };
	if (value.or !== undefined) return { or: value.or.map(runtimeFilter) };
	return { not: [{ or: (value.not ?? []).map(runtimeFilter) }] };
}

type QueryGroup = { readonly key: string; readonly value: RuntimeValue; readonly rows: QueryRow[] };

function groupsOf(rows: QueryRow[], view: BaseView): QueryGroup[] {
	if (view.groupBy === undefined) return [{ key: "all", value: nullValue(), rows }];
	const groups = new Map<string, QueryGroup>();
	for (const row of rows) {
		const key = groupKey(row.group);
		const found = groups.get(key);
		if (found === undefined) groups.set(key, { key, value: row.group, rows: [row] });
		else found.rows.push(row);
	}
	if (view.groupOrder !== undefined) {
		const manual = new Map<string, QueryGroup>();
		for (const raw of view.groupOrder) {
			const value = fromJs(raw);
			const key = groupKey(value);
			if (!manual.has(key)) manual.set(key, groups.get(key) ?? { key, value, rows: [] });
		}
		return [...manual.values()];
	}
	const direction = view.groupBy.direction === "DESC" ? -1 : 1;
	return [...groups.values()].sort((a, b) => direction * compare(a.value, b.value));
}

function summarize(values: RuntimeValue[], name: string, formulas: Record<string, string>): RuntimeValue {
	if (Object.hasOwn(formulas, name))
		return compileExpression(formulas[name]!).evaluateValue({ note: { values: listValue(values) } });
	const numbers = values.flatMap((value) => (value.type === "Number" ? [value.value] : [])).sort((a, b) => a - b);
	const dates = values.filter((value) => value.type === "Date").sort(compare);
	const sum = numbers.reduce((a, b) => a + b, 0);
	const average = sum / numbers.length;
	const first = numbers[0];
	const last = numbers.at(-1);
	const middle = Math.floor(numbers.length / 2);
	switch (name) {
		case "Average":
			return numbers.length ? numberValue(average) : nullValue();
		case "Min":
			return fromJs(first);
		case "Max":
			return fromJs(last);
		case "Sum":
			return numberValue(sum);
		case "Range":
			return first !== undefined && last !== undefined
				? numberValue(last - first)
				: dates.length
					? compileExpression("end - start").evaluateValue({ note: { start: dates[0], end: dates.at(-1) } })
					: nullValue();
		case "Median":
			return numbers.length === 0
				? nullValue()
				: numberValue(numbers.length % 2 ? numbers[middle]! : (numbers[middle - 1]! + numbers[middle]!) / 2);
		case "Stddev":
			return numbers.length
				? numberValue(
						Math.sqrt(numbers.reduce((total, value) => total + (value - average) ** 2, 0) / numbers.length),
					)
				: nullValue();
		case "Earliest":
			return dates[0] ?? nullValue();
		case "Latest":
			return dates.at(-1) ?? nullValue();
		case "Checked":
			return numberValue(values.filter((value) => value.type === "Boolean" && value.value).length);
		case "Unchecked":
			return numberValue(values.filter((value) => value.type === "Boolean" && !value.value).length);
		case "Empty":
			return numberValue(values.filter(isEmpty).length);
		case "Filled":
			return numberValue(values.filter((value) => !isEmpty(value)).length);
		case "Unique":
			return numberValue(new Set(values.map(groupKey)).size);
		default:
			return { type: "Error", value: { message: `Unknown summary: ${name}` } };
	}
}

function compare(left: RuntimeValue, right: RuntimeValue): number {
	const a = comparable(left);
	const b = comparable(right);
	if (a === b) return 0;
	if (a === null) return 1;
	if (b === null) return -1;
	if (typeof a === "number" && typeof b === "number") return a - b;
	return COLLATOR.compare(String(a), String(b));
}

// Retain the type in the Map key so, for example, text "1" is not grouped with the number 1.
function groupKey(value: RuntimeValue): string {
	return `${value.type}:${comparable(value)}`;
}

function comparable(value: RuntimeValue): string | number | boolean | null {
	switch (value.type) {
		case "Null":
			return null;
		case "Date":
			return value.value.getTime();
		case "Duration":
			return durationToMilliseconds(value.value);
		case "Boolean":
		case "Number":
		case "String":
			return value.value;
		case "Link":
			return value.value.resolvedPath ?? value.value.path;
		case "File":
			return value.value.path;
		default:
			return stringifyValue(value);
	}
}
