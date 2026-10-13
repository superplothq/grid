---
title: DataViewModel 
---

## Overview

A DataViewModel is the render-ready structure the grid draws from. It holds the data as column-major arrays, the facet values that become headers on both axes (rows and columns), and the rendering configuration for columns and facet levels. The renderer never touches a datamodel or a datasource. It only asks the viewmodel for the slice of data that is in view.

There are three classes, all exported from `@superplot/grid/renderer`:

- `GridDataViewModel` - the abstract base. It handles everything common to every viewmodel: the column axis (data arrays, column facets, their sizing and rendering configuration), pagination state, metadata, the `metaState` store, slicing, and the viewport event.
- `PivotDataViewModel` - for pivot grids. Adds multi-level row facets.
- `FlattenedDataViewModel` - for plain tables, grouped-row grids and tree grids. Adds a single row facet, packed per-row metadata, and pagination.

## Role in the pipeline

The grid pipeline is **DataSource -> DataModel -> (glue code) -> ViewModel -> Renderer**.

The viewmodel is the data the renderer needs to draw a grid. Glue code prepares the viewmodel, either from a datamodel's output or from data it builds itself, and the renderer draws from it. The path from viewmodel to renderer is designed to be fast. It is memory reads and array slicing, with no computation. Updating the viewmodel and redrawing is the way to push new data into the grid.

## Unidirectional data flow

Data flows one way, from the viewmodel to the renderer. The renderer never mutates the viewmodel's data.

1. Create a viewmodel with your data.
2. Give it to the grid with `grid.data = viewModel` and call `grid.draw()`.
3. On an interaction or a data change, update the same viewmodel with `updateData`, assign it again, and draw.

```ts
import { PivotDataViewModel } from "@superplot/grid/renderer";

// initial render
const viewModel = new PivotDataViewModel(params);
grid.data = viewModel;
grid.draw();

// on a data change: update in place, assign again, draw
const newParams = await dataModel.getViewModelData(config);
viewModel.updateData(newParams);
grid.data = viewModel;
grid.draw();
```

One viewmodel instance lives for the lifetime of a grid. `updateData` only swaps array references and re-resolves the options, so the cycle is cheap enough to run on every change.

## Lifecycle

**One viewmodel per grid.** The recommended setup is a single viewmodel instance attached to a single grid instance for as long as the grid lives. When the data changes, update that instance with `updateData` instead of creating a new viewmodel. A new instance starts with an empty `metaState`, no registered callbacks and no remembered `options`, so everything kept there would be lost on each change.

**Construct with data.** By default the constructor expects data.

```ts
const viewModel = new FlattenedDataViewModel({ data, columnFacets, options });
```

**Start blank while data is in flight.** When the data is still being fetched and the layer above manages that, create a blank viewmodel with the static `createBlank`. It takes the grid configuration (`options`, `schema`) up front and has no data, no columns and no facets.

```ts
const viewModel = FlattenedDataViewModel.createBlank({ options });
grid.data = viewModel;
grid.draw();                    // nothing to render yet

viewModel.updateData(await fetchParams());
grid.data = viewModel;          // assign again: a blank viewmodel is held back from the layout
grid.draw();
```

While the viewmodel is blank, `grid.draw()` renders no cells. The grid shows its loading surface (`GridConfig.loadingRenderer`) and emits `viewDataEmpty` with reason `no-data`.

**Update in place.** `updateData(params)` replaces the data, the facets and, for a flat viewmodel, the pagination state. What it keeps:

- `options`, when the new params omit them. Passing `options` replaces the remembered ones in full. There is no per-key merge with the previous options, and missing fields are filled from the defaults.
- `metaState` and registered callbacks, always.
- `metadata`, unless the new params carry some. The merge is shallow.

**Reset.** `reset()` returns the viewmodel to its blank state. It drops the data, facets, pagination state and metadata. It keeps the remembered `options`, the `schema`, `metaState` and registered callbacks, so the next `updateData` renders the same way even when it carries data only.

**Blank versus empty.** Two different questions:

| Method | `true` when |
|---|---|
| `isDataLoaded()` | data has been given to the viewmodel. `false` only after `createBlank()` or `reset()`, until the next `updateData`. |
| `isEmpty()` | the loaded data has zero rows. Also `true` for a blank viewmodel. |

Use `isDataLoaded()` to tell "still loading" from "loaded, and there are no rows".

## Data layout

Data is stored column-major: `data[col][row]`. Each inner array holds the values of one column for every row.

```ts
// 3 rows, 2 columns (name, age)
const data = [
  ["Alice", "Bob", "Carol"],   // column 0: name
  [30, 25, 28],                // column 1: age
];

// column facets: the header labels, one array per header level
const columnFacets: FacetData = [
  ["name", "age"],             // level 0
];
```

Column facets can have several levels for nested headers. Each level is one array with an entry per column. A label that covers several columns is repeated on each of them.

```ts
// 4 data columns under 2 header levels
const columnFacets: FacetData = [
  ["Q1", "Q1", "Q2", "Q2"],                 // level 0 (top)
  ["revenue", "cost", "revenue", "cost"],   // level 1 (bottom)
];
```

Dimensions:

- `numCols` and `numRows` are the number of columns and rows currently loaded in the viewmodel.
- `totalRows` is the number of rows in the full source, and `offsetTop` is how many source rows come before the loaded block. They differ from `numRows` and `0` only for a paginated flat table. See [Pagination](#pagination).

## Facet merging

Facet data is stored level-major, `facets[level][index]`, and a value that covers several consecutive columns or rows is repeated at each of them. The layout turns that into merged header cells with two rules.

**Same value, same ancestors, consecutive indexes: one cell.** A run of equal values on a level, whose values on every outer level are also equal, is drawn as a single cell spanning the run. This works along the axis: across columns for column facets, down rows for row facets.

**`null`: no cell at this level, the outer cell spans across.** When an entry is `null` at a level, nothing is drawn there and the nearest non-null value on an outer level spans across the levels below it. This is how a parent-only entry such as a subtotal is drawn. A spanning cell never merges with a non-spanning neighbour, even when the values match, because the two have different shapes.

Example, row facets with two levels, region over country. Index 0 is a Europe subtotal:

```
rowFacets = [
  ["Europe", "Europe",  "Europe", "N. America", "N. America"],   // level 0
  [null,     "Germany", "France", null,         "USA"       ],   // level 1
]
```

Rendered with levels as columns and indexes as rows:

```
       level 0       level 1
      ┌────────────────────────┐
  0   │ Europe        (→)      │   null at level 1: Europe spans across both levels
      ├────────────┬───────────┤
  1   │ Europe     │ Germany   │   same value at index 1 and 2, same ancestors:
  2   │ (↓)        │ France    │   one cell spanning both rows
      ├────────────┴───────────┤
  3   │ N. America    (→)      │
      ├────────────┬───────────┤
  4   │ N. America │ USA       │
      └────────────┴───────────┘
```

Index 0 and index 1 are both "Europe" but do not merge: index 0 spans across level 1 and index 1 does not.

Column facets follow the same merging logic, rotated a quarter turn. Levels are header rows instead of header columns, and indexes are columns instead of rows. A run of equal values on a level, with equal values on every level above it, merges across those columns into one header cell. A `null` on a lower header row means no cell there, and the header above spans down over it.

## getViewportData

```ts
getViewportData(x0: number, y0: number, x1: number, y1: number, options?: { peek?: boolean }): BaseSliceResult
```

Returns the data for the range of columns `x0` to `x1 - 1` and rows `y0` to `y1 - 1`. Start bounds are inclusive and end bounds are exclusive. The renderer calls it on every render cycle with the visible range plus overscan.

The result is cut to the range and indexed relative to it, so `data[0][0]` is the cell at `x0`, `y0`. Two things differ from how the viewmodel stores them:

- **Facets are transposed.** The viewmodel stores `columnFacets[level][colIndex]`. The result has `columnFacets[colIndex][level]`: one array per column, holding that column's value at every level. Row facets come back the same way for a pivot, `rowFacets[rowIndex][level]`. For a flat table `rowFacets` is a plain list with one label per row, and `rowMeta` is unpacked into `{ depth, isLeaf, isExpanded }` objects.
- **Two sets of counts.** `numRows` and `numCols` are the totals of the viewmodel. `sliceNumRows` and `sliceNumCols` are the size of the result.
- **Two more values for pagination.** `totalRows`, the number of rows in the full source, and `offsetTop`, the number of source rows before the loaded block, become useful when there is pagination. They are not part of the result; read them from the viewmodel. Row indexes in the range are relative to the loaded block, so row `y` of the range is source row `offsetTop + y`. See [Pagination](#pagination).

```ts
// a viewmodel with two header levels, four columns and three rows
// columnFacets = [["Q1", "Q1", "Q2", "Q2"], ["revenue", "cost", "revenue", "cost"]]
// data         = [[10, 20, 30], [1, 2, 3], [40, 50, 60], [4, 5, 6]]

const slice = viewModel.getViewportData(1, 0, 3, 2);   // columns 1-2, rows 0-1

slice.numRows;        // 3
slice.numCols;        // 4
slice.sliceNumRows;   // 2
slice.sliceNumCols;   // 2
slice.columnFacets;   // [["Q1", "cost"], ["Q2", "revenue"]]
slice.data;           // [[1, 2], [40, 50]]
```

When the range is empty, `data` and `columnFacets` are absent from the result.

The declared return type is `BaseSliceResult`. Cast the result to `PivotSliceResult` or `FlatSliceResult` to read `rowFacets` and `rowMeta`.

**It also declares the viewport.** A plain call tracks `viewModel.viewport` and, when the range differs from the previous one, fires `viewportDataChange`. See [Events](#events).

**Reading without declaring a viewport.** Pass `{ peek: true }` to read a range with no side effects: the viewport is not recorded and no callback fires. Use it for every read that is not the drawing of the visible range.

```ts
const firstCell = viewModel.getViewportData(0, 0, 1, 1, { peek: true }).data?.[0]?.[0];
```

## Events

A viewmodel has one event, `viewportDataChange`. Subscribe with `register`, which returns a function that removes the subscription.

```ts
const unsubscribe = viewModel.register("viewportDataChange", (viewport) => {
  // viewport: { x0, y0, x1, y1 } - the range of loaded rows and columns now in view
});

// later
unsubscribe();
```

**When it fires.** After a `getViewportData` call whose range differs from the previous one, debounced by 50ms so a fast scroll produces one event at the end rather than one per frame. A call with `{ peek: true }` never fires it. The first `getViewportData` after an `updateData` always fires it, since new data may sit behind the same range.

**What it is for.** Work that should follow what is in view, on rows that are already loaded: expanding or decorating the rows that just scrolled in, or fetching extra detail for them.

**What it is not for.** It does not report rows that are missing. Detecting that the rows on screen are not loaded is the layout's job, not the viewmodel's, and is covered with the grid.

Subscriptions belong to the viewmodel instance. They survive `updateData` and `reset()`, which is one more reason to keep a single instance for the life of a grid.

## VTrackDefs and FacetDefs

A grid is made of vertical tracks, the columns of data cells, and facet tracks, the header rows and header columns. `GridDataViewModelOptions` configures how each is drawn. It is passed as `options` in the params. It has two parts, `vTrackDefs` for the vertical tracks and `facetDefs` for the facet tracks, both described below.

Everything is optional. The viewmodel fills the defaults and exposes the complete result as `viewModel.vTrackDefs` and `viewModel.facetDefs`.

### Vertical tracks (VTrackDef)

Each column of data cells is a vertical track. A track is the lowest level of column. Column facets may group several tracks under a shared header, but a `VTrackDef` applies to the track, not to the group. The `vTrackDefs` array is indexed by column position.

A table with three columns, Name, Revenue and Trend. The marked column is one vertical track, configured by `vTrackDefs[1]`:

```
         vTrackDefs[1]
               │
┌─────────┬────┴────┬─────────┐
│ Name    │ Revenue │ Trend   │
├─────────┼─────────┼─────────┤
│ Alice   │    8150 │  ~~~    │
│ Bob     │    5650 │  ~~~    │
│ Carol   │    1730 │  ~~~    │
└─────────┴─────────┴─────────┘
```

Each entry is a `VTrackDef`. Name and Revenue use the defaults. Trend uses a custom sparkline renderer with a fixed cell height:

```ts
const options: GridDataViewModelOptions = {
  vTrackDefs: [
    {},   // column 0 (Name): defaults
    {},   // column 1 (Revenue): defaults
    {     // column 2 (Trend): custom sparkline
      renderer: sparklineRenderer,
      cellHeight: 40,
    },
  ],
};
```

Defaults for a column, as seen on `viewModel.vTrackDefs[col]`:

- `renderer`: `textRenderer`
- `colSize`: `{ strategy: "max-cell" }`
- `valueFormatter`: the `valueFormatter` of the deepest column facet level that defines one, otherwise absent
- `cellHeight` and `sampleData`: absent. They are only kept when the same entry also supplies a `renderer`.

A `valueFormatter` turns a raw value into what the cell renderer receives. The viewmodel only stores it. The grid's layout applies it to each data cell and hands the result to `renderer`, with the raw value still available as `ctx.rawValue`.

### Facet tracks (FacetDef)

When columns are grouped, the header has several levels. Each level is a facet track, and a `FacetDef` configures one level. A level has exactly one `FacetDef`, however many fields contribute values to it.

Column facets, with columns grouped by quarter over two measures:

```
┌───────────────────┬───────────────────┐
│        Q1         │        Q2         │   column facet level 0   facetDefs.col[0]
├─────────┬─────────┼─────────┬─────────┤
│ Revenue │ Cost    │ Revenue │ Cost    │   column facet level 1   facetDefs.col[1]
├─────────┼─────────┼─────────┼─────────┤
│    8150 │    3200 │    5650 │    2100 │
│    7200 │    2800 │    6100 │    2400 │
└─────────┴─────────┴─────────┴─────────┘
```

The same idea applies to rows. When rows are grouped, the header column on the left is a facet track:

```
     facet headers             column facet track
      │                         │
┌─────┴─────┬─────────┬─────────┴┐
│ Name      │ Alice   │ Bob      │
├───────────┼─────────┼──────────┤
│ Region    │ Revenue │ Revenue  │
├───────────┼─────────┼──────────┤
│ ▼ USA     │    8150 │     5650 │
│ ▼ Germany │    3200 │     2100 │
│ ▶ France  │         │          │
└───────────┴─────────┴──────────┘
  └── row facet track   facetDefs.row[0]
```

A `FacetDef` has two renderers:

- `trackRenderer` draws each facet value cell on the level, such as "Alice", "Q1" or "USA".
- `headerRenderer` draws the level's label in the corner area, such as "Name" or "Region". It receives the level's `text`.

Two of its fields apply to one axis only. `colSize` is used for row facets, since a column facet takes the width of the data track beneath it. `valueFormatter` is used for column facets, where it is the default formatter for the data values of every column.

```ts
const options: GridDataViewModelOptions = {
  facetDefs: {
    row: [
      { text: "Region", trackRenderer: myGroupFacetRenderer },
    ],
    col: [
      { text: "Quarter" },
      { text: "Measure" },
    ],
    axis: "col",
  },
};
```

`axis` decides who owns the corner cells where the row facet columns and the column facet rows meet. With `"col"`, the default, column facet headers span across the row facet columns and the row facet headers sit in the last header row. With `"row"`, row facet headers span down across the column facet rows.

Defaults for a level, as seen on `viewModel.facetDefs.col[level]` and `viewModel.facetDefs.row[level]`:

- `text`: `""`
- `headerRenderer`: `defaultFacetHeaderRenderer`
- `trackRenderer`: `defaultFacetRenderer`
- everything else: absent unless given

### Column sizing strategies

`ColAutoSizeConfig` sets how a track gets its width. It goes on `VTrackDef.colSize` for a data column and on `FacetDef.colSize` for a row facet track. There are three strategies:

- `"max-cell"`, the default. Content-sized: the width follows the widest visible cell in the column.
- `"clamped-width"`. Content-sized, then clamped between optional `minWidthInPx` and `maxWidthInPx`.
- `"static"`. A fixed width in `px`, `fr` or `%`. No content measurement takes place.

```ts
{ strategy: "max-cell" }

{ strategy: "clamped-width", minWidthInPx: 100, maxWidthInPx: 400 }

{ strategy: "static", width: 120, unit: "px" }   // exactly 120px
{ strategy: "static", width: 2, unit: "fr" }     // twice the share of a 1fr column
```

Every strategy accepts `excludeColumnFacets?: boolean`. When `true`, the column's header cells do not contribute to its content-based width, so a long header label truncates instead of widening the column.

Static sizing is all or nothing. If any column or row facet uses `"static"`, the viewmodel switches every other column and row facet to `{ strategy: "static", width: 1, unit: "fr" }`, and `viewModel.hasStaticStrategy` is `true`.

For content-sized columns, `GridConfig.columnAutosizingStrategyOnScroll` decides what happens while scrolling. With `"max-seen"`, the default, a column keeps the widest width seen so far and only grows. With `"dynamic"` it is re-measured every frame and may shrink.

## Metadata

Metadata is data about the data: a column's min and max for heat bars, a per-cell quality flag, a row's share of its group total. It is up to the consumer to map metadata onto grid coordinates and to decide what to use it for. A cell renderer, for example, can read it to draw rich cells. Each `meta` value is a plain object whose keys are owned by your code.

Metadata can target six kinds of cells. All lookups live on `viewModel.metadata` and return the `meta` object or `undefined`.

| Target | Shared by | Lookup |
|---|---|---|
| Column-wide | every data cell in a column | `getValueColumnMeta(colIndex)` |
| Row-wide | every data cell in a row | `getValueRowMeta(rowIndex)` |
| Per cell | one data cell | `getValueCellMeta(colIndex, rowIndex)` |
| Column facet | one column header cell | `getColumnFacetMeta(level, index)` |
| Row facet | one row header cell | `getRowFacetMeta(level, index)` |
| Header | one corner / axis label cell | `getHeaderMeta(axis, level)` |

Metadata is supplied through the `metadata` field of the params, on construction or on `updateData`:

```ts
// supply column-wide metadata
const viewModel = new FlattenedDataViewModel({
  data,
  columnFacets,
  metadata: {
    valueColumns: [{ colIndex: 1, meta: { min: 0, max: 100 } }],
  },
});

// a heat bar renderer for column 1 scales each value against that range
const range = ctx.viewModel.metadata.getValueColumnMeta(ctx.colIndex);
const width = range ? (value - range.min) / (range.max - range.min) : 0;
```

Coordinates use the viewmodel's own indexes. With pagination, a row-wide or per-cell entry refers to `data[col][rowIndex]`, not to the source row.

## MetaState

`MetaState` is a namespaced key-value store attached to each viewmodel, at `viewModel.metaState`. Store anything in it and use it as a general-purpose store for the grid. Because one viewmodel instance lives for the lifetime of a grid, and `updateData` and `reset` leave `metaState` alone, the state survives every data refresh.

The namespace is typically the name of the component doing the storing, which keeps keys from colliding when several components share the store.

```ts
// store
viewModel.metaState.set("sort", "field", "revenue");
viewModel.metaState.set("sort", "direction", "desc");

// read
viewModel.metaState.get("sort");   // { field: "revenue", direction: "desc" }

// clear one key, or the whole namespace
viewModel.metaState.clear("sort", "direction");
viewModel.metaState.clear("sort");
```

## PivotDataViewModel

The viewmodel for pivot grids. Created from `PivotDataViewModelParams`.

### What it adds

On top of the base class:

- **Row facets**, `rowFacets: FacetData`. Multi-level row header values, in the same level-major shape as column facets: `rowFacets[level][rowIndex]`. Entry `rowIndex` of every level describes row `rowIndex` of `data`.
- **`numRowFacetLevels`**. The number of row facet levels, 0 when there are no row headers.

Pagination is not supported. All rows are loaded at once, so `totalRows` equals `numRows` and `offsetTop` is always `0`.

```ts
// quarters over measures on the column axis, regions on the row axis
columnFacets = [["Q1", "Q1", "Q2", "Q2"], ["revenue", "cost", "revenue", "cost"]]
rowFacets    = [["Europe", "Asia"]]
data = [
  [10, 30],   // Q1 revenue
  [ 4, 12],   // Q1 cost
  [20, 40],   // Q2 revenue
  [ 8, 16],   // Q2 cost
]
```

### Row facets

Row facets follow the rules in [Facet merging](#facet-merging). A value shared by consecutive rows is repeated on each of them and drawn as one cell. A `null` at a level means the row has no value there, and the cell of the level above spans across.

Take rows with three levels, continent over country over city, where only USA is expanded down to its cities:

```ts
viewModel.rowFacets;
// [
//   ["NA",  "NA",  "NA",      "NA",     "EU",     "EU", "EU"     ],   // level 0: continent
//   ["USA", "USA", "USA",     "Canada", "France", "UK", "Germany"],   // level 1: country
//   ["SF",  "NY",  "Seattle", null,     null,     null, null     ],   // level 2: city
// ]
```

The layout draws it as:

```
        level 0   level 1   level 2
       ┌─────────┬─────────┬─────────┐
  0    │ NA      │ USA     │ SF      │
       │         │         ├─────────┤
  1    │         │         │ NY      │
       │         │         ├─────────┤
  2    │         │         │ Seattle │
       │         ├─────────┴─────────┤
  3    │         │ Canada            │
       ├─────────┼───────────────────┤
  4    │ EU      │ France            │
       │         ├───────────────────┤
  5    │         │ UK                │
       │         ├───────────────────┤
  6    │         │ Germany           │
       └─────────┴───────────────────┘
```

- "NA" and "EU" repeat at level 0, so each is one cell spanning its rows.
- "USA" repeats at level 1 under the same continent, so it is one cell spanning three rows.
- Canada, France, UK and Germany have `null` at level 2, so each spans across the city column.

A slice returns these transposed, grouped per row: `rowFacets[rowIndex][level]`. Rows 0 to 2 of the example come back as `[["NA", "USA", "SF"], ["NA", "USA", "NY"], ["NA", "USA", "Seattle"]]`.

### Wiring pattern

A pivot datamodel's `getViewModelData()` returns `PivotDataViewModelParams`. Pass it to the constructor on first load, then to `updateData` on every later change.

```ts
import { PivotDataViewModel } from "@superplot/grid/renderer";

// first load
const params = await pivotDataModel.getViewModelData(pivotConfig);
let viewModel = new PivotDataViewModel(params);
grid.data = viewModel;
grid.draw();

// OR, instead of the above: start blank while the fetch is in flight, then fill it
viewModel = PivotDataViewModel.createBlank({ options });
grid.data = viewModel;
grid.draw();                         // shows the loading surface

// on a config change: update in place
const newParams = await pivotDataModel.getViewModelData(newConfig);
viewModel.updateData(newParams);
grid.data = viewModel;
grid.draw();
```

## FlattenedDataViewModel

The viewmodel for plain tables, grouped-row grids and tree grids. Created from `FlattenedDataViewModelParams`.

### What it adds and why

A pivot is fetched whole. A flat table can have millions of rows that arrive page by page, and its rows can nest to different depths with their own expand and collapse state. The viewmodel has to track that per-row state cheaply, because it sits in the render path and is read on every scroll frame.

On top of the base class:

- **Row facet**. A single list of group labels, one per row.
- **Row metadata**. A packed `Uint8Array` holding depth, leaf and expanded state per row.
- **Expand and collapse methods**. They flip the expanded state of a row.
- **Pagination**, through `totalRows` and `offsetTop`.

A plain table uses none of the row state: it is `data` plus `columnFacets`, and `numRowFacetLevels` is 0.

### Row facet and row metadata

This viewmodel supports only one row facet level. The key of a grouped table and of a tree table is drawn in that one facet. Nesting is expressed by `depth` in the row metadata, not by extra facet levels. When several fields create the nesting, `FacetDef.groupSchema` on the row facet def describes them.

`rowFacet`, `rowMeta` and `data` line up one to one: `rowFacet[i]`, `rowMeta[i]` and `data[col][i]` all describe row `i`.

- `rowFacet[i]` is the group label for a group row, and `null` for a data row.
- `depth` is 0 for a top-level group row and one more per nesting level. A data row is one deeper than its group.
- `isExpanded` is `true` on a group row whose children are currently shown.
- `isLeaf` is `true` on a row that cannot be expanded: every data row, and any group row with nothing beneath it.

**Case 1: the deepest group level is the leaf level.** Rows grouped by continent, then country, with Europe expanded. There is nothing beneath a country, so the country rows are leaves and no entry is `null`.

```ts
rowFacet = ["Europe", "Germany", "UK", "North America"]

rowMeta = new Uint8Array([
  createRowMeta(0, false, true),    // Europe         depth 0, group, expanded
  createRowMeta(1, true,  false),   // Germany        depth 1, leaf
  createRowMeta(1, true,  false),   // UK             depth 1, leaf
  createRowMeta(0, false, false),   // North America  depth 0, group, collapsed
])
```

```
┌───────────────────┬─────────┬──────┐
│ Group             │ Revenue │ Cost │
├───────────────────┼─────────┼──────┤
│ ▼ Europe          │    7380 │ 4585 │
│     Germany       │    4030 │ 2565 │
│     UK            │    3350 │ 2020 │
│ ▶ North America   │    9820 │ 6160 │
└───────────────────┴─────────┴──────┘
```

**Case 2: data rows beneath the deepest group level.** The same grouping, but the table also has a Product column that is not part of the grouping. A country can now be expanded to show its individual rows. Europe and Germany are expanded, UK is collapsed.

```ts
rowFacet = ["Europe", "Germany", null, null, "UK", "North America"]

rowMeta = new Uint8Array([
  createRowMeta(0, false, true),    // Europe         depth 0, group, expanded
  createRowMeta(1, false, true),    // Germany        depth 1, group, expanded
  createRowMeta(2, true,  false),   // (data row)     depth 2, leaf
  createRowMeta(2, true,  false),   // (data row)     depth 2, leaf
  createRowMeta(1, false, false),   // UK             depth 1, group, collapsed
  createRowMeta(0, false, false),   // North America  depth 0, group, collapsed
])
```

```
┌───────────────────┬─────────┬─────────┬──────┐
│ Group             │ Product │ Revenue │ Cost │
├───────────────────┼─────────┼─────────┼──────┤
│ ▼ Europe          │         │    7380 │ 4585 │
│   ▼ Germany       │         │    4030 │ 2565 │
│                   │ Laptop  │    1300 │  750 │
│                   │ Phone   │    2730 │ 1815 │
│   ▶ UK            │         │    3350 │ 2020 │
│ ▶ North America   │         │    9820 │ 6160 │
└───────────────────┴─────────┴─────────┴──────┘
```

The two data rows have `null` in `rowFacet`. Their values appear in the data columns instead of the group column. When the params come from the standard table datamodel, a group row carries the aggregate in measure columns and `null` in the other columns, which is why Product is blank on the group rows.

### Packed Uint8Array

Each row's metadata is one byte, not an object. That avoids creating millions of small objects on every update, which would put pressure on the garbage collector and slow rendering down.

Bit layout:

- bits 7-4: `depth`, up to 15 nesting levels
- bit 3: `isLeaf`
- bit 2: `isExpanded`

```ts
import { createRowMeta } from "@superplot/grid/renderer";

createRowMeta(0, false, true);    // depth 0, group, expanded    0b0000_0100 = 4
createRowMeta(1, true,  false);   // depth 1, leaf               0b0001_1000 = 24
createRowMeta(2, false, false);   // depth 2, group, collapsed   0b0010_0000 = 32
```

A slice unpacks these bytes into `{ depth, isLeaf, isExpanded }` objects for the rows it returns. The slice only covers the visible rows, so the unpacking is cheap.

### expand / collapse / toggleExpand

```ts
expand(rowIndex: number): void
collapse(rowIndex: number): void
toggleExpand(rowIndex: number): void
```

These set, clear or flip the expanded bit of one row. They change only the row's own state. Children are neither added to nor removed from `data`. Any real fetching or removing has to be done by glue code, and by the datamodel if one is in use, which then passes the resulting rows through `updateData`.

The usual flow when a datamodel is in use does not call these methods at all, because the expanded state arrives with the new rows:

1. The user clicks the chevron of a group row.
2. Glue code gets the row's group path and calls `dataModel.expand(path)` or `dataModel.collapse(path)`.
3. The datamodel fetches or drops the children and returns new `FlattenedDataViewModelParams`, with the row's `isExpanded` already set in `rowMeta`.
4. Glue code calls `viewModel.updateData(newParams)`, assigns `grid.data = viewModel` and draws.

Call the methods yourself when you manage the rows without a datamodel and want to flip a row's state on rows you already hold.

The group path comes from `getSelectPath(rowIndex)`, or from `FacetDataContext.path` inside a facet renderer. The row's ancestor group rows have to be among the loaded rows, otherwise the path comes back incomplete.

### Pagination

The source may have a million rows while only a few thousand are loaded into `data`. Two fields place the loaded block inside the full scroll space:

- `totalRows` is the total number of rows in the source. The renderer uses it for the scroll height, `totalRows × rowHeight`, so the scrollbar represents the whole dataset.
- `offsetTop` is the number of source rows before the loaded block. The renderer uses `offsetTop × rowHeight` as top padding so the loaded rows sit at the right scroll position.

The viewmodel holds one contiguous block of rows around the current viewport. A datamodel may keep every fetched page in memory, for example pages 1, 3 and 4 with page 2 missing, but the viewmodel only receives pages that are contiguous: page 1 when the viewport is inside page 1, pages 3 and 4 when the viewport is inside those two.

A 1000-row source with 100 rows per page, viewport inside pages 3 and 4:

```
columnFacets = [["name", "age"]]
data         = [[...200 names], [...200 ages]]
numCols      = 2
numRows      = 200    // pages 3 and 4 are loaded
offsetTop    = 200    // pages 1 and 2 (source rows 0-199) come before the loaded block
totalRows    = 1000   // source size, drives the scrollbar
```

`data[col][0]` is source row 200 and `data[col][199]` is source row 399. In general, source row `r` is at `data[col][r - offsetTop]` when `offsetTop <= r < offsetTop + numRows`.

Params for a few situations:

```ts
// first page, user at the top
{ totalRows: 1_000_000, offsetTop: 0, data: /* 10,000 rows */ }

// user scrolled down to the fifth page
{ totalRows: 1_000_000, offsetTop: 40_000, data: /* 10,000 rows */ }

// everything fits in one block: no pagination
{ totalRows: 500, offsetTop: 0, data: /* 500 rows */ }
```

When `totalRows` is omitted it defaults to `numRows`, and `offsetTop` defaults to `0`. Detecting that the rows on screen are not loaded is the layout's job, not the viewmodel's, and is covered with the grid.
