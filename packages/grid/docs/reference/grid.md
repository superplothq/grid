---
title: Grid
---

## Overview

- [`Grid`](../../dist/renderer/index.d.ts#Grid) draws a viewmodel into a mount element. It has no framework dependency, and it does not know where the data came from. Everything it draws comes from the viewmodel it is given.
- It owns:
    - The layout and DOM it creates inside the mount element
    - Scrolling and virtualization
    - Cell measurement and column sizing
    - Cell lifecycle management while scrolling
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
- The left region, the vertical left fixtures and the row facets, and the right region stay in place while scrolling horizontally. Column facets and the top and bottom fixtures stay in place while scrolling vertically.

### Pivot and flat layouts

Both layouts draw column headers, the corner area and data cells the same way. They differ in the row header column on the left.

- `"pivot"` draws one header column per row facet level. Equal values on consecutive rows merge into one cell and a `null` lets the cell above span across, following the viewmodel's [facet merging](./viewmodel.md#facet-merging) rules. The label of a merged cell stays centred in the visible part of the cell while it scrolls.
- `"flat"` draws a single header column. Each row gets one cell, indented by its `depth` from the row metadata, 16px per level. The facet renderer decides what the cell shows, such as a chevron on group rows.

Use `"pivot"` with `PivotDataViewModel` and `"flat"` with `FlattenedDataViewModel`.

See the [simple pivot example](../../examples/dist/simple-pivot.ts) to create a grid.

## Data flow and drawing

Unidirectional data flow: your code changes the viewmodel, sets it on the grid, and draws. The grid never changes the viewmodel's data.

```ts
viewModel.updateData(newParams);
grid.data = viewModel;
grid.draw();
```

Set the viewmodel on the grid again after each `updateData`, even when it is the same instance. Setting it runs the setup that depends on the data, such as measuring row heights. A `draw()` on its own shows the new data but keeps the measurements of the previous data.

### draw and scheduleDraw

Use `scheduleDraw()` by default. Several changes in one frame, from event handlers or a sequence of updates, then draw once.

Use `draw()` only when your code must measure the drawn cells and decide something in the same frame. For example, draw, read a cell's size, then position an overlay next to it.

A draw runs the cell renderer again for every cell in view. A scroll is different: cells that stay in view keep their content, and only the cells that scroll in are rendered. See [Cell pooling](#cell-pooling).

### Loading state

The grid shows a loading surface instead of cells while the viewmodel's data is in transit:

- It starts when the grid draws a blank viewmodel, one made with `createBlank` or cleared with `reset()`.
- Each draw in this state also emits `viewDataEmpty` with reason `no-data`.
- It ends on the first draw after `updateData` gives the viewmodel data.

`GridConfig.loadingRenderer` draws the surface. The default draws a shimmering table skeleton. See the [loading state example](../../examples/dist/loading-state.ts) for the default and a custom loading renderer, with a reload that resets the viewmodel.

## Virtualization

The grid only creates cells for the rows and columns in view, plus `GridConfig.overscan` extra rows and columns on each side. Everything else exists only as scroll space.

**Scroll space.** The mount element is the scroll container. Inside it the grid keeps an empty panel sized to the whole grid: the header rows, `totalRows` data rows at the measured row height, every column at its measured width, and any fixtures. The native scrollbars therefore represent the full dataset, including rows that are not loaded. The visible cells sit in a clipped layer that sticks to the viewport.

**From scroll position to a range.** On each render the grid maps the scroll offset to a first visible row and column, adds the rows and columns that fit in the viewport, adds the overscan, and calls `getViewportData` with that range. Row indexes in the range are row indexes of the loaded block. With pagination the first visible row is a source row, and the grid subtracts `offsetTop` to find it in the block. See [Pagination](#pagination).

**Scrolling.** Wheel input is handled by the grid. Each wheel event moves one axis, the one with the larger delta, so a gesture scrolls horizontally or vertically but not diagonally. Every scroll schedules a render on the next animation frame, so scroll renders run at most once per frame.

```ts
grid.scrollTo("row", 500);
grid.scrollTo("column", 10);
```

`scrollTo` takes a source row index or a column index and scrolls so that it is the first visible one, clamped to the last position the grid can scroll to. Column widths can change after a render, so `scrollTo("column", n)` checks its result after each `renderComplete` and retries, up to five times.

See the [scroll to example](../../examples/dist/scroll-to.ts) for scrolling a grid of 1,000 rows and 100 columns to a row or column.

## Measurement

The grid measures real DOM. It never assumes a size from configuration when it can measure, and the hooks on the constructor exist so a framework can flush its output before a measurement runs.

### Row height

Row heights are measured when the `data` setter runs. All data rows share one height, and all header rows share another.

- The header row height is the tallest of the column facet cell, the column facet header and the corner header.
- The data row height is the tallest cell of the first row, rendered through each column's formatter and renderer. If no cell has a height, the header row height is used.

Because only the first row is measured, a first row that renders short, such as a group row whose cells are mostly empty, makes every row short (this is almost never the case, but in a rare case where it happens - as a last resort, a column's `VTrackDef` can set `sampleData` to measure a different value, or `cellHeight` to skip measuring).

### Column width

Column widths are measured after every render, from the header cell of each column, and applied to the next frame. Each column starts at `GridConfig.defaultCellWidth` until it has been measured. The strategy comes from the viewmodel's `colSize` on each vertical track and row facet def. See [Column sizing strategies](./viewmodel.md#column-sizing-strategies) in the DataViewModel reference, and the [column sizing example](../../examples/dist/column-sizing.ts), which switches columns between strategies.

`GridConfig.columnAutosizingStrategyOnScroll` decides what a measurement may do to a column that was measured before. With `"max-seen"`, the default, a column keeps the widest width seen so far, so widths are stable while scrolling and columns only grow. With `"dynamic"` every render re-measures, so a column shrinks when its wide content scrolls out of view.

The width memory survives data updates. It is cleared only when the sizing configuration changes, for example when a column that was content-sized becomes clamped.

Column facet cells are measured together with the data cells of their column. Set `excludeColumnFacets` on a `colSize` to keep a long header label from widening the column.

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

## Highlights and hover

A highlight marks a cell, a row, a column or a rectangular range of data cells. Each call schedules a draw for the next animation frame and returns a handle, or `null` when the same highlight already exists.

Highlights of one kind accumulate: several rows, several columns or several cells can be highlighted together. Adding a highlight of a different kind clears the existing ones first, and a range highlight always clears everything before it. Every change emits `highlightAdded` or `highlightRemoved` with the `hash` and the rectangle. See [Highlight events](./grid-events.md#highlight-events).

Highlight and hover both mark cells, but they do different jobs:

- A highlight marks cells that your code picks, for example cells that meet a condition. It stays until your code removes it, and adding or removing one emits an event.
- A hover follows the pointer. It is a tint that changes without a draw, and it emits no event of its own.

The two are separate, so a hover does not change or remove a highlight.

By default the grid tints the hovered row. `GridConfig.hoverEffect` picks which cells a hover covers, `GridConfig.hoverStyleRenderer` how they look, and `grid.setHover` sets a hover from code. See the [hover effect example](../../examples/dist/hover-effect.ts).

See the [highlights example](../../examples/dist/highlights.ts) for highlighting rows, columns and cells that meet a condition.

Cells can also be styled by what they are rather than by index, through [matching rules](./grid-matchall.md).

## Pagination

Only the `"flat"` grid with a `FlattenedDataViewModel` supports pagination. `PivotDataViewModel` always holds all of its rows.

The viewmodel holds one contiguous block of rows, placed in the source by `totalRows` and `offsetTop`. See [`GridDataViewModel`](../../dist/renderer/grid-data-viewmodel.d.ts#GridDataViewModel). The grid sizes its scroll space from `totalRows`, so the scrollbar represents the whole table, including rows that are not loaded.

### Loading pages

When scrolling reaches rows the viewmodel does not hold, the next page needs to be loaded. The grid leaves those rows empty and emits `viewDataEmpty` with reason `out-of-range` and the rows in view. `scrollTo` to a row that is not loaded does the same.

The grid does not load anything. Glue code listens for `viewDataEmpty` and requests the rows. With a datamodel, glue code passes the range to `dataModel.getViewModelData`, and the datamodel handles the rest: it queries the datasource for the pages it does not have, keeps a cache of fetched pages and evicts the ones farthest away, and returns params with the block, `totalRows` and `offsetTop` ready for `updateData`. Without a datamodel, your code does all of this itself. See [viewDataEmpty](./grid-events.md#viewdataempty) for a listener that handles both the first fill and scrolling.

TODO[doc] link the pagination example once it is written

### Row indexes with pagination

Most row indexes count rows in the block, not in the source. They change meaning when a new block with a different `offsetTop` arrives:

- `row` in cell events, the range in `renderComplete` and `viewModelDataChanged`, and highlights use the index in the block.
- The viewmodel's row index methods, `expand`, `collapse`, `toggleExpand` and `getSelectPath`, and `rowIndex` in value row and value cell metadata use the index in the block.
- `scrollTo("row", n)` and the `viewDataEmpty` range use the index in the source.
- The source index of a row is its block index plus `offsetTop`.

A highlight stays on the same block index when a new block arrives, so it can end up on a different source row.

### Grouped rows

With grouped rows, `totalRows` counts the rows currently shown: the top-level rows plus the children of every expanded group. Expanding a group adds its children to `totalRows`, and collapsing removes them, so the scroll space and the source index of every row below the group change.

With a datamodel, `dataModel.expand(path)` fetches the first page of the group's children and returns params with updated `totalRows` and `offsetTop`. Further child pages are loaded on scroll, the same way as top-level rows. `dataModel.collapse(path)` hides the children but keeps them cached, so expanding again does not fetch. Changing the sort, filter, grouping or projected columns clears the cache. Without a datamodel, your code recomputes `totalRows` and `offsetTop` after each expand or collapse.
