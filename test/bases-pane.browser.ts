// Exercise the real Roam page, environment scan, editor, and upload against a temporary vault.
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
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

it("configures and saves a table in Bases, then opens it by clicking the file in Files", {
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
		const basePath = join(vault, "Projects.base");
		const original = await readFile(basePath, "utf8");
		await writeFile(basePath, original.replace('date(due) + "1 day"', 'date(if(status == "Waiting", "", due))'));
		const juniper = join(vault, "projects", "Juniper.md");
		const note = await readFile(juniper, "utf8");
		await writeFile(
			juniper,
			note
				.replace("company: Juniper Design", 'company: "[[Northwind|Juniper Design]]"')
				.replace(
					"tags: [outreach]",
					`tags: [${Array.from({ length: 60 }, (_, i) => `campaign/long-category-${i}`).join(", ")}]`,
				),
		);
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
			'document.querySelector("[data-bases-pane] table") || document.body.textContent.includes("This view stopped with an error")',
		);
		assert.match(
			await browser.evaluate<string>(
				`document.querySelector('[data-bases-pane] tr[data-scroll-anchor="projects/Juniper.md"]')?.textContent ?? document.body.innerText`,
			),
			/Invalid date/,
		);
		assert.equal(
			await browser.evaluate('document.querySelector("[data-bases-pane] table").textContent.includes("Larkspur")'),
			false,
		);
		assert.equal(
			await browser.evaluate(`(() => {
			const pane = document.querySelector('[data-bases-pane]');
			const rows = [...pane.querySelectorAll('tr[data-scroll-anchor]')];
			const toolbar = pane.querySelector('input[aria-label="Search table"]').parentElement;
			return rows.length === 2 && rows.every(row => row.getBoundingClientRect().height <= 34) &&
				getComputedStyle(pane.querySelector('table')).tableLayout === 'fixed' &&
				toolbar.contains(pane.querySelector('[aria-label="Choose a base"]'));
		})()`),
			true,
			"long tag lists stay in one short row and search shares the controls bar",
		);
		assert.equal(
			await browser.evaluate(
				`document.querySelector('[data-bases-pane] button[title="Juniper Design"]')?.textContent`,
			),
			"Juniper Design",
		);
		await browser.evaluate(
			'Array.from(document.querySelectorAll("button")).find(button => button.textContent === "Configure…").click()',
		);
		await browser.wait("document.querySelector('input[value=\"Open projects\"]') !== null");
		assert.equal(
			await browser.evaluate(
				`Array.from(document.querySelectorAll('details')).filter(section => section.querySelector('summary')?.textContent.includes('Filters')).every(section => !section.open)`,
			),
			true,
		);
		await browser.evaluate(`(() => {
			const input = document.querySelector('input[value="Open projects"]');
			Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'Outreach projects');
			input.dispatchEvent(new Event('input', { bubbles: true }));
		})()`);
		await browser.wait("document.querySelector('input[value=\"Outreach projects\"]') !== null");
		await browser.evaluate(
			`Array.from(document.querySelectorAll('button')).find(button => button.textContent === 'Update draft' && !button.disabled).click()`,
		);
		await browser.evaluate(
			`Array.from(document.querySelectorAll('button')).find(button => button.textContent === 'Save base' && !button.closest('[data-bases-pane]')).click()`,
		);
		await browser.wait('document.body.textContent.includes("Base saved")');
		assert.match(await readFile(basePath, "utf8"), /name: Outreach projects/);
		await browser.reload();
		await browser.wait(
			'document.querySelector("[data-bases-pane] table")?.textContent.includes("Northwind Cooperative")',
		);
		await browser.click("[data-coding-add]");
		await browser.wait(`document.querySelector('[data-coding-add-item="pi.files.pane"]')`);
		await browser.click('[data-coding-add-item="pi.files.pane"]');
		await browser.wait(`document.querySelector('[data-files-entry="Projects.base"]')`);
		await browser.click('[data-files-entry="Projects.base"]');
		const fileTable = `document.querySelector('[data-files-shown="tavonai.bases.table"] table')`;
		await browser.wait(`${fileTable}?.textContent.includes("Northwind Cooperative")`);
		const visibleRow = `(() => {
			const table = ${fileTable};
			const row = table?.querySelector('tr[data-scroll-anchor]');
			if (!row) return false;
			const grid = table.parentElement.getBoundingClientRect();
			const bounds = row.getBoundingClientRect();
			return bounds.height > 0 && bounds.bottom <= grid.bottom;
		})()`;
		assert.equal(await browser.evaluate(visibleRow), true, "the first data row fits inside the grid's scroll area");
		await browser.reload();
		await browser.wait(`${fileTable}?.textContent.includes("Northwind Cooperative")`);
		await browser.size(PHONE);
		await browser.wait(visibleRow);
		await browser.click("[data-files-viewers]");
		await browser.wait(`document.querySelector('[data-files-viewer="pi.files.text"]')`);
		await browser.click('[data-files-viewer="pi.files.text"]');
		await browser.wait(
			`document.querySelector('[data-files-shown="pi.files.text"]')?.textContent.includes("Outreach projects")`,
		);
		assert.deepEqual(browser.errors, []);
		assert.deepEqual(page.server.errors, []);
	} finally {
		await page.close(ctx);
	}
});
