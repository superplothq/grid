/**
 * Row group tree header
 *
 * A `headerRenderer` that draws the grouping fields of a nested row facet as a tree in the corner header.
 *
 * A flat table nests its rows inside one row facet level: `rowFacet` holds the group labels, and `rowMeta`
 * holds each row's depth, so Region, Country and City all share that one level. `FacetDef.groupSchema` on the
 * row facet def names the field behind each depth, and the header renderer reads it from the viewmodel to draw:
 *
 * ```
 * Region
 * └─ Country
 *    └─ City
 * ```
 *
 * - The labels come from `groupSchema` (`displayName`, or `name` when absent), so the renderer holds no field names.
 * - The grid measures the corner header when it sizes the header rows, so the header row grows to fit the tree.
 */
import Grid, { FlattenedDataViewModel, createRowMeta } from "@superplot/grid/renderer";
import type { FacetData, FacetHeaderRenderer } from "@superplot/grid/renderer";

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

// A flattened viewmodel takes the tree as parallel row arrays: the label, the packed depth and expand state, and
// one value per data column. Walking the tree depth first puts every group directly above its children, with
// every group expanded and the cities as leaves.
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

const columnFacets: FacetData = [["Revenue", "Units"]];

// The header renderer gets the viewmodel, so it reads the grouping fields from the row facet def instead of a
// closure, and the tree follows whatever `groupSchema` the viewmodel was given. A monospace font keeps the
// branch characters lined up under each label.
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

export function mount(el: HTMLElement, options: { theme: "light" | "dark" }): () => void {
  const mountPoint = document.createElement("div");
  mountPoint.style.height = "100%";
  el.append(mountPoint);

  const grid = new Grid({ theme: options.theme }, mountPoint, "flat");
  grid.data = new FlattenedDataViewModel({
    data: [revenue, units],
    columnFacets,
    rowFacet,
    rowMeta: new Uint8Array(rowMeta),
    options: {
      facetDefs: {
        // The row facet column is sized by its own `colSize`, since row facets are not part of `vTrackDefs`. A static
        // share of the width keeps it from jumping as rows change. Static sizing is all or nothing, so the Revenue and
        // Units columns switch to `1fr` and split the remaining width.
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
