/**
 * Column sizing
 *
 * Select columns by clicking their headers, then switch them to a static or clamped-width size.
 *
 * The table shows sales reps with their region, revenue and cost. A click on a column header selects that column.
 * Ctrl or Cmd click adds or removes one column. Shift click selects a range. The selected headers and columns show
 * in a green accent color.
 *
 * Three buttons are above the table. "Static 2fr" makes each selected column two times as wide as each other
 * column. "Clamped 60-90px" keeps the selected columns between 60 and 90 pixels wide, so the Region column cuts off
 * "North America". A clamped width has no effect while any column is static. "Reset" puts all columns back to their
 * default width and clears the selection. A line next to the buttons tells the result of each action.
 */
import Grid, { FlattenedDataViewModel } from "@superplot/grid/renderer";
import type { ColAutoSizeConfig, FacetCellRenderer, FacetData, VTrackDef } from "@superplot/grid/renderer";

// The selected header and the highlighted column must look like one block in each theme. The
// grid draws its column highlight in the theme token `--highlight-base-color`, so the header fill uses the same
// token. Black text has more contrast than white on both accent greens.
const SELECTION_COLOR = "var(--highlight-base-color)";
const SELECTION_TEXT = "#000000";

// Hover, pressed and disabled feedback needs pseudo-classes. Inline styles cannot express them, so the
// styles come from a style element.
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

// The two size buttons apply these colSize values to the selected columns.
const STATIC_2FR: ColAutoSizeConfig = { strategy: "static", width: 2, unit: "fr" };
const CLAMPED: ColAutoSizeConfig = { strategy: "clamped-width", minWidthInPx: 60, maxWidthInPx: 90 };

// The viewmodel takes data column by column, so each array is one column with one value for each rep.
const columnFacets: FacetData = [["Name", "Region", "Revenue", "Cost"]];
const names = columnFacets[0] as string[];

const data = [
  ["Alice", "Bob", "Carol", "Dan", "Erin", "Frank", "Grace", "Heidi"],
  ["Europe", "Asia", "Europe", "North America", "Asia", "Europe", "South America", "North America"],
  [8150, 6420, 9310, 3870, 7020, 5530, 4410, 8890],
  [3200, 2870, 4100, 1650, 3010, 2240, 1980, 3760],
];

// Steps:
// 1. Prepare a flat grid with three size buttons and a log line above it.
// 2. Draw the column headers with a custom trackRenderer. It handles the selection clicks and shows the selected state.
// 3. Keep the selection in metaState. The header renderer reads it on each draw, and its click handler changes it.
// 4. Show the selected columns across the data cells with the grid's column highlight, in the accent color.
// 5. On a size button click, set colSize in the vTrackDefs of the selected columns, update the viewmodel and redraw.
// 6. On reset, clear the vTrackDefs, the selection and the highlights, then update the viewmodel and redraw.
export function mount(el: HTMLElement, options: { theme: "light" | "dark" }): () => void {
  const accent = options.theme === "dark" ? "#4ade80" : "#16a34a";

  // The grid attaches a shadow root to the element it mounts on. So the grid gets its own child element, and the
  // toolbar stays outside the shadow root. The style element in the host element can then reach the buttons.
  Object.assign(el.style, { display: "flex", flexDirection: "column", gap: "8px", padding: "8px", boxSizing: "border-box" });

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

  // The selection must show in a green accent color. The grid reads its theme tokens as CSS custom properties on
  // the grid container. So one override there sets the column highlight, the hover tint and the header fill,
  // without a custom theme.
  const grid = new Grid({ theme: options.theme }, mountPoint, "flat");
  grid.trackSurfaceContainer.style.setProperty("--highlight-base-color", accent);

  // The header renderer must show the selection on every draw, and its click handler changes the selection. The
  // renderer is a grid-owned part, so the selection lives in metaState. updateData keeps metaState, so a size change
  // does not lose the selection.
  const selected = (): number[] => viewModel.metaState.get("columnSelection")?.cols ?? [];

  // The selected columns must show across the data cells, not only in the header. The grid's column highlight meets
  // this. The selection in metaState is the only state, so the highlights come from it again on each change. The
  // grid draws highlight changes once in the next frame, so this costs one draw. Another way is to keep the remover
  // that each highlight call returns. That leaves other highlights alone, but the example must then track the removers.
  function highlightSelection() {
    grid.clearAllHighlights();
    for (const col of selected()) grid.highlightColumnByDataIndex(col);
  }

  // The user selects columns with a click on their headers, and a selected header must look selected. The grid
  // draws column header cells through the column facet's trackRenderer. So one custom trackRenderer handles the click
  // and draws the selected state, and the header always agrees with the selection. The grid reuses header cells
  // across draws, so the renderer assigns the handler and does not add one. The handler listens on pointerdown
  // because a redraw between press and release can swallow a click.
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

  // The size buttons change the width of the selected columns. The grid reads the width of each data column from
  // colSize in its vTrackDef. So a size change sends the new vTrackDefs through updateData, with the same data.
  const vTrackDefs: VTrackDef[] = data.map(() => ({}));
  function applySize(colSize: ColAutoSizeConfig | undefined) {
    for (const col of selected()) vTrackDefs[col] = colSize ? { colSize } : {};
    viewModel.updateData({ data, columnFacets, options: { vTrackDefs: [...vTrackDefs], facetDefs } });
    grid.data = viewModel;
    grid.draw();
  }

  // Static sizing also changes columns that the user did not select. When one column is static, the grid makes
  // every other column static 1fr. So the log tells the user about the other columns.
  staticButton.addEventListener("click", () => {
    const cols = selected();
    if (!cols.length) return void (log.textContent = "Select a column first.");
    applySize(STATIC_2FR);
    log.textContent = `${cols.map((c) => names[c]).join(", ")}: static 2fr. Every other column is now static 1fr.`;
  });

  // A clamped width has no effect while any column is static, and the user must know why. The viewmodel tells
  // through hasStaticStrategy whether any column is static, so the log reads it after the update.
  clampedButton.addEventListener("click", () => {
    const cols = selected();
    if (!cols.length) return void (log.textContent = "Select a column first.");
    applySize(CLAMPED);
    log.textContent = viewModel.hasStaticStrategy
      ? `${cols.map((c) => names[c]).join(", ")}: clamped-width, but another column is static, so every column stays static. Reset first.`
      : `${cols.map((c) => names[c]).join(", ")}: clamped-width 60-90px.`;
  });

  // Reset must also clear the selection. updateData keeps metaState, so reset clears the selection in metaState
  // before the update. The header renderer then draws no selected headers.
  resetButton.addEventListener("click", () => {
    vTrackDefs.fill({});
    viewModel.metaState.clear("columnSelection");
    highlightSelection();
    applySize(undefined);
    log.textContent = "Reset: every column is back to max-cell.";
  });

  return () => el.replaceChildren();
}
