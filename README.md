# Obsidian Bases

Open and configure Obsidian `.base` tables without running Obsidian. In a Pi Roam Coding session, click a `.base` file in **Files** to open its table in a file tab. Switch to **Text** in the tab's viewer menu to read the raw YAML. You can also choose **+ → Obsidian Bases** beside Chat and pick a base from the vault. The project's configured folder is the vault root; point it at the same folder you open as the vault in Obsidian. Refresh the vault after external changes. Click a file name to preview the original text.

Use **Configure…** to choose, label, and reorder columns; add ordered sorts, grouping, filters and formulas; or set a row limit. **YAML source** edits the same draft and exposes advanced settings. **Save base** updates the existing `.base` only. Unsaved drafts survive navigation and plugin Apply in the same page, not a browser reload. Pi Roam machine **Read** can render; **Use** is required to save. The save checks for an external edit, but Pi Roam's upload API can't make that check and replacement atomic. Don't edit the same `.base` simultaneously in both apps.

## Compatibility

- Table views support view switching, filters, formulas, column order and labels, sorting, grouping, manual group order, summaries, row height, and column widths. Other view types are preserved in YAML, not rendered. Formula functions use the independent [Bases expression runtime](https://github.com/callumalpass/obsidian-bases-expression), not Obsidian's engine. Exact parity isn't guaranteed; HTML and media returned by a formula display as text. Unsupported functions produce diagnostics or cell errors.
- The app doesn't render Markdown embeds, change note properties, or create notes. The vault index is a snapshot, not a live watcher. `file.ctime` is unavailable from the Pi Roam machine API and the expression runtime defaults it to the epoch. Inline tags, wiki links and Markdown links are indexed without an Obsidian metadata cache; ambiguous link targets and complex Markdown may resolve differently. Creation of attachments and plugins' own functions are out of scope.
- Dot entries, `node_modules`, and symlinks are skipped. A scan fails rather than silently dropping files if it exceeds 12,000 entries, 1 MiB per note, 128 MiB of Markdown, or 2 MiB of returned metadata. Notes and bases need to be UTF-8. Bases are limited to 1 MiB. The YAML editor preserves unknown fields; normal formatting can change when editing YAML through the form. YAML aliases and custom tags aren't supported.

See the [format notes](docs/base-format.md) and [implementation plan](PLAN.md). The [synthetic example](example/) can be opened as a project without importing any personal notes.

## Install

Requires Pi Roam 1.10 or later. On a machine with npm, install from a Git source in the Plugins page or from the CLI:

```sh
pi-roam plugin install git:github.com/tavon-ai/pi-obsidian-base
```

If Pi Roam's service can't run npm, install from a checkout. Run `npm ci --ignore-scripts --omit=dev --omit=peer` in the checkout, then `pi-roam plugin check /path/to/checkout` and `pi-roam plugin install /path/to/checkout`. Dependency changes to a folder source may require a Pi Roam restart. Check `pi-roam plugin list` and open the app to verify.

For development, use Node 26.15.1 or later. Run `npm ci --ignore-scripts`, `npm run check`, and `npm run test:unit`. To test the page and a real save in a temporary vault, run `PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=/path/to/chromium npm run test:browser`.
