---
title: Grid fixtures
---

## Overview

A fixture is a track on one edge of the grid whose cells are drawn by consumer code: a row of totals under the header, a search bar above it, a row number or checkbox column on the left, an action column on the right. A fixture stays in place on its own axis and scrolls with the grid on the other:

- top and bottom fixtures are rows. They have a height and scroll horizontally with the data columns.
- left and right fixtures are columns. They have a width and scroll vertically with the data rows.

```
┌──────────┬──────────┬───────────────────────────┬──────────┐
│ left     │ corner   │ column facets             │ right    │
│ fixture  ├──────────┴───────────────────────────┤ fixture  │
│          │ top fixture                          │          │
│          ├──────────┬───────────────────────────┤          │
│          │ row      │ data cells                │          │
│          │ facets   │                           │          │
│          ├──────────┴───────────────────────────┤          │
│          │ bottom fixture                       │          │
└──────────┴──────────────────────────────────────┴──────────┘
```

A vertical fixture starts at the column facet rows, where it has a header cell, and spans the data rows. A horizontal fixture spans the row facets and the data columns. Where a horizontal and a vertical fixture cross, the grid draws an empty spacer cell.

## Defining a fixture

A fixture is a class. Vertical fixtures extend `PVerticalFixture`, horizontal ones `PHorizontalFixture`, both exported from `@superplot/grid/renderer`. The grid creates one instance per class when it is constructed, gives it the viewmodel whenever data is set, and asks it for its cells on every render.

A subclass implements:

- `viewModelKey()`. A name for the fixture.
- `getCellsToRender(viewModel, fixtureViewModel, slice)`. Called on every render. Places the fixture's cells for the visible range and returns all of them, including cells that were already on screen. The grid adds them to the DOM. The order of the cells in the array is the order they are placed in the layout: top to bottom for a vertical fixture, starting at the first visible row, and left to right for a horizontal fixture. Use `null` for a position with no cell.
- For a vertical fixture, `headerCell(ctx)`. Draws the fixture's header cell in the column facet area, with the same return values as a facet header renderer. Return `null` for no header. The width of a vertical fixture follows its `colSize`, which defaults to `"max-cell"`.
- For a horizontal fixture, `getHeight()`. The height of the fixture row in pixels. `headerCell` is optional and returns nothing by default.

A subclass that declares its own constructor forwards its arguments to `super`.

The `viewModel` argument of `getCellsToRender` carries the render range, `x0`, `y0`, `x1`, `y1`, and `slice` is the result of `getViewportData` for that range. `fixtureViewModel` carries the fixture's place in the grid:

- `track`. The grid track the fixture occupies: a row for a horizontal fixture, a column for a vertical one.
- `offset`. The pixel offset of the fixture on its fixed axis, to be set as `left`, `right`, `top` or `bottom` depending on the side.
- `suggestedCls`. Classes to put on every cell, so the fixture gets the stylesheet's fixture styling.

## Placing cells

Fixtures draw through `this.placeCellInDom`, which the grid hands to the fixture. It takes the cell key, grid column, classes and positioning styles, and returns the cell element with a flag that says whether its content has to be drawn. The row a cell sits on comes from its position in the array `getCellsToRender` returns. It also stamps the identity attributes every grid cell carries, so fixture cells take part in cell events and the hover effect like any other cell. See [Cell pooling](./grid.md#cell-pooling).

A left column with row numbers:

```ts
import { PVerticalFixture } from "@superplot/grid/renderer";
import type { BaseFixtureViewModel, BaseSliceResult, BaseViewModel } from "@superplot/grid/renderer";

class RowNumberFixture extends PVerticalFixture {
  viewModelKey() { return "row-numbers"; }

  headerCell() { return "#"; }

  getCellsToRender(viewModel: BaseViewModel, fixture: BaseFixtureViewModel, slice: BaseSliceResult) {
    const cells: HTMLElement[] = [];
    for (let j = 0; j < slice.sliceNumRows; j++) {
      const rowIndex = viewModel.y0 + j;
      const [cell, contentDirty] = this.placeCellInDom({
        key: `row-num-${rowIndex}`,
        role: "gridcell",
        gridCol: fixture.track,
        hintContentDirty: true,
        cls: [...fixture.suggestedCls, "data"],
        extraStyles: { left: fixture.offset },
      });
      if (contentDirty) cell.textContent = String(this.data!.offsetTop + rowIndex + 1);
      cells[j] = cell;
    }
    return cells;
  }
}
```

`hintContentDirty: true` lets a cell that is already in the DOM keep its content, so only cells that scrolled in are drawn. Pass `false` when the content depends on something other than the key.

`placeCellInDom` also returns `on`, which adds a DOM listener on the cell. The grid removes the listener when the content is drawn again or the cell is reused, so call it where the content is drawn, inside `if (contentDirty)`; outside it, `on` does nothing. The rules for renderers apply to fixtures too: do not add listeners to the cell yourself, and give controls inside it `tabindex="-1"`. See [Ownership of the cell](./grid-renderer.md#ownership-of-the-cell). A checkbox fixture that toggles with Space:

```ts
const [cell, contentDirty, on] = this.placeCellInDom({ /* ... */ });
if (contentDirty) {
  cell.replaceChildren(buildCheckbox(rowIndex));
  on("keydown", (event) => {
    if (event.key !== " ") return;
    event.preventDefault();
    toggleRow(rowIndex);
  });
}
```

A horizontal fixture places one cell per visible column, or one cell spanning them all with `colspan`. A search bar above the header, spanning the row facets and the data columns:

```ts
import { PHorizontalFixture } from "@superplot/grid/renderer";

class SearchFixture extends PHorizontalFixture {
  viewModelKey() { return "search"; }

  getHeight() { return 44; }

  getCellsToRender(viewModel: BaseViewModel, fixture: BaseFixtureViewModel, slice: BaseSliceResult) {
    const [cell, contentDirty] = this.placeCellInDom({
      key: "search-bar",
      role: "gridcell",
      gridCol: 1,
      hintContentDirty: true,
      cls: ["header", ...fixture.suggestedCls],
      extraStyles: { top: fixture.offset, colspan: this.data!.numRowFacetLevels + slice.sliceNumCols },
    });
    if (contentDirty) cell.replaceChildren(buildSearchBar());
    return [cell];
  }
}
```

A fixture has the viewmodel as `this.data`, so it can read `metaState`, `metadata` and the pagination fields, and it can keep its own state on the instance.

## Registering fixtures

Fixture classes, not instances, go in `GridConfig.fixtures`, one array per side:

```ts
const grid = new Grid({
  fixtures: { top: [SearchFixture], left: [RowNumberFixture], bottom: [], right: [] },
}, mountPoint, "flat");
```

Several fixtures on one side stack in array order, each with its own track and offset. The grid checks the orientation when it creates the instances and throws if a horizontal class is given for a left or right side, or a vertical class for top or bottom.

Left and right fixtures can be resized by the user like other columns when `enableResizeUI` is on, and a static column strategy on a fixture, like on any column, switches the whole grid to static sizing. See [Column width](./grid.md#column-width).
