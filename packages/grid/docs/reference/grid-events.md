---
title: Grid events
---

## Overview

A `Grid` emits events through its lifecycle. Glue code registers handlers for these events and reacts to them in the one-way data flow: it changes the viewmodel, sets it on the grid, and draws. See [Data flow and drawing](./grid.md#data-flow-and-drawing).

```ts
// Register a handler. `on` returns a function that removes it.
const unsubscribe = grid.on("<event-name>", (payload) => {
  // react to the payload
});

// Remove the handler registered above.
unsubscribe();

// Remove one handler by reference, or every handler of the event.
grid.off("<event-name>", handler);
grid.off("<event-name>");
```

Handlers run asynchronously, after the code that emitted the event has returned, so a handler never runs in the middle of a render. See [`GridEvents`](../../dist/renderer/index.d.ts#GridEvents) for every event and its payload.

## renderComplete

Emitted after every render, with the range of columns and rows that was drawn. A render happens on every `draw()`, on every scroll frame, and after a column resize. See [`GridEvents`](../../dist/renderer/index.d.ts#GridEvents) for the payload.

Use it for work that needs the drawn cells, and that changes things outside the grid:

- Read the cells in the DOM, for example to position an overlay next to a cell.
- Update UI outside the grid, such as a status line with the visible rows, or another element that follows the scroll position.

Do not draw the grid from a `renderComplete` handler. That includes `draw()`, `scheduleDraw()`, `updateData` followed by a draw, a new highlight, and `scrollTo` to a new position. Each one renders the grid again, which emits `renderComplete` again, so the grid redraws without end.

See the [render complete example](../../examples/dist/render-complete.ts).

## viewDataEmpty

Emitted when the grid has nothing to draw for part of the view. The payload carries a `reason`:

- `{ reason: "no-data" }`. The viewmodel's data is in transit: it was made with `createBlank` or cleared with `reset()`. Emitted by every `draw()` in the loading state. A viewmodel that has loaded data with no rows does not emit it. See [Loading state](./grid.md#loading-state).
- `{ reason: "out-of-range", startRow, endRow }`. With pagination, rows in view are outside the rows the viewmodel holds. `startRow` to `endRow - 1` are the rows in view, as positions in the full table. Emitted after a render whose range leaves the rows the viewmodel holds, debounced by `GridConfig.dataFetchDebounceMs`, so a fast scroll produces one event where it stops rather than one per frame.

This event is the pagination trigger. The grid does not fetch anything: glue code listens, gets the rows, updates the viewmodel and draws. See [Pagination](./grid.md#pagination).

- The reported range is what is in view, which can be shorter than a useful page. Widen it to a page size before fetching.
- The event can fire again for the same rows before they arrive, for example on every draw while the grid is loading. Skip a request for rows that are already being fetched.
- The new rows must cover the reported range. Otherwise the next render emits the event again.
- A pivot grid has no pagination, so it never emits `out-of-range`.

TODO[doc] link the pagination example once it is written

## viewModelDataChanged

Emitted when the rows or columns in view change, after they stop changing for a short time. It is also emitted after the first draw, and after the first draw that follows each `updateData`, so one handler covers the first rows in view and every scroll after them. See [`GridEvents`](../../dist/renderer/index.d.ts#GridEvents) for the payload.

Use it for work on rows that are already loaded, such as fetching extra details for the rows in view. It does not report missing rows; that is `viewDataEmpty`. Drawing the grid from this handler is safe, because a draw with the same rows in view does not emit it again.

See the [viewport details example](../../examples/dist/viewport-details.ts).

## Cell events

Three events report the pointer on cells: `cellMouseOver`, `cellMouseOut` and `cellClick`. They share one payload, [`CellEventPayload`](../../dist/renderer/cell-events.d.ts#CellEventPayload): which cell it is, the cell element and the original mouse event. The fields that tell which cell it is depend on `cellType`:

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

**`cellFocus`** fires when a cell receives focus: from a click, an arrow or other navigation key, or Tab into the grid. Its payload is the same [`CellEventPayload`](../../dist/renderer/cell-events.d.ts#CellEventPayload), with the focus event as `originalEvent`. It does not fire when the grid moves focus back to a cell that scrolled out of view and in again. Do not move focus or change the page from the handler: a screen reader user moving through the grid would be taken somewhere else.

**Cost.** Cell events are free until something listens. Resolving which cell is under the pointer only runs while at least one handler is registered for the event. Hover resolution also pauses while the grid scrolls or redraws and resumes 100ms after that activity stops. The cell under the pointer is then resolved again, so a cell that scrolled under a stationary pointer still produces an out and over pair.

See the [cell events example](../../examples/dist/cell-events.ts) for the three events on value cells, row and column headers and the corner.

## Highlight events

`highlightAdded` and `highlightRemoved` report changes to the grid's highlights. See [Highlights and hover](./grid.md#highlights-and-hover).

Each highlight method returns `[hash, unsub]`, or `null` when the area is already highlighted. `hash` identifies the highlighted area: the same area always gets the same hash. Both events carry the hash, so a listener can tell which highlight an event is about. For example, keep a list of the highlights keyed by hash: add an entry on `highlightAdded`, and remove it on `highlightRemoved`.

`highlightRemoved` fires when a highlight is removed through its `unsub`, through `clearAllHighlights`, or when a highlight of another kind clears it, once for each highlight. See [`HighlightPayload`](../../dist/renderer/index.d.ts#HighlightPayload) for the payload.

See the [highlights example](../../examples/dist/highlights.ts).
