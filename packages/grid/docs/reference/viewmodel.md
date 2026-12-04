---
title: DataViewModel 
---

## Overview

- A DataViewModel is the render-ready structure the grid draws from.
- It holds
    - The data as column-major arrays
    - The facet values that become headers on both axes (rows and columns)
    - The rendering configuration for columns and facet levels.
- The consumer (renderer in this case) never touches a datamodel or a datasource. It only asks the viewmodel for the slice of data that is in view.
- There are three classes:
    - The abstract base [`GridDataViewModel`](../../dist/renderer/grid-data-viewmodel.d.ts#GridDataViewModel)
        - It handles everything common to every viewmodel: the column axis (data arrays, column facets, their sizing and rendering configuration), pagination state, metadata, the `metaState` store, slicing, and the viewport event.
    - For pivot grids [`PivotDataViewModel`](../../dist/renderer/pivot-data-viewmodel.d.ts#PivotDataViewModel)
        - Adds multi-level row facets.
        - Doesn't support pagination.
    - For plain tables, grouped-row grids and tree grids [`FlattenedDataViewModel`](../../dist/renderer/flattened-data-viewmodel.d.ts#FlattenedDataViewModel)
        - Adds a single row facet, per-row metadata, and pagination.

## Role in the pipeline

The grid pipeline is **DataSource -> DataModel -> (glue code) -> ViewModel (this) -> Renderer**.

The viewmodel is the data the renderer needs to draw a grid. Glue code prepares the viewmodel, either from a datamodel's output or from data it builds itself, and the renderer draws from it. The path from viewmodel to renderer is designed to be fast. It is memory reads and array slicing, with no computation. Updating the viewmodel and redrawing is the way to push new data into the grid.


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

See the [nested column facets example](../../examples/dist/nested-column-facets.ts).

- For dimensions (`numRows`, `numCols`), see the JSDoc on [`GridDataViewModel`](../../dist/renderer/grid-data-viewmodel.d.ts#GridDataViewModel).
- For pagination (`totalRows`, `offsetTop`), see [Pagination](#pagination).

## Facet merging

Facets are the row and column headers, and headers can have a hierarchy, such as quarter over measure. The layout draws a hierarchy by merging cells. The viewmodel describes it by repeating labels or by using `null`.

Facet data is stored level-major, `facets[level][index]`.

Both column facets and row facets merge along two axes.

- **Primary merging groups labels.** A label is repeated on every column or row it covers, and the repeated labels merge into one cell. Column facets merge horizontally, and row facets merge vertically.
- **Secondary merging covers missing labels.** A null at a level means there is no label there, and the label above it (column facets) or to its left (row facets) spans over it. Column facets merge vertically, and row facets merge horizontally.

### Row facets merging

- Merge vertically: the same label on consecutive rows becomes one cell.
- Merge horizontally: `null` at a level means no cell there, and the label to its left spans across.

```js
// Two levels, region over country. Index 0 is a Europe subtotal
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

### Column facets merging

- Merge horizontally: the same label on consecutive columns becomes one cell.
- Merge vertically: `null` at a level means no cell there, and the label above spans down.

```js
// Two levels, quarter over measure. Index 4 is a grand total:
columnFacets = [
  ["Q1",      "Q1",   "Q2",      "Q2",   "Total"],   // level 0
  ["Revenue", "Cost", "Revenue", "Cost", null   ],   // level 1
]
```

Rendered with levels as rows and indexes as columns:

```
               0         1         2         3         4
          ┌───────────────────┬───────────────────┬─────────┐
  level 0 │        Q1         │        Q2         │  Total  │
          ├─────────┬─────────┼─────────┬─────────┤         │
  level 1 │ Revenue │ Cost    │ Revenue │ Cost    │  (↓)    │
          └─────────┴─────────┴─────────┴─────────┴─────────┘
```

- "Q1" repeats at index 0 and 1, so it is one cell spanning both columns. The same applies to "Q2".
- "Total" has `null` at level 1, so it spans down across both header rows.

See the [row and column facet merging example](../../examples/dist/row-and-column-facet-merging.ts) for both axes merging together in a rendered pivot.

## Facet and vertical track configuration

A grid is made of rows and columns of data cells. Above the columns are the column facets: the leaf level is the column headers, and higher levels, if any, group those headers into a hierarchy. To the left of the rows are the row facets, which work the same way for rows.

See [Facet merging](#facet-merging) for how facet data describes this hierarchy.

- **`VTrackDef` configures one data column.** A data column together with its leaf header cell is a vertical track. There is one `VTrackDef` per data column. Row facet columns are not part of `vTrackDefs`.
- **`FacetDef` configures one facet level.** Each level comes from one dimension, such as quarter or region, and holds that dimension's values. Every facet cell is drawn by the `FacetDef` of its level, including the leaf header cells above the data columns.

### Vertical tracks (`VTrackDef`)

Each vertical track is configured on its own, by its column index in `vTrackDefs`, and its `VTrackDef` applies to every data cell in that track. Column facets may group several tracks under a shared header, but a `VTrackDef` applies to the track, not to the group. Use this when you already have the index of the column to configure, usually from a user interaction. For example, search the column facets for a matching label to find a column's index, then configure that column. Row facet columns and column header cells are not configured here; `FacetDef` configures them. When you do not have the index ready, use match-all rules instead.

TODO[doc] link the match-all docs once they are written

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

See the [column renderer wave example](../../examples/dist/vtrackdef-renderer-wave.ts) for changing renderers by column index at runtime.

See the [column sizing example](../../examples/dist/column-sizing.ts) for `colSize`, and the [value formatter levels example](../../examples/dist/value-formatter-levels.ts) for a `valueFormatter` inherited from a column facet level.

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

See the [row group tree header example](../../examples/dist/row-group-tree-header.ts) for a `headerRenderer` that draws the grouping fields of a nested row facet as a tree.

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

See the [column sizing example](../../examples/dist/column-sizing.ts) for a `trackRenderer` that handles header clicks, and the [value formatter levels example](../../examples/dist/value-formatter-levels.ts) for a `valueFormatter` on a column facet level.

### Column sizing strategies

[`ColAutoSizeConfig`](../../dist/renderer/types.d.ts#ColAutoSizeConfig) sets how a track gets its width. It goes on `VTrackDef.colSize` for a data column and on `FacetDef.colSize` for a row facet track. There are three strategies:

- `"max-cell"`, the default. Content-sized: the width follows the widest visible cell in the column.
- `"clamped-width"`. Content-sized, then clamped between optional `minWidthInPx` and `maxWidthInPx`.
- `"static"`. A fixed width in `px`, `fr` or `%`. No content measurement takes place.

- Every strategy accepts `excludeColumnFacets?: boolean`. When `true`, the column's header cells do not contribute to its content-based width, so a long header label truncates instead of widening the column.
- Static sizing is all or nothing. If any column or row facet uses `"static"`, the viewmodel switches every other column and row facet to `{ strategy: "static", width: 1, unit: "fr" }`, and `viewModel.hasStaticStrategy` is `true`.
- For content-sized columns, `GridConfig.columnAutosizingStrategyOnScroll` decides what happens while scrolling. With `"max-seen"`, the default, a column keeps the widest width seen so far and only grows. With `"dynamic"` it is re-measured every frame and may shrink.

See the [column sizing example](../../examples/dist/column-sizing.ts) for sizing data columns, and the [row group tree header example](../../examples/dist/row-group-tree-header.ts) for sizing a row facet track.

## Metadata

A grid with composite cells often needs more information than the value itself. For example:
- a heat bar needs its column's min and max to scale the value
- a cell might need a quality flag to show a warning icon
- a row might need its share of the group total to draw a percentage bar

That extra information is metadata.

Metadata is not stored one to one with the data. It is a sparse list of entries, and each entry holds its own grid coordinates and a `meta` object. Cells without an entry have no metadata, and the lookup returns `undefined`. The table lists the six levels metadata can be attached at. Each layout example has one entry, for a grid with 4 data columns and 3 rows.

| Level | Scope | Example use case | Layout |
|---|---|---|---|
| Value column | every data cell in one column | the column's min and max, to scale a heat bar | `valueColumns: [{ colIndex: 2, meta: { min: 0, max: 1000 } }]` |
| Value row | every data cell in one row | the row's share of its group total, for a percentage bar | `valueRows: [{ rowIndex: 1, meta: { shareOfGroup: 0.42 } }]` |
| Value cell | one data cell | a quality flag, to show a warning icon | `valueCells: [{ colIndex: 1, rowIndex: 2, meta: { quality: "estimated" } }]` |
| Column facet | one column header cell at a facet level | the unit of a Measure header | `columnFacets: [{ level: 1, index: 0, meta: { unit: "USD" } }]` |
| Row facet | one row header cell at a facet level | a country flag on a Country header | `rowFacets: [{ level: 1, index: 2, meta: { flag: "DE" } }]` |
| Header | one corner or axis label cell | a tooltip on the Quarter label | `headers: [{ axis: "column", level: 0, meta: { tooltip: "Fiscal quarters" } }]` |

Coordinates are the viewmodel's own indexes. With pagination, a row or cell entry refers to `data[col][rowIndex]` in the loaded block, not to the source row.

The viewmodel only stores metadata. It does not compute or interpret it. The glue code you write computes or fetches the metadata and passes it to the viewmodel in the `metadata` field of the params, on construction or on `updateData`. A renderer then reads it back through `viewModel.metadata`. If you use one of the grid's datamodels, you can give it a metadata plumber (`PivotMetadataPlumber` or `StandardMetadataPlumber`). The datamodel then computes the metadata along with the data and passes it to the viewmodel. For each entry type and its lookup method, see the JSDoc on [`ViewModelMetadata`](../../dist/renderer/types.d.ts#ViewModelMetadata).

TODO[doc] link the metadata example here once it is ready (after the renderer docs)

## MetaState

Custom renderers (`cellRenderer`, `trackRenderer`, `headerRenderer`) run again on every draw, and cells are reused for other values as the grid scrolls. State that must outlive a draw, such as a column selection, can't live in the renderer or the cell.

Store it in `viewModel.metaState`. The viewmodel can be attached to several grids and outlives every draw, `updateData` and `reset`, so every grid showing it reads the same state.

Use it only for state that a part of the grid reads or changes, such as a renderer or a handler that a renderer
attaches to a cell. State that only your own code outside the grid reads and changes, such as a toolbar toggle, does
not need it. Keep that state in your own code.

`MetaState` is only a key-value store, grouped by namespace so different features don't collide. It has no reactivity: setting a value does not redraw the grid, so the code that changes the state also triggers the redraw.

| Concept | Example | Meaning |
|---|---|---|
| Namespace | `"columnSelection"` | the feature that owns the state |
| Key | `"cols"` | one piece of that feature's state |
| Value | `[0, 2]` | anything, stored as is |

For the API, see the JSDoc on [`MetaState`](../../dist/renderer/grid-data-viewmodel.d.ts#MetaState). The [column sizing example](../../examples/dist/column-sizing.ts) keeps a column selection in `metaState` across the `updateData` calls that resize the columns.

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
// one array per column, one value per row: [Europe, Asia]
data = [
  [10, 30],   // Q1 revenue
  [ 4, 12],   // Q1 cost
  [20, 40],   // Q2 revenue
  [ 8, 16],   // Q2 cost
]
```

See the [simple pivot example](../../examples/dist/simple-pivot.ts) for this viewmodel rendered in a grid.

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

## FlattenedDataViewModel

The viewmodel for plain tables, grouped-row grids and tree grids. Created from `FlattenedDataViewModelParams`. All three are called flat tables in these docs.

### What it adds and why

A flat table can have millions of rows that arrive page by page, and its rows can nest to different depths with their own expand and collapse state. The viewmodel has to track that per-row state cheaply across pages, because it sits in the render path and is read on every scroll frame.

On top of the base class:

- **Row facet**. A single list of row labels, one per row. Grouped-row and tree grids use it for the hierarchy, with each row's depth in the row metadata, which the renderer can show as indentation. A plain table can use it for row labels.
- **Row metadata**. A packed `Uint8Array` holding depth, leaf and expanded state per row.
- **Expand and collapse methods**. They flip the expanded state of a row already loaded. Fetching a group's children from the server is glue code's job. If a datamodel is used, it has ready-made `expand` and `collapse` functions for this.
- **Pagination**. See [Pagination](#pagination).


### Row facet and row metadata

This viewmodel supports only one row facet level. The key of a grouped table and of a tree table is drawn in that one facet. Nesting is expressed by `depth` in the row metadata, not by extra facet levels. When several fields create the nesting, `FacetDef.groupSchema` on the row facet def describes them.

`rowFacet`, `rowMeta` and `data` line up one to one: `rowFacet[i]`, `rowMeta[i]` and `data[col][i]` all describe row `i`.

- `rowFacet[i]` is the row's label, or `null` when the row has no label. Whether rows inside a group carry a label is up to you.
- `depth` is 0 for a top-level row and one more per nesting level.
- `isExpanded` is `true` on a row whose children are currently shown.
- `isLeaf` is `true` on a row that cannot be expanded, because it has nothing beneath it.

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

See the [row facet leaf placement example](../../examples/dist/row-facet-leaf-placement.ts) for both cases side by side, switching the leaves between row labels and data. See the [row group tree header example](../../examples/dist/row-group-tree-header.ts) for groups whose deepest level is the leaf, the [grouped row table example](../../examples/dist/grouped-row-table.ts) for records under groups with expand and collapse, and the [tree table example](../../examples/dist/tree-table.ts) for a hierarchy of uneven depth.

### expand / collapse / toggleExpand

`expand`, `collapse` and `toggleExpand` take a row index and set, clear or flip that row's expanded state. They don't add or remove children from `data`, so they're useful only when the rows themselves don't change.

To expand or collapse a group:

1. The user clicks the chevron that a facet renderer draws on a group row.
2. The renderer reads the row's group path from `dataCtx.path`.
3. Get the new rows with the group's children added or removed. Without a datamodel, your own code builds or fetches them. With a datamodel, the datamodel does it and returns params with `isExpanded` already set:
   ```ts
   const params = await dataModel.expand(dataCtx.path);   // or dataModel.collapse(dataCtx.path)
   ```
4. Update the viewmodel's data and redraw the grid.

- Glue code that expands a row from outside a renderer, for example from a toolbar button or a keyboard shortcut, gets the path with `viewModel.getSelectPath(rowIndex)`.

See the [grouped row table example](../../examples/dist/grouped-row-table.ts) for expand and collapse without a datamodel, per group and for all groups from the header.

### Pagination

The viewmodel supports pagination by tracking where its rows sit in the source, through a few pagination fields documented in the API reference. It holds only one contiguous block of rows. Which pages are fetched, kept or evicted is handled by the datamodel, or by your own code without one.

When the user scrolls to rows that aren't loaded, the grid tells glue code which rows are missing. Glue code gets them from the datamodel or its own code and updates the viewmodel's data.

See [Pagination](./grid.md#pagination) in the Grid reference for how the grid loads pages.
