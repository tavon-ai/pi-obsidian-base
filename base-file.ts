// Read and replace an existing UTF-8 base using the same machine and permission checks as Pi Roam Files.
import { appendedPath, type Context, lastName, parentPath, pathBelow } from "@earendil-works/pi-roam/v1";
import { FILES_TEXT_MAX, type Files } from "@earendil-works/pi-roam/v1/files";
import type { PlainAccess } from "@earendil-works/pi-roam/v1/web";

export type FileCalls = Pick<PlainAccess<typeof Files>, "info" | "entry" | "read" | "upload">;
export type Source = { readonly text: string; readonly size: number; readonly bom: boolean };
export type SaveResult =
	| { readonly kind: "saved"; readonly source: Source }
	| { readonly kind: "changed" }
	| { readonly kind: "tooLarge" };

const encoder = new TextEncoder();

/** Join vault-relative names without allowing an empty name or traversal. */
export function vaultFilePath(root: string, names: readonly string[]): string | undefined {
	if (names.length === 0 || names.some((name) => name === "" || name === "." || name === ".." || /[/\0]/.test(name)))
		return undefined;
	let path = root;
	for (const name of names) {
		const next = appendedPath(path, name);
		if (next === undefined) return undefined;
		path = next;
	}
	const below = pathBelow(root, path);
	return below?.length === names.length && below.every((name, index) => name === names[index]) ? path : undefined;
}

/** Read an existing regular file without following its last component or a link into another folder. */
export async function readSource(files: FileCalls, path: string, ctx: Context): Promise<Source | undefined> {
	const folder = parentPath(path);
	if (folder === undefined) return undefined;
	const parent = await files.info({ path: folder }, ctx);
	if (parent.kind !== "directory" || parent.path !== folder) return undefined;
	const found = await files.entry({ folder, name: lastName(path) }, ctx);
	if (found.kind !== "present" || found.entry.kind !== "file" || found.entry.path !== path) return undefined;
	const file = await files.read({ path }, ctx);
	if (file.kind !== "text") return undefined;
	const bom = file.size === encoder.encode(file.text).length + 3;
	return { text: file.text, size: file.size, bom };
}

/** Replace one base after checking the original. The Files upload API has no compare-and-swap precondition. */
export async function saveSource(
	files: FileCalls,
	path: string,
	original: Source,
	text: string,
	ctx: Context,
): Promise<SaveResult> {
	const body = encoder.encode(original.bom ? `\uFEFF${text}` : text);
	if (body.length > FILES_TEXT_MAX) return { kind: "tooLarge" };
	const current = await readSource(files, path, ctx);
	const folder = parentPath(path);
	if (folder === undefined || current?.text !== original.text || current.size !== original.size)
		return { kind: "changed" };
	const { url } = await files.upload({ folder, name: lastName(path) }, ctx);
	const response = await fetch(url, { method: "PUT", body, signal: ctx.abortSignal ?? null });
	if (!response.ok) throw new Error(`Save failed (HTTP ${response.status}).`);
	return { kind: "saved", source: { text, size: body.length, bom: original.bom } };
}
