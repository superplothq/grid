/**
 * Highlights
 *
 * Highlight rows, columns or cells that meet a condition, each kind in its own color, toggle rows and columns from
 * their headers, and follow the highlights through the highlight events.
 *
 * The table shows the monthly revenue of eight stores over one year, in thousands. Four buttons are above the table.
 * "Stores over target" highlights the rows of the stores whose yearly revenue is over the target, in blue. "Strong
 * months" highlights the columns of the months whose median revenue across the stores is over a threshold, in
 * green. "Above store average" highlights each cell that is over the average of its own store, in amber. Each button
 * removes all highlights first, then adds its own. "Clear" removes all highlights. A click on a row header turns the
 * highlight of that row on or off, and a click on a column header does the same for that column. A line next to the
 * buttons tells what is highlighted.
 */
import Grid, { PivotDataViewModel } from "@superplot/grid/renderer";
import type { FacetData, HighlightPayload } from "@superplot/grid/renderer";

const YEARLY_TARGET = 1300;
const MEDIAN_THRESHOLD = 110;

// Hover and pressed feedback needs pseudo-classes. Inline styles cannot express them, so the styles come from a
// style element.
const BUTTON_STYLES = `
.example-button { font: inherit; color: inherit; background: color-mix(in srgb, currentColor 8%, transparent); border: 1px solid color-mix(in srgb, currentColor 35%, transparent); border-radius: 4px; padding: 4px 10px; cursor: pointer; transition: background-color 120ms; }
.example-button:hover { background: color-mix(in srgb, currentColor 16%, transparent); }
.example-button:active { background: color-mix(in srgb, currentColor 24%, transparent); }
`;

const COLORS = {
  light: { row: "#2563eb", column: "#16a34a", cell: "#d97706" },
  dark: { row: "#60a5fa", column: "#4ade80", cell: "#fbbf24" },
};

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const stores = ["Berlin", "Paris", "Madrid", "Rome", "Vienna", "Lisbon", "Prague", "Dublin"];

// Each store has its own size and each month its own season, so the three conditions pick different rows,
// columns and cells.
const storeSize = [1.3, 1.15, 0.9, 1.0, 0.85, 0.75, 0.95, 1.1];
const season = [0.8, 0.85, 0.95, 1.0, 1.05, 1.1, 1.2, 1.15, 1.0, 0.95, 1.05, 1.35];
const revenue = stores.map((_, s) => months.map((_, m) => Math.round(100 * storeSize[s] * season[m] + ((s * 7 + m * 11) % 17) - 8)));

// The viewmodel takes data column by column, so each array is one month with one value for each store.
const data = months.map((_, m) => stores.map((_, s) => revenue[s][m]));
const columnFacets: FacetData = [months];
const rowFacets: FacetData = [stores];

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

// A row highlight ends at column Infinity, and a column highlight at row Infinity. So the kind of a highlight comes
// from its payload alone.
const isRow = (p: HighlightPayload) => p.toCol === Infinity;
const isColumn = (p: HighlightPayload) => p.toRow === Infinity;

// Steps:
// 1. Prepare a pivot grid with the stores as the row facet and the months as the column facet.
// 2. Add four buttons above the grid. Each one removes all highlights, sets the color of its kind, and highlights
//    what matches its condition. Clear removes all highlights.
// 3. Keep the unsub of each highlight under the hash that the highlight method returns.
// 4. Keep the highlighted areas from highlightAdded and highlightRemoved, keyed by hash, and build the status line
//    from them.
// 5. On a row or column header click, call the unsub of its highlight when it has one. Otherwise, highlight it.
export function mount(el: HTMLElement, options: { theme: "light" | "dark" }): () => void {
  const colors = COLORS[options.theme];

  // The grid attaches a shadow root to the element it mounts on. So the grid gets its own child element, and the
  // toolbar stays outside the shadow root. The style element in the host element can then reach the buttons.
  Object.assign(el.style, { display: "flex", flexDirection: "column", gap: "8px", padding: "8px", boxSizing: "border-box" });

  const style = document.createElement("style");
  style.textContent = BUTTON_STYLES;
  const toolbar = document.createElement("div");
  toolbar.style.cssText = "display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 13px;";
  const makeButton = (label: string) => {
    const button = document.createElement("button");
    button.className = "example-button";
    button.textContent = label;
    toolbar.append(button);
    return button;
  };
  const rowsButton = makeButton("Stores over target");
  const columnsButton = makeButton("Strong months");
  const cellsButton = makeButton("Above store average");
  const clearButton = makeButton("Clear");
  const log = document.createElement("span");
  log.style.marginLeft = "4px";
  log.textContent = "Select what to highlight.";
  toolbar.append(log);

  const mountPoint = document.createElement("div");
  mountPoint.style.cssText = "flex: 1; min-height: 0; border: 1px solid color-mix(in srgb, currentColor 15%, transparent);";
  el.append(style, toolbar, mountPoint);

  // The table needs the stores down the side and the months across the top. A pivot viewmodel takes both as facets.
  const grid = new Grid({ theme: options.theme }, mountPoint, "pivot");
  grid.data = new PivotDataViewModel({ data, columnFacets, rowFacets });
  grid.draw();

  // Each kind of highlight must show in its own color. The grid draws every highlight in the theme token
  // `--highlight-base-color`, so one color applies to all highlights at a time. A highlight of a new kind clears the
  // highlights of the kind before it, so only one kind shows at a time. So each button and each header click sets
  // the token to the color of its kind, and the new color applies at once.
  const setColor = (color: string) => grid.trackSurfaceContainer.style.setProperty("--highlight-base-color", color);

  // A header click must remove the highlight of its row or column. Only the unsub that the highlight method returned
  // removes one highlight, so each unsub is kept under the hash the method returned with it. The same area always
  // gets the same hash, so a button that adds an area again replaces its unsub.
  const unsubs = new Map<string, () => void>();
  const keep = (result: ReturnType<Grid["highlightRowByDataIndex"]>) => {
    if (result) unsubs.set(result[0], result[1]);
  };

  // The status line must tell what is highlighted, also after the grid clears a kind by itself. The highlight
  // events report every change with the same hash, so the highlighted areas are kept from the events alone. The
  // events run after the code that caused them, in order, so the line shows the end state once they have run.
  const highlighted = new Map<string, HighlightPayload>();
  function showStatus() {
    const areas = [...highlighted.values()];
    const rows = areas.filter(isRow).map((p) => p.fromRow).sort((a, b) => a - b);
    const columns = areas.filter(isColumn).map((p) => p.fromCol).sort((a, b) => a - b);
    if (rows.length) log.textContent = `Rows: ${rows.map((s) => stores[s]).join(", ")}.`;
    else if (columns.length) log.textContent = `Columns: ${columns.map((m) => months[m]).join(", ")}.`;
    else if (areas.length) log.textContent = `${areas.length} cells over the average of their store.`;
    else log.textContent = "Select what to highlight.";
  }
  grid.on("highlightAdded", (p) => {
    highlighted.set(p.hash, p);
    showStatus();
  });
  grid.on("highlightRemoved", (p) => {
    highlighted.delete(p.hash);
    showStatus();
  });

  // A store over target must stand out across all its months. A row highlight covers the whole row with one box.
  // The row index is the store's index in the data, the same as in the row facet.
  rowsButton.addEventListener("click", () => {
    grid.clearAllHighlights();
    setColor(colors.row);
    stores.forEach((_, s) => {
      if (sum(revenue[s]) > YEARLY_TARGET) keep(grid.highlightRowByDataIndex(s));
    });
  });

  columnsButton.addEventListener("click", () => {
    grid.clearAllHighlights();
    setColor(colors.column);
    months.forEach((_, m) => {
      if (median(data[m]) > MEDIAN_THRESHOLD) keep(grid.highlightColumnByDataIndex(m));
    });
  });

  // Each cell is compared to the average of its own store, so a small store shows its good months too.
  cellsButton.addEventListener("click", () => {
    grid.clearAllHighlights();
    setColor(colors.cell);
    stores.forEach((_, s) => {
      const average = sum(revenue[s]) / months.length;
      months.forEach((_, m) => {
        if (revenue[s][m] > average) keep(grid.highlightCellByDataIndex(s, m));
      });
    });
  });

  clearButton.addEventListener("click", () => grid.clearAllHighlights());

  // A header click must turn the highlight of its row or column on or off. The highlighted areas tell whether it has
  // one, and their hash finds its unsub. A highlight of another kind clears the others, so a row header click while
  // columns are highlighted removes the columns, and the status line follows through the events.
  grid.on("cellClick", (p) => {
    if (p.cellType === "row-facet") {
      const current = [...highlighted.values()].find((h) => isRow(h) && h.fromRow === p.row);
      if (current) {
        unsubs.get(current.hash)!();
      } else {
        setColor(colors.row);
        keep(grid.highlightRowByDataIndex(p.row));
      }
    } else if (p.cellType === "column-facet") {
      const current = [...highlighted.values()].find((h) => isColumn(h) && h.fromCol === p.col);
      if (current) {
        unsubs.get(current.hash)!();
      } else {
        setColor(colors.column);
        keep(grid.highlightColumnByDataIndex(p.col));
      }
    }
  });

  return () => el.replaceChildren();
}
