# Build and rollout plan

1. Record the documented Obsidian Bases format, distinguish view-specific fields observed in independent implementations, and keep a synthetic vault fixture with a `.base` table and Markdown notes.
2. Add a Coding session side pane alongside Files. Treat the current session’s project folder as the vault root. Use the session's machine admission for reads and Pi Roam’s Files API for writes; never grant extra filesystem access.
3. Parse YAML with a document tree so editing a supported key keeps comments and settings this plugin doesn't understand. Evaluate filters and formulas with an independent expression runtime. Keep HTML and links from formulas inert by default.
4. Render table views with a result count, search, typed values, tags, and note previews. Add a view editor for columns and aliases, sort, grouping, filters, formulas, and row limits, with source editing for advanced settings. Save explicitly; refuse a save if the file changed on disk since it was opened. Never change note properties as part of saving a base.
5. Test round trips, filter and formula behavior, permissions, and save conflicts. Check the packaged plugin and exercise the UI at desktop and phone widths on a test Pi.
6. Publish the source at `tavon-ai/pi-obsidian-base`. Stage a pinned commit with its runtime dependencies on both Pi Roam installs, check, apply, verify, then record the working versions and update steps in `mdl/pi-roam-installs.md`.
