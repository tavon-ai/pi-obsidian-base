# Obsidian Bases file format

A `.base` file is a YAML document containing a query and one or more views, not a database or a copy of the note contents. This reference separates Obsidian's documented schema from settings observed in its output and supported by independent renderers.

## Documented structure

Source: [Bases syntax](https://help.obsidian.md/bases/syntax), [Views](https://help.obsidian.md/bases/views), [Table view](https://help.obsidian.md/bases/views/table), [Functions](https://help.obsidian.md/bases/functions), and [Create a base](https://help.obsidian.md/bases/create-base).

| YAML key | Meaning |
| --- | --- |
| `filters` | Optional expression string or nested filter mapping. A mapping contains exactly one of `and`, `or`, `not`, each with a list of expressions and/or more mappings. `not` means none of its children match. Initially every vault file, including attachments, is a candidate. |
| `formulas` | Mapping of formula name to expression string. References use `formula.name`; circular dependencies are invalid. Formulas use the same expression language as filters. |
| `properties` | Mapping of property references to display settings, including `displayName`. A display name does not rename the property or change formula references. |
| `summaries` | Mapping of custom summary names to expression strings. A custom summary sees `values`, the list of values for the summarized property. |
| `views` | Ordered sequence of view mappings. The first is the default when no named view is requested. Each provides `type` and normally `name`. View types can carry settings not used by other views. |

A view's `filters` are ANDed with the root filters. `order` is the list of displayed property references (not a sort). `groupBy` is a mapping with `property` and `direction` (`ASC` or `DESC`). If `groupOrder` is present, it lists the only group values shown, in order; an empty list hides every group, and `null` names the group with no value. `limit` bounds the results. A view's `summaries` maps property references to a built-in or custom summary *name*. These aren't the definitions in the root mapping.

`note.foo` (or bare `foo`) reads a Markdown frontmatter property; `file.foo` reads metadata available for files; `formula.foo` reads a calculated value. `this.file` refers to the current base when opened as a file, or to the embedding or active file in other Obsidian contexts. Filters and formulas use operators and functions on numbers, strings, booleans, dates, durations, links, lists, and objects. This is not JavaScript. An embed can name a view as `![[Projects.base#Open tasks]]` or provide Bases YAML in a `base` code block.

## Table-specific fields

Obsidian documents sort behavior and row-height choices, but not every serialization key or value. The independently maintained [Quartz parser](https://github.com/quartz-community/bases-page/blob/main/src/parser.ts) and [view types](https://github.com/quartz-community/bases-page/blob/main/src/types.ts) record the shapes used in real files. This plugin writes `sort: [{ column: note.priority, direction: DESC }]`, with earlier entries taking priority, and accepts `property` as an alternate sort key. `columnSize` maps property references to pixel widths. `rowHeight` commonly uses `short`, `medium`, `tall`, or `extra`; unfamiliar values survive edits even when they don't change the display here. Obsidian also supports list, cards, Kanban, and plugin-provided layouts. Preserve their keys and do not claim to render them as tables.

There is no complete versioned schema covering every view plugin. For example, a Maps plugin chooses which frontmatter property gives a marker's location. A table editor must change only the keys it owns and leave such data alone. See the [README](../README.md) for the plugin's compatibility and limits.
