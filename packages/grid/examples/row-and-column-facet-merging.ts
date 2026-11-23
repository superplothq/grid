/**
 * Row and column facet merging
 *
 * A pivot with nested headers on both axes, showing primary and secondary merging on each.
 *
 * The table shows the revenue and cost of each region and country in two quarters. A last column shows the total
 * revenue of both quarters.
 *
 * The column headers have two rows. The top row shows the quarter, and each quarter spans its Revenue and Cost
 * columns. The Total column has no measure, so its header spans down over both header rows.
 *
 * The two label columns show the region and the country. The first row is the Europe subtotal. It has no country, so
 * its Europe label spans across both label columns. A second Europe label spans down over the Germany and France
 * rows. The Asia row has no country, so its label also spans across both label columns.
 *
 * The corner cells name the levels. Quarter and Measure span across the label columns. Region and Country are in the
 * last header row, above their label columns.
 */
import Grid, { PivotDataViewModel } from "@superplot/grid/renderer";
import type { FacetData } from "@superplot/grid/renderer";

// Each quarter must show once, above its two measures. The grid merges equal labels that are next to
// each other in one facet level. So each quarter repeats for each of its measures.
//
// The Total column has no measure. A null label tells the grid that a level has no label there. So the Total label
// spans down over the empty measure level.
const columnFacets: FacetData = [
  ["Q1", "Q1", "Q2", "Q2", "Total"],                 // level 0: quarter
  ["Revenue", "Cost", "Revenue", "Cost", null],      // level 1: measure
];

// The Europe subtotal row and the Asia row have no country. A null country makes the region label span
// across the country column.
//
// The grid merges two equal region labels only when both rows have a country, or both rows have none. So the
// subtotal row gets its own Europe cell, and one more Europe cell spans the Germany and France rows.
const rowFacets: FacetData = [
  ["Europe", "Europe", "Europe", "Asia"],            // level 0: region
  [null, "Germany", "France", null],                 // level 1: country
];

// Each value must show in the row of its label. The viewmodel takes data column by column, and the values in
// each column follow the order of the row facets. The viewmodel does not calculate totals. So the Europe subtotal and
// the Total column are calculated in the data.
const data = [
  [7380, 4030, 3350, 6420],     // Q1 Revenue
  [4585, 2565, 2020, 2870],     // Q1 Cost
  [7690, 4210, 3480, 7010],     // Q2 Revenue
  [4750, 2640, 2110, 3050],     // Q2 Cost
  [15070, 8240, 6830, 13430],   // Total revenue
];

// Steps:
// 1. Give quarter and measure as two column facet levels. Repeat each quarter so the grid merges it over its measures.
// 2. Use a null measure for the Total column, so the Total header spans down over both header rows.
// 3. Give region and country as two row facet levels. Use a null country for rows with no country, so the region spans across.
// 4. Put the Europe subtotal and the totals in the data. The viewmodel shows only the values it gets.
// 5. Name each level in facetDefs. Use axis "col" so the column level names span across the label columns.
// 6. Prepare a pivot grid with these facets and values, and draw it once. The example has no interaction.
export function mount(el: HTMLElement, options: { theme: "light" | "dark" }): () => void {
  const mountPoint = document.createElement("div");
  mountPoint.style.height = "100%";
  el.append(mountPoint);

  // The table needs nested labels on both axes. A pivot viewmodel takes row facets and column facets with more than
  // one level, and the pivot layout draws both.
  const grid = new Grid({ theme: options.theme }, mountPoint, "pivot");
  grid.data = new PivotDataViewModel({
    data,
    columnFacets,
    rowFacets,
    // The corner cells must name each level. The facetDefs give one text for each row and column facet level.
    // Quarter and Measure must span across the label columns, and Region and Country must sit above their own
    // label columns. Axis "col" gives this corner layout.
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
