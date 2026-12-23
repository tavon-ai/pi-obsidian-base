// Exercise the real Roam page, environment scan, editor, and upload against a temporary vault.
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import { CodingApp, Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	DESKTOP,
	openPage,
	owner,
	PHONE,
	targetPath,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";

const PANE = "tavonai.bases.pane";

it("opens Bases beside Chat from the same menu as Files, then configures and saves a table", {
	skip: BROWSER_SKIP,
}, async (t) => {
	// Roam doesn't allow the test plugin to contain its built-in plugins (in the dev dependency).
	const source = fileURLToPath(new URL("../", import.meta.url));
	const pluginDir = await mkdtemp(join(tmpdir(), "roam-bases-"));
	t.after(() => rm(pluginDir, { recursive: true, force: true }));
	for (const name of await readdir(source)) {
		if (/\.(ts|tsx|css|json)$/.test(name) || name === "README.md")
			await cp(join(source, name), join(pluginDir, name));
	}
	const dependencies = join(pluginDir, "node_modules");
	await mkdir(dependencies);
	for (const name of ["obsidian-bases-expression", "yaml", "moment"]) {
		await cp(join(source, "node_modules", name), join(dependencies, name), { recursive: true, dereference: true });
	}
	const page = await openPage({ plugins: [pluginDir], as: owner, viewport: DESKTOP }, ctx);
	try {
		assert.deepEqual(page.server.errors, []);
		assert.deepEqual(page.server.plugins.value.install, []);
		const vault = join(page.server.home, "obsidian-example");
		await cp(new URL("../example/", import.meta.url), vault, { recursive: true });
		const store = await thingsStore(page.server.host, ctx);
		const project = await store.makeWorkspace(
			{
				kind: Project.name,
				workspace: store.pi,
				name: "Example vault",
				input: { folder: vault },
				by: { kind: "manual" },
			},
			ctx,
		);
		const session = await store.makeWorkspace(
			{ kind: SessionWorkspace.name, workspace: project, name: "Vault session", input: {}, by: { kind: "manual" } },
			ctx,
		);
		await page.open(
			targetPath(
				[store.pi, project, session],
				{ kind: "workspace", workspace: session },
				{ kind: "app", app: CodingApp },
			),
		);
		const { browser } = page;
		await browser.wait(
			'document.querySelector("[data-coding-add]") || document.querySelector("[data-plugins-chip=failed]")',
		);
		if (await browser.evaluate('document.body.textContent.includes("1 plugin failed")')) {
			await browser.evaluate(`document.querySelector('[data-plugins-chip]').click()`);
			await browser.wait(
				`document.querySelector('[data-chrome-plugin-state="failed"] a, a[data-chrome-plugin-state="failed"]')`,
			);
			await browser.evaluate(
				`document.querySelector('[data-chrome-plugin-state="failed"] a, a[data-chrome-plugin-state="failed"]').click()`,
			);
			await browser.wait(`!document.querySelector('[data-chrome-plugins-list]')`);
			assert.fail(await browser.evaluate<string>("document.body.innerText"));
		}
		assert.equal(await browser.evaluate('document.querySelector("[data-bases-pane]")'), null);
		await browser.click("[data-coding-add]");
		await browser.wait(`document.querySelector('[data-coding-add-item="pi.files.pane"]')`);
		await browser.click(`[data-coding-add-item="${PANE}"]`);
		await browser.wait(`document.querySelector('[data-bases-pane] [role="combobox"]')`);
		assert.equal(await browser.evaluate(`Boolean(document.querySelector('[data-pane-solo="transcript"]'))`), true);
		await browser.click('[data-bases-pane] [role="combobox"]');
		await browser.wait(
			`Array.from(document.querySelectorAll('[role="option"]')).some(option => option.textContent === 'Projects.base')`,
		);
		await browser.evaluate(
			`Array.from(document.querySelectorAll('[role="option"]')).find(option => option.textContent === 'Projects.base').click()`,
		);
		await browser.wait(
			'document.querySelector("[data-bases-pane] table")?.textContent.includes("Northwind Cooperative")',
		);
		assert.equal(
			await browser.evaluate('document.querySelector("[data-bases-pane] table").textContent.includes("Larkspur")'),
			false,
		);
		await browser.evaluate(
			'Array.from(document.querySelectorAll("button")).find(button => button.textContent === "Configure…").click()',
		);
		await browser.wait("document.querySelector('input[value=\"Open projects\"]') !== null");
		await browser.evaluate(`(() => {
			const input = document.querySelector('input[value="Open projects"]');
			Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'Outreach projects');
			input.dispatchEvent(new Event('input', { bubbles: true }));
		})()`);
		await browser.wait("document.querySelector('input[value=\"Outreach projects\"]') !== null");
		await browser.evaluate(
			`Array.from(document.querySelectorAll('button')).find(button => button.textContent === 'Update draft' && !button.disabled).click()`,
		);
		await browser.escape();
		await browser.wait(`!document.querySelector('input[value="Outreach projects"]')`);
		await browser.evaluate(
			'Array.from(document.querySelectorAll("[data-bases-pane] button")).find(button => button.textContent === "Save base").click()',
		);
		await browser.wait('document.body.textContent.includes("Base saved")');
		assert.match(await readFile(join(vault, "Projects.base"), "utf8"), /name: Outreach projects/);
		await browser.reload();
		await browser.wait(
			'document.querySelector("[data-bases-pane] table")?.textContent.includes("Northwind Cooperative")',
		);
		await browser.size(PHONE);
		await browser.wait('document.querySelector("table")?.textContent.includes("Northwind Cooperative")');
		assert.deepEqual(browser.errors, []);
		assert.deepEqual(page.server.errors, []);
	} finally {
		await page.close(ctx);
	}
});
