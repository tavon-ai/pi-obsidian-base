// Query a synthetic vault with global and local filters, date formulas, sorting, and groups.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { readBase } from "../base-format.ts";
import { noteMetadata } from "../note-metadata.ts";
import { evaluateTable } from "../table-model.ts";
import { indexVault } from "../vault-model.ts";

const example = new URL("../example/", import.meta.url);
const base = readBase(readFileSync(new URL("Projects.base", example), "utf8"));
const vault = indexVault([
	...["Northwind", "Juniper", "Larkspur"].map((name) => {
		const file = `${name}.md`;
		const source = readFileSync(new URL(`projects/${file}`, example), "utf8");
		return { names: ["projects", file], size: Buffer.byteLength(source), modified: 0, ...noteMetadata(source) };
	}),
	{ names: ["Projects.base"], size: 10, modified: 0, tags: [], links: [], embeds: [] },
]);

describe("table evaluation", () => {
	it("reads the example as visitors see it, with dates and tags still typed", () => {
		const result = evaluateTable(base, base.views[0]!, vault, "Projects.base");
		assert.deepEqual(result.diagnostics, []);
		assert.equal(result.count, 2);
		assert.deepEqual(
			result.groups[0]?.rows.map(({ relative }) => relative),
			["projects/Northwind.md", "projects/Juniper.md"],
		);
		assert.equal(result.columns[0]?.label, "Project");
		assert.equal(result.groups[0]?.rows[0]?.cells[3]?.type, "Date");
		assert.deepEqual(result.groups[0]?.summary[4], { type: "Number", value: 7 });
		assert.deepEqual(vault.byPath.get("projects/Juniper.md")?.links, [
			{ path: "Northwind", resolvedPath: "projects/Northwind.md" },
		]);
	});

	it("uses explicit group order and excludes groups not listed", () => {
		const result = evaluateTable(
			base,
			{ ...base.views[1]!, groupOrder: ["Waiting", "Open"] },
			vault,
			"Projects.base",
		);
		assert.deepEqual(
			result.groups.map(({ label }) => label),
			["Waiting", "Open"],
		);
		assert.equal(result.count, 2);
		assert.equal(result.groups[0]?.rows[0]?.relative, "projects/Juniper.md");
	});

	it("applies none-of filter logic and resolves this.file from the base rather than the row", () => {
		const config = readBase(
			`filters: {not: ['status == "Done"', 'status == "Waiting"']}\nviews:\n  - type: table\n    filters: 'this.file.path == "Projects.base" && file.hasTag("campaign")'\n`,
		);
		const result = evaluateTable(config, config.views[0]!, vault, "Projects.base");
		assert.deepEqual(
			result.groups[0]?.rows.map(({ relative }) => relative),
			["projects/Northwind.md"],
		);
	});

	it("reports invalid filters without pretending they matched everything", () => {
		const config = readBase(`filters: 'file.'\nviews: [{type: table}]\n`);
		const result = evaluateTable(config, config.views[0]!, vault, "Projects.base");
		assert.equal(result.count, 0);
		assert.ok(result.diagnostics.length > 0);
	});
});
