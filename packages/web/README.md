# web

SuperPlot public site. Next.js 16 static export, React 19. The site owns its own docs route: fumadocs is wired directly into this app (`source.config.ts`, `app/grid/docs/`, `lib/docs-source.ts`) and serves under `/grid/docs`.

## Commands

```bash
bun --filter web dev          # emit-sample-sources + emit-examples, then dev server on port 3334 (source maps disabled, see below)
bun --filter web ingest       # grid examples:build + emit-sample-sources + emit-examples; safe to run while dev is running
bun --filter web build        # ingest, then static export to out/
bun --filter web dev:preview  # grid examples:build + emit-examples, static build into .next-preview, then serve it on port 3335 (PORT env to change)
bun --filter web start        # serve out/ (run build first)
bun --filter web types:check  # fumadocs-mdx codegen + grid examples:build + emit-examples + tsc
bun --filter web lint         # eslint
```

`postinstall` runs `fumadocs-mdx` after `bun install`, which generates the MDX collections in `.source/`.

`ingest` brings in everything the site takes from other packages: it builds the grid examples into `packages/grid/examples/dist/`, copies the `packages/samples` sources and `AGENTS.md` into `public/`, and writes `lib/generated/examples.ts`. Run it while `dev` is running after changing an example, a link to an example in a reference doc, `AGENTS.md` or a `packages/samples` page; the dev server picks up the files it writes. The grid examples build only rewrites files whose content changed, so the dev server never sees a missing folder.

Scripts in `scripts/`:

- `emit-sample-sources.mjs` - copies each `packages/samples` sample's source, conversation and an `llms.txt` into `public/samples/`, and copies `packages/grid/AGENTS.md` to `public/grid/agents.md`
- `emit-examples.mjs` - reads the built examples in `packages/grid/examples/dist/*.ts` and writes `lib/generated/examples.ts` (see Examples below). `dev` does not run the grid `examples:build`, so `examples/dist/` has to exist from an earlier grid `build` or `examples:build`.
- `serve-out.mjs` - small static file server used by `dev:preview`

- Next 16 allows one dev server per project. If a dev server is already running, preview changes with `dev:preview` instead of starting a second one.
- `dev:preview` does not run `emit-sample-sources.mjs`, so `public/samples/` keeps whatever the last `dev` or `build` wrote.
- Dev scripts pass `--disable-source-maps`: Turbopack's source maps leak memory (next.js#81161).

## Where content comes from

| Site part | Source | How it gets in | Edit it in |
|---|---|---|---|
| `/grid/docs/*` pages | `content/docs/*.mdx` | fumadocs `docs` collection | `content/docs/` |
| Reference sections in docs pages | `packages/grid/docs/reference/*.md` | `<include>` in a docs page | `packages/grid/docs/reference/` |
| Type tables and class outlines | JSDoc in `packages/grid/src` | `<auto-type-table>`, `<auto-class-outline>` at MDX compile time | `packages/grid/src` |
| `/grid/docs/samples/*` | `packages/samples/src/samples/*` (`index.mdx` + `.ts`) | fumadocs `samples` collection; `<SampleDemo>` runs the code | `packages/samples` |
| `/grid/samples` and `/grid/samples/<id>` | `packages/grid/examples/dist/*.ts`, built from `packages/grid/examples/` by the grid `examples:build` | `scripts/emit-examples.mjs` writes `lib/generated/examples.ts` | `packages/grid/examples/` |
| `/grid/demos` and `/grid/demos/<id>` | `packages/samples/src/demos/*` | `demos` registry in `packages/samples` | `packages/samples/src/demos/` |
| Usage patterns in docs pages | `content/patterns/*.md` | `<usage-pattern id>` | `content/patterns/` |
| `/grid/agents.md` | `packages/grid/AGENTS.md` | copied by `scripts/emit-sample-sources.mjs` | `packages/grid/AGENTS.md` |
| `/samples/<id>/llms.txt` | `packages/samples` sample sources | written by `scripts/emit-sample-sources.mjs` | `packages/samples` |
| `/grid/docs/llms.txt` | the `/grid/docs` and `/grid/docs/samples` pages (not `/grid/samples`) | `app/grid/docs/llms.txt/route.ts` | those pages |
| Home page (`/grid`) | `components/home/*` and `lib/home-content.tsx` | `app/grid/page.tsx` | `components/home/`, `lib/home-content.tsx` |

## Content layout

```
content/docs/                docs pages (MDX, fumadocs collection)
content/patterns/            usage pattern registry (not pages; transcluded, see below)
../samples/src/              samples collection (owned by packages/samples, mounted read-only here)
../grid/docs/reference/      grid reference docs, included into docs pages with <include>
../grid/examples/dist/       built grid examples, shown at /grid/samples
app/grid/docs/               docs route, layout, and docs.css (all docs styling and theming)
app/grid/samples/            samples index and sample pages, built from the grid examples
components/docs/             components available inside MDX
components/samples/          example-host.tsx, which mounts a grid example in a sample page
lib/                         remark/rehype plugins and generators behind the MDX extensions
lib/generated/               generated by scripts (gitignored)
scripts/                     emit-sample-sources.mjs, emit-examples.mjs, serve-out.mjs
```

## MDX extensions

All registered in `source.config.ts`. Paths in `path` attributes are repo-root relative.

### `<usage-pattern id="..." />`

Transcludes a canonical pseudo-code pattern from the registry at `content/patterns/<id>.md`. Renders a "Usage pattern" header with the pattern's intent as muted text, followed by the pseudo code highlighted per the fence language (defaults to `ts`).

A pattern file is frontmatter plus one fenced code block:

```markdown
---
id: dataflow-loop
intent: One-line statement of what the pattern guarantees.
---

​```ts
// the pseudo code
​```
```

Handled by `lib/remark-usage-pattern.ts`, rendered by `components/docs/usage-pattern.tsx`. An unknown id, missing intent, or missing code block fails the build - patterns cannot silently render as nothing. Patterns are single-source: edit the file in `content/patterns/` and every page embedding it updates. Keep pattern files as fragments; do not link to them directly or turn them into pages.

### `<auto-type-table path="..." name="..." />`

Property table generated from a TypeScript type, interface, or class in the grid source, using the JSDoc on each member. `lib/remark-type-table-with-docs.ts` additionally inserts the type's own JSDoc description as prose above the table. For derived types pass `type` (the type expression) plus `origname` (where the JSDoc lives):

```mdx
<auto-type-table path="packages/grid/src/datamodel/types.ts" name="SortEntry" />
<auto-type-table path="packages/grid/src/datamodel/types.ts" type="Omit<DataSchema, keyof Schema>" name="DataSchemaOwn" origname="DataSchema" />
```

### `<auto-class-outline path="..." name="..." />`

A `.d.ts`-style outline of a class, interface, or type alias, rendered as a `ts` code block (`lib/remark-class-outline.ts`). Follows types referenced in the signatures and appends their outlines (skipping node_modules). Optional attributes: `exclude="TypeA,TypeB"` to stop the type-following, `title="..."` for a code block title.

### File regions

Embed a marked region of a source file via fumadocs-docgen (`lib/file-region-generator.ts`). Mark the region in source with `// #region <name>` / `// #endregion <name>`, then:

````mdx
```json doc-gen:file
{ "file": "packages/grid/src/datamodel/types.ts#schema-subtype", "codeblock": { "lang": "ts" } }
```
````

JSDoc comments are stripped from the output. Omit `codeblock` to inline the text as a paragraph.

### Mermaid

Standard ```mermaid fences render through `components/docs/mermaid.tsx`.

### `<include cwd>path</include>`

fumadocs' built-in include. Docs pages use it to embed a grid reference doc, for example `<include cwd>../grid/docs/reference/viewmodel.md</include>`. A reference file can be included by one docs page only; `lib/reference-docs.ts` builds the file-to-page map from these tags and fails the build if a file is included twice.

## Components available in MDX

Registered in `components/docs/mdx.tsx`. Notable ones:

- `<DocDiagram id="..." />` - inlines an SVG from `public/` so `currentColor` strokes follow the page theme. The id registry (file + aria label) lives in `components/docs/doc-diagram.tsx`; add new diagrams there.
- `<Term>` - hoverable term definitions.
- `<Pill kind="dimension|measure">` - Tableau-style field pills.
- `<SampleDemo id="...">` - runs a `packages/samples` sample inside a page.
- `<SampleConversation>` - registered, but no page uses it at the moment.
- `<PivotDemo rows="..." columns="...">` - mounts the pivot playground from `packages/samples`.
- `TypeTable` - replaces fumadocs' type table so links in JSDoc go through the same link rewriting as pages.
- `UsagePattern` is registered but never written by hand; `<usage-pattern id>` emits it.

## Changes `dev` does not pick up

The dev server reloads edits to this package and to `packages/samples`, and recompiles a docs page when its MDX or an included reference doc changes. These changes need an extra step:

| Change | Why | Fix |
|---|---|---|
| Code in `packages/grid/src` | web imports `@superplot/grid` from its `dist/` | `bun --filter @superplot/grid build`, or keep `bun --filter @superplot/grid watch` running |
| `packages/grid/src/renderer/grid.less` | `grid.css` is built separately, and `watch` does not rebuild it | `bun --filter @superplot/grid build:css` |
| An example in `packages/grid/examples/` (new, changed or removed), or an example link in a reference doc | the sample pages read `examples/dist/`, which only the grid build writes, and `lib/generated/examples.ts` is written when `dev` starts | `bun --filter web ingest` |
| `packages/grid/AGENTS.md` | copied to `public/grid/agents.md` when `dev` starts | `bun --filter web ingest` |
| Page sources and conversations of `packages/samples` in `public/samples/` | copied when `dev` starts (the sample code itself reloads) | `bun --filter web ingest` |
| `content/patterns/*.md` | the usage-pattern plugin reads pattern files itself, so the pages that embed them are not recompiled | touch the MDX page that embeds the pattern, or restart `dev` |
| JSDoc-only changes in `packages/grid/src` used by type tables and outlines | the generators read the grid source at MDX compile time, so the page is not recompiled | touch the MDX page, or restart `dev` |
| `source.config.ts` or the remark/rehype plugins in `lib/` | pages compiled with the old code are served from the dev cache | clear the dev cache (below) |

**Clearing the dev cache.** Turbopack keeps its dev cache on disk in `.next/dev`, including failed builds and pages compiled with older plugin code, and the cache survives restarts. If an edit or a fixed error still does not show up after a restart, stop the dev server, then run from the repo root:

```bash
rm -rf packages/web/.next/dev
```

```bash
bun web:start
```

## Infra notes for doc writing

- **Links**: `lib/rehype-grid-docs-links.ts` rewrites links at build time, using `toWebDocsHref` in `lib/web-docs-href.ts`:
  - root-absolute `/docs/...` links (including inside grid JSDoc) become `/grid/docs/...`
  - a link to a reference file (`./grid-events.md#hover`, `../../docs/reference/viewmodel.md#lifecycle`) becomes the URL of the docs page that includes that file, keeping the anchor
  - a link to a grid example (`../../examples/dist/<id>.ts`, or `examples/<id>.ts`) becomes `/grid/samples/<id>`, without the `.ts`
- **Examples (`/grid/samples`)**: `lib/generated/examples.ts` holds each built example's id, the title, description, body and `@see` links from its leading JSDoc, and an `import()` of the file in `examples/dist/`. The `@see` links include the ones the grid build generates from the reference docs. The pages render from that list, and `components/samples/example-host.tsx` mounts the example with the page's light or dark theme, mounting it again when the theme changes.
- **Monospace font**: `app/layout.tsx` loads JetBrains Mono with `adjustFontFallback: false` and an explicit `fallback` list. The Google Fonts `latin` subset has no box-drawing characters, and next/font's default fallback face is a resized Arial, which breaks the alignment of ASCII diagrams in code blocks. `adjustFontFallback: false` only takes effect when `fallback` is also set.
- **Theming**: docs pages are themed by bridging web's `data-theme` attribute to fumadocs tokens in `app/grid/docs/docs.css`. There is no `.dark` class. Style new doc components with `doc-*` classes in that file, using the CSS variables (`--text`, `--text-muted`, `--font-mono`) so both themes work.
- **ESLint**: this package uses eslint 9 flat config with eslint-config-next. Keep eslint on ^9; eslint 10 breaks eslint-config-next's plugin stack.
