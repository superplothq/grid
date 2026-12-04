/**
 * Viewport details
 *
 * Load extra details only for the rows in view, when the rows in view change.
 *
 * The table shows 500 products with their SKU, name and price. The Stock column shows "Loading..." at first. A
 * moment after the table opens, the stock of the rows in view arrives and shows in the column. When the user
 * scrolls to other rows, their stock arrives the same way. Rows that already have their stock keep it, and no
 * request asks for them again. A line above the table tells which rows are in view and how many rows have stock.
 */
import Grid, { FlattenedDataViewModel } from "@superplot/grid/renderer";
import type { CellRenderer, FacetData, VTrackDef } from "@superplot/grid/renderer";

const NUM_ROWS = 500;
const FETCH_DELAY_MS = 1000;
const STOCK_COL = 3;

const columnFacets: FacetData = [["SKU", "Product", "Price", "Stock"]];
const names = ["Laptop", "Monitor", "Keyboard", "Mouse", "Headset", "Webcam", "Dock", "Tablet"];

// The viewmodel takes data column by column, so each array is one column with one value for each product. The
// Stock column has no values in the data, because the stock comes later, for the rows in view only.
const data = [
  Array.from({ length: NUM_ROWS }, (_, r) => `SKU-${String(r + 1).padStart(4, "0")}`),
  Array.from({ length: NUM_ROWS }, (_, r) => `${names[r % names.length]} ${Math.floor(r / names.length) + 1}`),
  Array.from({ length: NUM_ROWS }, (_, r) => 20 + ((r * 37) % 480)),
  Array.from({ length: NUM_ROWS }, () => null),
];

// The example has no server. A timer stands in for the request, so the details arrive a moment after the rows
// come into view.
function fetchStock(rows: number[]): Promise<Map<number, number>> {
  const stock = new Map(rows.map((r) => [r, (r * 13) % 120]));
  return new Promise((resolve) => setTimeout(() => resolve(stock), FETCH_DELAY_MS));
}

// Steps:
// 1. Prepare a flat grid of 500 products, with an empty Stock column and a status line above it.
// 2. Draw the Stock column with a renderer that reads the stock of its row from metaState.
// 3. On viewModelDataChanged, fetch the stock of the rows in view that have no stock and no request yet.
// 4. When the stock arrives, store it in metaState and redraw, so the Stock column shows it.
export function mount(el: HTMLElement, options: { theme: "light" | "dark" }): () => void {
  Object.assign(el.style, { display: "flex", flexDirection: "column", gap: "8px", padding: "8px", boxSizing: "border-box" });

  const status = document.createElement("div");
  status.style.fontSize = "13px";
  const mountPoint = document.createElement("div");
  mountPoint.style.cssText = "flex: 1; min-height: 0; border: 1px solid color-mix(in srgb, currentColor 15%, transparent);";
  el.append(status, mountPoint);

  // The Stock column must show the stock once it arrives, on every draw. The cell renderer is a grid-owned part,
  // so the stock lives in metaState, which the renderer reads and updateData keeps.
  const stockRenderer: CellRenderer<null> = (_value, dataCtx) => {
    const stock = dataCtx.viewModel.metaState.get("stock")?.[dataCtx.rowIndex];
    return stock === undefined ? "Loading..." : String(stock);
  };
  const vTrackDefs: VTrackDef[] = data.map((_, c) => (c === STOCK_COL ? { renderer: stockRenderer } : {}));

  const grid = new Grid({ theme: options.theme }, mountPoint, "flat");
  const viewModel = new FlattenedDataViewModel({ data, columnFacets, options: { vTrackDefs } });

  // The details must load for the rows in view, both when the table opens and after each scroll. The grid emits
  // viewModelDataChanged when the rows in view change, and also after the first draw. So one handler loads the
  // first rows and every row after them. The event waits until the rows in view stop changing, so a fast scroll
  // asks once, where it stops.
  const requested = new Set<number>();
  const showStatus = () => {
    const { y0, y1 } = viewModel.viewport;
    const loaded = Object.keys(viewModel.metaState.get("stock") ?? {}).length;
    status.textContent = `Rows ${y0 + 1} to ${y1} in view. Stock loaded for ${loaded} rows.`;
  };
  grid.on("viewModelDataChanged", ({ y0, y1 }) => {
    const missing: number[] = [];
    for (let r = y0; r < y1; r++) {
      if (!requested.has(r)) missing.push(r);
    }
    showStatus();
    if (!missing.length) return;

    // A request is still on its way while the user scrolls, so the rows are marked when the request starts.
    // Otherwise the next event would ask for the same rows again.
    for (const r of missing) requested.add(r);

    // A redraw from here is safe. A draw with the same rows in view does not emit viewModelDataChanged again.
    fetchStock(missing).then((stock) => {
      for (const [r, value] of stock) viewModel.metaState.set("stock", String(r), value);
      showStatus();
      grid.scheduleDraw();
    });
  });

  grid.data = viewModel;
  grid.draw();

  return () => el.replaceChildren();
}
