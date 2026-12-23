// Decode the public Bases YAML shape and update individual YAML nodes without rebuilding the file.
import { type Document, isSeq, parseDocument } from "yaml";

export type BaseFilter =
	| string
	| null
	| undefined
	| {
			readonly and?: readonly BaseFilter[];
			readonly or?: readonly BaseFilter[];
			readonly not?: readonly BaseFilter[];
	  };
export type Direction = "ASC" | "DESC";
export type PropertyOrder = { readonly property: string; readonly direction: Direction };
export type BaseView = {
	readonly name: string;
	readonly type: string;
	readonly filters: BaseFilter;
	readonly order: readonly string[] | undefined;
	readonly sort: readonly PropertyOrder[];
	readonly groupBy: PropertyOrder | undefined;
	readonly groupOrder: readonly unknown[] | undefined;
	readonly limit: number | undefined;
	readonly widths: ReadonlyMap<string, number>;
	readonly summaries: ReadonlyMap<string, string>;
	readonly rowHeight: string | number | undefined;
};
export type Base = {
	readonly filters: BaseFilter;
	readonly formulas: Record<string, string>;
	readonly labels: ReadonlyMap<string, string>;
	readonly summaries: Record<string, string>;
	readonly views: readonly BaseView[];
};
export type BaseChange =
	| { readonly kind: "base"; readonly key: "filters" | "formulas" | "summaries"; readonly value: unknown }
	| { readonly kind: "view"; readonly index: number; readonly key: string; readonly value: unknown }
	| { readonly kind: "label"; readonly property: string; readonly value: string | undefined }
	| { readonly kind: "addView"; readonly name: string };

/** Read data-only YAML; unsupported view types and keys remain in the document. */
export function readBase(source: string): Base {
	const doc = readYaml(source);
	const data: unknown = doc.toJS({ maxAliasCount: 0 });
	const root = mapping(data ?? {}, "Base");
	const properties = optionalMapping(root.properties, "properties");
	const labels = new Map<string, string>();
	for (const [key, value] of Object.entries(properties)) {
		const label = mapping(value, `properties.${key}`).displayName;
		if (label !== undefined) labels.set(key, text(label, `properties.${key}.displayName`));
	}
	const views: unknown = root.views ?? [];
	if (!Array.isArray(views)) throw new Error("views must be a list.");
	return {
		filters: filterOf(root.filters, "filters"),
		formulas: stringsOf(root.formulas, "formulas"),
		labels,
		summaries: stringsOf(root.summaries, "summaries"),
		views: views.map((view: unknown, index) => viewOf(view, index)),
	};
}

/** Patch one setting and preserve unrelated nodes and comments. */
export function changeBase(source: string, change: BaseChange): string {
	const doc = readYaml(source);
	if (change.kind === "addView") {
		if (!doc.has("views")) doc.setIn(["views"], []);
		const views = doc.get("views");
		if (!isSeq(views)) throw new Error("views must be a list.");
		views.add(doc.createNode({ type: "table", name: change.name, order: ["file.name"] }));
	} else {
		const path =
			change.kind === "view"
				? ["views", change.index, change.key]
				: change.kind === "label"
					? ["properties", change.property, "displayName"]
					: [change.key];
		if (change.value === undefined) doc.deleteIn(path);
		else doc.setIn(path, change.value);
	}
	const output = doc.toString({ lineWidth: 0 });
	return source.includes("\r\n") && !/(?<!\r)\n/.test(source) ? output.replaceAll("\n", "\r\n") : output;
}

/** Read an individual editor field without accepting duplicate keys or expanding YAML aliases. */
export function readField(source: string): unknown {
	return readYaml(source).toJS({ maxAliasCount: 0 }) ?? undefined;
}

/** Canonicalize a frontmatter property reference without changing its spelling on disk. */
export function propertyKey(name: string): string {
	return /^(file|note|formula)\./.test(name) ? name : `note.${name}`;
}

function readYaml(source: string): Document {
	const doc = parseDocument(source, { schema: "core", uniqueKeys: true, stringKeys: true });
	const problem = doc.errors[0] ?? doc.warnings[0];
	if (problem !== undefined) throw new Error(problem.message);
	return doc;
}

function viewOf(value: unknown, index: number): BaseView {
	const field = `views[${index}]`;
	const view = mapping(value, field);
	const type = text(view.type, `${field}.type`);
	const name = text(view.name ?? type, `${field}.name`);
	// Other view plugins can give their own meaning to these settings. Don't block a table beside one.
	const table = type === "table" ? view : {};
	const widths = new Map<string, number>();
	for (const [key, width] of Object.entries(optionalMapping(table.columnSize, `${field}.columnSize`))) {
		if (typeof width === "number" && width > 0 && Number.isFinite(width)) widths.set(propertyKey(key), width);
	}
	const limit = table.limit;
	if (limit !== undefined && (typeof limit !== "number" || !Number.isSafeInteger(limit) || limit < 0)) {
		throw new Error(`${field}.limit must be a nonnegative integer.`);
	}
	const groupOrder = table.groupOrder;
	const rowHeight = table.rowHeight;
	const sort = new Map<string, PropertyOrder>();
	for (const rule of list(table.sort ?? [], `${field}.sort`)) {
		const entry = orderOf(rule, `${field}.sort`);
		if (!sort.has(entry.property)) sort.set(entry.property, entry);
	}
	return {
		type,
		name,
		filters: filterOf(table.filters, `${field}.filters`),
		order:
			table.order === undefined
				? undefined
				: list(table.order, `${field}.order`).map((key) => text(key, `${field}.order`)),
		sort: [...sort.values()],
		groupBy: table.groupBy === undefined ? undefined : orderOf(table.groupBy, `${field}.groupBy`),
		groupOrder: groupOrder === undefined ? undefined : list(groupOrder, `${field}.groupOrder`),
		limit,
		widths,
		summaries: new Map(
			Object.entries(stringsOf(table.summaries, `${field}.summaries`)).map(([key, time]) => [
				propertyKey(key),
				time,
			]),
		),
		rowHeight: typeof rowHeight === "string" || typeof rowHeight === "number" ? rowHeight : undefined,
	};
}

function orderOf(value: unknown, field: string): PropertyOrder {
	const rule = mapping(value, field);
	const property = text(rule.column ?? rule.property, field);
	const direction = rule.direction ?? "ASC";
	if (direction !== "ASC" && direction !== "DESC") throw new Error(`${field}.direction must be ASC or DESC.`);
	return { property, direction };
}

function filterOf(value: unknown, field: string, depth = 0): BaseFilter {
	if (value === undefined || value === null || typeof value === "string") return value;
	if (depth === 64) throw new Error(`${field} is nested too deeply.`);
	const node = mapping(value, field);
	const [key, ...rest] = Object.keys(node);
	if ((key !== "and" && key !== "or" && key !== "not") || rest.length !== 0) {
		throw new Error(`${field} must have exactly one of and, or, or not.`);
	}
	const items = list(node[key], `${field}.${key}`).map((item) => {
		if (item === null || item === undefined) throw new Error(`${field}.${key} contains an empty filter.`);
		return filterOf(item, field, depth + 1);
	});
	return { [key]: items };
}

function stringsOf(value: unknown, field: string): Record<string, string> {
	return Object.fromEntries(
		Object.entries(optionalMapping(value, field)).map(([key, item]) => [key, text(item, `${field}.${key}`)]),
	);
}

function mapping(value: unknown, field: string): Record<string, unknown> {
	// YAML is a trust boundary. Plain mappings have own string keys only.
	if (value === null || typeof value !== "object" || Array.isArray(value))
		throw new Error(`${field} must be a mapping.`);
	return value as Record<string, unknown>;
}

function optionalMapping(value: unknown, field: string): Record<string, unknown> {
	return value === undefined ? {} : mapping(value, field);
}

function list(value: unknown, field: string): unknown[] {
	if (!Array.isArray(value)) throw new Error(`${field} must be a list.`);
	return value;
}

function text(value: unknown, field: string): string {
	if (typeof value !== "string") throw new Error(`${field} must be text.`);
	return value;
}
