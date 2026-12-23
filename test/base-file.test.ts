// Existing-file guards, path containment, and the external edit check before an upload.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, epochOf } from "@earendil-works/pi-roam/v1";
import { type FileCalls, readSource, saveSource, vaultFilePath } from "../base-file.ts";

describe("base file access", () => {
	it("joins only vault-relative names on both machine path styles", () => {
		assert.equal(vaultFilePath("/vault", ["folder", "Grid.base"]), "/vault/folder/Grid.base");
		assert.equal(vaultFilePath("C:\\vault", ["folder", "Grid.base"]), "C:\\vault\\folder\\Grid.base");
		assert.equal(vaultFilePath("/vault", ["..", "Grid.base"]), undefined);
		assert.equal(vaultFilePath("C:\\vault", ["..\\Grid.base"]), undefined);
	});

	it("stops a save before minting an upload when the source has changed", async () => {
		const files = fileCalls("new text");
		const result = await saveSource(
			files,
			"/vault/Grid.base",
			{ text: "old text", size: 8, bom: false },
			"draft",
			context,
		);
		assert.deepEqual(result, { kind: "changed" });
	});

	it("does not read through a symbolic link", async () => {
		const files: FileCalls = {
			...fileCalls("data"),
			entry: async () => ({
				kind: "present",
				entry: { path: "/vault/Grid.base", name: "Grid.base", size: 0, modified: epochOf(0), kind: "symlink" },
			}),
			read: async () => assert.fail("must not follow the link"),
		};
		assert.equal(await readSource(files, "/vault/Grid.base", context), undefined);
	});
});

function fileCalls(text: string): FileCalls {
	return {
		info: async () => ({ path: "/vault", name: "vault", kind: "directory", size: 0, modified: epochOf(0) }),
		entry: async () => ({
			kind: "present",
			entry: { path: "/vault/Grid.base", name: "Grid.base", size: 0, modified: epochOf(0), kind: "file" },
		}),
		read: async () => ({ kind: "text", text, size: Buffer.byteLength(text) }),
		upload: async () => assert.fail("must not ask for an upload"),
	};
}
