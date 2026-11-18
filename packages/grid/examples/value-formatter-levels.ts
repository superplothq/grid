/**
 * Value formatter levels
 *
 * Turn on value formatters at the facet level, the column level and through a matching rule, and see which one wins.
 *
 * A data cell runs exactly one formatter. Each level replaces the one below it instead of adding to it, so the
 * priority is facet level < column (`VTrackDef`) < matching rule. With no formatter on, cells show the raw value.
 *
 * - Facet level: `facetDefs.col[1].valueFormatter` on the Measure level applies to every column under it, here
 *   thousands separators. A `FacetDef` configures a whole level, so it cannot target only some of its values.
 * - Column level: `vTrackDefs[col].valueFormatter` targets columns by index, here only the two Q1 columns, in
 *   compact USD. It replaces the facet level formatter on those columns.
 * - Matching rule: `grid.matchAll(...).matchAllCell(...).prop({ valueFormatter })` targets cells by their facet
 *   values, here the Total row, as "Total in USD". Rows have no per-row config, so a rule is the way to format a
 *   single row. It replaces both other levels on the cells it matches, across the Q1 and Q2 columns.
 */
import Grid, { PivotDataViewModel } from "@superplot/grid/renderer";
import type { FacetData, GridDataViewModelOptions, ValueFormatter, VTrackDef } from "@superplot/grid/renderer";

const BUTTON_STYLES = `
.example-button { font: inherit; color: inherit; background: color-mix(in srgb, currentColor 8%, transparent); border: 1px solid color-mix(in srgb, currentColor 35%, transparent); border-radius: 4px; padding: 4px 10px; cursor: pointer; transition: background-color 120ms; }
.example-button:hover:not(:disabled) { background: color-mix(in srgb, currentColor 16%, transparent); }
.example-button:active:not(:disabled) { background: color-mix(in srgb, currentColor 24%, transparent); }
.example-button[aria-pressed="true"] { background: color-mix(in srgb, currentColor 28%, transparent); border-color: currentColor; }
.example-button-group { display: inline-flex; }
.example-button-group .example-button { border-radius: 0; }
.example-button-group .example-button + .example-button { border-left-width: 0; }
.example-button-group .example-button:first-child { border-radius: 4px 0 0 4px; }
.example-button-group .example-button:last-child { border-radius: 0 4px 4px 0; }
`;

const columnFacets: FacetData = [
  ["Q1", "Q1", "Q2", "Q2"],                // level 0: quarter
  ["Sales", "Profit", "Sales", "Profit"],  // level 1: measure
];

const rowFacets: FacetData = [["Europe", "Asia", "North America", "Total"]];

// Column-major: one array per data column, one value per region and a last value for the Total row. Values are in USD.
const data = [
  [815000, 642000, 931000, 2388000],   // Q1 Sales
  [203000, 151000, 262000, 616000],    // Q1 Profit
  [883000, 701000, 996000, 2580000],   // Q2 Sales
  [221000, 168000, 284000, 673000],    // Q2 Profit
];

const Q1_COLUMNS = [0, 1];

const thousands: ValueFormatter<number> = (value) => value.toLocaleString("en-US");
const compactUsd: ValueFormatter<number> = (value) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }).format(value);
const totalUsd: ValueFormatter<number> = (value) => `Total in USD ${value.toLocaleString("en-US")}`;

export function mount(el: HTMLElement, options: { theme: "light" | "dark" }): () => void {
  // The toolbar and the grid share the host element. The grid gets its own child element because it
  // attaches a shadow root to the element it mounts on, and it takes the height left under the toolbar.
  // Only layout properties are set on the host element, so its own size and border stay as they are.
  Object.assign(el.style, { display: "flex", flexDirection: "column", gap: "8px", padding: "8px", boxSizing: "border-box" });

  // Each button toggles one level, and `aria-pressed` shows which levels are on. Hover, pressed and on states
  // need selectors that inline styles cannot express, so the button styles come from a style element.
  const style = document.createElement("style");
  style.textContent = BUTTON_STYLES;
  const toolbar = document.createElement("div");
  toolbar.style.cssText = "display: flex; align-items: center; gap: 12px; font-size: 13px;";
  const group = document.createElement("div");
  group.className = "example-button-group";
  const makeToggle = (label: string) => {
    const button = document.createElement("button");
    button.className = "example-button";
    button.textContent = label;
    button.setAttribute("aria-pressed", "false");
    group.append(button);
    return button;
  };
  const facetButton = makeToggle("Facet level");
  const columnButton = makeToggle("Column level");
  const ruleButton = makeToggle("Matching rule");
  // The log stays on one line and cuts off with an ellipsis, so a long message never pushes the grid down.
  // The full text is also the tooltip.
  const log = document.createElement("span");
  log.style.cssText = "flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;";
  log.textContent = "No formatter is on, so every cell shows the raw value.";
  toolbar.append(group, log);

  const mountPoint = document.createElement("div");
  mountPoint.style.cssText = "flex: 1; min-height: 0; border: 1px solid color-mix(in srgb, currentColor 15%, transparent); border-radius: 8px;";
  el.append(style, toolbar, mountPoint);

  const grid = new Grid({ theme: options.theme }, mountPoint, "pivot");

  // The facet level and column level formatters are viewmodel options, so they are rebuilt from the toggles and
  // sent through `updateData` with the same data. The viewmodel resolves the two into one formatter per column.
  const state = { facet: false, column: false, rule: false };
  function buildOptions(): GridDataViewModelOptions {
    const vTrackDefs: VTrackDef[] = data.map((_, col) =>
      state.column && Q1_COLUMNS.includes(col) ? { valueFormatter: compactUsd } : {});
    return {
      vTrackDefs,
      facetDefs: {
        row: [{ text: "Region" }],
        col: [{ text: "Quarter" }, { text: "Measure", valueFormatter: state.facet ? thousands : undefined }],
        axis: "col",
      },
    };
  }

  const viewModel = new PivotDataViewModel({ data, columnFacets, rowFacets, options: buildOptions() });
  grid.data = viewModel;
  grid.draw();

  function applyOptions() {
    viewModel.updateData({ data, columnFacets, rowFacets, options: buildOptions() });
    grid.data = viewModel;
    grid.draw();
  }

  // The log names the formatter each part of the grid ends up with, which is where the priority shows. The Total
  // row crosses both the Q1 and Q2 columns, so with the rule on it overrides the column and facet level in one row.
  function describe() {
    const q2 = state.facet ? "thousands (facet level)" : "raw";
    const q1 = state.column ? "compact USD (column level)" : q2;
    const total = state.rule ? "Total in USD (matching rule)" : "same as its column";
    log.textContent = `Q1: ${q1}. Q2: ${q2}. Total row: ${total}.`;
    log.title = log.textContent;
  }

  function toggle(button: HTMLButtonElement, key: keyof typeof state) {
    state[key] = !state[key];
    button.setAttribute("aria-pressed", String(state[key]));
    describe();
  }

  facetButton.addEventListener("click", () => {
    toggle(facetButton, "facet");
    applyOptions();
  });

  columnButton.addEventListener("click", () => {
    toggle(columnButton, "column");
    applyOptions();
  });

  // A matching rule lives on the grid, not in the viewmodel options, so it is added and removed directly.
  // `matchAll` picks the Total row by its facet value. Rows have no per-row config like `vTrackDefs`, so a rule is
  // the way to format a single row. A rule only sets a formatter when it also has a cell
  // condition, so `matchAllCell` accepts every value. `undo` removes the rule, and the grid redraws on its own.
  let rule: { undo(): void } | null = null;
  ruleButton.addEventListener("click", () => {
    toggle(ruleButton, "rule");
    if (state.rule) {
      rule = grid
        .matchAll((_dim, value) => value === "Total")
        .matchAllCell(() => true)
        .prop({ valueFormatter: totalUsd });
    } else {
      rule!.undo();
      rule = null;
    }
  });

  return () => el.replaceChildren();
}
