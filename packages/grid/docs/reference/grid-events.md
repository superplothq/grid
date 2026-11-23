---
title: Grid events
---

## Overview

A `Grid` emits events about its render cycle, about rows it cannot show, about the pointer on its cells and about highlights. Subscribe with `on`, which returns a function that removes that subscription. `off` with a handler removes one subscription, and `off` with only the event name removes all of them.

```ts
const unsubscribe = grid.on("renderComplete", (payload) => {
  statusBar.textContent = `rows ${payload.y0} to ${payload.y1 - 1}`;
});

unsubscribe();
grid.off("renderComplete", handler);
grid.off("renderComplete");
```

Handlers run asynchronously, on a timer after the emitting code has returned, so a handler never runs in the middle of a render. The payload types are on `GridEvents`.

Ranges in payloads follow the viewmodel's conventions: `x0`, `y0` are inclusive, `x1`, `y1` are exclusive, and row indexes are indexes into the loaded block. The one exception is `viewDataEmpty`, whose rows are source rows, because it reports rows that are not loaded.

## renderComplete

Emitted after every render, with the range of columns and rows that was drawn.

```ts
grid.on("renderComplete", ({ x0, y0, x1, y1 }) => {
  // columns x0 to x1 - 1 and rows y0 to y1 - 1 are in the DOM
});
```

A render happens on every `draw()`, on every scroll frame, and after a column resize. Use this event for work that needs the rendered cells to exist, such as positioning an overlay on a cell, or for status display.

## viewDataEmpty

Emitted when the grid has nothing to draw for part of the view. The payload carries a `reason`:

- `{ reason: "no-data" }`. The viewmodel is blank. Emitted by every `draw()` while the grid is in the loading state. See [Loading state](./grid.md#loading-state).
- `{ reason: "out-of-range", startRow, endRow }`. Rows in view are outside the loaded block. `startRow` to `endRow - 1` are the source rows the view covers. Emitted after a render whose range leaves the block, debounced by `GridConfig.dataFetchDebounceMs`, so a fast scroll produces one event where it stops rather than one per frame.

This event is the pagination trigger. The grid does not fetch anything. One listener serves both the first fill and every scroll after it:

```ts
grid.on("viewDataEmpty", async (payload) => {
  const range = payload.reason === "no-data"
    ? { startRow: 0, endRow: PAGE }
    : { startRow: payload.startRow, endRow: Math.max(payload.endRow, payload.startRow + PAGE) };

  const params = await fetchParams(range);   // produces FlattenedDataViewModelParams with totalRows and offsetTop
  viewModel.updateData(params);
  grid.data = viewModel;
  grid.draw();
});
```

The reported range is what is in view, which can be shorter than a useful page. Widen it to a page size before fetching, as above. See [Pagination](./viewmodel.md#pagination) for how `totalRows` and `offsetTop` place the fetched block.

## viewModelDataChanged

The viewmodel's own `viewportDataChange` event, forwarded by the grid. It fires when the range the grid asked the viewmodel for differs from the previous one, debounced by 50ms on the viewmodel side, and always once after an `updateData`.

```ts
grid.on("viewModelDataChanged", ({ x0, y0, x1, y1 }) => {
  // the loaded rows and columns now in view
});
```

Use it for work that follows what is in view on rows that are already loaded, such as fetching extra detail for the visible rows. It does not report missing rows; that is `viewDataEmpty`. See the JSDoc on [`ViewModelCallbacks`](../../dist/renderer/grid-data-viewmodel.d.ts#ViewModelCallbacks).

## Cell events

Three events report the pointer on cells: `cellMouseOver`, `cellMouseOut` and `cellClick`. They share one payload shape, the identity of the cell plus the element and the original mouse event:

```ts
grid.on("cellClick", (payload) => {
  // payload: CellTarget & { cell: HTMLElement; originalEvent: MouseEvent }
  if (payload.cellType === "value") grid.highlightRowByDataIndex(payload.row);
});
```

`CellTarget` is a union keyed on `cellType`, which mirrors the `data-cell-type` attribute on the cell:

| `cellType` | Fields | Notes |
|---|---|---|
| `value` | `row`, `col` | a data cell |
| `row-facet` | `level`, `row`, `toRow` | a row header cell. `row` to `toRow` is the full span of the facet value, resolved against the viewmodel, not only the visible part |
| `column-facet` | `level`, `col`, `toCol` | a column header cell, with the full span in the same way |
| `header` | `level`, `trackIndex` | a corner cell or a fixture header |
| `fixture` | `side`, `index`, `row` or `col` | a fixture cell. `row` for left and right fixtures, `col` for top and bottom |

`cellTargetKey(target)` turns a target into a stable string such as `value:3:1`, for use as a map key.

**`cellMouseOver`** fires when the pointer enters a cell, once per cell. Moving between elements inside the same cell does not fire it again.

**`cellMouseOut`** fires when the pointer leaves a cell, and when it leaves the grid. It always precedes the next `cellMouseOver`.

**`cellClick`** fires on a click. Clicks on a resize handle are not reported, and neither is the click a browser synthesizes at the end of a column drag.

**Cost.** Cell events are free until something listens. Resolving which cell is under the pointer only runs while at least one handler is registered for the event. Hover resolution also pauses while the grid scrolls or redraws and resumes 100ms after that activity stops. The cell under the pointer is then resolved again, so a cell that scrolled under a stationary pointer still produces an out and over pair.

## Highlight events

`highlightAdded` and `highlightRemoved` report changes made through the highlight methods. See [Highlights](./grid.md#highlights).

```ts
grid.on("highlightAdded", ({ hash, fromRow, fromCol, toRow, toCol }) => {});
grid.on("highlightRemoved", ({ hash, fromRow, fromCol, toRow, toCol }) => {});
```

`hash` is the same value the highlight method returned, so a listener can match a removal to the highlight it belongs to. A row highlight has `fromCol` `0` and `toCol` `Infinity`, and a column highlight has `fromRow` `0` and `toRow` `Infinity`. `highlightRemoved` fires for an explicit removal through the returned function or `clearAllHighlights`, and for an implicit one, when a highlight of another kind replaces the existing ones.

## Hover

Hover is a transient tint on a set of cells. It needs no redraw: the grid writes a CSS rule into a stylesheet scoped to the grid, rendered cells match it through their data attributes, and the rule is cut to the viewport again after each render. Hover is independent of highlights and emits no events.

**The built-in effect.** `GridConfig.hoverEffect` turns pointer movement into hover. It is a listener on `cellMouseOver` and `cellMouseOut` and nothing more. `"row"`, the default, tints the hovered row. `"column"` tints the column, `"cross"` both, `"cell"` the single cell. Hovering a facet cell tints its whole span in every mode. `"none"` turns the built-in effect off.

**`setHover`.** The method the built-in effect calls, available to consumer code for any other hover behaviour. It takes a list of rectangles, or `null` to clear. Each rectangle is the intersection of a `rows: [from, to]` span and a `cols: [from, to]` span, both inclusive, and an omitted axis means the whole axis:

```ts
grid.setHover([{ rows: [i, i] }]);                   // row i, with its leaf facet and fixture cells
grid.setHover([{ cols: [j, j] }]);                   // column j
grid.setHover([{ rows: [i, i], cols: [j, j] }]);     // one value cell
grid.setHover([{ rows: [i, i] }, { cols: [j, j] }]); // a cross
grid.setHover(null);
```

For example, tinting a row on click instead of on hover:

```ts
const grid = new Grid({ hoverEffect: "none" }, mountPoint);

grid.on("cellClick", (payload) => {
  if (payload.cellType === "value") grid.setHover([{ rows: [payload.row, payload.row] }]);
});
```

**`hoverStyleRenderer`.** `GridConfig.hoverStyleRenderer` produces the CSS text for the current rectangles. It receives the rectangles and a context with the grid id, the viewport and the number of facet levels. The default tints matching cells by mixing the theme's highlight colour into each surface's background. A custom renderer writes selectors against the cell data attributes and scopes them with `[data-grid-id]`, so the rule applies to one grid.

## debug_perf:metrics

Emitted after every render with timing and cell pool counts: `timeToRender` in milliseconds, `renderCount`, `nodesActive`, `nodesAppendedInThisFrame`, `nodesDeletedInThisFrame`, `contentCellRerenderCount` and `poolSize`. For diagnosing render performance.
