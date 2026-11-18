/**
 * Grouped row table
 *
 * Flat sales records grouped by Region and Country, with expand and collapse per group and for all groups at once.
 *
 * In a grouped row table the group rows do not exist in the source. They come from shared field values, so every
 * branch nests the same way: Region, then Country, then the sales rep records as leaves. The Revenue and Units of
 * a group row are the sums of the records under it.
 *
 * - Every group starts expanded. The chevron on a group row expands or collapses that group, and the chevron in
 *   the header expands or collapses all groups.
 * - No datamodel is used. Glue code builds the visible rows from the records and sends them through `updateData`.
 *   The viewmodel's own `expand` and `collapse` are not used, because they only flip a row's state and do not add
 *   or remove its children.
 * - The collapsed groups are view state, so they are stored in `viewModel.metaState`.
 */
import Grid, { FlattenedDataViewModel, createRowMeta } from "@superplot/grid/renderer";
import type { FacetCellRenderer, FacetData, FacetHeaderRenderer } from "@superplot/grid/renderer";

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

// The visible rows are rebuilt from the records on every expand or collapse. A group is identified by its path,
// such as "Europe/Germany", and a collapsed group still gets its own row but none of its children. `keys` holds
// the path of each visible row, `null` for a record, so a chevron click can map its row index back to a group.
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

const ALL_GROUP_KEYS = buildRows(new Set()).keys.filter((key): key is string => key !== null);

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

export function mount(el: HTMLElement, options: { theme: "light" | "dark" }): () => void {
  const mountPoint = document.createElement("div");
  mountPoint.style.height = "100%";
  el.append(mountPoint);

  const grid = new Grid({ theme: options.theme }, mountPoint, "flat");

  const collapsed = (): Set<string> => viewModel.metaState.get("rowGroups")?.collapsed ?? new Set();

  let keys: (string | null)[] = [];
  function rebuild() {
    const rows = buildRows(collapsed());
    keys = rows.keys;
    viewModel.updateData(rows.params);
    grid.data = viewModel;
    grid.draw();
  }

  // A group row draws a chevron that toggles that group. A record row draws a spacer of the same width, so its
  // label lines up with the group labels at the same depth. The grid indents each row by its depth on its own.
  // The handler listens on pointerdown because a redraw between press and release can swallow a click.
  const groupCell: FacetCellRenderer = (label, dataCtx) => {
    const meta = dataCtx.flatMeta!;
    if (meta.isLeaf) return { left: spacer(), content: label };
    const marker = chevron(meta.isExpanded);
    marker.onpointerdown = (event) => {
      event.stopPropagation();
      const next = new Set(collapsed());
      const key = keys[dataCtx.index]!;
      if (next.has(key)) next.delete(key);
      else next.add(key);
      viewModel.metaState.set("rowGroups", "collapsed", next);
      rebuild();
    };
    return { left: marker, content: label };
  };

  // The header chevron shows expanded while no group is collapsed. Clicking it collapses every group, or expands
  // every group when any of them is collapsed.
  const groupHeader: FacetHeaderRenderer = (text) => {
    const allExpanded = collapsed().size === 0;
    const marker = chevron(allExpanded);
    marker.onpointerdown = (event) => {
      event.stopPropagation();
      viewModel.metaState.set("rowGroups", "collapsed", new Set(allExpanded ? ALL_GROUP_KEYS : []));
      rebuild();
    };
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
