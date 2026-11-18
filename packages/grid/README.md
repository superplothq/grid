# @superplot/grid

Headless grid and pivot table core: datasources, datamodels, viewmodels and the renderer, with no UI framework dependency.

## What gets published to npm

`files` in `package.json` decides what ships. npm also always includes `package.json` and this README.

- `dist/` - compiled JavaScript, `.d.ts` declarations (with JSDoc), source maps, and `grid.css`
- `AGENTS.md` - the entry point for agents, linking to everything below
- `docs/reference/` - reference docs for agents; also shown on the web docs
- `examples/dist/` - runnable examples, built from `examples/` with generated `@see` links; also shown on the web at `/grid/samples`. The example sources in `examples/` are not published.

Entry points (`exports`):

- `@superplot/grid` - the data layer: datasources (DuckDB WASM, REST, GraphQL) and datamodels. Importing it includes DuckDB WASM in your bundle.
- `@superplot/grid/renderer` - `Grid`, the viewmodels and the renderers. An app that builds its viewmodel data itself only needs this one.
- `@superplot/grid/renderer/*` - single renderer modules
- `@superplot/grid/grid.css` - the grid stylesheet

## Scripts

```bash
# Compile src/renderer/grid.less to dist/grid.css
bun --filter @superplot/grid build:css

# examples:build, build:css, then compile TypeScript to dist/
bun --filter @superplot/grid build

# Recompile TypeScript on change (does not rebuild grid.css or examples/dist/)
bun --filter @superplot/grid watch

# Delete dist/ and examples/dist/
bun --filter @superplot/grid clean

# Lint; add --fix to apply automatic fixes
bun --filter @superplot/grid lint

# Copy examples/ to examples/dist/ and add the generated @see links (see Examples)
bun --filter @superplot/grid examples:build

# Type-check the example sources in examples/ against the built package (run build first)
bun --filter @superplot/grid examples:check

# Run the unit tests (src/**/*.test.ts) with mocha
bun --filter @superplot/grid test:unit

# Same as test:unit, but waits for a debugger to attach before running
bun --filter @superplot/grid test:debug
```

## Examples

**Writing an example.** Create `examples/<id>.ts`; the file name is the id. Start the file with a JSDoc block: its first paragraph is the title, its second paragraph is a one-sentence description, and everything after that is the body, written in markdown. Then export `mount(el, { theme }) => cleanup`, and import the grid only through its public entry points, such as `@superplot/grid/renderer`. Files in subfolders of `examples/` are shared code that examples import, and are not examples themselves.

```ts
/**
 * Nested column facets
 *
 * Group columns under multi-level headers by repeating labels in the column facets.
 *
 * Body in markdown...
 *
 * @see [A hand-written link](https://example.com)
 */
```

**Linking from reference docs.** A reference doc links to an example by its built path, such as `../../examples/dist/nested-column-facets.ts`. On the web, that link becomes `/grid/samples/<id>`.

**Generated `@see` links.** `examples:build` (run by `build`) copies `examples/` to `examples/dist/`. While copying, it finds every link to an example in `docs/reference/*.md`, takes the closest heading above the link (or the file name when there is none), and appends `@see [<heading>](../../docs/reference/<file>.md#<anchor>)` to the bottom of that example's JSDoc. Hand-written `@see` lines are kept, with their relative paths adjusted for the extra folder level; a generated link that duplicates one is skipped. The sources in `examples/` are never changed.

**`examples/dist/` is generated.** It is gitignored and overwritten on every build. Edit the sources in `examples/`.
