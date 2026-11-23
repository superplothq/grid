/**
 * Nested column facets
 *
 * Group columns under multi-level headers by repeating labels in the column facets.
 *
 * The table shows the revenue and cost of four regions in two quarters. The column headers have two rows. The top
 * row shows Q1 and Q2. Each quarter header spans its Revenue and Cost columns. The Region header fills both header
 * rows.
 */
import Grid, { FlattenedDataViewModel } from "@superplot/grid/renderer";
import type { FacetData } from "@superplot/grid/renderer";

// Each quarter header must span its Revenue and Cost columns. The grid merges a label that repeats
// on adjacent columns into one header cell, so each quarter label repeats once for each measure.
//
// The Region header must fill both header rows. A null tells the grid that the column has no header at that level,
// so the Region label above it spans down.
const columnFacets: FacetData = [
  ["Region", "Q1", "Q1", "Q2", "Q2"],         // level 0: quarter
  [null, "Revenue", "Cost", "Revenue", "Cost"], // level 1: measure
];

// The viewmodel takes data column by column, so each array is one column with one value for each region.
const data = [
  ["Europe", "Asia", "North America", "South America"], // Region
  [8150, 6420, 9310, 3870],                             // Q1 Revenue
  [3200, 2870, 4100, 1650],                             // Q1 Cost
  [8830, 7010, 9960, 4120],                             // Q2 Revenue
  [3410, 3050, 4380, 1790],                             // Q2 Cost
];

// Steps:
// 1. Prepare a flat grid with two levels of column facets and no row facet.
// 2. Repeat each quarter label on its Revenue and Cost columns. The grid merges them into one header cell.
// 3. Put null below Region at the second level, so the Region header spans both header rows.
export function mount(el: HTMLElement, options: { theme: "light" | "dark" }): () => void {
  // The grid attaches a shadow root to the element it mounts on. So the grid gets its own child element, and `el`
  // stays reusable after the example is removed.
  const mountPoint = document.createElement("div");
  mountPoint.style.height = "100%";
  el.append(mountPoint);

  const grid = new Grid({ theme: options.theme }, mountPoint, "flat");
  grid.data = new FlattenedDataViewModel({ data, columnFacets });
  grid.draw();

  return () => mountPoint.remove();
}
