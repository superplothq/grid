---
title: Grid renderers
---

## Overview

Every cell the grid draws is drawn by a renderer: a function that receives the value and some context and returns the content of the cell. There are three kinds, one per kind of cell, plus the loading renderer for the surface shown while the viewmodel is blank.

| Renderer | Draws | Configured on |
|---|---|---|
| `CellRenderer` | a data cell | `VTrackDef.renderer`, per column |
| `FacetCellRenderer` | a facet value cell, such as "Q1" or "Europe" | `FacetDef.trackRenderer`, per facet level |
| `FacetHeaderRenderer` | the cell that labels a facet level, such as "Quarter" or "Region" | `FacetDef.headerRenderer`, per facet level |
| `LoadingRenderer` | the loading surface | `GridConfig.loadingRenderer` |

The first three are assigned through the viewmodel options, so they travel with the viewmodel and apply to a whole column or level. To override a renderer for some cells only, by facet value, use the grid's [matching rules](./grid-matchall.md).

All renderers share one ownership rule, described under [Ownership of the cell](#ownership-of-the-cell): return content and the grid places and later clears it, or return nothing and the renderer owns the element.

## Ownership of the cell

A renderer receives the element to draw into and returns one of:

| Return | What the grid does |
|---|---|
| a `string` | sets it as the cell's HTML, so it can carry markup such as an inline SVG |
| an `HTMLElement` or `HTMLElement[]` | replaces the cell's children with it |
| nothing (`undefined`) | leaves the element alone. The renderer has drawn into it and owns what is there |

Four rules follow from this and from how the grid reuses cells:

TODO[doc] mention where to store state, also mention it stays in the hotpath
- **A renderer is a pure function of its arguments.** The grid calls it again for the same cell on every `draw()`, and the element it receives may still hold the content of whatever it drew last. Produce the whole output from the value and the context every time. For a cell that should be empty, return an empty string, because returning nothing keeps the old content.
- **Returning nothing hands the element's lifecycle to the caller.** This is the path for frameworks: mount a root on the container on the first call, update it on later calls with the same `key`, and unmount in the `onCellRelease` hook of the `Grid` constructor. The grid measures cells right after the renderers run, so a framework that renders asynchronously has to flush before the `onBeforeMeasure` hook returns. The React bindings in `@superplot/react` do both.
- **Do not add event listeners to `ctx.container` or `ctx.cell`.** The grid reuses both elements: for the same cell on the next `draw()`, and for another cell after scrolling. It cannot remove a listener it did not add, so the listener runs twice after a redraw and for the wrong cell after reuse. Add listeners to elements the renderer creates, which are thrown away with the content, or use `ctx.on`, which the grid removes when the cell is drawn again or reused.
- **Handle keys through `ctx.on`, not through focusable elements.** The grid is one tab stop: Tab enters it once, and the arrow keys move focus between cells. A control the renderer draws, such as a `<button>`, must get `tabindex="-1"`, otherwise Tab stops at every such control in the grid. To make the control usable from the keyboard, listen with `ctx.on("keydown", handler)`, which receives the key presses while the cell has focus. Call `event.preventDefault()` in the handler to stop the grid's own handling of that key, such as moving focus. Call `ctx.on` on every render: the grid removes the listener each time the content is drawn again.

See [Cell pooling](./grid.md#cell-pooling) for when cells are rendered again and when they are reused as they are.

## Data cells

TODO[doc] remove this from here, refer to jsdoc
```ts
type CellRenderer<T> = (value: T, dataCtx: ValueCellDataContext, ctx: RendererContext) =>
  string | HTMLElement | HTMLElement[] | void;
```

- `value` is the cell value after the column's [value formatter](./grid-value-formatter.md), when one is set. The raw value is `dataCtx.rawValue`.
- `dataCtx` says which cell this is: `rowIndex` and `colIndex` in the viewmodel's `data`, and the `viewModel` itself, which gives access to `metadata`, `metaState` and neighbouring values.
- `ctx` says where to draw: `container` is the cell element, `key` identifies the cell across renders, and `on` adds a DOM listener on the cell.

A renderer that reads column metadata to draw a heat bar behind the value:

```ts
const heatRenderer: CellRenderer<number> = (value, dataCtx, ctx) => {
  const range = dataCtx.viewModel.metadata.getValueColumnMeta(dataCtx.colIndex);
  const pct = range ? Math.round(100 * (value - range.min) / (range.max - range.min)) : 0;
  ctx.container.style.background = `linear-gradient(90deg, #cfe8ff ${pct}%, transparent ${pct}%)`;
  return String(value);
};

const options: GridDataViewModelOptions = {
  vTrackDefs: [{}, { renderer: heatRenderer }],
};
```

Styles set on `ctx.container` stay until the element is reused, so set every style the cell depends on, on every call.

TODO[doc] mention this that this is the last resort to figure out height of the cell in case height is fixed
**Cell height.** The grid measures the data row height from one sample cell per column before the first render, by running the column's renderer on the first row's value. For a renderer whose height does not follow from the first value, set `cellHeight` on the `VTrackDef` to skip the measurement, or `sampleData` to measure a representative value instead. See [Row height](./grid.md#row-height).

```ts
const chartDef: VTrackDef<number[]> = {
  renderer: createChartRenderer({ chartType: "line", minHeight: 30 }),
  cellHeight: 30,
  sampleData: [1, 2, 3, 4, 5],
};
```

## Facet cells

TODO[doc] remove this from here, refer to jsdoc
```ts
type FacetCellRenderer<T = string> = (value: T, dataCtx: FacetDataContext, ctx: FacetRendererContext) =>
  FacetCellContent | string | HTMLElement | HTMLElement[] | void;
```

A facet cell shows one value of a facet level. For a merged cell, the one spanning several rows or columns, the renderer runs once for the whole span.

- `dataCtx.path` holds the facet values of this row or column across every level, so `path[dataCtx.level]` is the cell's own value and `path.slice(0, dataCtx.level)` its ancestors. For a column facet cell showing "Revenue" under "Q1", the path is `["Q1", "Revenue"]`. In a flat table it is the group path from the root group down to the row.
- `dataCtx.index` is the row or column index the cell starts at.
- `dataCtx.flatMeta` is present for the row facet of a flat table and carries the row's `depth`, `isLeaf` and `isExpanded`.
- `ctx.cell` is the grid cell and `ctx.container` the slot inside it that the returned content goes into. Style the cell to affect the whole cell, the container to affect only the content area.
- `ctx.render(viewModel)` redraws the grid. Call it after changing state in response to user input so the change shows at once.
- `ctx.on(type, handler)` adds a DOM listener on the cell, such as `keydown`. Key, focus and clipboard listeners run only for events on the cell itself.

**Slotted content.** Instead of a string or element, a facet renderer can return a `FacetCellContent`: an optional `left` slot, the `content`, and an optional `right` slot, laid out side by side. Each slot takes a string, an element or an array of elements. Use it for an expand chevron before the label, or a sort indicator after it.

A chevron on the row facet of a flat table. Enter on the focused row toggles the group too:

```ts
const groupFacet: FacetCellRenderer = (value, dataCtx, ctx) => {
  const chevron = document.createElement("span");
  chevron.textContent = dataCtx.flatMeta?.isExpanded ? "▾" : "▸";
  chevron.addEventListener("click", () => toggleGroup(dataCtx.path));
  ctx.on("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    toggleGroup(dataCtx.path);
  });
  return { left: chevron, content: value ?? "" };
};

const options: GridDataViewModelOptions = {
  facetDefs: { row: [{ text: "Region", trackRenderer: groupFacet }], col: [], axis: "col" },
};
```

Where `toggleGroup` does the fetching and ends with `updateData`, a reassignment and a draw. See [expand / collapse / toggleExpand](./viewmodel.md#expand--collapse--toggleexpand).

## Facet headers

```ts
type FacetHeaderRenderer = (text: string, ctx: HeaderCellContext) =>
  FacetCellContent | string | HTMLElement | HTMLElement[] | void;
```

A facet header labels a facet level. `text` is the level's `FacetDef.text`. The context carries the `viewModel`, the `cell` and `container` elements, the `key`, `render` for a redraw and `on` for DOM listeners, as for facet cells.

`ctx.level` is the header row the cell sits in. For a column facet header that is its facet level. For a row facet header it is the row the corner layout placed it in, which with `axis: "col"` is the same last row for every row facet level, so it does not identify the level. Bind what the renderer needs when creating it instead:

```ts
const sortableHeader = (field: string): FacetHeaderRenderer => (text, ctx) => {
  const icon = document.createElement("span");
  icon.textContent = sortState.get(field) === "asc" ? "▲" : "▼";
  icon.addEventListener("click", () => toggleSort(field));
  return { content: text, right: icon };
};

const options: GridDataViewModelOptions = {
  facetDefs: { row: [{ text: "Region", headerRenderer: sortableHeader("region") }], col: [], axis: "col" },
};
```

## Built-in renderers

All exported from `@superplot/grid/renderer`.

- `textRenderer`. The default data cell renderer. Prints the value on one line with an ellipsis on overflow, and an empty cell for `null` or `undefined`.
- `createChartRenderer(config)`. Returns a data cell renderer that draws a `number[]` value as an inline SVG `"line"` or `"bar"` chart. `ChartConfig` sets the type, size, padding, colour and stroke width. Pair it with `cellHeight` and `sampleData` on the track.
- `defaultFacetRenderer` and `defaultFacetHeaderRenderer`. The defaults for facet cells and headers. Both print the value as text, with `null` as an empty cell.

```ts
import { createChartRenderer } from "@superplot/grid/renderer";

const sparkline = createChartRenderer({ chartType: "line", color: "#1976d2" });

const options: GridDataViewModelOptions = {
  vTrackDefs: [{}, { renderer: sparkline, cellHeight: 20, sampleData: [1, 2, 3] }],
};
```

## Loading renderer

```ts
type LoadingRenderer = (ctx: { container: HTMLElement }) => string | HTMLElement | HTMLElement[] | void;
```

Draws the surface shown while the viewmodel is blank. It is called once, the first time the grid enters that state, with a container that fills the mount and carries the theme's tokens. The return value follows the same ownership rule as the cell renderers, so a framework can mount a root on the container and return nothing. The default, `blankGridLoadingRenderer`, draws a shimmering table skeleton. See [Loading state](./grid.md#loading-state).
