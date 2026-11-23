# web

SuperPlot public site. Next.js 16 static export, React 19. The site owns its own docs route: fumadocs is wired directly into this app (`source.config.ts`, `app/grid/docs/`, `lib/docs-source.ts`) and serves under `/grid/docs`.

## Commands

```bash
bun --filter web dev          # emit-sample-sources + emit-examples, then dev server on port 3334 (source maps disabled, see below)
bun --filter web ingest       # grid examples:build + grid docs:api + emit-sample-sources + emit-examples; safe to run while dev is running
bun --filter web build        # ingest, then static export to out/
bun --filter web dev:preview  # grid examples:build + emit-examples, static build into .next-preview, then serve it on port 3335 (PORT env to change)
bun --filter web start        # serve out/ (run build first)
bun --filter web types:check  # fumadocs-mdx codegen + grid examples:build + emit-examples + tsc
bun --filter web lint         # eslint
```

- Next 16 allows one dev server per project. If a dev server is already running, preview changes with `dev:preview` instead of starting a second one.
- `dev:preview` does not run `emit-sample-sources.mjs` or the grid `docs:api`, so `public/samples/` and `public/grid/api/` keep whatever the last `ingest` or `build` wrote.
- Dev scripts pass `--disable-source-maps`: Turbopack's source maps leak memory (next.js#81161).
- `scripts/serve-out.mjs` is the small static file server used by `dev:preview`.

## How the site is built

The steps below run in this order. `build` runs all of them; `dev` runs steps 1c and 1d, then compiles pages on request.

1. **Bring in content from other packages** (`bun --filter web ingest`):
   1. `bun --filter @superplot/grid examples:build` builds `packages/grid/examples/*.ts` into `packages/grid/examples/dist/`. It adds `@see` links to the reference docs that link to each example. It only rewrites files whose content changed, so a running dev server never sees a missing folder.
   2. `bun --filter @superplot/grid docs:api` runs TypeDoc on the grid's public exports and writes the API reference to `public/grid/api/`. See [API reference](#api-reference-gridapi).
   3. `scripts/emit-sample-sources.mjs` copies each `packages/samples` sample's source, conversation and an `llms.txt` into `public/samples/`, and copies `packages/grid/AGENTS.md` to `public/grid/agents.md`.
   4. `scripts/emit-examples.mjs` reads `packages/grid/examples/dist/*.ts` and writes `lib/generated/examples.ts`. For each example it holds the id, the title, description, body and `@see` links from its leading JSDoc, and an `import()` of the built file. The `/grid/samples` pages render from that list, and `components/samples/example-host.tsx` mounts the example with the page's light or dark theme, mounting it again when the theme changes. `dev` does not build the examples, so `examples/dist/` has to exist from an earlier grid `build`, `examples:build` or `ingest`.
2. **Generate the MDX collections.** `fumadocs-mdx` reads `source.config.ts` and writes `.source/` with two collections: `docs` (`content/docs/`) and `samples` (`../samples/src/`). It runs on `postinstall` and again inside `dev` and `build`.
3. **Compile each MDX page:**
   - `<include>` tags pull a reference doc from `packages/grid/docs/reference/` into the page.
   - Remark plugins replace the MDX extensions (`<usage-pattern>`, `doc-gen:file`, mermaid). See [MDX extensions](#mdx-extensions).
   - The rehype plugin `lib/rehype-grid-docs-links.ts` rewrites every link in the page, including links in included content. See [Link rewriting](#link-rewriting).
4. **Render.** Next renders the pages. The components available inside MDX come from `components/docs/mdx.tsx`.
5. **Export.** `next build` writes the static site to `out/` and copies `public/` into it unchanged, including `public/grid/api/`.

## Where content comes from

| Site part | Source | Edit it in |
|---|---|---|
| `/grid/docs/*` pages | `content/docs/*.mdx` | `content/docs/` |
| Reference sections in docs pages | `packages/grid/docs/reference/*.md`, pulled in with `<include>` | `packages/grid/docs/reference/` |
| `/grid/api/*` (API reference) | JSDoc on the exports of `packages/grid` | `packages/grid/src`, `packages/grid/typedoc.json`, `typedoc/` |
| `/grid/docs/samples/*` | `packages/samples/src/samples/*` (`index.mdx` + `.ts`) | `packages/samples` |
| `/grid/samples` and `/grid/samples/<id>` | `packages/grid/examples/*.ts` | `packages/grid/examples/` |
| `/grid/demos` and `/grid/demos/<id>` | `packages/samples/src/demos/*` | `packages/samples/src/demos/` |
| Usage patterns in docs pages | `content/patterns/*.md`, pulled in with `<usage-pattern id>` | `content/patterns/` |
| `/grid/agents.md` | `packages/grid/AGENTS.md` | `packages/grid/AGENTS.md` |
| `/samples/<id>/llms.txt` | `packages/samples` sample sources | `packages/samples` |
| `/grid/docs/llms.txt` | the `/grid/docs` and `/grid/docs/samples` pages (not `/grid/samples`), listed by `app/grid/docs/llms.txt/route.ts` | those pages |
| Home page (`/grid`) | `components/home/*` and `lib/home-content.tsx`, rendered by `app/grid/page.tsx` | `components/home/`, `lib/home-content.tsx` |

## Content layout

Folders in this package:

```
content/docs/                docs pages (MDX, fumadocs collection)
content/patterns/            usage pattern registry (not pages; transcluded, see below)
app/grid/docs/               docs route, layout, and docs.css (all docs styling and theming)
app/grid/samples/            samples index and sample pages, built from the grid examples
components/docs/             components available inside MDX
components/samples/          example-host.tsx, which mounts a grid example in a sample page
lib/                         remark/rehype plugins, link rewriting and the maps it uses
lib/generated/               generated by scripts (gitignored)
public/grid/api/             API reference written by TypeDoc (gitignored)
scripts/                     emit-sample-sources.mjs, emit-examples.mjs, serve-out.mjs
typedoc/                     TypeDoc theme files and the plugin that rewrites reference doc links
```

## Link rewriting

Grid docs and JSDoc use links that work when read from the repo or from `node_modules`: relative paths to `.md`, `.ts` and `.d.ts` files. The web build turns them into site URLs. The source links are never changed, so local navigation keeps working.

**On docs pages.** `lib/rehype-grid-docs-links.ts` passes every link through `toWebDocsHref` in `lib/web-docs-href.ts`:

- Example link (`../../examples/dist/<id>.ts` or `examples/<id>.ts`) becomes `/grid/samples/<id>`, and gets an example icon before the link text.
- Reference doc link (`./grid-events.md#hover`, `../../docs/reference/viewmodel.md#lifecycle`) becomes the URL of the docs page that includes that file. The anchor is kept.
- Declaration link with a symbol anchor (`../../dist/renderer/types.d.ts#VTrackDef`) becomes the TypeDoc page of that symbol. Only the anchor is used; the file path is ignored.
- Old JSDoc link `/docs/api-references/type-references#symbol` becomes the TypeDoc page of that symbol. Without an anchor it becomes the API reference index.
- A symbol with no TypeDoc page (it is not exported) links to `/grid/api/index.html`, and the build logs a warning.
- Any other `/docs/...` link becomes `/grid/docs/...`.

**On TypeDoc pages.** The plugin `typedoc/link-reference-docs.mjs` runs inside the grid `docs:api`:

- It rewrites relative links from JSDoc to reference docs (`@see [Data layout](../../docs/reference/viewmodel.md#data-layout)`) into the docs page URL, with the anchor kept.
- It runs before TypeDoc renders, so TypeDoc does not copy a mapped `.md` file into `public/grid/api/media/`.
- A reference file that no docs page includes keeps its `media/` link.

**The maps behind it.** Both outputs use the same maps, so a link goes to the same page from a docs page and from a TypeDoc page.

- `lib/reference-doc-pages.mjs`: reference file name to docs page URL. Built by scanning the `<include>` tags in `content/docs/`. It is plain JS so that TypeDoc can load it; `lib/reference-docs.ts` wraps it for the Next build.
- `lib/api-reference.ts`: symbol name (case-insensitive) to TypeDoc page URL. Built by listing the files in `public/grid/api/{classes,interfaces,types,functions,variables,enums}/`. TypeDoc names each file `<entry point>.<Symbol>.html`.

## API reference (`/grid/api`)

- TypeDoc is configured in `packages/grid/typedoc.json`. The entry points are `src/index.ts` and `src/renderer/index.ts`, so only what they export gets a page.
- Private, protected and `@internal` members are left out. `@internal` only hides a member from the site; it stays exported and keeps its JSDoc in `.d.ts`.
- `typedoc/theme.css` sets the site colors for light and dark mode. `typedoc/theme.js` keeps TypeDoc's theme choice in sync with the site's `sp-theme` setting, in both directions.
- `hostedBaseUrl` makes TypeDoc write `public/grid/api/sitemap.xml`.
- The docs sidebar links to it from `content/docs/meta.json`.
- A warning that a type is "not included in the documentation" means an exported symbol uses a type that is not exported. That type shows as plain text instead of a link. To list them: `cd packages/grid && bunx typedoc 2>&1 | grep "not included in the documentation"`.

Gotchas:

- `typedoc/link-reference-docs.mjs` hard-codes the docs path `/grid/docs`, because TypeDoc cannot import `lib/site-config.ts` (TypeScript). If the docs path changes, change it in both files.
- `next dev` serves files in `public/` only by their exact path, so `/grid/api/` returns 404 in dev. Links therefore use `/grid/api/index.html`. The static export serves both.
- TypeDoc has to run before the pages compile, because the symbol map reads its output folder. `ingest` and `build` run it first.
- The symbol map is built once per process. After regenerating the API reference while `dev` is running, restart `dev` if a symbol was added, removed or renamed.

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

Handled by `lib/remark-usage-pattern.ts`, rendered by `components/docs/usage-pattern.tsx`. An unknown id, missing intent, or missing code block fails the build. Editing a pattern file updates every page that embeds it; do not link to pattern files or turn them into pages.

### File regions

Embed a source file, or a marked region of it, via fumadocs-docgen (`lib/file-region-generator.ts`). The sample pages use it to show their `sample.ts`:

````mdx
```json doc-gen:file
{ "file": "packages/samples/src/samples/headless-sort/sample.ts", "codeblock": { "lang": "ts" } }
```
````

To embed only part of a file, mark it in the source with `// #region <name>` / `// #endregion <name>` and append `#<name>` to the `file` path.

JSDoc comments are stripped from the output. Omit `codeblock` to inline the text as a paragraph.

### Mermaid

Standard ```mermaid fences render through `components/docs/mermaid.tsx`.

### `<include cwd>path</include>`

fumadocs' built-in include. Docs pages use it to embed a grid reference doc, for example `<include cwd>../grid/docs/reference/viewmodel.md</include>`. A reference file can be included by one docs page only; `lib/reference-doc-pages.mjs` builds the file-to-page map from these tags and fails the build if a file is included twice.

## Components available in MDX

Registered in `components/docs/mdx.tsx`. Notable ones:

- `<DocDiagram id="..." />` - inlines an SVG from `public/` so `currentColor` strokes follow the page theme. The id registry (file + aria label) lives in `components/docs/doc-diagram.tsx`; add new diagrams there.
- `<Term>` - hoverable term definitions.
- `<Pill kind="dimension|measure">` - Tableau-style field pills.
- `<SampleDemo id="...">` - runs a `packages/samples` sample inside a page.
- `<SampleConversation>` - registered, but no page uses it at the moment.
- `<PivotDemo rows="..." columns="...">` - mounts the pivot playground from `packages/samples`.
- `UsagePattern` is registered but never written by hand; `<usage-pattern id>` emits it.

## Changes `dev` does not pick up

The dev server reloads edits to this package and to `packages/samples`, and recompiles a docs page when its MDX or an included reference doc changes. These changes need an extra step:

| Change | Why | Fix |
|---|---|---|
| Code in `packages/grid/src` | web imports `@superplot/grid` from its `dist/` | `bun --filter @superplot/grid build`, or keep `bun --filter @superplot/grid watch` running |
| `packages/grid/src/renderer/grid.less` | `grid.css` is built separately, and `watch` does not rebuild it | `bun --filter @superplot/grid build:css` |
| An example in `packages/grid/examples/` (new, changed or removed), or an example link in a reference doc | the sample pages read `examples/dist/`, which only the grid build writes, and `lib/generated/examples.ts` is written when `dev` starts | `bun --filter web ingest` |
| JSDoc or exports in `packages/grid/src` (API reference) | `public/grid/api/` is written only by the grid `docs:api` | `bun --filter web ingest`; restart `dev` if a symbol was added, removed or renamed |
| `packages/grid/AGENTS.md` | copied to `public/grid/agents.md` when `dev` starts | `bun --filter web ingest` |
| Page sources and conversations of `packages/samples` in `public/samples/` | copied when `dev` starts (the sample code itself reloads) | `bun --filter web ingest` |
| `content/patterns/*.md` | the usage-pattern plugin reads pattern files itself, so the pages that embed them are not recompiled | touch the MDX page that embeds the pattern, or restart `dev` |
| `source.config.ts` or the remark/rehype plugins in `lib/` | pages compiled with the old code are served from the dev cache | clear the dev cache (below) |

**Clearing the dev cache.** Turbopack keeps its dev cache on disk in `.next/dev`, including failed builds and pages compiled with older plugin code, and the cache survives restarts. If an edit or a fixed error still does not show up after a restart, stop the dev server, then run from the repo root:

```bash
rm -rf packages/web/.next/dev
```

```bash
bun web:start
```

## Infra notes for doc writing

- **Monospace font**: `app/layout.tsx` loads JetBrains Mono with `adjustFontFallback: false` and an explicit `fallback` list. The Google Fonts `latin` subset has no box-drawing characters, and next/font's default fallback face is a resized Arial, which breaks the alignment of ASCII diagrams in code blocks. `adjustFontFallback: false` only takes effect when `fallback` is also set.
- **Theming**: docs pages are themed by bridging web's `data-theme` attribute to fumadocs tokens in `app/grid/docs/docs.css`. There is no `.dark` class. Style new doc components with `doc-*` classes in that file, using the CSS variables (`--text`, `--text-muted`, `--font-mono`) so both themes work.
- **ESLint**: this package uses eslint 9 flat config with eslint-config-next. Keep eslint on ^9; eslint 10 breaks eslint-config-next's plugin stack.
