---
title: Accessibility
---

## Overview

The grid renders its cells as an ARIA grid, so assistive technology such as a screen reader can read it as a table. The grid sets the structure: roles, row and column positions, spans and tree state. Code that adds features or draws cell content is responsible for the semantics of what it adds.

## What the grid provides

Tree rows do not carry `aria-posinset` or `aria-setsize`. With pagination the grid holds only part of the rows, so it cannot count a row's siblings, and wrong values would be worse than none. A screen reader still gets the row's level, its expanded state and its position in the whole grid (`aria-rowindex`).

### Keyboard

The grid is one tab stop. Tab moves focus into the grid, to the cell that last had focus, or the first cell the first time, and Tab again moves it out. Inside the grid, these keys move focus:

- Arrow keys: one cell. From a cell that spans rows or columns, Down and Right move past the span.
- Home / End: the first or last cell of the row.
- Ctrl+Home / Ctrl+End (Cmd on macOS): the first or last cell of the grid.
- PageUp / PageDown: one page of rows.
- Alt+Left / Alt+Right on a column header: makes the column narrower or wider by 10 pixels.

Every cell that holds content takes focus: data cells, row and column headers, corner headers and fixture cells. A move to a cell that is out of view scrolls just enough to show it in full, below the sticky headers and beside the sticky columns. With pagination, rows that are not loaded are requested as on any scroll, and focus moves to the cell once it is drawn. When the focused cell scrolls out of view with the mouse wheel or scrollbar, focus moves to the grid container, and the next navigation key continues from that cell. When the cell scrolls back into view, focus returns to it.

The grid gives no meaning to Enter, Space or any other key. Renderers and fixtures handle them with `on`, for example Enter on a group row to expand it. See [Keys](#keys).

### Focus indicator

The cell with keyboard focus gets a 2 pixel ring inside its edges, colored by the theme's `--focus-ring-color`. The ring shows for keyboard focus only, not after a click. While focus is on the grid container, the ring is drawn around the visible grid. Turn it off with `GridConfig.showFocusRing: false` to draw your own, e.g. with a `.cell:focus-visible` rule; WCAG requires a visible indicator, with a contrast of 3:1 against the colors next to it.

### Column width without dragging

Besides the drag on the resize handle, a column's width can be set from the keyboard (Alt+Left / Alt+Right on its header) and from code with `grid.setColumnWidth(col, width)` and `grid.autofitColumn(col)`. WCAG asks for a way to resize with single pointer clicks, without dragging: build it with these methods, e.g. a header menu with "Fit width" and "Set width". The resize handle's hit area is 24 pixels wide.

## What extensions and custom renderers must do

### Leave the grid's attributes alone

The grid sets these attributes and updates them on every render. Do not set or remove them yourself:

- on the grid container: `role`, `aria-rowcount`, `aria-colcount`, `aria-readonly`, `aria-label`, `aria-labelledby`, `aria-busy`
- on rows: `role`, `aria-rowindex`, `aria-level`, `aria-expanded`
- on cells: `role`, `aria-colindex`, `aria-colspan`, `aria-rowspan`, `aria-hidden`, `tabindex`

### Set your own attributes on every render, and remove them when they no longer apply

The grid reuses cell elements: when a cell scrolls out of view, its element is used for another cell. The grid clears the attributes it owns before it reuses an element, but not the ones you add. Set or remove the attribute every time the renderer runs, never only when it applies:

```ts
cell.setAttribute("aria-selected", String(isSelected));
```

A renderer runs only when the cell's content is drawn again. After a state change such as a new sort or selection, call `draw()` so every visible cell runs its renderer again.

### Sorting

Set `aria-sort` on the header cell of the sorted column: `"ascending"` or `"descending"`. Remove it from the other header cells. Do not set `aria-sort` on more than one column.

### Selection

Set `aria-selected="true"` on selected cells (or every cell of a selected row) and `aria-selected="false"` on cells that can be selected but are not. When more than one cell or row can be selected, set `aria-multiselectable="true"` on `grid.trackSurfaceContainer`.

### Cell content

- Content that is not text, such as a chart or a status icon, needs a text alternative: an `aria-label` on its element, or text that is hidden visually but read by screen readers.
- Decorative content that adds nothing to the value, such as a divider or a background shape, gets `aria-hidden="true"`.
- A control inside a cell, such as a button or a chevron, must be a real control (`<button>`) with a name, and must expose its state, e.g. `aria-pressed`. Give it `tabindex="-1"` so that Tab does not stop at it, and make it work from the keyboard with `on` (see [Keys](#keys)).
- A control inside a cell that is clicked, such as a chevron, needs a target of at least 24 by 24 pixels (WCAG 2.5.8). Padding on the `<button>` counts toward that, so the icon can stay smaller. A smaller target passes only when no other target is within 24 pixels of it.
- Do not give a child element its own `z-index` above the cell content: it can cover the focus ring.

### Keys

A renderer gets `ctx.on`, and a fixture gets `on` as the third value `placeCellInDom` returns. `on("keydown", handler)` receives the key presses while the cell has focus. Call `event.preventDefault()` to stop the grid's own handling of the key. Call `on` each time the content is drawn: the grid removes the listener when the content is drawn again or the cell is reused. See [Ownership of the cell](./grid-renderer.md#ownership-of-the-cell).

### Focus events

`cellFocus` reports the cell that received focus. Do not move focus or change the page from its handler: a screen reader user moving through the grid would be taken somewhere else.

### Fixtures

`placeCellInDom` requires a `role` for every fixture cell:

- `"gridcell"` for a cell that holds a value for its row, such as a row number or a checkbox
- `"columnheader"` or `"rowheader"` for a cell that labels other cells
- `"none"` for a cell that only takes space in the layout
- `"hidden"` for a cell that only draws decoration, which hides it from assistive technology

The grid places the header cell of a vertical fixture as a column header itself, and fills in each cell's column position.
