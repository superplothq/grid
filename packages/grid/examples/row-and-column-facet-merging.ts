/**
 * Row and column facet merging
 *
 * A pivot with nested headers on both axes, showing primary and secondary merging on each.
 *
 * Facets are stored level-major, `facets[level][index]`. Merging works along two axes:
 *
 * - Primary merging groups labels. A label repeated on consecutive indexes merges into one
 *   cell. "Q1" and "Q2" each span two columns, and "Europe" spans the Germany and France rows.
 * - Secondary merging covers missing labels. A `null` at a level means there is no label
 *   there, and the label above (column facets) or to the left (row facets) spans over it.
 *   "Total" spans down both header rows, and the "Europe" subtotal row and the "Asia" row
 *   span across both row facet columns.
 *
 * The corner cells name the facet levels. Their text comes from `facetDefs`, and with the
 * default `axis: "col"` the column facet labels span across the row facet columns while the
 * row facet labels sit in the last header row.
 */
import Grid, { PivotDataViewModel } from "@superplot/grid/renderer";
import type { FacetData } from "@superplot/grid/renderer";

const columnFacets: FacetData = [
  ["Q1", "Q1", "Q2", "Q2", "Total"],                 // level 0: quarter
  ["Revenue", "Cost", "Revenue", "Cost", null],      // level 1: measure
];

const rowFacets: FacetData = [
  ["Europe", "Europe", "Europe", "Asia"],            // level 0: region
  [null, "Germany", "France", null],                 // level 1: country
];

// Column-major: one array per data column, one value per row.
const data = [
  [7380, 4030, 3350, 6420],     // Q1 Revenue
  [4585, 2565, 2020, 2870],     // Q1 Cost
  [7690, 4210, 3480, 7010],     // Q2 Revenue
  [4750, 2640, 2110, 3050],     // Q2 Cost
  [15070, 8240, 6830, 13430],   // Total revenue
];

export function mount(el: HTMLElement, options: { theme: "light" | "dark" }): () => void {
  const mountPoint = document.createElement("div");
  mountPoint.style.height = "100%";
  el.append(mountPoint);

  const grid = new Grid({ theme: options.theme }, mountPoint, "pivot");
  grid.data = new PivotDataViewModel({
    data,
    columnFacets,
    rowFacets,
    options: {
      facetDefs: {
        row: [{ text: "Region" }, { text: "Country" }],
        col: [{ text: "Quarter" }, { text: "Measure" }],
        axis: "col",
      },
    },
  });
  grid.draw();

  return () => mountPoint.remove();
}
