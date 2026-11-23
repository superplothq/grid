---
title: Grid
---

## Overview

- [`Grid`](../../dist/renderer/index.d.ts#Grid) draws a viewmodel into a mount element. It has no framework dependency, and it does not know where the data came from. Everything it draws comes from the viewmodel it is given.
- It takes a mount element, a viewmodel and a layout type. See the API reference for each.
- It owns
    - The DOM it creates inside the mount element
    - Scrolling and virtualization, so only the cells in view exist in the DOM
    - Cell measurement and column sizing
    - Cell reuse while scrolling
    - The events it emits

One `Grid` per mount element, for as long as that element lives. One viewmodel per grid, updated in place. See [Lifecycle](./viewmodel.md#lifecycle) in the DataViewModel reference for the viewmodel side of that contract.

## Anatomy of a grid

The regions of a grid, with fixtures on every edge:

```
┌───────────┬────────────┬───────────────────────────────┬───────────┐
│ vertical  │ corner     │ column facets                 │ vertical  │
│ fixture   │            │                               │ fixture   │
│ left      │            │                               │ right     │
├───────────┼────────────┴───────────────────────────────┼───────────┤
│ spacer    │ horizontal fixture, top                    │ spacer    │
├───────────┼────────────┬───────────────────────────────┼───────────┤
│ vertical  │ row facets │ data cells                    │ vertical  │
│ fixture   │            │                               │ fixture   │
│ left      │            │                               │ right     │
├───────────┼────────────┴───────────────────────────────┼───────────┤
│ spacer    │ horizontal fixture, bottom                 │ spacer    │
└───────────┴────────────────────────────────────────────┴───────────┘
```

- **Data cells** are the values, one vertical track per column. **Column facets** are the header rows above them and **row facets** the header columns to their left, both drawn from the viewmodel's facets. The **corner** is where the two meet and holds the facet labels. See [VTrackDefs and FacetDefs](./viewmodel.md#vtrackdefs-and-facetdefs).
- **Fixtures** are optional tracks drawn by consumer code. A vertical fixture is a column on the left or right edge that scrolls with the rows. A horizontal fixture is a row above or below the data that scrolls with the columns. Where the two cross, the grid draws an empty **spacer**. See [Grid fixtures](./grid-fixtures.md).
- The left region, the vertical left fixtures and the row facets, and the right region stay in place while scrolling horizontally. Column facets and the top and bottom fixtures stay in place while scrolling vertically. See [Sticky regions](#sticky-regions).

## Creating a grid

```ts
import { Grid } from "@superplot/grid/renderer";

const grid = new Grid(config, mountPoint, layoutType);
```

- `config` is a partial `GridConfig`. Missing fields take the defaults listed under [GridConfig](#gridconfig).
- `mountPoint` is the element the grid renders into. The grid attaches a shadow root to it, turns it into the scroll container, and sets `position: relative` on it when its computed position is `static`. A mount that is already positioned, for example `absolute; inset: 0`, is left as is. The element has to have a size of its own. The grid fills it and never sets its height.
- `layoutType` is `"pivot"` (the default) or `"flat"`. It picks how row headers are drawn and cannot be changed later. See [Pivot and flat layouts](#pivot-and-flat-layouts).

A fourth argument takes two hooks: `onCellRelease(key, cell)` runs when a cell element leaves the grid and goes back to the pool, and `onBeforeMeasure()` runs right before the grid measures cells. Both exist for frameworks that render into cells asynchronously and need to unmount, or flush, at those points.

The grid can be themed. The theme is picked with `GridConfig.theme`; see [Grid theme](./grid-theme.md).

### Pivot and flat layouts

Both layouts draw column headers, the corner area and data cells the same way. They differ in the row header column on the left.

- `"pivot"` draws one header column per row facet level. Equal values on consecutive rows merge into one cell and a `null` lets the cell above span across, following the viewmodel's [facet merging](./viewmodel.md#facet-merging) rules. The label of a merged cell stays centred in the visible part of the cell while it scrolls.
- `"flat"` draws a single header column. Each row gets one cell, indented by its `depth` from the row metadata, 16px per level. The facet renderer decides what the cell shows, such as a chevron on group rows.

Use `"pivot"` with `PivotDataViewModel` and `"flat"` with `FlattenedDataViewModel`.

## Setting data and drawing

```ts
grid.data = viewModel;
grid.draw();
```

**The `data` setter hands the viewmodel to the grid.** It does the setup work that depends on the data: it measures row heights, resets the column width memory if the sizing configuration changed, and subscribes to the viewmodel's viewport event. A blank viewmodel, one created with `createBlank` or cleared with `reset`, is stored but not set up, because it has no columns to lay out.

**`draw()` renders synchronously.** It computes the visible range from the scroll position, asks the viewmodel for that range with `getViewportData`, places the cells, measures column widths, and emits `renderComplete`. It throws if no viewmodel has been set. While the viewmodel is blank it renders no cells, shows the [loading surface](#loading-state), and emits `viewDataEmpty` with reason `no-data`.

**`scheduleDraw()` draws on the next animation frame.** Several calls before the frame fires collapse into one draw. Use it from code that may run many times per frame, such as event handlers.

**After `updateData`, assign again, then draw.** The setter is what runs the setup. A `draw()` on its own shows the new data, because the grid reads from the same viewmodel instance, but keeps the row heights and sizing state measured from the previous data. Assigning the same instance again is cheap.

```ts
viewModel.updateData(newParams);
grid.data = viewModel;
grid.draw();
```

A grid that started blank must be reassigned once the viewmodel has data, for the same reason: the blank assignment did no setup.

**A draw rebuilds every visible cell.** Each cell renderer runs again for every cell in view. A scroll render is different: cells that were already in the DOM at the same position keep their content, and only the cells that scrolled in are rendered. See [Cell pooling](#cell-pooling).

### Loading state

While the viewmodel is blank, `draw()` shows a loading surface instead of cells. The surface is an element that fills the mount, carries the theme's tokens, and is drawn by `GridConfig.loadingRenderer`. The default renderer draws a shimmering table skeleton.

The renderer is called once, the first time the grid enters the blank state, with `{ container }`. It can return a string or elements for the grid to place, or render into the container itself and return nothing, which is how a framework mounts its own root there. The container is kept for the life of the grid and is only hidden and shown after that, so a root attached to it stays valid.

```ts
const grid = new Grid({ loadingRenderer: () => "Loading…" }, mountPoint);
```

The loading state begins with a viewmodel from `createBlank`, or again after `reset()`. It ends on the first `draw()` after the viewmodel has received data and been assigned again. Every draw in the loading state also emits `viewDataEmpty` with reason `no-data`, which is the signal to start fetching.

## Virtualization

The grid only creates cells for the rows and columns in view, plus `GridConfig.overscan` extra rows and columns on each side. Everything else exists only as scroll space.

**Scroll space.** The mount element is the scroll container. Inside it the grid keeps an empty panel sized to the whole grid: the header rows, `totalRows` data rows at the measured row height, every column at its measured width, and any fixtures. The native scrollbars therefore represent the full dataset, including rows that are not loaded. The visible cells sit in a clipped layer that sticks to the viewport.

**From scroll position to a range.** On each render the grid maps the scroll offset to a first visible row and column, adds the rows and columns that fit in the viewport, adds the overscan, and calls `getViewportData` with that range. Row indexes in the range are row indexes of the loaded block. With pagination the first visible row is a source row, and the grid subtracts `offsetTop` to find it in the block. See [Pagination](./viewmodel.md#pagination) in the DataViewModel reference.

**When the range leaves the loaded block.** If part of the visible range falls outside the loaded rows, the grid emits `viewDataEmpty` with reason `out-of-range` and the source row range it needs, debounced by `GridConfig.dataFetchDebounceMs`. Fetching is the consumer's job. See [viewDataEmpty](./grid-events.md#viewdataempty).

**Scrolling.** Wheel input is handled by the grid. Each wheel event moves one axis, the one with the larger delta, so a gesture scrolls horizontally or vertically but not diagonally. Every scroll schedules a render on the next animation frame, so scroll renders run at most once per frame.

```ts
grid.scrollTo("row", 500);
grid.scrollTo("column", 10);
```

`scrollTo` takes a source row index or a column index and scrolls so that it is the first visible one, clamped to the last position the grid can scroll to. Column widths can change after a render, so `scrollTo("column", n)` checks its result after each `renderComplete` and retries, up to five times.

### Sticky regions

The grid has three column regions: a left region that stays in place while scrolling horizontally, a centre region that scrolls, and a right region that stays in place. Row headers live in the left region. Column headers stay in place while scrolling vertically. Extra tracks drawn by consumer code can be added to any of the four edges; see [Grid fixtures](./grid-fixtures.md).

## Measurement

The grid measures real DOM. It never assumes a size from configuration when it can measure, and the hooks on the constructor exist so a framework can flush its output before a measurement runs.

### Row height

Row heights are measured when the `data` setter runs, and all data rows share one height, as do all header rows.

- The header row height comes from a sample column facet cell and the output of the header renderers.
- The data row height is the tallest of one sample cell per column. For a column whose `VTrackDef` sets `cellHeight`, that is the height. Otherwise the grid renders `sampleData`, or the column's first value when there is none, through the column's formatter and renderer and measures the result. If nothing measures, `GridConfig.defaultCellHeight` is used.

Because the sample is the first row, a first row that renders short, such as a group row whose cells are mostly empty, makes every row short. Set `cellHeight` on the vertical tracks when the first row is not representative or the renderer's height varies.

### Column width

Column widths are measured after every render, from the header cell of each column, and applied to the next frame. Each column starts at `GridConfig.defaultCellWidth` until it has been measured. The strategy comes from the viewmodel's `colSize` on each vertical track and row facet def:

- `"max-cell"` and `"clamped-width"` are content-sized. The grid measures and sets the width, within the clamp when there is one.
- `"static"` switches the whole grid to fixed widths in `px`, `fr` or `%`. Nothing is measured.

`GridConfig.columnAutosizingStrategyOnScroll` decides what a measurement may do to a column that was measured before. With `"max-seen"`, the default, a column keeps the widest width seen so far, so widths are stable while scrolling and columns only grow. With `"dynamic"` every render re-measures, so a column shrinks when its wide content scrolls out of view.

The width memory survives data updates. It is cleared only when the sizing configuration changes, for example when a column that was content-sized becomes clamped.

Column facet cells are measured together with the data cells of their column. Set `excludeColumnFacets` on a `colSize` to keep a long header label from widening the column.

### Column resize

With `GridConfig.enableResizeUI` on, the default, header cells carry a drag handle on their right edge.

- Dragging the handle of a leaf column header resizes that column.
- Dragging the handle of a header above the leaf level resizes every column it spans. The drag is split equally between the spanned columns that are currently rendered.
- Dragging a row facet header resizes that row facet column. The handle on the corner area resizes all row facet columns together.
- Double-clicking a handle fits the column to its content.

A width set by the user wins over any measured width and is kept across data updates. The viewmodel's `colSize` for a resized column is marked `"clamped-width"`, so the column stops auto-sizing. That mark is written into the viewmodel's resolved options and is rebuilt on the next `updateData`, so the strategy mark does not survive a data update even though the width does.

## Cell pooling

Cells are DOM elements that the grid reuses. On each render, every cell position is identified by a key built from what it is and where it is, such as data column 3 row 42 or column facet level 1 column 7. A key that was rendered last time keeps its element. A key that is new takes an element from the pool, or a new `<div>` if the pool is empty. An element whose key is no longer in view is cleared of its classes, inline styles, content and data attributes, removed from the DOM and returned to the pool. The `onCellRelease` hook runs just before that clearing.

What this means for a cell renderer:

- A renderer receives the cell element as `container` and may return content for the grid to place, or draw into the container itself and return nothing.
- On `draw()`, every visible cell is rendered again, and the element handed to the renderer may still hold the content of whatever it showed last, because the key kept its element or the pool returned a used one. A renderer that returns `undefined` leaves that content in place. Return an empty string for a cell that should be empty.
- On a scroll render, a cell that was already in view at the same key is not rendered again. Its content, including any listeners a renderer attached, stays as it is.
- Anything a renderer attaches to the element can be removed at any later render. State that must outlive a render belongs in the viewmodel's `metaState`, keyed so the renderer can find it again.

Every cell carries data attributes that identify it. They are the contract for hover styling and for consumer code that resolves a cell from a DOM event.

| Attribute | On | Value |
|---|---|---|
| `data-cell-type` | every cell | `value`, `row-facet`, `column-facet`, `header`, `fixture` |
| `data-row` | value cells, row facet cells, left and right fixture cells | row index in the loaded block. On a merged row facet cell, the first visible row of the span |
| `data-col` | value cells, column facet cells, top and bottom fixture cells | column index. On a merged column facet cell, the last visible column of the span |
| `data-level` | facet and header cells | facet level |
| `data-track-index` | header cells | index of the header's sticky track |
| `data-fixture-side`, `data-fixture-index` | fixture cells | which fixture drew the cell |

The grid's container carries `data-grid-id`, unique per grid instance, so a stylesheet can target one grid.

## Highlights

A highlight marks a cell, a row, a column or a rectangular range of data cells. Each call schedules a draw for the next animation frame and returns a handle, or `null` when the same highlight already exists.

```ts
const result = grid.highlightRowByDataIndex(12);
// result is [hash, unsub] or null
const [hash, unsub] = result!;
unsub();   // removes this one highlight

grid.highlightCellByDataIndex(row, col);
grid.highlightColumnByDataIndex(col);
grid.highlightRangeByDataIndex(fromRow, fromCol, toRow, toCol);   // any corner order
grid.clearAllHighlights();
```

Highlights of one kind accumulate: several rows, several columns or several cells can be highlighted together. Adding a highlight of a different kind clears the existing ones first, and a range highlight always clears everything before it. Every change emits `highlightAdded` or `highlightRemoved` with the `hash` and the rectangle. Hover is separate from highlights and does not affect them. See [Highlight events](./grid-events.md#highlight-events) and [Hover](./grid-events.md#hover).

Cells can also be styled by what they are rather than by index, through [matching rules](./grid-matchall.md).

## GridConfig

`GridConfig` is passed as the first constructor argument. Pass only the fields to change; everything else keeps its default. Each field, its default and what it controls are documented on the type itself.

## Events

The grid emits events for the render cycle, for missing data, for pointer activity on cells and for highlights. Subscribe with `on`, unsubscribe with the returned function or with `off`. Cell events cost nothing until something listens for them. The events, their payloads, and hover are described in [Grid events](./grid-events.md).
