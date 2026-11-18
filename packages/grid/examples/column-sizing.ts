/**
 * Column sizing
 *
 * Select columns by clicking their headers, then switch them to a static or clamped-width size.
 *
 * - A column's width comes from `colSize` on its `VTrackDef`. This example applies
 *   `{ strategy: "static", width: 2, unit: "fr" }` or
 *   `{ strategy: "clamped-width", minWidthInPx: 60, maxWidthInPx: 90 }` to the selected columns. The
 *   clamped width is narrower than "North America", so the Region column cuts it off.
 * - Static sizing is all or nothing. Once one column is static, every other column becomes
 *   `{ strategy: "static", width: 1, unit: "fr" }`, including columns set to clamped-width.
 * - The column headers are drawn by a `trackRenderer` on `facetDefs.col[0]`. It handles the clicks and draws
 *   the selected state. Click selects one column, Ctrl or Cmd click adds or removes one, and Shift click
 *   selects a range.
 * - The selection is stored in `viewModel.metaState`, so it survives the `updateData` calls that change the size.
 */
import Grid, { FlattenedDataViewModel } from "@superplot/grid/renderer";
import type { ColAutoSizeConfig, FacetCellRenderer, FacetData, VTrackDef } from "@superplot/grid/renderer";

// The grid draws its column highlight in the theme's `--highlight-base-color`. Filling the selected header with
// the same variable makes the header and the highlighted column read as one block, whatever color the theme
// sets. Black text has more contrast than white on both greens this example uses.
const SELECTION_COLOR = "var(--highlight-base-color)";
const SELECTION_TEXT = "#000000";

const BUTTON_STYLES = `
.example-button { font: inherit; color: inherit; background: color-mix(in srgb, currentColor 8%, transparent); border: 1px solid color-mix(in srgb, currentColor 35%, transparent); border-radius: 4px; padding: 4px 10px; cursor: pointer; transition: background-color 120ms; }
.example-button:hover:not(:disabled) { background: color-mix(in srgb, currentColor 16%, transparent); }
.example-button:active:not(:disabled) { background: color-mix(in srgb, currentColor 24%, transparent); }
.example-button:disabled { opacity: 0.5; cursor: default; }
.example-button-group { display: inline-flex; }
.example-button-group .example-button { border-radius: 0; }
.example-button-group .example-button + .example-button { border-left-width: 0; }
.example-button-group .example-button:first-child { border-radius: 4px 0 0 4px; }
.example-button-group .example-button:last-child { border-radius: 0 4px 4px 0; }
`;

const STATIC_2FR: ColAutoSizeConfig = { strategy: "static", width: 2, unit: "fr" };
const CLAMPED: ColAutoSizeConfig = { strategy: "clamped-width", minWidthInPx: 60, maxWidthInPx: 90 };

const columnFacets: FacetData = [["Name", "Region", "Revenue", "Cost"]];
const names = columnFacets[0] as string[];

const data = [
  ["Alice", "Bob", "Carol", "Dan", "Erin", "Frank", "Grace", "Heidi"],
  ["Europe", "Asia", "Europe", "North America", "Asia", "Europe", "South America", "North America"],
  [8150, 6420, 9310, 3870, 7020, 5530, 4410, 8890],
  [3200, 2870, 4100, 1650, 3010, 2240, 1980, 3760],
];

export function mount(el: HTMLElement, options: { theme: "light" | "dark" }): () => void {
  const accent = options.theme === "dark" ? "#4ade80" : "#16a34a";

  // The toolbar and the grid share the host element. The grid gets its own child element because it
  // attaches a shadow root to the element it mounts on, and it takes the height left under the toolbar.
  // Only layout properties are set on the host element, so its own size and border stay as they are.
  Object.assign(el.style, { display: "flex", flexDirection: "column", gap: "8px", padding: "8px", boxSizing: "border-box" });

  // The three actions sit in one button group, with the log line beside it. Hover and pressed feedback needs
  // pseudo-classes, which inline styles cannot express, so the button styles come from a style element. The
  // controls live outside the grid's shadow root, so a style element in the host element reaches them.
  const style = document.createElement("style");
  style.textContent = BUTTON_STYLES;
  const toolbar = document.createElement("div");
  toolbar.style.cssText = "display: flex; align-items: center; gap: 12px; font-size: 13px;";
  const group = document.createElement("div");
  group.className = "example-button-group";
  const makeButton = (label: string) => {
    const button = document.createElement("button");
    button.className = "example-button";
    button.textContent = label;
    group.append(button);
    return button;
  };
  const staticButton = makeButton("Static 2fr");
  const clampedButton = makeButton("Clamped 60-90px");
  const resetButton = makeButton("Reset");
  const log = document.createElement("span");
  log.textContent = "Click a column header to select it.";
  toolbar.append(group, log);

  const mountPoint = document.createElement("div");
  mountPoint.style.cssText = "flex: 1; min-height: 0; border: 1px solid color-mix(in srgb, currentColor 15%, transparent);";
  el.append(style, toolbar, mountPoint);

  // Theme tokens are CSS custom properties on the grid container, so overriding one there recolors the grid
  // without a custom theme. The highlight color drives the column highlight, the hover tint and the header fill.
  const grid = new Grid({ theme: options.theme }, mountPoint, "flat");
  grid.trackSurfaceContainer.style.setProperty("--highlight-base-color", accent);

  // The selection is interaction state, so it lives in `metaState` on the long-lived viewmodel rather than in
  // the data. `updateData` leaves `metaState` alone, so resizing columns does not lose the selection.
  const selected = (): number[] => viewModel.metaState.get("columnSelection")?.cols ?? [];

  // The grid's column highlight marks the selected columns across the data cells. The selection in `metaState` is
  // the only state, so the highlights are rebuilt from it on every change instead of being tracked one by one.
  // Highlight calls schedule their draw for the next frame, so clearing and re-adding them costs a single draw.
  // Another way is to keep the remover each `highlightColumnByDataIndex` call returns, and call it only for the
  // column toggled out of the selection. That leaves other highlights in the grid alone, at the cost of tracking
  // the removers.
  function highlightSelection() {
    grid.clearAllHighlights();
    for (const col of selected()) grid.highlightColumnByDataIndex(col);
  }

  // Clicking a header is a header concern, so the header's own renderer handles it. Header cells are reused
  // across draws, so the handler is assigned rather than added, which replaces the previous one instead of
  // stacking another. It listens on pointerdown because a redraw between press and release can swallow a click.
  // The same renderer draws the selected state, so the header and the selection never disagree.
  const headerRenderer: FacetCellRenderer = (label, dataCtx, ctx) => {
    const col = dataCtx.index;
    const isSelected = selected().includes(col);
    ctx.cell.style.background = isSelected ? SELECTION_COLOR : "";
    ctx.cell.style.color = isSelected ? SELECTION_TEXT : "";
    ctx.cell.style.fontWeight = isSelected ? "600" : "";
    ctx.cell.style.cursor = "pointer";
    ctx.cell.onpointerdown = (event) => {
      const state = viewModel.metaState.get("columnSelection");
      const cols: number[] = state?.cols ?? [];
      const anchor: number = state?.anchor ?? col;
      let next: number[];
      if (event.shiftKey) {
        next = [];
        for (let c = Math.min(anchor, col); c <= Math.max(anchor, col); c++) next.push(c);
      } else if (event.ctrlKey || event.metaKey) {
        next = cols.includes(col) ? cols.filter((c) => c !== col) : [...cols, col];
      } else {
        next = [col];
      }
      viewModel.metaState.set("columnSelection", "cols", next.sort((a, b) => a - b));
      if (!event.shiftKey) viewModel.metaState.set("columnSelection", "anchor", col);
      highlightSelection();
      ctx.render(viewModel);
      log.textContent = next.length ? `Selected: ${next.map((c) => names[c]).join(", ")}` : "No columns selected.";
    };
    return label ?? "";
  };

  const facetDefs = { row: [], col: [{ trackRenderer: headerRenderer }], axis: "col" as const };
  const viewModel = new FlattenedDataViewModel({ data, columnFacets, options: { facetDefs } });
  grid.data = viewModel;
  grid.draw();

  // A size change is a config update on the same viewmodel: the selected columns get the new `colSize` in
  // `vTrackDefs`, and the full array goes back through `updateData` with the same data before a redraw.
  const vTrackDefs: VTrackDef[] = data.map(() => ({}));
  function applySize(colSize: ColAutoSizeConfig | undefined) {
    for (const col of selected()) vTrackDefs[col] = colSize ? { colSize } : {};
    viewModel.updateData({ data, columnFacets, options: { vTrackDefs: [...vTrackDefs], facetDefs } });
    grid.data = viewModel;
    grid.draw();
  }

  // The log spells out the all-or-nothing rule for static sizing, since its effect reaches columns that were
  // not selected: other columns turn into 1fr, and a clamped width does not apply while any column is static.
  staticButton.addEventListener("click", () => {
    const cols = selected();
    if (!cols.length) return void (log.textContent = "Select a column first.");
    applySize(STATIC_2FR);
    log.textContent = `${cols.map((c) => names[c]).join(", ")}: static 2fr. Every other column is now static 1fr.`;
  });

  clampedButton.addEventListener("click", () => {
    const cols = selected();
    if (!cols.length) return void (log.textContent = "Select a column first.");
    applySize(CLAMPED);
    log.textContent = viewModel.hasStaticStrategy
      ? `${cols.map((c) => names[c]).join(", ")}: clamped-width, but another column is static, so every column stays static. Reset first.`
      : `${cols.map((c) => names[c]).join(", ")}: clamped-width 60-90px.`;
  });

  // Reset puts every column back to the default size and clears the selection, header styles and highlights.
  resetButton.addEventListener("click", () => {
    vTrackDefs.fill({});
    viewModel.metaState.clear("columnSelection");
    highlightSelection();
    applySize(undefined);
    log.textContent = "Reset: every column is back to max-cell.";
  });

  return () => el.replaceChildren();
}
