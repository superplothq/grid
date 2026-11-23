/**
 * Value formatter levels
 *
 * Turn on value formatters at the facet level, the column level and through a matching rule, and see which one wins.
 *
 * The table shows sales and profit for three regions and a Total row, in two quarters. At the start, the cells show
 * the raw numbers. Three buttons above the table turn on one formatter each:
 *
 * - Facet level: all Sales and Profit columns show thousands separators.
 * - Column level: only the two Q1 columns show compact USD.
 * - Matching rule: only the Total row shows the text "Total in USD" before the number.
 *
 * A cell shows only one format. The column level replaces the facet level. The matching rule replaces both. A line
 * next to the buttons tells which format each part of the table shows.
 */
import Grid, { PivotDataViewModel } from "@superplot/grid/renderer";
import type { FacetData, GridDataViewModelOptions, ValueFormatter, VTrackDef } from "@superplot/grid/renderer";

// Each button shows if its level is on. Hover, pressed and on states need selectors. Inline styles
// cannot express them, so the styles come from a style element.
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

// The source already has the Total row, so the example calculates no totals.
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

// Each level has its own format, so the table shows which level wins.
const thousands: ValueFormatter<number> = (value) => value.toLocaleString("en-US");
const compactUsd: ValueFormatter<number> = (value) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }).format(value);
const totalUsd: ValueFormatter<number> = (value) => `Total in USD ${value.toLocaleString("en-US")}`;

// Steps:
// 1. Prepare a pivot grid with three toggle buttons above it, one for each formatter level.
// 2. Keep the toggle state in a plain variable. Only the buttons read and change it, so the grid never needs it.
// 3. Facet level: set the valueFormatter on the Measure column facet level, then update the viewmodel options.
// 4. Column level: set the valueFormatter in vTrackDefs for the two Q1 columns, then update the viewmodel options.
// 5. Matching rule: add a grid rule that formats the Total row, or undo it. The grid redraws on each rule change.
// 6. After each toggle, write in a log line which formatter each part of the table shows.
export function mount(el: HTMLElement, options: { theme: "light" | "dark" }): () => void {
  // The grid attaches a shadow root to the element it mounts on. So the grid gets its own child element, and the
  // toolbar stays outside the shadow root.
  Object.assign(el.style, { display: "flex", flexDirection: "column", gap: "8px", padding: "8px", boxSizing: "border-box" });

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

  // Only the buttons outside the grid read and change the toggle state. No grid part needs it, so it lives in mount.
  //
  // The Sales and Profit columns must all get one format, and the Q1 columns must get a different one. A facetDef
  // sets a formatter for all columns below its column facet level. A vTrackDef sets a formatter for one column by
  // its index. The viewmodel takes both as options and gives each column one formatter, so the vTrackDef wins.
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

  // The log names the format of each part of the table, so the user sees the priority. The Total row crosses the Q1
  // and Q2 columns. So with the rule on, one row shows the rule replace both the column level and the facet level.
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

  // The Total row must get its own format. Rows have no per-row config like vTrackDefs, so a matching rule on the
  // grid selects the row by its facet value. A rule sets a formatter on data cells only when it has a cell
  // condition, so the cell condition accepts every value. The grid redraws when a rule is added or undone, so the
  // button does not call draw.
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
