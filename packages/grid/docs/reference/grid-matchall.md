---
title: Grid matching rules
---

## Overview

Matching rules apply styles, renderer overrides, formatters or column sizing to the cells that match a predicate, without touching the viewmodel. They start from `grid.matchAll`, select header cells by facet name and value, optionally extend to the data cells beneath them, and end with the effect to apply. Rules stack: every rule that matches a cell is applied, in the order the rules were added.

```ts
const rule = grid
  .matchAll((dim, value) => dim === "Region" && value === "USA")
  .style((el) => { el.style.fontWeight = "600"; });

rule.undo();
```

Adding or removing a rule schedules a draw, so the change shows without a call to `draw()`.

Matching rules are not highlights. A highlight marks cells by index through the highlight methods. A rule describes cells by what they are.

## Matching header cells

`grid.matchAll(predicate)` matches facet cells. The predicate is called for each facet level of a cell's row or column path and receives:

- `dim`, the name of the level: the `facetField` of its `FacetDef`, or its `text` when there is no field.
- `value`, the facet value at that level, `null` where the level has no value.
- `path`, the levels above it as `[dim, value]` pairs, outermost first.

The predicate matches when it returns `true` for any level.

```ts
grid.matchAll((dim, value, path) =>
  dim === "country" && value === "France" && path.some(([d, v]) => d === "region" && v === "Europe"));
```

Chained `matchAll` calls narrow the selection. Every predicate has to match:

```ts
grid
  .matchAll((dim, value) => dim === "Quarter" && value === "Q1")
  .matchAll((dim, value) => dim === "Measure" && value === "Revenue")
  .style((el) => { el.style.fontWeight = "bold"; });
```

A rule built from facet predicates alone applies to facet cells only.

## Extending to data cells

`matchAllCell(predicate)` adds a predicate on the cell value, and it is what makes a rule reach data cells. A data cell matches when every facet predicate matches its row path or its column path, and every cell predicate matches its value.

```ts
// data cells under the Revenue header whose value exceeds 10000
grid
  .matchAll((dim, value) => dim === "Measure" && value === "Revenue")
  .matchAllCell((value) => value > 10000)
  .style((el) => { el.style.color = "green"; });

// every data cell under the Revenue header
grid
  .matchAll((dim, value) => dim === "Measure" && value === "Revenue")
  .matchAllCell(() => true)
  .prop({ cellRenderer: barRenderer });
```

A rule with a cell predicate applies to data cells only, so a header and its column need two rules: one from `matchAll` for the header cell, and one more with `matchAllCell` for the data cells beneath it.

## Effects

Each terminal call adds one rule and returns the builder, so several effects can follow one selection.

**`style(fn)`** runs `fn` with the cell element after the cell is rendered. Set styles on the element; they are cleared when the cell is reused.

**`prop(props)`** overrides configuration for the matching cells, with `MatchingRuleProps`:

| Field | Applies to |
|---|---|
| `trackRenderer` | facet cells, in place of the level's `FacetDef.trackRenderer` |
| `cellRenderer` | data cells, in place of the column's `VTrackDef.renderer` |
| `valueFormatter` | data cells, in place of the column's formatter |
| `colSize` | the column's sizing strategy |

When several rules override the same field, the last one added wins.

**`group(value, name?)`** stamps `data-match-grp-<name>="<value>"` on the matching cells, with `name` defaulting to `def`. It is a `style` rule, and exists so a stylesheet or a DOM query can address the group.

```ts
grid.matchAll((dim) => dim === "Region").group("region-header", "kind");
// every Region facet cell carries data-match-grp-kind="region-header"
```

## Removing rules

The builder remembers every rule it added. `undo()` removes all of them and schedules a draw.

```ts
const active = grid
  .matchAll((_dim, value) => value === columnLabel)
  .style((el) => { el.style.outline = "1px solid blue"; });
active.matchAllCell(() => true).style((el) => { el.style.background = "#eef"; });

// later, both rules
active.undo();
```

Keep the builder to remove its rules later. Rules have no other handle.

## How rules are evaluated

Rules are evaluated on every render, for every cell drawn, against the viewmodel's current facet values. There is no cache, so a rule keeps matching after `updateData` moves rows and columns around, and a predicate should be cheap. A rule's `style` functions run after the renderer, so they can override what the renderer set.
