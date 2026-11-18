/**
 * Nested column facets
 *
 * Group columns under multi-level headers by repeating labels in the column facets.
 *
 * Column facets are stored level-major, `columnFacets[level][colIndex]`. Level 0 is the
 * top header row, and every level has one entry per data column.
 *
 * - A label repeated on consecutive columns merges into one header cell that spans them.
 *   "Q1" and "Q2" each group a Revenue and a Cost column.
 * - A `null` means the column has no header at that level, so the label above spans down
 *   over it. The "Region" header takes both header rows this way.
 */
import Grid, { FlattenedDataViewModel } from "@superplot/grid/renderer";
import type { FacetData } from "@superplot/grid/renderer";

const columnFacets: FacetData = [
  ["Region", "Q1", "Q1", "Q2", "Q2"],         // level 0: quarter
  [null, "Revenue", "Cost", "Revenue", "Cost"], // level 1: measure
];

// Column-major: one array per data column, one value per row.
const data = [
  ["Europe", "Asia", "North America", "South America"], // Region
  [8150, 6420, 9310, 3870],                             // Q1 Revenue
  [3200, 2870, 4100, 1650],                             // Q1 Cost
  [8830, 7010, 9960, 4120],                             // Q2 Revenue
  [3410, 3050, 4380, 1790],                             // Q2 Cost
];

export function mount(el: HTMLElement, options: { theme: "light" | "dark" }): () => void {
  // The grid needs a mount element with a size of its own, and it attaches a shadow root
  // to it. A child element keeps `el` reusable once the example is removed.
  const mountPoint = document.createElement("div");
  mountPoint.style.height = "100%";
  el.append(mountPoint);

  const grid = new Grid({ theme: options.theme }, mountPoint, "flat");
  grid.data = new FlattenedDataViewModel({ data, columnFacets });
  grid.draw();

  return () => mountPoint.remove();
}
