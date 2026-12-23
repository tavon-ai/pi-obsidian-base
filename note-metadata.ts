// Extract the frontmatter and searchable metadata without sending the note body to the browser.
import type { VaultFile } from "./vault.ts";

type NoteMetadata = Pick<VaultFile, "frontmatter" | "tags" | "links" | "embeds">;

const FRONTMATTER = /^---[ \t]*\r?\n(?:([\s\S]*?)\r?\n)?(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/;
const WIKI = /(!?)\[\[([^\]\n]+)\]\]/g;
const TAG = /(?:^|[\s(])#([\p{L}\p{M}\p{N}_/-]*[\p{L}\p{M}_/-][\p{L}\p{M}\p{N}_/-]*)/gu;
const MARKDOWN_LINK = /(!?)\[[^\]\n]*\]\(<?([^\s)>]+)>?(?:\s+"[^"\n]*")?\)/g;
const EXTERNAL = /^(?:[a-z][a-z\d+.-]*:|\/\/)/i;

/** Read note metadata from UTF-8 Markdown; links and tags in code spans and fenced blocks are ignored. */
export function noteMetadata(source: string): NoteMetadata {
	const header = FRONTMATTER.exec(source);
	const body = source
		.slice(header?.[0].length ?? 0)
		.replace(/^[ \t]{0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^\s*\1[ \t]*(?:\r?\n|$)|(?![\s\S]))/gm, "")
		.replace(/(`+)[^\n]*?\1/g, "");
	const tags = [...new Set([...body.matchAll(TAG)].map((hit) => hit[1]!))];
	const links = new Set<string>();
	const embeds = new Set<string>();
	for (const part of [body, header?.[1] ?? ""]) {
		for (const hit of part.matchAll(WIKI)) {
			const target = hit[2]?.split(/[|#]/, 1)[0];
			if (target) (hit[1] ? embeds : links).add(target);
		}
	}
	for (const hit of body.matchAll(MARKDOWN_LINK)) {
		const target = hit[2]?.split("#", 1)[0];
		if (!target || EXTERNAL.test(target)) continue;
		let name = target;
		try {
			name = decodeURIComponent(target);
		} catch {
			// Markdown can contain literal percent signs in destinations.
		}
		(hit[1] ? embeds : links).add(name);
	}
	return { frontmatter: header?.[1], tags, links: [...links], embeds: [...embeds] };
}
