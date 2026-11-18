---
title: Grid value formatter
---

## Overview

A value formatter turns a raw cell value into the value a cell renderer receives. It separates how a value is written, as currency, as a percentage, in a locale, from how the cell is drawn, so one renderer can serve columns that format differently and one formatter can serve every column.

```ts
type ValueFormatter<T> = (value: T, ctx: ValueCellDataContext) => string | null | undefined;
```

The viewmodel stores formatters as part of its options. The grid applies them: before a data cell is rendered, the grid runs the column's formatter on the raw value and hands the result to the cell renderer. The raw value stays available to the renderer as `dataCtx.rawValue`. A formatter also runs when the grid measures a column's row height from a sample value, so it sees the same values the renderer sees.

## Return values

- A string replaces the value. It is what the renderer receives.
- `null` makes the cell empty. The renderer receives `null`, and the built-in text renderer prints nothing.
- `undefined` means no opinion. The raw value goes through unchanged, so a formatter that only handles one kind of value can return `undefined` for everything else.

```ts
const money: ValueFormatter<number> = (val) =>
  val == null ? null : val.toLocaleString("en-US", { style: "currency", currency: "USD" });

const numbersOnly: ValueFormatter = (val) =>
  typeof val === "number" ? val.toFixed(2) : undefined;
```

`ctx` carries the cell's `rowIndex` and `colIndex` in the viewmodel's `data`, and the `viewModel` itself, so a formatter can read metadata or neighbouring values. Row indexes are indexes into the loaded block, as for cell renderers.

## Where a formatter is set

A formatter can be set at three places. The most specific one wins.

| Set on | Applies to |
|---|---|
| `VTrackDef.valueFormatter` | that column |
| `FacetDef.valueFormatter` on a column facet level | every column under that level. When several levels define one, the deepest level wins |
| a matching rule, `prop({ valueFormatter })` | the data cells the rule matches, in place of the column's formatter |

See the [value formatter levels example](../../examples/dist/value-formatter-levels.ts) to switch each of the three on and off.

A grid-wide default therefore goes on the deepest column facet level, and a column's own formatter takes precedence over it:

```ts
const options: GridDataViewModelOptions = {
  vTrackDefs: [{}, { valueFormatter: money }],
  facetDefs: { row: [], col: [{ valueFormatter: numbersOnly }], axis: "col" },
};
```

Column 1 formats with `money`. Every other column formats with `numbersOnly`.

The viewmodel resolves the first two when its options are set, and exposes the result as `valueFormatter` on `viewModel.vTrackDefs[col]`. It is absent on a column when neither the column nor any column facet level defines one, in which case the renderer receives the raw value.

A matching rule overrides the resolved formatter per cell, without changing the viewmodel, and is the way to format by facet value or to switch formatters at runtime, for example when the user changes locale:

```ts
const active = grid
  .matchAll((_dim, value) => value === "Pay")
  .matchAllCell(() => true)
  .prop({ valueFormatter: localeFormatter(localeId) });

// on the next locale change
active.undo();
```

See [Grid matching rules](./grid-matchall.md#extending-to-data-cells) for why the rule needs `matchAllCell`.

## Formatting and rendering

A formatter is for the value. It returns text, and the renderer decides what to do with it. Styling by value, such as colouring negatives red, belongs in the renderer, which has the raw value in `dataCtx.rawValue` and the element in `ctx.container`, or in a matching rule with `matchAllCell`. See [Data cells](./grid-renderer.md#data-cells).

Facet cells are not formatted. A facet value is drawn by the level's facet cell renderer, which receives the value as it is in the viewmodel.
