/**
 * Grouped row table
 *
 * Flat sales records grouped by Region and Country, with expand and collapse per group and for all groups at once.
 *
 * The table shows regions, the countries in each region, and the sales reps in each country. Each region and country
 * row shows the total revenue and units of the sales reps below it.
 *
 * At the start, all groups are expanded. A chevron on each group row expands or collapses that group. A chevron in
 * the header collapses all groups. When any group is collapsed, the header chevron expands all groups. Enter on a
 * focused group row or on the header does the same as its chevron.
 */
import Grid, { FlattenedDataViewModel, createRowMeta } from "@superplot/grid/renderer";
import type { FacetCellRenderer, FacetData, FacetHeaderRenderer } from "@superplot/grid/renderer";

// Each record is the sales of one sales rep in one country. The grid gets no group rows from the
// source.
interface Sale {
  region: string;
  country: string;
  rep: string;
  revenue: number;
  units: number;
}

const sales: Sale[] = [
  { region: "Europe", country: "Germany", rep: "Anna", revenue: 420, units: 120 },
  { region: "Europe", country: "Germany", rep: "Jonas", revenue: 380, units: 105 },
  { region: "Europe", country: "France", rep: "Camille", revenue: 510, units: 140 },
  { region: "Europe", country: "France", rep: "Hugo", revenue: 260, units: 75 },
  { region: "Asia", country: "Japan", rep: "Haruto", revenue: 640, units: 170 },
  { region: "Asia", country: "Japan", rep: "Yui", revenue: 310, units: 90 },
  { region: "Asia", country: "India", rep: "Aarav", revenue: 450, units: 150 },
  { region: "Asia", country: "India", rep: "Diya", revenue: 400, units: 135 },
];

const GROUP_FIELDS = ["region", "country"] as const;

const columnFacets: FacetData = [["Revenue", "Units"]];

// The viewmodel shows only the rows it gets. Its expand and collapse only record the state of a row. They do not
// add or remove the children. So the example builds the visible rows again on each expand or collapse. A collapsed
// group keeps its own row but gets no children.
//
// A chevron click gives only a row index. So each visible row also gets a key: the group path, such as
// "Europe/Germany", or null for a record. The key maps the row index back to a group.
function buildRows(collapsed: Set<string>) {
  const rowFacet: string[] = [];
  const rowMeta: number[] = [];
  const revenue: number[] = [];
  const units: number[] = [];
  const keys: (string | null)[] = [];

  function walk(records: Sale[], depth: number, parentKey: string) {
    if (depth === GROUP_FIELDS.length) {
      for (const record of records) {
        rowFacet.push(record.rep);
        rowMeta.push(createRowMeta(depth, true, false));
        revenue.push(record.revenue);
        units.push(record.units);
        keys.push(null);
      }
      return;
    }
    // The source has no group rows. The grid draws only the rows it gets, so the totals of a group row must be
    // calculated here. The viewmodel does not calculate them.
    const groups = new Map<string, Sale[]>();
    for (const record of records) {
      const label = record[GROUP_FIELDS[depth]];
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label)!.push(record);
    }
    for (const [label, members] of groups) {
      const key = parentKey ? `${parentKey}/${label}` : label;
      const expanded = !collapsed.has(key);
      rowFacet.push(label);
      rowMeta.push(createRowMeta(depth, false, expanded));
      revenue.push(members.reduce((sum, record) => sum + record.revenue, 0));
      units.push(members.reduce((sum, record) => sum + record.units, 0));
      keys.push(key);
      if (expanded) walk(members, depth + 1, key);
    }
  }
  walk(sales, 0, "");

  const params = { data: [revenue, units], columnFacets, rowFacet, rowMeta: new Uint8Array(rowMeta) };
  return { params, keys };
}

// The header chevron collapses all groups, so it needs the key of every group. The fully expanded rows hold them all.
const ALL_GROUP_KEYS = buildRows(new Set()).keys.filter((key): key is string => key !== null);

// A record row has no chevron, so it gets a spacer of the same width. Then its label lines up
// with the group labels at the same depth. The grid indents each row by its depth.
function chevron(expanded: boolean): HTMLElement {
  const marker = document.createElement("span");
  marker.style.cssText = "display: inline-flex; width: 14px; flex-shrink: 0; cursor: pointer; opacity: 0.7;";
  const path = expanded ? "M1 3 L5 7 L9 3" : "M3 1 L7 5 L3 9";
  marker.innerHTML = `<svg width="10" height="10" viewBox="0 0 10 10"><path d="${path}" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  return marker;
}

function spacer(): HTMLElement {
  const space = document.createElement("span");
  space.style.cssText = "display: inline-block; width: 14px; flex-shrink: 0;";
  return space;
}

// Steps:
// 1. Prepare a grouped grid. One row facet holds the labels of all levels. rowMeta gives each row its depth.
// 2. Build the visible rows in example code, with group totals. A collapsed group gets its own row but no children.
// 3. Draw a chevron on each group row with a row facet trackRenderer, and one in the header with a headerRenderer.
// 4. Keep the collapsed groups in metaState. The renderers read them on each draw, and their click handlers change them.
// 5. On each chevron click or Enter, change metaState, rebuild the visible rows, update the viewmodel with them and redraw.
export function mount(el: HTMLElement, options: { theme: "light" | "dark" }): () => void {
  // The grid attaches a shadow root to the element it mounts on. So the grid gets its own child element, and `el`
  // stays reusable after the example is removed.
  const mountPoint = document.createElement("div");
  mountPoint.style.height = "100%";
  el.append(mountPoint);

  const grid = new Grid({ theme: options.theme }, mountPoint, "flat");

  // The chevrons must show the expanded state on every draw, and their click handlers change it. The renderers are
  // grid-owned parts, so the collapsed groups live in metaState.
  const collapsed = (): Set<string> => viewModel.metaState.get("rowGroups")?.collapsed ?? new Set();

  // The chevron handlers map a row index to a group through keys. So keys must always match the rows in the
  // viewmodel, and each rebuild replaces both together.
  let keys: (string | null)[] = [];
  function rebuild() {
    const rows = buildRows(collapsed());
    keys = rows.keys;
    viewModel.updateData(rows.params);
    grid.data = viewModel;
    grid.draw();
  }

  // Each group row needs a chevron that the user clicks to expand or collapse the group. The grid draws row facet
  // cells through the row facet's trackRenderer, so a custom trackRenderer draws the chevron and handles the click.
  // The handler listens on pointerdown because a redraw between press and release can swallow a click. Enter on the
  // focused row does the same, so the group can be toggled without a pointer.
  const groupCell: FacetCellRenderer = (label, dataCtx, ctx) => {
    const meta = dataCtx.flatMeta!;
    if (meta.isLeaf) return { left: spacer(), content: label };
    const toggle = () => {
      const next = new Set(collapsed());
      const key = keys[dataCtx.index]!;
      if (next.has(key)) next.delete(key);
      else next.add(key);
      viewModel.metaState.set("rowGroups", "collapsed", next);
      rebuild();
    };
    const marker = chevron(meta.isExpanded);
    marker.onpointerdown = (event) => {
      event.stopPropagation();
      toggle();
    };
    ctx.on("keydown", (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      toggle();
    });
    return { left: marker, content: label };
  };

  // The header needs one chevron that expands or collapses all groups. The grid draws the row facet header through
  // the row facet's headerRenderer, so a custom headerRenderer draws this chevron and handles the click. The chevron
  // shows expanded only while no group is collapsed.
  const groupHeader: FacetHeaderRenderer = (text, ctx) => {
    const allExpanded = collapsed().size === 0;
    const toggleAll = () => {
      viewModel.metaState.set("rowGroups", "collapsed", new Set(allExpanded ? ALL_GROUP_KEYS : []));
      rebuild();
    };
    const marker = chevron(allExpanded);
    marker.onpointerdown = (event) => {
      event.stopPropagation();
      toggleAll();
    };
    ctx.on("keydown", (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      toggleAll();
    });
    return { left: marker, content: text };
  };

  const first = buildRows(new Set());
  keys = first.keys;
  const viewModel = new FlattenedDataViewModel({
    ...first.params,
    options: {
      facetDefs: {
        row: [{
          text: "Sales rep",
          trackRenderer: groupCell,
          headerRenderer: groupHeader,
          colSize: { strategy: "static", width: 40, unit: "%" },
          groupSchema: [
            { name: "region", displayName: "Region", type: "dimension" },
            { name: "country", displayName: "Country", type: "dimension" },
            { name: "rep", displayName: "Sales rep", type: "dimension" },
          ],
        }],
        col: [],
        axis: "col",
      },
    },
  });
  grid.data = viewModel;
  grid.draw();

  return () => mountPoint.remove();
}
