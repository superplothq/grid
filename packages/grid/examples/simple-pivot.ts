/**
 * Simple pivot
 *
 * A pivot grid with quarters over measures on the column axis and regions on the row axis.
 *
 * The table shows the revenue and cost of two regions, Europe and Asia, in two quarters. The column headers have two
 * rows. The top row shows the quarter, and the row below shows the measure. Each quarter header spans the Revenue and
 * Cost columns of that quarter. Each region has one row, and the label column on the left shows its name.
 */
import Grid, { PivotDataViewModel } from "@superplot/grid/renderer";
import type { FacetData } from "@superplot/grid/renderer";

// Each quarter must show once, above its two measures. The grid merges equal labels that are next to each other in
// one column facet level. So each quarter repeats for each of its measures.
const columnFacets: FacetData = [
  ["Q1", "Q1", "Q2", "Q2"],                  // level 0: quarter
  ["Revenue", "Cost", "Revenue", "Cost"],    // level 1: measure
];

const rowFacets: FacetData = [["Europe", "Asia"]];

// Each value must show in the row of its region. The viewmodel takes data column by column, and the values
// in each column follow the order of the row facet: [Europe, Asia].
const data = [
  [10, 30],   // Q1 Revenue
  [4, 12],    // Q1 Cost
  [20, 40],   // Q2 Revenue
  [8, 16],    // Q2 Cost
];

// Steps:
// 1. Give the quarter and the measure as two column facet levels. Repeat each quarter so the grid merges it over its measures.
// 2. Give the regions as one row facet level, with one label for each row.
// 3. Give the values column by column, in the order of the row facet.
// 4. Prepare a pivot grid with these facets and values, and draw it once. The example has no interaction.
export function mount(el: HTMLElement, options: { theme: "light" | "dark" }): () => void {
  const mountPoint = document.createElement("div");
  mountPoint.style.height = "100%";
  el.append(mountPoint);

  // The table needs labels on both axes. A pivot viewmodel takes row facets and column facets, and the pivot layout
  // draws both.
  const grid = new Grid({ theme: options.theme }, mountPoint, "pivot");
  grid.data = new PivotDataViewModel({ data, columnFacets, rowFacets });
  grid.draw();

  return () => mountPoint.remove();
}
