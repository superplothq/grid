# SuperPlot Grid

A high-performance, headless JavaScript grid and pivot table. The core is fully framework-agnostic and exposes APIs for data modeling, viewmodel construction, and rendering, with React bindings provided on top.

## Links

- Get started: https://superplot.dev/grid/docs
- Documentation: https://superplot.dev/grid/docs
- Samples: https://superplot.dev/grid/samples

## Packages

This is a Bun workspace made up of the following packages:

- **packages/grid** (`@superplot/grid`, published to npm) - Headless grid / pivot table core (TypeScript, DuckDB, SQL-based querying). See [packages/grid/README.md](packages/grid/README.md).
- **packages/frameworks** (`@superplot/react`, published to npm) - Framework bindings (React 18).
- **packages/web** (private) - SuperPlot public site (Next.js, static export) that hosts superplot.dev. See [packages/web/README.md](packages/web/README.md).
- **packages/playground** (private) - React app for developing features and triaging bugs against the grid.
- **packages/samples** (private) - Grid samples shown on the docs site under `/grid/docs/samples`.

## Getting started

```bash
# clone the repository

bun install

# Start the playground dev server on http://localhost:3000 (port set in packages/playground/webpack.config.js)
bun run playground:start

# Start the web dev server on http://localhost:3334 (port set by the `dev` script in packages/web/package.json)
bun run web:start

# Build @superplot/grid, then @superplot/react (the React bindings build against the grid output)
bun run grid:build

# Delete packages/web/out, then build the static site into it
bun run web:build

# Run the `lint` script of every package that has one
bun run lint

# Run the `clean` script of every package that has one (deletes build output such as dist/)
bun run clean
```

## Package scripts

Packages with a README list their scripts there. The scripts of the other packages:

```bash
# frameworks: compile to dist/, recompile on change, delete dist/, lint
bun --filter @superplot/react build
bun --filter @superplot/react watch
bun --filter @superplot/react clean
bun --filter @superplot/react lint

# playground: dev server, production build to dist/, delete dist/, lint
bun --filter playground start
bun --filter playground build
bun --filter playground clean
bun --filter playground lint

# samples: type-check, lint, delete .turbo/
bun --filter samples types:check
bun --filter samples lint
bun --filter samples clean
```

## Learn more

See https://superplot.dev/grid/docs for guides, the API reference, and live samples.

## License

Released under the [MIT License](./LICENSE).
