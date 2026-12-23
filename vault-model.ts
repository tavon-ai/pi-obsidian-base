// Build a query index from a vault snapshot, shared across every view of the same base.
import { dateValue, type FileValueInput, frontmatterLink } from "obsidian-bases-expression";
import { readField } from "./base-format.ts";
import type { VaultFile } from "./vault.ts";

export type VaultIndex = {
	readonly rows: FileValueInput[];
	readonly files: Map<string, VaultFile>;
	readonly byPath: Map<string, FileValueInput>;
	readonly resolutions: Record<string, string | null>;
	readonly noteColumns: ReadonlySet<string>;
	readonly diagnostics: readonly string[];
};

/** Derive known properties and link relationships once per snapshot. */
export function indexVault(snapshot: readonly VaultFile[]): VaultIndex {
	const files = new Map(snapshot.map((file) => [file.names.join("/"), file]));
	const resolutions: Record<string, string | null> = Object.create(null);
	const noteColumns = new Set<string>();
	const diagnostics: string[] = [];
	for (const [relative, file] of files) {
		const last = file.names.at(-1) ?? "";
		for (const alias of new Set([relative, relative.replace(/\.md$/i, ""), last, last.replace(/\.md$/i, "")])) {
			const key = alias.toLowerCase();
			resolutions[key] = Object.hasOwn(resolutions, key) && resolutions[key] !== relative ? null : relative;
		}
	}
	const byPath = new Map<string, FileValueInput>();
	for (const [relative, file] of files) {
		let raw: Record<string, unknown> = {};
		if (file.frontmatter !== undefined) {
			try {
				const data = readField(file.frontmatter);
				if (data !== undefined) {
					if (data === null || typeof data !== "object" || Array.isArray(data))
						throw new Error("Properties must be a mapping.");
					// The YAML parser returns a record after the frontmatter boundary check above.
					raw = data as Record<string, unknown>;
				}
			} catch (error) {
				diagnostics.push(`${relative}: ${error instanceof Error ? error.message : String(error)}`);
			}
		}
		const last = file.names.at(-1) ?? "";
		const dot = last.lastIndexOf(".");
		const ext = dot > 0 ? last.slice(dot + 1) : "";
		const basename = dot > 0 ? last.slice(0, dot) : last;
		const folder = file.names.slice(0, -1).join("/");
		const resolve = (target: string) => resolveLink(files, resolutions, folder, target);
		const properties = Object.fromEntries(
			Object.entries(raw).map(([name, value]) => {
				noteColumns.add(`note.${name}`);
				return [name, propertyValue(value, resolve, 0)];
			}),
		);
		const tags = [...new Set([...file.tags, ...frontmatterTags(raw.tags)].map((tag) => `#${tag.replace(/^#/, "")}`))];
		const links = file.links.map((path) => ({ path, resolvedPath: resolve(path) }));
		const embeds = file.embeds.map((path) => ({ path, resolvedPath: resolve(path) }));
		byPath.set(relative, {
			path: relative,
			name: /^md$/i.test(ext) ? basename : last,
			basename,
			ext,
			folder,
			size: file.size,
			mtime: new Date(file.modified),
			properties,
			tags,
			links,
			embeds,
			backlinks: [],
		});
	}
	for (const row of byPath.values()) {
		const seen = new Set<string>();
		for (const link of [...(row.links ?? []), ...(row.embeds ?? [])]) {
			const target = link.resolvedPath;
			if (!target || seen.has(target)) continue;
			seen.add(target);
			byPath.get(target)?.backlinks?.push({ path: row.path, resolvedPath: row.path });
		}
	}
	return { files, byPath, rows: [...byPath.values()], resolutions, noteColumns, diagnostics };
}

function frontmatterTags(value: unknown): string[] {
	if (typeof value === "string") return value.split(/[\s,]+/).filter(Boolean);
	return Array.isArray(value) ? value.filter((tag): tag is string => typeof tag === "string") : [];
}

function resolveLink(
	files: ReadonlyMap<string, VaultFile>,
	aliases: Record<string, string | null>,
	folder: string,
	target: string,
): string | null {
	const clean = target.split("#", 1)[0] ?? "";
	// Obsidian link targets always use `/`, independent of the machine's separator.
	const parts = clean.startsWith("/") ? [] : folder.split("/").filter(Boolean);
	for (const name of clean.split("/")) {
		if (name === "..") {
			if (parts.length === 0) return null;
			parts.pop();
		} else if (name && name !== ".") parts.push(name);
	}
	const local = parts.join("/");
	if (files.has(local)) return local;
	if (files.has(`${local}.md`)) return `${local}.md`;
	return aliases[clean.replace(/^\//, "").toLowerCase()] ?? null;
}

function propertyValue(value: unknown, resolve: (target: string) => string | null, depth: number): unknown {
	if (depth === 64) return null;
	if (typeof value === "string") {
		const link = /^!?\[\[([^|\]]+)(?:\|([^\]]*))?\]\]$/.exec(value);
		if (link?.[1]) return frontmatterLink(link[1], link[2], resolve(link[1]));
		if (/^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(value)) {
			const date = new Date(value.length === 10 ? `${value}T00:00:00` : value);
			if (Number.isFinite(date.getTime())) return dateValue(date, value.length === 10);
		}
	}
	if (Array.isArray(value)) return value.map((child: unknown) => propertyValue(child, resolve, depth + 1));
	if (value !== null && typeof value === "object") {
		return Object.fromEntries(
			Object.entries(value).map(([key, child]: [string, unknown]) => [
				key,
				propertyValue(child, resolve, depth + 1),
			]),
		);
	}
	return value;
}
