---
title: Accessibility
---

## Overview

The grid renders its cells as an ARIA grid, so assistive technology such as a screen reader can read it as a table. Out of the box, the grid meets most of the WCAG 2.2 level AA criteria that apply to a data grid. A page that uses the grid can meet all of them when its grid config, and any extensions and custom renderers it adds, follow the guidelines on this page.

## What the grid provides out of the box

The grid meets these WCAG 2.2 criteria without any config:

- 1.3.1 Info and Relationships: grid, row and cell roles, row and column positions, header cells, spans and tree state. See [ARIA attributes](#aria-attributes).
- 2.1.1 Keyboard: every cell that holds content can be reached from the keyboard. See [Keyboard](#keyboard).
- 2.1.2 No Keyboard Trap: Tab moves focus out of the grid.
- 2.4.3 Focus Order: the grid is one tab stop, and focus returns to the cell that last had it.
- 2.4.7 Focus Visible and 1.4.11 Non-text Contrast: a focus ring with a contrast of at least 3:1 against the cell backgrounds of the built-in themes. See [Focus indicator](#focus-indicator).
- 2.4.11 Focus Not Obscured (Minimum): a focused cell scrolls clear of the sticky headers and sticky columns.
- 2.5.7 Dragging Movements: a column's width can be set without dragging. See [Column width without dragging](#column-width-without-dragging).
- 2.5.8 Target Size (Minimum): the resize handle's hit area is 24 pixels wide.
- 4.1.2 Name, Role, Value: roles and state on the grid, its rows and its cells, and a name for the grid.

### ARIA attributes

The grid sets these attributes and updates them on every render:

- on the grid container: `role` (`grid`, or `treegrid` when rows can be expanded), `aria-rowcount`, `aria-colcount`, `aria-readonly`, `aria-label` or `aria-labelledby`, and `aria-busy` while data loads or while rows in view are not fetched yet
- on rows: `role="row"`, `aria-rowindex`, and on tree rows `aria-level` and `aria-expanded`
- on cells: `role` (`gridcell`, `columnheader` or `rowheader`), `aria-colindex`, `aria-colspan`, `aria-rowspan`, `aria-hidden`, `tabindex`

Row and column positions count from the whole grid, not from the cells that are drawn, so a screen reader reports a cell's real position while the grid draws only the rows in view.

Name the grid with `GridConfig.ariaLabel`, or with `GridConfig.ariaLabelledBy` when the page shows a title for it. Screen readers announce the name when focus enters the grid.

### Keyboard

The grid is one tab stop. Tab moves focus into the grid, to the cell that last had focus, or the first cell the first time, and Tab again moves it out. Inside the grid, these keys move focus:

- Arrow keys: one cell. From a cell that spans rows or columns, Down and Right move past the span.
- Home / End: the first or last cell of the row.
- Ctrl+Home / Ctrl+End (Cmd on macOS): the first or last cell of the grid.
- PageUp / PageDown: one page of rows.
- Alt+Left / Alt+Right on a column header: makes the column narrower or wider by `GridConfig.keyboardResizeStep` pixels (10 by default). Applies only when `enableResizeUI` is `true`.

Every cell that holds content takes focus: data cells, row and column headers, corner headers and fixture cells. A move to a cell that is out of view scrolls just enough to show it in full, below the sticky headers and beside the sticky columns. With pagination, rows that are not loaded are requested as on any scroll, and focus moves to the cell once it is drawn. When the focused cell scrolls out of view with the mouse wheel or scrollbar, focus moves to the grid container, and the next navigation key continues from that cell. When the cell scrolls back into view, focus returns to it.

The grid gives no meaning to Enter, Space or any other key. Renderers and fixtures handle them with `on`, for example Enter on a group row to expand it. See [Keys](#keys).

### ARIA attributes not supported yet

Tree rows do not carry `aria-posinset` or `aria-setsize`. A screen reader still gets the row's level, its expanded state and its position in the whole grid (`aria-rowindex`).

### Focus indicator

The cell with keyboard focus gets a 2 pixel ring inside its edges, colored by the theme's `--focus-ring-color`. The ring shows for keyboard focus only, not after a click. While focus is on the grid container, the ring is drawn around the visible grid. Turn it off with `GridConfig.showFocusRing: false` to draw your own, e.g. with a `.cell:focus-visible` rule; WCAG requires a visible indicator, with a contrast of 3:1 against the colors next to it.

### Column width without dragging

Besides the drag on the resize handle, a column's width can be set from the keyboard (Alt+Left / Alt+Right on its header) and from code with `grid.setColumnWidth(col, width)` and `grid.autofitColumn(col)`. WCAG asks for a way to resize with single pointer clicks, without dragging: build it with these methods, e.g. a header menu with "Fit width" and "Set width". The resize handle's hit area is 24 pixels wide.

## What config adds

### DOM order

WCAG 2.2 criterion 1.3.2 (Meaningful Sequence) requires that assistive technology reads content in the order it is shown. CSS places every cell at its position on screen, but by default the grid adds cells that scroll into view at the end of their row, and new rows at the end of the grid. A screen reader reads cells, and finds the row and column headers of a cell, in DOM order, so a grid that has been scrolled can be read in the wrong order.

Set `GridConfig.applyDomOrderOfCells: true` to keep the cells in the DOM in the order they appear on screen, row by row and left to right.

### Color contrast

WCAG 2.2 criteria 1.4.3 (Contrast (Minimum)) and 1.4.11 (Non-text Contrast) set these minimum contrast ratios:

- 4.5:1 for text against its background. The grid's text is smaller than the size WCAG counts as large text, so the lower ratio for large text does not apply.
- 3:1 for the focus ring against every background next to it.

The built-in light and dark themes meet both. When you change theme colors, keep these ratios for each pair:

- `valueTextColor` against `valueBackgroundColor` and `rowFacetBackgroundColor`
- `columnFacetTextColor` against `columnFacetBackgroundColor`
- `facetHeaderFontColor` against `facetHeaderBackgroundColor`
- `errOverlayTextColor` against `errOverlayBackgroundColor`
- `focusRingColor` against every background color above

The hover effect tints cell backgrounds by `hoverColorMixPercentage`. Text must keep 4.5:1 against the tinted background as well.

## What the grid does not do

### Place every cell in the DOM

The grid draws only the rows and columns in view. It has no option to turn this off and place every cell in the DOM: a grid with many rows would become too slow to use. WCAG does not require every cell to be in the DOM, but it changes what assistive technology and the browser can reach:

- A screen reader's own reading commands, such as reading the whole page or its table navigation keys, read only the cells that are drawn. The grid's keys reach every cell, because they scroll to the cell and draw it. See [Keyboard](#keyboard).
- The browser's find in page (Ctrl+F, or Cmd+F on macOS) finds text only in the cells that are drawn. To let users search all the data, add a search or filter to the page.
- `aria-rowcount`, `aria-colcount` and the positions on each row and cell still describe the whole grid, so a screen reader reports the real size of the grid and the real position of each cell.

## What extensions and custom renderers must do

### Leave the grid's attributes alone

The grid sets the attributes listed in [ARIA attributes](#aria-attributes) and updates them when required. Do not set or remove them yourself.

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
