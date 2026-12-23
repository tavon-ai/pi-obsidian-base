// Pin the documented YAML boundary and changes that leave unknown data intact.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { changeBase, readBase } from "../base-format.ts";

describe("Bases YAML", () => {
	it("reads both documented views and observed Obsidian sort fields", () => {
		const base = readBase(
			`views:\n  - type: table\n    name: Open\n    order: [file.name, due]\n    sort: [{column: due, direction: DESC}]\n    groupBy: {property: status, direction: ASC}\n    groupOrder: [Open, null]\n`,
		);
		assert.deepEqual(base.views[0]?.sort, [{ property: "due", direction: "DESC" }]);
		assert.deepEqual(base.views[0]?.groupOrder, ["Open", null]);
	});

	it("changes a table without removing a sibling view, comments, or unknown keys", () => {
		const source =
			"# vault query\nviews:\n  - type: table\n    limit: 4 # existing limit\n    future: 1\n  - type: map\n    coordinates: note.site\n";
		const patched = changeBase(source, { kind: "view", index: 0, key: "limit", value: 7 });
		assert.match(patched, /# vault query/);
		assert.match(patched, /limit: 7 # existing limit/);
		assert.match(patched, /future: 1/);
		assert.match(patched, /coordinates: note.site/);
		assert.equal(readBase(patched).views[0]?.limit, 7);
	});

	it("creates a first table in an empty document and writes nested mappings", () => {
		const first = changeBase("# empty\n", { kind: "addView", name: "Projects" });
		const labeled = changeBase(first, { kind: "label", property: "file.name", value: "Project" });
		assert.equal(readBase(labeled).views[0]?.name, "Projects");
		assert.equal(readBase(labeled).labels.get("file.name"), "Project");
	});

	it("rejects malformed, ambiguous, and expandable YAML", () => {
		assert.throws(() => readBase("views: [\n"));
		assert.throws(() => readBase("filters: {and: [], or: []}"), /exactly one/);
		assert.throws(() => readBase("filters: &f 'true'\nviews: [{type: table, filters: *f}]"), /Alias/);
		assert.throws(() => readBase("views: []\nviews: []"));
	});
});
