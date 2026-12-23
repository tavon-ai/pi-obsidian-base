// Scan one placed vault, never traversing symlinks or returning note bodies.
import { BACKGROUND_CONTEXT, type Context, invalid, pathBelow } from "@earendil-works/pi-roam/v1";
import type { ExecutionEnv, FileError, Result } from "@earendil-works/pi-roam/v1/server";
import { noteMetadata } from "./note-metadata.ts";
import type { VaultFile } from "./vault.ts";

type Reach = (path: string, context: Context) => Promise<string>;

const MAX_ENTRIES = 12_000;
const MAX_NOTE_BYTES = 1024 * 1024;
const MAX_READ_BYTES = 128 * 1024 * 1024;
const MAX_METADATA_BYTES = 2 * 1024 * 1024;
const UTF8 = new TextDecoder("utf-8", { fatal: true });
const bytes = new TextEncoder();
const NO_METADATA = { tags: [], links: [], embeds: [] };

/** Read a bounded snapshot or fail without returning a partial table. */
export async function scanVault(env: ExecutionEnv, root: string, reach: Reach, ctx: Context): Promise<VaultFile[]> {
	const files: VaultFile[] = [];
	const folders = [root];
	let entries = 0;
	let readBytes = 0;
	let metadataBytes = 0;
	for (const folder of folders) {
		ctx.abortSignal?.throwIfAborted();
		if ((await reach(folder, ctx)) !== folder)
			throw problem("A vault folder moved or became a symbolic link. Refresh the vault.");
		const reader = checked(await env.openDirReader(folder, ctx));
		try {
			for (;;) {
				const batch = checked(await reader.next(128, ctx));
				for (const entry of batch.entries) {
					if (++entries > MAX_ENTRIES)
						throw problem("The vault exceeds 12,000 entries. Use a smaller project folder.");
					if (entry.name.startsWith(".") || entry.name === "node_modules" || entry.kind === "symlink") continue;
					const names = pathBelow(root, entry.path);
					if (names === undefined || names.length === 0)
						throw problem("A vault entry is outside the project folder.");
					if (entry.kind === "directory") {
						folders.push(entry.path);
						continue;
					}
					if (entry.kind !== "file") continue;
					let metadata: ReturnType<typeof noteMetadata> = NO_METADATA;
					if (/\.md$/i.test(entry.name)) {
						const source = await readNote(env, entry.path, reach, ctx);
						readBytes += source.size;
						if (readBytes > MAX_READ_BYTES)
							throw problem("The vault's notes exceed 128 MiB. Use a smaller project folder.");
						metadata = noteMetadata(source.text);
					}
					metadataBytes +=
						128 +
						[
							...names,
							metadata.frontmatter ?? "",
							...metadata.tags,
							...metadata.links,
							...metadata.embeds,
						].reduce((total, text) => total + bytes.encode(text).length, 0);
					if (metadataBytes > MAX_METADATA_BYTES)
						throw problem("The vault metadata exceeds 2 MiB. Use a smaller project folder.");
					files.push({
						names: [...names],
						size: entry.size,
						modified: Math.max(0, Math.floor(entry.mtimeMs)),
						...metadata,
					});
				}
				if (batch.done) break;
			}
		} finally {
			await reader.close(BACKGROUND_CONTEXT);
		}
	}
	return files;
}

async function readNote(
	env: ExecutionEnv,
	path: string,
	reach: Reach,
	ctx: Context,
): Promise<{ text: string; size: number }> {
	if ((await reach(path, ctx)) !== path)
		throw problem("A vault note moved or became a symbolic link. Refresh the vault.");
	const reader = checked(await env.openBinaryReader(path, { noFollow: true }, ctx));
	try {
		const { name, size } = checked(await reader.info(ctx));
		if (size > MAX_NOTE_BYTES) throw problem(`${name} exceeds the 1 MiB per-note limit.`);
		const body = checked(await reader.read(0, size, ctx));
		try {
			if (body.includes(0)) throw new Error("NUL byte");
			return { text: UTF8.decode(body), size };
		} catch {
			throw problem(`${name} isn't a UTF-8 Markdown note.`);
		}
	} finally {
		await reader.close(BACKGROUND_CONTEXT);
	}
}

function checked<T>(result: Result<T, FileError>): T {
	if (result.ok) return result.value;
	throw problem(result.error.message);
}

function problem(message: string) {
	return invalid("args", `tavonai.bases: ${message}`);
}
