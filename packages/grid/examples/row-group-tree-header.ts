/**
 * Row group tree header
 *
 * A flat table with nested rows, and a corner header that shows the grouping fields as a tree.
 *
 * The table shows the revenue and units of regions, the countries in each region, and the cities in each country.
 * All groups are open. The label column takes one quarter of the table width. The Revenue and Units columns share
 * the rest.
 *
 * The corner header above the label column shows the grouping levels as a tree:
 *
 * ```
 * Region
 * └─ Country
 *    └─ City
 * ```
 *
 * The header row grows to show the full tree.
 */
import Grid, { FlattenedDataViewModel, createRowMeta } from "@superplot/grid/renderer";
import type { FacetData, FacetHeaderRenderer } from "@superplot/grid/renderer";

// A tree of regions, countries and cities. Each group already holds the totals of its children.
interface Group {
  label: string;
  revenue: number;
  units: number;
  children?: Group[];
}

const regions: Group[] = [
  {
    label: "Europe", revenue: 1570, units: 440, children: [
      { label: "Germany", revenue: 800, units: 225, children: [
        { label: "Berlin", revenue: 420, units: 120 },
        { label: "Munich", revenue: 380, units: 105 },
      ] },
      { label: "France", revenue: 770, units: 215, children: [
        { label: "Paris", revenue: 510, units: 140 },
        { label: "Lyon", revenue: 260, units: 75 },
      ] },
    ],
  },
  {
    label: "Asia", revenue: 1800, units: 545, children: [
      { label: "Japan", revenue: 950, units: 260, children: [
        { label: "Tokyo", revenue: 640, units: 170 },
        { label: "Osaka", revenue: 310, units: 90 },
      ] },
      { label: "India", revenue: 850, units: 285, children: [
        { label: "Mumbai", revenue: 450, units: 150 },
        { label: "Delhi", revenue: 400, units: 135 },
      ] },
    ],
  },
];

// The rows must show the tree with all groups open. A flattened viewmodel has one row facet for all levels, and the
// depth in rowMeta gives the nesting. So a depth-first walk puts each group directly above its children. Each group
// row is open, and each city row is a leaf.
const rowFacet: string[] = [];
const rowMeta: number[] = [];
const revenue: number[] = [];
const units: number[] = [];
function flatten(groups: Group[], depth: number) {
  for (const group of groups) {
    rowFacet.push(group.label);
    rowMeta.push(createRowMeta(depth, !group.children, !!group.children));
    revenue.push(group.revenue);
    units.push(group.units);
    if (group.children) flatten(group.children, depth + 1);
  }
}
flatten(regions, 0);

// The table has one header row, so the tree must fit in one corner cell.
const columnFacets: FacetData = [["Revenue", "Units"]];

// The corner header must show the grouping levels as a tree. Region, Country and City all share the
// one row facet level, so the row facet def has no level names to show. The groupSchema on the row facet def names
// the field at each depth.
//
// The headerRenderer gets the viewmodel, so it reads groupSchema from the row facet def. The tree then always
// matches the viewmodel, and the renderer holds no field names. A monospace font keeps the branch characters in line.
const treeHeader: FacetHeaderRenderer = (_text, ctx) => {
  const fields = ctx.viewModel.facetDefs.row[0].groupSchema ?? [];
  const tree = document.createElement("div");
  tree.style.cssText = "font-family: ui-monospace, SFMono-Regular, Menlo, monospace; white-space: pre; line-height: 1.4;";
  tree.textContent = fields
    .map((field, depth) => {
      const label = field.displayName ?? field.name;
      return depth === 0 ? label : `${"   ".repeat(depth - 1)}└─ ${label}`;
    })
    .join("\n");
  return tree;
};

// Steps:
// 1. Prepare a grouped grid. Walk the tree depth first into its rows. Open all groups and mark cities as leaves.
// 2. Name the field at each depth in groupSchema on the row facet def.
// 3. Draw the corner header with a headerRenderer that reads groupSchema from the viewmodel and builds the tree.
// 4. Give the label column a static 25% width. The data columns share the rest.
// 5. Show the viewmodel in a flat grid and draw it once. The grid sizes the header row to fit the tree.
export function mount(el: HTMLElement, options: { theme: "light" | "dark" }): () => void {
  const mountPoint = document.createElement("div");
  mountPoint.style.height = "100%";
  el.append(mountPoint);

  // The grid measures the corner header when it sets the header row height. So the header row grows to fit the tree,
  // and the example sets no row height.
  const grid = new Grid({ theme: options.theme }, mountPoint, "flat");
  grid.data = new FlattenedDataViewModel({
    data: [revenue, units],
    columnFacets,
    rowFacet,
    rowMeta: new Uint8Array(rowMeta),
    options: {
      facetDefs: {
        // The label column must keep one width when the rows change. The row facet is not part of `vTrackDefs`, so
        // the `colSize` on the row facet def sizes it. A static 25% width keeps it fixed. Static sizing is all or
        // nothing, so the Revenue and Units columns change to `1fr` and share the remaining width.
        row: [{
          headerRenderer: treeHeader,
          colSize: { strategy: "static",  width: 25, unit: "%" },
          groupSchema: [
            { name: "region", displayName: "Region", type: "dimension" },
            { name: "country", displayName: "Country", type: "dimension" },
            { name: "city", displayName: "City", type: "dimension" },
          ],
        }],
        col: [],
        axis: "col",
      },
    },
  });
  grid.draw();

  return () => mountPoint.remove();
}
